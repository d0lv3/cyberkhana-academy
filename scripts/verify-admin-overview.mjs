/* ─── Check the admin dashboard against a running backend ───
 *
 * Who can read it, what it sends, that visits are recorded once a day per
 * member, and that each tab's figures come out of the records they should:
 * return rate, needs attention, content health, member totals and the admin
 * log, including that a deleted member's name leaves the log. Runs over HTTP
 * against a real backend and a real, THROWAWAY MongoDB:
 *
 *   VERIFY_API=http://127.0.0.1:5012/api \
 *   VERIFY_MONGO_URI=mongodb://127.0.0.1:27017/cyberkhana-verify-overview \
 *   npm run verify:admin-overview
 *
 * The backend must be started with ALLOW_DEV_LOGIN=true and NODE_ENV other
 * than production, pointed at the same database. The script writes test
 * accounts, content and progress into that database, so it refuses any
 * database whose name does not contain "verify", and any API that is not on
 * this machine. Content it seeds reaches the content-health figures only once
 * the server's one-minute catalog has expired, so that check may wait.
 *
 * Set VERIFY_JWT_SECRET to the backend's JWT_SECRET to also try tokens that
 * are expired, or for an account that no longer exists.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const API = process.env.VERIFY_API ?? 'http://127.0.0.1:5012/api';
const MONGO = process.env.VERIFY_MONGO_URI ?? '';
const JWT_SECRET = process.env.VERIFY_JWT_SECRET ?? '';

const apiHost = new URL(API).hostname;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(apiHost)) {
  console.error(`Refusing to run against ${API}: only a backend on this machine.`);
  process.exit(2);
}
if (!MONGO || !/verify/i.test(new URL(MONGO).pathname)) {
  console.error('Set VERIFY_MONGO_URI to a throwaway database whose name contains "verify".');
  process.exit(2);
}

const requireBackend = createRequire(new URL('../backend/package.json', import.meta.url));
const mongoose = requireBackend('mongoose');

const STARTED = Date.now();
const RUN = STARTED.toString(36);
const email = (who) => `${who}-${RUN}@verify.local`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A day on the dashboard's clock (REPORT_TIME_ZONE in utils/activity.ts). */
function baghdadDay(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function call(method, path, cookie, body, extraHeaders = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, headers: res.headers, text, json };
}

/** A figure worked out after this run began. The server keeps each answer for
 *  a minute, so a run soon after another can be handed the last one's
 *  figures: wait that out rather than read stale numbers. */
async function fresh(path, cookie) {
  let res = await call('GET', path, cookie);
  const made = res.json ? Date.parse(res.json.generatedAt) : NaN;
  if (res.status === 200 && made < STARTED) {
    const wait = made + 61_000 - Date.now();
    console.log(`      (${path} is cached from an earlier run; waiting ${Math.ceil(wait / 1000)}s)`);
    await sleep(Math.max(0, wait));
    res = await call('GET', path, cookie);
  }
  return res;
}

