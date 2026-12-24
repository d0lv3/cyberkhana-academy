import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import path from 'path';
import { authenticate, requireRole, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { AvatarProblem, MAX_AVATAR_BYTES, makeAvatar, uploadAvatar } from '../utils/avatars';
import { LAB_RESOURCES_DIR, UPLOADS_DIR, storeUpload } from '../utils/uploadedFiles';

const router = Router();

/* multer writes to the uploads folder first; storeUpload then moves the file to
 * its bucket. Lab files keep their own folder and their own rules: sign-in,
 * forced download, no sniffing. Images are embedded inline and these never are. */

/* Allowlisted image types only. SVG is deliberately excluded — it can carry
 * scripts and is an XSS vector when served from our origin. The extension is
 * derived from the VERIFIED mime type, never from the client's filename. */
const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = EXT_BY_MIME[file.mimetype];
    cb(null, `${crypto.randomBytes(16).toString('hex')}.${ext}`);
  },
});

const upload = multer({
  storage,
  // fields: 0 because uploads never send text fields, and crafted field names can hang multer.
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (EXT_BY_MIME[file.mimetype]) cb(null, true);
    else cb(new Error('UNSUPPORTED_TYPE'));
  },
});

/** This server's own public address. */
const publicBase = (req: AuthRequest): string =>
  process.env.BACKEND_PUBLIC_URL || `${req.protocol}://${req.get('host')}`;

/* ── POST /api/uploads ── creators/admins only; field name "image". */
router.post('/', authenticate, requireRole('creator', 'admin'), (req: AuthRequest, res) => {
  upload.single('image')(req, res, async (err: unknown) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'Image too large (max 2 MB)'
          : err instanceof Error && err.message === 'UNSUPPORTED_TYPE'
          ? 'Only PNG, JPEG, WebP and GIF images are allowed'
          : 'Upload failed';
      res.status(400).json({ error: message });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image provided (field name: image)' });
      return;
    }

    // Absolute URL so it can be embedded straight into markdown.
    let url: string;
    try {
      url = await storeUpload(req.file.filename, publicBase(req));
    } catch (error) {
      logger.error('upload.store_failed', { file: req.file.filename, error: String(error) });
      res.status(502).json({ error: 'The image could not be saved. Please try again.' });
      return;
    }

    logger.info('upload.image', {
      by: String(req.user!._id),
      file: req.file.filename,
      bytes: req.file.size,
    });
    res.json({ url });
  });
});

/* ── Lab resources ──────────────────────────────────────────────────────────
 *
 * A lab's supporting files: a capture to open in Wireshark, a worksheet, a
 * config, a small archive of source. Deliberately a separate endpoint from the
 * image one, because almost every rule differs.
 *
 * The allowlist is by EXTENSION here rather than by mime, which reverses the
 * image endpoint's rule for a reason: browsers report `application/octet-stream`
 * for most of these (.pcapng and .conf have no registered type), so a mime
 * allowlist would reject exactly the files this exists to carry. The extension
 * is still never trusted as a filename — the stored name is random, and only
 * the matched extension from the allowlist is appended.
 *
 * What makes that safe is the serving side: sendLabFile sends everything under
 * /uploads/lab-resources as an octet-stream attachment with nosniff, so nothing
 * here can execute on our origin whatever it claims to be. HTML and SVG are
 * excluded anyway, as is anything Windows or macOS will run on a double click.
 *
 * Big disk images are out of scope on purpose. A 4 GB .ova does not belong on
 * an app server, and the studio tells creators to link those instead.
 */
const LAB_EXTENSIONS = new Set([
  'pdf', 'zip', 'gz', 'tar', 'txt', 'md', 'csv', 'json', 'log',
  'pcap', 'pcapng', 'cap', 'yaml', 'yml', 'conf', 'sh', 'py', 'sql',
  // A VPN profile, for an exam whose target sits on a private range.
  'ovpn',
]);

const MAX_LAB_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

