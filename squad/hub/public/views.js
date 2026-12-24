// Three small pages and sheets: Screens (live pictures), Mockups, and the choice of page for a screenshot.
import { bySubject } from './links.js';
import { $, EASE, ago, btn, calm, day, el, icon, iconBtn, text } from './ui.js';

// ---------- Screens. A PC only sends pictures while this tab is open, visible and looking at it.
export function screens({ api, zoom, accounts, name, colour }) {
  let on = false, beat = null, since = 0, pcs = [], only = null, picKey = '', chipKey = '';
  const tiles = new Map(), chips = $('#pcs');
  const say = async (v) => { const r = await api('watch', { on: v, ...(only && { host: only }) }); if (r.screens) take(r.screens); };
  function watch() {
    const want = on && !document.hidden;
    if (want === !!beat) return;
    if (want) { since = Date.now(); say(true); beat = setInterval(() => say(true), 4000); } else { clearInterval(beat); beat = null; for (const t of tiles.values()) drop(t); say(false); }
    draw();
  }
  document.addEventListener('visibilitychange', watch);
  addEventListener('pagehide', () => { if (beat) fetch('/hub/api/watch', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Hub': '1' }, body: '{"on":false}' }).catch(() => {}); });
  const drop = (t) => { t.at = null; t.ok = false; t.img.removeAttribute('src'); };
  function make(p, k) {
    const label = k === 'pc' ? p.name : 'Phone emulator', t = { host: p.host, k, at: null, ok: false, h: el('h3', {}, label), img: el('img', { alt: `${label}, live`, hidden: true }), pill: el('span', { className: 'pill' }), none: el('p', {}, icon(k === 'pc' ? 'pc' : 'phone'), el('span', {})) }, key = `${p.host} ${k}`;
    t.b = el('button', { type: 'button', className: `screen ${k}`, disabled: true, onclick: () => { zoom(t.img.src, t.b, `${label}, live`); $('#big').dataset.live = key; } }, t.img, t.none);
    t.root = el('div', { className: 'tile' }, el('div', { className: 'top' }, t.h, t.pill), t.b); tiles.set(key, t); return t;
  }
  // Why there is no picture, in plain words.
  const why = (p, k) => (!p.on ? 'This PC is off, or its helper program has stopped.' : !p.share ? 'This PC is not set up to show its screen.' : k === 'pc' ? 'No picture is coming from this PC. Its screen may be locked or asleep.' : 'The emulator is not running right now. It starts by itself when somebody asks for a phone picture.');
  function draw() {
    const show = pcs.filter((p) => !only || p.host === only), keep = new Set(), key = JSON.stringify([only, pcs.map((p) => [p.host, p.name])]);
    if (key !== chipKey) { chipKey = key; chips.hidden = pcs.length < 2; chips.replaceChildren(...[[null, 'All PCs'], ...pcs.map((p) => [p.host, p.name])].map(([h, w]) => { const b = el('button', { type: 'button', onclick: () => { location.hash = h ? `screens/${encodeURIComponent(h)}` : 'screens'; } }, w); b.setAttribute('aria-pressed', String(h === only)); return b; })); }
    $('#nopcs').hidden = pcs.length > 0;
    for (const p of show) {
      let row = [...$('#tiles').children].find((x) => x.dataset.host === p.host); if (!row) { row = el('div', { className: 'pcrow' }); row.dataset.host = p.host; $('#tiles').append(row); }
      for (const k of p.phone ? ['pc', 'emulator'] : ['pc']) {
        const id = `${p.host} ${k}`, t = tiles.get(id) ?? make(p, k); keep.add(id); if (t.root.parentNode !== row) row.append(t.root); if (k === 'pc') text(t.h, p.name);
        const live = p.on && t.ok && !!t.at, wait = !live && p.on && p.share && Date.now() - since < 15000;
        text(t.pill, live ? 'Live' : wait ? 'Connecting' : p.on ? 'No picture' : 'Off'); t.pill.className = `pill ${live ? 'live2' : ''}`; t.b.disabled = !live; t.img.hidden = !live; t.none.hidden = live; text(t.none.lastChild, wait ? 'One moment' : why(p, k));
      }
    }
    for (const [id, t] of tiles) if (!keep.has(id)) { t.root.remove(); tiles.delete(id); }
    for (const r of [...$('#tiles').children]) if (!r.children.length) r.remove();
  }
  function take(v) {
    $('#sharing').hidden = !v.watched || on; pcs = v.pcs ?? [];
    if (!beat) return; draw();
    for (const p of pcs) for (const k of ['pc', 'emulator']) {
      const id = `${p.host} ${k}`, t = tiles.get(id); if (!t || p[k] === t.at) continue;
      if (!p[k]) { drop(t); continue; }
      const n = new Image(), src = `/hub/api/screen/${encodeURIComponent(p.host)}/${k}?v=${p[k]}`; t.at = p[k]; n.src = src; // swapped in once it is ready, so it never blinks
      n.decode().then(() => { if (!beat || !t.at || tiles.get(id) !== t) return; t.img.src = src; t.ok = true; const d = $('#big'); if (d.open && d.dataset.live === id) $('img', d).src = src; draw(); }, () => {});
    }
    draw();
  }
  function pics() {
    const list = accounts().flatMap((a) => Object.entries(a.shots ?? {}).map(([kind, s]) => ({ id: a.id, kind, at: s.at }))).sort((x, y) => y.at - x.at), key = JSON.stringify(list);
    if (key === picKey) return; picKey = key; $('#nopics').hidden = list.length > 0;
    $('#pics').replaceChildren(...list.map((p) => { const src = `/hub/api/shot/${p.id}/${p.kind}?v=${p.at}`, b = el('button', { type: 'button', className: p.kind, onclick: () => zoom(src, b, `${name(p.id)}: ${p.kind} screenshot`) }, el('img', { src, alt: '', loading: 'lazy' }), el('span', {}, el('b', {}, name(p.id)), ` ${p.kind === 'web' ? 'Web' : 'Phone'}, ${ago(new Date(p.at).toISOString())}`)); b.style.setProperty('--c', colour(p.id)); return b; }));
  }
  setInterval(() => { if (beat) draw(); }, 3000);
  return { show(v, host = null) { on = v; if (v) { $('#sharing').hidden = true; pics(); if (host !== only) { only = host; since = Date.now(); if (beat) say(true); draw(); } } watch(); }, take, fresh() { if (on) pics(); }, clear() { on = false; clearInterval(beat); beat = null; pcs = []; only = null; tiles.clear(); $('#tiles').replaceChildren(); picKey = chipKey = ''; } };
}

// ---------- Mockups. Each runs in a frame with no rights: it cannot see the Hub, its sign-in or the network.
const src = (f) => `/hub/api/mockup/${encodeURIComponent(f.id)}${f.part ?? ''}`, frame = (f, more = {}) => el('iframe', { sandbox: 'allow-scripts', referrerPolicy: 'no-referrer', title: f.title, ...more });
// A small live preview. It only runs while it is in view.
const seen = new WeakMap();
// It is made once the scrolling has passed it by, not while it flies past, and the last few stay: made and thrown away at every pass, the page stood still for up to
// most of a second on a phone (fresh eyes, 24 Dec).
const near = new Set(), kept = []; let later = 0;
const settle = () => { for (const p of near) if (!p.isConnected) near.delete(p); else if (!p.firstChild) { p.append(frame(seen.get(p), { src: src(seen.get(p)), tabIndex: -1, ariaHidden: 'true' })); kept.push(p); }
  for (let i = 0; i < kept.length && kept.length > 8;) { if (near.has(kept[i])) i++; else kept.splice(i, 1)[0].replaceChildren(); } };
const soon = () => { clearTimeout(later); later = setTimeout(settle, 160); };
const eye = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) near.add(e.target); else near.delete(e.target); soon(); }, { rootMargin: '120px' });
addEventListener('scroll', () => { if (near.size) soon(); }, { passive: true, capture: true }); // (capture: the row of options scrolls by itself)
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
    at = wanted = r.at; text($('#mcount'), r.files.length ? `${r.files.length} mockup${r.files.length === 1 ? '' : 's'}, newest first. Tap one to see it full size${r.old ? `. Older rounds and answered ones are left out` : ''}${r.left ? `. ${r.left} more only open in the repo` : ''}` : 'The mockups show up when their PC is on.');
    box.replaceChildren(...bySubject(r.files).map(({ subject, files }) => el('section', {}, el('h2', { className: 'section' }, subject, el('small', {}, `${files.length} ${subject === 'Other pages' ? `page${files.length === 1 ? '' : 's'}` : 'versions'}`)),
      el('div', { className: 'mocks' }, ...files.map((f, n) => el('button', { type: 'button', onclick: (e) => viewer(files.map((x) => ({ ...x, title: subject === 'Other pages' ? x.name : `${subject} ${x.name}` })), n, { from: e.currentTarget, link }) }, thumb(f), el('b', {}, f.name), el('small', { className: 'soft made' }, `Round ${f.round}${f.made ? `, ${day(f.made)}` : ''}`)))))));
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
