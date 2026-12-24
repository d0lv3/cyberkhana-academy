import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import User, { IUser } from '../models/User';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import { logger } from '../utils/logger';
import { CREATOR_PERMISSIONS, effectivePermissions } from '../types';
import { verifyStepUp } from '../middleware/reauth';
import { currentMonthKey } from '../utils/time';
import { cleanTags, TAG_MAX } from '../shared/tags';
import { purgeAccount } from '../utils/accountDeletion';
import { chooseAvatar } from '../utils/avatars';
import { getAdminOverview } from '../utils/adminOverview';
import { readAdminLog, recordAdminAction } from '../utils/adminLog';
import { getContentHealth, getMemberMakeup } from '../utils/adminInsights';
import {
  findPublished,
  setSpotlight,
  setStartHere,
  startHereOf,
  SpotlightProblem,
} from '../utils/spotlight';
import SiteSpotlight, { SPOTLIGHT_DOC_ID } from '../models/SiteSpotlight';
import {
  SPOTLIGHT_KINDS,
  SPOTLIGHT_LABELS,
  SPOTLIGHT_MESSAGE_MAX,
  type AdminSpotlight,
} from '../shared/spotlight';
import { OVERVIEW_RANGES, type OverviewRange } from '../shared/adminOverview';

const router = Router();

// Every route here is admin-only.
router.use(authenticate, requireAdmin);

/* And nothing it answers is kept by a browser cache, a proxy or Cloudflare:
   these replies carry members' emails and the Academy's own figures, and a
   cached copy would outlive the admin role it was fetched with. */
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

/* ── GET /api/admin/overview?range=30|90|365 ── the admin dashboard: headline
 * counts, activity and signups per day, how far members get, and who was on
 * most recently. Read-only, and at most a minute old (utils/adminOverview.ts). */
const overviewQuery = z
  .object({ range: z.enum(OVERVIEW_RANGES.map(String) as [string, ...string[]]).default('30') })
  .strict();

router.get('/overview', async (req: AuthRequest, res) => {
  const parsed = overviewQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid range' });
    return;
  }
  try {
    res.json(await getAdminOverview(Number(parsed.data.range) as OverviewRange));
  } catch (err) {
    logger.error('admin.overview_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load the overview' });
  }
});

/* ── GET /api/admin/overview/content ── paths, modules and ratings: how many
 * start, how many finish, where learners stop, what is rated lowest. */
router.get('/overview/content', async (req: AuthRequest, res) => {
  if (Object.keys(req.query).length) {
    res.status(400).json({ error: 'Unexpected parameters' });
    return;
  }
  try {
    res.json(await getContentHealth());
  } catch (err) {
    logger.error('admin.content_health_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load content health' });
  }
});

/* ── GET /api/admin/overview/members ── who the members are, in totals:
 * roles, language, universities. */
router.get('/overview/members', async (req: AuthRequest, res) => {
  if (Object.keys(req.query).length) {
    res.status(400).json({ error: 'Unexpected parameters' });
    return;
  }
  try {
    res.json(await getMemberMakeup());
  } catch (err) {
    logger.error('admin.member_makeup_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load member totals' });
  }
});

/* ── GET /api/admin/spotlight ── the Spotlight and the start-here pick, as
 * the editor needs them: including a spotlight whose end date has passed. */