/** The allowlisted extension for a client filename, or null if there isn't one. */
function labExtension(originalName: string): string | null {
  const ext = path.extname(originalName).slice(1).toLowerCase();
  return LAB_EXTENSIONS.has(ext) ? ext : null;
}

const labStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, LAB_RESOURCES_DIR),
  filename: (_req, file, cb) => {
    const ext = labExtension(file.originalname);
    cb(null, `${crypto.randomBytes(16).toString('hex')}.${ext}`);
  },
});

const uploadLabResource = multer({
  storage: labStorage,
  // Browsers send names as UTF-8. multer assumes latin1, which garbles Arabic ones.
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_LAB_FILE_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => {
    if (labExtension(file.originalname)) cb(null, true);
    else cb(new Error('UNSUPPORTED_TYPE'));
  },
});

/* ── POST /api/uploads/lab-resource ── creators/admins only; field name "file". */
router.post('/lab-resource', authenticate, requireRole('creator', 'admin'), (req: AuthRequest, res) => {
  uploadLabResource.single('file')(req, res, async (err: unknown) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'File too large (max 25 MB). Link to anything bigger instead.'
          : err instanceof Error && err.message === 'UNSUPPORTED_TYPE'
          ? `That file type isn't allowed. Accepted: ${[...LAB_EXTENSIONS].join(', ')}`
          : 'Upload failed';
      res.status(400).json({ error: message });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No file provided (field name: file)' });
      return;
    }

    let url: string;
    try {
      url = await storeUpload(`lab-resources/${req.file.filename}`, publicBase(req), req.file.originalname);
    } catch (error) {
      logger.error('upload.store_failed', { file: req.file.filename, error: String(error) });
      res.status(502).json({ error: 'The file could not be saved. Please try again.' });
      return;
    }

    logger.info('upload.lab_resource', {
      by: String(req.user!._id),
      file: req.file.filename,
      bytes: req.file.size,
    });

    /* The original name comes back so the studio can show it and store it with
     * the lab. It also names the download, but never touches the filesystem. */
    res.json({
      url,
      name: req.file.originalname,
      kind: labExtension(req.file.originalname) ?? '',
      bytes: req.file.size,
    });
  });
});

/* ── Profile pictures ──────────────────────────────────────────────────────
 *
 * Open to every member, unlike the two above, and always about the account that
 * is signed in: the request names nobody. What arrives is held in memory and
 * never written down. utils/avatars.ts makes the picture that is stored. */
const receiveAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 },
});

const avatarLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String((req as AuthRequest).user?._id ?? 'anonymous'),
  message: { error: 'Too many pictures in a short time. Try again in a few minutes.', code: 'RATE_LIMITED' },
});

/* ── POST /api/uploads/avatar ── field name "picture". Stores it, shows it on
 * the member's account and deletes the one it replaces. Taking a picture down
 * is PATCH /api/auth/profile, with the other choices. */
router.post('/avatar', authenticate, avatarLimiter, (req: AuthRequest, res) => {
  receiveAvatar.single('picture')(req, res, async (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Picture too large (max 2 MB)', code: 'AVATAR_TOO_LARGE' });
      } else {
        res.status(400).json({ error: 'Upload failed', code: 'AVATAR_FAILED' });
      }
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No picture provided (field name: picture)', code: 'AVATAR_FAILED' });
      return;
    }
    try {
      const picture = await makeAvatar(req.file.buffer);
      const avatarUrl = await uploadAvatar(req.user!, picture, publicBase(req));
      logger.info('upload.avatar', { by: String(req.user!._id), bytes: picture.length });
      res.json({ avatarUrl });
    } catch (error) {
      if (error instanceof AvatarProblem) {
        res.status(error.status).json({ error: error.message, code: error.code });
        return;
      }
      logger.error('upload.avatar_failed', { by: String(req.user!._id), error: String(error) });
      res.status(502).json({ error: 'The picture could not be saved. Please try again.', code: 'AVATAR_FAILED' });
    }
  });
});

export default router;
