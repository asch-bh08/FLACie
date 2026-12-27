// Jarvis: hold the orb and talk, or type. The Hub answers sit reps and plain orders itself; a model may only suggest orders, and those wait for a Send tap.
import { $, EASE, ago, btn, calm, clock, el, icon, left, ring, text, weekOut } from './ui.js';
import { halves, short } from './links.js';
import { compare } from './report.js';

const QUICK = ['Sit rep', 'Start all', 'What next?', 'Stop all'];
const LOOK = { idle: ['#e8774f', '#4fc3b8', '#b48cf2'], listen: ['#4fc3b8', '#6db3ff', '#f4efe6'], think: ['#b48cf2', '#6db3ff', '#ff7fa3'], speak: ['#e8774f', '#ffc857', '#ff7fa3'] };
const SAYS = { idle: 'Hold to talk, or tap', listen: 'Listening', hear: 'Working out what you said', think: 'Thinking', speak: 'Speaking' };
const TAU = Math.PI * 2;

export function jarvis({ api, say: tell, toast, name, colour, state, board, goChat, at }) {
  let view = null, shown = false, mode = 'idle', waitFor = null, level = 0, frame = 0, t = 0, last = 0, ctx = null, ears = null, playing = null, rec = null, drawn = '', slow = null;
  let voice = true; try { voice = localStorage.getItem('hub-voice') !== 'off'; } catch { /* private window */ }

  // ---------- the orb: three soft rings that move with the sound
  const c = $('#orbit'), g = c.getContext('2d'), data = new Uint8Array(64);
  function sound() {
    if (!ears) return 0;
    ears.getByteFrequencyData(data); let s = 0; for (let i = 2; i < 34; i++) s += data[i];
    return Math.min(1, s / 32 / 150);
  }
  function draw(now) {
    frame = 0; if (!shown || document.hidden) return;
    if (mode === 'idle' && now - last < 45 && !calm()) { frame = requestAnimationFrame(draw); return; } // resting: fewer frames
    const dt = Math.min(60, now - last || 16); last = now; t += dt * (mode === 'think' || mode === 'hear' ? 0.0022 : 0.0009);
    level += ((mode === 'listen' || mode === 'speak' ? sound() : mode === 'think' || mode === 'hear' ? 0.28 + 0.12 * Math.sin(now / 260) : 0.07 + 0.05 * Math.sin(now / 1300)) - level) * 0.25;
    const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth; if (c.width !== Math.round(w * d)) c.width = c.height = Math.round(w * d);
    const m = w / 2, R = w * 0.3, col = LOOK[mode === 'hear' ? 'think' : mode] ?? LOOK.idle;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, w); g.globalCompositeOperation = 'lighter';
    const halo = g.createRadialGradient(m, m, R * 0.2, m, m, R * (1.45 + level * 0.2)); halo.addColorStop(0, `${col[0]}66`); halo.addColorStop(0.55, `${col[0]}26`); halo.addColorStop(1, `${col[0]}00`); g.fillStyle = halo; g.fillRect(0, 0, w, w);
    col.forEach((k, i) => {
      g.beginPath();
      for (let a = 0; a <= 120; a++) {
        const q = (a / 120) * TAU, wave = Math.sin(q * 3 + t * (3 + i) + i * 2) * 0.5 + Math.sin(q * 5 - t * (4 - i) + i) * 0.32 + Math.sin(q * 2 + t * 2.2 * (i + 1)) * 0.3;
        const r = R * (1 + (0.035 + level * 0.26) * wave + level * 0.1 * i); g.lineTo(m + Math.cos(q) * r, m + Math.sin(q) * r);
      }
      g.closePath(); const f = g.createRadialGradient(m, m, R * 0.5, m, m, R * 1.2); f.addColorStop(0, `${k}00`); f.addColorStop(1, `${k}59`);
      g.fillStyle = f; g.fill(); g.strokeStyle = k; g.globalAlpha = 0.85; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1;
    });
    g.globalCompositeOperation = 'source-over';
    if (!calm() || mode !== 'idle') frame = requestAnimationFrame(draw);
  }
  const wake = () => { if (shown && !frame) frame = requestAnimationFrame(draw); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); setFree(false); } wake(); });
  function be(m, words) { mode = m; text($('#jstate'), words ?? (m === 'idle' && !view?.listen ? 'Type below' : SAYS[m])); $('#orb').dataset.mode = m; $('#jstop').hidden = m !== 'speak'; clearTimeout(slow); wake(); }

  // ---------- speaking, with the words lighting up as they are said
  function audio() { ctx ??= new (window.AudioContext ?? window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  function caption(words, long) {
    const box = $('#caption'), all = words.split(/\s+/).map((w) => el('span', {}, `${w} `)); box.replaceChildren(...all);
    if (!long || calm()) { for (const s of all) s.className = 'on'; return () => {}; }
    const size = words.length; let at = 0, stop = false; const marks = all.map((s) => { const v = (at / size) * long; at += s.textContent.length; return v; }), from = performance.now();
    const go = () => { if (stop) return; const now = (performance.now() - from) / 1000; let left = false; all.forEach((s, i) => { if (marks[i] <= now) { if (!s.className) { s.className = 'on'; s.scrollIntoView({ block: 'nearest' }); } } else left = true; }); if (left) requestAnimationFrame(go); }; go();
    return () => { stop = true; for (const s of all) s.className = 'on'; };
  }
  function hush() { const p = playing; playing = null; waitFor = null; if (p) { p.end(); try { p.src.stop(); } catch { /* not started */ } } if (mode === 'speak') be('idle'); }
  // Something he promised to tell is said on any page of the Hub, once the page may make sound.
  async function speak(e, news) {
    if (!voice || !view?.speak || !(shown || news)) { caption(e.text); be('idle'); return again(); }
    if (news && ctx?.state !== 'running') return; 
    caption(e.text);
    try {
      const parts = halves(e.text), x = audio();
      const voiceOf = async (part) => { const r = await fetch('/hub/api/say', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub': '1' }, body: JSON.stringify({ id: e.id, part }) }); if (!r.ok) throw Object.assign(new Error(), { words: (await r.json().catch(() => ({}))).error ?? 'The voice did not answer.' }); return x.decodeAudioData(await r.arrayBuffer()); };
      const buf = await voiceOf(0), rest = parts[1] ? voiceOf(1).catch(() => null) : null; if (!(shown || news) || (rec && !rec.free) || playing) return;
      ears = x.createAnalyser(); ears.fftSize = 128; ears.connect(x.destination); const me = playing = {};
      const over = () => { if (playing === me) { playing = null; ears = null; if (mode === 'speak') be('idle'); again(); } };
      const play = (b, words, then) => { me.src = x.createBufferSource(); me.src.buffer = b; me.src.connect(ears); const end = caption(words, b.duration); me.end = end; me.src.onended = () => { end(); if (playing === me) then(); }; me.src.start(); };
      be('speak'); play(buf, parts[0], async () => { const more = await rest; if (playing !== me) return; if (more) play(more, parts[1], over); else { caption(e.text); over(); } });
    } catch (err) { if (mode === 'think' || !err.words) be('idle'); if (err.words) return toast(err.words, true); toast('This browser could not play the voice.', true); }
  }

  // ---------- listening: hold and let go, or tap to start and tap to stop
  const MIC = { NotAllowedError: 'The microphone is blocked. Allow it for this page in your browser, or type instead.', NotFoundError: 'There is no microphone here. Type instead.', NotReadableError: 'Another app is using the microphone. Close it, or type instead.' };
  async function listen(hands) {
    if (rec || ['hear', 'think'].includes(mode)) return;
    if (!view?.listen) return toast('Listening is not set up yet. Type instead.', true);
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('This browser cannot record. Type instead.', true);
    hush(); const mine = rec = { stop: false, free: hands }; be('listen', 'Getting the microphone');
    let mic; try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch (e) { rec = null; be('idle'); setFree(false); return toast(MIC[e.name] ?? 'The microphone did not start. Type instead.', true); }
    const done = () => { for (const k of mic.getTracks()) k.stop(); ears = null; };
    if (mine.stop || !shown) { done(); rec = null; return be('idle'); }
    const x = audio(); ears = x.createAnalyser(); ears.fftSize = 128; x.createMediaStreamSource(mic).connect(ears);
    const m = new MediaRecorder(mic, { audioBitsPerSecond: 48000 }), bits = [], from = performance.now(); mine.m = m;
    m.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
    m.onstop = async () => {
      clearTimeout(mine.max); done(); rec = null; const type = (m.mimeType || 'audio/webm').split(';')[0], b = new Blob(bits, { type });
      if (mine.drop) { be('idle'); return mine.next && again(); } if (performance.now() - from < 500 || !b.size) { be('idle'); return toast('That was very short. Hold the button while you talk.'); }
      be('hear'); slow = setTimeout(() => { caption('Working out what you said'); be('hear', 'The first time after a while takes a bit longer.'); }, 3000);
      let r; try { const q = await fetch('/hub/api/hear', { method: 'POST', headers: { 'Content-Type': type, 'X-Hub': '1' }, body: b }); r = await q.json(); } catch { r = { error: 'No connection. Try again.' }; }
      if (r.error) { be('idle'); setFree(false); return toast(r.error, true); }
      if (!r.text) { be('idle'); if (mine.free) return again(); return toast('I heard nothing. Try again a bit closer.'); }
      send(r.text);
    };
    m.start(); be('listen', hands ? 'Listening. Just talk.' : undefined); mine.max = setTimeout(() => finish(hands && !mine.heard), 30000); // thirty seconds at most
    if (!hands) return;
    // Hands-free: the loudness decides. Talking starts it, a second and a bit of quiet ends it. Nothing leaves the page before somebody talks.
    let floor = 0.02, loud = 0, quiet = 0; const wave = new Float32Array(1024), ear = x.createAnalyser(); ear.fftSize = 1024; x.createMediaStreamSource(mic).connect(ear);
    const poll = setInterval(() => {
      if (rec !== mine) return clearInterval(poll); ear.getFloatTimeDomainData(wave); let v = 0; for (const s of wave) v += s * s; v = Math.sqrt(v / wave.length); const talks = v > Math.max(0.012, floor * 2.6);
      if (talks) { loud += 60; quiet = 0; } else { floor += (v - floor) * 0.05; quiet += 60; if (!mine.heard) loud = Math.max(0, loud - 30); }
      if (!mine.heard && loud >= 240) { mine.heard = true; be('listen', 'I hear you'); }
      if (mine.heard && quiet >= 1300) finish(); else if (!mine.heard && performance.now() - from > 8000) { mine.next = true; finish(true); } // a fresh start, so no long silence is kept
    }, 60);
  }
  let free = false; const fb = $('#jfree');
  const again = () => { if (free && shown && !rec && !playing && !document.hidden) setTimeout(() => { if (free && shown && !rec && !playing && mode === 'idle') listen(true); }, 350); };
  function setFree(on) { if (free === on) return; free = on; fdraw(); if (on) again(); else if (rec?.free) finish(true); }
  const fdraw = () => { fb.replaceChildren(icon('mic'), el('span', {}, 'Hands-free')); fb.setAttribute('aria-label', free ? 'Hands-free is on' : 'Hands-free is off'); fb.setAttribute('aria-pressed', String(free)); };
  fb.addEventListener('click', () => { audio(); if (!free && !view?.listen) return toast('Listening is not set up yet. Type instead.', true); setFree(!free); }); fdraw();
  function finish(drop) { if (!rec) return; if (drop && !rec.next) free && rec.free && setTimeout(fdraw); rec.stop = true; rec.drop = drop; if (rec.m?.state === 'recording') rec.m.stop(); }
  let pressed = 0; const orb = $('#orb');
  orb.addEventListener('pointerdown', (e) => { if (e.button) return; audio(); if (rec) { pressed = 0; return finish(); } orb.setPointerCapture(e.pointerId); pressed = performance.now(); listen(); });
  for (const n of ['pointerup', 'pointercancel']) orb.addEventListener(n, () => { if (pressed && performance.now() - pressed > 450) finish(); pressed = 0; });
  orb.addEventListener('contextmenu', (e) => e.preventDefault());
  orb.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); audio(); if (rec) finish(); else listen(); } });

  async function send(words) {
    hush(); be('think'); $('#caption').replaceChildren(el('span', { className: 'you on' }, words));
    const r = await api('ask', { text: words });
    if (r.error) { be('idle'); toast(r.error, true); again(); return false; }
    waitFor = r.id; arrived(); return true;
  }
  function arrived() { const e = waitFor && view?.talk.find((x) => x.id === waitFor); if (e && !e.thinking) { waitFor = null; speak(e); } }
  async function tap(e, more) { audio(); hush(); const r = await api('tap', { id: e.id, ...more }); if (r.error) return toast(r.error, true); waitFor = r.id; arrived(); }

  // ---------- what he promised to tell: on Home until it is read, said out loud when the page may, with pictures when there are any
  const told = new Set(); let queue = [];
  async function pictures(e, box) { if (!e.item) return; const r = await api(`changes?item=${encodeURIComponent(e.item)}`); for (const p of (r.pics ?? []).slice(-2)) box.append(compare(p)); }
  function news() {
    const l = view.talk.filter((e) => e.news === 'new'), ul = $('#news'), key = l.map((e) => e.id).join(); ul.hidden = !l.length;
    if (ul.dataset.key !== key) { ul.dataset.key = key; ul.replaceChildren(...l.slice(-4).reverse().map((e) => { const pics = el('div', { className: 'cmps' }), li = el('li', {}, icon('bell'), el('div', {}, el('b', {}, e.text), el('time', { dateTime: e.at }, ago(e.at))), btn(null, 'OK', async () => { const r = await api('heard', { id: e.id }); if (r.error) toast(r.error, true); }), pics); if (e.about) li.style.setProperty('--c', colour(e.about)); pictures(e, pics); return li; })); }
    const add = l.filter((e) => !told.has(e.id)); for (const e of add) told.add(e.id); if (!add.length || document.hidden) return;
    if (at() !== 'home' && !shown) toast(add.at(-1).text); queue.push(...add); sayNews();
  }
  async function sayNews() { if (!queue.length || playing || (rec && !rec.free) || ['hear', 'think'].includes(mode)) return; const e = queue.shift(); if (rec) { rec.next = true; finish(true); } await speak(e, true); if (queue.length) setTimeout(sayNews, 6000); }
  // Reading them on this page counts.
  const seen = () => { if (shown && !document.hidden && view?.talk.some((e) => e.news === 'new')) setTimeout(() => { if (shown && !document.hidden) api('heard', {}); }, 2500); };

  $('#jform').replaceWith(Object.assign(tell(send, 'Ask, or give an order'), { id: 'jform' })); $('#jform').addEventListener('submit', () => audio(), true);
  $('#jquick').append(...QUICK.map((q) => btn(null, q, () => { audio(); send(q); }, / all$/.test(q) ? 'roomy' : '')));
  $('#jstop').addEventListener('click', hush);
  const vb = $('#jvoice'), vdraw = () => { vb.replaceChildren(icon(voice ? 'volume' : 'mute'), el('span', {}, voice ? 'Voice on' : 'Voice off')); vb.setAttribute('aria-label', voice ? 'Voice on' : 'Voice off'); vb.setAttribute('aria-pressed', String(voice)); };
  vb.addEventListener('click', () => { voice = !voice; try { localStorage.setItem('hub-voice', voice ? 'on' : 'off'); } catch { /* private window */ } if (!voice) hush(); vdraw(); }); vdraw();

  // ---------- the sit rep you can see: how far, who, and what happened when
  const pic = { ring: ring('big'), pct: el('b'), nums: el('small'), who: el('div', { className: 'mini' }), line: el('ol', { className: 'when' }) };
  pic.ring.mid.append(pic.pct, pic.nums); pic.root = el('div', { className: 'rep' }, el('div', { className: 'rtop2' }, pic.ring.root, pic.who), pic.line);
  let repKey = '';
  function rep() {
    const s = state(), b = board(); if (!s) return;
    const now = [], back = s.accounts.filter((a) => a.state === 'limit' && a.usage.resetsAt).map((a) => ({ at: Date.parse(weekOut(a) ?? a.usage.resetsAt), id: a.id, words: `${name(a.id)} is back`, next: true })), done = (b?.recent ?? []).filter((r) => r.at).map((r) => ({ at: r.at, id: r.by, words: `${r.dropped ? 'Dropped' : 'Finished'}: ${short(r.name, 70)}` }));
    now.push(...back.sort((x, y) => y.at - x.at).slice(0, 3), ...done.sort((x, y) => y.at - x.at).slice(0, 5));
    const names = new Map((b?.groups ?? []).flatMap((q) => q.items).map((i) => [i.id, i.name])), cards = s.accounts.map((a) => ({ id: a.id, label: name(a.id), st: a.offline ? 'PC offline' : { 'signed-out': 'Signed out', stopped: 'Stopped', idle: 'Free', working: 'Working', limit: 'Resting', error: 'Problem' }[a.state], on: !a.offline && a.state === 'working', job: a.item ? short(names.get(a.item) ?? a.task ?? '', 60) : '', five: a.usage.fiveHour }));
    const key = JSON.stringify([now, cards, s.done, s.open, s.goal]); if (key === repKey) return; repKey = key;
    const g = s.goal ?? s, total = (g.done ?? 0) + (g.open ?? 0), p = total ? g.done / total : 0; pic.ring.set(p); text(pic.pct, `${Math.floor(p * 100)}%`); text(pic.nums, 'finished'); pic.ring.root.title = s.goal ? `${g.done} of ${total} asks since 21 December finished` : `${s.done} of your asks finished so far, ${s.open} still open`;
    pic.who.replaceChildren(...cards.map((a) => { const e = el('div', { className: a.on ? 'on' : '' }, el('b', {}, a.label), el('span', {}, a.st), a.job && el('small', {}, a.job), el('i', { className: 'bar' }, el('i'))); e.style.setProperty('--c', colour(a.id)); e.lastChild.firstChild.style.transform = `scaleX(${(a.five ?? 0) / 100})`; e.lastChild.title = a.five === null ? '' : `${a.five}% of the 5 hours used`; return e; }));
    pic.line.replaceChildren(...now.map((x) => { const e = el('li', { className: x.next ? 'next' : '' }, el('time', {}, x.next ? `in ${left(x.at)}`.replace('in any', 'any') : clock(x.at)), el('span', {}, x.words)); if (x.id) e.style.setProperty('--c', colour(x.id)); return e; }));
    if (!now.length) pic.line.replaceChildren(el('li', { className: 'none' }, 'Finished items show up here.'));
  }

  // ---------- what was said
  function entry(e, lastRep) {
    if (e.who === 'you') return el('li', { className: 'you' }, el('p', {}, e.text));
    const li = el('li', {}, e.thinking ? el('p', { className: 'dots', 'aria-label': 'Thinking' }, el('i'), el('i'), el('i')) : el('p', {}, e.text));
    if (e.did?.text) li.append(el('p', { className: 'did' }, icon('check'), el('span', {}, `${e.did.to === 'all' ? 'Everyone' : name(e.did.to)}: ${e.did.text}`)));
    if (e.orders) li.append(...e.orders.map((o, n) => { const b = el('div', { className: 'order' }, el('div', {}, el('b', {}, o.to === 'all' ? 'For everyone' : `For ${name(o.to)}`), el('p', {}, o.text)), o.sent ? el('span', { className: 'now' }, 'Sent') : btn('up', 'Send', async (ev) => { ev.currentTarget.disabled = true; const r = await api('order', { id: e.id, n }); if (r.error) { toast(r.error, true); b.querySelector('.btn')?.removeAttribute('disabled'); } }, 'main')); if (o.to !== 'all') b.style.setProperty('--c', colour(o.to)); return b; }));
    if (e.offer) li.append(el('div', { className: 'jkeys2' }, btn('bell', 'Tell me when it is', () => tap(e), 'main')));
    if (e.which) li.append(el('div', { className: 'jkeys2' }, ...e.which.map((w) => btn(null, w.name, () => tap(e, { item: w.id })))));
    const talksOf = e.did?.to && e.did.to !== 'all' ? e.did.to : e.about; if (talksOf && name(talksOf) !== talksOf) li.append(el('div', { className: 'jkeys2' }, btn('say', `Chat with ${name(talksOf)}`, () => goChat(talksOf))));
    if (e.news) { li.classList.add('told'); const pics = el('div', { className: 'cmps' }); li.append(pics); pictures(e, pics); }
    if (e.id === lastRep) { rep(); li.append(pic.root); }
    return li;
  }
  function show() {
    if (!view) return;
    const w = $('#jwatch'), wk = JSON.stringify(view.watches ?? []); if (w.dataset.key !== wk) { w.dataset.key = wk; w.hidden = !view.watches?.length; w.replaceChildren(el('span', { className: 'cap' }, 'I will tell you when'), ...(view.watches ?? []).map((x) => el('span', { className: 'wt' }, x.words, el('button', { type: 'button', 'aria-label': `Stop watching: ${x.words}`, onclick: async () => { const r = await api('unwatch', { id: x.id }); if (r.error) toast(r.error, true); } }, icon('close'))))); }
    $('#jmain').classList.toggle('has', view.talk.length > 0);
    const key = JSON.stringify(view.talk), box = $('#talk'); if (key === drawn) return;
    const old = drawn ? box.childElementCount : null; drawn = key; const lastRep = view.talk.findLast((e) => e.show === 'sitrep')?.id;
    box.replaceChildren(...(view.talk.length ? view.talk.map((e) => entry(e, lastRep)) : [el('li', { className: 'hello' }, el('p', {}, 'Ask for a sit rep, "is the radio page done?", "tell me when it is", or "tell account 1 to fix the radio page".'))]));
    if (view.talk.length) box.append(el('li', { className: 'clear' }, btn('trash', 'Clear this talk', async () => { const r = await api('forget', {}); if (r.error) toast(r.error, true); })));
    const li = box.children[view.talk.length - 1]; if (old !== null && li && !calm()) li.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
    if (shown) low();
  }
  // The newest question at the top of the box, its answer below it.
  function low() { const box = $('#talk'), n = view?.talk.length ?? 0; let li = box.children[n - 1]; if (!n) return; if (view.talk[n - 2]?.who === 'you' && view.talk[n - 1].who !== 'you') li = li.previousElementSibling; box.scrollTop = li.offsetTop - 4; }
  // Sound needs one tap first: what is still waiting is said after it.
  addEventListener('pointerup', () => { if (!queue.length || !view?.speak || !voice) return; audio(); setTimeout(sayNews, 400); });
  return {
    show(on, control) { if (shown && !on) { setFree(false); finish(true); hush(); } shown = on; $('#jneeds').hidden = control; $('#jmain').hidden = !control; if (on && control) { show(); rep(); if (mode === 'idle') be('idle'); wake(); low(); seen(); } },
    take(v) { const first = !view; view = v; if (first) be('idle'); if (first) for (const e of v.talk) if (e.news === 'new' && !told.has(e.id)) { told.add(e.id); if (Date.now() - Date.parse(e.at) < 12 * 36e5) queue.push(e); } show(); arrived(); news(); seen(); },
    fresh() { if (shown) rep(); },
    said: () => (view?.talk ?? []).flatMap((e) => (e.did?.text ? [e.did.text.trim()] : [])).concat((view?.talk ?? []).flatMap((e) => (e.orders ?? []).filter((o) => o.sent).map((o) => o.text.trim()))),
    clear() { setFree(false); finish(true); hush(); view = null; queue = []; told.clear(); $('#news').hidden = true; delete $('#news').dataset.key; drawn = ''; $('#talk').replaceChildren(); $('#caption').replaceChildren(); },
  };
}
