/* ─── Check uploads and downloads against a running backend ───
 *
 * That new images and lab files go to their buckets and leave nothing on the
 * server, that lab files need a signed-in member, that links from before the
 * buckets still work, that a deleted account's files go with it, and that the
 * copy tool never deletes a file it has not safely stored.
 *
 * Starts its own backend (from backend/dist) and its own stand-in for
 * Cloudflare R2, which works out every request's signature for itself instead
 * of trusting it. Needs only a real, THROWAWAY MongoDB:
 *
 *   VERIFY_MONGO_URI=mongodb://127.0.0.1:27017/cyberkhana-verify-files \
 *   npm run verify:files
 *
 * It writes test accounts and content into that database, so it refuses any
 * database whose name does not contain "verify".
 */
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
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
const RUN = Date.now().toString(36);
const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-uploads-'));
const hex = () => crypto.randomBytes(16).toString('hex');

/* ── The stand-in for R2, and for the public address in front of one bucket ── */
const KEY = { id: 'verify-key', secret: 'verify-secret' };
const objects = new Map();
let refuse = () => false;
const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const strict = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

function signatureProblem(req) {
  const url = new URL(req.url, 'http://x');
  if (url.search.includes('+')) return 'a space written as +';
  const q = url.searchParams;
  const link = q.has('X-Amz-Signature');
  const [credential, signedHeaders, signature] = link
    ? [q.get('X-Amz-Credential'), q.get('X-Amz-SignedHeaders'), q.get('X-Amz-Signature')]
    : (/Credential=([^,]+), ?SignedHeaders=([^,]+), ?Signature=([0-9a-f]+)/.exec(req.headers.authorization ?? '') ?? []).slice(1);
  if (!credential) return 'no signature';
  const [id, day, region, service] = credential.split('/');
  const date = link ? q.get('X-Amz-Date') : req.headers['x-amz-date'];
  const query = [...q].filter(([k]) => k !== 'X-Amz-Signature').map(([k, v]) => `${strict(k)}=${strict(v)}`).sort().join('&');
  const headers = signedHeaders.split(';').map((h) => `${h}:${String(req.headers[h]).trim().replace(/\s+/g, ' ')}\n`).join('');
  const body = link ? 'UNSIGNED-PAYLOAD' : req.headers['x-amz-content-sha256'];
  const canonical = [req.method, decodeURIComponent(url.pathname).split('/').map(strict).join('/'), query, headers, signedHeaders, body].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', date, `${day}/${region}/${service}/aws4_request`, sha(canonical)].join('\n');
  const key = [day, region, service, 'aws4_request'].reduce(hmac, `AWS4${KEY.secret}`);
  return id === KEY.id && hmac(key, toSign).toString('hex') === signature ? null : 'SignatureDoesNotMatch';
}

const reply = (req, res, found, disposition) => {
  if (!found) return res.writeHead(404).end('NoSuchKey');
  const headers = { etag: found.etag, 'content-length': found.body.length, 'content-type': found.type };
  if (found.cache) headers['cache-control'] = found.cache;
  if (disposition ?? found.disposition) headers['content-disposition'] = disposition ?? found.disposition;
  res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : found.body);
};
const r2 = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c)).on('end', () => {
    const problem = signatureProblem(req);
    if (problem) return res.writeHead(403).end(problem);
    const url = new URL(req.url, 'http://x');
    const key = decodeURIComponent(url.pathname);
    if (refuse(req)) return res.writeHead(400).end('refused');
    if (req.method === 'PUT') {
      const body = Buffer.concat(chunks);
      assert.equal(req.headers['content-length'], String(body.length), 'R2 needs the length up front');
      const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
      objects.set(key, { body, etag, type: req.headers['content-type'], cache: req.headers['cache-control'], disposition: req.headers['content-disposition'] });
      return res.writeHead(200, { etag }).end();
    }
    if (req.method === 'DELETE') { objects.delete(key); return res.writeHead(204).end(); }
    return reply(req, res, objects.get(key), url.searchParams.get('response-content-disposition') ?? undefined);
  });
});
const publicSite = http.createServer((req, res) => reply(req, res, objects.get(`/public-test${req.url}`)));
const listen = (server) => new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`)));

/* ── The backend ── */
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('R2_')));
const port = 5300 + Math.floor(Math.random() * 500);
const API = `http://127.0.0.1:${port}`;
const base = { ...clean, NODE_ENV: 'development', ALLOW_DEV_LOGIN: 'true', PORT: String(port), MONGODB_URI: MONGO, UPLOADS_DIR: uploads,
  JWT_SECRET: crypto.randomBytes(32).toString('hex'), BACKEND_PUBLIC_URL: API };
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
  backend = spawn(process.execPath, ['dist/index.js'], { cwd: BACKEND, env: { ...base, ...extra } });
  for (const stream of [backend.stdout, backend.stderr]) stream.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${API}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`The backend did not start:\n${log}`);
}
const tool = (env, ...args) => new Promise((ok) => execFile(process.execPath, ['dist/scripts/moveUploads.js', ...args], { cwd: BACKEND, env: { ...base, ...env } },
  (error, stdout, stderr) => ok({ code: error ? error.code : 0, out: stdout + stderr })));

