// The Brain: notes as dots, links as lines. A small force layout on a canvas. It stops working once it has settled or is out of sight.
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Graph {
  // small: the little map next to an open note, where every name shows and the whole map stays in view
  constructor(canvas, { colour, pick, calm, small = false }) {
    Object.assign(this, { canvas, colour, pick, calm, small, nodes: [], links: [], heat: 0, k: 1, x: 0, y: 0, cam: null, hot: null, chosen: null, found: null, hidden: () => false, live: new Map(), frame: 0, shown: false, moved: false });
    this.g = canvas.getContext('2d'); this.fingers = new Map();
    new ResizeObserver(() => this.size()).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
    canvas.addEventListener('pointerdown', (e) => this.down(e)); canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => this.up(e));
    canvas.addEventListener('pointerleave', () => { if (!this.fingers.size && this.hot) { this.hot = null; this.wake(); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), e.offsetX, e.offsetY); }, { passive: false });
  }
  show(on) { this.shown = on; if (on) this.size(); this.wake(); }
  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.canvas.width = w * d; this.canvas.height = h * d; this.cam = null; if (!this.moved) this.fit(); }
    this.wake();
  }
  set(notes) {
    const old = new Map(this.nodes.map((n) => [n.path, n])), at = new Map(), first = !old.size;
    this.nodes = notes.map((n, i) => {
      const o = old.get(n.path), a = i * 2.39996, r = (this.small ? 26 : 16) * Math.sqrt(i + (this.small ? 0 : 1)), near = !o && !first && n.links.map((p) => old.get(p)).find(Boolean); // a new note starts next to one it links to
      const m = { path: n.path, title: n.title, saving: n.saving, x: o?.x ?? (near ? near.x + 20 : Math.cos(a) * r), y: o?.y ?? (near ? near.y + 14 : Math.sin(a) * r), vx: 0, vy: 0, deg: 0, near: new Set(), lit: o?.lit ?? 1, size: o?.size ?? (first ? 1 : 0) };
      at.set(n.path, m); return m;
    });
    this.links = [];
    for (const n of notes) for (const to of n.links) {
      const a = at.get(n.path), b = at.get(to);
      if (b && !a.near.has(b)) { a.near.add(b); b.near.add(a); a.deg++; b.deg++; this.links.push([a, b]); }
    }
    for (const n of this.nodes) n.r = this.small ? 6 : 3.5 + Math.min(11, Math.sqrt(n.deg) * 2.1);
    this.hot = null; this.held = null; this.chosen = at.get(this.chosen?.path) ?? null;
    this.heat = first ? 1 : 0.35;
    if (first) for (let i = 0; i < (this.calm() ? 400 : 90); i++) this.step(); // most of the untangling happens before it is first drawn
    if (!this.moved) this.fit();
    this.wake();
  }
  step() {
    const N = this.nodes, t = this.heat, len = this.small ? 78 : 62, keep = this.loose ? 0.84 : 0.58; // after a pull the dots swing a little before they rest
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y, q = dx * dx + dy * dy;
      if (q > 90000) continue;
      if (q < 1) { dx = 0.5 + i % 3; dy = 0.5; q = 1; }
      const f = ((this.small ? 1500 : 700) * t) / q; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const [a, b] of this.links) {
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, f = ((l - len) / l) * 0.3 * t, s = a.deg + b.deg;
      a.vx += (dx * f * b.deg) / s; a.vy += (dy * f * b.deg) / s; b.vx -= (dx * f * a.deg) / s; b.vy -= (dy * f * a.deg) / s;
    }
    for (const n of N) {
      const pull = (n.deg ? 0.018 : 0.034) * t; // notes nothing links to stay close by
      n.vx -= n.x * pull; n.vy -= n.y * pull;
      if (n === this.held && this.to) { n.x += (this.to[0] - n.x) * 0.55; n.y += (this.to[1] - n.y) * 0.55; n.vx = n.vy = 0; continue; }
      const v = Math.hypot(n.vx, n.vy), c = v > 18 ? 18 / v : 1;
      n.vx *= c; n.vy *= c; n.x += n.vx; n.y += n.vy; n.vx *= keep; n.vy *= keep;
    }
    this.heat *= this.held ? 1 : 0.985; if (this.heat < 0.012) { this.heat = 0; this.loose = false; }
  }
  // Where the map has to be to show these dots.
  frameOf(nodes, most = this.small ? 1.25 : 1.6) {
    const span = (k) => { const v = nodes.map((n) => n[k]).sort((a, b) => a - b); return [v[0], v.at(-1)]; }, [x0, x1] = span('x'), [y0, y1] = span('y'), top = this.small ? 14 : this.w < 440 ? 92 : 50, low = this.small ? 30 : 66;
    const k = clamp(Math.min((this.w - (this.small ? 110 : 50)) / (x1 - x0 + 1), (this.h - top - low) / (y1 - y0 + 1)), 0.15, most);
    return { k, x: this.w / 2 - ((x0 + x1) / 2) * k, y: (this.h + top - low) / 2 - ((y0 + y1) / 2) * k };
  }
  seen() { return this.nodes.filter((n) => !this.hidden(n.path)); }
  fit() { const n = this.seen(); if (n.length && this.w) Object.assign(this, this.frameOf(n)); }
  glide(to) { if (this.calm()) Object.assign(this, to); else this.cam = to; this.wake(); }
  zoom(f, x, y) { const k = clamp(this.k * f, 0.12, 5); this.cam = null; this.x = x - ((x - this.x) * k) / this.k; this.y = y - ((y - this.y) * k) / this.k; this.k = k; this.moved = true; this.wake(); }
  reset() { this.moved = false; const n = this.seen(); if (n.length && this.w) this.glide(this.frameOf(n)); }
  choose(path) {
    const had = !!this.chosen;
    this.chosen = this.nodes.find((n) => n.path === path) ?? null;
    if (this.chosen && this.w && !this.small && this.shown) { this.moved = true; this.glide(this.frameOf([this.chosen, ...this.chosen.near].filter((n) => !this.hidden(n.path) || n === this.chosen))); }
    if (had && !path && !this.small && !this.found) this.reset(); // back to the whole map
    this.wake();
  }
  // null: no search. The map moves to what was found and the rest steps back.
  find(paths) {
    this.found = paths && new Set(paths);
    const hits = this.seen().filter((n) => this.found?.has(n.path));
    if (hits.length && this.w) { this.moved = true; this.glide(this.frameOf(hits, 1.4)); } else if (!paths && !this.chosen) this.reset();
    this.wake();
  }
  hover2(path) { this.hot = this.nodes.find((n) => n.path === path) ?? null; this.wake(); }
  hide(fn) { this.hidden = fn; if (!this.chosen && !this.found) this.reset(); this.wake(); }
  // path -> colour of the account working with that note right now
  agents(map) { this.live = map; this.wake(); }

  at(x, y) {
    let best = null, d = 22 ** 2;
    for (const n of this.nodes) { if (this.hidden(n.path)) continue; const q = (n.x * this.k + this.x - x) ** 2 + (n.y * this.k + this.y - y) ** 2, r = Math.max(0, Math.sqrt(q) - n.r * this.k) ** 2; if (r < d) { d = r; best = n; } }
    return best;
  }
  down(e) {
    this.canvas.setPointerCapture(e.pointerId); this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); this.cam = null;
    if (this.fingers.size === 1) { this.from = [e.offsetX, e.offsetY]; this.dragged = false; this.held = this.at(e.offsetX, e.offsetY); this.to = null; this.hot = this.held; } else { this.held = null; this.dragged = true; }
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
      if (this.held) { this.to = [(p[0] - this.x) / this.k, (p[1] - this.y) / this.k]; this.loose = true; this.heat = Math.max(this.heat, 0.5); } else { this.x += dx; this.y += dy; }
    }
    this.wake();
  }
  up(e) {
    this.fingers.delete(e.pointerId);
    if (!this.dragged && this.held && e.type === 'pointerup') this.pick(this.held.path);
    if (!this.fingers.size) { this.held = null; this.to = null; if (e.pointerType !== 'mouse') this.hot = null; }
    this.wake();
  }

  wake() { if (this.shown && !document.hidden && !this.frame) this.frame = requestAnimationFrame(() => this.tick()); }
  tick() {
    this.frame = 0;
    if (!this.shown || document.hidden || !this.w) return;
    if (this.heat) { if (this.calm() && !this.held) while (this.heat) this.step(); else this.step(); if (!this.moved) this.fit(); }
    const more = this.ease();
    this.draw();
    if (this.heat || more) this.wake();
  }
  // Light, size and the camera all move towards where they should be. Returns whether anything still moves.
  ease() {
    const focus = this.hot ?? (this.small ? null : this.chosen), now = this.calm(); let more = false;
    for (const n of this.nodes) {
      const to = this.hidden(n.path) ? 0 : focus ? (n === focus || focus.near.has(n) ? 1 : 0.13) : this.found && !this.found.has(n.path) ? 0.13 : 1;
      for (const [k, v] of [['lit', to], ['size', 1]]) if (n[k] !== v) { n[k] = now || Math.abs(v - n[k]) < 0.015 ? v : n[k] + (v - n[k]) * 0.2; more = true; }
    }
    if (this.cam) {
      const c = this.cam; for (const k of ['x', 'y', 'k']) this[k] += (c[k] - this[k]) * 0.16;
      if (Math.abs(c.x - this.x) + Math.abs(c.y - this.y) < 0.6 && Math.abs(c.k - this.k) < 0.003) { Object.assign(this, c); this.cam = null; }
      more = true;
    }
    return more;
  }
  draw() {
    const { g, k, d } = this, focus = this.hot ?? this.chosen;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const X = (n) => n.x * k + this.x, Y = (n) => n.y * k + this.y, R = (n) => Math.max(2.2, n.r * Math.sqrt(k)) * n.size;
    // lines, in a few steps of light so each step is one stroke
    const dim = [[], [], [], []], on = [];
    for (const l of this.links) { if (focus && (l[0] === focus || l[1] === focus)) on.push(l); else { const v = Math.min(l[0].lit, l[1].lit); if (v > 0.02) dim[Math.min(3, Math.floor(v * 4))].push(l); } }
    const stroke = (list, colour, alpha, width) => { if (!list.length) return; g.beginPath(); for (const [a, b] of list) { g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); } g.strokeStyle = colour; g.globalAlpha = alpha; g.lineWidth = width; g.stroke(); };
    dim.forEach((l, i) => stroke(l, '#f4efe6', [0.05, 0.1, 0.17, 0.25][i], 1)); if (focus) stroke(on, this.colour(focus.path), 0.8 * Math.max(0.2, focus.lit), 1.6);
    for (const n of this.nodes) {
      const r = R(n), c = this.live.get(n.path); if (n.lit < 0.02) continue;
      g.globalAlpha = c ? 1 : n.lit; g.fillStyle = this.colour(n.path);
      g.beginPath(); g.arc(X(n), Y(n), r, 0, TAU);
      if (n.saving) { g.strokeStyle = g.fillStyle; g.lineWidth = 2; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); } else g.fill(); // a dashed ring until the PC has it
      if (n === this.hot) { g.globalAlpha = 0.2; g.beginPath(); g.arc(X(n), Y(n), r + 7, 0, TAU); g.fill(); g.globalAlpha = 1; }
      if (n === this.chosen || c) { g.strokeStyle = c ?? '#f4efe6'; g.lineWidth = 2; g.beginPath(); g.arc(X(n), Y(n), r + 4, 0, TAU); g.stroke(); if (c) { g.globalAlpha = 0.22; g.lineWidth = 8; g.beginPath(); g.arc(X(n), Y(n), r + 9, 0, TAU); g.stroke(); } }
    }
    // names: the ones that matter first, fading in as you zoom, and never on top of each other
    g.font = '600 12px Archivo, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
    const taken = [], first = (n) => (n === focus ? 1e6 : 0) + (this.live.has(n.path) ? 1e5 : 0) + (focus?.near.has(n) ? 1e4 : 0) + (this.found?.has(n.path) ? 1e3 : 0) + n.deg;
    for (const n of [...this.nodes].sort((a, b) => first(b) - first(a))) {
      const must = this.small || n === focus || this.live.has(n.path) || focus?.near.has(n) || this.found?.has(n.path);
      const a = n.lit * (must ? 1 : clamp((k * (1 + n.deg * 0.16) - 0.95) / 0.5, 0, 1)); if (a < 0.2) continue;
      const t = n.path.split('/').pop().replace(/\.md$/, ''), w = g.measureText(t).width, x = clamp(X(n), w / 2 + 4, Math.max(w / 2 + 4, this.w - w / 2 - 4)), y = Y(n) + R(n) + 5;
      if (X(n) < 0 || X(n) > this.w || y < 0 || y > this.h - 12) continue;
      const box = [x - w / 2 - 4, y - 2, x + w / 2 + 4, y + 15];
      if (taken.some((q) => q[0] < box[2] && q[2] > box[0] && q[1] < box[3] && q[3] > box[1])) continue;
      taken.push(box); if (taken.length > 60) break;
      g.globalAlpha = a * 0.9; g.lineWidth = 4; g.strokeStyle = '#101416'; g.strokeText(t, x, y); g.globalAlpha = a; g.fillStyle = '#f4efe6'; g.fillText(t, x, y);
    }
    g.globalAlpha = 1;
  }
}
