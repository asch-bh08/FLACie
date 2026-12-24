// Which note a link, a [[wikilink]] or a file name in the text means. Used by the server (the graph) and by the page (the reader).
const base = (p) => p.split('/').pop().toLowerCase();

export function resolver(paths) {
  const byPath = new Map(paths.map((p) => [p.toLowerCase(), p])), byName = new Map();
  for (const p of paths) byName.set(base(p), byName.has(base(p)) ? null : p); // two notes with one name: only a full path tells them apart
  return (raw, from = '') => {
    let t = String(raw).split(/[#?|]/)[0].trim().replace(/\\/g, '/').toLowerCase();
    if (!t || /^[a-z][a-z0-9+.-]*:/.test(t)) return null;
    if (!t.endsWith('.md')) t += '.md';
    const dir = from.toLowerCase().split('/').slice(0, -1);
    for (const start of [dir, []]) {
      const out = [...start];
      for (const s of t.split('/')) if (s === '..') out.pop(); else if (s && s !== '.') out.push(s);
      if (byPath.has(out.join('/'))) return byPath.get(out.join('/'));
    }
    return byName.get(base(t)) ?? null;
  };
}

// A word that may name a note: "docs/PLAN.md", or a long dashed name without its ending ("HANDOFF-2026-12-15").
export const WORD = /[A-Za-z0-9_][\w./-]*/g;
export function mention(word, find, from) {
  const w = word.replace(/[./-]+$/, '');
  return /\.md$/i.test(w) || (w.length >= 8 && w.includes('-') && !w.includes('.')) ? find(w, from) : null;
}

export function linksOf(note, find) {
  const out = new Set();
  for (const m of note.md.matchAll(/\]\(\s*<?([^)\s>]{1,300})/g)) out.add(find(m[1], note.path));
  for (const m of note.md.matchAll(/\[\[([^[\]\n]{1,200})\]\]/g)) out.add(find(m[1], note.path));
  for (const m of note.md.matchAll(WORD)) out.add(mention(m[0], find, note.path));
  out.delete(null); out.delete(note.path);
  return [...out];
}

// A long name made shorter at a natural place, never with dots.
export function short(s, n = 90) {
  if (s.length <= n) return s;
  const c = s.slice(0, n + 1), at = Math.max(c.lastIndexOf(', '), c.lastIndexOf(': '), c.lastIndexOf('. '), c.lastIndexOf(' ('));
  return at > 25 ? c.slice(0, at) : c.replace(/\s+\S*$/, '');
}

// "Account 2 (me@example.com)" as a name and an email.
export const who = (label) => { const m = /^(.{0,60}?)[\s(:,-]*([^\s()<>]+@[^\s()<>]+)\)?$/.exec(label); return m ? [m[1].trim() || m[2], m[1].trim() ? m[2] : ''] : [label, '']; };
// Mockups by what they are of: "Playlist page" with its versions A to E. Pages that stand alone come last.
export function bySubject(files) {
  const sets = new Map(), rest = [];
  for (const f of files) {
    const m = /^(.{2,60}?) ([A-Z]\d?): (.+)$/.exec(f.title), dir = f.path.split('/').slice(0, -1).join('/');
    if (m) { const s = sets.get(dir + m[1]) ?? { word: m[1], dir, files: [] }; s.files.push({ ...f, name: `${m[2]}: ${m[3]}` }); sets.set(dir + m[1], s); } else rest.push(f);
  }
  const plain = (f) => { const t = f.title.replace(/^FLACie:?\s+/, '').replace(/\s*\([^()]*\d[^()]*\)\s*$/, '').replace(/: pick one$/i, '').trim(), w = t.length > 5 ? t : f.path.split('/').slice(-2, -1)[0].replace(/[-_]/g, ' '); return w[0].toUpperCase() + w.slice(1); };
  const out = [];
  for (const s of sets.values()) {
    if (s.files.length < 2) { rest.push(...s.files); continue; }
    const d = s.dir.split('/').pop().replace(/[-_]/g, ' '); // the folder can say more: "playlist-page" for "Playlist"
    out.push({ subject: d.toLowerCase().startsWith(`${s.word.toLowerCase()} `) ? s.word + d.slice(s.word.length) : s.word, files: s.files.sort((a, b) => a.name.localeCompare(b.name)) });
  }
  if (rest.length) out.push({ subject: 'Other pages', files: rest.map((f) => ({ ...f, name: plain(f) })) });
  return out;
}
// The first sentence and the rest, so the voice can start on the first while the rest is made.
export function halves(s) { const m = /^([^]{12,}?[.!?])\s+(?=\S)([^]+)$/.exec(s.trim()); return m ? [m[1], m[2]] : [s.trim()]; }
// What a program is, in plain words, where that is known.
const PROGRAMS = [[/^claude/, 'Claude'], [/^(qemu|emulator|crashpad)/, 'Emulator'], [/^adb$/, 'Phone link'], [/^(java|javaw|gradle|kotlin)/, 'Phone build'], [/^(testhost|vstest|headless_shell|chrome-headless|playwright|chromium)/, 'Tests'], [/^(dotnet|msbuild|vbcscompiler)/, 'Web build and tests'], [/^node$/, 'Tools and tests (Node)'], [/^python/, 'Python'], [/^(msmpeng|nissrv|mpdefender|securityhealth)/, 'Windows Defender'], [/^(chrome|google chrome)$/, 'Chrome'], [/^msedge/, 'Edge'], [/^firefox$/, 'Firefox'], [/^(powershell|pwsh|bash|sh|cmd|conhost|openconsole|windowsterminal)$/, 'Command line'], [/^git\b/, 'Git'], [/^explorer$/, 'Windows desktop'], [/^(dwm|csrss)$/, 'Windows display'], [/^search(indexer|host|app|protocolhost)/, 'Windows Search'], [/^(svchost|services|lsass|wmiprvse|runtimebroker|system|registry)$/, 'Windows'], [/^(tiworker|trustedinstaller|wuauclt|mousocoreworker)$/, 'Windows Update'], [/^(vmmem|vmwp|docker|com\.docker|wsl)/, 'Docker and Linux'], [/^tailscale/, 'Tailscale']];
export const program = (n) => { const k = n.toLowerCase().replace(/\.exe$/, ''); return PROGRAMS.find(([r]) => r.test(k))?.[1] ?? n.replace(/\.exe$/i, ''); };
// Rows that are the same thing of the same account become one.
export function programs(top) {
  const m = new Map(), add = (a, b) => (a === null ? b : b === null ? a : a + b);
  for (const p of top) { const name = program(p.name), k = `${name} ${p.account}`, o = m.get(k); m.set(k, o ? { ...o, cpu: add(o.cpu, p.cpu), memMb: add(o.memMb, p.memMb) } : { ...p, name }); }
  return [...m.values()];
}

// ---------- only the newest (4h0)
/** "library-3" is round 3 of "library"; a name without a number is round 1. */
export function round(name) { const m = /^(.*[a-z])-?(\d{1,2})$/i.exec(name); return m ? { of: m[1].toLowerCase(), n: Number(m[2]) } : { of: name.toLowerCase(), n: 1 }; }
/** The picks of the newest round of each question. One that names a pick of that round in "with", or is named by it, belongs to it. */
export function newestPicks(list) {
  const top = new Map(); for (const p of list) { const r = round(p.id); if (!(top.get(r.of)?.n >= r.n)) top.set(r.of, { n: r.n, p }); }
  return list.filter((p) => { const t = top.get(round(p.id).of).p; return p === t || p.with === t.id || t.with === p.id; });
}
/** Picks page: what waits for an answer and what is not built yet. A built one is finished, so it leaves. */
export const openPicks = (list) => list.filter((p) => p.state !== 'built');
/** Mockups that stand alone, newest round only: "moves2" replaces "moves", "sheet-2026-12-12" replaces "sheet-2026-12-11". What was turned down before never shows. */
export function newestFiles(files) {
  const key = (f) => {
    const w = f.path.split('/'), name = w.pop().replace(/\.html$/i, ''), dir = w.pop() ?? '', d = round(dir), day = /^(.*?)[-_](\d{4})-(\d\d)-(\d\d)$/.exec(name);
    return [{ of: `${w.join('/')}/${d.of}/`, n: d.n }, ...(day ? [{ of: `${w.join('/')}/${dir}/${day[1]}`, n: Number(day[2] + day[3] + day[4]) }] : [])];
  };
  const top = new Map(), all = files.filter((f) => !/(^|\/)rejected\//i.test(f.path)); for (const f of all) for (const k of key(f)) top.set(k.of, Math.max(top.get(k.of) ?? 0, k.n));
  return all.filter((f) => key(f).every((k) => top.get(k.of) === k.n));
}

/** How far a part or the whole is, 0 to 100. A half done ask counts for half: `far` is the open asks' own percentages added up (4e4). */
export const howFar = (g) => Math.min(100, Math.floor((100 * g.done + (g.far ?? 0)) / Math.max(1, g.done + g.open)));
