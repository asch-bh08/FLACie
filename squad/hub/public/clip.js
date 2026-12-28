// Screenshot tool (4t8): paste or take a screenshot, press what is meant, and one press puts the whole picture with every numbered close-up on the clipboard, ready for a chat.
// Everything happens in this window; no picture is sent anywhere.
import { $, btn, el } from './ui.js';
import { finder, roomy } from './clip-find.js';

const shots = [null, null], marks = []; let slot = 0;   // shot: { canvas, find }; mark: { shot, parts, at }
const say = (t, bad) => { const p = $('#say'); p.textContent = t; p.className = bad ? 'bad' : ''; };
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const alike = () => shots[0] && shots[1] && shots[0].canvas.width === shots[1].canvas.width && shots[0].canvas.height === shots[1].canvas.height;
const cutOf = (m, of = m.shot) => { const c = shots[of].canvas, b = roomy(m.parts[m.at], c.width, c.height), k = canvas(b.w, b.h); k.getContext('2d').drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h); return k; };
/** The close-ups of one number: from its own picture, and the same place of the other when both are the same size (before and after). */
const cuts = (m) => (alike() ? [0, 1].map((i) => cutOf(m, i)) : [cutOf(m)]);

async function put(source, i = shots[0] ? 1 : 0) {
  try {
    const bmp = source instanceof Blob ? await createImageBitmap(source) : source, c = canvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    shots[i] = { canvas: c, find: null }; for (let k = marks.length - 1; k >= 0; k--) if (marks[k].shot === i) marks.splice(k, 1); say(''); draw();
  } catch { say('That is not a picture this browser can read.', true); }
}
const find = (s, x, y) => (s.find ??= finder(s.canvas.getContext('2d').getImageData(0, 0, s.canvas.width, s.canvas.height)))(x, y);
async function take(i) {
  let stream; try { stream = await navigator.mediaDevices.getDisplayMedia({ video: true }); } catch { return; }   // (closed without choosing: nothing to say)
  const v = el('video', { muted: true, srcObject: stream }); await v.play(); await new Promise((ok) => setTimeout(ok, 350));   // the browser's own window for choosing is gone by then
  const c = canvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0); stream.getTracks().forEach((t) => t.stop()); await put(c, i);
}

function view(i) {
  const s = shots[i], v = el('div', { className: 'view' }, s.canvas); let from = null, own = null;
  const at = (e) => { const r = s.canvas.getBoundingClientRect(); return [(e.clientX - r.left) * s.canvas.width / r.width, (e.clientY - r.top) * s.canvas.height / r.height]; };
  const lay = (b, box) => { const pc = (n, of) => `${n / of * 100}%`, { width: w, height: h } = s.canvas; Object.assign(box.style, { left: pc(b.x, w), top: pc(b.y, h), width: pc(b.w, w), height: pc(b.h, h) }); return box; };
  marks.forEach((m, n) => { if (m.shot === i || alike()) v.append(lay(roomy(m.parts[m.at], s.canvas.width, s.canvas.height), el('div', { className: 'box' }, el('b', {}, String(n + 1))))); });
  // a press finds the part by itself; dragging with the mouse draws one's own frame
  v.onpointerdown = (e) => { if (e.button) return; from = at(e); own = null; if (e.pointerType === 'mouse') { e.preventDefault(); v.setPointerCapture(e.pointerId); } };
  v.onpointermove = (e) => { if (!from || e.pointerType !== 'mouse') return; const [x, y] = at(e), b = { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) }; if (!own && Math.max(b.w, b.h) * s.canvas.clientWidth / s.canvas.width < 8) return; own ??= v.appendChild(el('div', { className: 'box' })); own.b = b; lay(b, own); };
  v.onpointercancel = () => { from = null; own?.remove(); own = null; };
  v.onpointerup = () => { if (!from) return; const [x, y] = from, b = own?.b; from = null; marks.push(b && b.w > 4 && b.h > 4 ? { shot: i, parts: [b], at: 0 } : { shot: i, ...find(s, x, y) }); say(''); draw(); };
  return v;
}
function card(i) {
  const s = shots[i], choose = () => { slot = i; $('#file').click(); };
  const head = el('div', {}, el('h2', {}, shots[1] || i ? ['Before', 'After'][i] : 'The picture'), s && btn(null, 'Remove', () => { shots[i] = null; if (!i && shots[1]) { [shots[0], shots[1]] = [shots[1], null]; } marks.splice(0, marks.length, ...marks.filter((m) => m.shot !== i).map((m) => ({ ...m, shot: 0 }))); draw(); }, 'quiet'));
  if (s) return el('section', { className: 'shot' }, head, view(i));
  const drop = el('div', { className: 'empty' }, el('p', {}, i ? 'An after picture, if there is one' : 'Paste with Ctrl and V, or drop a picture here'), el('div', { className: 'row' }, navigator.mediaDevices?.getDisplayMedia && btn(null, 'Take a picture', () => take(i), i ? '' : 'primary'), btn(null, 'Choose a file', choose)));
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over'); drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) put(e.dataTransfer.files[0], i); };
  return el('section', { className: 'shot' }, head, drop);
}
function draw() {
  $('#pics').replaceChildren(card(0), ...(shots[0] ? [card(1)] : []));
  $('#clip footer').hidden = !shots[0]; $('#cutouts').hidden = !marks.length;
  $('#cutouts ol').replaceChildren(...marks.map((m, n) => {
    const step = (d, label) => { const b = btn(null, label, () => { m.at += d; draw(); }); b.disabled = !m.parts[m.at + d]; b.setAttribute('aria-label', `${label}, number ${n + 1}`); return b; }, gone = btn(null, 'Remove', () => { marks.splice(n, 1); draw(); }); gone.setAttribute('aria-label', `Remove number ${n + 1}`);
    return el('li', {}, el('b', {}, `Number ${n + 1}`), el('div', { className: 'cuts' }, ...cuts(m)), el('div', { className: 'row' }, step(-1, 'Smaller'), step(1, 'Larger'), gone));
  }));
}

