// Three small pages and sheets: Screens (live pictures), Mockups, and the choice of page for a screenshot.
import { $, EASE, ago, btn, calm, el, icon, iconBtn, text } from './ui.js';

// ---------- Screens. The PC only sends pictures while this tab is open and visible.
const SCREENS = [['pc', 'The PC', 'pc', 'No PC is sharing its screen right now.'], ['emulator', 'Phone emulator', 'phone', 'The emulator is not running right now.']];
export function screens({ api, zoom, accounts, name, colour }) {
  let on = false, beat = null, since = 0, at = {}, picKey = '';
  const tiles = new Map(SCREENS.map(([k, label, pic, none]) => {
    const t = { img: el('img', { alt: `${label}, live`, hidden: true }), pill: el('span', { className: 'pill' }), none: el('p', {}, icon(pic), el('span', {})), label, words: none };
    t.b = el('button', { type: 'button', className: `screen ${k}`, disabled: true, onclick: () => { zoom(t.img.src, t.b, `${label}, live`); $('#big').dataset.live = k; } }, t.img, t.none);
    $('#tiles').append(el('div', { className: 'tile' }, el('div', { className: 'top' }, el('h3', {}, label), t.pill), t.b)); return [k, t];
  }));
  const say = async (v) => { const r = await api('watch', { on: v }); if (r.screens) take(r.screens); };
  function watch() {
    const want = on && !document.hidden;
    if (want === !!beat) return;
    if (want) { since = Date.now(); say(true); beat = setInterval(() => say(true), 4000); } else { clearInterval(beat); beat = null; at = {}; say(false); }
    draw();
  }
  document.addEventListener('visibilitychange', watch);
  addEventListener('pagehide', () => { if (beat) fetch('/hub/api/watch', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Hub': '1' }, body: '{"on":false}' }).catch(() => {}); });
  function draw() {
    for (const [k, t] of tiles) {
      const live = !!at[k], wait = !live && Date.now() - since < 15000;
      text(t.pill, live ? 'Live' : wait ? 'Connecting' : 'Nothing running'); t.pill.className = `pill ${live ? 'live2' : ''}`; t.b.disabled = !live; t.img.hidden = !live || !t.img.src; t.none.hidden = !t.img.hidden; text(t.none.lastChild, wait || live ? 'One moment' : t.words);
      if (!live) t.img.removeAttribute('src');
    }
  }
  function take(v) {
    $('#sharing').hidden = !v.watched || on;
    if (!beat) return;
    for (const [k, t] of tiles) {
      if (v[k] && v[k] !== at[k]) {
        const n = new Image(), src = `/hub/api/screen/${k}?v=${v[k]}`; n.src = src; // swapped in once it is ready, so it never blinks
        n.decode().then(() => { if (!beat || !at[k]) return; t.img.src = src; const d = $('#big'); if (d.open && d.dataset.live === k) $('img', d).src = src; draw(); }, () => {});
      }
      at[k] = v[k];
    }
    draw();
  }
  function pics() {
    const list = accounts().flatMap((a) => Object.entries(a.shots ?? {}).map(([kind, s]) => ({ id: a.id, kind, at: s.at }))).sort((x, y) => y.at - x.at), key = JSON.stringify(list);
    if (key === picKey) return; picKey = key; $('#nopics').hidden = list.length > 0;
    $('#pics').replaceChildren(...list.map((p) => { const src = `/hub/api/shot/${p.id}/${p.kind}?v=${p.at}`, b = el('button', { type: 'button', className: p.kind, onclick: () => zoom(src, b, `${name(p.id)}: ${p.kind} screenshot`) }, el('img', { src, alt: '', loading: 'lazy' }), el('span', {}, el('b', {}, name(p.id)), ` ${p.kind === 'web' ? 'Web' : 'Phone'}, ${ago(new Date(p.at).toISOString())}`)); b.style.setProperty('--c', colour(p.id)); return b; }));
  }
  setInterval(() => { if (beat) draw(); }, 3000);
  return { show(v) { on = v; if (v) { $('#sharing').hidden = true; pics(); } watch(); }, take, fresh() { if (on) pics(); }, clear() { on = false; clearInterval(beat); beat = null; at = {}; picKey = ''; } };
}

// ---------- Mockups. Each runs in a frame with no rights: it cannot see the Hub, its sign-in or the network.
const src = (f) => `/hub/api/mockup/${encodeURIComponent(f.id)}${f.part ?? ''}`, frame = (f, more = {}) => el('iframe', { sandbox: 'allow-scripts', referrerPolicy: 'no-referrer', title: f.title, ...more });
// A small live preview. It only runs while it is in view.
const seen = new WeakMap();
const eye = new IntersectionObserver((all) => { for (const e of all) { const f = seen.get(e.target); if (!e.isIntersecting) e.target.replaceChildren(); else if (!e.target.firstChild) e.target.append(frame(f, { src: src(f), tabIndex: -1, ariaHidden: 'true' })); } }, { rootMargin: '120px' });
const size = new ResizeObserver((all) => { for (const e of all) if (e.contentRect.width) e.target.style.setProperty('--z', e.contentRect.width / 1100); });
export function thumb(f) { const p = el('div', { className: 'thumb' }); seen.set(p, f); eye.observe(p); size.observe(p); return p; }

// Full size, with the ones before and after an arrow or a swipe away. foot(n) gives what stands below.
export function viewer(files, n, { from, link, foot } = {}) {
  const d = $('#mock'), narrow = $('.holder.narrow', d), f = files[n], go = (x) => viewer(files, (n + x + files.length) % files.length, { link, foot });
  const holder = el('div', { className: `holder ${narrow ? 'narrow' : ''}` }, f.id ? frame(f, { src: src(f) }) : el('p', { className: 'soft' }, 'No picture for this one yet.'));
  const top = el('div', { className: 'mtop' }, iconBtn('close', 'Close', () => d.close()), el('b', {}, f.title), el('div', { className: 'mkeys' }, el('button', { type: 'button', className: 'icon', 'aria-label': 'Phone size or full size', title: 'Phone size or full size', onclick: () => holder.classList.toggle('narrow') }, icon('phone')),
    files.length > 1 && iconBtn('back', 'The one before', () => go(-1)), files.length > 1 && iconBtn('back', 'The next one', () => go(1), 'flip'), link?.(f)));
  const low = foot && el('div', { className: 'mfoot' }, ...foot(n));
  for (const bar of [top, low]) if (bar) { let x = null; bar.addEventListener('pointerdown', (e) => { x = e.clientX; }); bar.addEventListener('pointerup', (e) => { if (x !== null && Math.abs(e.clientX - x) > 60 && files.length > 1) go(e.clientX < x ? 1 : -1); x = null; }); }
  d.replaceChildren(top, holder, ...(low ? [low] : [])); d.onkeydown = (e) => { if (files.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) go(e.key === 'ArrowRight' ? 1 : -1); }; d.onclose = () => d.replaceChildren();
  if (!d.open) d.showModal();
  if (from && !calm()) { const a = from.getBoundingClientRect(); d.animate([{ opacity: 0, transform: `translate(${a.left}px,${a.top}px) scale(${Math.max(0.1, a.width / innerWidth)})` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); }
}
export function mockups({ api, repo }) {
  let at = -1, shown = false, wanted = 0; const box = $('#mocks');
  const link = (f) => { const r = repo(); return r && el('a', { className: 'btn', href: `${r.url}/blob/${r.branch}/${f.path.split('/').map(encodeURIComponent).join('/')}`, target: '_blank', rel: 'noopener noreferrer' }, icon('globe'), 'In the repo'); };
  async function load() {
    const r = await api('mockups'); if (r.error) return text($('#mcount'), r.error);
    at = wanted = r.at; text($('#mcount'), r.files.length ? `${r.files.length} mockup${r.files.length === 1 ? '' : 's'}, newest first${r.left ? `. ${r.left} more only open in the repo` : ''}` : 'The mockups show up when their PC is on.');
    box.replaceChildren(...r.files.map((f, n) => el('button', { type: 'button', onclick: (e) => viewer(r.files, n, { from: e.currentTarget, link }) }, thumb(f), el('b', {}, f.title), el('small', {}, f.path))));
  }
  return { show(v) { shown = v; if (v && (at < 0 || at !== wanted)) load(); }, fresh(t) { wanted = t; if (shown && t !== at) load(); }, clear() { at = -1; box.replaceChildren(); $('#mock').close(); } };
}

// ---------- which page to take a picture of
const WEB = [['/', 'Home'], ['/search', 'Search'], ['/library', 'Library'], ['/songs', 'Songs'], ['/albums', 'Albums'], ['/artists', 'Artists'], ['/playlists', 'Playlists'], ['/radio', 'Radio'], ['/charts', 'Charts'], ['/recent', 'Recent'], ['/devices', 'Devices'], ['/settings', 'Settings']];
const PHONE = [['home', 'Home'], ['playing', 'Now Playing'], ['search', 'Search'], ['library', 'Library'], ['songs', 'Songs'], ['albums', 'Albums'], ['album', 'An album'], ['artists', 'Artists'], ['artist', 'An artist'], ['liked', 'Liked'], ['settings', 'Settings']];
export function shoot({ act }) {
  const d = $('#shoot'); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  return (a) => {
    const set = (kind, list) => el('div', { className: 'chips' }, ...list.map(([page, label]) => el('button', { type: 'button', onclick: () => { d.close(); act('shot', { account: a.id, kind, page }, kind === 'phone' ? 'On its way. The phone app takes a few minutes.' : 'Screenshot on its way.'); } }, label)));
    d.replaceChildren(el('div', { className: 'shead' }, el('h2', { className: 'section' }, 'Take a ', el('i', {}, 'picture')), iconBtn('close', 'Close', () => d.close(), 'plain')), el('p', { className: 'soft' }, `From ${a.label}'s own version of the app.`), el('p', { className: 'cap' }, 'Web'), set('web', WEB), el('p', { className: 'cap' }, 'Phone'), a.phone ? set('phone', PHONE) : el('p', { className: 'soft' }, 'The PC with the phone emulator is off right now.'));
    d.showModal();
  };
}
