/**
 * Runs one Rust program: Miri, the Rust compiler's own interpreter, built to
 * WebAssembly, on a small in-memory system.
 *
 * Miri is rustc up to the point where rustc would start writing machine code.
 * It parses, type-checks and borrow-checks exactly as rustc does, so a compile
 * error here is rustc's own message. Then, instead of compiling, it steps
 * through the program. That is why nothing has to be linked and why a small
 * program starts in a tenth of a second, and it is also why a heavy loop is
 * hundreds of times slower than a compiled one.
 *
 * What it asks of its host is WASI preview 1: files, a clock, random bytes and
 * the three standard streams. The files below exist only in memory: Rust's own
 * library, read only, and the learner's main.rs. There is no network call in
 * WASI preview 1 to offer, and Rust code has no way to name anything in
 * JavaScript, so a program cannot reach the page, the account or the internet.
 *
 * Nothing here touches the DOM or fetches anything, so it runs the same under
 * Node, which is how scripts/verify-rust.mjs checks it.
 */

export interface RustRun {
  stdout: string;
  stderr: string;
  /** 0 when the program finished, 1 for a compile error, 101 for a panic. */
  exitCode: number;
  /** Set when the run was stopped here rather than by the program. */
  stopped?: 'output' | 'crash';
  /** How large the interpreter grew. */
  memoryBytes: number;
}

/** Library file name to its bytes, as unpacked by ./toolchain. */
export type RustLibrary = Map<string, Uint8Array>;

/* A loop that prints forever would otherwise fill the tab's memory well before
   the time limit ends it. This is far more than any lesson prints. */
const MAX_OUTPUT_BYTES = 1_000_000;

const LIB_DIR = 'sysroot/lib/rustlib/x86_64-unknown-linux-gnu/lib';

/* Miri's extra checks look for undefined behaviour, which only `unsafe` code
   can cause. They cost most of the running time, so they are off: this is here
   to run a learner's program, not to audit it. Isolation is off so that stdin,
   the clock and random numbers behave as they do in a terminal. */
const MIRI_ARGS = [
  'miri',
  '--sysroot',
  '/sysroot',
  '--target',
  'x86_64-unknown-linux-gnu',
  '--edition',
  '2021',
  '--color',
  'never',
  '-Zmir-opt-level=3',
  '-Zmiri-disable-isolation',
  '-Zmiri-disable-validation',
  '-Zmiri-disable-stacked-borrows',
  '-Zmiri-disable-data-race-detector',
  '-Zmiri-disable-alignment-check',
  '-Zmiri-permissive-provenance',
  '-Zmiri-ignore-leaks',
  '-Zmiri-preemption-rate=0',
  '-Zmir-emit-retag=false',
  'main.rs',
];

/* ── WASI preview 1 ── */

const OK = 0;
const EBADF = 8;
const EINVAL = 28;
const EISDIR = 31;
const ENOENT = 44;
const ENOSYS = 52;
const ENOTDIR = 54;
const EROFS = 69;
const ESPIPE = 70;

const FILETYPE_CHARACTER_DEVICE = 2;
const FILETYPE_DIRECTORY = 3;
const FILETYPE_REGULAR_FILE = 4;

const OFLAGS_CREAT = 1;
const OFLAGS_DIRECTORY = 2;
const OFLAGS_TRUNC = 8;

const ROOT_FD = 3;

class ProcExit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

class OutputLimit extends Error {}

type OpenFile =
  | { kind: 'stream' }
  | { kind: 'dir'; path: string }
  | { kind: 'file'; data: Uint8Array; pos: number };

/** Names directly inside each directory. `''` is the root. */
function indexDirectories(files: Map<string, Uint8Array>): Map<string, string[]> {
  const dirs = new Map<string, Set<string>>([['', new Set()], ['tmp', new Set()]]);
  dirs.get('')!.add('tmp');
  for (const path of files.keys()) {
    const parts = path.split('/');
    for (let i = 0; i < parts.length; i++) {
      const parent = parts.slice(0, i).join('/');
      if (!dirs.has(parent)) dirs.set(parent, new Set());
      dirs.get(parent)!.add(parts[i]);
    }
  }
  return new Map([...dirs].map(([dir, names]) => [dir, [...names]]));
}

