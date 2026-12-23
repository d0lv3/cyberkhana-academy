/**
 * Rust, run in the student's browser by Miri, the Rust compiler's interpreter
 * (see ./rust/miri for what that means, and scripts/copy-miri.mjs for where it
 * comes from).
 *
 * This is the page's half: it owns the worker, passes on download progress, and
 * ends a program that never finishes by ending the worker. The files, about
 * 42 MB, are fetched on the first Run and never before, so nothing else in the
 * Academy gets heavier for having Rust in it. After that they stay on the
 * device, and a later visit starts without the network.
 */

import type { ExecutionResult } from './PythonExecutor';
import type { LoadProgress } from './emception/compiler';

/* Twice what the other languages get, because a program here is interpreted
   and does the same work many times slower. */
const RUN_TIMEOUT_MS = 20_000;
/* Download and start-up have their own, longer clock, restarted by every bit of
   progress: a slow connection is not a stuck one. */
const LOAD_STALL_MS = 60_000;

const TIMEOUT = `Execution timed out, your code took longer than ${RUN_TIMEOUT_MS / 1000} seconds. Check for infinite loops.`;
const LOAD_TIMEOUT = 'The Rust compiler took too long to load. Check your connection, then run again.';
const UNSUPPORTED =
  'This browser is too old to run Rust. Update it, or use a current version of Chrome, Edge, Firefox or Safari.';

let worker: Worker | null = null;
let ready = false;
let nextId = 1;
/* One program at a time: a worker has one thread, and a time limit that began
   while another program was still running would end the wrong one. */
let queue: Promise<unknown> = Promise.resolve();

function discardWorker(): void {
  worker?.terminate();
  worker = null;
  ready = false;
}

/** True once the runner is loaded, which is what the Run label reflects. */
export function isRustReady(): boolean {
  return ready;
}

function execute(
  code: string,
  stdin: string,
  onProgress?: (p: LoadProgress) => void,
  signal?: AbortSignal
): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const id = nextId++;
    const startedAt = performance.now();
    worker ??= new Worker(new URL('./rust/rustWorker.ts', import.meta.url), { type: 'module' });
    const w = worker;
    let timer: ReturnType<typeof setTimeout>;

    const finish = (result: Omit<ExecutionResult, 'durationMs'> & { durationMs?: number }) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      w.onmessage = null;
      w.onerror = null;
      resolve({ durationMs: Math.round(performance.now() - startedAt), ...result });
    };
    /* The worker is busy inside the program and cannot be asked to stop, so it
       is thrown away. The next Run starts a new one from the kept files. */
    const abandon = (error: string) => {
      discardWorker();
      finish({ output: '', error });
    };
    const cancel = () => abandon('Run cancelled.');
    const limit = (ms: number, error: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => abandon(error), ms);
    };

    w.onmessage = ({ data }: MessageEvent<any>) => {
      if (data?.type === 'progress') {
        limit(LOAD_STALL_MS, LOAD_TIMEOUT);
        onProgress?.({ phase: data.phase, fraction: data.fraction });
      } else if (data?.type === 'load-failed') {
        abandon(data.error);
      } else if (data?.type === 'started' && data.id === id) {
        ready = true;
        onProgress?.({ phase: 'ready' });
        limit(RUN_TIMEOUT_MS, TIMEOUT);
      } else if (data?.type === 'result' && data.id === id) {
        const { output, error, messages, durationMs } = data;
        if (data.bloated) discardWorker();
        finish({ output, durationMs, ...(error ? { error } : {}), ...(messages ? { messages } : {}) });
      }
    };
    w.onerror = () => abandon('The Rust runner stopped unexpectedly. Try running again.');

    signal?.addEventListener('abort', cancel, { once: true });
    limit(LOAD_STALL_MS, LOAD_TIMEOUT);
    w.postMessage({ type: 'run', id, code, stdin });
  });
}

export function runRust(
  code: string,
  stdin = '',
  onProgress?: (p: LoadProgress) => void,
  signal?: AbortSignal
): Promise<ExecutionResult> {
  if (typeof DecompressionStream === 'undefined' || typeof WebAssembly === 'undefined') {
    return Promise.resolve({ output: '', error: UNSUPPORTED, durationMs: 0 });
  }
  const task = queue.then(() => {
    signal?.throwIfAborted();
    return execute(code, stdin, onProgress, signal);
  });
  // Keep the chain alive even when one run rejects.
  queue = task.catch(() => {});
  return task;
}
