/* ─── Check profile pictures against a running backend ───
 *
 * That a member can upload, change and remove their own picture and nobody
 * else's; that only a small clean copy is ever stored, whatever is sent; that
 * a picture is deleted once its account lets go of it, even if storage fails
 * or the server stops half way; and that the rest of the Academy keeps running
 * if pictures cannot be opened at all.
 *
 * Starts its own backend (from backend/dist), its own uploads folder and its
 * own stand-in for Cloudflare R2. Needs only a real, THROWAWAY MongoDB:
 *
 *   VERIFY_MONGO_URI=mongodb://127.0.0.1:27017/cyberkhana-verify-avatars \
 *   npm run verify:avatars
 *
 * It writes test accounts into that database, so it refuses any database whose
 * name does not contain "verify". verify-file-storage.mjs checks how requests
 * to R2 are signed; this one takes them as they come.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MONGO = process.env.VERIFY_MONGO_URI ?? '';
if (!MONGO || !/verify/i.test(new URL(MONGO).pathname)) {
  console.error('Set VERIFY_MONGO_URI to a throwaway database whose name contains "verify".');
  process.exit(2);
}
const BACKEND = fileURLToPath(new URL('../backend/', import.meta.url));
const requireBackend = createRequire(path.join(BACKEND, 'package.json'));
const mongoose = requireBackend('mongoose');
const sharp = requireBackend('sharp');
const RUN = Date.now().toString(36);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-avatars-'));
const uploads = path.join(temp, 'uploads');

/* ── The stand-in for R2, and for the public address in front of it ── */
const objects = new Map();
let refuse = () => false;
const r2 = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c)).on('end', () => {
    const key = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (refuse(req)) return res.writeHead(400).end('refused');
    if (req.method === 'PUT') {
      const body = Buffer.concat(chunks);
      objects.set(key, { body, type: req.headers['content-type'], cache: req.headers['cache-control'] });
      return res.writeHead(200, { etag: `"${crypto.createHash('md5').update(body).digest('hex')}"` }).end();
    }
    if (req.method === 'DELETE') { objects.delete(key); return res.writeHead(204).end(); }
    return res.writeHead(objects.has(key) ? 200 : 404).end();
  });
});
const publicSite = http.createServer((req, res) => {
  const found = objects.get(`/public-test${req.url}`);
  if (!found) return res.writeHead(404).end();
  return res.writeHead(200, { 'content-type': found.type, 'cache-control': found.cache }).end(found.body);
});
const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));
const R2 = { R2_ENDPOINT: await listen(r2), R2_PUBLIC_URL: await listen(publicSite), R2_PRIVATE_BUCKET: 'private-test', R2_PUBLIC_BUCKET: 'public-test', R2_ACCESS_KEY_ID: 'verify-key', R2_SECRET_ACCESS_KEY: 'verify-secret' };

/* ── Loaded into the backend before it starts ──
 * Google's answer to a sign-in, read from the token itself; and, when asked, a
 * picture library that will not load. */
const preload = path.join(temp, 'preload.cjs');
fs.writeFileSync(preload, `
  const Module = require('module');
  const load = Module._load;
  Module._load = function (name, ...rest) {
    if (name === 'sharp' && process.env.VERIFY_NO_SHARP) throw new Error('Could not load the "sharp" module');
    const loaded = load.call(this, name, ...rest);
    if (name === 'google-auth-library') loaded.OAuth2Client.prototype.verifyIdToken = async ({ idToken }) =>
      ({ getPayload: () => JSON.parse(Buffer.from(idToken, 'base64url').toString()) });
    return loaded;
  };`);

/* ── The backend ── */
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('R2_')));
const port = 5800 + Math.floor(Math.random() * 150);
const API = `http://127.0.0.1:${port}`;
const base = { ...clean, NODE_ENV: 'development', TRUST_PROXY: '1', ALLOW_DEV_LOGIN: 'true', PORT: String(port), MONGODB_URI: MONGO, UPLOADS_DIR: uploads,
  JWT_SECRET: crypto.randomBytes(32).toString('hex'), BACKEND_PUBLIC_URL: API, GOOGLE_CLIENT_ID: 'verify-client' };
