// ==== Motion (owner, overhaul 10 Nov: "peak 2026" motion everywhere). The styles are in design-j-motion.css; this does the parts CSS cannot:
//  - a page change cross-fades (the browser's view transitions), and an album card's cover flies into the album page's header;
//  - Now Playing opens with the pressed cover (a row's, a card's, the player bar's) flying into the big cover, and closes with it flying back;
//  - menus and pop-ups spring open from the button that opened them and fade out when they close;
//  - the chosen pill in tabs and segmented buttons slides to the new choice;
//  - rows that move, appear or go (Up next, playlists, favourites) glide to their new place instead of jumping;
//  - the play / pause and heart icons pop as they change;
//  - Retro's scenes, looks and models cross-fade with a slide.
// Settings → Animations off (:root.pref-calm) or a computer asking for less motion: none of it runs, everything is instant.
// Speed: only transform and opacity move; positions are all read first and then all written (no back-and-forth that makes the browser lay out twice).
(() => {
  const root = document.documentElement;
  const reduce = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const on = () => !root.classList.contains("pref-calm") && !reduce.matches;
  const vtOK = () => typeof document.startViewTransition === "function" && on();
  const spring = "cubic-bezier(.34, 1.4, .64, 1)", ease = "cubic-bezier(.2, .8, .2, 1)";
  // the everyday times come from design/tokens.json "motion", through kit.css (3r6)
  const time = (n, or) => parseFloat(getComputedStyle(root).getPropertyValue(n)) || or;
  // flacieMotion.runs counts the view transitions started (the tests read it); .active is true while one runs
  const M = window.flacieMotion = { runs: 0, last: null, active: false, on };

  // ---- small helpers ----
  const named = new Set();
  const name = (el, n) => { if (!el) return; el.style.viewTransitionName = n; named.add(el); };
  const unname = el => { if (!el) return; el.style.viewTransitionName = ""; named.delete(el); };
  const visible = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight; };
  // resolves when test() is true (checked on each change to the page), or after ms
  const until = (test, ms) => new Promise(res => {
    if (test()) return res(true);
    const mo = new MutationObserver(() => { if (test()) end(true); });
    const end = v => { mo.disconnect(); clearTimeout(t); res(v); };
    mo.observe(document.body, { childList: true, subtree: true, attributes: true });
    const t = setTimeout(() => end(test()), ms);
  });
  // watches an area from now on; the function it gives resolves once the area has changed and then stayed still for `quiet` ms; if nothing has changed
  // within `first` ms of asking, or after `max` ms, it resolves anyway. Only what comes and goes counts, not an attribute (a cover that has loaded).
  // It watches from the press: the new page is often in before the browser has taken its picture of the old one, and was then waited for in vain (3y8)
  const watch = (el, quiet) => {
    let at = 0, qt = 0, done = null;
    const mo = new MutationObserver(() => { at = performance.now(); if (done) { clearTimeout(qt); qt = setTimeout(done, quiet); } });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    const drop = setTimeout(() => { if (!done) mo.disconnect(); }, 3000);   // (never asked: the browser took no picture)
    return (first, max) => new Promise(res => {
      let cap = 0;
      done = () => { mo.disconnect(); clearTimeout(drop); clearTimeout(qt); clearTimeout(cap); res(); };
      const since = performance.now() - at;
      if (at && since >= quiet) return done();
      qt = setTimeout(done, at ? quiet - since : first); cap = setTimeout(done, max);
    });
  };

  // a view transition of one kind; the class vt-<kind> on <html> lets the styles name the parts that take part, only while it runs
  const run = (kind, update) => {
    if (!vtOK()) return null;
    root.classList.add("vt-" + kind);
    let vt;
    try { vt = document.startViewTransition(update); } catch { root.classList.remove("vt-" + kind); return null; }
    M.runs++; M.last = kind; M.active = true; M.vt = vt;
    const clean = () => {
      if (M.vt === vt) M.vt = null;
      root.classList.remove("vt-" + kind, "vt-slide", "vt-left");
      for (const el of [...named]) unname(el);
      M.active = false;
    };
    vt.finished.then(clean, clean);
    vt.ready.catch(() => { }); vt.updateCallbackDone.catch(() => { });
    return vt;
  };

  // ---- a page opening (owner, 10 Dec night: "…"): its parts arrive one after another, the header first,
  // then its sections, then the cards of a grid and the rows of a list each a moment after the last, rising and growing from a little small into place
  // with a soft spring (as app icons fly into their grid). Only what is on screen moves; the 24th item on is in with the last, and the whole flow is
  // over within ~350 ms of waiting. Each is one Web Animation filling 'backwards' only, so nothing keeps a transform afterwards. The older CSS
  // entrances of the same things (page-in, j-in, rise, flow-in, m-rise...) are stopped on those elements so the two do not play on top of each other.
  // Home has its own (design-j-motion.css); Retro moves its own parts.
  const COLL = ".grid, .tracks, .row-scroll, .lib-tiles, .dv-list, .pl-grid, .mood-chips, .subnav, .home-plgrid, .imp-dl-list, .pe-list";
  const ENTER = /^(page-in|j-in|j-row|rise|flow-in|m-rise|m-fade|a-rise|a-slide|fade-in|home-pick-in|m-row-in|j-rise)$/;
  const quiet = el => { for (const a of el.getAnimations()) if (a.animationName && ENTER.test(a.animationName)) a.cancel(); };
  // the parts: a spring that rises a touch past its place (never grows past its size: a full-width part a touch wider would widen a phone's page)
  const PART = [{ opacity: 0, transform: "translateY(18px) scale(.97)" }, { opacity: 1, transform: "translateY(-2px) scale(1)", offset: .6 }, { opacity: 1, transform: "none" }];
  // the cards and rows: from small into focus, landing a touch big and settling
  const ITEM = [{ opacity: 0, transform: "translateY(10px) scale(.86)" }, { opacity: 1, transform: "scale(1.018)", offset: .6 }, { opacity: 1, transform: "none" }];
  let arriveAt = 0;
  M.arrivals = 0; M.units = [];
  // [gone]: how long ago (ms) this same page began to arrive: its new copy goes on from there
  const choreo = (gone = 0, opening = false) => {
    arriveAt = 0;
    if (!on()) return;
    const main = document.querySelector("main.content");
    if (!main || retro(location.pathname) || main.querySelector(":scope > .home-hero, :scope > .home")) return;
    if (gone) for (const a of main.getAnimations({ subtree: true })) if (a.animationName && ENTER.test(a.animationName)) a.cancel();
    if (gone && !opening && landed) return;
    if (landed = !!M.land?.(main)) { M.arrivals++; return; }   // (a page with a big cover: moves.js lands its name, buttons and songs)
    // (a part never goes fainter than the page already was: it only moves the rest of the way in)
    const as = frames => drawn ? [{ ...frames[0], opacity: drawn }, ...frames.slice(1)] : frames;
    const units = [], walked = [], at1 = [];
    const walk = (el, depth) => {
      const kids = [...el.children].filter(c => !c.matches("script, style, template, link, .m-ghost, .m-pill"));
      for (const c of kids) {
        if (c.matches("[data-at-once]")) { at1.push(c); continue; }   // (what the page is for, whole in the server's first answer: drawn at once, Radio's dial, 25 Dec)
        if (c.matches(COLL)) { walked.push(c); for (const k of [...c.children].slice(0, 60)) if (!k.matches(".virtual > :not(.track)")) units.push([k, 1]); continue; }   // (not the room above and below a long list: 870,000 px tall, a touch bigger is a screen further, 3y8)
        // into a wrapper that holds a grid or a list, or a page that is one wrapper round all its parts (Settings, Library, Devices)
        if (depth < 3 && c.childElementCount > 1 && !c.matches("header, form, .detail-head, .pl-hero, .panel, .x-bar, nav") && (kids.length === 1 || c.querySelector(COLL))) { walked.push(c); walk(c, depth + 1); continue; }
        units.push([c, 0]);
      }
    };
    walk(main, 0);
    // reads first: what is on screen
    // (a part holding the cover that flies in from the card pressed is left still: the flight lands on it)
    const H = innerHeight, shown = units.filter(([el]) => { if (named.size && [...named].some(n => el.contains(n))) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H; });
    if (!shown.length) return;
    // then writes
    for (const el of [...main.children, ...walked, ...at1]) quiet(el);
    let t = 0; const ms = time("--m-page", 300);
    for (const [el, item] of shown) {
      quiet(el);
      const len = ms + Math.min(t, 350); if (gone >= len) { t += item ? 18 : 60; continue; }
      const a = el.animate(M.dir && item ? [{ transform: `translateX(${M.dir * Math.min(innerWidth * .5, 90 + t * 1.6)}px)` }, { transform: "none" }] : as(item ? ITEM : PART), { duration: ms, delay: Math.min(t, 350), easing: ease, fill: "backwards" });
      a.id = "m-in";
      if (gone) a.currentTime = gone;
      t += item ? 18 : 60;
    }
    if (!gone || opening) M.arrivals++; M.units = shown.map(([el]) => el);
  };
  // the first page of a visit: it arrives as the server drew it, and when Blazor puts it in afresh a moment later the arrival goes on from where it was
  // (it began again: a page already there went away and came back half a second later, 22 Dec, 3g1). A page that was still empty arrives then.
  let firstUntil = performance.now() + 15000, firstAt = 0, firstText = 0, landed = false, drawn = 0;
  const textOf = () => document.querySelector("main.content")?.textContent.trim().length ?? 0;
  // On a slow line this script comes after the page has been drawn: all of it then went away again and came back part by part, up to 0.65 s later (4u1, 28 Dec).
  // So the arrival counts from when the page was first seen; one that has stood there whole by then is left as it is
  const first = () => {
    if (!firstUntil || firstAt || !(firstText = textOf())) return;
    // (the browser tells of its first drawing a moment late: the page's own fade, which begins with that drawing, says it too)
    const now = performance.now(), top = document.querySelector("main.content > *"), fade = top?.getAnimations().find(a => ENTER.test(a.animationName || ""))?.currentTime || 0;
    const gone = Math.max(now - (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? now), fade);
    firstAt = now - gone; if (gone >= time("--m-page", 300)) { landed = true; return; }
    drawn = gone && top ? +getComputedStyle(top).opacity : 0; choreo(gone, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", first); else first();

  // ---- pages kept as they were left (4l1, 25 Dec): every tap goes to the server and back before anything new can be drawn, 0.2 to 1.6 s on a phone away
  // from home. A page left is kept here as it stood; gone to again (a tab, Back) that copy is there in the next frame, moves in as a page always does, and
  // the live one takes its place, without a motion of its own, once it has come and stands still. A link in the copy works; a button pressed in it is
  // pressed on the live page as soon as that is there. Kept in memory only, and gone with the page.
  const KEEP = 14, OLD = 30 * 60e3, BIG = 7000, pages = new Map();
  const live = () => document.querySelector("main.content:not(.kept-page)"), at = () => location.pathname + location.search;
  let shown = null, url = at(), high = scrollY;   // url: the whole address (a search is a page of its own to come back to); high: how far down that page is
  addEventListener("scroll", () => { if (at() === url) high = scrollY; }, { passive: true });
  const tint = (f, card) => window.flacie?.npAccent?.(f.querySelector(".detail-head"), card.src.split("?")[0]);
  // (the copy of a big page takes 40 ms on a PC, more on a phone, and was made before the press had gone to the server: now right after it. Nothing can have
  // come back by then, and it is there in any case before the new page is put in)
  let owed = null;
  const keepSoon = url => { keepNow(); const y = high; owed = () => keep(url, y); setTimeout(keepNow, 0); };
  const keepNow = () => { const k = owed; owed = null; k?.(); };
  const keep = (url, y) => {
    const m = live(); if (shown || !m || retro(url)) return; model(m, url);
    const n = m.getElementsByTagName("*").length;
    // (not a page that is still empty, has gone wrong, or is so big that a copy would be felt; nor one with a form half filled in)
    if (n < 12 || n > BIG || m.querySelector("[data-testid=page-problem], [aria-busy=true].page-wait, canvas, video, iframe, input[type=password], .menu")) { pages.delete(url); return; }
    const c = m.cloneNode(true), h = m.offsetHeight; c.classList.add("kept-page"); c.removeAttribute("id");
    for (const e of c.querySelectorAll("[id], .m-ghost, .m-pill")) if (e.id) e.removeAttribute("id"); else e.remove();
    for (const e of [c, ...c.getElementsByTagName("*")]) for (const a of e.getAttributeNames()) if (a.startsWith("_bl_")) e.removeAttribute(a);
    pages.delete(url); pages.set(url, { copy: c, h, y, when: Date.now() }); if (pages.size > KEEP) pages.delete(pages.keys().next().value);
  };
  // ---- a page not seen before (4l1, 26 Dec): an album or artist pressed on a slow line stood still for 0.2 to 0.3 s. Its frame is there first: the head of the
  // last such page (kept on this device without anything that was in it), with the cover and the name of the card pressed. The rest fills in below it
  const KIND = /^\/(album|artist)\//, MODEL = "flacie.frame.", build = () => [...document.querySelectorAll("script[src]")].map(e => e.getAttribute("src")).find(u => /(^|\/)(page|flacie)\.[^/]*js/.test(u)) || "";   // (its name changes with every version)
  const model = (m, url) => {
    const kind = KIND.exec(url)?.[1], head = kind && m.querySelector(":scope > .detail-head"); if (!head?.querySelector("h1") || !head.querySelector(".cover img")) return;
    const box = document.createElement("div"), band = m.querySelector(":scope > .pg-band"); if (band) box.append(band.cloneNode(true)); box.append(head.cloneNode(true));
    for (const e of box.querySelectorAll(".m-ghost, .m-pill, .menu, .pc-more-facts, .pb-more [role=menu]")) e.remove();
    for (const e of [...box.getElementsByTagName("*")]) for (const a of [...e.attributes]) if (/^(_bl_|id$|style$|data-accent|data-calm)/.test(a.name)) e.removeAttribute(a.name);
    for (const i of box.querySelectorAll("img")) i.removeAttribute("src");
    const h1 = box.querySelector("h1"), by = box.querySelector(".detail-artist"), facts = box.querySelector(".detail-facts"), play = box.querySelector(".pb-play");
    h1.textContent = ""; if (by) by.textContent = "\u00a0"; if (facts) { const mark = facts.querySelector(".kind-mark"); facts.textContent = "\u00a0"; if (mark) facts.prepend(mark); }
    play?.setAttribute("aria-label", "Play"); box.querySelector(".detail-head").classList.remove("name-l", "name-xl");
    // (the buttons every such page has; one more or less, to save it or fetch the missing songs, comes with the page)
    for (const b of box.querySelectorAll(".page-buttons button")) if (!/^(Shuffle|Share|More)$/.test(b.getAttribute("aria-label") || "")) b.remove();
    // (how many lines the facts took, for a window as wide: two on the smallest phone)
    try { localStorage.setItem(MODEL + kind, JSON.stringify({ build: build(), html: box.innerHTML, wide: innerWidth, facts: head.querySelector(".detail-facts")?.offsetHeight || 0 })); } catch { }
  };
  // what the card pressed says, read before its page goes
  const cardOf = (hero, url) => {
    const kind = KIND.exec(url)?.[1], card = kind && hero?.closest(".card, a[href]"), name = card?.querySelector(".card-title")?.textContent.trim(), src = hero?.querySelector("img")?.getAttribute("src");
    return name && src ? { kind, name, src, sub: card.querySelector(".card-sub")?.textContent.trim() || "" } : null;
  };
  const frame = card => {
    if (!card) return null;
    let kept; try { kept = JSON.parse(localStorage.getItem(MODEL + card.kind)); } catch { }
    if (!kept?.html || kept.build !== build()) return null;
    const c = document.createElement("main"); c.className = "content kept-page page-frame"; c.innerHTML = kept.html;
    const head = c.querySelector(".detail-head"), h1 = head?.querySelector("h1"); if (!h1) return null;
    const cut = card.name.lastIndexOf(" ") + 1, last = document.createElement("i"); last.textContent = card.name.slice(cut); h1.replaceChildren(card.name.slice(0, cut), last);
    if (card.name.length > 22) head.classList.add(card.name.length > 34 ? "name-xl" : "name-l");
    for (const i of c.querySelectorAll("img")) { i.setAttribute("loading", "eager"); i.setAttribute("src", card.src); }
    // the artist's name only where the card's second line is that and nothing else (the address of an album begins with it)
    const by = head.querySelector(".detail-artist"); if (by) { let of = ""; try { of = decodeURIComponent(location.pathname.slice(7)).split("|")[0]; } catch { } if (card.sub && card.sub.toLowerCase() === of) by.textContent = card.sub; }
    head.querySelector(".pb-play")?.setAttribute("aria-label", "Play " + card.name);
    const facts = head.querySelector(".detail-facts"); if (facts && kept.facts && kept.wide === innerWidth) facts.style.minHeight = kept.facts + "px";
    return c;
  };
  // the page is here while its cover is still flying: what is under its head goes into the frame, which stands until the cover has landed
  const fill = s => {
    const head = s.copy.querySelector(".detail-head"), h = s.m.querySelector(":scope > .detail-head"); if (!head || !h || s.filled) return; s.filled = true;
    const plain = e => { const c = e.cloneNode(true); for (const x of [c, ...c.getElementsByTagName("*")]) for (const a of [...x.attributes]) if (a.name.startsWith("_bl_") || a.name === "id") x.removeAttribute(a.name); return c; };
    for (const q of [".detail-artist", ".detail-facts"]) { const to = head.querySelector(q), from = h.querySelector(q); if (to && from) { to.replaceChildren(...plain(from).childNodes); to.style.minHeight = ""; } }
    const parts = []; for (let e = h.nextElementSibling; e; e = e.nextElementSibling) { const c = plain(e); while (c.childElementCount > 40) c.lastElementChild.remove(); s.copy.append(c); parts.push(c); }
    parts.slice(0, 3).forEach((e, i) => { for (const a of e.getAnimations({ subtree: true })) if (a.animationName && ENTER.test(a.animationName)) a.cancel(); if (on()) e.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: i * 40, easing: ease, fill: "backwards" }); });
  };

  // ---- a page asked for while the mouse rests on its link (4l1, 27 Dec): the server draws it whole for an ordinary address, so
  // it is asked for that way, over the same line, before the click has gone to the server and back. It then stands there as a page seen before does, until the
  // live one takes its place. Only pages that read and do nothing else; one at a time; used within half a minute, or forgotten
  const ASK = /^\/(albums|artists|songs|library|playlists|favorites|genres|recent|stations)?$|^\/(album|artist|playlist|genre|made|all)\/[^/]+$/, FRESH = 30e3;
  let asked = null, rest = 0;
  const ask = a => {
    if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin || !ASK.test(a.pathname) || a.pathname === location.pathname) return;
    const url = a.pathname + a.search, have = pages.get(url); if (have && Date.now() - have.when < (have.ahead ? FRESH : OLD)) return;
    if (asked?.url === url) return; asked?.stop.abort();
    const mine = asked = { url, stop: new AbortController(), done: null };
    mine.done = fetch(url, { credentials: "same-origin", headers: { "X-Ahead": "1" }, signal: mine.stop.signal, priority: "high" }).then(async res => {
      if (!res.ok || res.redirected || !/html/.test(res.headers.get("content-type") || "")) return;
      const c = new DOMParser().parseFromString(await res.text(), "text/html").querySelector("main.content"), n = c?.getElementsByTagName("*").length ?? 0;
      if (n < 12 || n > BIG || c.querySelector("[data-testid=page-problem], [aria-busy=true].page-wait, canvas, video, iframe, form, input[type=password]")) return;
      for (const e of c.querySelectorAll("script, style, link")) e.remove();
      for (const e of c.querySelectorAll("[id]")) e.removeAttribute("id");
      c.removeAttribute("id"); c.classList.add("kept-page");
      for (const i of [...c.querySelectorAll(".detail-head img, .pl-hero img")].slice(0, 4)) { const src = i.getAttribute("src"); if (src) new Image().src = src; }
      if (!pages.has(url) || pages.get(url).ahead) { pages.set(url, { copy: document.adoptNode(c), h: 0, y: 0, when: Date.now(), ahead: true }); if (pages.size > KEEP) pages.delete(pages.keys().next().value); }
    }).catch(() => { }).finally(() => { if (asked === mine) asked = null; });
  };
  const linkOf = e => e.target?.closest?.("a[href]");
  document.addEventListener("pointerover", e => { clearTimeout(rest); if (e.pointerType !== "mouse" || navigator.connection?.saveData) return; const a = linkOf(e); if (a) rest = setTimeout(() => ask(a), 80); }, { passive: true });
  // (not at a press, by finger or mouse: measured 27 Dec, the page asked for then shares the line with the live answer and both came later, Albums 317 ms for 242)

  // Home's cover reaches under the side menu and the top bar; the mark that keeps both above it came with the server's answer, and the menu was dark until then (5b7)
  const atHome = (yes) => document.querySelector(".app")?.classList.toggle("at-home", yes);
  const drop = () => {
    if (!shown) return; const s = shown; shown = null; s.mo.disconnect(); clearTimeout(s.t); clearTimeout(s.late); s.copy.remove(); root.classList.remove("kept-on"); s.m.removeAttribute("style"); atHome(location.pathname === "/");
  };
  // the live page is in: it goes on where the copy's arrival is, so nothing begins again
  const swap = () => {
    const s = shown; if (!s) return;
    // (a cover flying into the copy would stop in the air: the browser ends the whole move when the thing it flies to goes)
    if (s.fly && M.vt === s.fly) { if (s.frame) fill(s); const on = () => { s.landing = false; if (shown === s) swap(); }; s.fly.finished.then(on, on); s.fly = null; s.landing = true; return; }
    if (s.landing) return;
    // (Home's own arrival, its dial turning in and its picks springing up, goes on from where the copy's is: ended here with the rest it was hardly seen since 25 Dec, 5b7)
    const home = s.m.querySelector(":scope > .home-hero, :scope > .home"), was = home ? s.copy.getAnimations({ subtree: true }).filter(a => a.animationName && a.timeline === document.timeline).map(a => a.currentTime ?? 0) : [], gone = home && (was.length ? Math.max(...was) : performance.now() - s.from - 60);   // (the copy's own clock: it starts late on a busy PC, and the last degrees were skipped)
    for (const a of s.m.getAnimations({ subtree: true })) if (a.animationName && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity) { if (home && gone < a.effect.getComputedTiming().endTime) a.currentTime = gone; else a.finish(); }
    drop(); M.swapped = performance.now() - s.from;
    if (on() && !s.frame && performance.now() - s.from < 900) choreo(performance.now() - s.from);
    if (s.press) window.flacie?.pressAgain?.(s.press);
  };
  // (the live page waits at the copy's place and size, and follows it when the window changes: it stayed as wide as the window had been, 26 Dec)
  const lay = (m, copy) => { m.style.cssText = `left:${copy.offsetLeft}px;top:${copy.offsetTop}px;width:${copy.offsetWidth}px`; };
  addEventListener("resize", () => { const s = shown; if (s) { lay(s.m, s.copy); s.h = s.copy.offsetHeight; } }, { passive: true });
  const offer = (url, back, made) => {
    const p = made ? { copy: made, h: 1, y: 0 } : pages.get(url), m = live(); if (shown || !p || !m || !made && Date.now() - p.when > (p.ahead ? FRESH : OLD)) return false;
    m.before(p.copy); p.h ||= p.copy.offsetHeight; lay(m, p.copy); root.classList.add("kept-on"); atHome(!!p.copy.querySelector(":scope > .home-hero, :scope > .home"));
    scrollTo({ top: back ? p.y : 0, behavior: "instant" });
    const s = shown = { copy: p.copy, m, h: p.h, from: performance.now(), t: 0, late: 0, press: null, mo: null, frame: !!made, fly: null };
    // ready: as tall as the copy (Home's lower shelves come a moment after its top), or after a while tall enough for what is on the screen; its covers in
    // sight there, and standing still
    const ready = () => m.offsetHeight >= (performance.now() - s.from < 1200 ? s.h * .9 : Math.min(s.h * .9, scrollY + innerHeight * 1.1)) && [...m.querySelectorAll("img")].slice(0, 60).every(i => i.complete || i.getBoundingClientRect().top > innerHeight);
    const look = () => { clearTimeout(s.t); s.t = setTimeout(() => { if (ready()) swap(); else look(); }, 60); };
    const news = () => { look(); s.late ||= setTimeout(swap, 2500); };
    s.mo = new MutationObserver(news);   // (a page that has become shorter is not waited for longer than that)
    s.mo.observe(m, { childList: true, subtree: true, characterData: true });
    if (came) news();   // (on a quick line the live page is in before the browser has taken its picture of the old one)
    M.kept = (M.kept || 0) + 1; if (p.ahead) M.ahead = (M.ahead || 0) + 1;
    return true;
  };
  document.addEventListener("click", e => {
    if (!shown || !shown.copy.contains(e.target)) return;
    const b = e.target.closest("button, [role=button], input"); if (!b || e.target.closest("a[href]")) return;
    e.stopPropagation(); shown.press = window.flacie?.pressOf?.(b) ?? null;
  }, true);
  // a press while a page moves in counts (4l1): the browser lays its picture over the page for that third of a second, and the press landed on nothing. The
  // move ends at once and what is under the finger gets it (a mouse's press began on the picture, so its click is passed on)
  let cut = 0;
  addEventListener("pointerdown", e => { cut = 0; if (M.vt && e.target === root) { cut = performance.now(); M.vt.skipTransition(); } }, { capture: true, passive: true });
  addEventListener("click", e => {
    if (!cut || e.target !== root || performance.now() - cut > 900) return; cut = 0;
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest("a[href], button, [role=button], input, label"); if (b) { e.stopPropagation(); b.click(); b.matches("input") && b.focus(); }
  }, true);
  // the tab pressed is lit at once
  const lit = (p = location.pathname) => { const to = document.querySelector(`.rail-main a[href="${CSS.escape(p)}"]`); if (!to || to.classList.contains("active")) return; for (const a of document.querySelectorAll(".rail-main a")) a.classList.toggle("active", a === to); };

  document.addEventListener("click", e => {
    const a = e.target instanceof Element && e.target.closest(".rail-main a[href]"); if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.pathname === location.pathname) return;
    const was = document.querySelector(".rail-main a.active"), from = location.pathname; lit(a.pathname);
    setTimeout(() => { if (location.pathname === from && was?.isConnected) { a.classList.remove("active"); was.classList.add("active"); } }, 6000);
  }, true);
  // a page never seen here, and still not in after a sixth of a second: its empty shape, covers or rows, so that something new stands there
  const COVERS = /^\/(albums|artists|playlists|genres|genre|stations|artist|library|radio|explore|made)\b/;
  const shape = p => {
    if (retro(p) || p === "/") return null;
    const c = document.createElement("main"), covers = COVERS.test(p), line = "<i class='skel-line'></i><i class='skel-line short'></i>"; c.className = "content kept-page page-frame page-shape"; c.setAttribute("aria-hidden", "true");
    c.innerHTML = `<div class="skel ${covers ? "skel-cards" : "skel-rows"}"><div class="skel-shapes">${(covers ? `<div class="skel-card"><i class="skel-cover"></i>${line}</div>` : `<div class="skel-row"><i class="skel-cover"></i><span>${line}</span></div>`).repeat(8)}</div></div>`;
    return c;
  };

  // ---- page changes: around every change of address (a link, NavigationManager, Back / Forward), not the #now-playing that only opens the player ----
  let path = location.pathname, heroFrom = null, heroAt = 0;
  // the menu's pill slides once the new page is in: measured the moment the page was put in, it made the browser lay the whole page out twice (3y8)
  let slides = null;
  // Retro (the iPod and its scenes) has its own moving parts, drawn every frame: going into it or out of it is left instant, so its scene is never
  // held behind a snapshot while it starts
  const retro = p => /^\/(retro|ipod)\b/i.test(p);
  let came = false, coming = null;   // something of the new page is in
  const pageMove = (from, url, back) => {
    coming?.disconnect(); came = false; const area = live();
    if (area) { const asked = performance.now(); coming = new MutationObserver(() => { came = true; M.pageMs = performance.now() - asked; coming.disconnect(); }); coming.observe(area, { childList: true, subtree: true, characterData: true }); }
    if (retro(from) || retro(location.pathname)) { heroFrom = null; drop(); return; }
    lit(); if (vtOK() && !shown) keepSoon(url); else keep(url, high);
    const hero = heroFrom && performance.now() - heroAt < 1500 && visible(heroFrom) ? heroFrom : null;
    heroFrom = null; firstUntil = 0; drawn = 0;
    if (document.querySelector(".np")) { drop(); return; }
    // no view transitions in this browser: the page's parts arrive as soon as the new page is put in (before it is drawn)
    M.slideFrom?.(from);
    if (!vtOK()) { drop(); if (offer(at(), back)) { if (on()) choreo(); } else if (on()) arriveAt = performance.now(); return; }
    name(hero, "m-hero");
    const main = document.querySelector("main.content") || document.body, settled = watch(main, 40), card = cardOf(hero, location.pathname);
    slides = [];
    const vt = run("page", async () => {
      keepNow(); unname(hero);   // the old page is in the snapshot; the same name must not be on two things in the new one
      drop(); let ready = offer(at(), back);
      // (on a quick line the page itself is there before its frame would be)
      if (!ready && (card || asked?.url === at())) {
        const here = await new Promise(r => { const t0 = performance.now(), see = () => came ? r(true) : pages.has(at()) || performance.now() - t0 > 70 ? r(false) : setTimeout(see, 8); see(); });
        if (!here) ready = offer(at(), back);
        const f = !here && !ready && frame(card); if (f && offer(at(), back, f)) { ready = true; M.frames = (M.frames || 0) + 1; tint(f, card); }
      }
      if (!ready && !came) {
        const here = await new Promise(r => { const t0 = performance.now(), see = () => came ? r(true) : performance.now() - t0 > (M.pageMs > 200 ? 0 : 160) ? r(false) : setTimeout(see, 8); see(); }), s = !here && shape(at().split("?")[0]);
        if (s && offer(at(), back, s)) { ready = true; M.shapes = (M.shapes || 0) + 1; }
      }
      if (shown && card && !shown.frame && pages.get(at())?.ahead) tint(shown.copy, card);
      // (it waited up to 0.7 s for the new page to settle, holding the old one still meanwhile, so the slide seemed not to happen: 19 Dec audit, 3b1)
      if (!ready) await settled(160, 320);
      const waiting = slides ?? []; slides = null;
      for (const a of waiting) if (a[0].isConnected && a[1].isConnected && a[2].isConnected) slide(...a);
      // an album's cover, or a playlist's four-cover square (else its one cover): a playlist opened with no cover flying, unlike an album (owner,
      // 19-20 Dec, 3c8: "…")
      if (hero) { const to = [...document.querySelectorAll(".detail-head .cover, .pl-hero > .pl-mosaic, .pl-hero > .pl-cover")].find(visible) || document.querySelector(".pg-band") /* a wide window's covers across the top (4a5): the card opens into them */; if (to) name(to, "m-hero"); if (shown && to && shown.copy.contains(to)) shown.fly = M.vt; }
      choreo();   // the new page's parts start arriving as its picture is taken: the new view is live, so they play in it
    });
    if (!vt) slides = null;
  };
  for (const k of ["pushState", "replaceState"]) {
    const orig = history[k];
    history[k] = function (...a) {
      const before = location.pathname, was = at(), r = orig.apply(this, a);
      path = location.pathname; url = at();
      if (k === "pushState" && path !== before) pageMove(before, was, false);
      return r;
    };
  }
  addEventListener("popstate", () => { const left = url; url = at(); if (location.pathname !== path) { const was = path; path = location.pathname; pageMove(was, left, true); } });

  // ---- Now Playing: the pressed cover flies into the big one. [data-np] marks what opens the player (the player bar's song, the current row, Home's picks) ----
  const npCover = () => [...document.querySelectorAll(".np .np-cover")].find(visible) || [...document.querySelectorAll(".np .ls-cover .cover")].find(visible) || null;
  const barCover = () => document.querySelector(".player .bar-song .cover");
  const barTitle = () => { const t = document.querySelector(".player .bar-song .cover ~ * b, .player .bar-song .cover ~ * strong, .player .bar-song .cover ~ *"); return visible(t) ? t : null; };
  // owner, 16 Dec, pick C "morph": closing is the opening backwards. The player folds down into the bar (or its chip), cover, title and all, and
  // the bar is there as it lands. No bar on screen: the old slide down
  // the player's own box drawn [p] of the way to the bar's: 0 the whole screen, 1 the bar
  const into = (b, W, H, p) => `translate(${(b.left + b.width / 2 - W / 2) * p}px, ${(b.top + b.height / 2 - H / 2) * p}px) scale(${1 + (b.width / W - 1) * p}, ${1 + (b.height / H - 1) * p})`;
  // (the bar tucked away at the top: the song's chip there is where the player came from and goes back to)
  const npHome = () => document.querySelector(".player.docked") ? document.querySelector(".top-chip") : document.querySelector(".player .bar") || document.querySelector(".player");
  const npFold = () => {
    if (!on()) return;
    const bar = npHome();
    if (!visible(bar)) return;
    const np = document.querySelector(".np"), r = bar.getBoundingClientRect();
    if (!np) return;   // (asked for one frame ago: a page that moved on in between has already taken the player away)
    root.classList.add("np-into"); setTimeout(() => root.classList.remove("np-into"), 600);
    // (the corners apart from the way: together the browser drew every step on the page's own thread, which is busy just then, 4n4)
    const o = { duration: 360, easing: "cubic-bezier(.4, 0, .6, 1)", fill: "forwards" };
    np.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: .6 }, { transform: into(r, innerWidth, innerHeight, 1), opacity: 0 }], o);
    np.animate([{ borderRadius: "0px" }, { borderRadius: "60px" }], o);
  };
  // Now Playing grows out of what opened it (owner, 10 and 13 Dec, and 17 Dec, 1x3: "…", "…"): the bar itself stretches up to fill the screen, the chip itself spreads out
  // from the top, the cover and the title going from their small places to their big ones inside it. Before, the browser's page picture did the move,
  // so only the small cover was seen to grow, out of the bar's left corner, and the chip had no opening of its own at all. The page behind sinks back
  // The server brings the player; on a slow line that took most of a second in which only the page sank back. So the growing starts in the press, with the empty
  // sleeve and the song's cover on it, and the real player takes over where that has come to (4u1)
  const NP_AT = "flacie.npcover", npKind = () => innerWidth + "x" + innerHeight;
  let sleeve = null;
  const sleeveGone = () => { if (!sleeve) return; clearTimeout(sleeve.end); sleeve.box.remove(); sleeve = null; };
  const npSleeve = (r, cover, img) => {
    sleeveGone(); if (!("live" in root.dataset)) return;
    const box = document.createElement("div"); box.className = "np-soon"; box.setAttribute("aria-hidden", "true"); document.body.append(box);
    const n = box.getBoundingClientRect(), o = { duration: 560, easing: "cubic-bezier(.35, .05, .1, 1)", fill: "backwards" }, px = v => Math.max(0, v).toFixed(1) + "px";
    let to = null; try { const k = JSON.parse(localStorage.getItem(NP_AT) || "null"); if (k?.kind === npKind()) to = k; } catch { }
    // a clip that grows is drawn by the page's own thread, and that is busy with the player just then: the sleeve stood still half way (5b8)
    const up = on() && r.width > n.width * .6 && n.bottom - r.bottom < 40;
    if (up) { box.classList.add("up"); const g = document.createElement("i"); box.append(g);
      g.animate([{ transformOrigin: "0 0", transform: `translate(${r.left - n.left}px, ${r.top - n.top + 24}px) scaleX(${r.width / n.width})` }, { transformOrigin: "0 0", transform: "none" }], o); }
    if (cover && img && to) {
      const c = img.cloneNode(); c.removeAttribute("id"); c.className = ""; c.alt = ""; c.style.cssText = `left:${to.x - n.left}px;top:${to.y - n.top}px;width:${to.w}px;height:${to.h}px;border-radius:${to.round}`; box.append(c);
      if (on()) c.animate([{ transformOrigin: "0 0", transform: `translate(${cover.left - to.x}px, ${cover.top - to.y}px) scale(${cover.width / to.w})` }, { transformOrigin: "0 0", transform: "none" }], o);
    }
    if (on() && r.width && !up) box.animate([{ clipPath: `inset(${px(r.top - n.top)} ${px(n.right - r.right)} ${px(n.bottom - r.bottom)} ${px(r.left - n.left)} round 20px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], o);
    sleeve = { box, at: performance.now(), end: setTimeout(sleeveGone, 6000) };
  };
  const npLearn = () => setTimeout(() => {
    const c = npCover(); if (!c || !document.querySelector(".np:not(.closing)")) return; const b = c.getBoundingClientRect();
    try { localStorage.setItem(NP_AT, JSON.stringify({ kind: npKind(), x: b.left, y: b.top, w: b.width, h: b.height, round: getComputedStyle(c).borderRadius })); } catch { }
  }, 1200);
  addEventListener("keydown", e => { if (e.key === "Escape") sleeveGone(); }, true);
  const npOpen = src => {
    if (document.querySelector(".np")) return;
    if (!on()) { npSleeve({ width: 0 }, null, null); until(() => !!document.querySelector(".np"), 6000).then(sleeveGone); return; }
    const player = src.closest(".player"), box = (player && player.querySelector(".bar")) || player || src, r = box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const rect = el => visible(el) ? el.getBoundingClientRect() : null;
    const cover = rect(src.querySelector(".cover") || (player ? barCover() : null)), said = player ? barTitle() : null;
    const title = rect(said), size = title ? parseFloat(getComputedStyle(said).fontSize) : 0;
    root.classList.remove("np-unsink"); root.classList.add("np-sink", "np-growing");
    // never leave the page sunk without a player over it (it closed another way, or never opened): checked until it goes
    clearInterval(M.__sinkWatch);
    const small = src.querySelector(".cover") || (player ? barCover() : null);
    npSleeve(r, cover, small && [small, ...small.querySelectorAll("img")].reverse().find(x => x.tagName === "IMG" && visible(x)));
    const t0 = performance.now(); let seen = false;
    M.__sinkWatch = setInterval(() => {
      if (document.querySelector(".np")) { seen = true; return; }
      if (seen || performance.now() - t0 > 6000) { clearInterval(M.__sinkWatch); root.classList.remove("np-growing"); M.npClosing(); }
    }, 300);
    until(() => !!document.querySelector(".np"), 6000).then(ok => {
      const np = document.querySelector(".np"), gone = sleeve ? Math.min(560, performance.now() - sleeve.at) : 0;
      if (ok && np) { npLearn(); if (sleeve) { clearTimeout(sleeve.end); sleeve.end = setTimeout(sleeveGone, 130); } } else sleeveGone();
      if (!ok || !np) { root.classList.remove("np-growing"); return; }
      np.dataset.pulled = "1";   // (its own slide up stays off, also after this)
      const n = np.getBoundingClientRect(), o = { duration: 560, easing: "cubic-bezier(.35, .05, .1, 1)", fill: "backwards" };
      const px = v => Math.max(0, v).toFixed(1) + "px";
      const grow = np.animate([{ clipPath: `inset(${px(r.top - n.top)} ${px(n.right - r.right)} ${px(n.bottom - r.bottom)} ${px(r.left - n.left)} round 20px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], o);
      grow.currentTime = gone;
      np.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: "ease-out", fill: "backwards" });
      M.grown = { from: { x: r.left, y: r.top, w: r.width, h: r.height }, at: performance.now() };   // (the tests read it)
      const fly = (el, from, k) => {
        const b = el.getBoundingClientRect(); if (!b.width) return;
        // (from its own middle, not a middle moved to the corner in the keyframes: that kept the whole flight on the page's own thread, 4n4. The same path)
        const s = k || from.width / b.width, [x, y] = getComputedStyle(el).transformOrigin.split(" ").map(parseFloat);
        el.animate([{ transform: `translate(${from.left - b.left + (s - 1) * x}px, ${from.top - b.top + (s - 1) * y}px) scale(${s})` }, { transform: "none" }], o).currentTime = gone;
      };
      const to = npCover(), big = document.querySelector(".np .ls-title h1, .np .ls-title h2");
      if (cover && to) fly(to.closest(".ls-cover") || to, cover);
      if (title && visible(big)) fly(big, title, size / parseFloat(getComputedStyle(big).fontSize));
      const done = () => root.classList.remove("np-growing");
      grow.finished.then(done, done);
    });
  };
  // the small cover on the Lyrics, Visualisers and Info pages goes back to the cover (owner, 21 Dec, 3t4): the picture grows from its place in the
  // line into the big one while the page leaves, then lets go of it
  addEventListener("click", e => {
    const from = e.target.closest?.(".ls-side-cover"); if (!from || !on()) return;
    const img = [...from.querySelectorAll("img")].reverse().find(visible), to = npCover(); if (!img || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), g = img.cloneNode();
    const at = (r, round) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: round });
    g.removeAttribute("id"); g.className = "ls-cover-fly"; g.alt = "";
    Object.assign(g.style, { position: "fixed", objectFit: "cover", zIndex: 9999, pointerEvents: "none", margin: 0, maxWidth: "none", ...at(b, "0px") });
    document.body.append(g);
    M.backToCover = { from: a.width, to: b.width, at: performance.now() };   // (the tests read it)
    const gone = () => g.remove();
    g.animate([at(a, "8px"), at(b, "0px")], { duration: 380, easing: ease }).finished
      .then(() => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" }).finished).then(gone, gone);
  }, true);
  // flacie.js calls this as the player starts to close (Back, Esc, the ⌄): the big cover flies back to the player bar
  // (no page-wide transition on close any more: its picture covered the page and ate the next click on the bar, owner 25 Nov: "…".
  // The player's own slide-down plays instead.)
  // (13 Dec, 1B: the page behind comes forward again as the player goes)
  // Pulling Now Playing down (owner, 16 Dec, 1u3: "…"): it shrinks into the bar with the finger,
  // little by little; let go past a third of the way and it goes on into the bar with a small bounce, sooner and it springs back open. A finger
  // anywhere that does not scroll, a mouse from the cover's side of the page; buttons and sliders keep their own presses
  const NO_PULL = "input, select, textarea, [contenteditable], .seek, .vol, .menu, .ls-panel, .np-panel, .np [role=dialog], canvas.viz-full";
  let pull = null;
  const pullPlace = p => {
    const { np, bar, W, H } = pull;
    np.style.transform = into(bar, W, H, p);
    np.style.borderRadius = 60 * Math.min(1, Math.max(0, p)) + "px"; np.style.overflow = "hidden";
    for (const c of np.children) c.style.opacity = String(Math.max(0, 1 - p * 1.4));
    np.style.opacity = p > .85 ? String(Math.max(0, 1 - (p - .85) * 6)) : "";
  };
  // the bar tucked away in the chip: out in its own place, under the player, for as long as the pull lasts (owner, 16 Dec: "…"). With "…" on there is no bar: the player shrinks into the chip instead
  const barOut = () => {
    const el = document.querySelector(".player.docked:not([data-bar=off])"); if (!el) return null;
    Object.assign(el.style, { transition: "none", scale: "1", translate: "0 0", opacity: "1" });
    return el;
  };
  const barUntuck = me => { const el = me.tucked; if (el) for (const k of ["transition", "transform-origin", "scale", "translate", "opacity"]) el.style.removeProperty(k); };
  // out for good: held in place until its own class says so. Let go after a fixed 0.7 s, a slower server let it shrink into the chip and grow again (24 Dec)
  const barStays = (el, then) => { window.flacie?.untuck?.(); until(() => !el.isConnected || !el.classList.contains("docked"), 6000).then(() => { barUntuck({ tucked: el }); then?.(); }); };
  const pullClear = () => {
    const { np } = pull; barUntuck(pull); pull = null;
    np.dataset.pulled = "1";   // it is open already: its opening must not play again as the pull lets go (a press then went to the page behind, 17 Dec)
    np.style.transform = np.style.borderRadius = np.style.overflow = np.style.opacity = np.style.animation = "";
    for (const c of np.children) c.style.opacity = "";
  };
  const scrolls = (t, top) => { for (let e = t; e && e !== top.parentElement; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return true; return false; };
  const pullStart = (t, x, y) => {
    const np = t.closest?.(".np.ls:not(.closing)");
    if (!np || !on() || pull || t.closest(NO_PULL)) return;
    pull = { np, t, x, y, p: 0, live: false, at: performance.now() };
  };
  const pullMove = (x, y, e) => {
    if (!pull || pull.ending) return;
    const dx = x - pull.x, dy = y - pull.y;
    if (!pull.live) {
      if (Math.hypot(dx, dy) < 12) return;
      // pulled up it is at its end: it stretches a little and springs back (4z7), unless what is under the finger scrolls
      if (pull.up || (-dy > Math.abs(dx) * 1.3 && !scrolls(pull.t, pull.np))) { pull.up ??= window.flacieGive.stretch(innerHeight); window.flacieGive.pull(pull.np, Math.min(0, window.flacieGive.at(dy + 12, 16)), pull.up); return; }
      if (dy <= 0 || dy < Math.abs(dx) * 1.3) { pull = null; return; }
      // (on a phone the bar is out of the page while the player is open: back in, under it, for as long as this lasts)
      document.body.classList.remove("np-open");
      pull.tucked = barOut();
      const bar = pull.tucked?.querySelector(".bar") ?? npHome();
      if (!visible(bar)) { document.body.classList.add("np-open"); barUntuck(pull); pull = null; return; }
      Object.assign(pull, { live: true, bar: bar.getBoundingClientRect(), W: innerWidth, H: innerHeight, y });
      pull.np.style.animation = "none"; root.classList.add("np-unsink"); root.classList.remove("np-sink");
    }
    if (e.cancelable) e.preventDefault();
    pull.p = Math.max(0, Math.min(1, (y - pull.y) / (pull.H * .7)));
    pullPlace(pull.p);
  };
  const pullEnd = () => {
    if (!pull || pull.ending) return;
    if (!pull.live) { if (pull.up) window.flacieGive.home(pull.np); pull = null; return; }
    const me = pull, from = me.p, goal = from > 1 / 3 ? 1 : 0, t0 = performance.now(); me.ending = true;
    const eat = c => { c.stopPropagation(); c.preventDefault(); };   // the click that ends a pull is not a press on the cover
    addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 60);
    const step = now => {
      if (pull !== me) return;
      const k = Math.min(1, Math.max(0, now - t0) / 420), b = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
      pullPlace(from + (goal - from) * b);
      if (k < 1) { requestAnimationFrame(step); return; }
      if (goal === 0) { document.body.classList.add("np-open"); root.classList.add("np-sink"); root.classList.remove("np-unsink"); pullClear(); return; }
      // in the bar: the player closes without playing its own fold again
      root.classList.add("np-gone"); setTimeout(() => root.classList.remove("np-gone"), 900);
      root.classList.remove("np-unsink"); pull = null;
      // (the bar it landed in is out for good; its own class catches up before the pull's hold on it goes)
      if (me.tucked) barStays(me.tucked);
      window.flacie?.npBack?.();
    };
    requestAnimationFrame(step);
  };
  addEventListener("touchstart", e => {
    if (e.touches.length === 1) pullStart(e.target, e.touches[0].clientX, e.touches[0].clientY); else if (pull && !pull.live) pullEnd();
    // the next song puts another cover in place of the one under the finger: a finger's events go on to the old one alone, and the player stayed where it was pulled to (31 Dec)
    if (pull && e.touches.length === 1) { const t = e.target, off = () => { t.removeEventListener("touchmove", lost); t.removeEventListener("touchend", off); t.removeEventListener("touchcancel", off); if (!t.isConnected) pullEnd(); };
      const lost = m => { if (!t.isConnected) pulled(m); }; t.addEventListener("touchmove", lost, { passive: false }); t.addEventListener("touchend", off); t.addEventListener("touchcancel", off); }
  }, { passive: true });
  // (on the player itself, there before the finger is: on the whole page every scroll by finger waited for this, 4t4)
  const pulled = e => { if (pull) pullMove(e.touches[0].clientX, e.touches[0].clientY, e); }, players = document.getElementsByClassName("np");
  const pullable = () => { for (const np of players) np.addEventListener("touchmove", pulled, { passive: false }); };   // (the same one twice counts once)
  pullable(); new MutationObserver(pullable).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("touchend", pullEnd); addEventListener("touchcancel", pullEnd);
  addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button === 0) pullStart(e.target, e.clientX, e.clientY); });
  addEventListener("pointermove", e => { if (pull && e.pointerType === "mouse") pullMove(e.clientX, e.clientY, e); });
  addEventListener("pointerup", e => { if (e.pointerType === "mouse") pullEnd(); });

  // The chip dragged down to the foot of the page is the bar again (owner, 17 Dec, 1x3: "…"): it comes along
  // with the finger or mouse while the bar rises where it belongs; let go a third of the way down and it is the bar, sooner and it goes back up
  let drag = null;
  const dragPlace = (dx, dy) => {
    const { ghost, bar, way } = drag, p = drag.p = Math.max(0, Math.min(1, dy / way));
    ghost.style.transform = `translate(${dx}px, ${dy}px) scale(${1 + p * .25})`;
    // around where letting go makes it the bar, it is the bar: solid at once, and the chip gives way wherever it lies over it (24 Dec: a see-through bar and
    // the chip stood through each other, over the page's words). Off to the side, on a wide window, the chip stays under the pointer
    const q = Math.max(0, Math.min(1, (p - .22) / .16)), half = bar.offsetWidth * (.1 + p * .75) / 2, off = Math.abs(drag.r.left + drag.r.width / 2 + dx - innerWidth / 2);
    ghost.style.opacity = String(1 - q * Math.max(0, Math.min(1, (half - off) / 60)));
    // it grows from straight above its own middle, so it comes down under the finger (its fold into the chip grows from the top right corner, and
    // from there it came in from one side: owner, 15 Dec, 1k5 "…")
    Object.assign(bar.style, { transition: "none", transformOrigin: "50% -900%", scale: String(.1 + p * .75), translate: `0 ${48 * (1 - p)}px`, opacity: String(q) });
  };
  // flung down it lands too, as on the phone (LivelyRules.chipLands): only the last tenth of a second counts, so held still and let go is no throw
  const flung = (d, at) => { const l = d.pts.filter(p => at - p[0] <= 100); return l.length > 1 && (l.at(-1)[1] - l[0][1]) / Math.max(1, l.at(-1)[0] - l[0][0]) > 1.4; };
  const dragEnd = e => {
    const me = drag; if (me && e.pointerId !== me.id) return; drag = null; if (!me?.live) return;
    const eat = c => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 60);
    const { ghost, bar, chip } = me, down = e.type === "pointerup" && (me.p > 1 / 3 || (me.p > .06 && flung(me, e.timeStamp))), ms = on() ? 380 : 0, b = me.foot, r = me.r;
    const there = down ? `translate(${b.x - r.left - r.width / 2}px, ${b.y - r.top - r.height / 2}px) scale(2.4, 1.6)` : "none";
    ghost.animate([{ transform: ghost.style.transform, opacity: ghost.style.opacity || 1 }, { transform: there, opacity: down ? 0 : 1 }], { duration: ms * (down ? .7 : 1), easing: ease, fill: "forwards" });
    Object.assign(bar.style, { transition: ms ? `scale ${ms}ms ${down ? spring : ease}, translate ${ms}ms ${ease}, opacity ${ms}ms` : "none", scale: down ? "1" : ".1", translate: down ? "0 0" : "0 48px", opacity: down ? "1" : "0" });
    setTimeout(() => {
      ghost.remove();
      if (down) barStays(bar, () => { chip.style.visibility = ""; });
      else { barUntuck({ tucked: bar }); chip.style.visibility = ""; }
    }, ms);
  };
  addEventListener("pointerdown", e => {
    const chip = e.button === 0 && e.target.closest?.(".top-chip"); if (!chip || drag) return;
    drag = { chip, x: e.clientX, y: e.clientY, id: e.pointerId, p: 0, live: false, pts: [] };
  });
  addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.live) {
      if (Math.hypot(dx, dy) < 12) return;
      const { chip } = drag, bar = document.querySelector(".player.docked"); if (!bar || !chip.isConnected) { drag = null; return; }
      const r = chip.getBoundingClientRect(), ghost = chip.cloneNode(true), foot = innerHeight - 60;
      ghost.setAttribute("aria-hidden", "true"); ghost.inert = true; ghost.classList.add("chip-drag");
      Object.assign(ghost.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
      document.body.append(ghost); chip.style.visibility = "hidden";
      Object.assign(drag, { live: true, r, ghost, bar, way: (foot - r.top) * .9, foot: { x: innerWidth / 2, y: foot } });
    }
    // the next song began while it was pulled: the copy says so too
    const real = document.querySelector(".topbar .top-chip"), says = c => c?.querySelector(".tc-name")?.textContent;
    if (real && says(real) !== says(drag.ghost)) drag.ghost.replaceChildren(...[...real.childNodes].map(n => n.cloneNode(true)));
    dragPlace(dx, dy); drag.pts.push([e.timeStamp, dy]); if (drag.pts.length > 30) drag.pts.shift();
  });
  addEventListener("pointerup", dragEnd); addEventListener("pointercancel", dragEnd);
  // Escape while it is pulled: back up it goes, and letting go afterwards presses nothing (the carried bar does the same, 3f5)
  addEventListener("keydown", e => {
    if (e.key !== "Escape" || !drag?.live) return;
    e.preventDefault(); e.stopPropagation(); dragEnd({ type: "pointercancel", pointerId: drag.id });
    const eat = c => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("pointerup", () => { addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 60); }, { capture: true, once: true });
  }, true);
  addEventListener("dragstart", e => { if (e.target.closest?.(".top-chip")) e.preventDefault(); });

  M.npClosing = () => {
    // (a frame later: on a phone the bar is out of the page until the player starts to go)
    if (document.querySelector(".np") && !root.classList.contains("np-gone")) requestAnimationFrame(npFold);
    if (!root.classList.contains("np-sink")) return;
    root.classList.add("np-unsink"); root.classList.remove("np-sink");
    setTimeout(() => root.classList.remove("np-unsink"), 700);
  };

  // ---- Retro: no page-wide cross-fade on a new scene, look, model or colour (29 Nov): its snapshot covered the whole page while it was taken and
  // played, so every change froze Retro for a second or more on a big page (~10 s on the owner's PC). A change is instant; the iPod's own parts move ----

  // ---- what was pressed: for the pop-up's spring point, the flying covers, and the rows' places before a change ----
  // (3e8: the Sound pop-up and the DJ panel too, so they grow out of the button pressed like the song menu)
  const POP = ".menu, .account-menu, .devpop, .dd-menu, .dl-menu, .ls-volpill-pop, .dj-pop, .pb-menu, .chm, .inv-pop:not(.shr), .kb-help, .x-panel";   // (the last three just vanished when they closed: 3f7, 22 Dec)
  const LIST = ".upnext, .tracks:not(.virtual), .grid, .row-scroll, .pl-list, .pe-list, .imp-dl-list, .dl-sec";
  let pressed = null, pressedAt = 0, snap = null;
  // (a song's row is known by its title and artist, not by all it holds: with its menu open it passed for a new row and faded in again)
  const rowText = el => { const t = el.querySelector(".track-title"), u = el.querySelector(".track-sub"); return t ? t.textContent + " " + (u ? u.textContent : "") : el.textContent; };
  const keyOf = el => (el.dataset.key || rowText(el) || "").replace(/\s+/g, " ").trim().slice(0, 240);
  const snapList = list => {
    if (!on()) return;
    const kids = [...list.children].slice(0, 80);
    snap = { list, at: performance.now(), items: kids.map(k => ({ key: keyOf(k), r: k.getBoundingClientRect() })) };
  };
  const press = e => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    pressed = t.closest("button, a, [role=button], [tabindex]") || t; pressedAt = performance.now();
    const dm = t.closest(".dl-morph");
    if (dm) dm.__mw = dm.getBoundingClientRect().width;
    const list = t.closest(LIST);
    if (list) snapList(list);
  };
  document.addEventListener("pointerdown", press, true);
  document.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") press(e); }, true);
  document.addEventListener("click", e => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (!snap || performance.now() - snap.at > 400) { const list = t.closest(LIST); if (list) snapList(list); }
    const np = t.closest("[data-np]");
    if (np) { npOpen(np); return; }
    // the chip at the top: a tap opens Now Playing out of it (held, it is play / pause)
    const chip = t.closest(".top-chip");
    if (chip && performance.now() - pressedAt < 450) { npOpen(chip); return; }
    const a = t.closest("a[href]");
    if (a && /\/(album|artist|playlist)\//.test(a.getAttribute("href") || "")) {
      const c = (a.closest(".card") || a).querySelector(".lib-mosaic, .cover");
      if (c) { heroFrom = c; heroAt = performance.now(); }
    }
  }, true);

  // ---- pop-ups: the spring point is the button that opened it ----
  const popIn = pops => {
    const opener = pressed && performance.now() - pressedAt < 1500 && pressed.isConnected ? pressed : null;
    if (!opener) return;
    const o = opener.getBoundingClientRect();
    // (where each sits without its opening animation: a box read mid-spring is the shrunken one, and the spring point came out off the button, 3e8)
    const reads = pops.map(p => { const a = p.style.animation; p.style.animation = "none"; const r = p.getBoundingClientRect(); p.style.animation = a; return [p, r]; });
    for (const [p, r] of reads) {
      if (!r.width) continue;
      const x = Math.max(0, Math.min(r.width, o.left + o.width / 2 - r.left)), y = Math.max(0, Math.min(r.height, o.top + o.height / 2 - r.top));
      p.style.setProperty("--m-o", `${Math.round(x)}px ${Math.round(y)}px`);
      // it unrolls from the button's side: upwards when the button is under it, and for a sheet at the foot of the screen
      p.toggleAttribute("data-up", o.top + o.height / 2 > r.top + r.height / 2 || innerWidth <= 760 && r.bottom > innerHeight - 24);
    }
  };
  // how far a menu's opening out of its button has come (popOut turns it back from there)
  const growing = n => {
    const gr = n.__grow = { from: null, over: false, tap: false }, mine = e => e.target === n && e.animationName === "k-from-tap";
    n.addEventListener("animationstart", e => { if (!mine(e)) return; gr.over = false; gr.tap = true; const a = n.getAnimations().find(x => x.animationName === "k-from-tap"); a?.ready.then(() => { gr.from = a.startTime; }, () => { }); });
    n.addEventListener("animationend", e => { if (mine(e)) gr.over = true; });
  };
  // a pop-up taken out of the page: a copy stays a moment in its place and fades (inert, hidden from screen readers, no ids or test ids)
  const popOut = (node, parent, next) => {
    if (!parent.isConnected || node.hasAttribute("data-gone")) return;   // (closed by the press itself already: press.js)
    const g = node.cloneNode(true);
    for (const el of [g, ...g.querySelectorAll("[id], [data-testid]")]) { el.removeAttribute("id"); el.removeAttribute("data-testid"); }
    // closed while it still grows, it turns back from where it is: it jumped to its full size and folded up from there (3f7, 23 Dec)
    // (counted from the opening's own start, on the page's own clock: on a slow PC the opening starts well after the menu is put in, and a menu that had
    // finished was taken for one still growing)
    // open or not, one that grew out of its button goes back into it (24 Dec): it rolled up, faded or slid off the screen, each menu its own way
    const gr = node.__grow, back = !!gr && (gr.tap || g.hasAttribute("data-grown")), grown = back && !gr.over ? Math.max(0, (gr.from != null ? document.timeline.currentTime - gr.from : 0) - (parseFloat(node.style.getPropertyValue("--m-came")) || 0)) : 0;   // (and what its stand-in had already done of it, 5d2: closed before its first picture, that is all there is, and it fell to its smallest at once)
    g.toggleAttribute("data-grown", back); g.removeAttribute("data-came");
    g.classList.add("m-ghost"); g.setAttribute("aria-hidden", "true"); g.inert = true;
    try { parent.insertBefore(g, next && next.parentNode === parent ? next : null); } catch { return; }
    const done = () => g.remove();
    const a = back && g.getAnimations().find(x => x.animationName === "k-from-tap");
    // the opening itself, backwards and half as quick again. In CSS, so nothing here has to hold on to the
    // running animation (24 Dec)
    if (a) {
      const t = a.effect.getComputedTiming(), ms = t.duration / 1.5, left = gr.over ? 1 : Math.min(1, grown / t.duration);
      g.style.setProperty("animation", `k-from-tap ${ms}ms var(--m-ease) ${(left - 1) * ms}ms reverse both`, "important");
    }
    g.addEventListener("animationend", e => { if (e.target === g) done(); });
    setTimeout(done, 260);
  };

  // press.js closes one in the press's own frame: the same copy folds away then, and nothing plays when the server takes the real one out
  M.still = () => { snap = null; };   // (rows the press moved itself do not glide again when the server says so)
  M.popOut = n => { if (on() && n.matches(POP) && n.parentElement) popOut(n, n.parentElement, n.nextSibling); };

  // ---- rows glide (FLIP: where each row was, where it is now, a transform from the old place to the new) ----
  const flip = () => {
    const s = snap; snap = null;
    if (!s.list.isConnected) return;
    const old = new Map();
    for (const it of s.items) { const q = old.get(it.key) || []; q.push(it.r); old.set(it.key, q); }
    const kids = [...s.list.children].slice(0, 80);
    const reads = kids.map(k => { const q = old.get(keyOf(k)); return [k, q && q.length ? q.shift() : null, k.getBoundingClientRect()]; });
    for (const [k, was, now] of reads) {
      if (now.bottom < 0 || now.top > innerHeight) continue;
      // a row that is being moved carries its open menu along: the menu opened in the wrong place and jumped to the right one a third of a second later
      if (k.querySelector("[role=menu]")) continue;
      if (!was) { k.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: ease }); continue; }
      const dx = was.left - now.left, dy = was.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      k.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: spring });
    }
  };

  // ---- the chosen pill slides from the old choice to the new one ----
  // (not Now Playing's four page buttons: each stands on a ground of its own, and the light pill under a button whose icon was still light left an empty block, 5b8)
  const SEG = ".rail-main, .seg, .ls-seg:not(.ls-seg-f), .mood-chips, .sr-kinds, .hp-tabs, .graph-tabs, .tabs, .dock-seg, .subnav";
  const selNow = el => el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-checked") === "true" || /\b(on|sel|active)\b/.test(el.className || "");
  const selWas = (el, attr, old) => {
    const v = a => a === attr ? old : el.getAttribute(a);
    return v("aria-selected") === "true" || v("aria-pressed") === "true" || v("aria-checked") === "true" || /\b(on|sel|active)\b/.test((attr === "class" ? old : el.className) || "");
  };
  const slide = (group, from, to) => {
    const g = group.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const cs = getComputedStyle(to), gs = getComputedStyle(group);
    const bg = cs.backgroundColor;
    if (!b.width || !a.width || !bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg)) return;
    const live = gs.position === "static";
    const pill = document.createElement("span");
    pill.className = "m-pill"; pill.setAttribute("aria-hidden", "true");
    const ox = group.clientLeft - group.scrollLeft, oy = group.clientTop - group.scrollTop;
    Object.assign(pill.style, { width: b.width + "px", height: b.height + "px", left: (b.left - g.left - ox) + "px", top: (b.top - g.top - oy) + "px", background: bg, borderRadius: cs.borderRadius });
    if (live) group.classList.add("m-seg-live");
    to.dataset.pill = "";   // (a mark of its own, not a class: press.js took the class for the server's answer)
    group.appendChild(pill);
    const an = pill.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` },
      // it stretches from the old one to the new as it goes (owner, 17 Dec, 1y4 3A)
      { transform: `translate(${Math.min(0, a.left - b.left)}px, ${Math.min(0, a.top - b.top)}px) scale(${1 + Math.abs(a.left - b.left) / b.width * .8}, ${1 + Math.abs(a.top - b.top) / b.height * .8})`, offset: .4 }, { transform: "none" }], { duration: 480, easing: ease });
    const done = () => { pill.remove(); delete to.dataset.pill; if (live) group.classList.remove("m-seg-live"); };
    an.finished.then(done, done);
  };

  // ---- icons that change (play ↔ pause, the heart) pop into place ----
  const ICON = ".play, .ls-play, .fav, .ls-heart, .ls-dock-heart";
  const pop = svg => svg.animate([{ transform: "scale(.55) rotate(-14deg)", opacity: .2 }, { transform: "scale(1.12)", opacity: 1, offset: .6 }, { transform: "none", opacity: 1 }], { duration: 340, easing: ease });

  // ---- the Download button morphs (owner, 10 Dec night: like the upload button that changes through its states): one button whose words, colour and
  // width change; its width eases from the old to the new (its fill and tick are design-k-motion.css). The width it had is read as it is pressed and
  // after each change ----
  const morph = el => {
    if (el.classList.contains("m-morphing")) return;
    const was = el.__mw, now = el.getBoundingClientRect().width;
    el.__mw = now;
    if (!was || !now || Math.abs(was - now) < 1) return;
    el.classList.add("m-morphing");
    const an = el.animate([{ width: was + "px" }, { width: now + "px" }], { duration: 420, easing: spring });
    an.id = "m-morph";
    const done = () => { el.classList.remove("m-morphing"); el.__mw = el.getBoundingClientRect().width; };
    an.finished.then(done, done);
  };

  // ---- the heart: liking a song (outside Now Playing, which moves its own) pops a few sparks out of it ----
  const burst = el => {
    return;   // no sparks out of anything any more (owner, 21 Dec, 3o5)
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const b = document.createElement("span");
    b.className = "m-burst"; b.setAttribute("aria-hidden", "true");
    b.style.left = (r.left + r.width / 2) + "px"; b.style.top = (r.top + r.height / 2) + "px";
    const n = 8, dots = [];
    for (let i = 0; i < n; i++) dots.push(b.appendChild(document.createElement("i")));
    document.body.appendChild(b);
    const far = Math.max(18, r.width * .7);
    dots.forEach((d, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * far, y = Math.sin(a) * far;
      d.animate([{ transform: "translate(0, 0) scale(.4)", opacity: 1 }, { transform: `translate(${x * .8}px, ${y * .8}px) scale(1)`, opacity: 1, offset: .55 }, { transform: `translate(${x}px, ${y}px) scale(.2)`, opacity: 0 }],
        { duration: 520, easing: "cubic-bezier(.2, .7, .3, 1)", fill: "forwards" });
    });
    setTimeout(() => b.remove(), 600);
  };
  const morphLive = document.getElementsByClassName("dl-morph");
  const LIKED = /^Remove from liked songs/, UNLIKED = /^Add to liked songs/;

  // one watcher for all of it; each change list is gone through once, reads before writes
  new MutationObserver(muts => {
    if (!on()) { snap = null; arriveAt = 0; firstUntil = 0; drawn = 0; return; }
    const pops = [], svgs = new Set(), segs = new Map(), morphs = new Set(), hearts = [];
    let listTouched = false, arrive = false;
    const anyMorph = morphLive.length > 0;
    const main = (firstUntil || arriveAt) ? document.querySelector("main.content") : null;
    for (const m of muts) {
      const t = m.target;
      if (snap && !listTouched && snap.list.contains(t)) listTouched = true;
      // a page being put in: the first of a visit, or (no view transitions) after a change of address
      if (main && !arrive && m.type === "childList" && m.addedNodes.length && (t === main || main.contains(t) || [...m.addedNodes].some(n => n === main || (n.nodeType === 1 && n.contains(main))))) arrive = true;
      if (anyMorph) { const e = t.nodeType === 1 ? t : t.parentElement, dm = e && e.isConnected ? e.closest(".dl-morph") : null; if (dm) morphs.add(dm); }
      if (m.type === "attributes" && m.attributeName === "aria-label" && t.nodeType === 1 && LIKED.test(t.getAttribute("aria-label") || "") && UNLIKED.test(m.oldValue || "") && !t.closest(".np")) hearts.push(t);
      if (m.type === "childList") {
        for (const n of m.addedNodes) if (n.nodeType === 1 && !n.classList.contains("m-ghost") && !n.classList.contains("m-pill") && n.matches(POP)) { if (!n.__grow) growing(n); pops.push(n); }
        for (const n of m.removedNodes) if (n.nodeType === 1 && !n.classList.contains("m-ghost") && n.matches(POP) && ![...m.addedNodes].some(a => a.nodeType === 1 && a.matches(POP))) popOut(n, t, m.nextSibling);
        const svg = t.nodeType === 1 ? (t.closest ? t.closest("svg") : null) : null;
        if (svg && svg.parentElement && svg.parentElement.closest(ICON)) svgs.add(svg);
      } else if (m.type === "attributes" && t.nodeType === 1 && t.parentElement && t.parentElement.matches(SEG)) {
        const g = t.parentElement, e = segs.get(g) || {};
        if (selNow(t) && !selWas(t, m.attributeName, m.oldValue)) e.to = t;
        else if (!selNow(t) && selWas(t, m.attributeName, m.oldValue)) e.from = t;
        segs.set(g, e);
      }
    }
    if (arrive) {
      const now = performance.now();
      if (firstUntil && now < firstUntil) { firstUntil = 0; const same = firstAt && textOf() < firstText * 1.5; if (!same) drawn = 0; choreo(same ? now - firstAt : 0); drawn = 0; }
      else if (arriveAt && now - arriveAt < 1500) choreo();
    }
    if (firstUntil && performance.now() > firstUntil) firstUntil = 0;
    if (listTouched && snap && performance.now() - snap.at < 2500) flip();
    for (const el of morphs) morph(el);
    if (!M.slideFrom) for (const h of hearts) burst(h);   // (moves.js throws the sparks as it is pressed)
    if (pops.length) popIn(pops);
    for (const [g, e] of segs) if (e.to && e.from && e.to !== e.from) { if (slides) slides.push([g, e.from, e.to]); else slide(g, e.from, e.to); }
    // (an icon's first drawing is not a change: only later ones pop)
    for (const s of svgs) { if (s.__mSeen) pop(s); s.__mSeen = true; }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "aria-selected", "aria-pressed", "aria-checked", "data-dl", "aria-label"] });
})();

// Menus and pop-ups grow out of the button that opened them (owner, 21 Dec, 3m1: "…"): the last tap is remembered, and a menu that appears just after it scales up from that point.
(() => {
  let tap = null;
  addEventListener('pointerdown', (e) => { tap = { x: e.clientX, y: e.clientY, at: performance.now() }; }, true);
  const MENUS = '.account-menu, .menu, .dd-menu, .dl-menu, .pb-menu, .song-menu, .k-sheet, .inv-pop:not(.shr)';
  const grow = (el) => {
    if (!tap || performance.now() - tap.at > 1500 || el.dataset.grown) return;
    // (measured where it will rest: at the first moment of its own opening a panel is still off the screen, and the point came out beside the button)
    el.style.setProperty('animation', 'none', 'important');
    const r = el.getBoundingClientRect(); el.style.removeProperty('animation'); if (!r.width) return;
    const m = new DOMMatrix(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform);
    // transform-origin is in the menu's own box, before its placement transform (the centred menus' translate(-50%, -50%))
    el.style.transformOrigin = `${tap.x - (r.left - m.e)}px ${tap.y - (r.top - m.f)}px`;
    el.dataset.grown = '1';   // (an attribute: the page writes the class itself, and wiped it)
  };
  // a page's More stays whole inside the window, above the player (3f7, 5d0): it goes up as far as it must, over its own button if need be, and only
  // when it is taller than all the room between the top bar and the player do its rows scroll
  const fit = (el) => {
    el.style.setProperty('animation', 'none', 'important');
    const box = (q) => { const e = document.querySelector(q), r = e && getComputedStyle(e).visibility !== 'hidden' ? e.getBoundingClientRect() : null; return r?.height ? r : null; };
    const bar = box('.player'), tabs = box('.rail'), feet = [bar, tabs].filter((r) => r && r.top > innerHeight / 2).map((r) => r.top);
    const foot = Math.min(innerHeight, ...feet) - 8, head = Math.min(foot, (box('.topbar')?.bottom ?? 0) + 8);
    el.style.maxHeight = `${Math.max(120, Math.floor(foot - head))}px`;
    const r = el.getBoundingClientRect(), up = Math.min(r.bottom - foot, r.top - head);
    if (up > 0) el.style.top = `${parseFloat(getComputedStyle(el).top) - up}px`;
    el.style.removeProperty('animation');
  };
  // pressed while the page still comes in: the part it hangs in is at its place at once. While a part moves it holds a fixed sheet too, and the sort list of a
  // phone stood above the screen until that was over (3f7, 25 Dec). Not what follows the scroll, nor what never ends.
  const land = (el) => {
    for (let p = el.parentElement; p && !p.matches('main.content, body'); p = p.parentElement)
      for (const a of p.getAnimations()) if (a.timeline === document.timeline && a.playState === 'running' && isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
  };
  new MutationObserver((list) => {
    for (const rec of list) for (const n of rec.addedNodes) {
      if (!(n instanceof Element) || n.classList.contains('m-ghost')) continue;   // (a closing copy keeps its place and its way back: fitted again, it lost both and opened once more, 24 Dec)
      for (const m of n.matches(MENUS) ? [n] : n.querySelectorAll?.(MENUS) ?? []) land(m);
      if (n.matches('.pb-menu')) fit(n);
      if (n.matches(MENUS)) grow(n); else n.querySelectorAll?.(MENUS).forEach(grow);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
