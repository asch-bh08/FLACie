// ==== A press shows at once (4u1, 28 Dec) ====
// Like, shuffle, repeat and saving a station went to the server and back before the button changed: on a slow line, or with a busy server, a press looked
// lost. Here the button wears its new state in the same frame; the server's own answer takes over when it comes, and when none comes the old state is back.
// Only the look of the pressed button: its label and what is played or kept stay the server's.
(() => {
  const WAIT = 6000;   // no answer after this long: the press did not arrive
  const HEART = /^(Add to|Remove from) liked songs$/;
  const TOGGLE = 'button[aria-label="Shuffle on"], button[aria-label="Shuffle off"], button[title="Shuffle on"], button[title="Shuffle off"], button.tuner-btn[aria-pressed], button.radio-star[aria-pressed]';
  const waiting = new WeakMap();

  /** What the button will be after one press: "on", "off", or null when that is not known here. */
  const next = (b, on) => {
    const label = b.getAttribute("aria-label") || "";
    if (HEART.test(label) || b.matches(TOGGLE)) return on ? "off" : "on";
    if (label === "Repeat off" && !on) return "on";     // then "all", then "one" (its own icon, the server's), then off
    if (label === "Repeat one" && on) return "off";
    return null;
  };
  const wear = (b, state) => { b.classList.toggle("on", state === "on"); if (b.dataset.now !== state) b.dataset.now = state; };
  const over = (b, w) => { clearTimeout(w.timer); w.mo.disconnect(); waiting.delete(b); delete b.dataset.now; };

  addEventListener("click", e => {
    const b = e.target instanceof Element && e.target.closest("button");
    if (!b || b.disabled || b.getAttribute("role") === "menuitem") return;
    let w = waiting.get(b);
    const state = next(b, b.classList.contains("on"));
    if (!state) { if (w) over(b, w); return; }
    if (!w) {
      w = { left: 0, state, said: b.classList.contains("on") };
      // the server's answer writes the class; mine are taken out of the list as they are made
      w.mo = new MutationObserver(() => {
        w.said = b.classList.contains("on");
        if (--w.left > 0) { wear(b, w.state); w.mo.takeRecords(); }   // pressed again meanwhile: the answer to an earlier press does not show
        else over(b, w);
      });
      w.mo.observe(b, { attributes: true, attributeFilter: ["class"] });
      waiting.set(b, w);
    }
    w.left++; w.state = state;
    wear(b, state); w.mo.takeRecords();
    clearTimeout(w.timer);
    w.timer = setTimeout(() => { b.classList.toggle("on", w.said); over(b, w); }, WAIT);
  }, true);
})();