let backend = null;
let log = '';
async function stop() {
  if (!backend || backend.exitCode !== null) return;
  const gone = new Promise((ok) => backend.once('exit', ok));
  backend.kill();
  await gone;
}
async function start(extra) {
  await stop();
  log = '';
  backend = spawn(process.execPath, ['--require', preload, 'dist/index.js'], { cwd: BACKEND, env: { ...base, ...extra } });
  for (const stream of [backend.stdout, backend.stderr]) stream.on('data', (d) => (log += d));
  for (let i = 0; i < 200; i++) {
    if (await fetch(`${API}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`The backend did not start:\n${log}`);
}
async function until(what, test) {
  for (let i = 0; i < 100; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Waited too long for: ${what}`);
}

/* ── Members ──
 * Every request comes from an address of its own, so the limit on signing in,
 * which is counted by address, does not stop the checks. */
const from = () => ({ 'X-Forwarded-For': `10.${[0, 0, 0].map(() => crypto.randomInt(1, 250)).join('.')}` });
const call = (method, route, cookie, body) => fetch(`${API}/api${route}`, { method, headers: { ...from(), 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) });
const session = async (res) => {
  assert.equal(res.status, 200, `sign-in answered ${res.status}`);
  return { cookie: (res.headers.get('set-cookie') ?? '').split(';')[0], user: (await res.json()).user };
};
const devLogin = async (who, role = 'user') => session(await call('POST', '/auth/dev-login', '', { email: `${who}-${RUN}@verify.local`, displayName: `Verify ${who}`, role }));
const googleLogin = async (who, picture) => session(await call('POST', '/auth/google', '', {
  credential: Buffer.from(JSON.stringify({ sub: `g-${who}-${RUN}`, email: `${who}-${RUN}@verify.local`, email_verified: true, name: `Verify ${who}`, picture })).toString('base64url') }));
const send = (body, { cookie, name = 'photo.jpg', type = 'image/jpeg', field = 'picture', extra = {} } = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  form.append(field, new Blob([body], { type }), name);
  return fetch(`${API}/api/uploads/avatar`, { method: 'POST', body: form, headers: { ...from(), ...(cookie ? { cookie } : {}) } });
};
const put = async (member, body = photo) => {
  const res = await send(body, { cookie: member.cookie });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json()).avatarUrl;
};
const me = async (member) => (await (await call('GET', '/auth/me', member.cookie)).json()).user;
const refused = async (res, status, code) => {
  const body = await res.json();
  assert.deepEqual([res.status, body.code], [status, code]);
  assert.ok(body.error);
};

/* ── What is stored ── */
const nameIn = (url) => url.split('/').pop();
const onDisk = () => fs.readdirSync(uploads, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
const inBucket = () => [...objects.keys()].map(nameIn).sort();
const NAME = /\/uploads\/avatars\/[a-f0-9]{32}\.webp$/;

/* ── The pictures ── */
const CAMERA = 'VerifyCam 3000';
const HIDDEN = 'SECRET-AFTER-THE-PICTURE';
const noise = (width, height) => sharp(crypto.randomBytes(width * height * 3), { raw: { width, height, channels: 3 } });
const plain = (width, height, background, channels = 3) => sharp({ create: { width, height, channels, background }, limitInputPixels: false });
/* A phone photo: taken sideways (orientation 6), red on the left as stored so
   red on top when the right way up, with a camera, a place, and text after the
   end of the picture. */
const photo = Buffer.concat([
  await plain(1600, 1200, '#0000ff')
    .composite([{ input: await plain(800, 1200, '#ff0000').png().toBuffer(), left: 0, top: 0 }])
    .withExif({ IFD0: { Make: CAMERA }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '36/1 11/1 24/1', GPSLongitudeRef: 'E', GPSLongitude: '44/1 0/1 33/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg().toBuffer(),
  Buffer.from(HIDDEN),
]);
const second = await plain(300, 700, '#00ff00').png().toBuffer();
const clear = await plain(500, 500, { r: 0, g: 0, b: 0, alpha: 0 }, 4).webp().toBuffer();
const huge = await plain(8000, 8000, '#123456').png().toBuffer();
const tooLarge = await noise(1400, 1100).png().toBuffer();
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>');
const damaged = (await noise(900, 900).jpeg().toBuffer()).subarray(0, 60_000);

let passed = 0;
async function check(name, fn) { await fn(); passed += 1; console.log(`  ok  ${name}`); }

await mongoose.connect(MONGO);
const db = mongoose.connection.db;
const reviews = db.collection('avatarreviews');
const users = db.collection('users');
try {
  await check('the test pictures are what they claim to be', async () => {
    const meta = await sharp(photo).metadata();
    assert.equal(meta.orientation, 6);
    assert.ok(meta.exif.includes(CAMERA) && photo.includes(HIDDEN));
    assert.ok(meta.exif.includes(Buffer.from([0x25, 0x88])) || meta.exif.includes(Buffer.from([0x88, 0x25])), 'has a place');
    assert.ok(tooLarge.length > 2 * 1024 * 1024 && huge.length < 1024 * 1024);
  });

  /* ── On the disk, as in local development ── */
  await start({});
  await check('without a bucket, a picture is kept in its own folder and opens', async () => {
    const ann = await devLogin('ann');
    const url = await put(ann);
    assert.match(url, NAME);
    assert.deepEqual(fs.readdirSync(path.join(uploads, 'avatars')), [nameIn(url)]);
    const got = await fetch(url);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'image/webp');
    assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(got.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal(got.headers.get('cache-control'), 'public, max-age=86400');
    for (const p of ['..%2F..%2Fpackage.json', '..%5C..%5Cpackage.json', `${'a'.repeat(32)}.webp`, '.env']) assert.equal((await fetch(`${API}/uploads/avatars/${p}`)).status, 404, p);
    assert.equal((await call('PATCH', '/auth/profile', ann.cookie, { avatarUrl: '' })).status, 200);
    assert.deepEqual(onDisk(), []);
    assert.equal((await fetch(url)).status, 404);
  });

  /* ── In the bucket, as on the live site ── */
  await start(R2);
  const admin = await devLogin('admin', 'admin');
  const sam = await devLogin('sam');
  const kim = await devLogin('kim');
  let samUrl;
  let kimUrl;

  await check('a photo becomes a small square with its place, camera and hidden text gone', async () => {
    samUrl = await put(sam);
    assert.match(samUrl, NAME);
    assert.ok(samUrl.startsWith(`${R2.R2_PUBLIC_URL}/uploads/avatars/`));
    for (const word of ['photo', 'sam', String(sam.user.id)]) assert.ok(!new URL(samUrl).pathname.includes(word), `the name says ${word}`);
    const res = await fetch(samUrl);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=86400');
    const stored = Buffer.from(await res.arrayBuffer());
    const meta = await sharp(stored).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height, meta.exif, meta.xmp, meta.iptc, meta.orientation], ['webp', 384, 384, undefined, undefined, undefined, undefined]);
    for (const text of [CAMERA, HIDDEN, 'Exif', 'EXIF']) assert.ok(!stored.includes(text), `${text} is still in the file`);
    const at = async (left, top) => [...(await sharp(stored).extract({ left, top, width: 1, height: 1 }).raw().toBuffer())];
    const [top, bottom] = [await at(190, 40), await at(190, 340)];
    assert.ok(top[0] > 200 && top[2] < 60 && bottom[2] > 200 && bottom[0] < 60, `the right way up: ${top} above ${bottom}`);
    assert.ok(stored.length < 60_000);
    assert.deepEqual(onDisk(), [], 'nothing stays on the server');
  });

  await check('PNG and WebP work, and see-through parts get the dark plate', async () => {
    const pat = await devLogin('pat');
    await put(pat, second);
    const stored = Buffer.from(await (await fetch(await put(pat, clear))).arrayBuffer());
    const { channels } = await sharp(stored).stats();
    assert.equal((await sharp(stored).metadata()).hasAlpha, false);
    assert.ok(Math.abs(channels[0].mean - 11) < 6 && Math.abs(channels[2].mean - 32) < 6, channels.map((c) => c.mean).join());
    await call('PATCH', '/auth/profile', pat.cookie, { avatarUrl: '' });
    assert.deepEqual(inBucket(), [nameIn(samUrl)]);
  });

  await check('it shows at once on the account, the leaderboard and the public profile', async () => {
    assert.equal((await me(sam)).avatarUrl, samUrl);
    assert.ok(!('avatarFile' in (await me(sam))), 'the file name on record is not sent out');
    // The board is for members who have started learning.
    await users.updateOne({ _id: new mongoose.Types.ObjectId(String(sam.user.id)) }, { $set: { points: 9e6, pointsRaw: 9e6 } });
    for (const route of ['/leaderboard', `/users/${sam.user.id}`]) {
      const text = await (await call('GET', route, kim.cookie)).text();
      assert.ok(text.includes(samUrl), route);
      assert.ok(!text.includes('avatarFile'), route);
    }
  });

  await check('nothing that is not a sound JPEG, PNG or WebP is accepted', async () => {
    const lee = await devLogin('lee');
    const { cookie } = lee;
    await refused(await send(tooLarge, { cookie, name: 'big.png', type: 'image/png' }), 413, 'AVATAR_TOO_LARGE');
    await refused(await send(Buffer.from('MZ this is a program'), { cookie, name: 'me.jpg' }), 415, 'AVATAR_TYPE');
    await refused(await send(svg, { cookie, name: 'me.svg', type: 'image/svg+xml' }), 415, 'AVATAR_TYPE');
    await refused(await send(svg, { cookie, name: 'me.png', type: 'image/png' }), 415, 'AVATAR_TYPE');
    await refused(await send(await sharp(second).gif().toBuffer(), { cookie, name: 'me.gif', type: 'image/gif' }), 415, 'AVATAR_TYPE');
    await refused(await send(damaged, { cookie }), 422, 'AVATAR_UNREADABLE');
    await refused(await send(Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), crypto.randomBytes(5000)]), { cookie }), 422, 'AVATAR_UNREADABLE');
    await refused(await send(huge, { cookie, name: 'huge.png', type: 'image/png' }), 422, 'AVATAR_DIMENSIONS');
    await refused(await send(Buffer.alloc(0), { cookie }), 415, 'AVATAR_TYPE');
    assert.equal((await me(lee)).avatarUrl ?? '', '');
    assert.deepEqual(inBucket(), [nameIn(samUrl)]);
    assert.deepEqual(onDisk(), []);
  });

  await check('signed out, nothing is received', async () => {
    assert.equal((await send(photo)).status, 401);
    assert.equal((await send(photo, { cookie: 'ck_token=made-up' })).status, 401);
    assert.deepEqual(inBucket(), [nameIn(samUrl)]);
  });

  await check("nobody can change, take or remove someone else's picture", async () => {
    await refused(await send(second, { cookie: kim.cookie, extra: { userId: String(sam.user.id) } }), 400, 'AVATAR_FAILED');
    await refused(await send(second, { cookie: kim.cookie, field: 'image' }), 400, 'AVATAR_FAILED');
    for (const avatarUrl of [samUrl, 'https://example.com/a.png', `${R2.R2_PUBLIC_URL}/uploads/avatars/${'a'.repeat(32)}.webp`, 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'avatar:../x']) {
      assert.equal((await call('PATCH', '/auth/profile', kim.cookie, { avatarUrl })).status, 400, avatarUrl);
    }
    const sneaky = await call('PATCH', '/auth/profile', kim.cookie, { avatarFile: `avatars/${nameIn(samUrl)}` });
    assert.equal(sneaky.status, 400);
    assert.equal((await call('DELETE', `/admin/users/${sam.user.id}/picture`, kim.cookie)).status, 403);
    assert.equal((await call('DELETE', `/admin/users/${sam.user.id}/picture`)).status, 401);
    kimUrl = await put(kim, second);
    assert.equal((await me(sam)).avatarUrl, samUrl);
    assert.equal((await fetch(samUrl)).status, 200);
  });

  await check('saving the rest of the profile leaves the picture alone', async () => {
    const res = await call('PATCH', '/auth/profile', sam.cookie, { displayName: 'Sam', avatarUrl: samUrl });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).user.avatarUrl, samUrl);
    assert.equal((await fetch(samUrl)).status, 200);
  });

  await check('changing a picture gives a new address and deletes the old file', async () => {
    const before = samUrl;
    samUrl = await put(sam, second);
    assert.notEqual(samUrl, before);
    assert.equal((await fetch(before)).status, 404);
    assert.deepEqual(inBucket(), [nameIn(samUrl), nameIn(kimUrl)].sort());
  });

  await check('two uploads at the same moment leave one file, the one shown', async () => {
    const jo = await devLogin('jo');
    await Promise.all([put(jo), put(jo, second), put(jo, clear)]);
    const shown = (await me(jo)).avatarUrl;
    assert.deepEqual(inBucket(), [nameIn(samUrl), nameIn(kimUrl), nameIn(shown)].sort());
    assert.equal((await call('PATCH', '/auth/profile', jo.cookie, { avatarUrl: 'avatar:operator' })).status, 200);
    assert.equal((await me(jo)).avatarUrl, 'avatar:operator');
    assert.deepEqual(inBucket(), [nameIn(samUrl), nameIn(kimUrl)].sort(), 'choosing a built-in one deletes the upload');
  });

  await check('signing in again keeps an uploaded picture, and removing it offers the Google one', async () => {
    const google = 'https://lh3.googleusercontent.com/a/one=s96-c';
    const gia = await googleLogin('gia', google);
    assert.equal(gia.user.avatarUrl, google);
    const url = await put(gia);
    const again = await googleLogin('gia', `${google}2`);
    assert.equal(again.user.avatarUrl, url);
    assert.equal(again.user.googlePhotoUrl, `${google}2`);
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await call('PATCH', '/auth/profile', again.cookie, { avatarUrl: `${google}2` })).status, 200);
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await googleLogin('gia', `${google}2`)).user.avatarUrl, `${google}2`);
    const back = await devLogin('sam');
    assert.equal(back.user.avatarUrl, samUrl);
  });

  await check('an admin can take a picture down, and it is written in the log', async () => {
    const max = await devLogin('max');
    const url = await put(max);
    const res = await call('DELETE', `/admin/users/${max.user.id}/picture`, admin.cookie);
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await me(max)).avatarUrl ?? '', '');
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await call('DELETE', `/admin/users/${max.user.id}/picture`, admin.cookie)).status, 400, 'nothing left to remove');
    assert.equal((await call('DELETE', '/admin/users/nobody/picture', admin.cookie)).status, 404);
    const { entries } = await (await call('GET', '/admin/log', admin.cookie)).json();
    const entry = entries.find((e) => e.action === 'picture_removed');
    assert.equal(entry?.target?.id, String(max.user.id));
    const viaGoogle = await googleLogin('ned', 'https://lh3.googleusercontent.com/a/ned');
    assert.equal((await call('DELETE', `/admin/users/${viaGoogle.user.id}/picture`, admin.cookie)).status, 200);
    assert.equal((await googleLogin('ned', 'https://lh3.googleusercontent.com/a/ned')).user.avatarUrl ?? '', '', 'signing in does not bring it back');
  });

  await check('if storage refuses a new picture, the old one stays and nothing is left behind', async () => {
    refuse = (req) => req.method === 'PUT';
    await refused(await send(photo, { cookie: sam.cookie }), 502, 'AVATAR_FAILED');
    refuse = () => false;
    assert.equal((await me(sam)).avatarUrl, samUrl);
    assert.deepEqual(inBucket(), [nameIn(samUrl), nameIn(kimUrl)].sort());
    assert.deepEqual(onDisk(), []);
  });

  await check('no more than 10 uploads in 10 minutes, counted for each member', async () => {
    const ray = await devLogin('ray');
    const answers = await Promise.all(Array.from({ length: 11 }, () => send(svg, { cookie: ray.cookie })));
    assert.deepEqual(answers.map((r) => r.status).sort(), [...Array(10).fill(415), 429]);
    await refused(answers.find((r) => r.status === 429), 429, 'RATE_LIMITED');
    assert.equal((await send(svg, { cookie: kim.cookie })).status, 415, 'others are not held up');
  });

  /* ── Things that go wrong, put right at the next start ── */
  await check('a file storage would not delete, or that nobody claimed, goes later; one in use never does', async () => {
    refuse = (req) => req.method === 'DELETE';
    const stuck = kimUrl;
    kimUrl = await put(kim);
    refuse = () => false;
    assert.ok(inBucket().includes(nameIn(stuck)), 'still there for now');
    assert.equal((await me(kim)).avatarUrl, kimUrl);
    const lost = `${crypto.randomBytes(16).toString('hex')}.webp`;
    objects.set(`/public-test/uploads/avatars/${lost}`, { body: second, type: 'image/webp', cache: '' });
    await reviews.insertOne({ file: `avatars/${lost}`, dueAt: new Date(Date.now() - 1000) });
    await reviews.updateOne({ file: `avatars/${nameIn(samUrl)}` }, { $set: { dueAt: new Date(Date.now() - 1000) } }, { upsert: true });
    await start(R2);
    await until('the sweep', async () => (await reviews.countDocuments({ dueAt: { $lte: new Date() } })) === 0);
    assert.deepEqual(inBucket(), [nameIn(samUrl), nameIn(kimUrl)].sort());
  });

  await check("a deleted account's picture goes with it, and nobody else's does", async () => {
    await users.updateOne({ _id: new mongoose.Types.ObjectId(String(kim.user.id)) }, { $set: { deletionRequestedAt: new Date(Date.now() - 9e8), deletionScheduledFor: new Date(Date.now() - 1000) } });
    // Naming someone else's picture in a draft must not get it deleted.
    await db.collection('contentbuckets').insertOne({ ownerId: new mongoose.Types.ObjectId(String(kim.user.id)), bucket: 'standalone-modules', items: [{ id: 'd', status: 'draft', body: `![x](${samUrl})` }] });
    await start(R2);
    await until('the deletion', () => /account\.deleted/.test(log));
    await until('the picture', () => inBucket().length === 1);
    assert.deepEqual(inBucket(), [nameIn(samUrl)]);
    assert.equal(await users.countDocuments({ _id: new mongoose.Types.ObjectId(String(kim.user.id)) }), 0);
  });

  await check('if pictures cannot be opened here, only uploading stops', async () => {
    await start({ ...R2, VERIFY_NO_SHARP: '1' });
    assert.match(log, /avatar\.decoder_unavailable/);
    await refused(await send(photo, { cookie: sam.cookie }), 503, 'AVATAR_UNAVAILABLE');
    assert.equal((await me(sam)).avatarUrl, samUrl);
    assert.equal((await call('GET', '/leaderboard', sam.cookie)).status, 200);
    assert.equal((await call('PATCH', '/auth/profile', sam.cookie, { avatarUrl: '', bio: 'hello' })).status, 200);
    assert.deepEqual(inBucket(), [], 'removing one still works');
    assert.equal(backend.exitCode, null);
  });
  console.log(`\n${passed} checks passed`);
} catch (error) {
  console.error(error);
  console.error(`\nLast backend output:\n${log.split('\n').slice(-8).join('\n')}`);
  process.exitCode = 1;
} finally {
  await stop();
  await mongoose.disconnect();
  for (const s of [r2, publicSite]) { s.closeAllConnections(); s.close(); }
  fs.rmSync(temp, { recursive: true, force: true });
}
