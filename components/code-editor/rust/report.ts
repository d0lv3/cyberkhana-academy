/**
 * Turns what a Rust run printed to stderr into what the student is shown.
 *
 * Everything rustc and the program said is kept word for word. What goes is
 * the interpreter talking about itself: how it unwound a panic, backtraces
 * through the standard library, and paths on the computer that built it.
 */

import type { RustRun } from './miri';

export interface RustReport {
  output: string;
  /** The program did not compile, panicked, or was stopped. */
  error?: string;
  /** Said by a run that worked: compiler warnings and the program's eprintln!. */
  messages?: string;
}

const OUT_OF_MEMORY =
  'Your program ran out of memory. Check for a function that keeps calling itself, or a list that never stops growing.';
const TOO_MUCH_OUTPUT = 'Your program printed too much, so it was stopped. Check for a loop that never ends.';

/** Where the library's own source sat when it was built. */
const LIBRARY_PATH = /\/home\/lyon\/Dev\/Rust\/miri-wasm-rustc\/library\//g;

/* A panic here is reported by Rust as usual, then fails to unwind, because this
   build of the library was not made for Miri. The report is the useful part. */
const UNWIND_NOISE = /\n?error: unsupported operation: can't call foreign function `_Unwind_RaiseException`[\s\S]*$/;
const BACKTRACE_HINT = /\nnote: run with `RUST_BACKTRACE=1` environment variable to display a backtrace/g;

/** Miri's own errors end in a backtrace. The frames in main.rs help; the ones
 *  inside the standard library, and advice about Miri itself, do not. */
function trimBacktrace(text: string): string {
  return text
    .split('\n')
    .filter((line) => !/^\s*= note: (BACKTRACE|inside .* at library\/)/.test(line))
    .filter((line) => !/^\s*= help: this is likely not a bug in the program/.test(line))
    .filter((line) => !/^note: some details are omitted, run with `MIRIFLAGS/.test(line))
    .join('\n');
}

function tidy(stderr: string): string {
  return trimBacktrace(
    stderr.replace(UNWIND_NOISE, '').replace(BACKTRACE_HINT, '').replace(LIBRARY_PATH, 'library/')
  ).trim();
}

export function reportRust(run: RustRun): RustReport {
  const { stdout: output, stderr, exitCode, stopped } = run;
  if (stopped === 'output') return { output, error: TOO_MUCH_OUTPUT };
  if (/memory allocation of \d+ bytes failed/.test(stderr)) return { output, error: OUT_OF_MEMORY };

  const text = tidy(stderr);
  if (exitCode === 0) return text ? { output, messages: text } : { output };

  const failed =
    stopped === 'crash' ||
    /^error(\[E\d+\])?: /m.test(text) || // rustc's, or Miri's for something it cannot do
    /^thread '.*' panicked at /m.test(text) ||
    /^Error: /m.test(text); // main returned an Err
  if (failed) return { output, error: text };

  /* std::process::exit with a code of the program's choosing. That is the
     program working as written, and C and C++ do not call it an error either. */
  return { output, messages: [text, `The program ended with exit code ${exitCode}.`].filter(Boolean).join('\n') };
}