router.get('/spotlight', async (req: AuthRequest, res) => {
  if (Object.keys(req.query).length) {
    res.status(400).json({ error: 'Unexpected parameters' });
    return;
  }
  try {
    // Straight from the database, not the members' half-minute copy.
    const doc = await SiteSpotlight.findById(SPOTLIGHT_DOC_ID).lean();
    const s = doc?.spotlight ?? null;
    const startHere = startHereOf({ startHere: doc?.startHere ?? null });
    const [spotTitle, startTitle] = await Promise.all([
      s ? findPublished(s) : null,
      startHere.kind === 'fundamentals' ? null : findPublished(startHere),
    ]);
    const body: AdminSpotlight = {
      spotlight: s
        ? {
            key: s.key,
            kind: s.kind,
            id: s.id,
            label: s.label,
            message: { en: s.message?.en ?? '', ar: s.message?.ar ?? '' },
            endsAt: s.endsAt ? new Date(s.endsAt).toISOString() : null,
            setAt: new Date(s.setAt).toISOString(),
            title: spotTitle?.title ?? null,
          }
        : null,
      ended: !!s?.endsAt && new Date(s.endsAt) <= new Date(),
      startHere: { ...startHere, ...(startHere.kind === 'fundamentals' ? {} : { title: startTitle?.title ?? null }) },
    };
    res.json(body);
  } catch (err) {
    logger.error('admin.spotlight_read_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load the spotlight' });
  }
});

/* ── PUT /api/admin/spotlight ── put a course in the spotlight, or take it
 * down with { spotlight: null }. The course must be published. */
const messageText = z.string().max(SPOTLIGHT_MESSAGE_MAX * 2);
const spotlightBody = z
  .object({
    spotlight: z
      .object({
        kind: z.enum(SPOTLIGHT_KINDS),
        id: z.string().trim().min(1).max(160),
        label: z.enum(SPOTLIGHT_LABELS),
        message: z.object({ en: messageText, ar: messageText }).strict(),
        endsAt: z.string().datetime().nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();

router.put('/spotlight', async (req: AuthRequest, res) => {
  const parsed = spotlightBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid spotlight' });
    return;
  }
  try {
    const input = parsed.data.spotlight;
    const found = await setSpotlight(input, req.user!._id as mongoose.Types.ObjectId);
    logger.info('admin.spotlight_changed', { by: String(req.user!._id), kind: input?.kind, id: input?.id });
    await recordAdminAction(
      req.user!,
      'spotlight_changed',
      null,
      input
        ? { kind: input.kind, id: input.id, title: found?.title ?? null, label: input.label, endsAt: input.endsAt }
        : { cleared: true }
    );
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof SpotlightProblem) {
      res.status(400).json({ error: err.message });
      return;
    }
    logger.error('admin.spotlight_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not save the spotlight' });
  }
});

/* ── PUT /api/admin/spotlight/start-here ── where members with nothing
 * started begin: Fundamentals, or a published path or module. */
const startHereBody = z
  .object({
    startHere: z.union([
      z.object({ kind: z.literal('fundamentals') }).strict(),
      z.object({ kind: z.enum(SPOTLIGHT_KINDS), id: z.string().trim().min(1).max(160) }).strict(),
    ]),
  })
  .strict();

router.put('/spotlight/start-here', async (req: AuthRequest, res) => {
  const parsed = startHereBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid choice' });
    return;
  }
  try {
    const choice = parsed.data.startHere;
    const found = await setStartHere(choice);
    logger.info('admin.start_here_changed', { by: String(req.user!._id), kind: choice.kind });
    await recordAdminAction(req.user!, 'start_here_changed', null, {
      kind: choice.kind,
      ...('id' in choice ? { id: choice.id, title: found.title } : {}),
    });
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof SpotlightProblem) {
      res.status(400).json({ error: err.message });
      return;
    }
    logger.error('admin.start_here_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not save the starting point' });
  }
});

/* ── GET /api/admin/log?cursor=… ── what admins have done, newest first, a
 * page at a time. `cursor` is the `next` of the page before. */
const logQuery = z.object({ cursor: z.string().max(80).optional() }).strict();

router.get('/log', async (req: AuthRequest, res) => {
  const parsed = logQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  try {
    const page = await readAdminLog(parsed.data.cursor);
    if (!page) {
      res.status(400).json({ error: 'Invalid cursor' });
      return;
    }
    res.json(page);
  } catch (err) {
    logger.error('admin.log_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load the admin log' });
  }
});

