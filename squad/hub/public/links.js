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