// ---- one of several, and a switch by itself (4u1): a tab, a chip, an option in Settings is the chosen one in the same frame ----
// What is touched here is written down: where the server's answer says something else, or nothing at all, it is put back.
(() => {
  const WAIT = 6000, MARK = ["on", "sel", "active"], ARIA = ["aria-pressed", "aria-selected", "aria-checked"];
  const NOT = "[data-now], [data-key], [data-pip-toggle], [aria-haspopup], [aria-expanded], [role=menuitem], .player *, .retro *, .ipod-dock *, .ls-lyrics *, input";
  const markOf = (b) => MARK.find((c) => b.classList.contains(c)) || null;
  const chosen = (b) => !!markOf(b) || ARIA.some((a) => b.getAttribute(a) === "true");
  let last = null;
  const end = (keep) => {
    const w = last; if (!w) return; last = null; clearTimeout(w.timer); w.mo.disconnect();
    for (const [el, was] of w.was) for (const a in was) if (keep?.get(el)?.has(a)) continue; else if (was[a] === null) el.removeAttribute(a); else if (el.getAttribute(a) !== was[a]) el.setAttribute(a, was[a]);
  };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button, a.mood, a.k-btn-sm, .subnav a, .tabs a"); if (!b || b.disabled || b.matches(NOT) || !b.parentElement || b.tagName === "A" && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
    // pressed one after the other on a slow line, the answer to an earlier press comes after this one and put the earlier choice back for a moment (5b8, 1 Jan)
    const before = last?.queue && last.at === b.parentElement ? last.queue : []; end();
    const group = [...b.parentElement.children].filter((x) => x.tagName === b.tagName), on = group.filter(chosen), pick = group.length > 1 && on.length === 1 && (on[0] !== b || before.length > 0) && !group.some((x) => x.matches("[aria-haspopup]"));
    // by itself: only what says that it is a switch
    const alone = !pick && group.filter((x) => x.hasAttribute("aria-pressed")).length === 1 && b.hasAttribute("aria-pressed");
    const tick = !pick && !alone && b.getAttribute("role") === "menuitemcheckbox", knob = tick && b.querySelector(".switch");   // (the account menu's switches)
    if (!pick && !alone && !tick) return;
    const w = last = { was: new Map(), timer: setTimeout(() => end(), WAIT), mo: null, at: b.parentElement, queue: pick ? [...before, b] : null }, m0 = pick && markOf(on[0]);
    const set = (el, state, mark) => {
      if (!w.was.has(el)) { const was = {}; for (const a of ["class", ...ARIA]) if (a === "class" || el.hasAttribute(a)) was[a] = el.getAttribute(a); w.was.set(el, was); }
      if (mark) el.classList.toggle(mark, state); for (const a of ARIA) if (el.hasAttribute(a)) el.setAttribute(a, String(state));
    };
    if (tick) { const to = !chosen(b); set(b, to, null); if (knob) set(knob, to, "on"); }
    else if (pick) { if (on[0] !== b) set(on[0], false, m0); set(b, true, m0); } else set(b, !chosen(b), markOf(b) || (b.classList.contains("chip") ? "on" : null));
    // the answer: what the server wrote itself stays as it wrote it, the rest is as it was before the press, each mark by itself (1 Jan: the DJ's mic, lit by its
    // class first, kept this page's own "pressed" when it had stopped listening before the server ever wrote one)
    w.mo = new MutationObserver((ms) => { if (last !== w) return; const keep = new Map(); for (const m of ms) keep.set(m.target, (keep.get(m.target) ?? new Set()).add(m.attributeName));
      const now = pick && group.find((x) => keep.has(x) && chosen(x)), i = now ? w.queue.indexOf(now) : -1;
      if (i < 0 || i === w.queue.length - 1) return end(keep);
      // the answer to an earlier press: noted as what the server says, and the last one pressed stays the chosen one
      w.queue.splice(0, i + 1);
      for (const [el, as] of keep) { const was = w.was.get(el) ?? {}; for (const a of ["class", ...ARIA]) if (as.has(a) || !(a in was) && el.hasAttribute(a)) was[a] = el.getAttribute(a); w.was.set(el, was); }
      for (const x of group) if (x !== b && chosen(x)) set(x, false, m0); set(b, true, m0); w.mo.takeRecords(); });
    for (const el of pick ? group : w.was.keys()) w.mo.observe(el, { attributes: true, attributeFilter: ["class", ...ARIA] });
  }, true);
})();

// ---- the look and an emptied search box need no answer: the browser does both itself, and tells the server after (4u1) ----
addEventListener("click", (e) => {
  const b = e.target instanceof Element && e.target.closest("[data-look], .sbox [aria-label='Clear search'], .x-clear"); if (!b) return;
  if (b.dataset.look) { const i = b.dataset.look.indexOf(":"); try { window.flacieUi.set(JSON.stringify({ ...JSON.parse(window.flacieUi.get()), [b.dataset.look.slice(0, i)]: b.dataset.look.slice(i + 1) })); } catch { } return; }
  const box = b.parentElement.querySelector("input"); if (box) box.value = "";
}, true);

