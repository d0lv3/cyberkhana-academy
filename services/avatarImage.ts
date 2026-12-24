/* ─── Profile pictures, before they are sent ───
 *
 * A photo is opened, cut to the square its owner chose and shrunk here, so a
 * 12 MB photo from a phone goes up as a small file. That is a convenience: the
 * server checks and redraws whatever it receives (backend/src/utils/avatars.ts). */

/** The largest file someone may pick. What is sent is far smaller. */
export const MAX_PICKED_MB = 20;
/** For the file input. Phones convert their own formats to one of these. */
export const PICTURE_TYPES = 'image/jpeg,image/png,image/webp';

/** The most pixels to open, past the 50 megapixels of a phone's camera. A
 *  browser needs four bytes of memory for each one. */
const MAX_PIXELS = 80_000_000;
/** Width and height of the square that is sent. */
const SENT_PX = 512;
/** Shown through transparent parts. Mirrors PLATE in backend/src/utils/avatars.ts. */
const PLATE = '#0b1220';

type Text = { en: string; ar: string };

/** Everything that can go wrong with a picture, keyed by the code the server
 *  answers with (or, for the last three, by what happened here). */
const PROBLEMS = {
  AVATAR_TYPE: {
    en: 'That file is not a JPEG, PNG or WebP picture. Pick another one.',
    ar: 'هذا الملف ليس صورة JPEG أو PNG أو WebP. اختر ملفًا آخر.',
  },
  AVATAR_UNREADABLE: {
    en: 'That picture is damaged and could not be opened. Pick another one.',
    ar: 'هذه الصورة تالفة وتعذّر فتحها. اختر صورة أخرى.',
  },
  AVATAR_DIMENSIONS: {
    en: 'That picture has too many pixels to open. Pick a smaller one.',
    ar: 'أبعاد هذه الصورة أكبر من أن تُفتح. اختر صورة أصغر.',
  },
  AVATAR_UNAVAILABLE: {
    en: 'Pictures cannot be uploaded right now. Please try again later.',
    ar: 'لا يمكن رفع الصور الآن. حاول مجددًا لاحقًا.',
  },
  RATE_LIMITED: {
    en: 'That was a lot of pictures in a short time. Try again in a few minutes.',
    ar: 'رفعتَ صورًا كثيرة في وقت قصير. حاول مجددًا بعد بضع دقائق.',
  },
  AVATAR_TOO_LARGE: {
    en: `That file is too large. Pick one up to ${MAX_PICKED_MB} MB.`,
    ar: `هذا الملف كبير جدًا. اختر ملفًا لا يتجاوز ${MAX_PICKED_MB} ميغابايت.`,
  },
  NETWORK: {
    en: 'Your picture was not uploaded, because the Academy could not be reached. Check your connection and save again.',
    ar: 'لم تُرفع صورتك لتعذّر الوصول إلى الأكاديمية. تحقّق من اتصالك ثم احفظ مجددًا.',
  },
  AVATAR_FAILED: {
    en: 'Your picture could not be saved. Please try again.',
    ar: 'تعذّر حفظ صورتك. حاول مجددًا.',
  },
} satisfies Record<string, Text>;

type ProblemCode = keyof typeof PROBLEMS;

export class PictureProblem extends Error {
  constructor(readonly code: ProblemCode) {
    super(PROBLEMS[code].en);
  }
}

/** What to tell someone about a picture that did not make it, whether it was
 *  stopped here or by the server. */
export function pictureProblem(error: unknown): Text {
  const e = error as { code?: unknown; body?: { code?: unknown } } | null;
  const code = e?.body?.code ?? e?.code;
  return PROBLEMS[code as ProblemCode] ?? PROBLEMS.AVATAR_FAILED;
}

/** Whether this is a picture someone uploaded, rather than a Google photo or a
 *  built-in avatar. */
export const isUploadedPicture = (avatarUrl?: string | null): boolean =>
  /\/uploads\/avatars\/[a-f0-9]{32}\.webp$/.test(avatarUrl ?? '');

export interface OpenPicture {
  /** An object URL. Whoever asked for the picture revokes it. */
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
}

/** Judged by how the file begins, because a name or a type can say anything. */
async function looksLikePicture(file: File): Promise<boolean> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...b);
  return (
    (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
    text.startsWith('\x89PNG\r\n\x1a\n') ||
    (text.startsWith('RIFF') && text.endsWith('WEBP'))
  );
}

/** Open a file someone picked. Throws a PictureProblem that says what is wrong. */
export async function openPicture(file: File): Promise<OpenPicture> {
  if (file.size > MAX_PICKED_MB * 1024 * 1024) throw new PictureProblem('AVATAR_TOO_LARGE');
  // A file can vanish between being picked and being read.
  const known = await looksLikePicture(file).catch(() => {
    throw new PictureProblem('AVATAR_UNREADABLE');
  });
  if (!known) throw new PictureProblem('AVATAR_TYPE');

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new PictureProblem('AVATAR_UNREADABLE'));
      image.src = url;
    });
    // Known before the pixels are unpacked, so a picture too big to open never is.
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new PictureProblem('AVATAR_UNREADABLE');
    if (width * height > MAX_PIXELS) throw new PictureProblem('AVATAR_DIMENSIONS');
    return { url, image, width, height };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/** The square to keep: its middle and its side, in the picture's own pixels. */
export interface Crop {
  x: number;
  y: number;
  side: number;
}

/** Cut the square out and draw it at the size that is sent. */
export async function cropPicture({ image }: OpenPicture, { x, y, side }: Crop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SENT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PictureProblem('AVATAR_UNREADABLE');
  ctx.fillStyle = PLATE;
  ctx.fillRect(0, 0, SENT_PX, SENT_PX);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, x - side / 2, y - side / 2, side, side, 0, 0, SENT_PX, SENT_PX);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new PictureProblem('AVATAR_UNREADABLE');
  return blob;
}
