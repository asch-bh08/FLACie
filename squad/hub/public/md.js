// Markdown to page. parse() makes a plain tree; render() builds real nodes from it, so nothing in a note can ever become HTML or script.
import { WORD, mention } from './links.js';

const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

export function parse(md) {
  const lines = String(md).split('\n'), out = [];
  let para = [];
  const flush = () => { if (para.length) out.push({ t: 'p', text: para.join('\n') }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = /^\s{0,3}(`{3,}|~{3,})/.exec(l))) {
      flush();
      const body = [];
      while (++i < lines.length && !lines[i].trimStart().startsWith(m[1])) body.push(lines[i]);
      const lang = l.slice(m[0].length).trim().split(/[\s{]/)[0].slice(0, 20); out.push({ t: 'code', text: body.join('\n'), ...(lang && { lang }) });
    } else if (!l.trim()) flush();
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { flush(); out.push({ t: 'h', n: m[1].length, text: m[2].replace(/\s#+$/, '') }); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push({ t: 'hr' }); }
    else if ((m = /^(\s*)([-*+]|\d{1,6}[.)])\s+(\[[ xX~?]\]\s)?(.*)$/.exec(l))) {
      flush();
      const item = { depth: Math.min(5, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), num: /\d/.test(m[2]) ? m[2].replace(/\D/g, '') : null, box: m[3] ? m[3][1].trim().toLowerCase() || 'open' : null, text: m[4] };
      if (out.at(-1)?.t === 'list') out.at(-1).items.push(item); else out.push({ t: 'list', items: [item] });
    } else if (/^\s*>/.test(l)) {
      flush();
      const text = l.replace(/^\s*>\s?/, '');
      if (out.at(-1)?.t === 'quote' && /^\s*>/.test(lines[i - 1])) out.at(-1).text += `\n${text}`; else out.push({ t: 'quote', text });
    } else if (l.includes('|') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? '') && lines[i + 1].includes('|')) {
      flush();
      const rows = [cells(l)]; i++;
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) rows.push(cells(lines[++i]));
      out.push({ t: 'table', rows });
    } else if (/^\s{2,}\S/.test(l) && !para.length && out.at(-1)?.t === 'list' && lines[i - 1]?.trim()) out.at(-1).items.at(-1).text += `\n${l.trim()}`;
    else para.push(l.trim());
  }
  flush();
  return out;
}

// Every piece is bounded, so a long odd line cannot make this slow.
const INLINE = /(`{1,3})([^`\n]{1,500})\1|!?\[([^[\]\n]{0,300})\]\(\s*<?([^()\s<>]{1,500}(?:\([^()\s]{0,100}\))?)>?(?:\s+["'][^"'\n]{0,200}["'])?\s*\)|\[\[([^[\]\n]{1,200})\]\]|\*\*([^\n]{1,600}?)\*\*|~~([^~\n]{1,300})~~|(?<![\w*])\*([^*\s][^*\n]{0,300})\*(?!\w)|(https?:\/\/[^\s<>()"'`]{1,500})/g;

export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; }
}

export function inline(text, find = () => null, from = '', depth = 0) {
  const out = [], plain = (s) => {
    let last = 0;
    for (const m of s.matchAll(WORD)) {
      const to = mention(m[0], find, from);
      if (!to || to === from) continue;
      if (m.index > last) out.push({ t: 'text', text: s.slice(last, m.index) });
      out.push({ t: 'note', to, kids: [{ t: 'text', text: m[0] }] }); last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ t: 'text', text: s.slice(last) });
  };
  if (depth > 3) { plain(text); return out; }
  const kids = (s) => inline(s, find, from, depth + 1);
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) plain(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[2] !== undefined) { const to = mention(m[2].trim(), find, from); out.push(to && to !== from ? { t: 'note', to, kids: [{ t: 'text', text: m[2] }] } : { t: 'code', text: m[2] }); }
    else if (m[4] !== undefined) {
      const url = safeUrl(m[4]), to = url ? null : find(m[4], from), label = [{ t: 'text', text: m[3] || m[4] }];
      out.push(url ? { t: 'link', url, kids: label } : to ? { t: 'note', to, kids: label } : label[0]);
    } else if (m[5] !== undefined) { const [name, label] = m[5].split('|'), to = find(name, from); out.push(to ? { t: 'note', to, kids: [{ t: 'text', text: label ?? name }] } : { t: 'missing', name: name.trim(), kids: [{ t: 'text', text: label ?? name }] }); }
    else if (m[6] !== undefined) out.push({ t: 'b', kids: kids(m[6]) });
    else if (m[7] !== undefined) out.push({ t: 's', kids: kids(m[7]) });
    else if (m[8] !== undefined) out.push({ t: 'i', kids: kids(m[8]) });
    else { const u = m[9].replace(/[.,;:!?]+$/, ''), url = safeUrl(u); last -= m[9].length - u.length; out.push(url ? { t: 'link', url, kids: [{ t: 'text', text: u }] } : { t: 'text', text: u }); }
  }
  if (last < text.length) plain(text.slice(last));
  return out;
}

// open(path) follows a link; create(name), when given, makes the note a [[link]] is still missing.
export function render(md, { doc = document, find, from, open, create, code }) {
  const make = (tag, cls, ...kids) => { const e = doc.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
  const span = (n) => {
    if (n.t === 'text') return doc.createTextNode(n.text);
    if (n.t === 'code') return make('code', '', n.text);
    const kids = n.kids.map(span);
    if (n.t === 'link') { const a = make('a', 'out', ...kids); a.href = n.url; a.rel = 'noopener noreferrer'; a.target = '_blank'; return a; }
    if (n.t === 'missing') { if (!create?.(n.name)) return make('span', '', ...kids); const b = make('button', 'nlink missing', ...kids); b.type = 'button'; b.title = 'No note yet. Tap to write it.'; b.addEventListener('click', create(n.name)); return b; }
    if (n.t === 'note') { const b = make('button', 'nlink', ...kids); b.type = 'button'; b.dataset.to = n.to; b.addEventListener('click', () => open(n.to)); return b; }
    return make({ b: 'strong', i: 'em', s: 's' }[n.t], '', ...kids);
  };
  const words = (t) => inline(t, find, from).map(span);
  return parse(md).map((b) => {
    if (b.t === 'h') return make(`h${Math.min(6, b.n + 1)}`, '', ...words(b.text));
    if (b.t === 'hr') return make('hr');
    if (b.t === 'code') return code ? code(b.text, b.lang) : make('pre', '', make('code', '', b.text));
    if (b.t === 'quote') return make('blockquote', '', ...words(b.text));
    if (b.t === 'table') return make('div', 'tbl', make('table', '', ...b.rows.map((r, i) => make('tr', '', ...r.map((c) => make(i ? 'td' : 'th', '', ...words(c)))))));
    if (b.t === 'list') return make('ul', '', ...b.items.map((i) => {
      const mark = i.box ? make('span', `box ${i.box === 'x' ? 'on' : ''}`, i.box === 'x' ? '\u2713' : '') : make('span', 'mark', i.num ? `${i.num}.` : '\u2022');
      return make('li', `d${i.depth}`, mark, make('div', '', ...words(i.text)));
    }));
    return make('p', '', ...words(b.text));
  });
}