async function login(who, role) {
  const res = await fetch(`${API}/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email(who), displayName: `Verify ${who}`, role }),
  });
  assert.equal(res.status, 200, `dev-login for ${who} answered ${res.status}; is ALLOW_DEV_LOGIN=true?`);
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  assert.match(cookie, /^academy_token=/, 'dev-login set no session cookie');
  const { user } = await res.json();
  return { cookie, id: String(user?._id ?? user?.id) };
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

await mongoose.connect(MONGO);
const db = mongoose.connection.db;
const oid = (id) => new mongoose.Types.ObjectId(id);

try {
  console.log(`verify-admin-overview against ${API}`);

  /* Content first, before anything makes the server build its catalog. */
  const contentOwner = new mongoose.Types.ObjectId();
  const pathId = `verify-path-${RUN}`;
  const moduleSlug = `verify-module-${RUN}`;
  await db.collection('contentbuckets').insertMany([
    {
      ownerId: contentOwner,
      bucket: 'paths',
      items: [
        { id: pathId, title: { en: 'Verify Path', ar: 'مسار التحقق' }, status: 'published', steps: [] },
        { id: `verify-review-${RUN}`, title: { en: 'Waiting path', ar: '' }, status: 'in_review', steps: [] },
      ],
    },
    {
      ownerId: contentOwner,
      bucket: 'standalone-modules',
      items: [
        {
          id: `verify-module-id-${RUN}`,
          slug: moduleSlug,
          title: { en: 'Verify Module', ar: 'وحدة التحقق' },
          status: 'published',
          courseData: {
            modules: [
              {
                lectures: [
                  { id: `${RUN}-l1`, title: { en: 'Lesson One', ar: '' } },
                  { id: `${RUN}-l2`, title: { en: 'Lesson Two', ar: '' } },
                  { id: `${RUN}-l3`, title: { en: 'Lesson Three', ar: '' } },
                ],
              },
            ],
          },
        },
      ],
    },
  ]);

  const admin = await login('admin', 'admin');
  const learner = await login('learner', 'user');
  const creator = await login('creator', 'creator');
  const banned = await login('banned', 'user');
  const returner = await login('returner', 'user');
  const leaver = await login('leaver', 'user');
  assert.equal((await call('PATCH', `/admin/users/${banned.id}/ban`, admin.cookie, { banned: true })).status, 200);
  assert.equal(
    (await call('PUT', `/admin/users/${learner.id}/tags`, admin.cookie, { tags: [{ label: 'Mentor', color: 'green' }] })).status,
    200
  );
  assert.equal(
    (await call('POST', `/admin/users/${leaver.id}/points`, admin.cookie, { amount: 25, reason: 'Ran a workshop' })).status,
    200
  );

  /* History the dashboard should find from day one: the streak record. */
  await db.collection('progresses').updateOne(
    { userId: oid(learner.id) },
    {
      $set: {
        studyDays: { [baghdadDay(0)]: 3, [baghdadDay(-10)]: 2 },
        enrolledPaths: [pathId],
        networking: ['verify-lesson'],
        finishedModules: ['verify-module'],
        osModules: { [moduleSlug]: [`${RUN}-l1`] },
      },
    },
    { upsert: true }
  );
  await db.collection('progresses').updateOne(
    { userId: oid(creator.id) },
    { $set: { studyDays: { [baghdadDay(0)]: 1 }, programming: { python: [] } } },
    { upsert: true }
  );
  // Joined twenty days ago and came back eight days later: week 1.
  await db.collection('users').updateOne(
    { _id: oid(returner.id) },
    { $set: { createdAt: new Date(Date.now() - 20 * 86_400_000), university: 'University of Baghdad' } }
  );
  await db.collection('progresses').updateOne(
    { userId: oid(returner.id) },
    { $set: { studyDays: { [baghdadDay(-12)]: 2 } } },
    { upsert: true }
  );
  // Three poor ratings of one lesson, all this week, from three raters (a
  // member rates an item once).
  await db.collection('feedbacks').insertMany(
    [1, 2, 1].map((rating, i) => ({
      userId: new mongoose.Types.ObjectId(),
      userName: `Verify rater ${i}`,
      track: 'networking',
      rating,
      comment: '',
      contextId: `verify-ctx-${RUN}`,
      contextTitle: 'Verify Lesson',
      lang: 'en',
      createdAt: new Date(Date.now() - i * 3_600_000),
      updatedAt: new Date(),
    }))
  );

  const adminRoutes = ['/admin/overview', '/admin/overview/content', '/admin/overview/members', '/admin/log'];

  await check('signed out: 401 everywhere', async () => {
    for (const path of adminRoutes) assert.equal((await call('GET', path)).status, 401, path);
  });
  await check('student: 403 everywhere', async () => {
    for (const path of adminRoutes) assert.equal((await call('GET', path, learner.cookie)).status, 403, path);
  });
  await check('creator: 403 everywhere', async () => {
    for (const path of adminRoutes) assert.equal((await call('GET', path, creator.cookie)).status, 403, path);
  });
  await check('banned: 401, and their session is cleared', async () => {
    const res = await call('GET', '/admin/overview', banned.cookie);
    assert.equal(res.status, 401);
    assert.match(res.headers.get('set-cookie') ?? '', /academy_token=;/);
  });
  await check('a forged token: 401', async () => {
    assert.equal((await call('GET', '/admin/overview', 'academy_token=eyJhbGciOiJIUzI1NiJ9.e30.x')).status, 401);
  });
  await check('bad ranges, cursors and extra parameters: 400', async () => {
    for (const q of [
      '/admin/overview?range=7',
      '/admin/overview?range=abc',
      '/admin/overview?range=30&range=90',
      '/admin/overview?range=30&debug=1',
      '/admin/overview/content?x=1',
      '/admin/overview/members?x=1',
      '/admin/log?cursor=nonsense',
      '/admin/log?cursor=2026-01-01T00:00:00.000Z_zzz',
      '/admin/log?limit=5000',
    ]) {
      assert.equal((await call('GET', q, admin.cookie)).status, 400, q);
    }
  });

  // Let the not-awaited visit stamps from the requests above land.
  await sleep(600);

  let overview;
  await check('admin: 200 on every tab, never cached, and no email address in any', async () => {
    for (const path of ['/admin/overview?range=30', '/admin/overview/content', '/admin/overview/members', '/admin/log']) {
      const res = path === '/admin/log' ? await call('GET', path, admin.cookie) : await fresh(path, admin.cookie);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('cache-control') ?? '', /private, no-store/, path);
      assert.doesNotMatch(res.text, /@verify\.local/, path);
      assert.doesNotMatch(res.text, /"email"/, path);
      if (path.startsWith('/admin/overview?')) overview = res.json;
    }
  });

  await check('the overview has the shape the page reads', async () => {
    assert.equal(overview.range, 30);
    assert.equal(overview.timeZone, 'Asia/Baghdad');
    assert.equal(overview.today, baghdadDay(0));
    assert.equal(overview.days.length, 30);
    assert.equal(overview.days.at(-1).day, baghdadDay(0));
    for (const k of ['members', 'joined7', 'joinedPrev7', 'onlineNow']) assert.equal(typeof overview.totals[k], 'number', k);
    for (const k of ['joined', 'enrolled', 'started', 'finishedModule', 'finishedPath', 'certified']) {
      assert.equal(typeof overview.funnel[k], 'number', k);
    }
    assert.ok(Array.isArray(overview.recent) && overview.recent.length <= 20);
    for (const m of overview.recent) {
      assert.deepEqual(Object.keys(m).filter((k) => !['id', 'displayName', 'username', 'avatarUrl', 'role', 'seenAt'].includes(k)), []);
    }
    assert.equal(overview.returning.length, 10);
    for (const c of overview.returning) {
      assert.equal(c.learned.length, 4);
      assert.equal(c.visited.length, 4);
    }
  });

  await check('visits are counted: student, creator and admin are active today and online', async () => {
    assert.ok(overview.totals.active.today >= 3, `active today ${overview.totals.active.today}`);
    assert.ok(overview.totals.onlineNow >= 3, `online ${overview.totals.onlineNow}`);
    assert.ok(overview.trackingSince && overview.trackingSince <= baghdadDay(0));
    const ids = overview.recent.map((m) => m.id);
    for (const who of [admin, learner, creator]) assert.ok(ids.includes(who.id), `recent list misses ${who.id}`);
    assert.ok(!ids.includes(banned.id), 'a banned member is in the recent list');
  });

  await check('completions come from the streak record, history included', async () => {
    assert.ok(overview.days.at(-1).learned >= 2, `learned today ${overview.days.at(-1).learned}`);
    assert.ok(overview.days.at(-11).learned >= 1, `learned 10 days ago ${overview.days.at(-11).learned}`);
    assert.ok(overview.totals.learned.d30 >= 2);
  });

  await check('how far members get counts the seeded learner, and not the empty one', async () => {
    const { funnel } = overview;
    assert.ok(funnel.joined >= 4);
    assert.ok(funnel.enrolled >= 1 && funnel.started >= 1 && funnel.finishedModule >= 1);
    assert.ok(funnel.started <= funnel.joined && funnel.enrolled <= funnel.joined);
  });

  await check('return rate: a member back in week 1 is counted in their cohort, and unfinished weeks are blank', async () => {
    const joinDay = baghdadDay(-20);
    const cohort = overview.returning.find((c) => c.from <= joinDay && joinDay <= c.to);
    assert.ok(cohort, 'no cohort holds the returner');
    assert.ok(cohort.size >= 1);
    assert.ok(cohort.learned[0] >= 1, `week 1 learned ${cohort.learned[0]}`);
    // Week 8 of a cohort from three weeks ago has not happened yet.
    assert.equal(cohort.learned[3], null);
    // The newest cohort has no finished week at all.
    assert.deepEqual(overview.returning.at(-1).learned, [null, null, null, null]);
    // No week of visits can be complete before visits had been counted for one.
    const since = overview.trackingSince;
    for (const c of overview.returning) {
      for (const v of c.visited) if (v !== null) assert.ok(since <= c.from, 'a visited figure from before counting began');
    }
  });

  await check('needs attention: locked creator, banned account, review queue and poor ratings', async () => {
    const a = overview.attention;
    assert.ok(a.creatorsWithoutAgreement.count >= 1);
    // Five are named, the longest waiting first; on a busy database the test's
    // creator can be further down, which the count still includes.
    assert.ok(
      a.creatorsWithoutAgreement.some.some((c) => c.id === creator.id) ||
        a.creatorsWithoutAgreement.count > a.creatorsWithoutAgreement.some.length
    );
    assert.ok(a.creatorsWithoutAgreement.some.length <= 5);
    assert.ok(a.banned >= 1);
    assert.ok(a.inReview >= 1, `in review ${a.inReview}`);
    assert.ok(a.lowRatings7 >= 3, `low ratings ${a.lowRatings7}`);
    assert.ok(a.noUsername >= 1);
    assert.equal(typeof a.deletionsPending, 'number');
  });

  await check('content health: the path, the module and where its learner stopped, the low-rated lesson', async () => {
    let res = await fresh('/admin/overview/content', admin.cookie);
    /* The server builds its content catalog at startup and keeps it for a
       minute, so content seeded straight into the database right after can be
       missing at first. Wait for the catalog and this answer to both expire. */
    if (!res.json.modules.some((m) => m.key === `os:${moduleSlug}`)) {
      console.log('      (content catalog is from before the seed; waiting 62s)');
      await sleep(62_000);
      res = await call('GET', '/admin/overview/content', admin.cookie);
    }
    const path = res.json.paths.find((p) => p.id === pathId);
    assert.ok(path, 'seeded path missing');
    assert.equal(path.title.en, 'Verify Path');
    assert.ok(path.enrolled >= 1);
    assert.ok(!res.json.paths.some((p) => p.id === `verify-review-${RUN}`), 'an unpublished path is listed');
    const mod = res.json.modules.find((m) => m.key === `os:${moduleSlug}`);
    assert.ok(mod, 'seeded module missing');
    assert.equal(mod.title.en, 'Verify Module');
    assert.equal(mod.stops, 3);
    assert.equal(mod.started, 1);
    assert.equal(mod.finished, 0);
    assert.deepEqual(
      { index: mod.stall.index, title: mod.stall.title.en, learners: mod.stall.learners },
      { index: 1, title: 'Lesson Two', learners: 1 }
    );
    const low = res.json.ratings.lowest.find((r) => r.contextId === `verify-ctx-${RUN}`);
    assert.ok(low, 'low-rated lesson missing');
    assert.equal(low.count, 3);
    assert.ok(Math.abs(low.average - 4 / 3) < 0.01);
  });

  await check('member totals: roles, language and the seeded university', async () => {
    const res = await fresh('/admin/overview/members', admin.cookie);
    const m = res.json;
    assert.ok(m.roles.admin >= 1 && m.roles.creator >= 1 && m.roles.user >= 4);
    assert.equal(m.languages.en + m.languages.ar, m.total);
    assert.ok(m.universities.find((u) => u.name === 'University of Baghdad')?.count >= 1);
    assert.equal(m.universities.reduce((s, u) => s + u.count, 0) + m.universityUnset, m.total);
  });

  /* ── The Spotlight ── */

  const moduleId = `verify-module-id-${RUN}`;
  const spot = (over = {}) => ({
    spotlight: { kind: 'path', id: pathId, label: 'new', message: { en: 'Fresh path', ar: 'مسار جديد' }, endsAt: null, ...over },
  });

  await check('spotlight: signed out 401; students and creators cannot read or change the admin side', async () => {
    assert.equal((await call('GET', '/spotlight')).status, 401);
    assert.equal((await call('POST', '/spotlight/dismiss', undefined, { key: 'x' })).status, 401);
    for (const who of [learner, creator]) {
      assert.equal((await call('GET', '/admin/spotlight', who.cookie)).status, 403);
      assert.equal((await call('PUT', '/admin/spotlight', who.cookie, spot())).status, 403);
      assert.equal((await call('PUT', '/admin/spotlight/start-here', who.cookie, { startHere: { kind: 'fundamentals' } })).status, 403);
    }
  });

  await check('spotlight: only published content, sensible dates and plain fields are accepted', async () => {
    const bad = [
      spot({ id: 'no-such-path' }),
      spot({ id: `verify-review-${RUN}` }),
      spot({ kind: 'lesson' }),
      spot({ label: 'urgent' }),
      spot({ endsAt: new Date(Date.now() - 60_000).toISOString() }),
      spot({ endsAt: new Date(Date.now() + 400 * 86_400_000).toISOString() }),
      spot({ endsAt: 'tomorrow' }),
      spot({ message: { en: 'x'.repeat(321), ar: '' } }),
      spot({ message: { en: 'ok', ar: 'ok', html: '<b>' } }),
      { ...spot(), extra: true },
      { spotlight: { ...spot().spotlight, setBy: admin.id } },
      { spotlight: { ...spot().spotlight, id: { $ne: null } } },
    ];
    for (const body of bad) {
      const res = await call('PUT', '/admin/spotlight', admin.cookie, body);
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 120));
      assert.doesNotMatch(res.text, /stack|at \w+ \(/);
    }
    // A message is turned into one plain line: no control or direction characters, at most 160.
    const messy = `Line one\nline\u202e two\u0007 ${'y'.repeat(200)}`;
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot({ message: { en: messy, ar: '<script>alert(1)</script>' } }))).status, 200);
    const saved = (await call('GET', '/admin/spotlight', admin.cookie)).json.spotlight;
    assert.ok(saved.message.en.startsWith('Line one line two y'));
    assert.equal(saved.message.en.length, 160);
    assert.doesNotMatch(saved.message.en, /[\u0000-\u001f\u202e]/);
    // Markup is kept as text: the page prints it, never runs it.
    assert.equal(saved.message.ar, '<script>alert(1)</script>');
  });

  let firstKey;
  await check('spotlight: members see it with no admin details, and the reply is never cached', async () => {
    // From a known start, whatever an earlier run or an admin left behind.
    assert.equal((await call('PUT', '/admin/spotlight/start-here', admin.cookie, { startHere: { kind: 'fundamentals' } })).status, 200);
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot())).status, 200);
    const res = await call('GET', '/spotlight', learner.cookie);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /private, no-store/);
    const { spotlight, dismissed, startHere } = res.json;
    assert.deepEqual(Object.keys(spotlight).sort(), ['endsAt', 'id', 'key', 'kind', 'label', 'message']);
    assert.equal(spotlight.id, pathId);
    assert.deepEqual(spotlight.message, { en: 'Fresh path', ar: 'مسار جديد' });
    assert.equal(dismissed, false);
    assert.deepEqual(startHere, { kind: 'fundamentals' });
    assert.doesNotMatch(res.text, new RegExp(admin.id));
    assert.equal((await call('GET', '/spotlight?x=1', learner.cookie)).status, 400);
    firstKey = spotlight.key;
  });

  await check('spotlight: closing it is per member, needs the current key, and survives a message edit', async () => {
    assert.equal((await call('POST', '/spotlight/dismiss', learner.cookie, { key: 'not-the-key' })).status, 409);
    assert.equal((await call('POST', '/spotlight/dismiss', learner.cookie, { key: firstKey, extra: 1 })).status, 400);
    assert.equal((await call('POST', '/spotlight/dismiss', learner.cookie, { key: firstKey }, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('POST', '/spotlight/dismiss', learner.cookie, { key: firstKey })).status, 200);
    assert.equal((await call('GET', '/spotlight', learner.cookie)).json.dismissed, true);
    assert.equal((await call('GET', '/spotlight', creator.cookie)).json.dismissed, false);
    // Same course, new words: still closed for the learner.
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot({ message: { en: 'Fixed typo', ar: '' }, label: 'recommended' }))).status, 200);
    const again = (await call('GET', '/spotlight', learner.cookie)).json;
    assert.equal(again.spotlight.key, firstKey);
    assert.equal(again.dismissed, true);
    assert.equal(again.spotlight.label, 'recommended');
    // A different course: a new key, so it shows again.
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot({ kind: 'module', id: moduleId }))).status, 200);
    const fresh2 = (await call('GET', '/spotlight', learner.cookie)).json;
    assert.notEqual(fresh2.spotlight.key, firstKey);
    assert.equal(fresh2.dismissed, false);
  });

  await check('spotlight: it stops showing at its end date, and the editor says it ended', async () => {
    const soon = new Date(Date.now() + 3_000).toISOString();
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot({ endsAt: soon }))).status, 200);
    assert.ok((await call('GET', '/spotlight', learner.cookie)).json.spotlight);
    await sleep(3_500);
    assert.equal((await call('GET', '/spotlight', learner.cookie)).json.spotlight, null);
    assert.equal((await call('POST', '/spotlight/dismiss', learner.cookie, { key: firstKey })).status, 409);
    const adminView = (await call('GET', '/admin/spotlight', admin.cookie)).json;
    assert.equal(adminView.ended, true);
    assert.equal(adminView.spotlight.title, 'Verify Path');
  });

  await check('spotlight: removing it clears it for everyone; start here takes published courses only', async () => {
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, { spotlight: null })).status, 200);
    assert.equal((await call('GET', '/spotlight', creator.cookie)).json.spotlight, null);
    assert.equal((await call('PUT', '/admin/spotlight/start-here', admin.cookie, { startHere: { kind: 'path', id: 'nope' } })).status, 400);
    assert.equal((await call('PUT', '/admin/spotlight/start-here', admin.cookie, { startHere: { kind: 'fundamentals', id: 'x' } })).status, 400);
    assert.equal((await call('PUT', '/admin/spotlight/start-here', admin.cookie, { startHere: { kind: 'module', id: moduleId } })).status, 200);
    assert.deepEqual((await call('GET', '/spotlight', learner.cookie)).json.startHere, { kind: 'module', id: moduleId });
    assert.equal((await call('GET', '/admin/spotlight', admin.cookie)).json.startHere.title, 'Verify Module');
    assert.equal((await call('PUT', '/admin/spotlight/start-here', admin.cookie, { startHere: { kind: 'fundamentals' } })).status, 200);
    assert.deepEqual((await call('GET', '/spotlight', learner.cookie)).json.startHere, { kind: 'fundamentals' });
    assert.equal((await call('PUT', '/admin/spotlight', admin.cookie, spot(), { Origin: 'https://evil.example' })).status, 403);
  });

  await check('spotlight changes are in the admin log with what was chosen', async () => {
    const entries = (await call('GET', '/admin/log', admin.cookie)).json.entries.filter((e) => e.actor?.id === admin.id);
    const spots = entries.filter((e) => e.action === 'spotlight_changed');
    assert.ok(spots.some((e) => e.details.cleared === true));
    assert.ok(spots.some((e) => e.details.id === pathId && e.details.title === 'Verify Path'));
    const starts = entries.filter((e) => e.action === 'start_here_changed');
    assert.ok(starts.some((e) => e.details.kind === 'module' && e.details.title === 'Verify Module'));
    assert.ok(starts.some((e) => e.details.kind === 'fundamentals'));
  });

  /* ── The members list ── */

  await check('members: one list, newest first, accounts waiting to be deleted in their place', async () => {
    // The returner joined twenty days ago; put it on the way out.
    await db.collection('users').updateOne(
      { _id: oid(returner.id) },
      { $set: { deletionRequestedAt: new Date(), deletionScheduledFor: new Date(Date.now() + 6 * 86_400_000) } }
    );
    const res = await call('GET', '/admin/users?limit=100', admin.cookie);
    assert.equal(res.status, 200);
    const created = res.json.users.map((u) => Date.parse(u.createdAt));
    assert.deepEqual(created, [...created].sort((a, b) => b - a));
    assert.notEqual(res.json.users[0].id, returner.id);
    assert.ok(res.json.leaving >= 1);
  });

  await check('members: the waiting-to-be-deleted filter shows only those, and bad filters are refused', async () => {
    const res = await call('GET', '/admin/users?filter=leaving', admin.cookie);
    assert.equal(res.status, 200);
    assert.ok(res.json.users.length >= 1);
    assert.ok(res.json.users.every((u) => u.deletionScheduledFor));
    assert.ok(res.json.users.some((u) => u.id === returner.id));
    assert.equal(res.json.total, res.json.leaving);
    // Searched by this run's own address, which no earlier run shares.
    const searched = await call('GET', `/admin/users?filter=leaving&q=${encodeURIComponent(email('returner'))}`, admin.cookie);
    assert.deepEqual(searched.json.users.map((u) => u.id), [returner.id]);
    assert.equal(searched.json.leaving, 1);
    for (const q of ['filter=gone', 'filter[$ne]=x', 'skip=-1', 'limit=abc', 'sort=email', 'q[$regex]=.*']) {
      assert.equal((await call('GET', `/admin/users?${q}`, admin.cookie)).status, 400, q);
    }
    assert.equal((await call('GET', '/admin/users?filter=leaving', learner.cookie)).status, 403);
  });

  await check('admin log: the ban, the tags and the XP award, newest first, with who did them', async () => {
    const res = await call('GET', '/admin/log', admin.cookie);
    const mine = res.json.entries.filter((e) => e.actor?.id === admin.id);
    const kinds = mine.map((e) => e.action);
    for (const k of ['ban_changed', 'tags_changed', 'points_awarded']) assert.ok(kinds.includes(k), `log misses ${k}`);
    const ban = mine.find((e) => e.action === 'ban_changed');
    assert.equal(ban.target.id, banned.id);
    assert.equal(ban.target.name, 'Verify banned');
    assert.equal(ban.details.banned, true);
    assert.equal(mine.find((e) => e.action === 'points_awarded').details.reason, 'Ran a workshop');
    const times = res.json.entries.map((e) => e.at);
    assert.deepEqual(times, [...times].sort().reverse());
  });

  await check('admin log pages: no entry repeated or skipped, ties on the same millisecond included', async () => {
    const at = new Date(Date.now() - 365 * 86_400_000);
    await db.collection('adminactions').insertMany(
      Array.from({ length: 120 }, (_, i) => ({
        actorId: oid(admin.id),
        actorName: 'Verify admin',
        action: 'points_reset',
        details: { affected: i },
        // Forty share each millisecond, so pages break inside a tie.
        at: new Date(at.getTime() - Math.floor(i / 40)),
      }))
    );
    const seen = new Set();
    let cursor = null;
    let pages = 0;
    do {
      const res = await call('GET', `/admin/log${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, admin.cookie);
      assert.equal(res.status, 200);
      for (const e of res.json.entries) {
        assert.ok(!seen.has(e.id), `entry ${e.id} repeated`);
        seen.add(e.id);
      }
      cursor = res.json.next;
      pages += 1;
    } while (cursor && pages < 50);
    assert.equal(cursor, null);
    assert.equal(seen.size, await db.collection('adminactions').countDocuments({}));
  });

  await check('a deleted account leaves the log nameless, and its visits go', async () => {
    // Its deletion request ran out yesterday; signing in again carries it out.
    await db.collection('users').updateOne(
      { _id: oid(leaver.id) },
      { $set: { deletionRequestedAt: new Date(Date.now() - 8 * 86_400_000), deletionScheduledFor: new Date(Date.now() - 86_400_000) } }
    );
    const again = await login('leaver', 'user');
    assert.notEqual(again.id, leaver.id, 'the account was not replaced');
    assert.equal(await db.collection('users').countDocuments({ _id: oid(leaver.id) }), 0);
    assert.equal(await db.collection('activitydays').countDocuments({ userId: oid(leaver.id) }), 0);
    assert.equal(await db.collection('adminactions').countDocuments({ targetId: oid(leaver.id) }), 0);
    const award = await db.collection('adminactions').findOne({ action: 'points_awarded', 'details.reason': 'Ran a workshop', actorId: oid(admin.id) });
    assert.equal(award.targetId, null);
    assert.equal(award.targetName, null);
    const res = await call('GET', '/admin/log', admin.cookie);
    const shown = res.json.entries.find((e) => e.id === String(award._id));
    assert.equal(shown.target, null);
  });

  await check('a banned member made no visit', async () => {
    const user = await db.collection('users').findOne({ _id: oid(banned.id) });
    assert.equal(user.lastSeenAt, undefined);
    assert.equal(await db.collection('activitydays').countDocuments({ userId: oid(banned.id) }), 0);
  });

  await check('many requests at once still record one day and one stamp', async () => {
    const burst = await login('burst', 'user');
    // Any signed-in request counts, refused or not. Kept off /api/auth, whose
    // rate limit (20 in 15 minutes) a few runs in a row would use up.
    const results = await Promise.all(Array.from({ length: 8 }, () => call('GET', '/admin/overview', burst.cookie)));
    for (const r of results) assert.equal(r.status, 403);
    await sleep(600);
    assert.equal(await db.collection('activitydays').countDocuments({ userId: oid(burst.id) }), 1);
    const user = await db.collection('users').findOne({ _id: oid(burst.id) });
    assert.ok(user.lastSeenAt instanceof Date);
    const day = await db.collection('activitydays').findOne({ userId: oid(burst.id) });
    assert.equal(day.day, baghdadDay(0));
    assert.deepEqual(Object.keys(day).sort(), ['_id', 'at', 'day', 'userId']);
  });

  await check('twelve months: 365 days, ten-day-old history inside', async () => {
    const res = await fresh('/admin/overview?range=365', admin.cookie);
    assert.equal(res.status, 200);
    assert.equal(res.json.days.length, 365);
    assert.ok(res.json.days.find((d) => d.day === baghdadDay(-10))?.learned >= 1);
    // Before tracking began, visits are unknown, not zero.
    const before = res.json.days.filter((d) => d.day < res.json.trackingSince);
    assert.ok(before.every((d) => d.visited === null));
  });

  /* ── Trying to get in or out the wrong way ── */

  await check('query operators and arrays in parameters are refused, not run', async () => {
    for (const q of [
      '/admin/overview?range[$gt]=0',
      '/admin/overview?range[]=30',
      '/admin/log?cursor[$ne]=x',
      '/admin/log?cursor[]=a&cursor[]=b',
      `/admin/log?cursor=${'9'.repeat(200)}`,
    ]) {
      assert.equal((await call('GET', q, admin.cookie)).status, 400, q);
    }
  });

  await check('the dashboard endpoints only read: other methods find nothing', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const path of ['/admin/overview', '/admin/overview/content', '/admin/overview/members', '/admin/log']) {
        const res = await call(method, path, admin.cookie, {});
        assert.equal(res.status, 404, `${method} ${path}`);
        assert.doesNotMatch(res.text, /totals|entries|universities/);
      }
    }
  });

  await check('another website cannot read it with an admin cookie', async () => {
    const res = await call('GET', '/admin/overview', admin.cookie, undefined, { Origin: 'https://evil.example' });
    assert.notEqual(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.doesNotMatch(res.text, /totals/);
    // And it cannot change anything either.
    const write = await call('PATCH', `/admin/users/${learner.id}/ban`, admin.cookie, { banned: true }, { Origin: 'https://evil.example' });
    assert.equal(write.status, 403);
    assert.equal((await db.collection('users').findOne({ _id: oid(learner.id) })).isBanned, false);
  });

  await check('an admin who is demoted loses the dashboard on the very next request', async () => {
    const demotable = await login('demoted', 'admin');
    assert.equal((await call('GET', '/admin/overview/members', demotable.cookie)).status, 200);
    await db.collection('users').updateOne({ _id: oid(demotable.id) }, { $set: { role: 'user' } });
    for (const path of adminRoutes) assert.equal((await call('GET', path, demotable.cookie)).status, 403, path);
  });

  await check('tokens that are expired, unsigned, or for a deleted account are refused', async () => {
    if (!JWT_SECRET) {
      console.log('      (VERIFY_JWT_SECRET not set; skipped)');
      return;
    }
    const jwt = requireBackend('jsonwebtoken');
    const expired = jwt.sign({ userId: admin.id }, JWT_SECRET, { expiresIn: -10 });
    const ghost = jwt.sign({ userId: new mongoose.Types.ObjectId().toString() }, JWT_SECRET, { expiresIn: 600 });
    const wrongKey = jwt.sign({ userId: admin.id }, `${JWT_SECRET}-not`, { expiresIn: 600 });
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ userId: admin.id })).toString('base64url')}.`;
    for (const [name, token] of Object.entries({ expired, ghost, wrongKey, unsigned })) {
      assert.equal((await call('GET', '/admin/overview', `academy_token=${token}`)).status, 401, name);
      assert.equal((await call('GET', '/admin/overview', undefined, undefined, { Authorization: `Bearer ${token}` })).status, 401, `${name} (header)`);
    }
    // The real secret and a live admin still work, so the refusals above mean something.
    const good = jwt.sign({ userId: admin.id }, JWT_SECRET, { expiresIn: 600 });
    assert.equal((await call('GET', '/admin/overview/members', `academy_token=${good}`)).status, 200);
  });

  await check('a change that needs a Google confirmation is refused without one, and not logged', async () => {
    const before = await db.collection('adminactions').countDocuments({});
    assert.equal((await call('PATCH', `/admin/users/${learner.id}/role`, admin.cookie, { role: 'admin' })).status, 400);
    assert.equal((await call('DELETE', `/admin/users/${learner.id}`, admin.cookie, {})).status, 400);
    assert.equal((await db.collection('users').findOne({ _id: oid(learner.id) })).role, 'user');
    assert.equal(await db.collection('adminactions').countDocuments({}), before);
  });

  await check('certificate withdraw, restore and reissue are logged with the member and the path', async () => {
    const code = (RUN + '0'.repeat(32)).replace(/[^a-f0-9]/g, 'a').slice(0, 32);
    await db.collection('certificates').insertOne({
      code, userId: oid(learner.id), ownerId: contentOwner, pathId, pathSlug: '', name: 'Verify Learner',
      pathTitle: 'Verify Path', difficulty: 'Beginner', stepCount: 1, lessonCount: 1, minutes: 10, syllabus: [],
      practical: false, distinction: false, scorePercent: 90, attemptId: new mongoose.Types.ObjectId(),
      pathCompletedAt: new Date(), issuedAt: new Date(),
    });
    assert.equal((await call('POST', `/certificates/admin/${code}/revoke`, admin.cookie, { reason: 'Shared answers' })).status, 200);
    assert.equal((await call('POST', `/certificates/admin/${code}/restore`, admin.cookie, {})).status, 200);
    assert.equal((await call('POST', `/certificates/admin/${code}/reissue`, admin.cookie, { name: 'Verify Learner Two' })).status, 200);
    // Students cannot.
    assert.equal((await call('POST', `/certificates/admin/${code}/revoke`, learner.cookie, { reason: 'Nope nope' })).status, 403);
    const log = (await call('GET', '/admin/log', admin.cookie)).json.entries.filter((e) => e.details?.code === code);
    assert.deepEqual(log.map((e) => e.action).sort(), ['certificate_reissued', 'certificate_restored', 'certificate_revoked']);
    for (const e of log) {
      assert.equal(e.target.id, learner.id);
      assert.equal(e.details.path, 'Verify Path');
      assert.equal(e.actor.id, admin.id);
    }
    assert.equal(log.find((e) => e.action === 'certificate_revoked').details.reason, 'Shared answers');
    assert.equal(log.find((e) => e.action === 'certificate_reissued').target.name, 'Verify Learner Two');
  });

  await check('admin routes outside /api/admin are never cached either', async () => {
    for (const path of [`/certificates/admin?pathId=${pathId}`, '/content/admin/builtin-answers', '/content/admin/items']) {
      const res = await call('GET', path, admin.cookie);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('cache-control') ?? '', /private, no-store/, path);
      assert.equal((await call('GET', path, learner.cookie)).status, 403, `${path} as a student`);
    }
  });

  await check('responses carry the standard protective headers', async () => {
    const res = await call('GET', '/admin/overview/members', admin.cookie);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('content-security-policy'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  await check('the rest of /api/admin is never cached either', async () => {
    const res = await call('GET', '/admin/users?limit=1', admin.cookie);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
  });

  console.log(`\n${passed} checks passed.`);
} catch (err) {
  console.error(`\nFAILED after ${passed} checks:`, err);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