// ---- anything pressed stays pressed until something comes, and breathes when that takes longer (4u1) ----
(() => {
  const PRESS = "button, [role=button], a[href^='/'], .card-open", NOT = ".player [data-key], [data-now], .retro *, .ipod-dock *, .ls-lyrics *, .scrim, [data-pip-toggle], input";
  let on = null, stop = 0, mo = null;
  const over = () => { clearTimeout(stop); mo?.disconnect(); mo = null; if (on) delete on.dataset.wait; on = null; };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(PRESS); if (!b || b.disabled || b.matches(NOT) || !("live" in document.documentElement.dataset)) return;
    over(); on = b; const player = document.querySelector(".player");
    // anything drawn outside the player's bar (its clock ticks by itself) is an answer, in Now Playing and dialogs too, which stand outside the page (a side chosen
    // there stayed dim for five seconds, 28 Dec, 4u2), and so is the song's name in the tab
    const ticks = (n) => player?.contains(n) || !!(n.nodeType === 1 ? n : n.parentElement)?.closest(".ls-times, .ls-side-times, .ls-lyrics, .menu-soon");
    b.dataset.wait = ""; stop = setTimeout(over, 5000);
    // Watched from the press on: a near server answers within the same frame, and the tab stayed dim (28 Dec, 4u2). What the press itself changes is not the
    // answer: until it has been handled only words and parts coming or going count, and never this page's own shapes.
    let first = true; const own = (n) => n.nodeType === 1 && n.matches(".menu-soon, .np-soon, .part-soon, .m-ghost, .toast");
    const answer = (m) => m.type === "characterData" ? !ticks(m.target) : m.type === "childList" && !ticks(m.target) && ![...m.addedNodes, ...m.removedNodes].every(own);
    const told = (m) => m.type !== "attributes" ? answer(m) : m.target !== b ? !ticks(m.target) && m.attributeName !== "style" : m.attributeName !== "data-wait" && m.attributeName !== "style";
    mo = new MutationObserver((ms) => { if (ms.some(first ? answer : told)) over(); });
    const see = { childList: true, subtree: true, characterData: true }; mo.observe(document.head, see); mo.observe(document.body, { ...see, attributes: true, attributeFilter: ["class", "aria-expanded", "aria-pressed", "disabled"] });
    setTimeout(() => { if (on !== b) return; if (mo.takeRecords().some(answer)) over(); else first = false; });
  }, true);
})();

