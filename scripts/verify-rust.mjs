/**
 * Runs real Rust programs through the same code the browser uses (miri.ts and
 * report.ts) and checks what a student would see.
 *
 *   npm run verify:rust     (needs public/rust, from npm run vendor:rust)
 *
 * Each program gets a worker of its own, a few at a time, so one that never
 * ends is stopped the way the browser stops it.
 */
import { readFileSync } from 'fs';
import { availableParallelism } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { gunzipSync } from 'zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const TIME_LIMIT_MS = 20_000;

const CASES = [
  { name: 'prints', code: 'fn main() { println!("Hello, {}!", "world"); }', output: 'Hello, world!\n' },
  {
    name: 'reads stdin line by line',
    code: `use std::io::{self, BufRead};
fn main() {
    let mut first = String::new();
    io::stdin().read_line(&mut first).unwrap();
    let sum: i32 = io::stdin().lock().lines().map(|l| l.unwrap().trim().parse::<i32>().unwrap()).sum();
    println!("{} {}", first.trim(), sum);
}`,
    stdin: 'total\n10\n20',
    output: 'total 30\n',
  },
  {
    name: 'reads all of stdin, Arabic included',
    code: `use std::io::Read;
fn main() {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).unwrap();
    println!("{} {}", text.trim(), text.trim().chars().count());
}`,
    stdin: 'مرحبا\n',
    output: 'مرحبا 5\n',
  },
  {
    name: 'stdin left empty reads as end of file',
    code: 'fn main() { let mut s = String::new(); println!("{}", std::io::stdin().read_line(&mut s).unwrap()); }',
    output: '0\n',
  },
  {
    name: 'structs, traits, closures, collections',
    code: `use std::collections::{BTreeMap, HashMap, HashSet};
use std::fmt;
#[derive(Debug, Clone, PartialEq)]
enum Shape { Circle { r: f64 }, Square(f64) }
trait Area { fn area(&self) -> f64; }
impl Area for Shape {
    fn area(&self) -> f64 { match self { Shape::Circle { r } => 3.0 * r * r, Shape::Square(s) => s * s } }
}
impl fmt::Display for Shape {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { write!(f, "<{:.1}>", self.area()) }
}
fn main() {
    let shapes = vec![Shape::Circle { r: 2.0 }, Shape::Square(3.0)];
    let total: f64 = shapes.iter().map(|s| s.area()).sum();
    println!("{} {} {:?} {}", shapes[0], shapes[1], shapes[1], total);
    let mut words: BTreeMap<&str, i32> = BTreeMap::new();
    for w in "a b a c b a".split(' ') { *words.entry(w).or_insert(0) += 1; }
    println!("{:?}", words);
    let ports: HashMap<u16, &str> = [(22, "ssh"), (80, "http")].into_iter().collect();
    let seen: HashSet<u16> = ports.keys().copied().collect();
    println!("{} {}", ports[&22], seen.len());
}`,
    output: '<12.0> <9.0> Square(3.0) 21\n{"a": 3, "b": 2, "c": 1}\nssh 2\n',
  },
  {
    name: 'threads, channels, sleep',
    code: `use std::sync::{mpsc, Arc, Mutex};
use std::{thread, time::{Duration, Instant}};
fn main() {
    let start = Instant::now();
    let total = Arc::new(Mutex::new(0));
    let (tx, rx) = mpsc::channel();
    let handles: Vec<_> = (1..=3).map(|i| {
        let (total, tx) = (Arc::clone(&total), tx.clone());
        thread::spawn(move || { thread::sleep(Duration::from_millis(40)); *total.lock().unwrap() += i; tx.send(i).unwrap(); })
    }).collect();
    drop(tx);
    for h in handles { h.join().unwrap(); }
    println!("{} {} {}", total.lock().unwrap(), rx.iter().sum::<i32>(), start.elapsed() >= Duration::from_millis(40));
}`,
    output: '6 6 true\n',
  },
  {
    name: 'compile error is rustc own message',
    code: 'fn main() {\n    let s = String::from("a");\n    let t = s;\n    println!("{}{}", s, t);\n}',
    output: '',
    error: [/^error\[E0382\]: borrow of moved value: `s`\n --> main\.rs:4:22/, /value borrowed here after move/],
  },
  { name: 'syntax error', code: 'fn main() { println!("a") let x = 1; }', output: '', error: [/^error: expected/m] },
  { name: 'no main', code: 'fn helper() {}', output: '', error: [/`main` function not found/] },
  {
    name: 'panic keeps earlier output, and only the report',
    code: 'fn main() {\n    let v = vec![1, 2, 3];\n    println!("before");\n    println!("{}", v[v.len() + 2]);\n}',
    output: 'before\n',
    error: [/^thread 'main' panicked at main\.rs:4:21:\nindex out of bounds: the len is 3 but the index is 5$/],
  },
  { name: 'overflow panics', code: 'fn main() { let mut x: u8 = 250; for _ in 0..10 { x += 1; } println!("{}", x); }', output: '', error: [/attempt to add with overflow$/] },
  {
    name: 'main returning Err',
    code: 'fn main() -> Result<(), std::num::ParseIntError> { let n: i32 = "x".parse()?; println!("{}", n); Ok(()) }',
    output: '',
    error: [/^Error: ParseIntError/],
  },
  { name: 'warnings are not errors, nor output', code: 'fn main() {\n    let unused = 5;\n    println!("ok");\n}', output: 'ok\n', messages: [/^warning: unused variable: `unused`/] },
  { name: 'eprintln is kept apart from output', code: 'fn main() { eprintln!("log line"); println!("out"); }', output: 'out\n', messages: [/^log line$/] },
  { name: 'exit code', code: 'fn main() { println!("bye"); std::process::exit(3); }', output: 'bye\n', messages: [/exit code 3/] },
  {
    name: 'cannot write files or reach the network',
    code: `fn main() {
    println!("{}", std::fs::write("/tmp/a.txt", "x").is_err());
    println!("{}", std::fs::write("main.rs", "x").is_err());
    println!("{:?}", std::net::TcpStream::connect("127.0.0.1:80").is_err());
}`,
    outputStartsWith: 'true\ntrue\n',
    error: [/^error: unsupported operation: /],
  },
  { name: 'recursion without end', code: 'fn f(n: u64) -> u64 { if n == u64::MAX { 0 } else { 1 + f(n + 1) } }\nfn main() { println!("{}", f(0)); }', output: '', error: [/ran out of memory/] },
  { name: 'a list without end', code: 'fn main() { let mut v: Vec<Vec<u8>> = Vec::new(); loop { v.push(vec![1u8; 1_000_000]); } }', output: '', error: [/ran out of memory/] },
  { name: 'printing without end', code: 'fn main() { loop { println!("spam"); } }', outputStartsWith: 'spam\nspam\n', error: [/printed too much/], orTimeout: true },
  { name: 'a loop without end is stopped from outside', code: 'fn main() { let mut x = 0u64; loop { x = x.wrapping_add(1); } }', timeout: true },
];

