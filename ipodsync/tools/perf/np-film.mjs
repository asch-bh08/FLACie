// Now Playing with a song on, picture by picture (5b8): opening it, each of its buttons pressed twice, closing it. How late the pictures come, what held them up, and a pressed button that stands empty or changes size.
//   node np-film.mjs --after <publish dir> [--before <publish dir>] [--size 1900x945] [--line 60] [--busy 4] [--rounds 1] [--only "Lyrics"] [--all] [--why]
//   --line, --busy, --port, --items as in menu-film.mjs      --why  the scripts that held the longest picture up, by function      --all  every press, not only those with something wrong
//   --profile  the functions the time of opening and closing went to (own ms, and with what they called; a slower run)
//   --passes   every time the page worked out styles or places while it opened and closed: when, ms of its own thread (another program on the PC adds nothing), how many elements, and which code asked for it
//   --press "Pause,Sound options"  with --passes: these buttons of Now Playing, twice each, instead of opening and closing
//   --reasons  with --passes: what on the page had changed before each of the big ones (long openings may be cut off: it writes a lot)
//   longest: the longest time between two pictures in the 900 ms after a press      held: ms of it the page's thread was not free (over 50 ms a piece)
import { takeTurn } from '../../../squad/board/lib.mjs';
import { DIRS, over, ready } from './menu-film.mjs';
import path from 'node:path';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes('--' + n), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROUNDS = +arg('rounds', 1), BUSY = +arg('busy', 1), ONLY = new RegExp(arg('only', '.'), 'i'), SKIP = /^(Close|Car mode|Retro|Sign|Talk|Save|Download|Share|Open in|Delete|Remove)|full ?screen|picture/i;