function adminUserShape(user: IUser) {
  return {
    id: String(user._id),
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    permissions: effectivePermissions(user),
    isBanned: user.isBanned,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    deletionRequestedAt: user.deletionRequestedAt,
    deletionScheduledFor: user.deletionScheduledFor,
    xp: user.pointsRaw ?? 0,
    points: user.points ?? 0,
    pointsAdjustment: user.pointsAdjustment ?? 0,
    tags: user.tags ?? [],
  };
}

/** Escape regex metacharacters so a search query can't be a regex injection. */
function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const USERS_MAX_LIMIT = 100;

/* ── GET /api/admin/users?q=<search>&filter=leaving&skip=…&limit=… ── a page
 * of members, newest first, and how many there are in all.
 * `filter=leaving` keeps only the accounts waiting out their days before
 * deletion. `total` counts every member the search and filter match, and
 * `leaving` how many of the search's matches are waiting to be deleted,
 * whatever the filter, so the page can show that number on its button.
 * The `_id` in the sort settles ties, which keeps a row from turning up on
 * two pages or on none. */
const usersQuery = z
  .object({
    q: z.string().max(200).optional(),
    filter: z.enum(['all', 'leaving']).optional(),
    skip: z.string().regex(/^\d{1,7}$/).optional(),
    limit: z.string().regex(/^\d{1,3}$/).optional(),
  })
  .strict();

router.get('/users', async (req: AuthRequest, res) => {
  const parsed = usersQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  try {
    const q = (parsed.data.q ?? '').trim().slice(0, 80);
    const search = q
      ? {
          $or: [
            { email: { $regex: escapeRegex(q), $options: 'i' } },
            { username: { $regex: escapeRegex(q), $options: 'i' } },
            { displayName: { $regex: escapeRegex(q), $options: 'i' } },
          ],
        }
      : {};
    const leavingFilter = { ...search, deletionScheduledFor: { $exists: true } };
    const filter = parsed.data.filter === 'leaving' ? leavingFilter : search;
    const limit = Math.min(USERS_MAX_LIMIT, Math.max(1, Number(parsed.data.limit ?? USERS_MAX_LIMIT) || USERS_MAX_LIMIT));
    const skip = Math.max(0, Number(parsed.data.skip ?? 0) || 0);

    const [users, total, leaving] = await Promise.all([
      User.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
      User.countDocuments(leavingFilter),
    ]);

    res.json({ users: users.map(adminUserShape), total, leaving });
  } catch (err) {
    logger.error('admin.users_list_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not load users' });
  }
});

/* ── PATCH /api/admin/users/:id/role ── promote/demote a member. */
const roleSchema = z
  .object({
    role: z.enum(['user', 'creator', 'admin']),
    /* Fresh Google ID token. Promoting someone to admin is the single biggest
       privilege escalation available here, so it needs step-up auth at least as
       much as a permissions tweak does. */
    credential: z.string().min(20).max(4096),
  })
  .strict();

router.patch('/users/:id/role', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid role' });
    return;
  }
  // Safety rail: admins cannot change their own role (prevents locking
  // yourself out of the last admin account).
  if (id === String(req.user!._id)) {
    res.status(400).json({ error: 'You cannot change your own role' });
    return;
  }

  // Step-up auth BEFORE touching anything.
  const reauth = await verifyStepUp(parsed.data.credential, req.user!);
  if (!reauth.ok) {
    logger.warn('admin.role_reauth_failed', { by: String(req.user!._id), target: id });
    res.status(reauth.status ?? 401).json({ error: reauth.error ?? 'Re-authentication required' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const previous = target.role;
    target.role = parsed.data.role;
    await target.save();

    logger.info('admin.role_changed', {
      by: String(req.user!._id),
      target: id,
      from: previous,
      to: parsed.data.role,
    });
    await recordAdminAction(req.user!, 'role_changed', target, { from: previous, to: parsed.data.role });
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.role_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not update role' });
  }
});

