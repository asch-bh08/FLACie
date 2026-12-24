// Prints the project's mockups as JSON: {files:[{path, title, at, html}], left} (at = its last change, in ms). For the Hub's Mockups page. Reads files only.
// Only git-TRACKED .html under design/ and docs/ of a PUBLIC repo, never docs/private. Newest first, 2 MB each and 20 MB in all; `left` counts what was left out.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(process.env.SQUAD_REPO || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const SPEC = [':(glob)design/**/*.html', ':(glob)docs/**/*.html'];
const PLAIN = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&middot;': '\u00b7', '&mdash;': '-', '&ndash;': '-' };

export function readMockups(repo = REPO, one = 2 << 20, all = 20 << 20) {
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(`git ${a[0]} failed: ${(r.stderr || r.error?.message || '').trim().slice(0, 200)}`);
    return r.stdout;
  };
  const tracked = git('ls-files', '-z', '--', ...SPEC).split('\0').filter((p) => p && !/^docs\/private(\/|$)/i.test(p) && !/\.tpl\.html$/i.test(p));
  const at = new Map(); let t = 0;
  for (const l of git('log', '-n', '4000', '--format=@%ct', '--name-only', '--', ...SPEC).split('\n')) { if (l.startsWith('@')) t = Number(l.slice(1)); else if (l && !at.has(l)) at.set(l, t); }
  tracked.sort((a, b) => (at.get(b) ?? 0) - (at.get(a) ?? 0) || a.localeCompare(b));
  const files = []; let room = all, left = 0;
  for (const p of tracked) {
    const f = path.join(repo, p), s = fs.lstatSync(f, { throwIfNoEntry: false });
    if (!s?.isFile()) continue; // gone, or a link that could point outside the repo
    if (s.size > one) { left++; continue; }
    const html = fs.readFileSync(f, 'utf8');
    if (/<script[^>]+src=["'](?!https?:|data:|\/\/)/i.test(html)) { left++; continue; } // needs a script file of its own, so it would show up empty
    const title = (/<title[^>]*>([^<]{1,200})/i.exec(html)?.[1] ?? '').replace(/&[#\w]+;/g, (e) => PLAIN[e] ?? ' ').replace(/\s+/g, ' ').trim();
    const x = { path: p, title: title || path.basename(p, '.html'), at: (at.get(p) ?? 0) * 1000, html }, size = Buffer.byteLength(JSON.stringify(x)) + 1;
    if (size > room) { left++; continue; }
    room -= size; files.push(x);
  }
  return { files, left };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.stdout.write(JSON.stringify(readMockups()));
