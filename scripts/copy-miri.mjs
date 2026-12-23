/**
 * Vendors the Rust runner into public/rust, so Rust runs in the student's
 * browser with no server involved: Miri (the Rust compiler's own interpreter,
 * built to WebAssembly) and the standard library it reads.
 *
 * Same shape as copy-emception.mjs. Nobody publishes a WebAssembly build of
 * Miri as a package, so this takes the one the Rubri project ships
 * (github.com/LyonSyonII/rubri, MIT; Miri and the library are the Rust
 * project's, MIT or Apache-2.0), pinned to one commit and checked file by file
 * against the git object ids in miri-manifest.json. A changed byte is refused.
 *
 * Two things are done to it on the way in:
 *
 *  - The library's machine code is dropped. Miri reads only each crate's
 *    metadata, so the object files beside it are never opened. Packed, the
 *    whole runner is about 42 MB for a student to download, once.
 *  - Miri's memory gets a ceiling. As built it may grow to 4 GB, and a program
 *    that recurses forever passes 1 GB in seconds, which on a phone takes the
 *    tab with it. At the ceiling it stops, and the runner says why.
 *
 * Unlike the other two toolchains, a failure here does not fail the build: the
 * files come from one person's repository, and if it ever disappears, the rest
 * of the Academy must still deploy. Rust then says it is unavailable.
 *
 * Usage: npm run vendor:rust  (also runs from predev / prebuild)
 *        npm run vendor:rust -- --force   download everything again
 */
import { createHash } from 'crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { createGzip, gunzipSync } from 'zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, 'scripts', 'miri-manifest.json'), 'utf8'));
const dest = join(root, 'public', 'rust');
const infoPath = join(dest, 'toolchain.json');
const force = process.argv.includes('--force');

/** Raised when the packing below changes, so an old copy is packed again. */
const PACKING = 1;
/** 512 MB. Miri itself needs about 100 of it for a small program. */
const MEMORY_MAX_PAGES = 8192;

const RAW = `https://raw.githubusercontent.com/${manifest.repo}/${manifest.commit}/${manifest.root}`;
const CONCURRENCY = 4;

/** Git's object id for a blob: sha1 of "blob <size>\0" followed by the bytes. */
const gitBlobSha = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

function alreadyVendored() {
  try {
    const info = JSON.parse(readFileSync(infoPath, 'utf8'));
    return (
      info.commit === manifest.commit &&
      info.packing === PACKING &&
      [info.miri, info.library].every((f) => statSync(join(dest, f.file)).size === f.bytes)
    );
  } catch {
    return false;
  }
}

