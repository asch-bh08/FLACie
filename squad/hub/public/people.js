// Accounts as people see them: name, badge and state.
import { svg } from './ui.js';
import { who } from './links.js';
export { who };

const SIGN = ['M0-17 15-8.500V8.500L0 17-15 8.500V-8.500Z', 'M-13-15H13V3Q13 13 0 17-13 13-13 3Z', 'M0-17 17 0 0 17-17 0Z', 'M-15 14V-3A15 15 0 0 1 15-3V14Z', 'M-16-12H16L0 17Z', 'M0-16A16 16 0 1 0 .01-16Z', 'M-14-14H14V14H-14Z'];
export const WORD = { 'signed-out': 'Signed out', stopped: 'Stopped', idle: 'Free', working: 'Working', limit: 'At its limit', error: 'Problem' };
// "Account 2 on the gaming PC" is Account 2, at the Gaming PC. The PC stands under the name, never in it.
export const pcName = (h) => { const t = (h ?? '').replace(/^(?:the )/i, ''); return /^[a-z]{1,3}(?:-\d+)?$/i.test(t) ? t.toUpperCase() : t.replace(/-/g, ' ').replace(/\bpc\b/gi, 'PC').replace(/^./, (c) => c.toUpperCase()); };
// Everybody by the same short code: Account 2 (a2), the PC it is on, and its helpers as Agent 1 (ag1), Agent 2 (ag2).
const nums = new Map(); // account -> helper -> its number: it keeps it while the helper is listed
export function coded(list) {
  const cut = (l) => { const [n, mail] = who(l); return { n, mail, no: /^Account (\d+)/i.exec(n)?.[1] }; }, mails = new Map(); for (const a of list) { const c = cut(a.label); if (c.no && c.mail) mails.set(c.no, c.mail); }
  return list.map((a) => {
    const { n, mail, no } = cut(a.label), pc = pcName(a.pc ?? / on the (.+)$/i.exec(n)?.[1] ?? (/ NUC$/.test(n) ? 'nuc' : '')), short = no ? `Account ${no} (a${no})` : n, m = mail || mails.get(no) || '';
    const was = nums.get(a.id) ?? new Map(), now = new Map(), hs = a.helpers ?? []; for (const h of hs) if (was.has(h.id)) now.set(h.id, was.get(h.id));
    for (const h of hs) if (!now.has(h.id)) { let k = 1; const used = new Set(now.values()); while (used.has(k)) k++; now.set(h.id, k); } nums.set(a.id, now);
    return { ...a, short, place: no ? pc : '', label: `${short}${no && pc ? ` ${pc}` : ''}${m ? ` (${m})` : ''}`, ...(a.helpers && { helpers: hs.map((h) => ({ ...h, code: `Agent ${now.get(h.id)} (ag${now.get(h.id)})` })) }) };
  });
}
// What it did, as a person would tell it: its own words stand alone, the steps between them become one line.
const DID = { run: ['ran a command', 'ran $ commands'], edit: ['changed a file', 'changed $ files'], web: ['looked something up', 'looked up $ things'] };
export function tale(feed) {
  const rows = []; let g = null;
  for (const e of feed) {
    if (e.kind === 'say') { rows.push({ say: true, at: e.at, text: e.text }); g = null; continue; }
    if (e.kind === 'done') { g = null; if (!rows.at(-1)?.end) rows.push({ end: true, at: e.at, text: 'Finished this step' }); else rows.at(-1).at = e.at; continue; }
    if (!g) rows.push(g = { at: e.at, n: {} }); const k = e.kind === 'read' ? (/\.(jpe?g|png|webp)$/i.test(e.text) ? 'see' : 'read') : e.kind; g.n[k] = (g.n[k] ?? 0) + 1; g.at = e.at;
  }
  const all = { ...DID, see: ['checked a picture', 'checked $ pictures'], read: ['read a file', 'read $ files'] };
  for (const r of rows) if (r.n) { const t = Object.entries(r.n).map(([k, n]) => (all[k] ?? ['did a step', 'did $ steps'])[n > 1 ? 1 : 0].replace('$', n)).join(', '); r.text = t.charAt(0).toUpperCase() + t.slice(1); }
  return rows;
}
export const letter = (name) => (/\d+/.exec(name)?.[0] ?? name[0] ?? '?').slice(0, 2).toUpperCase();
export const sign = (n, t) => { const words = t && svg('text', { y: n % SIGN.length === 4 ? 1 : 5, 'text-anchor': 'middle' }, t); return svg('svg', { viewBox: '-20 -20 40 40', class: 'sign', 'aria-hidden': 'true' }, svg('path', { d: SIGN[n % SIGN.length] }), words || svg('circle', { r: 4 })); };
