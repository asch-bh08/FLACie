// Kokoro's stand-in for the phone walks: every line is the same real clip, made in `ms`. It runs in a thread of its own: adbui.mjs waits for adb with
// execFileSync, which stands the walk's own thread still for seconds (a screen read, a picture), and a voice answering from that thread was late by as
// much: dj-android.mjs then said the phone had lost the first song's line.
//   const voice = await startVoice({ port, ms, clip });   voice.said(), voice.slowestMs(), voice.close()
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

export async function startVoice({ port, ms, clip }) {
  const counts = new Int32Array(new SharedArrayBuffer(8));   // read straight from memory: a message would wait for the walk's thread
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { voice: true, port, ms, clip, counts } });
  await new Promise((ok, no) => { w.once('message', ok); w.once('error', no); });
  return { said: () => Atomics.load(counts, 0), slowestMs: () => Atomics.load(counts, 1), close: () => w.terminate() };
}

if (!isMainThread && workerData?.voice) {
  const { port, ms, clip, counts } = workerData, body = fs.readFileSync(clip);
  http.createServer((req, res) => {
    // FLACie Web looks whether the voice is there and waits 3 s (HelperWatch): like the real one this answers at once, and it is no line said
    if (req.method === 'GET' && req.url === '/healthz') { req.resume(); res.writeHead(200); res.end('ok'); return; }
    const t0 = Date.now(); req.resume();
    req.on('end', () => setTimeout(() => {
      Atomics.add(counts, 0, 1); Atomics.store(counts, 1, Math.max(Atomics.load(counts, 1), Date.now() - t0));
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': body.length }); res.end(body);
    }, ms));
  }).listen(port, '127.0.0.1', () => parentPort.postMessage('up'));
}