/** One picture of it all: the whole screenshots with their numbers, and every close-up large under them. */
export function sheet() {
  const all = shots.filter(Boolean), two = all.length > 1, P = 24, wide = Math.min(1800, Math.max(1100, all.reduce((n, s) => n + s.canvas.width, 0) + P * 3)), each = (wide - P * (all.length + 1)) / all.length;
  const tops = all.map((s) => { const k = Math.min(1, each / s.canvas.width, 1100 / s.canvas.height); return { s, k, w: s.canvas.width * k, h: s.canvas.height * k }; }), topH = Math.max(...tops.map((t) => t.h)), head = two ? 44 : 0;
  // close-ups: up to three times as large, side by side as they fit
  const rows = []; let line = [], x = P;
  marks.forEach((m, n) => {
    const cs = cuts(m), room = (wide - P * 2 - (cs.length - 1) * 12) / cs.length, k = Math.min(3, room / cs[0].width, 420 / cs[0].height), w = cs[0].width * k * cs.length + (cs.length - 1) * 12;
    if (line.length && x + Math.max(w, 120) > wide - P) { rows.push(line); line = []; x = P; } line.push({ n, cs, k, x, w }); x += Math.max(w, 120) + P;
  }); if (line.length) rows.push(line);
  const high = rows.map((r) => Math.max(...r.map((p) => p.cs[0].height * p.k)) + 40 + P), c = canvas(wide, P + head + topH + P + high.reduce((a, b) => a + b, 0)), g = c.getContext('2d');
  g.fillStyle = '#101416'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.textBaseline = 'middle';
  const word = (t, X, Y, size = 24) => { g.font = `700 ${size}px Archivo, sans-serif`; g.fillStyle = '#f4efe6'; g.textAlign = 'left'; g.fillText(t, X, Y); };
  const num = (n, X, Y) => { g.beginPath(); g.arc(X, Y, 16, 0, 7); g.fillStyle = '#e8774f'; g.fill(); g.strokeStyle = '#101416'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#1a120c'; g.font = '700 18px Archivo, sans-serif'; g.textAlign = 'center'; g.fillText(String(n + 1), X, Y + 1); };
  tops.forEach((t, i) => {
    const X = P + i * (each + P), Y = P + head, of = shots.indexOf(t.s); if (two) word(['Before', 'After'][i], X, P + 14); g.drawImage(t.s.canvas, X, Y, t.w, t.h);
    marks.forEach((m, n) => { if (m.shot !== of && !alike()) return; const b = roomy(m.parts[m.at], t.s.canvas.width, t.s.canvas.height), q = [X + b.x * t.k, Y + b.y * t.k, b.w * t.k, b.h * t.k]; g.strokeStyle = '#101416'; g.lineWidth = 6; g.strokeRect(...q); g.strokeStyle = '#e8774f'; g.lineWidth = 3; g.strokeRect(...q); num(n, Math.max(18, q[0] - 9), Math.max(18, q[1] - 9)); });
  });
  let Y = P + head + topH + P; rows.forEach((r, i) => { for (const p of r) { num(p.n, p.x + 16, Y + 16); p.cs.forEach((k, j) => { const w = k.width * p.k; if (p.cs.length > 1 && w > 70) word(['Before', 'After'][j], p.x + j * (w + 12) + (j ? 0 : 42), Y + 17, 18); g.drawImage(k, p.x + j * (w + 12), Y + 40, w, k.height * p.k); }); } Y += high[i]; });
  return c;
}
const blob = () => new Promise((ok, no) => sheet().toBlob((b) => (b ? ok(b) : no(new Error('too large'))), 'image/png'));
$('#copy').onclick = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); say('Copied. Paste it into the chat.'); } catch { say('This browser does not let a page copy a picture. Save it instead.', true); } };
$('#save').onclick = async () => { try { const u = URL.createObjectURL(await blob()), a = el('a', { href: u, download: 'screenshot-parts.png' }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 10_000); say('Saved.'); } catch { say('The picture could not be made.', true); } };
$('#again').onclick = () => { shots.fill(null); marks.length = 0; say(''); draw(); };
$('#file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) put(f, slot); };
addEventListener('paste', (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); put(f); } });
addEventListener('keydown', (e) => { if (!(e.ctrlKey || e.metaKey) || !shots[0]) return; if (e.key === 'c' && !String(getSelection())) { e.preventDefault(); $('#copy').click(); } if (e.key === 'z' && marks.length) { e.preventDefault(); marks.pop(); draw(); } });
draw();