// ---- a menu that is still on its way: its empty shape stands where that menu opened last time, from the press on until the real one is there (4u1) ----
// The shapes are kept in this browser; a menu never opened here before gets a plain one at its button's edge.
(() => {
  const BTN = "button[aria-haspopup=menu], button[aria-haspopup=listbox], button[aria-haspopup=dialog]", MENU = ".menu, .dd-menu, .dl-menu, .account-menu, .pb-menu, .np-menu, .song-sheet, .dj-pop, .devpop, .inv-pop, .ls-volpill-pop", KEEP = "flacie.menus";
  let seen; try { seen = new Map(JSON.parse(localStorage.getItem(KEEP) || "[]")); } catch { seen = new Map(); }
  const keyOf = (b) => [...b.classList].filter((c) => !/^(on|open|busy)$/.test(c)).join(".") + "|" + (b.closest(".player, .np, .x-bar, .tracks, .topbar")?.classList[0] || "") + "|" + (innerWidth > 760);
  let ghost = null, mo = null, end = 0;
  // The stand-in and the real one are one move (5d2, 1 Jan: an empty box at full size, and then the real one grew out of the button once more): the stand-in opens
  // with the move the real one had last time, and the real one goes on from where that has come to. Kept with the shape: that move and the real one's classes.
  // (a menu made of cards, the song menu, has no ground itself: its first card's is the stand-in's, which was see-through)
  const bare = (s) => s.backgroundImage === "none" && /^(transparent|rgba\(.*,\s*0\))$/.test(s.backgroundColor);
  const moveOf = (m) => { const s = getComputedStyle(m), card = bare(s) && m.firstElementChild; return { card: card ? [...card.classList].join(" ") : "", cls: [...m.classList].join(" "), an: s.animationName.split(",")[0].trim(), ms: s.animationDuration.split(",")[0].trim(), ease: s.animationTimingFunction.split(/,(?![^(]*\))/)[0].trim(), org: s.transformOrigin }; };
  const depth = (b, m) => { let n = 0; for (let e = b.parentElement; e && !e.contains(m); e = e.parentElement) n++; return n; };
  // its colours as they are now (Now Playing's follow the song): read from an empty one of its kind, put in and out in the same breath
  const wear = (g, b, k) => {
    if (!k.cls) return; let at = b.parentElement; for (let i = k.up2 ?? 0; i > 0 && at?.parentElement; i--) at = at.parentElement; if (!at) return;
    const x = document.createElement("div"); x.className = k.cls + " m-ghost"; x.dataset.gone = ""; x.setAttribute("aria-hidden", "true"); if (k.card) { x.append(document.createElement("div")); x.firstChild.className = k.card; }
    if (x.matches(".song-sheet")) window.flacieRowTint?.(b, x); if (x.matches(".dj-pop")) window.flacieDjWear?.(x);   // (without them it came in the page's teal and turned into the cover's colour, 5d2)
    at.append(x); const s = getComputedStyle(k.card ? x.firstChild : x);
    for (const p of ["backgroundColor", "backgroundImage", "border", "borderRadius", "boxShadow", "backdropFilter"]) g.style[p] = s[p]; x.remove();
  };
  const open1 = (g, k, e, b, left, top) => {
    g.__t0 = performance.now(); if (!k.an || k.an === "none") return; let org = k.org;
    if (k.an === "k-from-tap") { const r = b.getBoundingClientRect(), key = !e.detail; org = `${(key ? r.left + r.width / 2 : e.clientX) - left}px ${(key ? r.top + r.height / 2 : e.clientY) - top}px`; }
    g.style.transformOrigin = org; g.style.animation = `${k.an} ${k.ms} ${k.ease} backwards`;
  };
  const real = () => [...document.querySelectorAll(MENU + ", [role=dialog]")].filter((x) => !x.matches(".m-ghost, .np, [hidden]") && x.getClientRects().length).pop();
  const gone = () => { mo?.disconnect(); mo = null; clearTimeout(end); ghost = null; for (const g of document.querySelectorAll(".menu-soon")) g.remove(); };
  // the real one is there: the shape stays until that one is really moving on the screen and then fades under it. Taken away at once, a busy device showed
  // the bare page for half a second between the two (4t4, 1 Jan)
  const over = () => {
    const g = ghost; ghost = null; mo?.disconnect(); mo = null; clearTimeout(end); if (!g?.isConnected) return; const t0 = performance.now(), n = real();
    if (n) { n.style.setProperty("--m-came", `${-Math.round(t0 - g.__t0)}ms`); n.dataset.came = ""; }
    const look = () => {
      if (!g.isConnected) return; const m = real(), moves = m?.getAnimations({ subtree: true }) ?? [];
      if (performance.now() - t0 < 600 && (!m || moves.length && !moves.some((a) => a.currentTime > 0))) return requestAnimationFrame(look);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return g.remove();
      const f = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" }); f.onfinish = f.oncancel = () => g.remove();
    };
    look();
  };
  // the button as it stands at rest: pressed, it is drawn a little smaller round its middle
  const rest = (b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { right: x + b.offsetWidth / 2, top: y - b.offsetHeight / 2, bottom: y + b.offsetHeight / 2 }; };
  // where it opened: beside its button, or (a sheet over the whole width) at its place on the screen
  const learn = (b, key) => {
    const m = [...document.querySelectorAll(MENU)].filter((x) => !x.matches(".m-ghost") && x.getClientRects().length).pop(); if (!m) return;
    const r = m.getBoundingClientRect(), a = rest(b), sheet = r.width > innerWidth * .85;
    if (r.width > 60 && r.height > 40) seen.set(key, { sheet, w: r.width, h: r.height, x: sheet ? r.left : r.right - a.right, lo: Math.min(8, Math.round(r.top)), hi: Math.min(8, Math.round(innerHeight - r.bottom)), y: sheet ? innerHeight - r.bottom : r.top >= a.top ? r.top - a.bottom : null, up: a.top - r.bottom, up2: depth(b, m), ...moveOf(m) });
    try { localStorage.setItem(KEEP, JSON.stringify([...seen].slice(-40))); } catch { }
  };
  // the account's panel stands at the screen's edge, not under its button: opened for the first time, an empty one of its kind says where (5d2: a small box
  // by the button first, and then the panel over the whole height)
  const panel = (b) => {
    if (!b.matches(".avatar-btn")) return null; const x = document.createElement("div"); x.className = "account-menu am-more"; x.setAttribute("aria-hidden", "true"); x.style.visibility = "hidden";
    b.parentElement.append(x); const m = moveOf(x); x.style.setProperty("animation", "none", "important"); const r = x.getBoundingClientRect(), a = rest(b), side = r.height > innerHeight * .85, sheet = r.width > innerWidth * .85; x.dataset.gone = ""; x.remove();   // (data-gone: motion.js leaves no closing copy of it, an empty one lay over the opening panel)
    const h = side ? r.height : Math.min(420, innerHeight * .5); return r.width < 60 ? null : { sheet, w: r.width, h, x: sheet ? r.left : r.right - a.right, lo: Math.min(8, Math.round(r.top)), hi: side ? 0 : 8, y: sheet ? innerHeight - r.top - h : r.top - a.bottom, up: 6, up2: 0, ...m, card: "", cls: "account-menu am-more" };
  };
  const plain = (b) => innerWidth <= 760 ? { sheet: true, w: innerWidth, h: Math.min(420, innerHeight * .5), x: 0, y: 0 } : { sheet: false, w: Math.max(b.matches("[aria-haspopup=dialog]") ? 320 : 220, b.offsetWidth), h: 236, x: b.matches("[aria-haspopup=listbox]") ? Math.max(220, b.offsetWidth) - b.offsetWidth : 0, y: b.getBoundingClientRect().top > innerHeight * .6 ? null : 6, up: 6 };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(BTN); gone(); if (!b || b.disabled || b.getAttribute("aria-expanded") !== "false") return;
    const key = keyOf(b), open = () => b.getAttribute("aria-expanded") === "true", k = seen.get(key) || panel(b) || plain(b);
    // gone once the real one shows; learnt once its opening move is over
    mo = new MutationObserver(() => { if (!b.isConnected) return gone(); if (!open()) return; over(); setTimeout(() => { if (b.isConnected && open()) learn(b, key); }, 600); });
    mo.observe(b, { attributes: true, attributeFilter: ["aria-expanded"] }); end = setTimeout(gone, 6000);
    if (k) {
      const a = rest(b), g = ghost = document.createElement("div"); g.className = "menu-soon" + (k.sheet ? " sheet" : ""); g.setAttribute("aria-hidden", "true");
      let left = k.sheet ? k.x : a.right + k.x - k.w, top = k.sheet ? innerHeight - k.y - k.h : k.y === null ? a.top - k.up - k.h : a.bottom + k.y;
      if (!k.sheet && top + k.h > innerHeight - (k.hi ?? 8)) top = Math.max(k.lo ?? 8, innerHeight - (k.hi ?? 8) - k.h);
      left = Math.max(0, Math.min(left, innerWidth - k.w)); g.style.cssText = `left:${left}px;top:${top}px;width:${k.w}px;height:${k.h}px`;
      for (let i = 0, n = Math.min(9, Math.floor((k.h - 12) / 44)); i < n; i++) g.append(document.createElement("i"));
      wear(g, b, k); open1(g, k, e, b, left, top); document.body.append(g);
    }
  }, true);
  // and a button that does not say so but brought a dialog last time (What's this song?, Share): the dialog's empty shape where it stood
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button"); if (!b || b.disabled || b.matches("[aria-haspopup], [aria-expanded], [data-np], [data-key], .scrim, .np *, .retro *, .ipod-dock *") || !("live" in document.documentElement.dataset)) return;
    const key = "dialog|" + (b.getAttribute("aria-label") || b.textContent).trim().slice(0, 40) + "|" + (innerWidth > 760), k = seen.get(key), DLG = "[role=dialog]:not(.np, .dj-pop, .m-ghost, [hidden])", had = new Set(document.querySelectorAll(DLG));
    if (had.size) return;
    const there = () => [...document.querySelectorAll(DLG)].find((d) => d.getClientRects().length), save = () => { try { localStorage.setItem(KEEP, JSON.stringify([...seen].slice(-40))); } catch { } };
    if (k) {
      const g = ghost = document.createElement("div"), full = k.w >= k.vw * .95 && k.h >= k.vh * .8; g.className = "menu-soon" + (full ? " full" : ""); g.setAttribute("aria-hidden", "true");
      g.style.cssText = full ? "inset:0" : `left:${Math.max(0, k.x + (innerWidth - k.vw) / 2)}px;top:${Math.max(0, k.y + (innerHeight - k.vh) / 2)}px;width:${Math.min(k.w, innerWidth)}px;height:${Math.min(k.h, innerHeight)}px`;
      if (!full) for (let i = 0, n = Math.min(9, Math.floor((k.h - 12) / 44)); i < n; i++) g.append(document.createElement("i"));
      if (!full) { wear(g, b, k); open1(g, k, e, b, parseFloat(g.style.left), parseFloat(g.style.top)); } else g.__t0 = performance.now(); document.body.append(g);
    }
    mo = new MutationObserver(() => { const d = there(); if (!d) return; over(); setTimeout(() => { if (!d.isConnected) return; const r = d.getBoundingClientRect(); if (r.width > 60 && r.height > 40) { seen.set(key, { x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, up2: depth(b, d), ...moveOf(d) }); save(); } }, 600); });
    // (it did not come this time: not promised again)
    mo.observe(document.body, { childList: true, subtree: true }); end = setTimeout(() => { gone(); if (seen.delete(key)) save(); }, 3000);
  }, true);
  for (const ev of ["pagehide", "resize"]) addEventListener(ev, gone); addEventListener("keydown", (e) => { if (e.key === "Escape") gone(); });
  addEventListener("pointerdown", (e) => { if (ghost) ghost.remove(); }, true);
})();

