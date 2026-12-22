// The demo page with the Hub's own security headers: node test/demo/serve.mjs [port], then open /demo/brain3d.html
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), pub = path.join(here, '../../public'), MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', bin: 'application/octet-stream', woff2: 'font/woff2' };
export const CSP = /'Content-Security-Policy': "([^"]+)"/.exec(fs.readFileSync(path.join(here, '../../server.mjs'), 'utf8'))[1]; // the real one, so the demo cannot be looser
export const serve = (port = 0) => new Promise((done) => {
  const s = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), [base, rel] = p.startsWith('/demo/') ? [here, p.slice(6)] : [pub, p.slice(1)], f = path.join(base, rel);
    if (!f.startsWith(base) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[f.split('.').pop()] ?? 'text/plain', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }); res.end(fs.readFileSync(f));
  });
  s.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, close: () => new Promise((r) => { s.close(r); s.closeAllConnections(); }) }));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`${(await serve(Number(process.argv[2]) || 8099)).url}/demo/brain3d.html`);