const readPacked = (file) => gunzipSync(readFileSync(join(root, 'public', 'rust', file)));

if (isMainThread) {
  const info = JSON.parse(readFileSync(join(root, 'public', 'rust', 'toolchain.json'), 'utf8'));
  const miri = new WebAssembly.Module(readPacked(info.miri.file));
  const packed = readPacked(info.library.file);
  const shared = new Uint8Array(new SharedArrayBuffer(packed.length));
  shared.set(packed);

  const runCase = (test) =>
    new Promise((resolve) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { miri, library: shared, code: test.code, stdin: test.stdin ?? '' },
        execArgv: ['--no-warnings'],
      });
      let timer;
      const done = (result) => {
        clearTimeout(timer);
        void worker.terminate();
        resolve(result);
      };
      worker.on('message', (m) => {
        if (m === 'started') timer = setTimeout(() => done({ timedOut: true }), TIME_LIMIT_MS);
        else done(m);
      });
      worker.on('error', (err) => done({ crashed: String(err) }));
    });

  const problems = (test, got) => {
    if (got.crashed) return [got.crashed];
    if (got.timedOut) return test.timeout || test.orTimeout ? [] : ['did not finish in time'];
    if (test.timeout) return ['finished, and should not have'];
    const out = [];
    if (test.output !== undefined && got.output !== test.output) out.push(`output was ${JSON.stringify(got.output)}`);
    if (test.outputStartsWith && !got.output.startsWith(test.outputStartsWith)) out.push(`output began ${JSON.stringify(got.output.slice(0, 80))}`);
    for (const channel of ['error', 'messages']) {
      if (!test[channel] && got[channel]) out.push(`unexpected ${channel}: ${got[channel]}`);
      for (const pattern of test[channel] ?? []) if (!pattern.test(got[channel] ?? '')) out.push(`${channel} did not match ${pattern}: ${got[channel]}`);
    }
    if (/\/home\/|_Unwind_RaiseException/.test(`${got.error}${got.messages}`)) out.push('leaks the build computer or unwinding');
    return out;
  };

  const queue = [...CASES];
  let failed = 0;
  await Promise.all(
    Array.from({ length: Math.max(2, Math.min(4, availableParallelism() >> 1)) }, async () => {
      for (let test = queue.shift(); test; test = queue.shift()) {
        const got = await runCase(test);
        const wrong = problems(test, got);
        if (wrong.length) failed++;
        console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${test.name} (${got.timedOut ? 'stopped' : `${got.ms} ms, ${got.memoryMB} MB`})`);
        for (const line of wrong) console.log(`       ${line}`);
      }
    })
  );
  console.log(failed ? `\n${failed} of ${CASES.length} failed` : `\nall ${CASES.length} passed`);
  process.exit(failed ? 1 : 0);
} else {
  const load = (file) => import(pathToFileURL(join(root, 'components', 'code-editor', 'rust', file)).href);
  const [{ runRust }, { reportRust }, { splitLibrary }] = await Promise.all([load('miri.ts'), load('report.ts'), load('toolchain.ts')]);
  const { miri, library, code, stdin } = workerData;
  let memory;
  const Instance = WebAssembly.Instance;
  WebAssembly.Instance = function (...args) {
    const instance = new Instance(...args);
    memory = instance.exports.memory;
    return instance;
  };
  const crates = splitLibrary(library.buffer);
  parentPort.postMessage('started');
  const start = performance.now();
  const report = reportRust(runRust(miri, crates, code, stdin));
  parentPort.postMessage({ ...report, ms: Math.round(performance.now() - start), memoryMB: memory.buffer.byteLength >> 20 });
}
