// Made-up accounts and notes, in the same shapes as the Hub's own.
import { mountBrain } from '/brain3d.js';
const at = (m) => new Date(Date.now() - m * 60000).toISOString(), q = new URLSearchParams(location.search), calls = (window.calls = []);
const step = (m, kind, text) => ({ at: at(m), kind, text });
const accounts = [
  { id: 'a1', label: 'Account 1', state: 'working', item: '3x9', task: 'Web player: the queue opens from the cover', lastText: 'Tests pass', usage: { fiveHour: 41, weekly: 62, resetsAt: null }, waiting: [], lastActivity: at(1),
    helpers: [{ id: 'h1', name: 'Test runner', at: at(2), last: 'Browser tests, 14 of 20 done', done: false }, { id: 'h2', name: 'Picture checker', at: at(1), last: 'Comparing the queue on five screens', done: false }],
    feed: [step(9, 'read', 'Queue.razor and its styles'), step(7, 'edit', 'The queue now grows out of the cover'), step(5, 'run', 'dotnet test, 212 passed'), step(3, 'web', 'How view transitions work'), step(1, 'say', 'The queue opens from the cover now. Checking narrow screens.')] },
  { id: 'a2', label: 'Account 2', state: 'working', item: '3u7', task: 'Phone app: fixing the Search keyboard', lastText: null, usage: { fiveHour: 73, weekly: 35, resetsAt: null }, waiting: [], lastActivity: at(1),
    helpers: [{ id: 'h3', name: 'Emulator', at: at(1), last: 'Typing in Search on a small phone', done: false }, { id: 'h4', name: 'Lag finder', at: at(4), last: 'No slow frames left in the list', done: true }],
    feed: [step(8, 'read', 'SearchPage.kt'), step(6, 'edit', 'Keyboard stays open while results load'), step(4, 'run', 'Unit tests'), step(2, 'done', 'Search keyboard, first part')] },
  { id: 'a3', label: 'Account 3', state: 'limit', item: '3w4', task: 'Lossless upgrades at night', lastText: 'Pushed', usage: { fiveHour: 12, weekly: 100, resetsAt: at(-10), weekResetsAt: at(-3000) }, waiting: [], lastActivity: at(40),
    helpers: [{ id: 'h5', name: 'Sound checker', at: at(5), last: 'Checked 60 songs', done: true }], feed: [step(60, 'edit', 'A daily limit of 60 songs'), step(45, 'say', 'Pushed. I am at my limit.')] },
];
let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647), pickOf = (l) => l[Math.floor(r() * l.length)];
const TOPICS = ['Lyrics timing', 'Car mode', 'Radio stations', 'Search', 'Home page', 'Covers', 'Lossless', 'Playlists', 'Voice DJ', 'Widgets', 'Sleep timer', 'Theme colours', 'Queue', 'Downloads', 'Now Playing', 'Sound tests', 'Import'], WORDS = ['report', 'ideas', 'bugs', 'how it works', 'open points', 'numbers', 'first try'];
const notes = [], add = (path, title, first) => notes.push({ path, title, at: at(r() * 40000), size: 900, cut: false, links: [], first });
add('CLAUDE.md', 'How we work', 'The few rules that matter, and where everything is.'); add('docs/RULES-security.md', 'Security rules', 'Never commit secrets.'); add('docs/RULES-motion.md', 'Motion rules', 'Things open from what was tapped.');
for (let i = 0; i < 26; i++) add(`docs/HANDOFF-2026-${12 - Math.floor(i / 9)}-${String(28 - (i % 9) * 3).padStart(2, '0')}.md`, `Handoff ${28 - (i % 9) * 3} ${['December', 'November', 'October'][Math.floor(i / 9)]}`, 'What was done, what is left and what waits for an answer.');
for (let i = 0; i < 17; i++) add(`docs/PLAN-${TOPICS[i].toLowerCase().replace(/ /g, '-')}.md`, `Plan: ${TOPICS[i]}`, 'The steps, the order and how we know it works.');
for (let i = 0; i < 20; i++) add(`${i % 2 ? 'squad' : 'docs/waves'}/${['runner', 'hub', 'board', 'shots', 'team', 'log', 'now', 'claims', 'rules', 'usage'][i % 10]}-${i}.md`, `Squad: ${['runner', 'hub', 'board', 'screenshots', 'team', 'log', 'now', 'claims', 'rules', 'usage'][i % 10]}`, 'How the accounts share the work.');
for (let i = 0; i < 14; i++) add(`docs/notes/${TOPICS[i]}.md`, `My note: ${TOPICS[i]}`, 'Something to remember.');
while (notes.length < 140) { const t = pickOf(TOPICS), w = pickOf(WORDS), n = notes.length; add(`${pickOf(['docs/reports', 'docs', 'ipodsync/docs', 'android/docs', 'docs/research'])}/${t.toLowerCase().replace(/ /g, '-')}-${n}.md`, `${t}: ${w}`, `What we found out about ${t.toLowerCase()}.`); }
let links = 0; const tie = (a, b) => { if (a !== b && !a.links.includes(b.path) && !b.links.includes(a.path)) { a.links.push(b.path); links++; } };
for (const n of notes) { if (r() < 0.32) tie(n, notes[0]); const same = notes.filter((m) => m.path.split(/[-/]/)[1] === n.path.split(/[-/]/)[1]); if (r() < 0.8) tie(n, pickOf(same)); }
while (links < 250) tie(pickOf(notes), notes[Math.floor(r() ** 2.6 * notes.length)]);
if (q.get('many')) for (let i = 0; i < Number(q.get('many')); i++) { add(`docs/more/${i}.md`, `More ${i}`, ''); tie(notes.at(-1), pickOf(notes)); }

const lead = { at: at(1), helpers: [{ id: 'agent-1', name: 'Repair the phone walks', at: at(1), last: 'Two walks left', done: false }, { id: 'agent-2', name: 'Look at the release', at: at(4), last: 'All green', done: true }] };
const state = { accounts: q.has('empty') ? [] : accounts, ...(q.has('empty') ? {} : { lead }) }, api = { getState: () => state, getNotes: () => (q.has('empty') ? [] : notes), quality: q.has('q') ? Number(q.get('q')) : undefined };
for (const f of ['openNote', 'openAccount', 'openHelper', 'send']) api[f] = (...a) => calls.push([f, ...a]);
window.state = state; window.notes = notes;
window.brain = mountBrain(document.querySelector('#host'), api);
if (q.get('mode')) window.brain.setMode(q.get('mode'));
if (q.has('live')) setInterval(() => { const a = state.accounts[Math.floor(Math.random() * 2)]; a.feed = [...a.feed.slice(-9), step(0, pickOf(['read', 'edit', 'run', 'web', 'say']), `Step ${calls.length} ${Date.now() % 1000}`)]; window.brain.update(); }, 2500);