// ---- a song asked for: the ring runs round the play button from the press on, not from when the server has answered (4u1) ----
(() => {
  const PLAY = ".track-main, .sr-go, .pb-play, .shelf-play, .song-card, .k-play, .sc-play, .sc-go, .detail-play, .dv-moment, .q-row, .pb-sq[aria-label=Shuffle], [data-plays]"; let t = 0, row = null, rowEnd = 0;
  const calm = () => { clearTimeout(rowEnd); if (row) delete row.dataset.soon; row = null; };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(PLAY); if (!b || b.disabled || b.closest(".select, .selecting") || !("live" in document.documentElement.dataset)) return;
    const html = document.documentElement, audio = document.querySelector("audio"), src = audio?.src;
    // its own row or card says it too, until the song is there
    calm(); row = b.closest(".track, .q-item") || b; row.dataset.soon = ""; rowEnd = setTimeout(calm, 4000); for (const ev of ["loadstart", "playing"]) audio?.addEventListener(ev, calm, { once: true });
    if (html.classList.contains("buffering")) return;
    html.classList.add("buffering"); clearInterval(t); const t0 = performance.now();
    // the player takes it off when the song has its data; when no other song came, it goes by itself
    t = setInterval(() => { const a = document.querySelector("audio"); if (!html.classList.contains("buffering") || a?.src !== src) return clearInterval(t); if (performance.now() - t0 > 3000) { clearInterval(t); if (!a || a.paused || a.readyState > 2) html.classList.remove("buffering"); } }, 250);
  }, true);
})();

