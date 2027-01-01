// The walk: one clock per scene. A scene's draw(t) says how everything stands at second t, so pause, back and forward always fit.
// Nothing here is real music: songs, artists, covers and stations are made up.
(() => {
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const ICON = {
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    next: '<path d="M6 5.5v13a1 1 0 0 0 1.55.83L17 13.8v4.7a1 1 0 0 0 2 0v-13a1 1 0 0 0-2 0v4.7L7.55 4.67A1 1 0 0 0 6 5.5z"/>',
    prev: '<path d="M18 5.5v13a1 1 0 0 1-1.55.83L7 13.8v4.7a1 1 0 0 1-2 0v-13a1 1 0 0 1 2 0v4.7l9.45-5.53A1 1 0 0 1 18 5.5z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    radio: '<rect x="3" y="8" width="18" height="13" rx="2.5"/><path d="M7 8l11-5"/><circle cx="9" cy="14.5" r="2.6"/><path d="M15 12.5h3M15 16.5h3"/>',
    lyrics: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 8h8M8 12h5"/>',
    wave: '<path d="M3 12h2M7 7v10M11 4v16M15 8v8M19 10v4M22 12h-1"/>',
    dj: '<path d="M3.8 11.5a8.2 8.2 0 0 1 16.4 0"/><rect x="2.9" y="11" width="4.3" height="6.7" rx="1.4"/><rect x="16.8" y="11" width="4.3" height="6.7" rx="1.4"/><path d="M19 17.8Q19 21.1 14.6 21.1"/><circle cx="13.4" cy="21.1" r="1.1"/>',
    devices: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="12" cy="15" r="3"/><path d="M12 7h.01"/>',
    retro: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><rect x="8" y="5.5" width="8" height="5" rx="1"/><circle cx="12" cy="16" r="2.8"/>',
    shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
    repeat: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" class="ic${/^(play|pause|next|prev)$/.test(n) ? ' full' : ''}" aria-hidden="true">${ICON[n]}</svg>`;
  $$('[data-i]').forEach((el) => { el.innerHTML = icon(el.dataset.i); });

  // ── the songs: name, artist, the cover's colours (ground, glow, accent) and the cover itself, 100 by 100
  const lamp = (x, y, r, c) => `<path d="M${x} 0V${y - r}" stroke="#f7e3c0" stroke-opacity=".5" stroke-width=".5"/><ellipse cx="${x}" cy="${y}" rx="${r * .86}" ry="${r}" fill="${c}"/><ellipse cx="${x}" cy="${y}" rx="${r * .42}" ry="${r}" fill="#fff3d6" fill-opacity=".35"/><rect x="${x - r * .4}" y="${y - r - 1}" width="${r * .8}" height="2" rx="1" fill="#3a1d16"/><rect x="${x - r * .4}" y="${y + r - 1}" width="${r * .8}" height="2" rx="1" fill="#3a1d16"/>`;
  const SONGS = [
    { t: ['Paper', 'Lanterns'], a: 'Mira Solene', c: ['#163a3f', '#24606a', '#e8774f'], art: `<rect width="100" height="100" fill="#12343b"/><rect y="66" width="100" height="34" fill="#0c2429"/>${lamp(26, 34, 15, '#e8774f')}${lamp(62, 24, 11, '#f0a35c')}${lamp(82, 47, 8, '#d85a44')}<g fill="#e8774f"><rect x="14" y="70" width="25" height="2" rx="1" opacity=".8"/><rect x="18" y="76" width="17" height="2" rx="1" opacity=".6"/><rect x="21" y="82" width="10" height="2" rx="1" opacity=".4"/><rect x="53" y="70" width="18" height="2" rx="1" opacity=".55"/><rect x="57" y="76" width="10" height="2" rx="1" opacity=".35"/><rect x="76" y="70" width="12" height="2" rx="1" opacity=".6"/></g>` },
    { t: ['Low Tide', 'Radio'], a: 'Pier Eleven', c: ['#15304f', '#2f6ea3', '#ffb35c'], art: '<rect width="100" height="100" fill="#f1e2c4"/><circle cx="50" cy="42" r="25" fill="#ee6a3c"/><path d="M0 50q12.5-7 25 0t25 0 25 0 25 0v50H0z" fill="#3f83b5"/><path d="M0 63q12.5-7 25 0t25 0 25 0 25 0v37H0z" fill="#235c8f"/><path d="M0 77q12.5-7 25 0t25 0 25 0 25 0v23H0z" fill="#123a63"/>' },
    { t: ['Glass', 'House'], a: 'Ode and Fern', c: ['#17392a', '#2f7a50', '#c9e265'], art: '<rect width="100" height="100" fill="#0f2c20"/><g fill="#2f7a50"><path d="M50 100C10 84 6 50 14 18c28 10 42 42 36 82z"/><path d="M50 100c40-16 44-50 36-82-28 10-42 42-36 82z" fill="#4f9f62"/></g><path d="M50 100C32 74 34 34 50 6c16 28 18 68 0 94z" fill="#c9e265"/><path d="M50 100V16M50 40l8-8M50 54l10-10M50 68l9-9M50 40l-8-8M50 54 40 44M50 68l-9-9" stroke="#17392a" stroke-width="1.1" fill="none"/>' },
    { t: ['Salt and', 'Neon'], a: 'Vela Nine', c: ['#3a1442', '#8a2f83', '#ff7ab6'], art: '<rect width="100" height="100" fill="#200a2b"/><g fill="none" stroke-linecap="round"><path d="M14 86 50 18l36 68z" stroke="#ff4f9a" stroke-width="9" opacity=".25"/><path d="M14 86 50 18l36 68z" stroke="#ff8ec2" stroke-width="3" stroke-linejoin="round"/><path d="M31 76 50 43l19 33z" stroke="#5de0e6" stroke-width="8" opacity=".22"/><path d="M31 76 50 43l19 33z" stroke="#9ff3f5" stroke-width="2.6" stroke-linejoin="round"/></g><circle cx="50" cy="65" r="4" fill="#ffe28a"/>' },
    { t: ['Night Bus', 'Home'], a: 'Juno Pell', c: ['#1d1f4a', '#43479c', '#ffcf5a'], art: `<rect width="100" height="100" fill="#15173a"/><circle cx="76" cy="20" r="9" fill="#f6ecd0"/><rect x="10" y="40" width="80" height="40" rx="7" fill="#d9433f"/><g fill="#ffd877">${[16, 31, 46, 61].map((x) => `<rect x="${x}" y="47" width="11" height="13" rx="2"/>`).join('')}</g><rect x="76" y="47" width="9" height="27" rx="2" fill="#ffecb5"/><rect x="10" y="66" width="62" height="3" fill="#f6ecd0"/><g fill="#0b0c22"><circle cx="28" cy="81" r="7.5"/><circle cx="70" cy="81" r="7.5"/></g><g fill="#8b8fd6"><circle cx="28" cy="81" r="2.8"/><circle cx="70" cy="81" r="2.8"/></g>` },
    { t: ['Slow', 'Orbit'], a: 'The Quiet Field', c: ['#43201a', '#a14a30', '#ffc79b'], art: '<rect width="100" height="100" fill="#f0c9a0"/><g fill="none" stroke="#7d2e20"><circle cx="62" cy="60" r="14" stroke-width="5"/><circle cx="62" cy="60" r="27" stroke-width="4"/><circle cx="62" cy="60" r="41" stroke-width="3"/><circle cx="62" cy="60" r="56" stroke-width="2"/><circle cx="62" cy="60" r="72" stroke-width="1.2"/></g><circle cx="62" cy="60" r="7" fill="#c64f2e"/><circle cx="36.5" cy="28" r="6.5" fill="#2a2e57"/>' },
    { t: ['Marble', 'Season'], a: 'Anouk Vey', c: ['#4a2236', '#a8506f', '#ffd0c2'], art: '<rect width="100" height="100" fill="#f4d9d0"/><path d="M0 22c24-16 38 14 60 4s26-22 40-16v34c-22-6-30 16-54 14S16 44 0 54z" fill="#c9546f"/><path d="M0 62c18-10 30 8 50 6s30-18 50-10v42H0z" fill="#5a2a5c"/><path d="M0 80c20-8 36 6 54 2s30-12 46-6v24H0z" fill="#ee9a6b"/><circle cx="76" cy="70" r="8" fill="#f4d9d0"/>' },
  ];
  const art = (k) => `<svg viewBox="0 0 100 100">${SONGS[k].art}</svg>`;
  const walk = $('#walk'), cover = $('#cover'), tap = $('#tap');
  $('#arts').innerHTML = SONGS.map((_, k) => `<div class="art">${art(k)}</div>`).join('');
  const arts = $$('#arts .art');
  let song = -1;
  function setSong(k) {
    if (k === song) return; song = k;
    const s = SONGS[k]; arts.forEach((el, i) => el.classList.toggle('on', i === k));
    ['--ground', '--tone', '--accent'].forEach((v, i) => walk.style.setProperty(v, s.c[i]));
    $$('[data-title]').forEach((el) => { el.innerHTML = `${s.t[0]} <em>${s.t[1]}</em>`; });
    $$('[data-artist]').forEach((el) => { el.textContent = s.a; });
  }
  // the one cover that goes from scene to scene: its left top corner and its width on the 400 by 440 stage
  function put(x, y, w, { turn = 0, show = true, frame = false } = {}) {
    cover.style.transform = `translate(${x}px, ${y}px) scale(${w / 240}) rotate(${turn}deg)`;
    cover.classList.toggle('gone', !show); cover.classList.toggle('framed', frame);
  }
  const press = (x, y, on) => { tap.style.transform = `translate(${x}px, ${y}px)`; tap.classList.toggle('on', on); };
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3, clamp = (x) => Math.min(1, Math.max(0, x));
  const loud = (i) => .5 + .5 * Math.sin(i * 1.7) * Math.sin(i * .43 + 1) * Math.cos(i * .11);

  // ── the half circle
  const dial = $('#dial'); dial.innerHTML = SONGS.map((_, k) => `<div class="art on">${art(k)}</div>`).join('');
  const LAND = 7, discs = $$('.art', dial), N = SONGS.length;
  function turnDial(pos) {
    discs.forEach((el, k) => {
      let d = ((k - pos) % N + N) % N; if (d > N / 2) d -= N;
      const a = d * 25 * Math.PI / 180, w = 84 + 84 * Math.max(0, 1 - Math.abs(d)) ** 1.5;
      el.style.transform = `translate(${200 + 250 * Math.sin(a) - 84}px, ${392 - 262 * Math.cos(a) - 84}px) rotate(${d * 15}deg) scale(${w / 168})`;
      el.style.opacity = clamp(3.1 - Math.abs(d)); el.style.zIndex = Math.round(9 - Math.abs(d) * 2);
    });
  }

  // ── the song's shape round the cover
  const frame = $('#frame'), BARS = 128, NS = 'http://www.w3.org/2000/svg';
  const edge = document.createElementNS(NS, 'path'); edge.setAttribute('d', 'M12-14H220A34 34 0 0 1 254 20V220A34 34 0 0 1 220 254H20A34 34 0 0 1-14 220V20A34 34 0 0 1 20-14z'); edge.setAttribute('fill', 'none'); frame.append(edge);
  const round = edge.getTotalLength(), bars = Array.from({ length: BARS }, (_, i) => {
    const p = edge.getPointAtLength(i / BARS * round), q = edge.getPointAtLength((i / BARS * round + .5) % round), l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const nx = (q.y - p.y) / l, ny = -(q.x - p.x) / l, h = 2 + 13 * loud(i), b = document.createElementNS(NS, 'line');
    for (const [k, v] of Object.entries({ x1: p.x, y1: p.y, x2: p.x + nx * h, y2: p.y + ny * h })) b.setAttribute(k, v.toFixed(2));
    frame.append(b); return b;
  });
  edge.remove();
  const played = (share) => { const n = Math.round(share * BARS); bars.forEach((b, i) => { b.classList.toggle('on', i < n); b.classList.toggle('head', i === n - 1); }); };

  // ── lyrics: [when it starts, its words]; each word takes its part of the line
  const LINES = [[.3, 'Leave the window open wide'], [2.5, 'let the evening come inside'], [4.7, 'every lamp along the bay'], [6.9, 'hums a tune and floats away'], [9.1, 'I was only passing by'], [99, 'now I count them every night'], [99, 'keep the engine running low'], [99, 'tell me where the lanterns go']];
  const words = $('#words'); words.innerHTML = LINES.map(([, l]) => `<p>${l.split(' ').map((w) => `<span>${w}</span>`).join(' ')}</p>`).join('');
  const rows = $$('p', words);

  const SAYS = [['That was Paper Lanterns, by Mira Solene.', 'Now a bus with every window lit.'], ['Calmer it is. The tide is going out.', 'This is Low Tide Radio.']];
  const voice = $('#voice'); voice.innerHTML = '<i></i>'.repeat(29); const talk = $$('i', voice);
  const say = (list, t) => { const all = list.join(' ').split(' '), n = Math.floor(t * 4.2); return all.map((w, i) => `<span${i < n ? ' class="on"' : ''}>${w}</span>`).join(' '); };

  const STATIONS = [['Harbour', 'FM', 'The morning show'], ['Kite', 'Jazz', 'Blue hour, with Ines'], ['North', 'Coast', 'Songs for the drive']];
  const ticks = $('#ticks'); ticks.innerHTML = Array.from({ length: 90 }, (_, i) => `<i${i % 6 ? '' : ' class="long"'}></i>`).join('');
  $('#knob').innerHTML = '<i></i>'.repeat(28); $$('#knob i').forEach((el, i) => { el.style.transform = `rotate(${i * 360 / 28}deg) translateY(-62px)`; });

  const thumb = $('#thumb'), menu = $$('#menu li');
  let last = {}; const once = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
  const el = (s) => $(`.scene[data-s="${s}"]`);

  const SCENES = [
    { id: 'home', icon: 'home', tab: 'Home', title: ['Spin for', 'something good'], line: 'Your picks stand on a half circle of covers. Turn it, and press the one that stops in the middle.', dur: 6.5, still: 5.5,
      draw(t) {
        const pos = LAND * ease((t - .5) / 3.6), at = Math.round(pos) % N, home = t > 4.3;
        turnDial(pos); setSong(at); put(116, 46, 168, { show: home }); press(200, 130, t > 5.2 && t < 5.9);
      } },
    { id: 'play', icon: 'wave', tab: 'Playing', title: ['The song draws', 'its own shape'], line: 'The bars round the cover are the loud and the quiet parts of this song. Press one to jump there.', dur: 8, still: 4,
      draw(t) {
        setSong(0); const jump = t > 4.6 ? .36 : 0, at = .18 + t * .008 + jump; put(90, 30, 220, { frame: true }); played(at);
        press(298, 232, t > 4.1 && t < 4.9); once('time', clock(at * 228), (v) => { $('#time').textContent = `${v} / 3:48`; });
      } },
    { id: 'lyrics', icon: 'lyrics', tab: 'Lyrics', title: ['Every word', 'on its beat'], line: 'The words fill with light as they are sung. Press a line and the song plays from there.', dur: 11, still: 6,
      draw(t) {
        setSong(0); put(0, 6, 84); const now = LINES.findLastIndex(([s]) => t >= s);
        rows.forEach((p, i) => {
          const d = Math.abs(i - Math.max(0, now)); p.style.opacity = i < now - 1 ? 0 : [1, .5, .34, .22, .12][d] ?? 0; p.classList.toggle('now', i === now);
          const w = p.children, x = (t - LINES[i][0]) / 1.9 * w.length; for (let j = 0; j < w.length; j++) w[j].style.setProperty('--p', `${100 - clamp(x - j) * 100}%`);
        });
        once('line', Math.max(0, now), (n) => { words.style.transform = `translateY(${60 - n * 60}px)`; });
      } },
    { id: 'dj', icon: 'dj', tab: 'The DJ', title: ['A DJ who knows', 'your songs'], line: 'A few words between two songs, as often as you like. Ask for something else and it listens.', dur: 13, still: 11,
      draw(t) {
        const asked = t > 6; setSong(asked ? 1 : 4); put(206, 14, 176, { turn: 4 }); once('before', asked ? 4 : 0, (k) => { $('#before').innerHTML = art(k); });
        const part = asked ? t - 7 : t - .6, on = part > 0 && part < 4; el('dj').classList.toggle('asked', t > 5.2);
        talk.forEach((b, i) => { b.style.transform = `scaleY(${on ? .12 + .88 * Math.abs(Math.sin(t * 7 + i * .9) * Math.cos(t * 3.1 + i * .37)) * (1 - Math.abs(i - 14) / 17) : .08})`; });
        once('says', say(SAYS[+asked], part), (v) => { $('#says').innerHTML = v; });
      } },
    { id: 'find', icon: 'search', tab: 'Find', title: ['Hum it.', 'It finds it.'], line: 'No name, no words, only the tune in your head. Hum for a few seconds, or hold FLACie near the music.', dur: 8.5, still: 7.5,
      draw(t) {
        const got = t > 5; setSong(got ? 3 : 1); put(got ? 105 : 170, got ? 44 : 140, got ? 190 : 60, { show: got });
        el('find').classList.toggle('got', got); $('#hum').style.strokeDashoffset = 100 - 100 * clamp((t - .5) / 4);
        $$('.ear b').forEach((b, i) => { const k = (t * .55 + i / 3) % 1; b.style.transform = `scale(${1 + k * 1.9})`; b.style.opacity = (1 - k) * .55; });
      } },
    { id: 'radio', icon: 'radio', tab: 'Radio', title: ['Your song', 'over the adverts'], line: 'Turn the dial through real DAB stations. When the adverts come, one of your own songs takes over.', dur: 12, still: 8,
      draw(t) {
        const turn = ease((t - .6) / 1.3) + ease((t - 2.8) / 1.3), n = Math.round(turn), ads = t > 5.6 && t < 10.4; setSong(ads ? 5 : [1, 4, 2][n]);
        put(ads ? 18 : 18, ads ? 36 : 210, 118, { show: ads }); el('radio').classList.toggle('adverts', ads);
        once('st', n, () => { $('#station').innerHTML = `${STATIONS[n][0]} <em>${STATIONS[n][1]}</em>`; $('#onair').textContent = STATIONS[n][2]; });
        ticks.style.transform = `translateX(${-250 - turn * 96}px)`; $('#knob').style.transform = `rotate(${turn * 110}deg)`;
      } },
    { id: 'devices', icon: 'devices', tab: 'Devices', title: ['Leave the room,', 'keep the song'], line: 'Press Play here on the phone, the computer or in the car. The song goes on at the same second.', dur: 10, still: 9,
      draw(t) {
        setSong(5); const at = t < 3 ? 0 : t < 6.2 ? 1 : 2, [x, y, w] = [[68, 34, 104], [295, 88, 78], [88, 316, 92]][at];
        put(x, y, w); el('devices').dataset.at = at; el('devices').dataset.ask = t > 1.6 && t < 3 ? 1 : t > 4.8 && t < 6.2 ? 2 : '';
        press(...(t < 4 ? [362, 272] : [244, 384]), (t > 2.5 && t < 3.1) || (t > 5.7 && t < 6.3)); once('same', clock(83 + t), (v) => { $('#same').textContent = v; });
      } },
    { id: 'retro', icon: 'retro', tab: 'Retro', title: ['The wheel', 'still turns'], line: 'More than twenty classic players, with a wheel you can turn, playing the music you have now.', dur: 10, still: 8,
      draw(t) {
        const open = t > 5, x = ease((t - .6) / 3.4), row = Math.round(x * 4); setSong(6); put(106, 62, 92, { show: open });
        menu.forEach((li, i) => li.classList.toggle('on', i === row)); el('retro').classList.toggle('open', open);
        thumb.style.transform = `rotate(${x * 400 + Math.max(0, t - 6) * 30}deg) translateY(-54px)`; press(200, 335, t > 4.4 && t < 5.1); $('#podbar').style.transform = `scaleX(${.2 + clamp((t - 5) / 60)})`;
      } },
  ];

  // ── the clock and the controls
  const still = matchMedia('(prefers-reduced-motion: reduce)'), run = $('#run'), rail = $('#rail'), text = $('#text');
  let cur = -1, t = 0, on = !still.matches, seen = true, before = 0;
  rail.innerHTML = SCENES.map((s) => `<button type="button">${icon(s.icon)}<span>${s.tab}</span><s></s></button>`).join('');
  const tabs = $$('button', rail);
  function playing(v) { on = v; run.firstElementChild.innerHTML = icon(v ? 'pause' : 'play'); run.setAttribute('aria-label', v ? 'Pause the walk' : 'Play the walk'); text.setAttribute('aria-live', v ? 'off' : 'polite'); walk.classList.toggle('paused', !v); }
  function go(i, at = on ? 0 : SCENES[(i + SCENES.length) % SCENES.length].still) {
    cur = (i + SCENES.length) % SCENES.length; t = at; last = {}; const s = SCENES[cur]; press(0, 0, false);
    $$('.scene').forEach((e) => e.classList.toggle('on', e.dataset.s === s.id));
    tabs.forEach((b, k) => { if (k === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $('#title').innerHTML = `${s.title[0]} <em>${s.title[1]}</em>`; $('#line').textContent = s.line;
    if (!still.matches) text.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' });
    draw();
  }
  function draw() { SCENES[cur].draw(t); tabs[cur].lastElementChild.style.transform = `scaleX(${clamp(t / SCENES[cur].dur)})`; }
  function tick(now) {
    const dt = Math.min(.25, (now - before) / 1000); before = now;
    if (on && seen) { t += dt; if (t >= SCENES[cur].dur) go(cur + 1, 0); else draw(); }
    requestAnimationFrame(tick);
  }
  tabs.forEach((b, i) => b.addEventListener('click', () => go(i)));
  $('#prev').addEventListener('click', () => go(cur - 1)); $('#next').addEventListener('click', () => go(cur + 1));
  run.addEventListener('click', () => { playing(!on); if (on && t >= SCENES[cur].still - .01 && still.matches) go(cur, 0); });
  addEventListener('keydown', (e) => {
    if (!seen || e.ctrlKey || e.altKey || e.metaKey || e.target.matches('input')) return;
    if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault(); } else if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault(); }
  });
  still.addEventListener('change', () => { playing(!still.matches); go(cur); });
  new IntersectionObserver(([e]) => { seen = e.intersectionRatio > .25; }, { threshold: [0, .25, .5] }).observe(walk);
  const stage = $('.stage'), fit = () => stage.style.setProperty('--s', Math.min(stage.clientWidth / 400, stage.clientHeight / 440)); new ResizeObserver(fit).observe(stage); fit();
  playing(on); go(0); requestAnimationFrame(tick);

  // ── the list
  const ALL = window.FEATURES, CATS = [...new Set(ALL.map((f) => f.category))], safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const q = $('#q'), list = $('#rows'), cats = $('#cats'); let only = '', cat = '';
  $$('[data-count]').forEach((e) => { e.textContent = ALL.length; });
  cats.innerHTML = ['', ...CATS].map((c) => `<button type="button" data-c="${safe(c)}" aria-pressed="${!c}">${safe(c || 'All')}</button>`).join('');
  function show() {
    const need = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const fits = ALL.filter((f) => (!only || f[only]) && need.every((w) => `${f.name} ${f.text} ${f.category} ${f.where}`.toLowerCase().includes(w))), hits = fits.filter((f) => !cat || f.category === cat);
    $$('button', cats).forEach((b) => { b.setAttribute('aria-pressed', b.dataset.c === cat); b.disabled = b.dataset.c !== cat && b.dataset.c !== '' && !fits.some((f) => f.category === b.dataset.c); });
    $('#n').textContent = hits.length === 1 ? '1 feature' : `${hits.length} features`;
    list.innerHTML = CATS.filter((c) => hits.some((f) => f.category === c)).map((c) => `<section><h3>${safe(c)}</h3><ul>${hits.filter((f) => f.category === c).map((f) =>
      `<li><h4>${safe(f.name)}</h4><p>${safe(f.text)}</p><p class="at"><span>${safe(f.where)}</span>${f.web ? '<b>Web</b>' : ''}${f.phone ? '<b>Phone</b>' : ''}</p></li>`).join('')}</ul></section>`).join('')
      || '<p class="none">Nothing by that name. Try a shorter word, or choose All.</p>';
  }
  q.addEventListener('input', show); $('.find').addEventListener('submit', (e) => e.preventDefault());
  cats.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { cat = b.dataset.c; show(); } });
  $$('.where button').forEach((b) => b.addEventListener('click', () => { only = b.dataset.w; $$('.where button').forEach((x) => x.setAttribute('aria-pressed', x === b)); show(); }));
  show();
})();
