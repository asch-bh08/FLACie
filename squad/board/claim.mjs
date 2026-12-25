// Who works on what: one line per account in docs/waves/NOW.md on the shared branch.
//   node claim.mjs claim <account> <item> "<area>" [--same-area-ok]    exit 0 = yours, 2 = someone else has it (or the same area)
//   node claim.mjs release <account>
//   node claim.mjs takeover <account> <from> <item>                    a handover: the line moves from one account to the other
//   node claim.mjs list [--json]
//   node claim.mjs freeze <account> "<the release>"                    the release stands still (4k4): a line of its own, that no claim touches
//   node claim.mjs open <account> "<what is out>" [--anyway]            and is open again (--anyway: the one who froze it is gone)
// Works from any worktree or clone, on any branch: the commit is built beside the checkout and pushed straight to the shared branch, so the push
// itself decides who was first. Nothing in the caller's worktree, index or branch changes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { waiting } from './task.mjs';
import { BRANCH, HERE, ID, Refused, clean, cli, gitIn, sleep } from './lib.mjs';

const NOW = 'docs/waves/NOW.md', CWD = path.resolve(process.env.SQUAD_WORKTREE || HERE), git = gitIn(CWD);
const ACCOUNT = /^[a-z0-9][a-z0-9_-]{0,30}$/i;

