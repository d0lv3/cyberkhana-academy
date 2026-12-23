/**
 * Fetches and unpacks the Rust runner that scripts/copy-miri.mjs puts in
 * public/rust. Runs inside ./rustWorker, never on the page.
 *
 * The files are kept in Cache Storage rather than left to the browser's own
 * cache, which is free to refuse a file this large. Their names carry a hash of
 * their contents, so a kept copy is never out of date, and whatever an older
 * version left behind is thrown away.
 */

import type { RustLibrary } from './miri';

const BASE = '/rust';
const CACHE = 'academy-rust';

export interface RustToolchain {
  miri: WebAssembly.Module;
  library: RustLibrary;
}

interface PackedFile {
  file: string;
  bytes: number;
}

const UNAVAILABLE = 'The Rust compiler is unavailable right now. Try again later.';
const DOWNLOAD_FAILED = 'The Rust compiler could not download. Check your connection, then run again.';

async function toolchainInfo(): Promise<{ miri: PackedFile; library: PackedFile }> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/toolchain.json`, { cache: 'no-cache' });
  } catch {
    throw new Error(DOWNLOAD_FAILED);
  }
  /* A server that answers every unknown path with the app's own page says 200
     here, so what came back is checked, not only its status. */
  const info = res.ok ? await res.json().catch(() => null) : null;
  if (!info?.miri?.file || !info?.library?.file) throw new Error(UNAVAILABLE);
  return info;
}

/** Private browsing and plain http have no Cache Storage; it is then skipped. */
async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function download(url: string, onBytes: (n: number) => void): Promise<Blob> {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(String(res.status));
    const reader = res.body.getReader();
    const chunks: BlobPart[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      onBytes(value.byteLength);
    }
    return new Blob(chunks);
  } catch {
    throw new Error(DOWNLOAD_FAILED);
  }
}

/** The packed bytes, opened as they are read rather than all at once, which
 *  keeps the memory a phone needs down. A server may have opened them already. */
async function unpack(packed: Blob, type = ''): Promise<Response> {
  const head = new Uint8Array(await packed.slice(0, 2).arrayBuffer());
  const zipped = head[0] === 0x1f && head[1] === 0x8b;
  const body = zipped ? packed.stream().pipeThrough(new DecompressionStream('gzip')) : packed;
  return new Response(body, { headers: { 'Content-Type': type } });
}

/** One file holding every crate; see `library` in scripts/copy-miri.mjs. */
export function splitLibrary(data: ArrayBuffer): RustLibrary {
  const headerBytes = new DataView(data).getUint32(0, true);
  const index: { name: string; bytes: number }[] = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 4, headerBytes).slice())
  );
  const library: RustLibrary = new Map();
  let at = 4 + headerBytes;
  for (const { name, bytes } of index) {
    library.set(name, new Uint8Array(data, at, bytes));
    at += bytes;
  }
  return library;
}

/**
 * @param onDownload 0 to 1 while files come over the network. Never called
 *                   when this browser already has them.
 */
export async function loadToolchain(onDownload: (fraction: number) => void): Promise<RustToolchain> {
  const info = await toolchainInfo();
  const files = [info.miri, info.library];
  const cache = await openCache();

  const kept = await Promise.all(
    files.map(async ({ file, bytes }) => {
      const blob = await (await cache?.match(`${BASE}/${file}`).catch(() => undefined))?.blob();
      return blob?.size === bytes ? blob : null;
    })
  );

  const missing = files.reduce((sum, f, i) => sum + (kept[i] ? 0 : f.bytes), 0);
  let received = 0;
  if (missing) onDownload(0);
  const packed = await Promise.all(
    files.map(async ({ file }, i) => {
      const have = kept[i];
      if (have) return have;
      const url = `${BASE}/${file}`;
      const blob = await download(url, (n) => onDownload(Math.min(1, (received += n) / missing)));
      // Not being able to keep it only means downloading it again next time.
      await cache?.put(url, new Response(blob)).catch(() => {});
      return blob;
    })
  );

  if (cache && missing) {
    const current = new Set(files.map((f) => new URL(`${BASE}/${f.file}`, self.location.href).href));
    for (const req of await cache.keys().catch(() => [])) {
      if (!current.has(req.url)) await cache.delete(req).catch(() => false);
    }
  }

  const [miri, library] = await Promise.all([
    WebAssembly.compileStreaming(unpack(packed[0], 'application/wasm')),
    unpack(packed[1]).then((res) => res.arrayBuffer()).then(splitLibrary),
  ]);
  return { miri, library };
}
