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
    for (const [el, was] of w.was) if (!keep?.has(el)) for (const a in was) if (was[a] === null) el.removeAttribute(a); else if (el.getAttribute(a) !== was[a]) el.setAttribute(a, was[a]);
  };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest("button"); if (!b || b.disabled || b.matches(NOT) || !b.parentElement) return;
    end();
    const group = [...b.parentElement.children].filter((x) => x.tagName === "BUTTON"), on = group.filter(chosen), pick = group.length > 1 && on.length === 1 && on[0] !== b && !group.some((x) => x.matches("[aria-haspopup]"));
    // by itself: only what says that it is a switch
    const alone = !pick && group.filter((x) => x.hasAttribute("aria-pressed")).length === 1 && b.hasAttribute("aria-pressed");
    if (!pick && !alone) return;
    const w = last = { was: new Map(), timer: setTimeout(() => end(), WAIT), mo: null };
    const set = (el, state, mark) => {
      const was = {}; for (const a of ["class", ...ARIA]) if (a === "class" || el.hasAttribute(a)) was[a] = el.getAttribute(a); w.was.set(el, was);
      if (mark) el.classList.toggle(mark, state); for (const a of ARIA) if (el.hasAttribute(a)) el.setAttribute(a, String(state));
    };
    if (pick) { const m = markOf(on[0]); set(on[0], false, m); set(b, true, m); } else set(b, !chosen(b), markOf(b) || (b.classList.contains("chip") ? "on" : null));
    // the answer: what the server wrote itself stays as it wrote it, the rest is as it was before the press
    w.mo = new MutationObserver((ms) => { if (last === w) end(new Set(ms.map((m) => m.target))); });
    for (const el of w.was.keys()) w.mo.observe(el, { attributes: true, attributeFilter: ["class", ...ARIA] });
  }, true);
})();

// ---- anything else that is still on its way after an eighth of a second breathes until something comes (4u1) ----
(() => {
  const PRESS = "button, [role=button], a.card, a.radio-tile, .card-open", NOT = ".player [data-key], [data-now], .retro *, .ipod-dock *, .ls-lyrics *, .scrim, [data-pip-toggle], input";
  let on = null, timer = 0, stop = 0, mo = null;
  const over = () => { clearTimeout(timer); clearTimeout(stop); mo?.disconnect(); mo = null; if (on) delete on.dataset.wait; on = null; };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(PRESS); if (!b || b.disabled || b.matches(NOT) || !("live" in document.documentElement.dataset)) return;
    over(); on = b; const player = document.querySelector(".player");
    // anything drawn outside the player's bar (its clock ticks by itself) is an answer, and so is the song's name in the tab
    mo = new MutationObserver((ms) => { if (ms.some((m) => m.target !== b && !player?.contains(m.target) && !(m.type === "attributes" && m.attributeName === "style") || m.target === b && m.attributeName !== "data-wait" && m.attributeName !== "style")) over(); });
    timer = setTimeout(() => {
      if (on !== b || !b.isConnected) return over();
      b.dataset.wait = ""; stop = setTimeout(over, 5000);
    }, 130);
    // (what the press itself changes in this frame is not the answer)
    requestAnimationFrame(() => { if (on !== b) return; mo?.observe(document.head, { childList: true, subtree: true, characterData: true }); mo?.observe(document.querySelector("main") || document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "aria-expanded", "aria-pressed", "disabled"] }); });
  }, true);
})();