const STATE = /^(FREEZE|OPEN)\b/;
/** Who makes a release right now, or null. Also when it still stands as somebody's claim, as it did before 25 Dec: that one went with their next claim. */
export function frozen(text) {
  const l = text.split(/\r?\n/).find((x) => STATE.test(x)), m = /^FREEZE (\S+)/.exec(l ?? '');
  return l ? m?.[1].toLowerCase() ?? null : parse(text).find((r) => /^FREEZE\b/.test(r.area))?.who ?? null;
}
export function parse(text) {
  return text.split(/\r?\n/).map((line, i) => {
    if (!line.includes('|') || STATE.test(line) || /^\s*#/.test(line)) return null;
    const c = line.split('|').map((x) => x.trim());
    return { i, line, who: c[0].replace(/\s*\(.*$/, '').toLowerCase(), item: c[1] || '', area: c[2] || '', since: c.slice(3).join(' | '),
      items: [...new Set((c[1] || '').match(/\b\d[a-z]\d[a-z]?\b/g) || [])] };
  }).filter(Boolean);
}
const parts = (a) => a.toLowerCase().split(/[,+]| and /).map((x) => x.replace(/\(.*?\)/g, '').replace(/\\/g, '/').trim().replace(/^\.\/|\/+$/g, '')).filter(Boolean);
/** The part two areas share (the same words, or one folder inside the other), or null. */
export function sameArea(a, b) {
  for (const x of parts(a)) for (const y of parts(b)) if (x === y || x.startsWith(y + '/') || y.startsWith(x + '/')) return x;
  return null;
}
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `since ${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })} ${p(d.getHours())}:${p(d.getMinutes())}`; };

/** The new file text for one action, or a Refused. `null` = nothing to change. */
export function apply(text, a) {
  const rows = parse(text), lines = text.replace(/\s+$/, '').split(/\r?\n/), who = a.account.toLowerCase();
  const mine = rows.filter((r) => r.who === who), others = rows.filter((r) => r.who !== who);
  const put = (item, area, drop = []) => {
    const gone = new Set([...mine, ...drop].map((r) => r.i)), out = lines.filter((_, i) => !gone.has(i));
    if (out.at(-1)?.startsWith('#')) out.push('');
    return [...out, `${a.account} | ${item} | ${area} | ${stamp()}`, ''].join('\n');
  };
  if (a.action === 'release') { if (!mine.length) return null; const gone = new Set(mine.map((r) => r.i)); return lines.filter((_, i) => !gone.has(i)).join('\n') + '\n'; }
  if (a.action === 'claim') {
    const held = others.find((r) => r.items.includes(a.item)); if (held) throw new Refused(`TAKEN: ${a.item} is claimed by ${held.who}`, 2);
    const clash = others.map((r) => [r, sameArea(a.area, r.area)]).find((x) => x[1]);
    if (clash && !a.sameAreaOk) throw new Refused(`WARNING, SAME AREA: ${clash[0].who} is working on "${clash[1]}" (${clash[0].item}). Pick another item, or add --same-area-ok if you will not touch the same files`, 2);
    if (clash) console.error(`WARNING, SAME AREA as ${clash[0].who}: ${clash[1]}`);
    return put(a.item, a.area);
  }
  if (a.action === 'freeze' || a.action === 'open') {
    const by = frozen(text); if (by && by !== who && !a.anyway) throw new Refused(`FROZEN by ${by}: theirs to open (--anyway when that account is gone)`, 2);
    const say = a.action === 'freeze' ? `FREEZE ${a.account} ${stamp()}: ${a.area}. No app code on the shared branch until OPEN; commit to your own branch.` : `OPEN ${stamp()}: ${a.area}. Finished and tested work lands now.`;
    const rest = lines.filter((l) => !STATE.test(l)), at = rest.findIndex((l) => l && !l.startsWith('#')); rest.splice(at < 0 ? rest.length : at, 0, say); return rest.join('\n') + '\n';
  }
  // takeover
  const src = others.find((r) => r.who === a.from.toLowerCase() && r.items.includes(a.item));
  const third = others.find((r) => r !== src && r.items.includes(a.item)); if (third) throw new Refused(`TAKEN: ${a.item} is claimed by ${third.who}`, 2);
  if (!src) { if (mine.some((r) => r.items.includes(a.item))) return null; return put(a.item, `handed over from ${a.from}`); }
  if (src.items.length > 1) lines[src.i] = src.line.replace(new RegExp(`\\b${a.item}\\b`, 'g'), '').replace(/\(\s*,\s*/g, '(').replace(/,\s*(?=[,)|])/g, '').replace(/ {2,}/g, ' ');
  return put(a.item, src.area, src.items.length > 1 ? [] : [src]);
}

export async function change(a, tries = 12) {
  const ref = `refs/squad/now-${process.pid}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-claim-')), env = { GIT_INDEX_FILE: path.join(dir, 'index') };
  if (!git(['config', 'user.email'], { must: false }).out.trim()) for (const k of ['AUTHOR', 'COMMITTER']) { env[`GIT_${k}_NAME`] = 'squad'; env[`GIT_${k}_EMAIL`] = 'squad@localhost'; }
  try {
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(150 + Math.random() * 400 * i);
      git(['fetch', '-q', '--no-write-fetch-head', 'origin', `+refs/heads/${BRANCH}:${ref}`]);
      const base = git(['rev-parse', ref]).out.trim(), next = apply(git(['show', `${base}:${NOW}`]).out, a);
      if (next === null) return false;
      const blob = git(['hash-object', '-w', '--stdin'], { input: next }).out.trim();
      git(['read-tree', base], { env }); git(['update-index', '--cacheinfo', `100644,${blob},${NOW}`], { env });
      const tree = git(['write-tree'], { env }).out.trim();
      const sha = git(['commit-tree', tree, '-p', base, '-m', `NOW: ${a.account} ${a.action}${a.item ? ` ${a.item}` : ''}`], { env }).out.trim();
      const p = git(['push', '-q', 'origin', `${sha}:refs/heads/${BRANCH}`], { must: false });
      if (p.ok) return true;
      if (!/rejected|fetch first|non-fast-forward|cannot lock ref|failed to update ref|incorrect old value/i.test(p.err)) throw new Refused(`push failed: ${p.err.trim().slice(-300)}`);
    }
    throw new Refused('the shared branch is too busy, try again');
  } finally { git(['update-ref', '-d', ref], { must: false }); fs.rmSync(dir, { recursive: true, force: true }); }
}
export function now() {
  const ref = `refs/squad/now-${process.pid}`;
  try { git(['fetch', '-q', '--no-write-fetch-head', 'origin', `+refs/heads/${BRANCH}:${ref}`]); return git(['show', `${ref}:${NOW}`]).out; } finally { git(['update-ref', '-d', ref], { must: false }); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const flags = process.argv.slice(2).filter((x) => x.startsWith('--')), [action, account, ...rest] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  if (action === 'list') {
    const text = now(), rows = parse(text), state = text.split(/\r?\n/).find((l) => STATE.test(l));
    if (state && !flags.includes('--json')) console.log(state);
    console.log(flags.includes('--json') ? JSON.stringify(rows.map(({ who, item, items, area, since }) => ({ who, item, items, area, since }))) : rows.map((r) => r.line).join('\n') || 'nobody has claimed anything');
    return 0;
  }
  if (!['claim', 'release', 'takeover', 'freeze', 'open'].includes(action)) throw new Refused('use: claim <account> <item> "<area>" | release <account> | takeover <account> <from> <item> | freeze <account> "<the release>" | open <account> "<what is out>" | list');
  if (!ACCOUNT.test(account || '')) throw new Refused('bad account name');
  const a = { action, account, sameAreaOk: flags.includes('--same-area-ok'), anyway: flags.includes('--anyway') };
  if (action === 'freeze' || action === 'open') { a.area = clean(rest.join(' '), 200).replace(/[|#]/g, '/').replace(/\.$/, ''); await change(a); console.log(action === 'freeze' ? `FROZEN by ${account}` : 'OPEN'); return 0; }
  if (action === 'claim') { a.item = rest[0]; a.area = clean(rest.slice(1).join(' '), 200).replace(/[|#]/g, '/'); }
  if (action === 'takeover') { [a.from, a.item] = rest; if (!ACCOUNT.test(a.from || '')) throw new Refused('bad account name'); }
  if (action !== 'release' && !ID.test(a.item || '')) throw new Refused('bad item id');
  // the phone keeps up: with three phone halves waiting, the PC with the emulator takes one of those first (3y9)
  if (action === 'claim' && process.env.SQUAD_MAIN) {
    const held = new Set(parse(now()).flatMap((r) => r.items)), late = waiting(CWD).filter((w) => !held.has(w.id));
    if (late.length >= 3 && !late.some((w) => w.id === a.item)) throw new Refused(`PHONE FIRST: ${late.map((w) => w.id).join(', ')} are finished on the web but not on the phone. Take one of those.`, 2);
  }
  const did = await change(a);
  console.log(action === 'release' ? (did ? `RELEASED ${account}` : `${account} had no claim`) : `${action === 'claim' ? 'CLAIMED' : 'TAKEN OVER'} ${a.item} ${account}`);
  return 0;
});
