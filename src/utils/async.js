const WORKER_CODE = "onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms);";
const callbacks = new Map();
let worker = null;
let nextId = 0;

function getWorker() {
  if (worker) return worker;
  worker = new Worker(URL.createObjectURL(new Blob([WORKER_CODE], { type: "text/javascript" })));
  worker.onmessage = ({ data: id }) => runCallback(id);
  worker.onerror = () => {
    worker = { postMessage: ([id, ms]) => setTimeout(runCallback, ms, id) };
    for (const id of callbacks.keys()) runCallback(id);
  };
  return worker;
}

function runCallback(id) {
  const callback = callbacks.get(id);
  callbacks.delete(id);
  callback?.();
}

// Like setTimeout, but stays exact while Spotify's window is hidden, where normal timers only run once per second.
// Returns a function that cancels it.
export function runAfter(ms, callback) {
  const id = (nextId += 1);
  callbacks.set(id, callback);
  try {
    getWorker().postMessage([id, ms]);
  } catch {
    setTimeout(runCallback, ms, id);
  }
  return () => callbacks.delete(id);
}

export function sleep(ms) {
  return new Promise((resolve) => runAfter(ms, resolve));
}

// Resolves at the first event for which `isAwaited` returns true, or after `timeoutMs` at the latest.
export function waitForEvent(emitter, timeoutMs, isAwaited = () => true) {
  return new Promise((resolve) => {
    const finish = () => {
      cancelTimer();
      stopListening();
      resolve();
    };
    const cancelTimer = runAfter(timeoutMs, finish);
    const stopListening = emitter.on((...args) => {
      if (isAwaited(...args)) finish();
    });
  });
}

export function withTimeout(promise, timeoutMs, name = "Operation") {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${name} timed out after ${timeoutMs} ms`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function chunk(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

// Runs a task for every item, with at most `limit` running at the same time.
export async function forEachLimit(items, limit, task) {
  const queue = [...items];
  const worker = async () => {
    while (queue.length) await task(queue.shift());
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
