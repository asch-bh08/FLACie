import { linkServices } from './link-lab.mjs';

// The pretend music services on their own (node link-lab-serve.mjs --port N --art <address>), for a phone walk: a walk stands still while it reads the phone's screen (seconds each time), and services in
// its own process stood still with it: an answer meant to take 3 s came after more than the 6 s FLACie waits (run 51753401613, 25 Dec). POST /__mood sets the mood, whole.
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; }, mood = {}, services = linkServices({ mood, art: arg('--art') }), [answer] = services.listeners('request');
services.removeListener('request', answer);
services.on('request', (req, res) => {
  if (req.url !== '/__mood') return answer(req, res);
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => { for (const k of Object.keys(mood)) delete mood[k]; Object.assign(mood, JSON.parse(body || '{}')); res.end('ok'); });
});
services.listen(Number(arg('--port')), '127.0.0.1');