// ---- what a press closes is closed in the same frame (4u1): a menu by its own button, by a press beside it, by its cross or by a choice that ends it ----
// The server takes it out when it hears of it. Never heard, it is there again.
(() => {
  const WAIT = 6000, POP = ".menu, .account-menu, .devpop, .dd-menu, .dl-menu, .ls-volpill-pop, .dj-pop, .pb-menu, .chm, .inv-pop, .np-menu";
  const is = (e) => e && !e.matches(".m-ghost, [data-gone]");
  const away = (e) => { if (!is(e)) return; if (e.matches(POP)) window.flacieMotion?.popOut?.(e); e.dataset.gone = ""; setTimeout(() => e.removeAttribute("data-gone"), WAIT); };
  const inside = (e) => e.matches(POP) ? e : [...e.querySelectorAll(POP)].find(is);
  // (flacie.js: a press outside, or Escape, for the ones it watches)
  window.flaciePress = { close(selector) { for (const e of document.querySelectorAll(selector)) { const p = inside(e); if (p) return away(p); } } };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button, a[role=menuitem]"); if (!b || b.disabled || !("live" in document.documentElement.dataset) || b.closest(".retro, .ipod-dock")) return;
    if (b.matches(".scrim:not(.sbox-scrim)")) { const p = [...b.parentElement.children].map((x) => x !== b && inside(x)).find(Boolean); if (p) { away(p); away(b); } return; }
    if (b.matches("[aria-haspopup][aria-expanded=true]")) { const p = inside(b.parentElement) || b.matches(".bar-dj, .ls-dj") && document.querySelector(".dj-pop"); if (p) { away(p); const s = p.parentElement.querySelector(":scope > .scrim"); if (s) away(s); } return; }
    const p = b.closest(POP); if (!p) return;
    if (b.matches("[role=option]")) {
      // the choice stands in the closed list at once
      const val = p.parentElement?.querySelector(".dd-val"), said = b.querySelector("span")?.textContent, was = val?.firstChild?.nodeValue, node = val?.firstChild;
      if (node?.nodeType === 3 && said) { node.nodeValue = said; setTimeout(() => { if (p.isConnected && node.nodeValue === said) node.nodeValue = was; }, WAIT); }
      away(p);
    } else if (b.matches("[data-closes], .am-close, .k-close, a.k-slot, a.am-toggle")) { away(p); const s = p.parentElement?.querySelector(":scope > .scrim"); if (s) away(s); }
  }, true);
})();

