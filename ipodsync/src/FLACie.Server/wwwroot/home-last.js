// The last Home, kept in this browser (4l1, part 4): sw.js puts it on the screen as the site opens, before the server has answered; the real one takes its place
// as soon as it stands there. It is one person's: it goes at sign-out, on the sign-in page, and when the note of who is signed in (a cookie the server
// sets for exactly as long as the sign-in lasts, FLACie.Server/HomeMark.cs) is another's or gone.
(() => {
  const KEY = "flacie.home", MOST = 600e3, root = document.documentElement;
  const who = () => (/(?:^|; )flacie\.who=([^;]+)/.exec(document.cookie) || [])[1] || "";
  const forget = () => { try { localStorage.removeItem(KEY); } catch { } };
  const real = () => document.querySelector("body > .app"), look = () => [...document.querySelectorAll("head link[rel=stylesheet]")].map((l) => l.getAttribute("href")).join();
  const M = window.flacieHomeLast = { shown: 0, kept: 0 };

  // ---- the real page takes over
  const last = window.__homeLast;
  if (last) {
    M.shown = last.at; let over = false, t = 0; const from = performance.now();
    const inSight = (i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0; };
    const off = () => {
      if (over) return; over = true; clearInterval(t); last.b.remove(); root.classList.remove("home-last-on");
      // (what comes in as Home opens has been seen already)
      for (const a of real()?.getAnimations({ subtree: true }) ?? []) if (a.animationName && a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
      M.real = performance.now(); if (last.press) window.flacie?.pressAgain?.(last.press);
    };
    const look = () => {
      const m = real()?.querySelector("main.content"), late = performance.now() - from, live = "live" in root.dataset;
      if (!m || location.pathname !== "/" || late > 12000) return off();
      // Home stands there with its covers; or it is live and has something else to say (no songs, the setup guide), or a while has passed since its covers were asked for
      if (m.querySelector(".home-tri")) { if (late > 1500 || [...m.querySelectorAll("img")].every((i) => i.complete || !inSight(i))) off(); }
      else if (live && (late > 6000 || m.querySelector(".admin-guide"))) off();
    };
    look(); if (!over) t = setInterval(look, 40);
  }

  // ---- kept: once Home has stood a few seconds, and as the page goes
  const keep = () => {
    const w = who(); if (!w) return forget();
    if (location.pathname !== "/" || location.search || !("live" in root.dataset) || document.querySelector(".np") || document.querySelector(".home-last")) return;
    const app = real(), m = app?.querySelector("main.content"); if (!m?.querySelector(".home-tri") || m.querySelector(".skel, [data-testid=page-problem], .admin-guide")) return;
    const c = app.cloneNode(true);
    for (const e of c.querySelectorAll("script, style, canvas, video, audio, iframe, .menu, .account-menu, .toasts, .kept-page, .m-ghost, [role=dialog], [role=menu], [role=alert]")) e.remove();
    // (what is far below the screen is not seen before the real page is in)
    const shelves = [...m.children]; [...c.querySelector("main.content").children].forEach((e, i) => { if (shelves.length === c.querySelector("main.content").children.length && shelves[i].getBoundingClientRect().top + scrollY > innerHeight * 3) e.dataset.far = ""; });
    for (const e of c.querySelectorAll("[data-far]")) e.remove();
    for (const e of [c, ...c.getElementsByTagName("*")]) for (const a of [...e.attributes]) if (/^(_bl_|id$|for$|autofocus$)/.test(a.name) || /^blob:/.test(a.value)) e.removeAttribute(a.name);
    const html = c.outerHTML; if (html.length > MOST) return forget();
    try { localStorage.setItem(KEY, JSON.stringify({ who: w, look: look(), wide: innerWidth, tall: innerHeight, at: Date.now(), root: [...root.classList].filter((x) => /^(pref|look|bar-shown)/.test(x)), html })); M.kept++; } catch { forget(); }
  };
  if (location.pathname === "/login" || !who()) forget();
  addEventListener("pagehide", keep); document.addEventListener("visibilitychange", () => { if (document.hidden) keep(); });
  const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 0);
  setTimeout(() => idle(keep), 6000);
  // asked for once Home stands, so it takes nothing from the page's opening; a browser that cannot have it is not asked again until it is opened anew
  if (navigator.serviceWorker && window.cookieStore && isSecureContext && location.pathname !== "/login") setTimeout(() => idle(() => {
    try { if (!who() || sessionStorage.getItem("flacie.nosw")) return; } catch { return; }
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => { try { sessionStorage.setItem("flacie.nosw", "1"); } catch { } });
  }), 5000);
})();
