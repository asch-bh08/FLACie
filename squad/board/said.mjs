// What the owner said, to every account (4c2). It goes to the Hub and from there to every PC, never into the public repo.
//   node said.mjs list                              the newest, whoever it was said to: read it before each item
//   node said.mjs add <board id|-> "<words>" ["<what it means>"] ["<pages it changes: album playlist web:home phone:home>"]     the owner told YOU something in your own chat: pass it on first, then do it
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ID, Refused, cli } from './lib.mjs';

const STATE = () => process.env.SQUAD_STATE || path.join(process.env.SQUAD_SHOT_DIR || '.', '..', '..');
/** The newest things said, as lines. [] when this PC has none yet. */
export function said(most = 12, dir = STATE()) {
  let l = []; try { l = JSON.parse(fs.readFileSync(path.join(dir, 'said.json'), 'utf8')); } catch { return []; }
  return l.slice(-most).map((x) => `${new Date(x.at).toISOString().slice(5, 16).replace('T', ' ')} ${x.item ?? '-'} (${x.where}${x.to ? `, to ${x.to}` : ''}): ${x.means || x.text}${x.means ? ` | in the owner's words: ${x.text}` : ''}`.replace(/\s+/g, ' '));
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const [cmd, item, text, means = '', pages = ''] = process.argv.slice(2);
  if (cmd === 'list') { const l = said(40); console.log(l.length ? l.join('\n') : 'nothing here yet'); return 0; }
  if (cmd !== 'add' || !(item === '-' || ID.test(item ?? '')) || !text?.trim()) throw new Refused('use: said.mjs list | add <board id|-> "<words>" ["<what it means>"]');
  const body = JSON.stringify({ item: item === '-' ? null : item, text, means, ...(pages.trim() && { pages: pages.trim().toLowerCase().split(/[\s,]+/) }), account: process.env.SQUAD_ACCOUNT ?? null });
  if (process.env.SQUAD_RUNNER_CONFIG) { // outside the chats: straight to the Hub
    const c = JSON.parse(fs.readFileSync(process.env.SQUAD_RUNNER_CONFIG, 'utf8')), r = await fetch(`${c.hub}/agent/said`, { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(15000), headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' } });
    if (!r.ok) throw new Refused(`the Hub says ${r.status}`); console.log('on the Hub, on its way to every account'); return 0;
  }
  if (!process.env.SQUAD_SHOT_DIR) throw new Refused('no runner here to send it');
  const d = path.join(STATE(), 'said-out'), f = path.join(d, `${Date.now()}-${randomUUID()}.json`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(`${f}.part`, body); fs.renameSync(`${f}.part`, f);
  console.log('on its way to the Hub and every account'); return 0;
});