// ---- a part of the page that opens under its button, and the filters that are taken off (4u1): the room it took last time is there at once, and shut it is gone at once ----
(() => {
  const WAIT = 6000, KEEP = "flacie.parts", BTN = "button[aria-expanded]:not([aria-haspopup], [role=menuitem], .top-burger, .retro *, .ipod-dock *)";
  let seen; try { seen = new Map(JSON.parse(localStorage.getItem(KEEP) || "[]")); } catch { seen = new Map(); }
  const isOpen = (b) => /^true$/i.test(b.getAttribute("aria-expanded")), keyOf = (b) => [...b.classList].filter((c) => !/^(on|open|sel)$/.test(c)).join(".") + "|" + location.pathname.split("/")[1] + "|" + (innerWidth > 760), opened = new WeakMap();
  // from the button: so many steps up, then so many elements on
  const place = (b, up, on) => { let e = b; while (e && up--) e = e.parentElement; while (e && on--) e = e.nextElementSibling; return e; };
  const find = (b, el) => { let up = 0; for (let e = b; e && up < 5; e = e.parentElement, up++) if (e.parentElement === el.parentElement) { let on = 0; for (let n = e; n && on < 6; n = n.nextElementSibling, on++) if (n === el) return { up, on }; } return null; };
  const shut = (e) => { e.dataset.shut = ""; setTimeout(() => e.removeAttribute("data-shut"), WAIT); };
  addEventListener("click", (e) => {
    if (!(e.target instanceof Element) || !("live" in document.documentElement.dataset)) return;
    const off = e.target.closest(".x-chip, .x-reset"); if (off) { for (const c of off.matches(".x-reset") ? off.parentElement.children : [off]) shut(c); return; }
    const b = e.target.closest(BTN); if (!b || b.disabled) return;
    if (isOpen(b)) { const p = opened.get(b) || document.getElementById(b.getAttribute("aria-controls") || " "); if (p?.isConnected) shut(p); return; }
    const key = keyOf(b), k = seen.get(key); let soon = null; const added = [];
    if (k) {
      const at = place(b, k.up, k.on - 1); soon = document.createElement("div"); soon.className = "part-soon"; soon.setAttribute("aria-hidden", "true"); soon.style.height = k.h + "px";
      for (let i = 0, n = Math.min(4, Math.floor(k.h / 40)); i < n; i++) soon.append(document.createElement("i"));
      if (at) at.after(soon);
    }
    const root = b.closest("main, .np, body"), end = () => { mo.disconnect(); clearTimeout(t); soon?.remove(); }, t = setTimeout(end, WAIT);
    const mo = new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n !== soon && !soon?.contains(n) && !n.matches(".m-ghost, .m-pill")) added.push(n);
      if (!b.isConnected) return end(); if (!isOpen(b)) return; end();
      const el = added.find((n) => n.isConnected && find(b, n)); if (!el) return; opened.set(b, el);
      setTimeout(() => { const w = el.isConnected && find(b, el); if (!w || !w.on || !el.offsetHeight || getComputedStyle(el).position === "absolute") return; seen.set(key, { ...w, h: el.offsetHeight }); try { localStorage.setItem(KEEP, JSON.stringify([...seen].slice(-30))); } catch { } }, 500);
    });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-expanded"] });
  }, true);
})();

// ---- the cross in a search box empties it at once (4u1); the server's own empty word comes after ----
addEventListener("click", (e) => {
  const b = e.target instanceof Element && e.target.closest('button[aria-label="Clear search"]'), i = b && b.closest("label, form, .searchbox, .top-search")?.querySelector("input"); if (!i?.value || !("live" in document.documentElement.dataset)) return;
  const was = i.value; i.value = ""; setTimeout(() => { if (b.isConnected && !i.value && document.activeElement !== i) i.value = was; }, 6000);
}, true);

