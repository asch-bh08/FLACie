// Tools: start a check or a picture of the app from here and see how it goes (4h1). The list is fixed; nothing here releases or deploys.
import { $, ago, btn, el, icon, title } from './ui.js';

/** What a job is doing, in words. */
export const says = (j) => j.state === 'sent' ? (j.tool === 'picture' ? 'Taking it, up to a few minutes' : 'Starting') : j.state === 'going' ? (j.busy ? 'Running' : 'Waiting for a free machine') : j.state === 'done' ? (j.tool === 'picture' ? 'Taken' : 'Passed') : j.failed?.length ? `${j.failed.length}${j.failed.length === 12 ? ' or more' : ''} failed` : 'Did not work';
export const took = (j) => { const m = Math.round(((j.end ?? Date.now()) - j.at) / 60000); return m < 1 ? 'under a minute' : `${m} min`; };
export function tools({ act, api, repo }) {
  const root = $('#tools'), pick = { page: '/', size: 'phone', walk: 'smoke' }, urls = new Map(); let on = false, d = null, key = '';
  const choose = (what, name, all) => el('label', { className: 'tpick' }, el('span', {}, name), el('select', { onchange: (e) => { pick[what] = e.target.value; } }, ...Object.entries(all).map(([v, t]) => el('option', { value: v, selected: pick[what] === v }, t))));
  const busy = (t) => d.jobs.some((j) => j.tool === t && ['sent', 'going'].includes(j.state));
  function card(t, ic, name, about, label, ...more) {
    const go = btn(ic, busy(t) ? 'One is still going' : label, async () => { go.disabled = true; if (!await act('tool', { tool: t, ...(t === 'walk' ? { walk: pick.walk } : t === 'picture' ? { page: pick.page, size: pick.size } : {}) }, 'Started.')) go.disabled = false; }); go.disabled = !d.on || busy(t);
    return el('article', { className: 'tcard' }, el('h3', {}, name), el('p', { className: 'soft' }, about), ...more, go);
  }
  // pictures need the sign-in, so they are fetched and kept while the page is open
  async function photo(j, img) { if (!urls.has(j.id)) { const r = await fetch(`/hub/api/tool-pic/${j.id}`).catch(() => null); if (!r?.ok) return; if (!urls.has(j.id)) urls.set(j.id, URL.createObjectURL(await r.blob())); } img.src = urls.get(j.id); }
  function job(j) {
    const img = j.pic && el('img', { alt: `${j.name}, the newest shared code`, loading: 'lazy' }); if (img) photo(j, img); const link = repo();
    return el('li', { className: j.state }, el('div', {}, el('b', {}, j.name), el('span', { className: 'pill' }, says(j))),
      el('p', { className: 'soft' }, [ago(new Date(j.at).toISOString()), ['done', 'failed'].includes(j.state) ? `took ${took(j)}` : null, j.code && `code ${j.code}`].filter(Boolean).join(', ')),
      j.out && el('p', {}, j.out), j.failed?.length > 0 && el('details', {}, el('summary', {}, el('span', {}, 'What failed'), icon('chevron-down')), el('ul', {}, ...j.failed.map((f) => el('li', {}, f)))), img,
      j.run && /^https:\/\//.test(link ?? '') && el('a', { className: 'btn', href: `${link}/actions/runs/${j.run}`, target: '_blank', rel: 'noopener noreferrer' }, icon('globe'), 'See it at GitHub'));
  }
  function draw() {
    if (!on) return; const k = JSON.stringify(d); if (k === key) return; key = k; if (!d) return root.replaceChildren(el('p', { className: 'empty' }, 'The tools show up in a moment.'));
    for (const [id, u] of urls) if (!d.jobs.some((j) => j.id === id)) { URL.revokeObjectURL(u); urls.delete(id); }
    const h = el('h2', { className: 'display' }), l = el('h2', { className: 'section' }); title(h, 'Check the app'); title(l, 'Started here');
    root.replaceChildren(el('div', { className: 'lsum' }, h, el('p', { className: 'soft' }, d.on ? 'Always on the newest shared code. Nothing here changes the live website or the beta.' : 'The PC that does this is off.')),
      el('div', { className: 'tcards' },
        card('picture', 'image', 'Picture of a page', 'The website at any size, with a made-up library.', 'Take it', el('div', { className: 'tpicks' }, choose('page', 'Page', d.pages), choose('size', 'Size', d.sizes))),
        card('sizes', 'swap', 'Every page at every size', 'Finds anything cut off or overlapping, from the smallest phone to a big screen. Up to an hour.', 'Check the sizes'),
        card('tests', 'check', 'All tests', 'Website, server and phone. 25 to 50 minutes.', 'Run the tests'),
        card('walk', 'play', 'Phone walk', 'A pretend phone goes through one part of the app. About 20 minutes.', 'Start the walk', el('div', { className: 'tpicks' }, choose('walk', 'Part', d.walks)))),
      l, d.jobs.length ? el('ul', { className: 'tjobs' }, ...d.jobs.map(job)) : el('p', { className: 'empty' }, 'Nothing yet. What you start shows here with how it went.'));
  }
  return { show(v) { on = v; draw(); }, take(v) { d = v; draw(); }, clear() { d = null; key = ''; for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); root.replaceChildren(); } };
}
