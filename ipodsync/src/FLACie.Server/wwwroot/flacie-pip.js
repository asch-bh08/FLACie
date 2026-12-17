// F19: the mini player (Document Picture-in-Picture), built like the full player: the cover's colours, the song's loudness as the seek bar with times,
// shuffle, repeat, heart, DJ and mic, a "Next:" line and the line being sung. A window wider than it is tall becomes one bar with the cover on the left.
// The controls press the player bar's own buttons in the page (data-pip="..."), so the mini player always does exactly what the bar does, and their state
// (on/off, the heart) is read back from them. Styles: mini-player.css (inlined into the window, which has no stylesheet of its own).
window.flaciePip = (() => {
  // the app's own icons (design/icons.json via icons.g.js), drawn as the Icon component draws them: the same shuffle and repeat as the bar and the
  // phone (owner, 30 Nov: the mini player's shuffle was a different drawing)
  const I = (name, s = 20) => {
    const set = window.flacieIcons, solid = set.solid.includes(name);
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" fill="${solid ? 'currentColor' : 'none'}" stroke="${solid ? 'none' : 'currentColor'}" stroke-width="${set.weight}" stroke-linecap="round" stroke-linejoin="round">${set.svg[name] || ''}</svg>`;
  };
  const ICON = {
    prev: I('prev', 22), next: I('next', 22), play: I('play', 26), pause: I('pause', 26),
    shuffle: I('shuffle'), repeat: I('repeat'), repeatOne: I('repeat-one'), heart: I('heart'), heartOn: I('heart-fill'), dj: I('dj'), mic: I('mic'), max: I('volume-2'), vol1: I('volume-1'), vol0: I('volume-0'),
  };
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const bar = () => document.querySelector('section.player');
  const ctl = (name) => bar()?.querySelector(name === 'mic' ? '.dj-mic' : `[data-pip="${name}"]`);

  // the bar's own volume slider is the level: moving it is the same as dragging it there
  const STEPS = [0, 15, 30, 50, 65, 80];
  const slider = () => bar()?.querySelector('input[aria-label="Volume"]');
  const level = () => +(slider()?.value ?? 100);
  const setLevel = (n) => { const s = slider(); if (!s) return; s.value = Math.min(100, Math.max(0, n)); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); };

  /** Builds the window's content; [audio] is the page's player, [onPrev]/[onNext] go to the .NET player. Returns the view, painted by paint(). */
  function build(win, audio, css, onPrev, onNext) {
    const d = win.document;
    const st = d.createElement('style'); st.textContent = css; d.head.append(st);
    d.title = 'FLACie';
    // Now Playing's fonts (Instrument Serif, Archivo, DM Mono): the window has no stylesheet of its own
    const fonts = d.createElement('link'); fonts.rel = 'stylesheet'; fonts.href = location.origin + '/fonts/ls/fonts.css'; d.head.append(fonts);
    d.body.innerHTML = `<main class="mp" data-testid="mini-player">
      <div class="mp-art"><div class="mp-frame"><canvas class="mp-ring" aria-hidden="true"></canvas><img alt=""></div></div>
      <div class="mp-side">
        <div class="mp-seek"><span class="mp-pos">0:00</span><span class="mp-sep">/</span><span class="mp-dur">0:00</span><canvas class="mp-wave" aria-hidden="true"></canvas><input type="range" min="0" max="1" step="1" value="0" aria-label="Seek"></div>
        <div class="mp-text"><b class="mp-title"></b><span class="mp-artist"></span><span class="mp-lyric" aria-live="off"></span></div>
        <div class="mp-ctl">
          <button class="mp-b mp-sm" data-do="shuffle" aria-label="Shuffle">${ICON.shuffle}</button>
          <button class="mp-b mp-md" data-do="prev" aria-label="Previous">${ICON.prev}</button>
          <button class="mp-b mp-play" data-do="play" aria-label="Play">${ICON.play}</button>
          <button class="mp-b mp-md" data-do="next" aria-label="Next">${ICON.next}</button>
          <button class="mp-b mp-sm" data-do="repeat" aria-label="Repeat">${ICON.repeat}</button>
        </div>
        <div class="mp-extra">
          <button class="mp-b mp-slot" data-do="heart" aria-label="Add to liked songs">${ICON.heart}</button>
          <button class="mp-b mp-slot" data-do="dj" aria-label="DJ">${ICON.dj}</button>
          <button class="mp-b mp-slot" data-do="mic" aria-label="Talk to the DJ">${ICON.mic}</button>
          <button class="mp-b mp-slot" data-do="max" aria-label="Volume" title="Tap: next level. Double click: full. Wheel: finer">${ICON.max}</button>
        </div>
        <p class="mp-next"></p>
      </div></main>`;
    const q = (s) => d.querySelector(s);
    const v = { d, img: q('.mp-art img'), title: q('.mp-title'), artist: q('.mp-artist'), lyric: q('.mp-lyric'), pos: q('.mp-pos'), dur: q('.mp-dur'),
      seek: q('.mp-seek input'), wave: q('.mp-wave'), ring: q('.mp-ring'), frame: q('.mp-frame'), play: q('.mp-play'), next: q('.mp-next'), shape: null, shapeFor: '', lyrics: null, art: '' };
    // the speaker steps through levels, its number on it; a double click is full, the wheel goes 5 at a time (owner, 17 Dec, 2b2: "increments 0% 15% 30%
    // 50% 65% 80% and then like double clikc to max")
    const spk = q('[data-do="max"]');
    spk.addEventListener('dblclick', () => { setLevel(100); paint(v, audio); });
    spk.addEventListener('wheel', (e) => { e.preventDefault(); setLevel(level() + (e.deltaY < 0 ? 5 : -5)); paint(v, audio); }, { passive: false });
    d.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => {
      const what = b.dataset.do;
      if (what === 'max') { const now = level(); setLevel(STEPS.find((x) => x > now + 2) ?? 0); paint(v, audio); return; }
      if (what === 'prev') onPrev(); else if (what === 'next') onNext();
      else if (what === 'play') { if (audio.paused) audio.play().catch(() => { }); else audio.pause(); }
      else ctl(what)?.click();
      setTimeout(() => paint(v, audio), 150);
    }));
    // back to the tab (owner, 12 Nov: "the pop-up needs a button back"): the page comes forward and the mini player closes
    v.seek.addEventListener('input', () => { audio.currentTime = +v.seek.value; paint(v, audio); });
    // one bar with the cover on the left when the window is wider than it is tall
    const shape = () => { d.body.classList.toggle('wide', win.innerWidth > win.innerHeight * 1.25); paint(v, audio); };
    win.addEventListener('resize', shape); shape();
    // the bar's buttons change (shuffle on, the heart, a new song's next line): repaint
    if (bar()) { const mo = new MutationObserver(() => paint(v, audio)); mo.observe(bar(), { subtree: true, attributes: true, childList: true, characterData: true }); win.addEventListener('pagehide', () => mo.disconnect()); }
    return v;
  }

  /** Now Playing's frame: dots round the cover, lit in the cover's colour from the top middle clockwise as the song plays. */
  function drawRing(v, played) {
    const c = v.ring, img = v.img, dpr = v.d.defaultView?.devicePixelRatio || 1;
    const iw = img.clientWidth, ih = img.clientHeight; if (!iw || !ih) return;
    const pad = 9, W = iw + pad * 2, H = ih + pad * 2;
    c.style.width = W + 'px'; c.style.height = H + 'px'; c.style.left = (img.offsetLeft - pad) + 'px'; c.style.top = (img.offsetTop - pad) + 'px';
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const on = getComputedStyle(v.d.body).getPropertyValue('--np-accent').trim() || '#e8774f';
    // a rounded rectangle 4 px out from the cover, walked from the top middle
    const x0 = 4, y0 = 4, w = W - 8, h = H - 8, r = Math.min(20, w / 2, h / 2), arc = Math.PI * r / 2;
    const segs = [[w / 2 - r, 'l', x0 + w / 2, y0, 1, 0], [arc, 'a', x0 + w - r, y0 + r, -Math.PI / 2], [h - 2 * r, 'l', x0 + w, y0 + r, 0, 1], [arc, 'a', x0 + w - r, y0 + h - r, 0],
      [w - 2 * r, 'l', x0 + w - r, y0 + h, -1, 0], [arc, 'a', x0 + r, y0 + h - r, Math.PI / 2], [h - 2 * r, 'l', x0, y0 + h - r, 0, -1], [arc, 'a', x0 + r, y0 + r, Math.PI], [w / 2 - r, 'l', x0 + r, y0, 1, 0]];
    const total = segs.reduce((a, q) => a + q[0], 0), n = Math.max(40, Math.round(total / 7));
    for (let i = 0; i < n; i++) {
      let d = (i / n) * total, x = 0, y = 0;
      for (const q of segs) { if (d <= q[0]) { if (q[1] === 'l') { x = q[2] + q[4] * d; y = q[3] + q[5] * d; } else { const t = q[4] + d / r; x = q[2] + r * Math.cos(t); y = q[3] + r * Math.sin(t); } break; } d -= q[0]; }
      const lit = i / n <= played;
      g.fillStyle = lit ? on : 'rgba(244,239,230,.28)'; g.beginPath(); g.arc(x, y, lit ? 2 : 1.5, 0, Math.PI * 2); g.fill();
    }
  }

  function drawWave(v, played) {
    const c = v.wave, dpr = v.d.defaultView?.devicePixelRatio || 1, w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'), n = Math.max(24, Math.floor(c.clientWidth / 4)), bw = Math.max(1, w / n * 0.6), cs = getComputedStyle(v.d.body);
    const on = cs.getPropertyValue('--np-accent').trim() || '#e8774f', off = 'rgba(244,239,230,.25)';
    g.clearRect(0, 0, w, h);
    const s = v.shape; let lo = 0, hi = 255;
    if (s) { const sorted = [...s].sort((a, b) => a - b); lo = sorted[Math.floor(sorted.length * .03)]; hi = Math.max(lo + 1, sorted[Math.floor(sorted.length * .97)]); }
    for (let i = 0; i < n; i++) {
      let m = 0;
      if (s) { const a = Math.floor(i / n * s.length), b = Math.max(a + 1, Math.floor((i + 1) / n * s.length)); for (let k = a; k < b; k++) m = Math.max(m, s[k]); }
      const lvl = s ? .15 + .85 * Math.min(1, Math.max(0, (m - lo) / (hi - lo))) : .35, bh = Math.max(2 * dpr, lvl * h);
      g.fillStyle = (i + .5) / n <= played ? on : off;
      g.fillRect(i * w / n + (w / n - bw) / 2, (h - bh) / 2, bw, bh);
    }
  }

  function paint(v, audio, meta) {
    if (!v) return;
    if (meta) {
      // the title as on Now Playing: serif, its last word in italics
      const words = (meta.title || '').trim().split(/\s+/), last = words.length > 1 ? words.pop() : '';
      v.title.textContent = words.join(' ') + (last ? ' ' : ''); if (last) { const em = v.d.createElement('i'); em.textContent = last; v.title.append(em); }
      v.artist.textContent = meta.artist || '';
      if (meta.art !== v.art) { v.art = meta.art; v.img.src = meta.art || ''; v.img.onload = () => paint(v, audio); v.img.onerror = () => { v.img.style.visibility = 'hidden'; }; v.img.style.visibility = meta.art ? 'visible' : 'hidden'; if (meta.art) window.flacie?.npAccent(v.d.body, meta.art); }
    }
    const b = bar();
    const path = b?.dataset.pipPath || '';
    if (path && path !== v.shapeFor) {
      v.shapeFor = path; v.shape = null;
      window.flacie?.npWaveGet('/api/wave?p=' + encodeURIComponent(path)).then((a) => { if (v.shapeFor === path && Array.isArray(a) && a.length) { v.shape = a; drawWave(v, audio.currentTime / (audio.duration || 1)); } }).catch(() => { });
    }
    const nxt = b?.dataset.pipNext || '';
    v.next.textContent = nxt ? 'Next: ' + nxt : ''; v.next.hidden = !nxt;
    v.play.innerHTML = audio.paused ? ICON.play : ICON.pause; v.play.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
    // live radio: no seeking and no times, LIVE and "on air" as the bar's row (queue 1c9/1d0: the mini player matches the bar)
    const live = path.startsWith('/api/radio/live/');
    v.seek.disabled = live; v.seek.style.visibility = live ? 'hidden' : ''; v.wave.style.visibility = live ? 'hidden' : '';
    if (live) {
      v.pos.textContent = '● LIVE'; v.pos.style.color = '#e5484d'; v.d.querySelector('.mp-sep').textContent = ''; v.dur.textContent = 'on air';
      drawRing(v, 1);
    } else {
      v.pos.style.color = ''; v.d.querySelector('.mp-sep').textContent = '/';
      const dur = isFinite(audio.duration) ? audio.duration : 0;
      v.seek.max = Math.max(1, Math.floor(dur)); v.seek.value = Math.floor(audio.currentTime || 0);
      v.pos.textContent = fmt(audio.currentTime); v.dur.textContent = fmt(dur);
      drawWave(v, dur > 0 ? audio.currentTime / dur : 0); drawRing(v, dur > 0 ? audio.currentTime / dur : 0);
    }
    // the buttons follow the bar's: on/off, the repeat mode, the heart
    for (const name of ['shuffle', 'repeat', 'heart', 'dj', 'mic', 'max']) {
      const src = ctl(name), mine = v.d.querySelector(`[data-do="${name}"]`);
      if (!mine) continue;
      mine.hidden = !src;
      if (!src) continue;
      if (name === 'max') { const n = level(); mine.classList.toggle('on', n === 100); mine.setAttribute('aria-label', `Volume ${n}%`); const h = (n === 0 ? ICON.vol0 : n < 50 ? ICON.vol1 : ICON.max) + `<span class="mp-lvl">${n}%</span>`; if (mine.dataset.l !== String(n)) { mine.dataset.l = n; mine.innerHTML = h; } continue; }
      const on = src.classList.contains('on') || src.getAttribute('aria-pressed') === 'true';
      mine.classList.toggle('on', on); mine.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (name !== 'mic') mine.setAttribute('aria-label', src.getAttribute('aria-label') || name);
      if (name === 'heart') mine.innerHTML = on ? ICON.heartOn : ICON.heart;
      // repeat one: the icon with the 1 in the middle, as the bar's (owner, 10 Dec: a 1 added at the corner sat top right and was clipped)
      if (name === 'repeat') { const one = /one/i.test(src.getAttribute('aria-label') || ''); if (mine.classList.contains('one') !== one || !mine.firstElementChild) { mine.classList.toggle('one', one); mine.innerHTML = one ? ICON.repeatOne : ICON.repeat; } }
    }
    // the line being sung (synced lyrics only)
    const ly = v.lyrics; let line = '';
    if (ly && ly.length) { const t = (audio.currentTime || 0) * 1000; for (const l of ly) { if (l.t <= t) line = l.text; else break; } }
    v.lyric.textContent = line; v.lyric.hidden = !line;
  }

  return { build, paint, setLyrics(v, lines) { if (v) { v.lyrics = Array.isArray(lines) ? lines : null; } } };
})();