// ---- a menu that is still on its way: its empty shape stands where that menu opened last time, until the real one is there (4u1) ----
(() => {
  const BTN = "button[aria-haspopup=menu], button[aria-haspopup=listbox]", MENU = ".menu, .dd-menu, .dl-menu, .account-menu, .pb-menu, .np-menu, .song-sheet", seen = new Map();
  const keyOf = (b) => [...b.classList].filter((c) => !/^(on|open|busy)$/.test(c)).join(".") + "|" + (b.closest(".player, .np, .x-bar, .tracks, .topbar")?.classList[0] || "") + "|" + (innerWidth > 760);
  let ghost = null, timers = [];
  const gone = () => { timers.forEach(clearTimeout); timers = []; ghost?.remove(); ghost = null; };
  // the button as it stands at rest: pressed, it is drawn a little smaller round its middle
  const rest = (b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { right: x + b.offsetWidth / 2, top: y - b.offsetHeight / 2, bottom: y + b.offsetHeight / 2 }; };
  // where it opened: beside its button, or (a sheet over the whole width) at its place on the screen
  const learn = (b, key) => {
    const m = [...document.querySelectorAll(MENU)].filter((x) => !x.matches(".m-ghost") && x.getClientRects().length).pop(); if (!m) return;
    const r = m.getBoundingClientRect(), a = rest(b), sheet = r.width > innerWidth * .85;
    if (r.width > 60 && r.height > 40) seen.set(key, { sheet, w: r.width, h: r.height, x: sheet ? r.left : r.right - a.right, y: sheet ? innerHeight - r.bottom : r.top >= a.top ? r.top - a.bottom : null, up: a.top - r.bottom });
  };
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(BTN); gone(); if (!b || b.disabled || b.getAttribute("aria-expanded") !== "false") return;
    const key = keyOf(b), t0 = performance.now(), open = () => b.getAttribute("aria-expanded") === "true";
    const look = () => { if (open()) { gone(); setTimeout(() => { if (b.isConnected && open()) learn(b, key); }, 600);   /* (its opening move is over by then) */ } else if (b.isConnected && performance.now() - t0 < 4000) requestAnimationFrame(look); else gone(); };
    requestAnimationFrame(look);
    timers.push(setTimeout(() => {
      const k = seen.get(key); if (!k || open() || !b.isConnected) return;
      const a = rest(b), g = ghost = document.createElement("div"); g.className = "menu-soon" + (k.sheet ? " sheet" : ""); g.setAttribute("aria-hidden", "true");
      let left = k.sheet ? k.x : a.right + k.x - k.w, top = k.sheet ? innerHeight - k.y - k.h : k.y === null ? a.top - k.up - k.h : a.bottom + k.y;
      if (!k.sheet && top + k.h > innerHeight - 8) top = Math.max(8, innerHeight - 8 - k.h);
      left = Math.max(0, Math.min(left, innerWidth - k.w)); g.style.cssText = `left:${left}px;top:${top}px;width:${k.w}px;height:${k.h}px`;
      for (let i = 0, n = Math.min(9, Math.floor((k.h - 12) / 44)); i < n; i++) g.append(document.createElement("i"));
      document.body.append(g);
    }, 110));
  }, true);
  for (const ev of ["pagehide", "resize"]) addEventListener(ev, gone); addEventListener("keydown", (e) => { if (e.key === "Escape") gone(); });
})();

// ---- a song asked for: the ring runs round the play button from the press on, not from when the server has answered (4u1) ----
(() => {
  const PLAY = ".track-main, .sr-go, .pb-play, .shelf-play"; let t = 0;
  addEventListener("click", (e) => {
    const b = e.target instanceof Element && e.target.closest(PLAY); if (!b || b.disabled || b.closest(".select, .selecting") || !("live" in document.documentElement.dataset)) return;
    const html = document.documentElement, audio = document.querySelector("audio"), src = audio?.src; if (html.classList.contains("buffering")) return;
    html.classList.add("buffering"); clearInterval(t); const t0 = performance.now();
    // the player takes it off when the song has its data; when no other song came, it goes by itself
    t = setInterval(() => { const a = document.querySelector("audio"); if (!html.classList.contains("buffering") || a?.src !== src) return clearInterval(t); if (performance.now() - t0 > 3000) { clearInterval(t); if (!a || a.paused || a.readyState > 2) html.classList.remove("buffering"); } }, 250);
  }, true);
})();