async function fetchOne(file) {
  const res = await fetch(RAW + file.path);
  if (!res.ok) throw new Error(`${file.path}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sha = gitBlobSha(buf);
  if (sha !== file.sha) throw new Error(`${file.path}: content does not match the manifest (${sha} != ${file.sha})`);
  return buf;
}

/* ── Packing ── */

const leb = (n) => {
  const out = [];
  do {
    const byte = n & 127;
    n >>>= 7;
    out.push(n ? byte | 128 : byte);
  } while (n);
  return out;
};

/** The same module with a maximum on its memory. */
function withMemoryLimit(wasm, maxPages) {
  let at = 8;
  const read = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = wasm[at++];
      value += (byte & 127) * 2 ** shift;
      if (!(byte & 128)) return value;
    }
  };
  while (at < wasm.length) {
    const start = at;
    const id = wasm[at++];
    const size = read();
    const end = at + size;
    if (id !== 5) {
      at = end;
      continue;
    }
    const count = read();
    const flags = read();
    const min = read();
    if (count !== 1 || flags > 1 || min > maxPages) throw new Error('unexpected memory section in miri.wasm');
    const body = [1, 1, ...leb(min), ...leb(maxPages)];
    return Buffer.concat([wasm.subarray(0, start), Buffer.from([5, ...leb(body.length), ...body]), wasm.subarray(end)]);
  }
  throw new Error('miri.wasm has no memory section');
}

/** An .rlib is an `ar` archive. This is the same archive holding only the
 *  crate's metadata, which is the one member Miri opens. */
function metadataOnly(rlib, name) {
  const field = (from, to) => rlib.toString('latin1', from, to).trim();
  if (field(0, 8) !== '!<arch>') throw new Error(`${name} is not an rlib`);
  for (let at = 8; at < rlib.length; ) {
    const size = Number(field(at + 48, at + 58));
    const end = at + 60 + size + (size % 2);
    if (field(at, at + 16) === 'lib.rmeta/') return Buffer.concat([rlib.subarray(0, 8), rlib.subarray(at, end)]);
    at = end;
  }
  throw new Error(`${name} has no metadata`);
}

/** Gzip buffers one after another into a file named after its own contents, so
 *  a browser may keep it for good. Level 6 packs within half a percent of 9 in
 *  a fraction of the time. */
async function pack(label, buffers) {
  const tmp = join(dest, `${label}.tmp`);
  const gzip = createGzip({ level: 6 });
  const file = createWriteStream(tmp);
  const done = new Promise((resolve, reject) => {
    file.on('finish', resolve);
    file.on('error', reject);
    gzip.on('error', reject);
  });
  gzip.pipe(file);
  for (const next of buffers) {
    if (!gzip.write(next())) await new Promise((resolve) => gzip.once('drain', resolve));
  }
  gzip.end();
  await done;

  const hash = createHash('sha256');
  for await (const chunk of createReadStream(tmp)) hash.update(chunk);
  /* `.bin`, not `.gz`: many servers read a .gz name as "decompress this on the
     way in", and the page unpacks it itself. */
  const name = `${label}-${hash.digest('hex').slice(0, 16)}.bin`;
  renameSync(tmp, join(dest, name));
  return { file: name, bytes: statSync(join(dest, name)).size };
}

const NOTICE = `The Rust runner of CyberKhana Academy

miri-*.bin     Miri, the interpreter of the Rust compiler, built to WebAssembly.
library-*.bin  Metadata of the Rust standard library and the crates it uses.

Both are the work of the Rust Project contributors (https://www.rust-lang.org),
licensed under MIT or Apache-2.0 at your option. This build was made by the
Rubri project (https://github.com/${manifest.repo}, MIT), at commit
${manifest.commit}. It was changed here: object
code was removed from the library, and Miri's memory was given a maximum.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

/* ── Run ── */

async function vendor() {
  const total = manifest.files.reduce((sum, f) => sum + f.size, 0);
  console.log(
    `[rust] fetching ${manifest.files.length} files (${(total / 1048576).toFixed(0)} MB) from ` +
      `${manifest.repo}@${manifest.commit.slice(0, 7)}`
  );

  /** Path to its gzipped bytes, as downloaded and checked. */
  const fetched = new Map();
  const queue = [...manifest.files];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let file = queue.pop(); file; file = queue.pop()) fetched.set(file.path, await fetchOne(file));
    })
  );

  // Only now, so that a download that fails leaves a working copy alone.
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });

  const wasmPath = manifest.files.find((f) => f.path.endsWith('.wasm.gz')).path;
  const crates = manifest.files.filter((f) => f.path.endsWith('.rlib.gz')).map((f) => f.path);

  /* The library as one file: the length of a JSON index, the index, then the
     crates it lists, one after another. */
  const index = [];
  for (const path of crates) {
    const name = basename(path, '.gz');
    const bytes = metadataOnly(gunzipSync(fetched.get(path)), name);
    index.push({ name, bytes: bytes.length });
    fetched.set(path, bytes);
  }
  const header = Buffer.from(JSON.stringify(index));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);

  const [miri, library] = await Promise.all([
    pack('miri', [() => withMemoryLimit(gunzipSync(fetched.get(wasmPath)), MEMORY_MAX_PAGES)]),
    pack('library', [() => length, () => header, ...crates.map((path) => () => fetched.get(path))]),
  ]);

  writeFileSync(join(dest, 'NOTICE.txt'), NOTICE);
  // Written last: its presence is what says the rest is complete.
  writeFileSync(infoPath, `${JSON.stringify({ commit: manifest.commit, packing: PACKING, miri, library })}\n`);
  console.log(`[rust] packed into public/rust (${((miri.bytes + library.bytes) / 1048576).toFixed(1)} MB for a student)`);
}

if (!force && alreadyVendored()) {
  console.log('[rust] already in public/rust');
} else {
  try {
    await vendor();
  } catch (err) {
    console.error(`[rust] FAILED: ${err.message}`);
    console.error(
      existsSync(infoPath)
        ? '[rust] The copy already in public/rust is kept.'
        : '[rust] Rust lessons will say the Rust compiler is unavailable. Everything else is unaffected.'
    );
    console.error('[rust] Run `npm run vendor:rust` to try again.');
  }
}
