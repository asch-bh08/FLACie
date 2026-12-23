// Reads Android's frame lists (`dumpsys gfxinfo <app> framestats`) and thread times for scroll-jank.mjs. Pure; frame-stats.test.mjs.

/** Every frame of the text, once: the lists of two readings overlap. Named by the header, as the columns differ between Android versions. */
export function framesOf(text) {
  const seen = new Map();
  let head = null, inside = false;
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    if (l === '---PROFILEDATA---') { inside = !inside; head = null; continue; }
    if (!inside || !l) continue;
    const c = l.replace(/,$/, '').split(',');
    if (/^Flags/.test(l)) { head = c; continue; }
    if (!head) continue;
    const f = {}; head.forEach((h, i) => { f[h] = Number(c[i]); });
    // a flagged frame (the first of a window, a skipped one) has no honest times: as Android's own sums leave it out
    if (f.Flags !== 0 || !(f.SyncQueued > 0) || !(f.HandleInputStart > 0)) continue;
    seen.set(f.IntendedVsync, f);
  }
  return [...seen.values()].sort((a, b) => a.IntendedVsync - b.IntendedVsync);
}

/** The main thread's part of a frame, ms: from its input to handing the drawing over. */
export const uiMs = (f) => (f.SyncQueued - f.HandleInputStart) / 1e6;

/** A page opening: the longest one frame held the main thread, and when the last frame that held it over 16 ms was handed over, from the first frame. */
export function openOf(frames) {
  if (!frames.length) return { hold: NaN, done: NaN };
  const long = frames.filter((f) => uiMs(f) > 16), last = long.at(-1);
  return { hold: Math.max(...frames.map(uiMs)), done: last ? (last.SyncQueued - frames[0].IntendedVsync) / 1e6 : 0 };
}

export function quantile(list, q) { if (!list.length) return NaN; const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; }
export function median(list) { const s = list.filter(Number.isFinite).sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; }

/** Lines of "name|schedstat|stat" -> ms of processor time of the main and the drawing thread. [pid]: the main thread has the process's own id (the list is sorted as
 *  words, so 10001 comes before 9999: never the first line). */
export function threadMs(text, pid) {
  const out = { main: NaN, render: NaN };
  for (const l of text.split('\n')) {
    const [name, sched, stat] = l.trim().split('|'); if (!stat) continue;
    const ns = Number(sched.split(' ')[0]), rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    // (without the kernel's exact count: its ticks of 10 ms)
    const ms = ns > 0 ? ns / 1e6 : (Number(rest[11]) + Number(rest[12])) * 10;
    if (stat.split(' ')[0] === String(pid)) out.main = ms; else if (name === 'RenderThread' && !(out.render > ms)) out.render = ms;
  }
  return out;
}
