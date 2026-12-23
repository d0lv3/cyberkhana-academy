/**
 * Language dispatch for the in-browser code runners. Every runner shares the
 * same `(code, stdin?) → ExecutionResult` shape and runs fully client-side
 * (Pyodide for Python, clang-in-WebAssembly for C/C++, the Rust compiler's
 * interpreter for Rust, a hand-written interpreter for Bash), so nothing
 * executes on the server.
 *
 * C and C++ have two runners behind them. The real one is clang, vendored by
 * scripts/copy-emception.mjs; where that has not been run — a fresh checkout,
 * a server missing the assets — the old JSCPP interpreter still answers, so
 * Run degrades to "the basics work" rather than to a broken button.
 */

import { runPython, isPyodideReady, warmUpPython, type ExecutionResult } from './PythonExecutor';
import { runCpp, isCppReady } from './CppExecutor';
import { runWasmCpp, isWasmCppReady, isToolchainAvailable, type CppLanguage, type LoadProgress } from './WasmCppExecutor';
import { runBash, isBashReady } from './BashExecutor';
import { runRust, isRustReady } from './RustExecutor';

export type RunnerLanguage = 'python' | 'c' | 'cpp' | 'rust' | 'bash';
export type { LoadProgress };
export interface RunOptions {
  onProgress?: (progress: LoadProgress) => void;
  signal?: AbortSignal;
}

const isCLike = (l: RunnerLanguage): l is CppLanguage => l === 'c' || l === 'cpp';

/**
 * Which runner a language slug belongs to. Shared so the lesson viewer and the
 * creator preview cannot disagree about it — they used to, and 'c++' ran as
 * Python in one of them.
 */
export function runnerFor(slug?: string): RunnerLanguage {
  if (slug === 'c') return 'c';
  if (slug === 'cpp' || slug === 'c++') return 'cpp';
  if (slug === 'rust') return 'rust';
  if (slug === 'bash') return 'bash';
  return 'python';
}

export async function runCode(
  language: RunnerLanguage,
  code: string,
  stdin?: string,
  options: RunOptions = {}
): Promise<ExecutionResult> {
  if (isCLike(language)) {
    options.signal?.throwIfAborted();
    return (await isToolchainAvailable(options.signal))
      ? runWasmCpp(code, stdin ?? '', language, options.onProgress, options.signal)
      : runCpp(code, stdin ?? '');
  }
  if (language === 'rust') return runRust(code, stdin ?? '', options.onProgress, options.signal);
  if (language === 'bash') return runBash(code, stdin ?? '');
  return runPython(code, stdin);
}

/**
 * Start fetching a runtime before the first Run. Only Python is fetched ahead:
 * it is the course most lessons run, and its runtime is a one-off 14 MB that
 * a slow connection is better off downloading while the student reads. The
 * others load on demand as before.
 */
export function warmUpRunner(language: RunnerLanguage): void {
  if (language === 'python') warmUpPython();
}

/**
 * Can a run be called off part way? The compiled languages can: each has a long
 * first download, and its program sits somewhere that can be thrown away.
 */
export function isCancellable(language: RunnerLanguage): boolean {
  return isCLike(language) || language === 'rust';
}

/** Whether the runtime is already warmed up (drives the "loading…" indicator). */
export function isRunnerReady(language: RunnerLanguage): boolean {
  switch (language) {
    case 'c':
    case 'cpp':
      return isWasmCppReady() || isCppReady();
    case 'rust':
      return isRustReady();
    case 'bash':
      return isBashReady();
    default:
      return isPyodideReady();
  }
}