// ---- a button that only turns one class of a big part does it in the press itself (4u1): the menu at the side folds to its icons, Now Playing's sides change places ----
addEventListener("click", (e) => {
  const FLIPS = [[".top-burger", ".app", "collapsed"], [".np-swap", ".np", "swapped"]];
  const hit = e.target instanceof Element && FLIPS.find(([b]) => e.target.closest(b)), el = hit && document.querySelector(hit[1]); if (!el || !("live" in document.documentElement.dataset)) return;
  const was = el.className; el.classList.toggle(hit[2]); const now = el.className;
  const mo = new MutationObserver(() => { mo.disconnect(); clearTimeout(t); }), t = setTimeout(() => { mo.disconnect(); if (el.className === now) el.className = was; }, 6000);
  mo.observe(el, { attributes: true, attributeFilter: ["class"] });
}, true);

// ---- Up next: a song moved or taken out stands at its new place in the same frame (4u1) ----
// The rows are the server's and have no name of their own: it writes the songs into them anew. So they are only pushed about here, and stand as they were the moment it has
// written. A press made before that waits for it and is then given to the row its song has come to: sent at once it would have meant the song that stood there.
(() => {
  const ACT = ".q-edit > button", WAIT = 6000; let st = null, mine = false;
  const rows = (l) => [...l.querySelectorAll(":scope > .q-item")].filter((x) => x.querySelector(".q-remove"));
  const clear = (l) => { for (const x of l.querySelectorAll(":scope > .q-item")) { x.style.transform = ""; delete x.dataset.moved; delete x.dataset.gone; } };
  const end = () => { if (!st) return; clearTimeout(st.t); st.mo.disconnect(); clear(st.list); st = null; };
  const names = (l) => rows(l).map((x) => x.querySelector(".q-remove").getAttribute("aria-label")).join("\n");   // (a row's download line changes by itself: that is no answer)
  const paint = () => {
    clear(st.list); const all = rows(st.list), order = [...all], out = new Set();
    for (const op of st.ops) {
      const li = all.find((x) => !out.has(x) && x.querySelector(op.act)?.getAttribute("aria-label") === op.label), i = order.indexOf(li); if (i < 0) continue; order.splice(i, 1);
      if (op.act === ".q-remove") out.add(li); else order.splice(op.act === ".q-top" ? 0 : Math.max(0, i + (op.act === ".q-up" ? -1 : 1)), 0, li);
    }
    const top = all.map((x) => x.offsetTop); st.order = order; st.top = new Map(all.map((x, i) => [x, top[i]]));
    order.forEach((x, i) => { const by = top[i] - top[all.indexOf(x)]; if (by) { x.dataset.moved = ""; x.style.transform = `translateY(${by}px)`; } }); for (const x of out) x.dataset.gone = "";
    setTimeout(() => window.flacieMotion?.still?.());
  };
  // an answer that comes while the rows still glide: each song goes on from where it is, in the row that is now its own
  const glide = () => {
    const now = rows(st.list), from = (st.order || []).map((x) => x.isConnected && x.dataset.moved !== undefined ? st.top.get(x) + new DOMMatrix(getComputedStyle(x).transform).m42 : null);
    clear(st.list);
    from.forEach((y, i) => { const by = y === null || !now[i] ? 0 : y - now[i].offsetTop; if (Math.abs(by) > 1) now[i].animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2, .8, .2, 1)" }); });
  };
  const said = () => {
    const now = names(st.list); if (now === st.names) return; st.names = now; glide();
    st.ops.shift(); clearTimeout(st.t); st.t = setTimeout(end, WAIT);
    while (st.ops.length) {
      const op = st.ops[0], b = [...st.list.querySelectorAll(op.act)].find((x) => x.getAttribute("aria-label") === op.label);
      if (b && !b.disabled) { paint(); st.mo.takeRecords(); mine = true; b.click(); mine = false; return; }
      st.ops.shift();
    }
    end();
  };
  addEventListener("click", (e) => {
    const b = !mine && e.target instanceof Element && e.target.closest(ACT); if (!b || b.disabled || !b.closest(".q-item")?.querySelector(".q-remove") || !("live" in document.documentElement.dataset)) return;
    const list = b.closest(".q-item").parentElement; if (st && st.list !== list) end();
    const op = { act: "." + ["q-up", "q-down", "q-top", "q-remove"].find((c) => b.classList.contains(c)), label: b.getAttribute("aria-label") };
    if (st) { e.stopPropagation(); st.ops.push(op); paint(); return; }
    st = { list, ops: [op], names: names(list), t: setTimeout(end, WAIT), mo: new MutationObserver(() => said()) }; paint(); st.mo.observe(list, { childList: true, subtree: true, characterData: true });
  }, true);
})();
