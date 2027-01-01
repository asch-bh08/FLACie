// What the phone's round before a release calls red (4u2): a button that answers later than on the last release (presses-android.mjs), and radio that stops or
// loses its cover or its name (radio-drops-android.mjs --part hour). Only the judging, so each can be shown going red without a phone: round-judge.test.mjs.
import { frames } from './feel.mjs';

/** A button without a frame of its own counts as this many ms, as on the web (press-diff.mjs). */
export const NEVER = 1600;
/** One press, from what Android wrote down on its own clock: `dumpsys input` (when the finger came down) and the app's frames. [lit]: ms to the first new picture.
 *  [there]: ms to the last one of that movement (a pause of 250 ms ends it). null = the press was not in the log; moving = pictures came all the time already. */
export function pressed(input, stats) {
  const downs = [...input.matchAll(/eventTime=(\d+)(?:ns)?,[^\n]*?action=DOWN/g)].map((m) => Number(m[1]) / 1e6); if (!downs.length) return null;
  const at = Math.max(...downs), all = frames(stats); if (all.filter((f) => f.done < at && f.done > at - 400).length > 2) return { moving: true };
  const after = all.filter((f) => f.due > at - 17 && f.done > at).sort((a, b) => a.done - b.done); if (!after.length || after[0].done - at > NEVER) return { lit: NEVER, there: NEVER };
  let end = after[0].done; for (const f of after) { if (f.due - end > 250) break; end = Math.max(end, f.done); }
  return { lit: Math.round(after[0].done - at), there: Math.round(end - at) };
}
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
/** Slower: the middle press is half as long again AND [MORE] ms later, and no press of today was as quick as the slowest of the release. Fewer than three readings of a build say nothing. */
export const MORE = { lit: 80, there: 200 };
export function slowerPresses(old, now) {
  const out = []; let both = 0;
  for (const [name, n] of now) {
    const o = old.get(name); if (!o || o.length < 3 || n.length < 3) continue; both++;
    for (const k of ['lit', 'there']) {
      const a = o.map((x) => x[k]), b = n.map((x) => x[k]), was = mid(a), is = mid(b);
      if (is > was * 1.5 && is > was + MORE[k] && Math.min(...b) > Math.max(...a)) { out.push({ name, what: k, was, is }); break; }
    }
  }
  return { both, out: out.sort((x, y) => (y.is - y.was) - (x.is - x.was)) };
}

/** Radio, as the web's radio-listen.mjs --gate judges it. A stop: over 2 s without sound (5 s on the way into or out of the adverts, where another player takes over). Lost: a
 *  name or cover that stays away for over 10 s while its song has been on for [LATE] ms: the phone plays some way behind the station.
 *  changes: [ms, player state], 3 = playing; looks: { t, d: the player's words, cover: true, false or null = not looked }; said(ms): the title the station names then, null = adverts. */
export const STOP = 2000, TURN = 5000, AWAY = 10_000, LATE = 30_000;
export function judgeRadio({ changes, from, to, looks, said }) {
  const bad = [], secs = (t) => ((t - from) / 1000).toFixed(0); let quiet = 0, was = 0;
  const turn = (t) => { for (let k = 0; k <= LATE; k += 1000) if ((said(t - k) === null) !== (said(t) === null)) return true; return false; };
  for (const [t, s] of changes.filter((c) => c[0] < from)) was = s;
  let at = from; for (const [t, s] of [...changes.filter((c) => c[0] >= from && c[0] < to), [to, 0]]) {
    if (was !== 3) { quiet += t - at; if (t - at > (turn(at) ? TURN : STOP)) bad.push(`stopped at ${secs(at)} s for ${((t - at) / 1000).toFixed(1)} s`); } at = t; was = s;
  }
  const steady = (t) => { const x = said(t); return x !== null && said(t - LATE) === x ? x : null; };
  const seen = { name: 0, cover: 0 };
  for (const k of ['name', 'cover']) {
    let gone = 0, told = false, song = null;
    for (const l of looks) {
      const x = steady(l.t), ok = k === 'cover' ? l.cover : l.d == null ? null : l.d.split(',')[0].trim() === x;
      if (x === null || x !== song) { gone = 0; told = false; song = x; } if (x === null || ok === null) { continue; }
      seen[k]++; if (ok) { gone = 0; told = false; continue; }
      gone ||= l.t; if (!told && l.t - gone > AWAY) { told = true; bad.push(`the ${k} of ${x} away from ${secs(gone)} s on${k === 'name' ? ` ("${l.d}")` : ''}`); }
    }
    if (!seen[k]) bad.push(`the ${k} was never looked at`);
  }
  return { bad, quiet, seen };
}
