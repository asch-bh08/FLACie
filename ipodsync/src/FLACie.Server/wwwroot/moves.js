// ==== The owner's picks from the two moving mockups (17 Dec, 1y4, 2a1, 2a6), the parts moves.css cannot do. motion.js runs the page changes and calls in here:
//  1A  a page with a big cover lands: its name springs up, its buttons pop, its songs fly in from the right
//  3A  going from one tab to another slides the pages past, the covers trailing behind
//  4A  searching sifts: what no longer matches is knocked out sideways and the rest close up with a bounce
//  5A  heart, play, shuffle, download and switches jump and throw a few small sparks (gentler than the mockup, as asked)
//  8F  what was waited for flies out of the spinning circle into its place
//  10A a cover leans towards the mouse with a light sliding over it (gentler)
//  11B every button, in every page, menu and pop-up, steps forward under the mouse, gives under a finger and springs back
// Settings → Animations off, or a computer asking for less motion: none of it runs.
(() => {
  const M = window.flacieMotion; if (!M) return;
  const on = () => M.on() && !/^\/(retro|ipod)\b/i.test(location.pathname), root = document.documentElement;
  let SP = "cubic-bezier(.34, 1.4, .64, 1)"; const OUT = "cubic-bezier(.16, 1, .3, 1)";
  // the spring is in moves.css: read once the page is in, before anything moves (read while it loads, it made the browser lay the page out twice, 3y7)
  const spring = () => { SP = getComputedStyle(root).getPropertyValue("--mv-spring").trim() || SP; };
  if (document.readyState === "complete") spring(); else addEventListener("load", spring);
  const seen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight ? r : null; };
  const go = (el, from, duration, delay = 0, easing = SP) => { const a = el.animate([from, { opacity: 1, offset: .3 }, { opacity: 1, transform: "none" }], { duration, delay, easing, fill: "backwards" }); a.id = "mv"; return a; };

  // ---- 3A: which way the pages go, when both are tabs ----
  const tabAt = path => [...document.querySelectorAll(".rail a[href]")].findIndex(a => a.getAttribute("href") === path);
  M.slideFrom = from => {
    const a = tabAt(from), b = tabAt(location.pathname), yes = on() && a >= 0 && b >= 0 && a !== b;
    root.classList.toggle("vt-slide", yes);
    root.classList.toggle("vt-left", yes && b < a);   // (a class only the two pictures read: a variable on the root is handed down to everything on the page, and
    // the browser worked out the style of all of it again at every press, 0.1 s on a PC, 0.3 to 0.4 s on a phone, 27 Dec)
    M.dir = yes ? (b > a ? 1 : -1) : 0;
    return yes;
  };

  // ---- 1A: the rest of the page lands after the cover. True when this page has one ----
  M.land = main => {
    const head = main.querySelector(".detail-head, .pl-hero"); if (!head || !on()) return false;
    const t = 220, quiet = el => { for (const a of el.getAnimations()) if (a.animationName) a.cancel(); };
    const h1 = head.querySelector("h1"), facts = head.querySelectorAll(".detail-artist, .detail-facts, .pl-facts, .eyebrow"), btns = [...head.querySelectorAll("button, a.btn, a.k-btn")].filter(e => seen(e) && !e.matches(".liked-four ~ * .pb-play, .liked-four ~ .pb-play") /* one of the four squares: there with them (4i6) */);
    const rows = [...main.querySelectorAll(".track, .grid > .card, .row-scroll > .card")].filter(seen).slice(0, 14);
    if (h1) { h1.style.transformOrigin = "0 100%"; go(h1, { opacity: 0, transform: "translateY(52px) rotate(4deg)" }, 900, t); }
    facts.forEach(e => go(e, { opacity: 0, transform: "translateY(24px)" }, 620, t + 140, OUT));
    btns.forEach((e, i) => go(e, { opacity: 0, transform: "scale(.25)" }, 780, t + 220 + i * 70));
    const far = Math.min(180, innerWidth * .4);
    rows.forEach((e, i) => { quiet(e); go(e, { opacity: 0, transform: `translateX(${far}px)` }, 780, t + 320 + i * 60); });
    root.classList.add("mv-land"); clearTimeout(M.landT); M.landT = setTimeout(() => root.classList.remove("mv-land"), t + 320 + rows.length * 60 + 800);
    M.landed = { at: performance.now(), rows: rows.length, buttons: btns.length };
    return true;
  };

  // ---- sparks and the jump (5A) ----
  const BURST = ".play, .ls-play, .pl-play, .detail-play, .graph-play, .pc-bar-play, .detail-shuffle, .pl-shuffle, .fav, .ls-heart, .ls-dock-heart, .dl-morph, .switch, .k-switch, [role=switch], [aria-label^='Shuffle'], [aria-label^='Repeat'], [aria-label^='Add to liked songs']";
  // off (owner, 21 Dec, 3o5: "…"): presses keep their jump, without the sparks
  const SPARKS = false;
  const sparks = el => {
    if (!SPARKS) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    const b = document.createElement("span"); b.className = "m-burst"; b.setAttribute("aria-hidden", "true");
    b.style.left = r.left + r.width / 2 + "px"; b.style.top = r.top + r.height / 2 + "px"; document.body.append(b);
    const rx = Math.min(r.width, 120) / 2 + 12, ry = r.height / 2 + 12;
    for (let i = 0; i < 9; i++) {
      const d = b.appendChild(document.createElement("i")), a = i / 9 * 6.283 - 1.571 + Math.random() * .4, k = 1 + (i % 3) * .16, x = Math.cos(a), y = Math.sin(a);
      d.animate([{ transform: `translate(${x * rx * .7}px, ${y * ry * .7}px) scale(.3)`, opacity: 0 }, { opacity: 1, offset: .2 }, { transform: `translate(${x * rx * k * 1.15}px, ${y * ry * k * 1.15}px) scale(1)`, opacity: .9, offset: .6 }, { transform: `translate(${x * rx * k * 1.35}px, ${y * ry * k * 1.35 + 5}px) scale(.2)`, opacity: 0 }],
        { duration: 560, easing: "cubic-bezier(.2, .7, .3, 1)", fill: "both" });
    }
    setTimeout(() => b.remove(), 620); M.bursts = (M.bursts || 0) + 1;
  };

  // ---- 11B: every button. The scale and translate properties, not transform, so a button's own transform is left alone ----
  const BTN = "button, a.btn, a.k-btn, a.k-btn-sm, a.chip, .chip, summary, [role=button], [role=menuitem], [role=tab], .rail a, .switch, .k-switch";
  const OWN = ".viz-tile, .bar-song, .top-chip, .ipod, .opair-item, .odial *, .htri-sel-art, .skel, input, .ls-lyrics *, .np-seek *";
  const btnOf = t => { const b = t instanceof Element ? t.closest(BTN) : null; return b && !b.matches(OWN) && !b.closest(".retro, .ipod-dock") && !b.disabled ? b : null; };
  // a wide row or card moves a little, a small button more: the edge moves about the same few pixels
  // (its laid out width: on the screen a row of a menu that is still growing out of its button is a tenth as wide, so it was swollen by 9 % and ran out of the menu, 23 Dec)
  const amount = (b, px) => Math.min(.12, px * 2 / Math.max(b.offsetWidth || b.getBoundingClientRect().width, 24));
  const set = (b, scale, lift, duration, easing, dip) => {
    const now = getComputedStyle(b), was = { scale: now.scale, translate: now.translate }; if (b.__mv) b.__mv.cancel();
    const rest = scale === 1 && !lift;
    const to = { scale: String(scale), translate: `0 ${-lift}px` };
    const a = b.__mv = b.animate(dip ? [{ ...was, easing: "ease-out" }, { scale: String(dip), translate: "0 0", offset: .14, easing }, to] : [was, to], { duration, easing: dip ? "linear" : easing, fill: rest ? "none" : "forwards" }); a.id = "mv-btn";
    if (rest) { const done = () => { if (b.__mv === a) b.__mv = null; }; a.finished.then(done, done); }
  };
  let over = null, down = null, downAt = 0;
  const fine = e => e.pointerType === "mouse";
  document.addEventListener("pointerover", e => {
    if (!fine(e) || !on()) return; const b = btnOf(e.target); if (b === over) return;
    if (over && over !== down && over.isConnected) set(over, 1, 0, 420, SP);
    over = b; if (b && b !== down) set(b, 1 + amount(b, 2.5), b.offsetWidth > 240 ? 0 : 2, 380, SP);
  }, { passive: true });
  document.addEventListener("pointerdown", e => { if (!on() || e.button) return; const b = btnOf(e.target); if (!b) return; down = b; downAt = performance.now(); set(b, 1 - amount(b, 4), 0, 110, "ease-out"); }, { passive: true, capture: true });
  // a tap let go before the give was drawn (a touchpad's tap is down and up in one moment) still gives: down first, then back (23 Dec, found by a red 3b1-moves-seen)
  const release = () => {
    const b = down; down = null; if (!b || !b.isConnected) return; const dip = performance.now() - downAt < 90 ? 1 - amount(b, 4) : 0;
    if (b === over) set(b, 1 + amount(b, 2.5), b.offsetWidth > 240 ? 0 : 2, 520, SP, dip); else set(b, 1, 0, 520, SP, dip);
  };
  addEventListener("pointerup", release, { passive: true, capture: true }); addEventListener("pointercancel", release, { passive: true, capture: true });
  document.addEventListener("click", e => {
    if (!on()) return; const b = e.target instanceof Element ? e.target.closest(BURST) : null;
    if (!b || b.disabled || /^Remove from/.test(b.getAttribute("aria-label") || "")) return;
    sparks(b);
  }, { passive: true, capture: true });

  // ---- selecting (2d8, owner 17 Dec: "…"): what becomes the chosen one, a tab,
  // a chip, an option, a switch-like button, springs into place with 11B's spring, once. Only a change to chosen: a page drawn with one already
  // chosen does nothing. The sparks stay 5A's; this is the quieter part of the same style ----
  const PICK = "[role=tab], [role=option], [role=radio], [role=menuitemradio], [aria-pressed], .chip, .x-qchip, .ls-slot";
  const chosen = (el, name, v) => name === "class" ? / (on|active|sel)( |$)/.test(" " + (v || "")) : v === "true";
  const pop = el => {
    if (!on() || el.matches(OWN) || el.closest(".retro, .ipod-dock") || !seen(el) || performance.now() - (el.__pick || 0) < 400) return;
    el.__pick = performance.now();
    const a = el.animate([{ scale: ".9" }, { scale: "1.06", offset: .45 }, { scale: "1" }], { duration: 460, easing: SP, composite: "add" }); a.id = "mv-pick";
    M.picks = (M.picks || 0) + 1;
  };
  new MutationObserver(list => {
    for (const m of list) {
      const el = m.target; if (!(el instanceof Element) || !el.matches(PICK)) continue;
      const now = el.getAttribute(m.attributeName);
      if (chosen(el, m.attributeName, now) && !chosen(el, m.attributeName, m.oldValue)) pop(el);
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-selected", "aria-pressed", "aria-checked", "class"] });
  // a swipe that did something sparks as a heart does (flacie.js rowSwipe)
  M.sparks = el => { if (on()) sparks(el); };

  // ---- 10A: a cover leans towards the mouse ----
  const LEAN = ".card .cover, .htri-tile .cover, .htri-sel-art, .detail-cover, .pl-cover, .station-tile .cover";
  let lean = null, shine = null;
  const upright = () => {
    if (!lean) return; const el = lean; lean = null;
    if (shine) { shine.style.opacity = "0"; const s = shine; shine = null; setTimeout(() => s.remove(), 260); }
    const was = getComputedStyle(el).transform; if (el.__lean) el.__lean.cancel(); el.__lean = null;
    if (el.isConnected) el.animate([{ transform: was }, {}], { duration: 620, easing: SP });
  };
  let leanAt = 0, scrolledAt = 0;
  document.addEventListener("pointermove", e => {
    if (!fine(e)) return;
    // not while the page or a column is scrolling (3e4: covers sliding under a still mouse started a lean on every one, each reading the page's
    // layout in the middle of the scroll: a dropped frame each time)
    const t = performance.now(); if (t - leanAt < 14 || t - scrolledAt < 250) return; leanAt = t;
    const el = e.target instanceof Element && on() && !down ? e.target.closest(LEAN) || e.target.closest(".page-c .pb-play")?.closest("header")?.querySelector(".detail-cover, .pl-mosaic:not(.liked-four), .pl-cover") /* the cover under its Play (4e9); four squares keep still, Play is one of them (4i6) */ || e.target.closest(".card, .htri-tile")?.querySelector(".cover") : null;
    if (el !== lean) { upright(); if (el) { lean = el; el.__box = el.getBoundingClientRect(); shine = document.createElement("span"); shine.className = "mv-shine"; shine.setAttribute("aria-hidden", "true"); document.body.append(shine); } }
    if (!el) return;
    const r = el.__box, x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)), big = r.width > 260;
    const to = `perspective(700px) rotateX(${((.5 - y) * (big ? 8 : 14)).toFixed(1)}deg) rotateY(${((x - .5) * (big ? 8 : 14)).toFixed(1)}deg) scale(${big ? 1.02 : 1.06})`;
    const was = getComputedStyle(el).transform; if (el.__lean) el.__lean.cancel();
    el.__lean = el.animate([{ transform: was }, { transform: to }], { duration: 160, easing: "ease-out", fill: "forwards" });
    Object.assign(shine.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: getComputedStyle(el).borderRadius, transform: to, opacity: "1" });
    shine.style.setProperty("--x", x * 100 + "%"); shine.style.setProperty("--y", y * 100 + "%");
  }, { passive: true });
  addEventListener("scroll", () => { scrolledAt = performance.now(); upright(); }, { passive: true, capture: true }); addEventListener("wheel", () => { scrolledAt = performance.now(); }, { passive: true, capture: true }); document.addEventListener("pointerleave", upright); addEventListener("blur", upright); document.addEventListener("click", upright, true);

  // ---- 4A: the search sifts ----
  const ROWS = "main.content .track, main.content .sr-section .card, main.content .sr-dl .card";
  const said = el => (el.querySelector(".track-title, b, strong")?.textContent + "|" + (el.querySelector(".track-sub, small")?.textContent || "")).replace(/\s+/g, " ").trim().slice(0, 120);
  let sift = null;
  const look = copies => { const m = new Map(); for (const el of document.querySelectorAll(ROWS)) { if (m.size >= 16) break; const r = seen(el); if (r) m.set(said(el), { r, copy: copies ? el.cloneNode(true) : null, el }); } return m; };
  document.addEventListener("input", e => {
    if (!on() || !/^\/search/.test(location.pathname) || !e.target.closest?.(".searchbox, .page-search, .search, [role=search], form")) return;
    sift = { until: performance.now() + 4000, was: look(true) };
  }, true);
  const knock = now => {
    const was = sift.was; let i = 0;
    if (!now.size && document.querySelector("main.content .skel")) return;
    for (const [key, o] of was) {
      if (now.has(key)) continue;
      const g = o.copy, left = i % 2; for (const x of [g, ...g.querySelectorAll("[id]")]) x.removeAttribute("id");
      g.className += " m-ghost"; g.inert = true; g.setAttribute("aria-hidden", "true");
      const list = document.createElement("div"); list.className = "tracks mv-out"; list.setAttribute("aria-hidden", "true");
      Object.assign(list.style, { position: "fixed", left: o.r.left + "px", top: o.r.top + "px", width: o.r.width + "px", height: o.r.height + "px", zIndex: 5, pointerEvents: "none", margin: 0, padding: 0, border: 0, background: "none" });
      list.append(g); g.style.animation = "none"; document.body.append(list);
      const x = (left ? -1 : 1) * Math.min(innerWidth * .6, 520);
      list.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${x}px, 40px) rotate(${left ? -14 : 14}deg)`, opacity: 0 }], { duration: 520, delay: Math.min(i * 35, 200), easing: "cubic-bezier(.5, 0, .8, .5)", fill: "both" }).finished.then(() => list.remove(), () => list.remove());
      i++;
    }
    let y = 0;
    for (const [key, n] of now) {
      const o = was.get(key);
      for (const a of n.el.getAnimations()) if (a.animationName) a.cancel();
      if (o) { const dx = o.r.left - n.r.left, dy = o.r.top - n.r.top; if (Math.abs(dx) + Math.abs(dy) > 2) n.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 760, delay: 90 + y * 35, easing: SP, fill: "backwards" }); }
      else n.el.animate([{ opacity: 0, transform: "translateY(26px) scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: 90 + y * 35, easing: OUT, fill: "backwards" });
      y++;
    }
    M.sifted = (M.sifted || 0) + i; M.siftMoved = (M.siftMoved || 0) + y;
  };

  // ---- 8F: what was waited for flies out of the circle ----
  let dialAt = null;
  const fling = () => {
    const main = document.querySelector("main.content"); if (!main) return false;
    const covers = [...main.querySelectorAll(".track .cover, .card .cover, .pick .cover")].filter(seen).slice(0, 14); if (!covers.length) return false;
    const { x, y } = dialAt; dialAt = null;
    covers.forEach((c, i) => {
      const r = c.getBoundingClientRect(), dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, k = 36 / r.width;
      c.animate([{ opacity: 1, transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(${i % 2 ? -300 : 300}deg)` }, { opacity: 1, transform: "none" }], { duration: 820, delay: i * 35, easing: OUT, fill: "backwards" });
      const t = c.parentElement.querySelector(".track-text, .card-text, b"); if (t) t.animate([{ opacity: 0, transform: "translateX(70px)" }, { opacity: 1, transform: "none" }], { duration: 620, delay: 260 + i * 45, easing: SP, fill: "backwards" });
    });
    M.flung = covers.length; return true;
  };

  new MutationObserver(ms => {
    if (!on()) { sift = null; dialAt = null; return; }
    for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1) {
      const s = n.matches(".skel") ? n : n.querySelector?.(".skel"); if (s && s.__at) dialAt = { ...s.__at, t: performance.now() };
    }
    for (const s of document.getElementsByClassName("skel-dial")) { const r = s.getBoundingClientRect(), k = s.closest(".skel"); if (r.width && k && !k.__at) k.__at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (dialAt && (performance.now() - dialAt.t > 2500 || fling())) dialAt = null;
    if (sift) {
      if (performance.now() > sift.until) { sift = null; return; }
      const now = look(false); let same = now.size === sift.was.size;
      if (same) for (const [k, v] of now) { const o = sift.was.get(k); if (!o || Math.abs(o.r.top - v.r.top) > 2) { same = false; break; } }
      if (!same) { knock(now); sift.was = look(true); }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