/** In the page: every picture after a press, and the pressed button in it. */
const watch = () => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), known = new Map();
  const rgba = (v) => { let k = known.get(v); if (!k) { cv.clearRect(0, 0, 1, 1); cv.fillStyle = v; cv.fillRect(0, 0, 1, 1); known.set(v, k = [...cv.getImageData(0, 0, 1, 1).data]); } return k; };
  const lum = (k, under) => (k[0] * .3 + k[1] * .59 + k[2] * .11) / 255 * (k[3] / 255) + under * (1 - k[3] / 255);
  const look = (b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b), i = b.querySelector('svg'); let ground = .12;
    for (const p of document.querySelectorAll('.np .m-pill')) { const q = p.getBoundingClientRect(); if (q.left < r.x + r.width / 2 - 8 && q.right > r.x + r.width / 2 + 8 && q.top < r.bottom && q.bottom > r.top) ground = lum(rgba(getComputedStyle(p).backgroundColor), ground); }
    const g = rgba(s.backgroundColor); ground = lum(g, ground);
    return { w: b.offsetWidth, h: b.offsetHeight, bg: s.backgroundColor, o: +s.opacity, blank: !!i && (g[3] > 128 || ground > .5) && Math.abs(lum(rgba(getComputedStyle(i).color), ground) - ground) < .2 }; };
  const loaf = []; try { new PerformanceObserver((l) => loaf.push(...l.getEntries())).observe({ type: 'long-animation-frame', buffered: false }); } catch { }
  window.__np = { start(b) { loaf.length = 0; this.rows = []; this.on = true; this.t0 = performance.now(); this.b = b; const tick = () => { if (!this.on) return; this.rows.push({ t: performance.now() - this.t0, ...(this.b?.isConnected ? look(this.b) : {}) }); requestAnimationFrame(tick); }; requestAnimationFrame(tick); },
    stop() { this.on = false; return { rows: this.rows, held: loaf.map((e) => ({ at: Math.round(e.startTime - this.t0), ms: Math.round(e.duration), block: Math.round(e.blockingDuration), style: Math.round(e.startTime + e.duration - e.styleAndLayoutStart), by: e.scripts.map((s) => `${Math.round(s.duration)} (${Math.round(s.forcedStyleAndLayoutDuration)} layout) ${s.invoker} ${s.sourceFunctionName} ${s.sourceURL.split('/').pop().split('?')[0]}:${s.sourceCharPosition}`) })) }; } };
};
function judge({ rows, held }) {
  let longest = 0, late = 0, blank = 0, bad = []; const first = rows.find((r) => r.w);
  rows.forEach((r, i) => { const gap = r.t - (rows[i - 1]?.t ?? 0); longest = Math.max(longest, gap); late += Math.max(0, Math.round(gap / 16.7) - 1); if (r.blank) blank += gap; if (first && r.w && (Math.abs(r.w - first.w) > 2 || Math.abs(r.h - first.h) > 2)) bad.push(`its size ${first.w}x${first.h} to ${r.w}x${r.h}`); });
  if (blank > 90) bad.push(`empty for ${Math.round(blank)} ms`);
  return { longest: Math.round(longest), late, block: held.reduce((a, h) => a + h.block, 0), bad: [...new Set(bad)], held };
}
const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Where a profile's time went. */
function top(name, { nodes, samples, timeDeltas }) {
  const by = new Map(nodes.map((n) => [n.id, n])), up = new Map(), sum = {}; for (const n of nodes) for (const c of n.children ?? []) up.set(c, n.id);
  samples.forEach((id, i) => { const seen = new Set(); for (let n = by.get(id), own = true; n; n = by.get(up.get(n.id)), own = false) { const f = n.callFrame; if (/^\((root|program|idle)\)$/.test(f.functionName)) continue; const k = `${f.functionName || '?'} ${f.url.split('/').pop().slice(0, 10)}:${f.lineNumber + 1}:${f.columnNumber}`; if (seen.has(k)) continue; seen.add(k); const x = sum[k] ??= [0, 0]; x[1] += timeDeltas[i] / 1000; if (own) x[0] += timeDeltas[i] / 1000; } });
  console.log(`-- ${name}`); for (const [k, [a, b]] of Object.entries(sum).sort((x, y) => y[1][1] - x[1][1]).slice(0, +arg('profile', 45) || 45)) console.log(`   ${a.toFixed(0).padStart(5)} ${b.toFixed(0).padStart(5)}  ${k}`);
}
async function film(which, dir, i) {
  const { page, cdp, close } = await ready(dir, i), all = []; await page.evaluate(watch); await cdp.send('Emulation.setCPUThrottlingRate', { rate: BUSY });
  // (pressed from inside the page: the test tool's own search for a button reads the style of everything and held the page up itself)
  const tap = (label) => page.evaluate((l) => [...document.querySelectorAll(`button[aria-label="${l}"]`)].find((b) => b.getClientRects().length)?.click(), label);
  const note = (name, r) => { const j = judge(r); all.push({ name, ...j }); if (flag('all') || j.bad.length) console.log(`${j.bad.length ? 'BAD ' : 'ok  '}${which} ${name}: longest ${j.longest} ms, late ${j.late}, held ${j.block} ms${j.bad.length ? ' | ' + j.bad.join(' | ') : ''}`);
    if (flag('why')) for (const h of j.held.filter((h) => h.ms > 80).sort((a, b) => b.ms - a.ms).slice(0, 2)) console.log(`      at ${h.at}: ${h.ms} ms, style and layout ${h.style} | ${h.by.sort((a, b) => parseInt(b) - parseInt(a)).slice(0, 3).join(' | ')}`); };
  const opened = () => page.locator('.np').first().isVisible(), film1 = async (name, go, ms = 900) => { await page.evaluate(() => __np.start(null)); await go(); await sleep(ms); note(name, await page.evaluate(() => __np.stop())); };
  const open = async () => { if (!await opened()) { await page.getByRole('button', { name: 'Open Now Playing' }).first().click(); await page.locator('.np').first().waitFor(); await sleep(1500); } };
  if (flag('passes')) for (const name of arg('press') ? ['Open Now Playing', ...arg('press').split(',').flatMap((b) => [b, b])] : ['Open Now Playing', 'Close Now Playing', 'Open Now Playing', 'Close Now Playing']) {
    const ev = [], on = (e) => ev.push(...e.value); cdp.on('Tracing.dataCollected', on); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { traceBufferSizeInKb: 400000, includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', ...(flag('reasons') ? ['disabled-by-default-devtools.timeline.invalidationTracking'] : []), 'blink.user_timing'] } });
    await page.evaluate(() => performance.mark('film:press')); await tap(name); await sleep(2000); const end = new Promise((f) => cdp.once('Tracing.tracingComplete', f)); await cdp.send('Tracing.end'); await end; cdp.off('Tracing.dataCollected', on);
    const t0 = ev.find((e) => e.name === 'film:press'); if (!t0) { console.log(`-- ${which} ${name}: no trace came`); continue; } let n = 0, all = 0, ms = 0; for (const e of ev) if (e.name === 'UpdateLayoutTree' && e.pid === t0.pid && e.ts > t0.ts) { n++; all += e.args.elementCount ?? 0; ms += (e.tdur ?? e.dur ?? 0) / 1000; } console.log(`-- ${which} ${name}: styles worked out ${n} times for ${all} elements, ${Math.round(ms)} ms`);
    for (const e of ev.filter((e) => e.pid === t0.pid && e.tid === t0.tid && (e.tdur ?? e.dur) > 4000 * BUSY / 4 && /^(UpdateLayoutTree|Layout|ParseHTML|PrePaint|Paint|Layerize|Commit|FunctionCall|MajorGC|MinorGC|DecodeImage|Decode Image)$/.test(e.name)).sort((a, b) => a.ts - b.ts)) { const d = e.args.data ?? {}, b = e.args.beginData ?? {}, st = b.stackTrace ?? d.stackTrace ?? [];
      console.log(`   ${String(Math.round((e.ts - t0.ts) / 1000)).padStart(5)} ${((e.tdur ?? e.dur) / 1000).toFixed(0).padStart(4)} ms ${e.name} ${e.args.elementCount ?? (b.totalObjects ? `${b.dirtyObjects}/${b.totalObjects}` : d.functionName ?? '')} ${st.slice(0, 4).map((f) => `${f.functionName || '?'}:${f.lineNumber}`).join(' < ')}`); }
    // what made it work the styles out again, between one pass and the next
    if (flag('reasons')) { let why = {}; for (const e of ev.filter((e) => e.pid === t0.pid && e.ts >= t0.ts).sort((a, b) => a.ts - b.ts)) { const d = e.args.data;
      if (/^(StyleRecalcInvalidationTracking|ScheduleStyleInvalidationTracking|StyleInvalidatorInvalidationTracking)$/.test(e.name)) { const k = `${d.nodeName ?? ''} ${d.reason ?? ''} ${d.extraData ?? d.changedClass ?? d.changedAttribute ?? d.changedPseudo ?? ''} ${(d.stackTrace ?? []).slice(0, 2).map((f) => `${f.functionName || '?'}:${f.lineNumber}`).join(' < ')}`; why[k] = (why[k] ?? 0) + 1; }
      if (e.name === 'UpdateLayoutTree' && e.args.elementCount > (arg('press') ? 40 : 200)) { console.log(`   ${Math.round((e.ts - t0.ts) / 1000)} ${e.args.elementCount} elements:`); for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(`        ${n} ${k.slice(0, 190)}`); why = {}; } } }
    await sleep(700); }
  if (flag('passes')) { await close(); return; }
  if (flag('profile')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    for (const name of ['Open Now Playing', 'Close Now Playing', 'Open Now Playing', 'Close Now Playing']) { await cdp.send('Profiler.start'); await tap(name); await sleep(2200); top(name, (await cdp.send('Profiler.stop')).profile); await sleep(800); } await close(); return; }
  for (let n = 0; n < ROUNDS; n++) {
    for (let k = 0; k < 3; k++) { await film1('opening', () => tap('Open Now Playing'), 1500); await sleep(1500); await film1('closing', () => tap('Close Now Playing'), 1200); await sleep(600); }
    await open();
    const names = await page.evaluate(() => [...new Set([...document.querySelectorAll('.np button')].filter((b) => { const r = b.getBoundingClientRect(); return !b.disabled && r.width > 20 && r.top >= 0 && r.bottom <= innerHeight && b.checkVisibility() && !b.closest('.q-item, .ls-lyrics, .track'); }).map((b) => b.getAttribute('aria-label') || b.textContent.trim().replace(/\s+/g, ' ')))]);
    for (const name of names) { if (!name || SKIP.test(name) || !ONLY.test(name)) continue;
      for (let t = 0; t < 2; t++) { await open();
        const r = await page.evaluate(async (name) => { const b = [...document.querySelectorAll('.np button')].find((b) => b.getClientRects().length && (b.getAttribute('aria-label') || b.textContent.trim().replace(/\s+/g, ' ')) === name); if (!b) return null; __np.start(b); await new Promise(requestAnimationFrame); b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); b.click(); await new Promise((f) => setTimeout(f, 900)); return __np.stop(); }, name);
        if (!r) break; note(`${name} (${t + 1})`, r); await sleep(300); }
      await page.keyboard.press('Escape'); await sleep(400); }
  }
  // standing still: what the song alone costs
  await open(); await film1('standing still', () => { }, 4000); await close();
  const kind = (re) => all.filter((x) => re.test(x.name)), say = (t, l) => l.length && console.log(`== ${which} ${t}: ${l.length} times, longest gap ${mid(l.map((x) => x.longest))} ms in the middle and ${Math.max(...l.map((x) => x.longest))} at most, late ${mid(l.map((x) => x.late))}, held ${mid(l.map((x) => x.block))} ms, wrong ${l.filter((x) => x.bad.length).length}`);
  say('opening', kind(/^opening/)); say('closing', kind(/^closing/)); say('buttons', all.filter((x) => /\(\d\)$/.test(x.name))); say('standing still', kind(/^standing/));
}
for (const [i, [w, d]] of DIRS.entries()) await takeTurn(() => film(w, path.resolve(d), i));
await over(); process.exit(0);
