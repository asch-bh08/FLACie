// The Brain: notes as dots, links as lines. A small force layout on a canvas. It stops working once it has settled or is out of sight.
const TAU = Math.PI * 2;

export class Graph {
  constructor(canvas, { colour, pick, calm }) {
    Object.assign(this, { canvas, colour, pick, calm, nodes: [], links: [], heat: 0, k: 1, x: 0, y: 0, hot: null, chosen: null, found: null, live: new Map(), frame: 0, shown: false, moved: false });
    this.g = canvas.getContext('2d'); this.fingers = new Map();
    new ResizeObserver(() => this.size()).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
    canvas.addEventListener('pointerdown', (e) => this.down(e)); canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => this.up(e));
    canvas.addEventListener('pointerleave', () => { if (!this.fingers.size && this.hot) { this.hot = null; this.wake(); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  }
  show(on) { this.shown = on; if (on) this.size(); this.wake(); }
  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.canvas.width = w * d; this.canvas.height = h * d; if (!this.moved) this.fit(); }
    this.wake();
  }
  set(notes) {
    const old = new Map(this.nodes.map((n) => [n.path, n])), at = new Map();
    this.nodes = notes.map((n, i) => { const o = old.get(n.path), a = i * 2.39996, r = 16 * Math.sqrt(i + 1), m = { path: n.path, title: n.title, x: o?.x ?? Math.cos(a) * r, y: o?.y ?? Math.sin(a) * r, vx: 0, vy: 0, deg: 0, near: new Set() }; at.set(n.path, m); return m; });
    this.links = [];
    for (const n of notes) for (const to of n.links) {
      const a = at.get(n.path), b = at.get(to);
      if (b && !a.near.has(b)) { a.near.add(b); b.near.add(a); a.deg++; b.deg++; this.links.push([a, b]); }
    }
    for (const n of this.nodes) n.r = 3.5 + Math.min(11, Math.sqrt(n.deg) * 2.1);
    this.heat = old.size ? 0.3 : 1;
    if (!old.size) for (let i = 0; i < (this.calm() ? 400 : 90); i++) this.step(); // most of the untangling happens before it is first drawn
    if (!this.moved) this.fit();
    this.wake();
  }
  step() {
    const N = this.nodes, t = this.heat;
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y, q = dx * dx + dy * dy;
      if (q > 90000) continue;
      if (q < 1) { dx = 0.5 + i % 3; dy = 0.5; q = 1; }
      const f = (700 * t) / q; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const [a, b] of this.links) {
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, f = ((l - 62) / l) * 0.3 * t, s = a.deg + b.deg;
      a.vx += (dx * f * b.deg) / s; a.vy += (dy * f * b.deg) / s; b.vx -= (dx * f * a.deg) / s; b.vy -= (dy * f * a.deg) / s;
    }
    for (const n of N) {
      const pull = (n.deg ? 0.018 : 0.034) * t; // notes nothing links to stay close by
      n.vx -= n.x * pull; n.vy -= n.y * pull;
      if (n === this.held) { n.vx = n.vy = 0; continue; }
      const v = Math.hypot(n.vx, n.vy), c = v > 14 ? 14 / v : 1;
      n.x += n.vx * c; n.y += n.vy * c; n.vx *= 0.58; n.vy *= 0.58;
    }
    this.heat *= 0.985; if (this.heat < 0.012) this.heat = 0;
  }
  fit() {
    if (!this.nodes.length || !this.w) return;
    const xs = this.nodes.map((n) => n.x).sort((a, b) => a - b), ys = this.nodes.map((n) => n.y).sort((a, b) => a - b);
    const x0 = xs[0], x1 = xs.at(-1), y0 = ys[0], y1 = ys.at(-1);
    this.k = Math.max(0.15, Math.min(1.6, (this.w - 50) / (x1 - x0 + 1), (this.h - 50) / (y1 - y0 + 1)));
    this.x = this.w / 2 - ((x0 + x1) / 2) * this.k; this.y = this.h / 2 - ((y0 + y1) / 2) * this.k;
  }
  zoom(f, x, y) { const k = Math.max(0.12, Math.min(5, this.k * f)); this.x = x - ((x - this.x) * k) / this.k; this.y = y - ((y - this.y) * k) / this.k; this.k = k; this.moved = true; this.wake(); }
  reset() { this.moved = false; this.fit(); this.wake(); }
  choose(path) { this.chosen = this.nodes.find((n) => n.path === path) ?? null; this.wake(); }
  find(paths) { this.found = paths && new Set(paths); this.wake(); }
  // path -> colour of the account working with that note right now
  agents(map) { this.live = map; this.wake(); }

  at(x, y) {
    let best = null, d = 22 ** 2;
    for (const n of this.nodes) { const q = (n.x * this.k + this.x - x) ** 2 + (n.y * this.k + this.y - y) ** 2, r = Math.max(0, Math.sqrt(q) - n.r * this.k) ** 2; if (r < d) { d = r; best = n; } }
    return best;
  }
  down(e) {
    this.canvas.setPointerCapture(e.pointerId); this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (this.fingers.size === 1) { this.from = [e.offsetX, e.offsetY]; this.dragged = false; this.held = this.at(e.offsetX, e.offsetY); this.hot = this.held; } else { this.held = null; this.dragged = true; }
    this.wake();
  }
  move(e) {
    const p = this.fingers.get(e.pointerId);
    if (!p) { const h = this.at(e.offsetX, e.offsetY); if (h !== this.hot) { this.hot = h; this.canvas.classList.toggle('over', !!h); this.wake(); } return; }
    const was = [...this.fingers.values()].map((q) => [...q]), dx = e.offsetX - p[0], dy = e.offsetY - p[1];
    p[0] = e.offsetX; p[1] = e.offsetY;
    if (this.fingers.size >= 2) {
      const now = [...this.fingers.values()], len = (q) => Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1;
      this.x += dx / 2; this.y += dy / 2; this.zoom(len(now) / len(was), (now[0][0] + now[1][0]) / 2, (now[0][1] + now[1][1]) / 2);
    } else {
      if (!this.dragged && Math.hypot(p[0] - this.from[0], p[1] - this.from[1]) < 7) return;
      this.dragged = true; this.moved = true;
      if (this.held) { this.held.x = (p[0] - this.x) / this.k; this.held.y = (p[1] - this.y) / this.k; this.heat = Math.max(this.heat, 0.25); } else { this.x += dx; this.y += dy; }
    }
    this.wake();
  }
  up(e) {
    this.fingers.delete(e.pointerId);
    if (!this.dragged && this.held && e.type === 'pointerup') this.pick(this.held.path);
    if (!this.fingers.size) { this.held = null; if (e.pointerType !== 'mouse') this.hot = null; }
    this.wake();
  }

  wake() { if (this.shown && !document.hidden && !this.frame) this.frame = requestAnimationFrame(() => this.tick()); }
  tick() {
    this.frame = 0;
    if (!this.shown || document.hidden || !this.w) return;
    if (this.heat) { if (this.calm()) while (this.heat && !this.held) this.step(); else this.step(); if (!this.moved) this.fit(); }
    this.draw();
    if (this.heat) this.wake();
  }
  draw() {
    const { g, k, d } = this, focus = this.hot ?? this.chosen, lit = (n) => (focus ? n === focus || focus.near.has(n) : this.found ? this.found.has(n.path) : true);
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const X = (n) => n.x * k + this.x, Y = (n) => n.y * k + this.y;
    for (const on of focus ? [false, true] : [false]) {
      g.beginPath();
      for (const [a, b] of this.links) if ((!!focus && (a === focus || b === focus)) === on) { g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
      g.strokeStyle = on ? this.colour(focus.path) : '#f4efe6'; g.globalAlpha = on ? 0.75 : focus || this.found ? 0.07 : 0.24; g.lineWidth = on ? 1.5 : 1; g.stroke();
    }
    for (const n of this.nodes) {
      const r = Math.max(2.2, n.r * Math.sqrt(k)), c = this.live.get(n.path);
      g.globalAlpha = lit(n) || c ? 1 : 0.16; g.fillStyle = this.colour(n.path);
      g.beginPath(); g.arc(X(n), Y(n), r, 0, TAU); g.fill();
      if (n === this.chosen || c) { g.strokeStyle = c ?? '#f4efe6'; g.lineWidth = 2; g.beginPath(); g.arc(X(n), Y(n), r + 4, 0, TAU); g.stroke(); if (c) { g.globalAlpha = 0.22; g.lineWidth = 8; g.beginPath(); g.arc(X(n), Y(n), r + 9, 0, TAU); g.stroke(); } }
    }
    // names: the ones that matter first, and never on top of each other
    g.font = '600 12px Archivo, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    const taken = [], first = (n) => (n === focus ? 1e6 : 0) + (this.live.has(n.path) ? 1e5 : 0) + (focus?.near.has(n) ? 1e4 : 0) + (this.found?.has(n.path) ? 1e3 : 0) + n.deg;
    for (const n of [...this.nodes].sort((a, b) => first(b) - first(a))) {
      const must = n === focus || this.live.has(n.path); if (!must && (!lit(n) || (k < 1.3 && !focus && !this.found && n.deg < 5))) continue;
      const t = n.path.split('/').pop().replace(/\.md$/, ''), w = g.measureText(t).width, x = Math.max(w / 2 + 4, Math.min(this.w - w / 2 - 4, X(n))), y = Y(n) + Math.max(2.2, n.r * Math.sqrt(k)) + 5;
      if (X(n) < 0 || X(n) > this.w || y < 0 || y > this.h - 12) continue;
      const box = [x - w / 2 - 4, y - 2, x + w / 2 + 4, y + 15];
      if (taken.some((q) => q[0] < box[2] && q[2] > box[0] && q[1] < box[3] && q[3] > box[1])) continue;
      taken.push(box); if (taken.length > 60) break;
      g.globalAlpha = 0.9; g.lineWidth = 4; g.strokeStyle = '#101416'; g.lineJoin = 'round'; g.strokeText(t, x, y); g.globalAlpha = must ? 1 : 0.85; g.fillStyle = '#f4efe6'; g.fillText(t, x, y);
    }
    g.globalAlpha = 1;
  }
}
