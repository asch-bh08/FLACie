// The five visualisers picked on 22 Dec (3t1): Breathing cover (car mode's; in the player the big cover itself breathes, 4j4), Ribbons, Round bars, Landscape and Drops. flacie.js fetches this file the
// first time the graphs are opened and hands over how it reads the sound. The phone's are the same (VizMore.kt); keep the two alike.
// In a drawing, f: g (the canvas), w, h, dpr, k (sixtieths of a second since the last one), m (what this graph remembers), c (the cover's colours), playing.
window.flacieViews = ({ freq, nyq, bandOf, rgba, hueSteps, still, art }) => {
  // how hard the bass hits now, 0 to 1, whatever the volume: measured between the quietest and the loudest bass of the last few seconds.
  // m.beat: that, quick up and slow down. m.hit: a new beat began in this drawing
  const beat = (f) => {
    const m = f.m, s = f.k / 60, b = f.playing ? bandOf(freq(), nyq(), 30, 150) : 0;
    if (m.lo === undefined) { m.lo = b; m.hi = b; m.beat = 0; m.raw = 0; m.since = 9; }
    m.lo = b < m.lo ? b + (m.lo - b) * Math.exp(-s * 12) : m.lo + (b - m.lo) * (1 - Math.exp(-s * .5));
    m.hi = b > m.hi ? b : m.hi + (b - m.hi) * (1 - Math.exp(-s * .35));
    const v = b < .05 ? 0 : Math.pow(Math.max(0, Math.min(1, (b - m.lo) / Math.max(.1, m.hi - m.lo))), 1.4), was = m.raw;
    m.since += s; m.hit = v > .5 && v - was > .12 && m.since > .22; if (m.hit) m.since = 0;
    m.raw = v > was ? v : was + (v - was) * (1 - Math.exp(-s * 9));
    m.beat += (v - m.beat) * (1 - Math.exp(-s * (v > m.beat ? 30 : 7)));
    return m.beat;
  };
  // n loudnesses from deep to high, each up quickly and down softly
  const levels = (f, n, top = 14000) => {
    const m = f.m, d = freq(), N = nyq(), hi = Math.min(N, top), up = 1 - Math.pow(.35, f.k);
    if (!m.lev || m.lev.length !== n) m.lev = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(35 * Math.pow(hi / 35, i / n) / N * d.length), b = Math.max(a + 1, Math.ceil(35 * Math.pow(hi / 35, (i + 1) / n) / N * d.length));
      let x = 0; for (let k = a; k < b && k < d.length; k++) if (d[k] > x) x = d[k];
      const v = Math.min(1, Math.pow(x / 255, 1.7) * (1 + .8 * i / n));
      m.lev[i] = v > m.lev[i] ? m.lev[i] + (v - m.lev[i]) * up : Math.max(v, m.lev[i] - .035 * f.k * (.5 + m.lev[i]));
    }
    return m.lev;
  };

  // the cover with round corners, cut once per size and song, then only stamped; the old one fades out under a new song's
  const pics = new Map();
  const pic = (url) => {
    let p = pics.get(url); if (p) return p;
    p = { img: new Image(), ok: false }; p.img.onload = () => { p.ok = true; }; p.img.onerror = () => { pics.delete(url); }; p.img.src = url;
    pics.set(url, p); if (pics.size > 4) pics.delete(pics.keys().next().value); return p;
  };
  const cut = (f, s, r) => {
    const m = f.m, url = art(), p = url ? pic(url) : null, key = (p?.ok ? url : "") + "|" + s + "|" + (p?.ok ? "" : f.c.pal.join());
    if (m.cutKey === key || (url && !p.ok && m.cut && m.cut.width === s)) return m.cut;
    const cv = document.createElement("canvas"); cv.width = cv.height = s; const x = cv.getContext("2d");
    x.beginPath(); x.roundRect(0, 0, s, s, r); x.clip();
    if (p?.ok) { const i = p.img, q = Math.min(i.naturalWidth, i.naturalHeight); x.imageSmoothingQuality = "high"; x.drawImage(i, (i.naturalWidth - q) / 2, (i.naturalHeight - q) / 2, q, q, 0, 0, s, s); }
    else { const gr = x.createLinearGradient(0, 0, s, s); f.c.pal.forEach((c, i) => gr.addColorStop(i / Math.max(1, f.c.pal.length - 1), c)); x.fillStyle = gr; x.fillRect(0, 0, s, s); }
    if (m.cut && m.cutKey && m.cut.width === s) { m.old = m.cut; m.fade = 0; }
    m.cutKey = key; return m.cut = cv;
  };
  const cover = (f, cx, cy, s, r, scale) => {
    const g = f.g, m = f.m, one = cut(f, Math.max(8, Math.round(s)), r), z = s * scale;
    if (m.old) { m.fade = Math.min(1, m.fade + f.k / 24); g.drawImage(m.old, cx - z / 2, cy - z / 2, z, z); g.globalAlpha = m.fade; if (m.fade >= 1) m.old = null; }
    g.drawImage(one, cx - z / 2, cy - z / 2, z, z); g.globalAlpha = 1;
  };

  // ---- breathing cover: the cover itself, with light in its colours spilling out from behind it on every beat ----
  const breathe = (f) => {
    const { g, w, h, dpr, c } = f, e = beat(f), calm = still(), m = f.m, cx = w / 2, cy = h / 2, s = Math.min(w * .62, h * .62);
    const mid = f.playing ? bandOf(freq(), nyq(), 200, 2500) : 0; m.mid = (m.mid || 0) + (mid - (m.mid || 0)) * (1 - Math.pow(.9, f.k));
    m.t = (m.t || 0) + (f.playing && !calm ? f.k / 60 : 0);
    g.clearRect(0, 0, w, h);
    const lights = [[0, 1.62, .5, 0, 0], [1, 1.2, .62, Math.cos(m.t * .5) * .16, Math.sin(m.t * .5) * .12], [2, 1.2, .5, -Math.cos(m.t * .4) * .16, -Math.sin(m.t * .4) * .12]];
    g.globalCompositeOperation = "lighter";
    for (const [i, size, o, dx, dy] of lights) {
      const R = s * size * (.66 + (calm ? .06 : .24) * e), x = cx + dx * s, y = cy + dy * s, a = o * (.26 + .3 * m.mid + .55 * e), rx = f.small ? R : Math.min(R, w / 2 - Math.abs(x - cx)), ry = f.small ? R : Math.min(R, h / 2 - Math.abs(y - cy)), gr = g.createRadialGradient(0, 0, R * .16, 0, 0, R);
      gr.addColorStop(0, rgba(c.pal[i], a)); gr.addColorStop(.55, rgba(c.pal[i], a * .34)); gr.addColorStop(1, rgba(c.pal[i], 0)); g.fillStyle = gr;
      // it ends inside the graph's own space, so no edge cuts it (a card on the wall cuts it anyway)
      g.save(); g.translate(x, y); g.scale(rx / R, ry / R); g.fillRect(-R, -R, R * 2, R * 2); g.restore();
    }
    g.globalCompositeOperation = "source-over";
    cover(f, cx, cy, s, Math.min(22 * dpr, s * .09), 1 + (calm ? 0 : .045 * e));
  };

  // ---- ribbons: three smooth ribbons of the cover's colours, for the bass, the middle and the highs, that swell with their part of the song ----
  const ribbons = (f) => {
    const { g, w, h, dpr, c } = f, m = f.m, e = beat(f), calm = still() ? .4 : 1, size = Math.min(h / 560, 1.5 * dpr);
    if (!m.e) { m.e = [0, 0, 0]; m.t = 0; }
    [[30, 160, 1], [160, 2000, 1.4], [2000, 12000, 2.4]].forEach(([a, b, up], i) => { const v = f.playing ? Math.min(1, Math.pow(bandOf(freq(), nyq(), a, b), 1.2) * up) : 0; m.e[i] += (v - m.e[i]) * (1 - Math.pow(v > m.e[i] ? .7 : .93, f.k)); });
    if (f.playing) m.t += f.k / 60 * calm * (.8 + .5 * m.e[1]);
    g.clearRect(0, 0, w, h); const t = m.t, step = Math.max(4 * dpr, w / 160);
    for (let r = 0; r < 3; r++) {
      const a = (18 + 74 * m.e[r] + 46 * e * (1 - r * .3)) * calm * size, mid = h / 2 + (r - 1) * 30 * size;
      const y = (x, late) => { const p = x / w, en = Math.sin(p * Math.PI); return mid + Math.sin(p * 5.2 + t * (1.1 + r * .35) + r * 1.9 + late) * a * en + Math.sin(p * 11 - t * 1.7 + r) * a * .28 * en + (late ? (4 + en * (18 + 16 * m.e[r])) * size : 0); };
      g.beginPath(); g.moveTo(0, y(0, 0)); for (let x = step; x < w + step; x += step) g.lineTo(Math.min(x, w), y(Math.min(x, w), 0));
      for (let x = w; x > -step; x -= step) g.lineTo(Math.max(x, 0), y(Math.max(x, 0), .5));
      g.closePath(); const gr = g.createLinearGradient(0, 0, w, 0), o = .62 + .3 * m.e[r]; gr.addColorStop(0, rgba(c.pal[r], 0)); gr.addColorStop(.25, rgba(c.pal[r], o)); gr.addColorStop(.75, rgba(c.pal[r], o)); gr.addColorStop(1, rgba(c.pal[r], 0));
      g.fillStyle = gr; g.fill();
    }
  };

  // ---- round bars: fine bars in a ring, tall where the sound is loud, round a light that swells with the beat (no cover in it since 4j4) ----
  const halo = (f) => {
    const { g, w, h, dpr, c } = f, n = 48, lev = levels(f, n), e = beat(f), box = Math.min(w, h), cx = w / 2, cy = h / 2, s = box * .4, R = s * .79, room = box / 2 - R - 4 * dpr, cols = hueSteps(c, n);
    g.clearRect(0, 0, w, h);
    const lr = R * (.62 + (still() ? .1 : .3) * e), gr = g.createRadialGradient(cx, cy, 0, cx, cy, lr);
    gr.addColorStop(0, rgba(c.pal[0], .5 + .4 * e)); gr.addColorStop(.6, rgba(c.pal[1], .2 + .2 * e)); gr.addColorStop(1, rgba(c.pal[1], 0));
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, lr, 0, 7); g.fill();
    g.lineCap = "round"; g.lineWidth = Math.max(1.6 * dpr, Math.PI * R / n * .5);
    for (let i = 0; i < n; i++) {
      const l = 3 * dpr + lev[i] * (room - 3 * dpr); g.strokeStyle = cols[i]; g.beginPath();
      for (const side of [1, -1]) { const a = Math.PI / 2 + side * (i + .5) / n * Math.PI, x = Math.cos(a), y = Math.sin(a); g.moveTo(cx + x * R, cy + y * R); g.lineTo(cx + x * (R + l), cy + y * (R + l)); }
      g.stroke();
    }
  };

  // ---- landscape: the last seconds of sound as hills that roll away; the bass in the middle, the newest nearest ----
  const hills = (f) => {
    const { g, w, h, dpr, c } = f, m = f.m, H = 18, P = 26, lev = levels(f, P / 2);
    if (!m.rows) { m.rows = []; m.roll = 0; }   // not "at": the shared step keeps its clock there
    if (f.playing) m.roll += f.k / 60 * (still() ? 2 : 6.5);
    if (!m.rows.length) m.rows.push(new Float32Array(P));
    while (m.roll >= 1) { m.roll--; const row = m.rows.length > H ? m.rows.pop() : new Float32Array(P); for (let i = 0; i < P; i++) { const b = Math.floor(Math.abs(i - (P - 1) / 2)); row[i] = lev[b] * (.72 + .28 * Math.sin(i * 1.7 + (m.n || 0) * .6)); } m.n = (m.n || 0) + 1; m.rows.unshift(row); }
    g.clearRect(0, 0, w, h); g.lineJoin = "round"; const near = hueSteps(c, 28), tall = Math.min(h * .3, 150 * dpr);
    for (let r = m.rows.length - 1; r >= 0; r--) {
      const d = Math.min(1, (r + m.roll) / H), z = Math.pow(1 - d, 1.7), y = h * .24 + z * h * .7, W = w * (.5 + z * .62), x0 = w / 2 - W / 2, row = m.rows[r], X = (i) => x0 + i / (P - 1) * W, Y = (i) => y - row[i] * tall * (.25 + z * .75) * Math.sin(i / (P - 1) * Math.PI);
      g.beginPath(); g.moveTo(x0, y); if (r > 7) for (let i = 1; i < P - 1; i++) g.lineTo(X(i), Y(i)); else for (let i = 1; i < P - 1; i++) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2); g.lineTo(x0 + W, y);
      g.fillStyle = c.ground; g.globalAlpha = Math.min(1, (1 - d) * 5); g.fill();
      g.strokeStyle = near[Math.min(27, Math.floor(d * 27))]; g.globalAlpha = (.15 + z * .85) * Math.min(1, (1 - d) * 5); g.lineWidth = (1 + z * 1.4) * dpr; g.stroke();
    }
    g.globalAlpha = 1;
  };

  // ---- drops: each beat drops a ring on still water; a quiet song stays almost still ----
  const drops = (f) => {
    const { g, w, h, dpr, c } = f, m = f.m; beat(f); m.rings ||= []; m.n ||= 0;
    if (m.hit) { const b = m.n++; m.rings.push({ x: w / 2 + Math.sin(b * 2.4) * w * .2, y: h / 2 + Math.cos(b * 1.7) * h * .18, a: 0, p: .55 + .45 * m.raw, c: b % 3 }); if (m.rings.length > 12) m.rings.shift(); }
    g.clearRect(0, 0, w, h);
    // the water's own faint light, so a quiet part is not an empty page
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * .55); gr.addColorStop(0, rgba(c.pal[0], .1 + .1 * m.beat)); gr.addColorStop(1, rgba(c.pal[0], 0)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (f.playing) for (const r of m.rings) r.a += f.k / 60 * (still() ? .5 : 1);
    m.rings = m.rings.filter((r) => r.a < 4.2);
    const reach = Math.min(w * .24, h * .2);
    for (const r of m.rings) for (let j = 0; j < 3; j++) {
      const q = r.a - j * .28; if (q <= 0) continue; const R = q * reach, o = Math.max(0, 1 - q / 3.6) * (1 - j * .28) * r.p;
      g.strokeStyle = rgba(c.pal[r.c], o); g.lineWidth = (2.8 - j * .7) * dpr; g.beginPath(); g.ellipse(r.x, r.y, R, R * .42, 0, 0, 7); g.stroke();
    }
  };
  return { breathe, ribbons, halo, hills, drops };
};
