// The sizes every screen has to fit, for a walk that stands on that screen already: the smallest phone, the smallest phone with big text, a common phone with big text, unfolded.
// At each: the screen is still there (`there` finds one of its words, scrolled to when it is lower down), nothing on it reaches past a side, and a picture is kept to look at.
// (Compose says a cut word in full, so a cut is only seen on the picture.) The size and the text are always put back.
import path from 'node:path';
import { sh, sleep, dump, label, shot, drag } from './adbui.mjs';

export const SIZES = [['320', 720, 1280, 360, 1.0], ['320-big', 720, 1280, 360, 1.3], ['s22-big', 1080, 2340, 480, 1.3], ['open', 1812, 2176, 400, 1.0]];

/** What reaches past the left or right side. Rows that scroll sideways hold cards past the edge on purpose: what lies in one does not count. */
export function sideways(ui, w) {
  const rows = ui.filter((n) => n.scrollable && n.x2 - n.x1 > n.y2 - n.y1);
  const inRow = (n) => rows.some((r) => r !== n && n.cy >= r.y1 && n.cy <= r.y2);
  return ui.filter((n) => label(n) && (n.x1 < -1 || n.x2 > w + 1) && !inRow(n)).map((n) => `"${label(n).slice(0, 40)}" ${n.x1}-${n.x2} of ${w}`);
}

// at: where to swipe, from and to as parts of the height (a panel of its own scrolls only under the finger). before(n): what the page needs at that size first.
// x(n): how far across to swipe, where the page has two columns: on the line between them nothing scrolls (song info on an unfolded screen, 25 Dec)
// round: a button that must keep its shape: as wide as it is high, 44 dp or more (25 Dec: Search's Play was squashed at 320 dp, and gone with big text)
export async function fitsEverywhere({ name, there, check, shots, at = [0.7, 0.4], x = () => 0.5, before, round, most = 6 }) {
  try {
    for (const [n, w, h, dens, font] of SIZES) {
      sh(`wm size ${w}x${h}`, { quiet: true }); sh(`wm density ${dens}`, { quiet: true }); sh(`settings put system font_scale ${font}`, { quiet: true }); await sleep(4000); for (let i = 0; i < 5; i++) { sh('cmd statusbar collapse', { quiet: true }); await sleep(900); if (!(dump() ?? []).some((x) => /^(Do Not Disturb|Bluetooth)/.test(label(x)))) break; await sleep(1500); }   // (a shade a walk pulled open comes back with a new size, 26 Dec)
      const swipe = (from, to) => drag(w * x(n), h * from, w * x(n), h * to);
      if (before) await before(n); let ui = dump() ?? [], found = false; const past = new Set();
      for (let i = 0; i < most; i++) {
        sideways(ui, w).forEach((x) => past.add(x));
        if (i === 0) try { shot(path.join(shots, `size-${n}-${name}-top.png`)); } catch { }
        if ((found = ui.some((v) => there.test(label(v))))) break;
        swipe(...at); await sleep(1000); ui = dump() ?? [];
      }
      found ||= ui.some((x) => there.test(label(x)));   // (what the last swipe brought was never looked at: it said the word it then listed was not there, 25 Dec)
      try { shot(path.join(shots, `size-${n}-${name}.png`)); } catch { }
      check(`${n}: ${name} is there`, found, found ? '' : ui.map(label).filter(Boolean).slice(0, 14).join(' | '));
      if (round) { const b = ui.find((x) => round.test(label(x))), bw = b ? b.x2 - b.x1 : 0, bh = b ? b.y2 - b.y1 : 0; check(`${n}: ${name}, its button is whole`, bw >= 44 * dens / 160 - 2 && Math.abs(bw - bh) <= 4, `${bw} x ${bh}`); }
      check(`${n}: ${name}, nothing past a side`, !past.size, [...past].slice(0, 5).join(' | '));
    }
  } finally {
    sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); sh('settings put system font_scale 1.0', { quiet: true }); await sleep(3000);
  }
}