/* ── PATCH /api/admin/users/:id/ban ── ban/unban a member.
 * Banned users are rejected by `authenticate` on their next request. */
const banSchema = z.object({ banned: z.boolean() }).strict();

router.patch('/users/:id/ban', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = banSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  if (id === String(req.user!._id)) {
    res.status(400).json({ error: 'You cannot ban yourself' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    // Admins must be demoted before they can be banned.
    if (target.role === 'admin' && parsed.data.banned) {
      res.status(400).json({ error: 'Demote this admin before banning them' });
      return;
    }
    target.isBanned = parsed.data.banned;
    await target.save();

    logger.info('admin.ban_changed', {
      by: String(req.user!._id),
      target: id,
      banned: parsed.data.banned,
    });
    await recordAdminAction(req.user!, 'ban_changed', target, { banned: parsed.data.banned });
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.ban_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not update ban status' });
  }
});

/* ── DELETE /api/admin/users/:id/picture ── take down an unsuitable photo.
 *
 * Works on any photo, uploaded or from Google, and leaves the member's initial.
 * An uploaded file is deleted. Nothing stops them choosing another: someone who
 * keeps doing it is what a ban is for. No step-up confirmation, like a ban. */
router.delete('/users/:id/picture', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (!/^https?:/.test(target.avatarUrl ?? '')) {
      res.status(400).json({ error: 'This member has no photo to remove' });
      return;
    }
    const uploaded = Boolean(target.avatarFile);
    await chooseAvatar(target, '');

    logger.info('admin.picture_removed', { by: String(req.user!._id), target: id, uploaded });
    await recordAdminAction(req.user!, 'picture_removed', target);
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.picture_remove_failed', { target: id, error: String(err) });
    res.status(500).json({ error: 'Could not remove this picture' });
  }
});

/* ── DELETE /api/admin/users/:id ── delete a member's account, now.
 *
 * Takes the account apart exactly as an expired deletion request does
 * (utils/accountDeletion.ts), so what goes and what stays matches the Privacy
 * Policy either way: published content and anonymised feedback stay, the rest
 * goes. Immediate and irreversible, so it needs a fresh Google confirmation,
 * like a promotion or a points reset. Admins must be demoted first, as for a
 * ban. Nothing stops the person signing up again: keeping someone out is what
 * a ban is for. */
const deleteUserSchema = z
  .object({
    credential: z.string().min(20).max(4096),
  })
  .strict();

router.delete('/users/:id', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = deleteUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  if (id === String(req.user!._id)) {
    res.status(400).json({ error: 'You cannot delete your own account here' });
    return;
  }

  // Step-up auth BEFORE touching anything.
  const reauth = await verifyStepUp(parsed.data.credential, req.user!);
  if (!reauth.ok) {
    logger.warn('admin.delete_reauth_failed', { by: String(req.user!._id), target: id });
    res.status(reauth.status ?? 401).json({ error: reauth.error ?? 'Re-authentication required' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Demote this admin before deleting their account' });
      return;
    }
    await purgeAccount(target, 'admin', String(req.user!._id));
    // The account and its name are gone, so the entry names nobody.
    await recordAdminAction(req.user!, 'account_deleted', 'deleted', { role: target.role });
    res.json({ ok: true });
  } catch (err) {
    logger.error('admin.user_delete_failed', { target: id, error: String(err) });
    res.status(500).json({ error: 'Could not delete this account' });
  }
});

/* ── PATCH /api/admin/users/:id/permissions ── set a creator's capabilities.
 * Only meaningful for creators (admins implicitly hold everything; students
 * hold nothing). The stored set is exactly what the admin toggled. */
const permissionsSchema = z
  .object({
    permissions: z.array(z.enum(CREATOR_PERMISSIONS)).max(CREATOR_PERMISSIONS.length),
    /* Fresh Google ID token proving the admin is still at the keyboard.
       Granting capabilities is privilege escalation, so a live session alone
       is not enough — see middleware/reauth.ts. */
    credential: z.string().min(20).max(4096),
  })
  .strict();

