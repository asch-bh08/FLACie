// The site opens with the last Home at once (4l1, part 4). This answers only one thing: the site opened at its plain address, by somebody signed in here. It says
// the page's head straight away (the same for everybody, kept from last time), with a script that puts in the Home this browser kept (home-last.js), and lets the
// server's answer follow in the same page. Everything else, music and covers above all, goes past it to the server without waking it (the routes below), and a
// browser that has no such routes does not get it at all. Nothing that belongs to a person is kept here.
// To switch it off for everyone: start the server with FLACIE_LAST_HOME=off. /sw.js is then another script (HomeMark.Leaves) that empties the cache here and
// unregisters itself. The browser looks for a new /sw.js by itself each time this one was used, past its cache, so also a broken one goes at the next opening.
// Never just delete this file: a browser that finds none keeps the one it has. (Tested: 4l1-last-home.spec.ts, "switched off for everyone")
const SHELL = "flacie-shell-1", KEY = "/__shell";
let past = 0;
self.addEventListener("install", (e) => {
  if (!e.addRoutes || !self.cookieStore) { e.waitUntil(Promise.reject(new Error("this browser has no routes for it"))); return; }
  e.waitUntil(e.addRoutes([
    { condition: { requestMode: "navigate", requestMethod: "GET", urlPattern: { pathname: "/", search: "" } }, source: "fetch-event" },
    { condition: { urlPattern: { pathname: "/*" } }, source: "network" },
  ]).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("flacie-shell-") && k !== SHELL) await caches.delete(k);
  await self.registration.navigationPreload?.enable();
  try { const r = await fetch("/", { headers: { Accept: "text/html" } }); if (good(r) && !r.redirected) { const s = split(await r.text()); if (s) await learn(r, s); } } catch { }
})()));

const good = (r) => r && r.status === 200 && /^text\/html/.test(r.headers.get("content-type") || "");
// the page's head up to where Blazor's own part of it begins (its title and marks: they are this one answer's), that part, the body's tag, and the rest
const split = (t) => {
  const b = /<body[^>]*>/.exec(t); if (!b) return null;
  const end = t.lastIndexOf("</head>", b.index), own = t.indexOf("<!--Blazor", 0); if (end < 0) return null;
  const cut = own >= 0 && own < end ? own : end;
  return { head: t.slice(0, cut), own: t.slice(cut, end), body: b[0], rest: t.slice(b.index + b[0].length) };
};
const learn = async (r, s) => {
  const h = {}; r.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding|set-cookie|date|etag|last-modified|age)$/.test(k)) h[k] = v; });
  await (await caches.open(SHELL)).put(KEY, new Response(JSON.stringify({ head: s.head, body: s.body, headers: h })));
};

// in the page: this browser's last Home, if it is of the one signed in, of this version, and fits this window
const show = () => {
  try {
    const KEY = "flacie.home", k = JSON.parse(localStorage.getItem(KEY) || "null"), who = (/(?:^|; )flacie\.who=([^;]+)/.exec(document.cookie) || [])[1]; if (!k) return;
    const look = [...document.querySelectorAll("head link[rel=stylesheet]")].map((l) => l.getAttribute("href")).join();
    if (!who || k.who !== who || k.look !== look || !(Date.now() - k.at < 6048e5)) return localStorage.removeItem(KEY);
    if (k.wide !== innerWidth || Math.abs(k.tall - innerHeight) > 140) return;
    const b = document.createElement("div"); b.className = "home-last"; b.innerHTML = k.html; document.body.append(b); document.documentElement.classList.add("home-last-on");
    for (const c of k.root || []) document.documentElement.classList.add(c);
    for (const a of b.getAnimations({ subtree: true })) if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
    window.__homeLast = { b, at: performance.now(), press: null };
    // a button pressed before the page itself is in: done there (home-last.js)
    b.addEventListener("click", (e) => {
      const x = e.target.closest("button"); if (!x || e.target.closest("a[href]")) return; e.preventDefault(); e.stopPropagation();
      const name = (n) => (n.getAttribute("aria-label") || n.textContent || "").replace(/\s+/g, " ").trim(), n = name(x);
      if (n) window.__homeLast.press = { name: n, at: [...b.querySelectorAll("button")].filter((y) => name(y) === n).indexOf(x), when: performance.now(), page: location.href, el: x };
    }, true);
  } catch { }
};
// the answer is not this page (signed out, a new version, no line): the address is asked for again, past this
const again = () => { window.__homeLast?.b.remove(); location.reload(); };

self.addEventListener("fetch", (e) => {
  const q = e.request, u = new URL(q.url); if (q.mode !== "navigate" || q.method !== "GET" || u.pathname !== "/" || u.search) return;
  const net = (async () => (await e.preloadResponse) || fetch(q))(); net.catch(() => { });
  if (q.isReloadNavigation || q.cache === "reload" || q.cache === "no-cache" || Date.now() < past) { past = 0; e.respondWith(net); return; }
  e.respondWith((async () => {
    const [who, kept] = await Promise.all([self.cookieStore.get("flacie.who"), caches.match(KEY).then((r) => r?.json())]).catch(() => []);
    if (!who?.value || !kept) return net;
    const enc = new TextEncoder(), dec = new TextDecoder(); let rd = null;
    return new Response(new ReadableStream({
      start(c) {
        const say = (t) => c.enqueue(enc.encode(t));
        say(`${kept.head}</head>${kept.body}<script>(${show})()</script>`);
        const over = () => { past = Date.now() + 10e3; say(`<script>(${again})()</script>`); c.close(); };
        const work = (async () => {
          let r; try { r = await net; } catch { return over(); }
          if (!good(r)) return over();
          rd = r.body.getReader(); let t = "", s = null, end = false;
          try {
            while (!s && !end) { const { done, value } = await rd.read(); end = done; t += value ? dec.decode(value, { stream: true }) : ""; s = split(t); }
          } catch { return over(); }
          if (!s) return over();
          if (s.head !== kept.head || s.body !== kept.body) { rd.cancel().catch(() => { }); await learn(r, s); return over(); }
          say(s.own + s.rest);
          for (;;) { const { done, value } = await rd.read(); if (done) break; say(dec.decode(value, { stream: true })); }
          c.close();
        })().catch((x) => { try { c.error(x); } catch { } });
        e.waitUntil(work);
      },
      cancel() { rd?.cancel().catch(() => { }); },
    }), { status: 200, headers: kept.headers });
  })());
});
