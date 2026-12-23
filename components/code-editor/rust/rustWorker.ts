/// <reference lib="webworker" />
/**
 * Rust, off the main thread.
 *
 * A worker because interpreting a program blocks whatever thread it is on, and
 * because an endless loop can then be ended by ending the worker, which is what
 * RustExecutor does when the time is up. The program itself is contained by
 * what ./miri offers it: files in memory, a clock, and nothing of the page's.
 */

import { runRust } from './miri';
import { reportRust } from './report';
import { loadToolchain, type RustToolchain } from './toolchain';

type RunRequest = { type: 'run'; id: number; code: string; stdin: string };

const post = (payload: Record<string, unknown>) => (self as unknown as Worker).postMessage(payload);

/* A small program needs about 100 MB. One that grew well past that leaves the
   memory behind until the browser gets round to it, which a phone may not
   survive, so the page is told to start the next run in a fresh worker. */
const BLOATED_BYTES = 256 * 1024 * 1024;

let toolchain: RustToolchain | null = null;

async function run({ id, code, stdin }: RunRequest): Promise<void> {
  if (!toolchain) {
    let downloaded = false;
    try {
      toolchain = await loadToolchain((fraction) => {
        if (fraction < 1) post({ type: 'progress', phase: 'downloading', fraction });
        else if (!downloaded) {
          downloaded = true;
          post({ type: 'progress', phase: 'starting' });
        }
      });
    } catch (err) {
      post({ type: 'load-failed', error: err instanceof Error ? err.message : String(err) });
      return;
    }
  }

  // Everything is loaded: from here the program's own time is counted.
  post({ type: 'started', id });
  const start = performance.now();
  const outcome = runRust(toolchain.miri, toolchain.library, code, stdin);
  const durationMs = Math.round(performance.now() - start);
  post({ type: 'result', id, ...reportRust(outcome), durationMs, bloated: outcome.memoryBytes > BLOATED_BYTES });
}

self.onmessage = (event: MessageEvent<RunRequest>) => {
  if (event.data?.type === 'run') void run(event.data);
};