/** `a/./b/../c` to `a/c`; the root is ''. */
function normalise(base: string, path: string): string {
  const out = path.startsWith('/') || !base ? [] : base.split('/');
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

export function runRust(
  miri: WebAssembly.Module,
  library: RustLibrary,
  source: string,
  stdin = ''
): RustRun {
  const encoder = new TextEncoder();
  const files = new Map<string, Uint8Array>([['main.rs', encoder.encode(source)]]);
  for (const [name, bytes] of library) files.set(`${LIB_DIR}/${name}`, bytes);
  const dirs = indexDirectories(files);

  const fds = new Map<number, OpenFile>([
    [0, { kind: 'file', data: encoder.encode(stdin), pos: 0 }],
    [1, { kind: 'stream' }],
    [2, { kind: 'stream' }],
    [ROOT_FD, { kind: 'dir', path: '' }],
  ]);
  let nextFd = ROOT_FD + 1;

  const written: Record<1 | 2, Uint8Array[]> = { 1: [], 2: [] };
  let writtenBytes = 0;

  const args = MIRI_ARGS.map((a) => encoder.encode(`${a}\0`));

  let memory: WebAssembly.Memory;
  const view = () => new DataView(memory.buffer);
  const bytes = () => new Uint8Array(memory.buffer);
  const readPath = (ptr: number, len: number) => new TextDecoder().decode(bytes().slice(ptr, ptr + len));

  /** Where a call's `path`, relative to an open directory, points. */
  const resolve = (fd: number, ptr: number, len: number): string | null => {
    const dir = fds.get(fd);
    return dir?.kind === 'dir' ? normalise(dir.path, readPath(ptr, len)) : null;
  };

  const writeStat = (ptr: number, type: number, size: number) => {
    const v = view();
    for (let i = 0; i < 64; i += 8) v.setBigUint64(ptr + i, 0n, true);
    v.setUint8(ptr + 16, type);
    v.setBigUint64(ptr + 24, 1n, true);
    v.setBigUint64(ptr + 32, BigInt(size), true);
  };

  const statPath = (path: string, ptr: number): number => {
    const file = files.get(path);
    if (file) writeStat(ptr, FILETYPE_REGULAR_FILE, file.length);
    else if (dirs.has(path)) writeStat(ptr, FILETYPE_DIRECTORY, 0);
    else return ENOENT;
    return OK;
  };

  const readOnly = () => EROFS;
  const now = (clock: number) =>
    clock === 0 ? BigInt(Date.now()) * 1_000_000n : BigInt(Math.round(performance.now() * 1_000_000));

  const wasi: Record<string, (...a: any[]) => number> = {
    args_sizes_get(countPtr: number, sizePtr: number) {
      view().setUint32(countPtr, args.length, true);
      view().setUint32(sizePtr, args.reduce((n, a) => n + a.length, 0), true);
      return OK;
    },
    args_get(argv: number, buf: number) {
      for (const arg of args) {
        view().setUint32(argv, buf, true);
        bytes().set(arg, buf);
        argv += 4;
        buf += arg.length;
      }
      return OK;
    },
    environ_sizes_get(countPtr: number, sizePtr: number) {
      view().setUint32(countPtr, 0, true);
      view().setUint32(sizePtr, 0, true);
      return OK;
    },
    environ_get: () => OK,

    clock_time_get(clock: number, _precision: bigint, out: number) {
      view().setBigUint64(out, now(clock), true);
      return OK;
    },
    random_get(ptr: number, len: number) {
      for (let at = 0; at < len; at += 65_536) {
        const chunk = new Uint8Array(Math.min(65_536, len - at));
        crypto.getRandomValues(chunk);
        bytes().set(chunk, ptr + at);
      }
      return OK;
    },
    sched_yield: () => OK,
    /* Only ever asked to wait on a clock, for thread::sleep. A worker has no
       way to sleep without shared memory, so it watches the clock instead. */
    poll_oneoff(inPtr: number, outPtr: number, count: number, eventsPtr: number) {
      let wake = Infinity;
      for (let i = 0; i < count; i++) {
        const sub = inPtr + i * 48;
        if (view().getUint8(sub + 8) !== 0) continue;
        const clock = view().getUint32(sub + 16, true);
        const timeout = view().getBigUint64(sub + 24, true);
        const absolute = view().getUint16(sub + 40, true) & 1;
        const waitNs = absolute ? timeout - now(clock) : timeout;
        wake = Math.min(wake, performance.now() + Number(waitNs) / 1e6);
      }
      while (Number.isFinite(wake) && performance.now() < wake);
      for (let i = 0; i < count; i++) {
        const event = outPtr + i * 32;
        bytes().fill(0, event, event + 32);
        view().setBigUint64(event, view().getBigUint64(inPtr + i * 48, true), true);
        view().setUint8(event + 10, view().getUint8(inPtr + i * 48 + 8));
      }
      view().setUint32(eventsPtr, count, true);
      return OK;
    },
    proc_exit(code: number): never {
      throw new ProcExit(code);
    },

    fd_prestat_get(fd: number, ptr: number) {
      if (fd !== ROOT_FD) return EBADF;
      view().setUint32(ptr, 0, true);
      view().setUint32(ptr + 4, 1, true);
      return OK;
    },
    fd_prestat_dir_name(fd: number, ptr: number) {
      if (fd !== ROOT_FD) return EBADF;
      view().setUint8(ptr, 47);
      return OK;
    },
    fd_fdstat_get(fd: number, ptr: number) {
      const open = fds.get(fd);
      if (!open) return EBADF;
      bytes().fill(0, ptr, ptr + 24);
      const type =
        open.kind === 'dir'
          ? FILETYPE_DIRECTORY
          : open.kind === 'file' && fd !== 0
            ? FILETYPE_REGULAR_FILE
            : FILETYPE_CHARACTER_DEVICE;
      view().setUint8(ptr, type);
      view().setBigUint64(ptr + 8, 0xffff_ffff_ffff_ffffn, true);
      view().setBigUint64(ptr + 16, 0xffff_ffff_ffff_ffffn, true);
      return OK;
    },
    fd_filestat_get(fd: number, ptr: number) {
      const open = fds.get(fd);
      if (!open) return EBADF;
      if (open.kind === 'dir') writeStat(ptr, FILETYPE_DIRECTORY, 0);
      else if (open.kind === 'file' && fd !== 0) writeStat(ptr, FILETYPE_REGULAR_FILE, open.data.length);
      else writeStat(ptr, FILETYPE_CHARACTER_DEVICE, 0);
      return OK;
    },
    fd_close: (fd: number) => (fds.delete(fd) ? OK : EBADF),
    fd_seek(fd: number, offset: bigint, whence: number, out: number) {
      const open = fds.get(fd);
      if (!open) return EBADF;
      if (open.kind !== 'file' || fd === 0) return ESPIPE;
      const from = whence === 0 ? 0 : whence === 1 ? open.pos : open.data.length;
      const to = from + Number(offset);
      if (to < 0) return EINVAL;
      open.pos = to;
      view().setBigUint64(out, BigInt(to), true);
      return OK;
    },
    fd_read(fd: number, iovs: number, count: number, out: number) {
      const open = fds.get(fd);
      if (open?.kind === 'dir') return EISDIR;
      if (open?.kind !== 'file') return EBADF;
      let total = 0;
      for (let i = 0; i < count; i++) {
        const ptr = view().getUint32(iovs + i * 8, true);
        const len = view().getUint32(iovs + i * 8 + 4, true);
        const chunk = open.data.subarray(open.pos, open.pos + len);
        bytes().set(chunk, ptr);
        open.pos += chunk.length;
        total += chunk.length;
        if (chunk.length < len) break;
      }
      view().setUint32(out, total, true);
      return OK;
    },
    fd_write(fd: number, iovs: number, count: number, out: number) {
      if (fd !== 1 && fd !== 2) return EBADF;
      let total = 0;
      for (let i = 0; i < count; i++) {
        const ptr = view().getUint32(iovs + i * 8, true);
        const len = view().getUint32(iovs + i * 8 + 4, true);
        written[fd].push(bytes().slice(ptr, ptr + len));
        total += len;
      }
      view().setUint32(out, total, true);
      writtenBytes += total;
      if (writtenBytes > MAX_OUTPUT_BYTES) throw new OutputLimit();
      return OK;
    },
    fd_readdir(fd: number, buf: number, bufLen: number, cookie: bigint, out: number) {
      const open = fds.get(fd);
      if (open?.kind !== 'dir') return ENOTDIR;
      const names = dirs.get(open.path) ?? [];
      let used = 0;
      for (let i = Number(cookie); i < names.length && used < bufLen; i++) {
        const name = encoder.encode(names[i]);
        const full = open.path ? `${open.path}/${names[i]}` : names[i];
        const entry = new Uint8Array(24 + name.length);
        const v = new DataView(entry.buffer);
        v.setBigUint64(0, BigInt(i + 1), true);
        v.setUint32(16, name.length, true);
        v.setUint8(20, dirs.has(full) ? FILETYPE_DIRECTORY : FILETYPE_REGULAR_FILE);
        entry.set(name, 24);
        const part = entry.subarray(0, bufLen - used);
        bytes().set(part, buf + used);
        used += part.length;
      }
      view().setUint32(out, used, true);
      return OK;
    },

    path_filestat_get(fd: number, _flags: number, ptr: number, len: number, out: number) {
      const path = resolve(fd, ptr, len);
      return path === null ? EBADF : statPath(path, out);
    },
    path_open(
      fd: number,
      _dirflags: number,
      ptr: number,
      len: number,
      oflags: number,
      _rights: bigint,
      _inheriting: bigint,
      _fdflags: number,
      out: number
    ) {
      const path = resolve(fd, ptr, len);
      if (path === null) return EBADF;
      const file = files.get(path);
      if (file) {
        if (oflags & OFLAGS_DIRECTORY) return ENOTDIR;
        if (oflags & OFLAGS_TRUNC) return EROFS;
        fds.set(nextFd, { kind: 'file', data: file, pos: 0 });
      } else if (dirs.has(path)) {
        fds.set(nextFd, { kind: 'dir', path });
      } else {
        return oflags & OFLAGS_CREAT ? EROFS : ENOENT;
      }
      view().setUint32(out, nextFd++, true);
      return OK;
    },
    path_readlink: () => EINVAL,

    path_create_directory: readOnly,
    path_link: readOnly,
    path_remove_directory: readOnly,
    path_rename: readOnly,
    path_symlink: readOnly,
    path_unlink_file: readOnly,
    fd_filestat_set_size: readOnly,
    fd_sync: () => OK,
    fd_datasync: () => OK,
  };

  /* A build that asks for a call not listed here gets "not supported" back,
     rather than a WebAssembly link error before the first line. */
  const imports: Record<string, (...a: any[]) => number> = {};
  for (const { module, name } of WebAssembly.Module.imports(miri)) {
    if (module === 'wasi_snapshot_preview1') imports[name] = wasi[name] ?? (() => ENOSYS);
  }

  const instance = new WebAssembly.Instance(miri, { wasi_snapshot_preview1: imports });
  memory = instance.exports.memory as WebAssembly.Memory;

  let exitCode = 0;
  let stopped: RustRun['stopped'];
  try {
    (instance.exports._start as () => void)();
  } catch (err) {
    if (err instanceof ProcExit) exitCode = err.code;
    else {
      exitCode = 1;
      stopped = err instanceof OutputLimit ? 'output' : 'crash';
      if (stopped === 'crash') written[2].push(encoder.encode(`\n${String(err)}`));
    }
  }

  const text = (parts: Uint8Array[]) => {
    const decoder = new TextDecoder();
    return parts.map((p) => decoder.decode(p, { stream: true })).join('') + decoder.decode();
  };
  return {
    stdout: text(written[1]),
    stderr: text(written[2]),
    exitCode,
    memoryBytes: memory.buffer.byteLength,
    ...(stopped ? { stopped } : {}),
  };
}
