// The faults that are known and let through (baseline.txt), so --gate fails only on new ones. One line each: kind | what, numbers as # | why it is left.
// A fault is the same one on every page and at every size. --baseline adds what a run found (with the kind's reason); take a line out when its page is repaired.
import fs from 'node:fs';

export const WHY = {
  'small-target': 'under 44 px by design today: a bigger hit area is a change of look for the page’s own work',
  'cover-size': 'covers of two sizes in one box: needs a layout choice',
  'cover-shape': 'a cover that is not square: needs a layout choice',
  'cover-blurry': 'asks for the row picture where a large one is shown: needs the page’s own change',
  'text-token': 'a heading size of its own: needs a choice of look',
  'text-role': 'one role in two sizes: needs a choice of look',
  'text-clipped': 'words cut in this box: not yet repaired',
  'text-overlap': 'words over words: not yet repaired',
  'cut-off': 'ends in an ellipsis with a very long name: not yet repaired',
  'uneven-rows': 'uneven gaps: needs a layout choice',
  'uneven-gap': 'uneven gaps: needs a layout choice',
  unequal: 'buttons of two sizes: needs a layout choice',
  'spread-row': 'buttons spread wide: needs a layout choice',
  'small-cover': 'small main picture: needs a layout choice',
  'uneven-margin': 'uneven page margin: needs a layout choice',
};
// (a text size is known by its selector and size, not by its words: the same heading style on a new page is no new fault, another size is)
export const keyOf = (f) => `${f.kind} | ${(/^text-(token|role)$/.test(f.kind) ? f.detail.replace(/ "[^"]*"/, '') : f.detail.replace(/\d+(\.\d+)?/g, '#')).replace(/\|/g, '/')}`;

/** Is this fault known? A heading that grows with the window has every size between its two ends, so its line may name both: "h2.x is 24-34px". */
export function isKnown(known, f) {
  const key = keyOf(f); if (known.has(key)) return true;
  const m = f.kind === 'text-token' && key.match(/^(text-token \| .+ is )(\d+)(px,.*)$/); if (!m) return false;
  for (const k of known.keys()) { const r = k.startsWith(m[1]) && k.slice(m[1].length).match(/^(\d+)-(\d+)(px,.*)$/); if (r && r[3] === m[3] && +m[2] >= +r[1] && +m[2] <= +r[2]) return true; }
  return false;
}

/** baseline.txt -> Map(key -> why) */
export function readKnown(file) {
  const out = new Map(); if (!fs.existsSync(file)) return out;
  for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) { if (!l.trim() || l.startsWith('#')) continue; const [kind, what, why = ''] = l.split(' | '); out.set(`${kind} | ${what}`, why); }
  return out;
}
export function writeKnown(file, found, day = new Date().toISOString().slice(0, 10)) {
  const known = readKnown(file);
  for (const f of found) if (f.kind !== 'broke' && !isKnown(known, f)) known.set(keyOf(f), WHY[f.kind] ?? 'not yet repaired');
  fs.writeFileSync(file, `# fit.mjs --gate lets these through and nothing else (known on ${day}). Each line: kind | what (numbers as #) | why it is left. Repair the page, then take its line out.\n# Read by the Hub's numbers page.\n${[...known].map(([k, why]) => `${k} | ${why}`).sort().join('\n')}\n`);
  return known.size;
}
