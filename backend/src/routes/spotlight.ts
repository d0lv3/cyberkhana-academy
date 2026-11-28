import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User';
import { authenticate, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { liveSpotlight, readSpotlightDoc, startHereOf } from '../utils/spotlight';
import type { MemberSpotlight } from '../shared/spotlight';

/* ─── The Spotlight, as members see it ───
 *
 * Read by the dashboard on every visit. Admins set it in routes/admin.ts.
 * The answer differs per member (whether they closed it), so nothing here is
 * kept by a cache along the way.
 */

const router = Router();

router.use(authenticate, (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

/* ── GET /api/spotlight ── the current spotlight, if any, whether this member
 * closed it, and where a member with nothing started should begin. */
router.get('/', async (req: AuthRequest, res) => {
  if (Object.keys(req.query).length) {
    res.status(400).json({ error: 'Unexpected parameters' });
    return;
  }
  try {
    const doc = await readSpotlightDoc();
    const spotlight = liveSpotlight(doc);
    const body: MemberSpotlight = {
      spotlight,
      dismissed: !!spotlight && req.user!.dismissedSpotlight === spotlight.key,
      startHere: startHereOf(doc),
    };
    res.json(body);
  } catch (err) {
    logger.error('spotlight.read_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load the spotlight' });
  }
});

/* ── POST /api/spotlight/dismiss ── this member closes the current spotlight.
 * Only the one showing now can be closed; a key from an earlier spotlight is
 * refused rather than stored. */
const dismissSchema = z.object({ key: z.string().min(1).max(64) }).strict();

router.post('/dismiss', async (req: AuthRequest, res) => {
  const parsed = dismissSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  try {
    const spotlight = liveSpotlight(await readSpotlightDoc());
    if (!spotlight || spotlight.key !== parsed.data.key) {
      res.status(409).json({ error: 'That spotlight is no longer showing' });
      return;
    }
    await User.updateOne({ _id: req.user!._id }, { $set: { dismissedSpotlight: spotlight.key } });
    res.json({ ok: true });
  } catch (err) {
    logger.error('spotlight.dismiss_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not close the spotlight' });
  }
});

export default router;