async function login(who, role) {
  const res = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${who}-${RUN}@verify.local`, displayName: `Verify ${who}`, role }) });
  assert.equal(res.status, 200, `dev-login answered ${res.status}`);
  return (res.headers.get('set-cookie') ?? '').split(';')[0];
}
const upload = (route, field, name, body, type, cookie) => {
  const form = new FormData();
  form.append(field, new Blob([body], { type }), name);
  return fetch(`${API}/api/uploads${route}`, { method: 'POST', body: form, headers: cookie ? { cookie } : {} });
};
const open = (url, cookie) => fetch(url, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const bytes = async (res) => Buffer.from(await res.arrayBuffer());
const follow = async (url, cookie) => { const r = await open(url, cookie); return r.status === 302 ? fetch(r.headers.get('location')) : r; };
const onDisk = () => fs.readdirSync(uploads, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
const nameIn = (url) => url.split('/').pop();

let passed = 0;
async function check(name, fn) { await fn(); passed += 1; console.log(`  ok  ${name}`); }

const R2 = { R2_ENDPOINT: await listen(r2), R2_PUBLIC_URL: await listen(publicSite), R2_PRIVATE_BUCKET: 'private-test', R2_PUBLIC_BUCKET: 'public-test', R2_ACCESS_KEY_ID: KEY.id, R2_SECRET_ACCESS_KEY: KEY.secret };
const png = crypto.randomBytes(40_000);
const capture = crypto.randomBytes(3_000_000);
const arabic = 'ملف التحدي (1).pcap';
const saved = {};

await mongoose.connect(MONGO);
const db = mongoose.connection.db;
try {
  /* ── Without keys: the disk, as in local development ── */
  await start({});
  const admin = await login('admin', 'admin');
  const student = await login('student', 'user');

  await check('without keys, uploads stay on the disk and still open', async () => {
    assert.match(log, /"storage.ready","uploads":"local disk"/);
    saved.oldImage = (await (await upload('', 'image', 'a.png', png, 'image/png', admin)).json()).url;
    saved.oldLab = (await (await upload('/lab-resource', 'file', 'old.zip', capture, 'application/zip', admin)).json()).url;
    assert.deepEqual(onDisk(), [nameIn(saved.oldImage), nameIn(saved.oldLab)].sort());
    const image = await open(saved.oldImage);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(image.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.match(image.headers.get('cache-control'), /max-age=31536000, immutable/);
    assert.ok((await bytes(image)).equals(png));
  });

  await check('a lab file needs a signed-in member, however its address is written', async () => {
    assert.equal((await open(saved.oldLab)).status, 401);
    const file = await open(saved.oldLab, student);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-disposition'), 'attachment');
    assert.equal(file.headers.get('content-type'), 'application/octet-stream');
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(file.headers.get('cache-control'), 'private, no-store');
    assert.ok((await bytes(file)).equals(capture));
    const name = nameIn(saved.oldLab);
    for (const p of [`lab%2Dresources/${name}`, `lab-resources%2F${name}`, `lab-resources%5C${name}`, `x/%2e%2e/lab-resources/${name}`, `//lab-resources/${name}`, `LAB-RESOURCES/${name}`]) {
      const status = (await open(`${API}/uploads/${p}`)).status;
      assert.ok(status === 401 || status === 404, `${p} answered ${status}`);
    }
    for (const p of ['..%2F..%2Fpackage.json', '.env', 'lab-resources/..%2F..%2Fpackage.json']) assert.equal((await open(`${API}/uploads/${p}`, student)).status, 404, p);
  });

  /* ── With keys ── */
  await start(R2);
  await check('an image goes to the public bucket and is read from its own address', async () => {
    assert.match(log, /"storage.ready","uploads":"r2"/);
    const res = await upload('', 'image', 'b.png', png, 'image/png', admin);
    assert.equal(res.status, 200);
    saved.newImage = (await res.json()).url;
    assert.ok(saved.newImage.startsWith(`${R2.R2_PUBLIC_URL}/uploads/`));
    const image = await fetch(saved.newImage);
    assert.ok((await bytes(image)).equals(png));
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.match(image.headers.get('cache-control'), /^public, max-age=/);
    assert.ok(!onDisk().includes(nameIn(saved.newImage)));
  });

  await check('a lab file goes to the private bucket and downloads under its own name', async () => {
    const res = await upload('/lab-resource', 'file', arabic, capture, 'application/octet-stream', admin);
    assert.equal(res.status, 200);
    const file = await res.json();
    assert.deepEqual([file.name, file.kind, file.bytes], [arabic, 'pcap', capture.length]);
    saved.newLab = file.url;
    assert.ok(file.url.startsWith(`${API}/uploads/lab-resources/`), 'still reached through the sign-in check');
    assert.ok(objects.has(`/private-test/academy/lab-resources/${nameIn(file.url)}`));
    assert.ok(![...objects.keys()].some((k) => k.startsWith('/public-test') && k.includes(nameIn(file.url))));
    assert.ok(!onDisk().includes(nameIn(file.url)));
    assert.equal((await open(file.url)).status, 401);
    const link = await open(file.url, student);
    assert.equal(link.status, 302);
    assert.equal(link.headers.get('cache-control'), 'private, no-store');
    const target = new URL(link.headers.get('location'));
    assert.equal(target.searchParams.get('X-Amz-Expires'), '3600');
    const got = await fetch(target);
    assert.ok((await bytes(got)).equals(capture));
    assert.equal(got.headers.get('content-disposition').split("''")[1], encodeURIComponent(arabic).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29')));
    target.searchParams.set('X-Amz-Expires', '604800');
    assert.equal((await fetch(target)).status, 403, 'a link cannot be made to last longer');
  });

  await check('a download can be given another name when it is signed', async () => {
    Object.assign(process.env, R2);
    const { signedDownloadUrl } = requireBackend('./dist/utils/objectStorage.js');
    const got = await fetch(await signedDownloadUrl(`lab-resources/${nameIn(saved.newLab)}`, 60, "it's a+b (2).zip"));
    assert.equal(got.status, 200, await got.clone().text().then((t) => t.slice(0, 60)));
    assert.equal(got.headers.get('content-disposition'), `attachment; filename="it_s_a_b_2_.zip"; filename*=UTF-8''it%27s%20a%2Bb%20%282%29.zip`);
  });

  await check('only creators and admins upload, and only the allowed types', async () => {
    assert.equal((await upload('', 'image', 'a.png', png, 'image/png')).status, 401);
    assert.equal((await upload('/lab-resource', 'file', 'a.zip', 'x', 'application/zip', student)).status, 403);
    assert.equal((await upload('', 'image', 'a.svg', '<svg/>', 'image/svg+xml', admin)).status, 400);
    assert.equal((await upload('/lab-resource', 'file', 'a.html', 'x', 'text/html', admin)).status, 400);
    assert.equal((await upload('', 'image', 'big.png', Buffer.alloc(2_200_000), 'image/png', admin)).status, 400);
  });

  await check('if a bucket refuses a file, the upload fails and nothing is left behind', async () => {
    const [disk, count] = [onDisk(), objects.size];
    refuse = (req) => req.method === 'PUT';
    const results = [await upload('', 'image', 'c.png', png, 'image/png', admin), await upload('/lab-resource', 'file', 'c.zip', 'x', 'application/zip', admin)];
    refuse = () => false;
    for (const res of results) { assert.equal(res.status, 502); assert.match((await res.json()).error, /could not be saved/); }
    assert.deepEqual(onDisk(), disk);
    assert.equal(objects.size, count);
  });

  /* ── Moving the old files ── */
  const old = async (when) => {
    assert.ok((await bytes(await follow(saved.oldImage))).equals(png), `image ${when}`);
    assert.ok((await bytes(await follow(saved.oldLab, student))).equals(capture), `lab file ${when}`);
    assert.equal((await open(saved.oldLab)).status, 401, `lab file signed out ${when}`);
  };
  await check('the copy tool stores, checks and only then deletes; old links work throughout', async () => {
    fs.writeFileSync(path.join(uploads, 'notes.txt'), 'not an upload');
    await old('before');
    const count = objects.size;
    assert.match((await tool(R2)).out, /2 files on this server: 1 images, 1 lab files.*\n0 safely in the buckets, 2 not/);
    assert.equal(objects.size, count, 'a report changes nothing');
    assert.match((await tool(R2, '--delete-local')).out, /0 deleted/);
    const copied = await tool(R2, '--copy');
    assert.equal(copied.code, 0, copied.out);
    assert.match(copied.out, /2 safely in the buckets, 0 not\n2 copied now\nLeft alone, not an upload: notes\.txt/);
    assert.match((await tool(R2, '--copy')).out, /0 copied now/);
    await old('after copying');
    const key = `/private-test/academy/lab-resources/${nameIn(saved.oldLab)}`;
    const good = objects.get(key);
    objects.set(key, { ...good, etag: '"00"' });
    assert.match((await tool(R2, '--delete-local')).out, /1 deleted/);
    assert.deepEqual(onDisk(), [nameIn(saved.oldLab), 'notes.txt'].sort(), 'keeps the file whose copy is damaged');
    objects.set(key, good);
    await tool(R2, '--delete-local');
    assert.deepEqual(onDisk(), ['notes.txt']);
    await old('after deleting');
    const redirect = await open(saved.oldImage);
    assert.equal(redirect.headers.get('cross-origin-resource-policy'), 'cross-origin', 'or browsers block the image');
    assert.equal((await tool({})).code, 2, 'refuses to run without keys');
  });

  /* ── Account deletion ── */
  await check("a deleted account's unused files go, and files still in use stay", async () => {
    const put = async (route, field, name, body, type) => (await (await upload(route, field, name, body, type, admin)).json()).url;
    const shared = await put('', 'image', 's.png', 'shared', 'image/png');
    const kept = await put('/lab-resource', 'file', 'kept.zip', 'kept', 'application/zip');
    const localName = `${hex()}.png`;
    fs.writeFileSync(path.join(uploads, localName), 'still on disk');
    const owner = new mongoose.Types.ObjectId();
    const other = new mongoose.Types.ObjectId();
    await db.collection('users').insertOne({ _id: owner, email: `leaver-${RUN}@verify.local`, googleId: `g-${RUN}`, username: `leaver${RUN}`, displayName: 'Leaver', role: 'creator',
      deletionRequestedAt: new Date(Date.now() - 9e8), deletionScheduledFor: new Date(Date.now() - 1000) });
    await db.collection('contentbuckets').insertMany([
      { ownerId: owner, bucket: 'standalone-modules', items: [
        { id: 'draft', status: 'draft', body: `![a](${saved.newImage}) ![b](${saved.oldImage}) ![c](${shared}) ![d](${API}/uploads/${localName})`, files: [{ url: saved.newLab }, { url: saved.oldLab }] },
        { id: 'live', status: 'published', files: [{ url: kept }] },
      ] },
      { ownerId: other, bucket: 'standalone-modules', items: [{ id: 'theirs', status: 'published', body: `![c](${shared})` }] },
    ]);
    await start(R2);
    for (let i = 0; i < 50 && !/account\.deleted/.test(log); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(log, /"message":"account\.deleted".*"filesRemoved":5/);
    assert.doesNotMatch(log, /upload_remove_failed/);
    const left = [...objects.keys()].map(nameIn).sort();
    assert.deepEqual(left, [nameIn(shared), nameIn(kept)].sort());
    assert.deepEqual(onDisk(), ['notes.txt']);
    assert.equal((await follow(saved.oldImage)).status, 404);
  });

  await check('partly set keys are reported and ignored', async () => {
    await start({ ...R2, R2_PUBLIC_URL: '' });
    assert.match(log, /"storage.incomplete_config","missing":\["R2_PUBLIC_URL"\]/);
    assert.match(log, /"storage.ready","uploads":"local disk"/);
  });
  console.log(`\n${passed} checks passed`);
} catch (error) {
  console.error(error);
  console.error(`\nLast backend output:\n${log.split('\n').slice(-6).join('\n')}`);
  process.exitCode = 1;
} finally {
  await stop();
  await mongoose.disconnect();
  for (const s of [r2, publicSite]) { s.closeAllConnections(); s.close(); }
  fs.rmSync(uploads, { recursive: true, force: true });
}