router.patch('/users/:id/permissions', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = permissionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid permissions' });
    return;
  }

  // Step-up auth BEFORE touching anything.
  const reauth = await verifyStepUp(parsed.data.credential, req.user!);
  if (!reauth.ok) {
    logger.warn('admin.permissions_reauth_failed', {
      by: String(req.user!._id),
      target: id,
    });
    res.status(reauth.status ?? 401).json({ error: reauth.error ?? 'Re-authentication required' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (target.role !== 'creator') {
      res.status(400).json({ error: 'Permissions apply to creators only' });
      return;
    }

    target.creatorPermissions = [...new Set(parsed.data.permissions)];
    await target.save();

    logger.info('admin.permissions_changed', {
      by: String(req.user!._id),
      target: id,
      permissions: target.creatorPermissions,
    });
    await recordAdminAction(req.user!, 'permissions_changed', target, { permissions: target.creatorPermissions });
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.permissions_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not update permissions' });
  }
});

/* ── POST /api/admin/points/reset ── clear the leaderboard.
 *
 * Everyone's standing goes to zero. Nobody's learning does: a completed module
 * stays completed, and the certificates, progress bars and skill matrix built
 * on those completions are untouched. Levels do not move either, and an award
 * an admin handed out stays in the member's XP. This empties the board, it
 * does not un-teach anyone or take anything back.
 *
 * It works by moving each learner's baseline up to what they had earned rather
 * than by writing a zero, because a zero would not survive. Points are derived
 * on the client from the learner's completions and pushed on every sync, so the
 * next sync would restate the same history and hand the whole total back within
 * seconds — for every learner with a tab open, silently, and only for them.
 * Measuring against a baseline is what makes the reset hold: the board then
 * shows the distance travelled since it was cleared.
 *
 * Irreversible: the old standings are not kept anywhere, so a reset by mistake
 * cannot be walked back. Hence the step-up confirmation, same as a promotion. */
const resetPointsSchema = z
  .object({
    /* Fresh Google ID token. This touches every account at once and cannot be
       undone, which is reason enough on its own. */
    credential: z.string().min(20).max(4096),
  })
  .strict();

router.post('/points/reset', async (req: AuthRequest, res) => {
  const parsed = resetPointsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }

  const reauth = await verifyStepUp(parsed.data.credential, req.user!);
  if (!reauth.ok) {
    logger.warn('admin.points_reset_reauth_failed', { by: String(req.user!._id) });
    res.status(reauth.status ?? 401).json({ error: reauth.error ?? 'Re-authentication required' });
    return;
  }

  try {
    /* One pipeline update rather than a read-then-write per account: the
       baseline each learner needs is a function of what that document already
       holds, and every expression in a single $set stage sees the document as
       it was, so `pointsRaw` can be read and written in the same breath.

       `pointsRaw` is unset on accounts that have not synced since it was
       introduced. For those, `points` IS the raw total — nothing had been
       subtracted from it yet — so it is the right baseline to fall back to. */
    const raw = { $ifNull: ['$pointsRaw', { $ifNull: ['$points', 0] }] };
    const result = await User.updateMany({}, [
      {
        $set: {
          pointsRaw: raw,
          pointsBaseline: raw,
          points: 0,
          monthlyPoints: 0,
          monthlyPointsMonth: currentMonthKey(),
          pointsResetAt: '$$NOW',
        },
      },
    ]);

    logger.warn('admin.points_reset', {
      by: String(req.user!._id),
      affected: result.modifiedCount,
    });
    await recordAdminAction(req.user!, 'points_reset', null, { affected: result.modifiedCount });
    res.json({ ok: true, affected: result.modifiedCount });
  } catch (err) {
    logger.error('admin.points_reset_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not reset points' });
  }
});

/* ── POST /api/admin/users/:id/points ── give or take points by hand.
 *
 * For what the Academy cannot see: running a workshop, winning a CTF, helping
 * in the channel. A negative amount takes them back, which is also how a
 * mistake is undone, so this needs no separate correction route.
 *
 * It is XP like any other: it counts toward the level, the profile total and
 * the board, not the board alone. It is recorded in `pointsAdjustment` as well
 * as added to the total, because the total is restated from the member's
 * completions on every sync and the award has to be added back each time; a
 * number written only into the total would survive until that member next
 * opened a tab and no longer.
 *
 * No step-up confirmation, unlike a promotion. This is targeted at one
 * account, is undone by sending the negative, and hands out no capability the
 * member did not have. Banning, which is closer in weight, does not ask for
 * one either. */
const awardSchema = z
  .object({
    /* Whole points. Bounded well inside what the leaderboard can hold, so a
       slipped keyboard cannot put someone at the top for ever. */
    amount: z.number().int().min(-100_000).max(100_000).refine((n) => n !== 0, 'Nothing to award'),
    /** Why, for the log. Never shown to the member. */
    reason: z.string().max(200).optional(),
  })
  .strict();

router.post('/users/:id/points', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = awardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid award' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const before = target.points ?? 0;
    target.pointsAdjustment = (target.pointsAdjustment ?? 0) + parsed.data.amount;
    /* Into the total as well, so the level and the profile move now rather
       than at this member's next sync. The sync recomputes the same figure. */
    target.pointsRaw = Math.max(0, (target.pointsRaw ?? 0) + parsed.data.amount);
    target.points = Math.max(0, target.pointsRaw - (target.pointsBaseline ?? 0));

    /* A gain counts toward this month as any other gain does. A deduction is
       not taken back out of the monthly board: that board is a record of what
       happened during the month, and it resets on its own on the 1st. */
    const month = currentMonthKey();
    if (target.monthlyPointsMonth !== month) {
      target.monthlyPointsMonth = month;
      target.monthlyPoints = 0;
    }
    target.monthlyPoints += Math.max(0, target.points - before);

    await target.save();

    logger.info('admin.points_awarded', {
      by: String(req.user!._id),
      target: id,
      amount: parsed.data.amount,
      reason: parsed.data.reason,
      standing: target.points,
    });
    await recordAdminAction(req.user!, 'points_awarded', target, {
      amount: parsed.data.amount,
      reason: parsed.data.reason,
    });
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.points_award_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not award points' });
  }
});

/* ── PUT /api/admin/users/:id/tags ── set the labels on an account.
 *
 * The whole set at once rather than add/remove, because that is how the studio
 * edits them and it makes the request idempotent: what you send is what the
 * profile shows. An empty array clears them.
 *
 * The body is passed through `cleanTags` rather than validated and stored: the
 * colour is snapped to the palette, labels are trimmed and de-duplicated, and
 * the set is capped. The schema below is only there to keep something
 * enormous from reaching it. */
const tagsSchema = z
  .object({
    tags: z
      .array(z.object({ label: z.string().max(200), color: z.string().max(40) }).strict())
      .max(TAG_MAX * 4),
  })
  .strict();

router.put('/users/:id/tags', async (req: AuthRequest, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const parsed = tagsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid tags' });
    return;
  }

  try {
    const target = await User.findById(id);
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const tags = cleanTags(parsed.data.tags);
    target.tags = tags.length ? tags : undefined;
    await target.save();

    logger.info('admin.tags_changed', {
      by: String(req.user!._id),
      target: id,
      tags: tags.map((t) => t.label),
    });
    await recordAdminAction(req.user!, 'tags_changed', target, { tags: tags.map((t) => t.label) });
    res.json({ user: adminUserShape(target) });
  } catch (err) {
    logger.error('admin.tags_change_failed', { error: String(err) });
    res.status(500).json({ error: 'Could not update tags' });
  }
});

export default router;
