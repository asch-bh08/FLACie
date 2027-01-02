// The audio element for FLACie Web. The queue lives on the server (PlayerState); this plays one song at a time and
// reports time, state and the end of each song back. Media Session gives lock-screen and headphone controls.
// a short message (3s5): the pop-up steps aside, before it is ever drawn, when the chip or the bar's second line is in plain sight to say it (Says.razor)
const flacieSaysSeen = () => [...document.querySelectorAll("[data-says]")].some((e) => {
  const r = e.getBoundingClientRect(); if (r.width < 40 || r.height < 12) return false;
  const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2); return !!hit && (e.contains(hit) || hit.contains(e));
});
// What is dragged past its end gives a little and springs back (4z7): the one rule for every control, the phone's Give.kt has the same numbers.
// at(): how far it moves for [over] px past the end, never as much as [most]. pull() holds it there, home() lets it go. An animation carries it and not the
// style attribute, which the server writes anew while a song plays; only translate and scale move. With less motion nothing moves.
window.flacieGive = (() => {
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
  const at = (over, most = 14) => Math.sign(over) * most * (1 - 1 / (Math.abs(over) * .55 / most + 1));
  const past = (x, from, to) => x < from ? x - from : x > to ? x - to : 0;
  const slide = (v) => ({ translate: v.toFixed(2) + "px 0px" });
  // held at its foot and drawn out upwards, as Android stretches a list: no gap opens under it. The numbers are for a box that scales from its middle
  const stretch = (h) => (v) => ({ translate: `0px ${(v / 2).toFixed(2)}px`, scale: `1 ${(1 - v / h).toFixed(5)}` });
  const held = new WeakMap();
  const pull = (el, v, as = slide) => {
    if (!el || (still() && v)) return;
    let g = held.get(el); if (!v && !g) return;
    if (!g || g.going) { g?.a.cancel(); g = { a: el.animate([as(v), as(v)], { duration: 1, fill: "forwards" }) }; held.set(el, g); }
    else if (g.v !== v) g.a.effect.setKeyframes([as(v), as(v)]);
    g.v = v; g.as = as;
  };
  const home = (el) => {
    const g = el && held.get(el); if (!g || g.going) return;
    const N = 20, S = .42, z = 14, w = 17, frames = Array.from({ length: N + 1 }, (_, i) => { const t = S * i / N; return g.as(i === N ? 0 : g.v * Math.exp(-z * t) * (Math.cos(w * t) + z / w * Math.sin(w * t))); });
    g.going = true; const a = el.animate(frames, { duration: S * 1000 }); g.a.cancel(); g.a = a;
    a.onfinish = () => { if (held.get(el) === g) held.delete(el); };
  };
  // a seek line, wherever it stands: the thumb is at its end, the finger goes on (the browser still sets the value)
  let line = null;
  const drop = (e) => { if (line && e.pointerId === line.id) { home(line.el); line = null; } };
  addEventListener("pointerdown", (e) => {
    const el = e.button > 0 ? null : e.target.closest?.('input[type=range][aria-label="Seek"]'); if (!el || el.disabled) return;
    const r = el.getBoundingClientRect(); line = { el, id: e.pointerId, from: r.left, to: r.right };
  }, true);
  addEventListener("pointermove", (e) => { if (line && e.pointerId === line.id) pull(line.el, at(past(e.clientX, line.from, line.to))); }, { capture: true, passive: true });
  addEventListener("pointerup", drop, true); addEventListener("pointercancel", drop, true);
  // the ring and the frame of bars have their two ends side by side at 12 o'clock: a drag over that seam is past the end and stays there, not at the other end,
  // until it comes back or is half way round. A press right on the seam goes either way
  const ends = (f0) => {
    let last = f0, side = 0; const seam = f0 < .03 || f0 > .97;
    return (f) => {
      if (side) { if (side > 0 ? f > .5 : f < .5) side = 0; }
      else if (!seam) side = last > .75 && f < .25 ? 1 : last < .25 && f > .75 ? -1 : 0;
      last = f; return side > 0 ? { f: 1, over: f } : side < 0 ? { f: 0, over: f - 1 } : { f, over: 0 };
    };
  };
  return { at, past, pull, home, stretch, ends };
})();
customElements.define("flacie-said", class extends HTMLElement {
  connectedCallback() { this.closest(".toast")?.toggleAttribute("data-quiet", flacieSaysSeen()); }
});
window.flacie = (() => {
  // option C's sticky bar (PageCBar.razor): "pc-past" on the page once the big Play of an option C page slides under the top bar, so the top bar's small
  // cover and Play come in. A scroll anywhere checks at once; a slow tick catches a page change without a scroll. One rectangle read, no layout writes.
  {
    let past = false;
    const check = () => {
      const play = document.querySelector('.page-c .pb-play');
      const now = !!play && play.getBoundingClientRect().top < ((document.querySelector('.topbar')?.getBoundingClientRect().bottom) ?? 64);
      if (now !== past) { past = now; document.documentElement.classList.toggle('pc-past', now); }
    };
    document.addEventListener('scroll', () => requestAnimationFrame(check), { capture: true, passive: true });
    setInterval(check, 1000);
    // the cover is Play (4e9): its button covers it all, but gets smaller for a moment as it is pressed, so a quick second press near the edge met the cover itself
    document.addEventListener('click', (e) => { const c = e.target instanceof Element && e.target.closest('.page-c :is(.detail-cover, .pl-cover, .pl-mosaic)'); if (c) c.closest('header')?.querySelector('.pb-play:not(:disabled)')?.click(); });
  }
  // "bar-shown" on the page while the player bar is there and not folded away: the page keeps the bar's room free (orbit.css, --bar). Run before
  // anything is drawn, so the page never jumps; the bar itself is the only element whose class is followed
  {
    const root = document.documentElement, bars = document.getElementsByClassName('player');
    let bar = null;
    const sync = () => {
      if (bars[0] !== bar) { bar = bars[0] ?? null; fold.disconnect(); if (bar) fold.observe(bar, { attributes: true, attributeFilter: ['class'] }); }
      const on = !!bar && !bar.classList.contains('docked');
      if (root.classList.contains('bar-shown') !== on) root.classList.toggle('bar-shown', on);
    };
    const fold = new MutationObserver(sync);
    new MutationObserver(sync).observe(root, { childList: true, subtree: true });
    sync();
  }
  // the page behind the full-screen player is out of reach while it is covered: Tab and a screen reader stay in the player
  {
    // (content-visibility takes it out of reach and keeps its styles and places as they were. inert and visibility are handed down to everything in it: the styles of a long
    // page were worked out anew 0.8 s into the player's opening and again in the first picture of its closing, 5b8. Only a browser without it still gets those)
    const keeps = CSS.supports('content-visibility', 'hidden');
    const cover = () => { const m = document.querySelector('main.content'), on = document.body.classList.contains('np-open'); if (!keeps && m && m.inert !== on) m.inert = on; unseen(on); };
    // and it is not drawn while nobody can see it (4d4): every row of a long list was a picture of its own there, put together again for each frame of the player.
    // Only once the player has grown over it; back at once as it is pulled down or closes
    let hide = 0;
    const unseen = (on) => {
      const r = document.documentElement;
      if (!on) { clearTimeout(hide); hide = 0; r.classList.remove('np-covers'); return; }
      if (hide || r.classList.contains('np-covers')) return;
      hide = setTimeout(() => { hide = 0; if (!document.body.classList.contains('np-open')) return; if (r.classList.contains('np-growing')) { unseen(true); return; }
        // as high as it was: nothing jumps when it comes back
        const m = document.querySelector('main.content'); if (m) { const s = getComputedStyle(m); m.style.setProperty('--np-held', m.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) + 'px'); }
        r.classList.add('np-covers'); }, 800);
    };
    const follow = () => { new MutationObserver(cover).observe(document.body, { attributes: true, attributeFilter: ['class'] }); cover(); };
    if (document.body) follow(); else document.addEventListener('DOMContentLoaded', follow);
  }
  const audio = new Audio();
  // the text colour that reads on a colour ("rgb(r, g, b)" or "#rrggbb"): near-black when the colour is light, white when it is dark
  const accentFg = (c) => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c) || /#(..)(..)(..)/.exec(c);
    if (!m) return "#1a120c";
    const v = m.slice(1, 4).map((x) => (c.startsWith("#") ? parseInt(x, 16) : +x) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    // the colour on which near-black (L 0.008) and white give the same contrast is about L 0.18
    return L > 0.18 ? "#1a120c" : "#ffffff";
  };
  window.flacieAccentFg = accentFg;
  // the colours read from each cover (flacie.npAccent), shared by every element that shows it; the elements still waiting for theirs
  const accentKnown = new Map(), accentWaiting = new Set(), accentBusy = new Set();
  const ACCENT_DEFAULT = { a: 'rgb(232, 119, 79)', b: 'rgb(47, 93, 98)', from: 'default', ground: 'rgb(22, 58, 63)', tone: 'rgb(36, 82, 90)', tonefg: 'rgb(231, 243, 240)', pal: null };
  // paints one element (null: no cover at all, the default). Design I adds the ground (the dark colour the cover fades into), the tone (tinted
  // buttons and chips) and the text on the tone, from the second colour where the cover has plenty of it, else the main one
  const accentPaint = (el, v) => {
    // the page and the bar follow one rule (theme, below); everything else wears the cover it asked for
    if (el === document.documentElement) { theme.song = v; themePaint(true); return; }
    if (el.matches('.player')) { theme.bar = { el, v }; }
    else if (el.matches(PAGE_HEAD) && el.closest('main.content')) {
      theme.head = { el, v }; theme.page = v && (v.leads || !v.s) ? { el, v } : null; if (v?.leads) theme.seen = v;
      themePaint(false); return;
    }
    else if (el.matches('.home-hero')) { theme.home = v; if (!theme.song) themePaint(false); }
    accentWear(el, v);
  };
  // Now Playing wears its song's colours from its first moment (4n1): it was drawn in the page's, or in the default teal and orange, and turned from those to the song's
  // over a second. The bar under it has them already; a cover not read yet gives greys, so there is no colour to turn from.
  const UNREAD = { a: 'rgb(190, 190, 190)', b: 'rgb(70, 70, 74)', from: 'waiting', ground: 'rgb(28, 28, 31)', tone: 'rgb(56, 56, 60)', tonefg: 'rgb(236, 236, 238)', pal: null };
  const accentFirst = (np) => {
    if (np.dataset.accent) return;
    const url = document.querySelector('section.player')?._accUrl;
    const v = url === null ? null : accentKnown.get(url) || UNREAD;
    accentWear(np, v); if (v === UNREAD) delete np.dataset.accent;
  };
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof Element) { if (n.matches('.np.ls')) accentFirst(n); else if (n.matches('.song-sheet[data-tint]:not(.m-ghost)')) window.flacie.npAccent(n, n.dataset.tint); else if (n.firstElementChild) { n.querySelectorAll('.np.ls').forEach(accentFirst); n.querySelectorAll('.song-sheet[data-tint]:not(.m-ghost)').forEach((m) => window.flacie.npAccent(m, m.dataset.tint)); } } })
    .observe(document.documentElement, { childList: true, subtree: true });
  // a row's menu is about to be asked for: its cover's colours are read by the time it comes, and its stand-in wears them too (5d2)
  const rowCover = (b) => { const src = b.closest('.track, .q-item, .sr-hero')?.querySelector('img[src*="/art/"]')?.getAttribute('src'); return src ? src.replace(/\?.*$/, '') + '?v=3' : null; };
  const MORE = 'button[aria-haspopup=menu]';
  for (const ev of ['pointerover', 'pointerdown', 'focusin']) addEventListener(ev, (e) => { const b = e.target instanceof Element && e.target.closest(MORE), url = b && rowCover(b); if (url && !accentKnown.has(url)) accentRead(url, 0); }, { capture: true, passive: true });
  window.flacieRowTint = (b, el) => { const v = accentKnown.get(rowCover(b) ?? (b.closest('.np, .player') && document.querySelector('section.player')?._accUrl)); if (v) accentWear(el, v); };
  const accentWear = (el, v) => {
    v = v || ACCENT_DEFAULT;
    const st = el.style;
    st.setProperty('--np-accent', v.a); st.setProperty('--np-accent-2', v.b); st.setProperty('--ground', v.ground); st.setProperty('--tone', v.tone); st.setProperty('--tonefg', v.tonefg); el.dataset.accent = v.from;
    // text on the accent: dark on a light accent, white on a dark one, so it always reads (WCAG AA)
    const fg = v.fg || accentFg(v.a); st.setProperty('--np-accent-fg', fg);
    if (el === document.documentElement && v.from === 'cover') { st.setProperty('--accent', v.a); st.setProperty('--accent-2', v.a); st.setProperty('--accent-fg', fg); }
    // every colour of the cover, for the background visualiser (owner, 10 Dec: "…"); with no cover the glows use the two above
    for (let k = 1; k <= 6; k++) if (v.pal) st.setProperty(`--pal-${k}`, v.pal[k - 1]); else st.removeProperty(`--pal-${k}`);
  };
  // The theme colour (3u8, pick B, 22 Dec): a page with a cover of its own wears that cover's colour, menus and all, with a glow of it at the top; Home and
  // the pages without one wear the song's (nothing playing: what Home shows). The bar and the chip keep the song's, whatever page is open (4w3, 28 Dec:
  // they took the page's when the two were close, so one song had other colours on every album). A grey cover's page is grey, as Now Playing is with it (4w3:
  // it wore the playing song's, so the page did not seem to change). A cover with a bit of everything is worn by no page: that page, its buttons too, and the
  // plain ones wear the first that leads of the song, the cover seen last and what Home shows, else the fixed colour (3u9). Home shows the song as it is. The
  // phone does the same (ThemeColour.wear).
  // (the least share of a cover's colour that is of one hue and its neighbours, for it to lead; every hue alike is an eighth)
  const LEAD = .2;
  const PAGE_HEAD = '.detail-head, .pl-page, .share-page, .radio-station-head';
  const theme = { song: null, page: null, head: null, seen: null, home: null, bar: null, plain: null, atHome: null };
  const atHome = () => location.pathname === '/';
  const themeWorn = () => theme.page?.v || (theme.atHome ? theme.song || theme.home : [theme.song, theme.seen, theme.home].find((v) => v?.leads)) || null;
  // the buttons of a page whose own cover has nothing to wear, when nothing else has either: the fixed colour, as the menu beside them
  const FIXED = { ...ACCENT_DEFAULT, a: 'var(--accent)', fg: 'var(--accent-fg)' };
  const themePaint = (slow) => {
    theme.atHome = atHome();
    const root = document.documentElement, v = themeWorn(), song = theme.song || v || ACCENT_DEFAULT;
    // the song's colour comes in slowly (design-j-motion.css); a page's comes with the page
    root.style.transition = slow && !theme.page ? '' : 'none';
    // (the colour chosen in Settings, or none: what to go back to when neither a page nor a song has one)
    const own = ['--accent', '--accent-2', '--accent-fg'];
    if (v && !theme.plain) theme.plain = own.map((k) => root.style.getPropertyValue(k));
    if (!v && theme.plain) { own.forEach((k, i) => theme.plain[i] ? root.style.setProperty(k, theme.plain[i]) : root.style.removeProperty(k)); theme.plain = null; }
    accentWear(root, v);
    for (const [k, c] of [['accent', song.a], ['accent-fg', accentFg(song.a)], ['ground', song.ground], ['tone', song.tone], ['tonefg', song.tonefg]]) root.style.setProperty('--song-' + k, c);
    if (v?.glow) { root.style.setProperty('--glow', v.glow); root.style.setProperty('--glow-light', v.glowLight); } else { root.style.removeProperty('--glow'); root.style.removeProperty('--glow-light'); }
    if (theme.head?.el.isConnected) accentWear(theme.head.el, theme.page?.v || v || FIXED);
    if (theme.bar?.el.isConnected) accentWear(theme.bar.el, theme.bar.v);
  };
  // the page with the colour has gone: the next one's own colour takes over as soon as it is read, and a page without one goes back to the song's at once
  {
    let since = 0;
    const plain = () => { since = 0; if (theme.page && !theme.page.el.isConnected) { theme.page = null; themePaint(false); } };
    const left = () => {
      if (theme.head && !theme.head.el.isConnected) theme.head = null;
      if (theme.atHome !== null && theme.atHome !== atHome() && !theme.page) themePaint(false);   // to or from Home: a grey song is worn there only
      if (!theme.page || theme.page.el.isConnected || since) return;
      if ([...document.querySelectorAll(PAGE_HEAD)].some((e) => e._accUrl !== null && e.closest('main.content'))) since = setTimeout(plain, 1500); else plain();
    };
    new MutationObserver(left).observe(document.documentElement, { childList: true, subtree: true });
  }
  // a hue at one lightness and at most one strength, so a yellow and a blue weigh the same and any two colours sit together (OKLCH; the hue is the cover's)
  const evenly = (rgb, L, cMax, alpha) => {
    const lin = rgb.map((x) => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
    const l = Math.cbrt(.4122214708 * lin[0] + .5363325363 * lin[1] + .0514459929 * lin[2]), m = Math.cbrt(.2119034982 * lin[0] + .6806995451 * lin[1] + .1073969566 * lin[2]), s = Math.cbrt(.0883024619 * lin[0] + .2817188376 * lin[1] + .6299787005 * lin[2]);
    const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, b = .0259040371 * l + .7827717662 * m - .808675766 * s, C = Math.hypot(a, b), hue = Math.atan2(b, a);
    for (let c = Math.min(C, cMax); ; c -= .01) {
      const A = Math.max(0, c) * Math.cos(hue), B = Math.max(0, c) * Math.sin(hue);
      const p = (L + .3963377774 * A + .2158037573 * B) ** 3, q = (L - .1055613458 * A - .0638541728 * B) ** 3, r = (L - .0894841775 * A - 1.291485548 * B) ** 3;
      const out = [4.0767416621 * p - 3.3077115913 * q + .2309699292 * r, -1.2684380046 * p + 2.6097574011 * q - .3413193965 * r, -.0041960863 * p - .7034186147 * q + 1.707614701 * r];
      // (a strength the screen can't show at this lightness is lowered, never clipped: clipping turns the hue)
      if (c > 0 && out.some((x) => x < -.002 || x > 1.002)) continue;
      const [R, G, Bl] = out.map((x) => { x = Math.min(1, Math.max(0, x)); return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)); });
      return alpha === undefined ? `rgb(${R}, ${G}, ${Bl})` : `rgba(${R}, ${G}, ${Bl}, ${alpha})`;
    }
  };
  // reads a cover once (however many elements ask), then paints every element still showing it; an error tries again later, up to 6 times
  const accentRead = (url, tries) => {
    if (accentBusy.has(url)) return;
    accentBusy.add(url);
    const img = new Image();
    const done = (v) => {
      accentBusy.delete(url);
      if (v) { accentKnown.set(url, v); if (accentKnown.size > 80) accentKnown.delete(accentKnown.keys().next().value); }
      let still = false;
      for (const el of [...accentWaiting]) {
        if (!el.isConnected && el !== document.documentElement) { accentWaiting.delete(el); continue; }
        if (el._accUrl !== url) continue;
        if (v) { accentPaint(el, v); accentWaiting.delete(el); }
        else if (tries < 6) {
          still = true;
          // (a page drawn over the last one keeps its element: with a cover that doesn't come it stood in the last page's colour until all tries were over)
          if (tries === 1 && theme.page?.el === el) accentPaint(el, null);
        }
        else { accentWaiting.delete(el); if (!el.dataset.accent) accentPaint(el, null); }   // never read: the default, if nothing is showing
      }
      if (!v && still) setTimeout(() => accentRead(url, tries + 1), Math.min(20000, 600 * 2 ** tries));
    };
    img.onerror = () => done(null);
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 24;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24);
        const px = g.getImageData(0, 0, 24, 24).data;
        const [one, two, back] = window.flacie.coverColours(px);
        const col = (b, l, smax = .85) => { const [r, gg, bb] = window.flacie.rgbOf(b.h / 360, b.s ? Math.min(smax, b.s) : 0, l); return `rgb(${r}, ${gg}, ${bb})`; };
        const own = window.flacie.rgbOf(one.h / 360, one.s ? Math.min(.85, one.s) : 0, .5);
        done({ h: one.h, s: one.s, leads: one.s > 0 && one.lead >= LEAD, a: evenly(own, .79, .13), glow: evenly(own, .42, .1, .75), glowLight: evenly(own, .86, .08, .7), b: col(two, .32), from: 'cover', ground: col(back, .16, .5), tone: col(back, .26, .45), tonefg: col(back, .92, .4), pal: window.flacie.coverPalette(px) });
      } catch { done(null); }
    };
    img.src = url;
  };
  let baseVolume = 1, fadeGain = 1, loudGain = 1, xfadeGain = 1, xfadeSecs = 0, xfadeIn = false, xfadeOut = false, xfadeRaf = 0, xfadeT = 0;
  // duckGain: the music under the DJ's clip (djPlay, djSay), applied after the rest is capped so the music always goes down by the same share
  let duckGain = 1;
  // "Volume limit" (as on the phone): the volume never goes above this share, whatever the slider says; 1 = off, kept in this browser
  let volLimit = 1;
  try { const l = parseFloat(localStorage.getItem("flacie.volLimit")); if (l > 0 && l <= 1) volLimit = l; } catch { }
  let userVolAt = -1e9;
  try { const ol = localStorage.getItem("flacie.oldLooks"); if (ol) ol.split(" ").filter(Boolean).forEach(c => document.documentElement.classList.add(c)); } catch { }
  // tap-to-ear's swap: swapGain dips ~50 ms around the change, swapMatch keeps the lossless file as loud as the stream it took over from (1 again on the next song)
  let swapGain = 1, swapMatch = 1;
  // Back from an ad break (4t6): the song over the adverts goes on in a second player from the moment the station is asked for until its sound has really
  // begun, then the one fades into the other. The switch itself was the silence: the song stopped first, and the station took a request, its first sound
  // and a cushion to be heard. [bridgeIn]: the station's share of the volume meanwhile, so the two are never both at full level.
  let bridge = null, bridgeIn = 1;
  const bridgeVol = () => { if (bridge) bridge.el.volume = Math.min(1, Math.max(0, Math.min(baseVolume, volLimit) * fadeGain * bridge.loud)) * duckGain * bridge.out; };
  const bridgeDrop = () => {
    const b = bridge; if (!b) return;
    bridge = null; clearInterval(b.timer); clearTimeout(b.unused);
    b.el.pause(); b.el.removeAttribute("src"); b.el.load();
    if (bridgeIn !== 1) { bridgeIn = 1; applyVol(); }
  };
  // the song's own player is about to be given the station: heard from here on
  const bridgeCarry = () => {
    const b = bridge; clearTimeout(b.unused);
    b.on = true; bridgeIn = 0; applyVol(); b.el.muted = false;
    let at = -1, moved = 0, from = 0;
    b.timer = setInterval(() => {
      if (bridge !== b) return;
      if (!from) {
        const t = audio.currentTime;
        const heard = isLive(audio.src) && !liveHolding && !audio.paused && !audio.muted && audio.readyState >= 3 && t > 0;
        moved = heard && at >= 0 && t > at ? moved + 1 : heard && t === at ? moved : 0; at = heard ? t : -1;
        if (moved < 2) return;
        from = performance.now();
      }
      const k = Math.min(1, (performance.now() - from) / 400);
      if (k === 1) { bridgeDrop(); return; }
      b.out = Math.cos(k * Math.PI / 2); bridgeIn = Math.sin(k * Math.PI / 2); applyVol();
    }, 40);
  };
  const applyVol = () => { audio.volume = Math.min(1, Math.max(0, Math.min(baseVolume, volLimit) * fadeGain * loudGain * xfadeGain * swapGain * swapMatch)) * duckGain * bridgeIn; bridgeVol(); quietLift(); };
  // a quiet song near full volume: what the evening-out asks for past full volume, a browser's volume can't give. That much is added before a limiter that holds the
  // peaks, as Spotify does (4x9). Not on phones: their browsers stop such sound once the screen is off. Never made before a press: it would stay silent.
  let liftFx = null;
  const quietLift = () => {
    const want = Math.min(2, Math.min(baseVolume, volLimit) * loudGain);
    if (!liftFx) {
      if (want < 1.03 || audio.paused || !navigator.userActivation?.hasBeenActive || matchMedia("(pointer: coarse)").matches || isLive(audio.src) || !toneGraph()) return;
      const c = toneCtx, g = c.createGain(), lim = c.createDynamicsCompressor();
      lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.003; lim.release.value = 0.1; g.connect(lim); lim.connect(eqF[0]);
      liftFx = { g, on: false, want: 1 }; wake(c); toneApply();
    }
    const on = want >= 1.03 && !isLive(audio.src);
    if (on !== liftFx.on) { liftFx.on = on; toneSrc.disconnect(); toneSrc.connect(on ? liftFx.g : eqF[0]); }
    // (the browser's limiter turns everything up by 1.14 dB at these figures: taken off again)
    if (on && liftFx.want !== want) { liftFx.want = want; liftFx.g.gain.setTargetAtTime(want * 0.877, toneCtx.currentTime, 0.02); }
  };
  // fade between songs: the end fades out and the start fades in (not across the tracks of one album); the same arithmetic as the app: cosine, over at most a third of the song
  const cosFade = (rem, f) => rem >= f ? 1 : rem <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * rem / f);
  const xfadeStep = () => {
    xfadeRaf = 0;
    if (xfadeSecs <= 0 || audio.paused || !isFinite(audio.duration) || audio.duration <= 0) { if (xfadeGain !== 1) { xfadeGain = 1; applyVol(); } return; }
    const f = Math.min(xfadeSecs, audio.duration / 3);
    const g = Math.min(xfadeIn ? cosFade(audio.currentTime, f) : 1, xfadeOut ? cosFade(audio.duration - audio.currentTime, f) : 1);
    if (Math.abs(g - xfadeGain) > 0.002 || g === 1 && xfadeGain !== 1) { xfadeGain = g; applyVol(); }
    // every frame only while it fades: it asked for 60 a second all through the song, and while it was paused too (4t4). It looks again just before the end fades
    const quiet = g < 1 ? 0 : xfadeOut ? (audio.duration - f - audio.currentTime) / (audio.playbackRate || 1) * 1000 - 100 : 1000;
    if (quiet > 0) xfadeT = setTimeout(xfadeWake, Math.min(quiet, 1000)); else xfadeRaf = requestAnimationFrame(xfadeStep);
  };
  const xfadeWake = () => { clearTimeout(xfadeT); xfadeT = 0; if (xfadeSecs > 0) xfadeRaf ||= requestAnimationFrame(xfadeStep); };
  for (const e of ["play", "seeking", "seeked", "durationchange", "ratechange"]) audio.addEventListener(e, xfadeWake);
  try { const v = parseFloat(localStorage.getItem("flacie.volume")); if (v >= 0 && v <= 1) { audio.volume = v; baseVolume = v; } } catch { }
  // a remix preview (Make a version…) plays in its own <audio>, which started at full volume whatever the volume was set to: it is heard at the
  // player's volume instead (Remix studio, "the preview loudness is off", 13 Dec)
  document.addEventListener("play", e => {
    const el = e.target;
    // and the song's evening-out (data-gain), as the song itself plays (13 Dec)
    if (el instanceof HTMLAudioElement && el.classList.contains("remix-preview")) el.volume = Math.min(1, Math.max(0, Math.min(baseVolume, volLimit) * (parseFloat(el.dataset.gain) || 1)));
  }, true);
  audio.preload = "auto";
  // the EQ (eq(), tone(), bass()): five bands the music goes through (a bass shelf, three peaks, a treble shelf), made the first time one is moved off
  // flat; what was set last time comes back. Once the music goes through them, the analysers tap the same graph (no second copy of the song: buildGraph)
  const EQ_HZ = [100, 400, 1000, 3000, 8000];
  // a sound graph put to rest is woken: "suspended" everywhere, "interrupted" on an iPhone after a call or Siri (3q8, 22 Dec: only the first was, so
  // with the equaliser on the music stayed silent after a call)
  const wake = (c) => { if (c && c.state !== "running" && c.state !== "closed") c.resume().catch(() => { }); };
  // what this browser cannot play is told to the server, which has it converted on the way (3q8: Safari and Opus or Ogg; MediaEndpoints, "flacie.cant")
  try {
    const cant = [["opus", 'audio/ogg; codecs="opus"'], ["ogg", 'audio/ogg; codecs="vorbis"'], ["webm", 'audio/webm; codecs="opus"']].filter(([, t]) => !audio.canPlayType(t)).map(([k]) => k).join(".");
    document.cookie = `flacie.cant=${cant}; path=/; max-age=${cant ? 31536000 : 0}; samesite=lax`;
  } catch { }
  let toneCtx = null, toneSrc = null, eqF = null, eqAn = null, eqL = null, eqR = null, eqGains = [0, 0, 0, 0, 0], mega = false, toneRateHint = 0;
  try {
    const e = (localStorage.getItem("flacie.eq") || "").split(",").map(Number);
    if (e.length === 5 && e.every(Number.isFinite)) eqGains = e;
    else { const t = (localStorage.getItem("flacie.tone") || "").split(",").map(Number); if (t.length === 2 && t.every(Number.isFinite)) eqGains = [t[0], 0, 0, 0, t[1]]; }
  } catch { }
  const eqFlat = () => eqGains.every((g) => !g);
  const toneGraph = () => {
    if (eqF) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      // opened at the file's own rate when it is known, so the song is not resampled on its way through
      try { toneCtx = toneRateHint >= 8000 && toneRateHint <= 192000 ? new AC({ sampleRate: toneRateHint, latencyHint: "playback" }) : new AC({ latencyHint: "playback" }); } catch { toneCtx = new AC(); }
      const src = toneSrc = toneCtx.createMediaElementSource(audio);
      eqF = EQ_HZ.map((hz, i) => { const f = toneCtx.createBiquadFilter(); f.type = i === 0 ? "lowshelf" : i === 4 ? "highshelf" : "peaking"; f.frequency.value = hz; f.Q.value = 0.9; f.gain.value = 0; return f; });
      let at = src; for (const f of eqF) { at.connect(f); at = f; }
      at.connect(toneCtx.destination);
      // the analysers on what is heard (the earbuds, the meters, the Info tab's graphs read these instead of a second copy)
      eqAn = toneCtx.createAnalyser(); eqAn.fftSize = 2048; eqAn.smoothingTimeConstant = 0.7; at.connect(eqAn);
      const up = toneCtx.createGain(); up.channelCount = 2; up.channelCountMode = "explicit"; up.channelInterpretation = "speakers";
      const split = toneCtx.createChannelSplitter(2); eqL = toneCtx.createAnalyser(); eqR = toneCtx.createAnalyser(); eqL.fftSize = eqR.fftSize = 2048; eqL.smoothingTimeConstant = eqR.smoothingTimeConstant = 0;
      at.connect(up); up.connect(split); split.connect(eqL, 0); split.connect(eqR, 1);
      if (typeof onPlaybackGraph === "function") onPlaybackGraph();
      return true;
    } catch { toneCtx = eqF = eqAn = eqL = eqR = null; return false; }
  };
  let onPlaybackGraph = null;   // (set below: the twin is let go once the music itself can be read)
  const toneApply = () => {
    if (!eqF) return;
    wake(toneCtx);
    eqF.forEach((f, i) => f.gain.setTargetAtTime(eqGains[i] + (i === 0 && mega ? 9 : 0), toneCtx.currentTime, 0.04));
  };
  // "Make a version" heard at once on the song playing (3r1, 22 Dec): the speed on top of the song's own, the pitch kept or let go, and for the two that
  // need it a bass lift or a room with a limiter behind it, after the EQ. Null = the song as it was made. Only what is heard here: the kept file is
  // made by the server's remix studio.
  const VERSIONS = { slowed: { r: 0.85, keep: true, bass: 2, wet: 0.4 }, deeper: { r: 0.85, keep: false, bass: 0, wet: 0 }, sped: { r: 1.25, keep: true, bass: 0, wet: 0 }, bass: { r: 1, keep: true, bass: 9, wet: 0 } };
  let ver = null, verFx = null;
  const keepPitch = (k) => { audio.preservesPitch = k; audio.mozPreservesPitch = k; audio.webkitPreservesPitch = k; };
  const verGraph = () => {
    if (verFx) return true;
    if (!toneGraph()) return false;
    const c = toneCtx, last = eqF[eqF.length - 1], shelf = c.createBiquadFilter(), room = c.createConvolver(), dry = c.createGain(), wet = c.createGain(), lim = c.createDynamicsCompressor();
    shelf.type = "lowshelf"; shelf.frequency.value = 110; shelf.gain.value = 0; wet.gain.value = 0;
    const n = Math.round(c.sampleRate * 2.4), ir = c.createBuffer(2, n, c.sampleRate);
    for (let h = 0; h < 2; h++) { const d = ir.getChannelData(h); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 2.6) * Math.min(1, i / 900); }
    room.buffer = ir; lim.threshold.value = -6; lim.ratio.value = 12;
    shelf.connect(dry); shelf.connect(room); room.connect(wet); dry.connect(lim); wet.connect(lim); lim.connect(c.destination);
    verFx = { last, shelf, dry, wet, on: false };
    return true;
  };
  const verPlug = (on) => {
    if (!verFx || verFx.on === on) return;
    verFx.on = on;
    if (on) { verFx.last.connect(verFx.shelf); verFx.last.disconnect(toneCtx.destination); } else { verFx.last.connect(toneCtx.destination); verFx.last.disconnect(verFx.shelf); }
  };
  const setVersion = (id) => {
    const was = ver, v = VERSIONS[id] || null, base = audio.defaultPlaybackRate / (was ? was.r : 1);
    ver = v;
    audio.defaultPlaybackRate = audio.playbackRate = base * (v ? v.r : 1); keepPitch(v ? v.keep : true);
    if (v && (v.bass || v.wet) && verGraph()) {
      wake(toneCtx);
      const t = toneCtx.currentTime, to = (p, x) => p.setTargetAtTime(x, t, 0.07);
      // (turned down by about what the lift adds, so a bigger bass is not only a louder song)
      to(verFx.shelf.gain, v.bass); to(verFx.dry.gain, (1 - v.wet * 0.45) * 10 ** (-v.bass / 34)); to(verFx.wet.gain, v.wet * 0.5); verPlug(true);
    } else verPlug(false);
    return v ? id : null;
  };
  const eqSave = () => { try { localStorage.setItem("flacie.eq", eqGains.join(",")); localStorage.removeItem("flacie.tone"); } catch { } };
  // an EQ kept from last time is put back as the music starts (a page can only start its audio after a click or a key)
  audio.addEventListener("play", () => { if (eqF) { wake(toneCtx); } else if (!eqFlat() && toneGraph()) toneApply(); quietLift(); });
  let dotnet = null, lastSent = 0;
  // while the line to the server is down (the reconnect notice is up) nothing is sent: the music plays on and its clock ticks twice a second, and each
  // call then ended as a page error that .catch never saw, as Blazor itself drops the failed send (3t9)
  const lineDown = () => !!document.getElementById("components-reconnect-modal")?.matches(".components-reconnect-show, .components-reconnect-failed, .components-reconnect-rejected");
  const send = (m, ...a) => dotnet && !lineDown() && dotnet.invokeMethodAsync(m, ...a).catch(() => {});
  audio.addEventListener("timeupdate", () => {
    const now = performance.now();
    if (now - lastSent > 500) {
      // a live stream's length is Infinity, which can't be sent (every update was lost: the live lyrics and ad breaks never saw the position)
      lastSent = now; send("OnTime", audio.currentTime, isFinite(audio.duration) ? audio.duration : 0);
      // how far behind the station's live sound this player is (the cushion, and any gap since): the live lyrics' timing allows for it
      if (isLive(audio.src) && liveConnectAt) send("OnLiveBehind", Math.max(0, (now - liveConnectAt) / 1000 - audio.currentTime));
    }
  });
  audio.addEventListener("play", () => { send("OnState", true); showPlay(); });
  audio.addEventListener("pause", () => { if (leaving) return; send("OnState", false); showPlay(); });
  // live radio (owner, 13 Dec: "…", "…"): a live stream has no end
  // and no earlier second to go back to. A drop, an end or a long stall reconnects at once, then 0.5 s, 1 s, 2 s, 3 s apart, never skipped (23 Dec, 2c9: it
  // was 1 s, then up to 8, all of it silence), telling the server how far the sound had come, which goes on from there; playing again after a pause joins it live, not where it stopped, so every device hears the same moment.
  const isLive = src => typeof src === "string" && src.includes("/api/radio/live/");
  // [livePos]: the second the last connection that gave sound had reached; [liveCame], [liveCameAt]: how much sound has come, and when more last did
  let livePos = 0, liveOf = "", liveCame = 0, liveCameAt = 0, liveJoined = false;
  // Chrome hands on whole blocks of 32 kB, so new sound shows every 2.05 s at 128 kbps, and never later than that before it runs dry: 2.3 s without any is a
  // dead line. It was 3 s, of which the last 0.7 to 0.9 were heard as silence (24 Dec, 2c9)
  const LIVE_DEAD = 2300;
  const liveComing = () => {
    if (!isLive(audio.src)) return;
    const b = audio.buffered, end = b.length ? b.end(b.length - 1) : 0;
    if (end !== liveCame) { liveCame = end; liveCameAt = performance.now(); }
    if (audio.currentTime > 0.5) { livePos = audio.currentTime; liveOf = new URL(audio.src, location.href).searchParams.get("r") ?? ""; }
    if (!liveHolding && livePlayed && audio.currentTime > 3) liveTries = 0;   // it plays: the next drop is taken up at once again
  };
  for (const e of ["progress", "timeupdate", "waiting"]) audio.addEventListener(e, liveComing);
  let liveTries = 0, liveTimer = 0, livePausedAt = 0, liveStall = 0, livePlayed = false;
  // a cushion of sound before a station plays, and again after any gap (owner, 14 Dec: "…"): the stream
  // comes through the tunnel in uneven bursts, and a player started with nothing banked ran dry, came back on each scrap and ran dry again. It
  // plays silently at the slowest speed the browser allows (a paused live stream stops loading) until a few seconds are banked, then at its
  // own speed with the sound on; the play button shows it as playing, with the buffering spinner.
  let liveHolding = false, liveHoldTimer = 0, liveCheck = null, liveConnectAt = 0, liveRateWas = 1, liveSlowAt = 0;
  const LIVE_CUSHION = 4;
  const liveAhead = () => { const b = audio.buffered; return b.length ? b.end(b.length - 1) - audio.currentTime : 0; };
  const liveHoldOff = () => {
    if (!liveHolding) return;
    liveHolding = false; liveCheck = null; clearTimeout(liveHoldTimer); liveHoldTimer = 0;
    audio.defaultPlaybackRate = liveRateWas; audio.playbackRate = liveRateWas; audio.muted = false; buffering(false);
  };
  const liveHold = () => {
    if (!isLive(audio.src) || liveHolding) return;
    liveHolding = true; buffering(true);
    liveRateWas = audio.defaultPlaybackRate || 1;
    audio.muted = true;
    // slow only once the stream has started (at that speed the browser never starts reading it); the default speed too, which a new source resets to
    const slow = () => { liveSlowAt = performance.now(); if (liveHolding) { audio.defaultPlaybackRate = 0.0625; audio.playbackRate = 0.0625; } };
    if (audio.readyState >= 1) slow(); else audio.addEventListener("loadedmetadata", slow, { once: true });
    if (audio.paused) audio.play().catch(() => { });
    const src = audio.src, t0 = performance.now();
    let most = 0, mostAt = t0;
    const check = () => {
      clearTimeout(liveHoldTimer);
      if (!liveHolding) return;
      if (audio.src !== src) { liveHoldOff(); return; }
      // the cushion banked, or as much as the browser will hold ahead (it stops loading once it thinks it has enough)
      if (liveAhead() >= LIVE_CUSHION || audio.readyState === 4 && audio.networkState === 1 && liveAhead() >= 1) { liveHoldOff(); return; }
      // Edge and Chrome never say more than about 2.2 s of an AAC station (KISS) is banked, however much has come: waiting for 4 was 15 s of silence at every
      // start, every way back from an ad break and every small gap (owner, 17 Dec, 1z8 + 1z9: "…", "…"). So once what it says stops growing, that is all it will ever say, and the sound goes on
      if (liveAhead() > most + 0.15) { most = liveAhead(); mostAt = performance.now(); }
      // (at about 2.2 s it is at that most already: a third of a second without growth will do, 24 Dec)
      if (most >= 1 && performance.now() - mostAt > (most >= 1.9 ? 300 : 700)) { liveHoldOff(); return; }
      // not started after 25 s (some stations take a while), or started but nothing more for 15 s: open it again; some, but slowly: play what there is
      const waited = performance.now() - t0;
      liveComing();
      // it had played, and now nothing at all comes: the line is dead without having said so (another network), so it is asked for afresh (2c9)
      // a new connection gets longer to answer, but the first few after a dead line less: the browser asks over other lines it still had open, which died with it, one
      // after another, and at 6 s each the station stayed away for half a minute (23 Dec). FLACie has the sound at hand and answers at once
      if (liveJoined && liveAhead() < 0.5 && performance.now() - Math.max(liveCameAt, liveConnectAt) > livePatience()) { liveHoldOff(); liveClear(); liveReconnect("dead"); return; }
      if (audio.readyState < 1 ? waited > 25000 : waited > 15000 && performance.now() - liveSlowAt > 15000) {
        const dry = liveAhead() < 0.5; liveHoldOff(); if (dry) liveReconnect("stall"); return;
      }
      liveHoldTimer = setTimeout(check, 100);
    };
    // looked at now, not a quarter of a second later, and ten times a second after that: when the sound runs dry on a line that has been silent for
    // seconds, the new one is asked for at that moment (24 Dec, 2c9: 1.8 s of silence, of which a third was waiting to look)
    liveCheck = check; check();
  };
  // more sound: looked at then too, not only by the timer, which a tab in the background gets once a second or once a minute
  // (all of the look, not only "four seconds are banked": Chrome never says more than 2.2 of some stations, and with timers of a second the sound came 3 s late, 24 Dec)
  for (const e of ["progress", "timeupdate", "canplaythrough"]) audio.addEventListener(e, () => liveCheck?.());
  // Nothing has come for three seconds while the sound in hand still plays. A line that died without a word (another network) took every connection the browser
  // keeps open with it, and the next tries went over those one after another: 12 s of silence (24 Dec, 2c9). A few small questions at once use them all: one
  // without an answer within a second is closed, so by the time the sound runs out the next try gets a new connection at once.
  // [liveUp]: when they were last answered, 0 when they were not. A connection opened after that is good, so silence on it is the station's own: it is left
  // open longer, and what follows it comes at once. With the line in doubt it was closed and opened again further and further apart, and a station that came
  // back in between waited for the next try (24 Dec).
  let liveAsking = false, liveUp = 0;
  const livePatience = () => liveUp ? (liveConnectAt > liveUp ? 6000 : 1200) : audio.readyState < 1 ? (liveTries <= 5 ? 2000 : 6000) : LIVE_DEAD;
  // Asked once, all five could go over dead connections: nobody had an answer, and the next try waited two seconds on another dead one (24 Dec). So they are
  // asked again, a few times, until one is answered or sound comes in.
  const liveClear = (more) => {
    if (liveAsking || !isLive(audio.src) || !liveJoined) return;
    liveAsking = true; const asked = performance.now(), left = typeof more === "number" ? more : 5;
    Promise.allSettled(Array.from({ length: 5 }, (_, i) => fetch(`/healthz?${Date.now()}-${i}`, { cache: "no-store", signal: AbortSignal.timeout(1000) }))).then((all) => { liveAsking = false; liveUp = all.some((x) => x.status === "fulfilled" && x.value.ok) ? performance.now() : 0;
      if (!liveUp && left && !audio.paused && !(liveCameAt > asked)) setTimeout(() => { if (!audio.paused && !(liveCameAt > asked)) liveClear(left - 1); }, Math.max(0, 1000 - (performance.now() - asked))); });
  };
  audio.addEventListener("stalled", () => liveClear());
  // every silence goes into the server's radio log with its cause, once it is over and the line works again (1h4, 25 Dec)
  let liveQuietAt = 0, liveQuietOf = "", liveQuietPos = 0;
  // (after a restart of the server the page loads again in the middle of it: the silence goes on from where the old page had got)
  try { const v = JSON.parse(sessionStorage.getItem("flacie.quiet") || "null"); sessionStorage.removeItem("flacie.quiet"); if (v && Date.now() - v.at < 60000) { liveQuietAt = performance.now() - (Date.now() - v.at); liveQuietOf = v.of; liveQuietPos = v.pos; } } catch { }
  const liveQuiet = () => { if (!liveQuietAt && liveJoined && isLive(audio.src)) { liveQuietAt = performance.now(); liveQuietOf = new URL(audio.src, location.href).pathname; liveQuietPos = livePos; } };
  const liveHeardAgain = () => {
    if (!liveQuietAt) return;
    const u = new URL(audio.src || "/", location.href);
    if (u.pathname !== liveQuietOf) { liveQuietAt = 0; return; }
    if (liveHolding || audio.paused || audio.muted || audio.readyState < 3 || !(audio.currentTime > 0)) return;
    const secs = (performance.now() - liveQuietAt) / 1000; liveQuietAt = 0;
    if (secs >= 0.3 && secs < 3600) fetch(`${u.pathname}/silent?p=${encodeURIComponent(u.searchParams.get("p") ?? "")}&secs=${secs.toFixed(2)}&at=${liveQuietPos.toFixed(1)}`, { method: "POST", credentials: "same-origin", keepalive: true }).catch(() => { });
  };
  audio.addEventListener("timeupdate", liveHeardAgain);
  const liveBase = src => { const u = new URL(src, location.href); u.searchParams.delete("r"); u.searchParams.delete("at"); u.searchParams.delete("of"); return u; };
  let liveOff = false;   // the station is paused, or was put back paused (a browser pauses one whose stream ended too: that is not it)
  const liveReconnect = (why) => {
    const src = audio.src;
    if (!isLive(src) || liveTimer || (liveOff && why !== "resume")) return;   // paused by a person: nothing starts it again but Play (4j6)
    const wait = why === "resume" ? 0 : why === "dead" ? (liveTries++ ? 250 : 0) : ((n) => [0, 500, 1000][n] ?? (n < 29 ? 1500 : 3000))(liveTries++);
    root.classList.add("live-reconnecting");
    const go = () => {
      liveTimer = 0;
      if (audio.src !== src) return;
      if (liveOff) { root.classList.remove("live-reconnecting"); return; }
      liveComing(); if (why !== "resume") liveQuiet(); livePlayed = false; liveHoldOff(); liveCame = 0;
      const u = liveBase(src); u.searchParams.set("r", Date.now().toString(36));
      // Play after a pause joins it live; a dropped line goes on from where the sound stopped
      // (at: the second it was heard to; of: the connection that second is counted in, which is not always the last one tried)
      if (why !== "resume" && livePos > 0) { u.searchParams.set("at", livePos.toFixed(2)); u.searchParams.set("of", liveOf); }
      audio.src = u.toString(); liveConnectAt = performance.now(); liveHold();
    };
    // (not through a timer when it is to happen now: a silent tab in the background gets its timers late)
    if (wait) liveTimer = setTimeout(go, wait); else go();
  };
  // a line that is gone (to the server, or a station's sound) is said in the same places as every short message (3s5): the server can draw nothing then, so
  // the words are put on the chip and the bar's second line here (data-line, living-sleeve.css). The notice itself only shows when neither is in sight, or
  // when it has a button (Reload). A short gap says nothing.
  {
    let since = 0, tick = 0;
    const words = (box) => {
      if (box.matches(".components-reconnect-failed, .components-reconnect-rejected")) return null;
      const say = (q, after) => [box.querySelector(q).textContent, after];
      if (box.matches(".components-reconnect-show")) return say(".rc-show", 1500);
      if (box.matches(".rc-wait")) return say(".rc-slow", 0);
      return root.classList.contains("live-reconnecting") && isLive(audio.src) && !liveOff && document.querySelector("[data-says]") ? say(".rc-show", 1500) : null;
    };
    const look = () => {
      const box = document.getElementById("components-reconnect-modal"); if (!box) return;
      const w = words(box), spots = document.querySelectorAll("[data-says]");
      if (!w) { clearInterval(tick); tick = since = 0; for (const e of spots) e.removeAttribute("data-line"); box.removeAttribute("data-quiet"); box.removeAttribute("data-live"); return; }
      since ||= performance.now(); tick ||= setInterval(look, 400);   // (Now Playing may be opened or closed meanwhile)
      if (performance.now() - since < w[1]) return;
      for (const e of spots) if (e.getAttribute("data-line") !== w[0]) e.setAttribute("data-line", w[0]);
      box.toggleAttribute("data-live", !box.matches(".components-reconnect-show, .rc-wait"));
      box.setAttribute("data-quiet", ""); box.toggleAttribute("data-quiet", flacieSaysSeen());   // (out of the way first: it may lie over the place that is looked at)
    };
    const start = () => {
      const box = document.getElementById("components-reconnect-modal"); if (!box) return;
      const watch = new MutationObserver(look); watch.observe(box, { attributes: true, attributeFilter: ["class"] }); watch.observe(root, { attributes: true, attributeFilter: ["class"] });
    };
    if (document.readyState === "loading") addEventListener("DOMContentLoaded", start); else start();
  }
  // the network is back: at once, whatever wait was left
  addEventListener("online", () => { if (liveTimer) { clearTimeout(liveTimer); liveTimer = 0; liveTries = 0; liveReconnect("online"); } });
  // sound again: a reconnect still waiting to happen is called off (owner, 14 Dec: "…": one queued during a slow start
  // went ahead a moment after the station had begun, and cut it)
  audio.addEventListener("playing", () => { if (!liveHolding) liveTries = 0; livePlayed = true; liveJoined = isLive(audio.src); clearTimeout(liveStall); clearTimeout(liveTimer); liveTimer = 0; root.classList.remove("live-reconnecting"); });
  audio.addEventListener("pause", () => { if (isLive(audio.src)) { liveOff = !audio.ended; liveQuietAt = 0; liveHoldOff(); livePausedAt = performance.now(); }
    if (bridge && (!bridge.on || isLive(audio.src) && liveOff)) bridgeDrop(); });
  audio.addEventListener("play", () => {
    liveOff = false;
    if (isLive(audio.src) && livePausedAt && performance.now() - livePausedAt > 1500) { livePausedAt = 0; liveTries = 0; liveReconnect("resume"); }
  });
  audio.addEventListener("waiting", () => {
    if (!isLive(audio.src)) return;
    // ran dry once playing: bank a cushion again rather than stutter back in on every scrap
    if (livePlayed && !audio.paused) { liveQuiet(); if (!liveHolding) send("OnLiveDry", audio.currentTime); liveHold(); return; }
    clearTimeout(liveStall);
    // stuck means the sound has stopped moving: 8 s once a station has played, 25 s for its first start (some take a while to fill up)
    const at = audio.currentTime, src = audio.src;
    liveStall = setTimeout(() => { if (audio.src === src && !audio.paused && audio.currentTime <= at + 0.5) liveReconnect("stall"); }, livePlayed ? 8000 : 25000);
  });
  audio.addEventListener("ended", () => { if (isLive(audio.src)) { liveQuiet(); liveReconnect("ended"); return; } endedAt = performance.now(); stopNext = false; send("OnEnded"); });
  // buffering: the play button shows a spinner (html.buffering) from the moment a song is asked for until it has data to play
  const root = document.documentElement;
  const buffering = on => { root.classList.toggle("buffering", !!on); };
  const check = () => buffering(audio.src && !audio.paused && audio.readyState < 3 && !audio.error);
  ["loadstart", "waiting", "stalled", "seeking", "play"].forEach(ev => audio.addEventListener(ev, check));
  ["playing", "canplay", "canplaythrough", "seeked", "pause", "emptied", "error", "ended"].forEach(ev => audio.addEventListener(ev, check));
  // a dropped connection mid-song: pick up again at the same second. A song the browser can't decode (e.g. WMA) fails
  // the same way every time, so after three tries it is skipped instead of retried forever.
  // Jellyfin not answering a song at all (the server gives it 15 s, then answers 504) is told apart: the player says "Couldn't reach Jellyfin", tries the
  // song once more, then skips it like any failed song; a second song in a row that Jellyfin does not answer stops the music instead of running down the queue.
  // [brokeAt]: the second a paused song's line broke at. askAgain: a song in error is asked for again when Play is pressed, from there (an element in error
  // does not load again by itself)
  let brokeAt = 0, cutOff = false;   // cutOff: the music was stopped by FLACie being away, not by a person: said once the page is back
  const askAgain = () => { if (!audio.error || !audio.src) return; const at = audio.currentTime || brokeAt; brokeAt = 0; jfTries = 0; audio.src = audio.src; if (at > 0 && !isLive(audio.src)) { selfSeek = true; audio.currentTime = at; } };
  let failures = 0, failedSrc = "", jfTries = 0, jfSrc = "", jfSkips = 0;
  // __flaciePlayingAt: when sound last started, for the song-start timing test (1z-song-start)
  audio.addEventListener("playing", () => { failures = 0; jfTries = 0; jfSkips = 0; cutOff = false; window.__flaciePlayingAt = performance.now(); });
  // the music stopped to wait for the line: said once it has lasted 3 s, at most once a minute (3s5). Not live radio, which says so itself
  let slowTimer = 0, slowSaid = -60000, slowUp = false;
  const slowOver = () => { clearTimeout(slowTimer); slowTimer = 0; };
  audio.addEventListener("waiting", () => {
    if (slowTimer || !audio.src || isLive(audio.src)) return;
    const src = audio.src;
    slowTimer = setTimeout(() => {
      slowTimer = 0;
      if (audio.src !== src || audio.paused || audio.readyState >= 3 || performance.now() - slowSaid < 60000) return;
      slowSaid = performance.now(); slowUp = true; send("OnStreamProblem", "slow", "wait");
    }, 3000);
  });
  for (const e of ["playing", "pause", "emptied", "ended"]) audio.addEventListener(e, slowOver);
  // and taken away once half a second of the song has sounded since (4n1). Counted in the song's own time: one look 500 ms after "playing" came too early on a
  // slow start, and nothing looked again
  let slowFrom = 0;
  for (const e of ["waiting", "playing", "seeked"]) audio.addEventListener(e, () => { slowFrom = audio.currentTime; });
  audio.addEventListener("timeupdate", () => {
    if (!slowUp || audio.seeking || audio.currentTime - slowFrom < 0.5) return;
    slowUp = false; send("OnStreamProblem", "slow", "over");
  });
  // A song whose line died without a word (Wi-Fi left behind, the phone on mobile data): the browser waits on it for minutes, and says nothing (4q2). So when nothing
  // of a song has come for three seconds, a few small questions at once find out: one that hears nothing while another is answered means the open connections are dead
  // (each is closed as it gives up). The song is then opened again at its second, as soon as the sound in hand is used up. All answered: either the song
  // held the only dead connection (28 Dec: 21 s of silence, every question answered) or it is slow at the server. It is opened again once, after 4.5 s, and then left alone for 20 s; none: there is no line, and it is asked again. A song that has sent nothing at all is left to the server first:
  // it gives Jellyfin 15 s for a first answer and then says why (opened again before that, the song was asked for over and over and the reason never shown).
  let songEnd = 0, songCame = 0, songOf = "", songAsking = false, songDead = false, songDoubt = false, songTimer = 0, songOpened = -1e6;
  const songSilent = () => audio.src && !isLive(audio.src) && !audio.error && !audio.ended && audio.networkState === 2;
  const songGrew = () => {
    let end = 0; for (let i = 0; i < audio.buffered.length; i++) end = Math.max(end, audio.buffered.end(i));
    if (songOf !== audio.src || end !== songEnd) { songOf = audio.src; songEnd = end; songCame = performance.now(); songDead = songDoubt = false; }
  };
  const songReopen = () => { const src = audio.src, at = audio.currentTime; songDead = songDoubt = false; songOpened = songCame = performance.now(); audio.src = src; if (at > 0) { selfSeek = true; audio.currentTime = at; } audio.play().catch(() => { }); };
  const songLook = async () => {
    clearTimeout(songTimer); songTimer = 0; songGrew();
    if (audio.paused || !songSilent()) return;
    const dry = audio.readyState < 3, quiet = performance.now() - songCame, least = audio.readyState ? 2900 : 17000;
    if (dry && (songDead || quiet > (performance.now() - songOpened > 30000 ? 4500 : 20000) && !songDoubt && audio.readyState > 0) && performance.now() - songOpened > 5000) { songReopen(); return; }
    if (!songDead && !songAsking && quiet > least && quiet < 600000) {
      songAsking = true; const src = audio.src;
      const all = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => fetch(`/healthz?${Date.now()}-${i}`, { cache: "no-store", signal: AbortSignal.timeout(1500) })));
      songAsking = false; if (audio.src !== src) return;
      songGrew(); if (performance.now() - songCame < 2900) return;
      const heard = all.filter((x) => x.status === "fulfilled" && x.value.ok).length;
      if (heard < 5) songDoubt = true;   // (kept until one is answered: with all five on dead connections the next five are the first to go over new ones)
      if (heard && songDoubt) songDead = true;
      if (songDead) { songLook(); return; }
    }
    songTimer = setTimeout(songLook, 1000);
  };
  for (const e of ["stalled", "waiting"]) audio.addEventListener(e, () => { if (!songTimer && !songAsking) songLook(); });
  audio.addEventListener("progress", songGrew);
  audio.addEventListener("loadstart", () => { songOf = ""; songGrew(); });   // (the same song asked for again has its time again)
  // why a song that sent nothing failed: "jellyfin" when Jellyfin did not answer it in time (an audio element never sees the HTTP status, so the server is asked)
  const failedWhy = async (src) => {
    try {
      const u = new URL(src, location.href); if (u.pathname !== "/stream" || !u.searchParams.get("p")) return "";
      // (redirect "manual": signed out, the server sends this to the sign-in page, which the audio element took for a broken song)
      const r = await fetch("/api/stream/why?p=" + encodeURIComponent(u.searchParams.get("p")), { cache: "no-store", credentials: "same-origin", redirect: "manual" });
      if (r.type === "opaqueredirect" || r.status === 401 || r.status === 403) return "signin";
      return r.ok ? ((await r.json()).why || "") : "";
    } catch { return ""; }
  };
  audio.addEventListener("error", async () => {
    if (!audio.src) return;
    if (isLive(audio.src)) { liveReconnect("error"); return; }
    const at = audio.currentTime, src = audio.src;
    // paused (or put back paused after a restart): it stays so, not tried again and not skipped. Play asks for it again, from this second (askAgain; 4j6)
    if (audio.paused) { brokeAt = at || brokeAt; return; }
    // (asked even for a song that had started: its first bytes may have come from the kept start, the rest refused)
    const why = await failedWhy(src);
    if (audio.src !== src) return;
    if (audio.paused) { brokeAt = at || brokeAt; return; }   // paused while the server was asked
    // Jellyfin dropped this sign-in (a token removed on its side): every song would fail and be skipped one by one (owner, 30 Nov). Stop, and go to
    // the sign-in page saying why; it comes back to this page afterwards
    if (why === "signin") {
      audio.pause(); failures = 0;
      location.href = "/login?error=" + encodeURIComponent("Jellyfin signed you out. Sign in again to keep listening.") + "&returnUrl=" + encodeURIComponent(location.pathname + location.search);
      return;
    }
    if (why === "jellyfin" && audio.readyState === 0) {
      if (audio.src !== src) return;   // moved on to another song meanwhile
      jfTries = src === jfSrc ? jfTries + 1 : 1; jfSrc = src;
      if (jfTries === 1) { send("OnStreamProblem", "jellyfin", "retry"); audio.src = src; audio.play().catch(() => {}); return; }
      jfTries = 0; failures = 0;
      send("OnStreamProblem", "jellyfin", jfSkips++ > 0 ? "stop" : "skip");
      return;
    }
    if (audio.src !== src) return;
    failures = src === failedSrc ? failures + 1 : 1; failedSrc = src;
    // its kept start played and then Jellyfin did not answer for the rest: said at once, not after four silent tries (22 Dec)
    if (why === "jellyfin" && failures === 1) send("OnStreamProblem", "jellyfin", "retry");
    // (a song that never started says so as it is skipped: owner, 25 Nov, "…")
    // (nothing to skip to while FLACie itself is away: the song waits, paused, for Play; 4j6)
    if (failures > 3 && lineDown()) { failures = 0; brokeAt = at; cutOff = true; audio.pause(); return; }
    if (failures > 3) { failures = 0; send("OnStreamProblem", "play", "skip"); return; }
    // the first try again is quick (a passing hiccup should cost a moment, not 1.5 s of silence at the start of a song), then 1.5 s apart
    setTimeout(() => { if (audio.src !== src) return; if (audio.paused) { brokeAt = at || brokeAt; return; } audio.src = src; selfSeek = true; audio.currentTime = at; audio.play().catch(() => {}); }, failures === 1 ? 300 : 1500);
  });
  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => { skipStop = false; if (!(stopNext && holdNext())) window.flacie.play(); });
    navigator.mediaSession.setActionHandler("pause", () => { if (skipping() && !inGap()) keyPlay(false); else if (!(stopNext && inGap()) && !holdNext()) window.flacie.pause(); });
    navigator.mediaSession.setActionHandler("nexttrack", () => askSkip(1));
    navigator.mediaSession.setActionHandler("previoustrack", () => askSkip(-1));
    navigator.mediaSession.setActionHandler("seekto", e => { selfSeek = false; audio.currentTime = e.seekTime; });
  }
  // The AI DJ (docs/spec/ai-dj.md): a short clip on a second small player over the start of a song, or the device's own voice when no clip could be
  // made. The music ducks to 20% under it (400 ms down, 600 ms back up) through duckGain alone, so the volume, the sleep fade, levelling, the fade
  // between songs, the EQ graph and the prefetch are untouched (the clip plays straight to the speakers, beside the graph). A pause or a seek of the
  // music stops it at once; so does djStop (a skip, a new queue). The clip's volume follows the volume set (and the sleep fade).
  let djAudio = null, djPre = null, djSpeaking = false, djTok = 0, duckTimer = 0, djVoices = null;
  // djLetGo: lets a song held back under a long line (djPlay's lead-in) go on now; null when none is held
  let djLetGo = null;
  // a seek the player makes itself (a long item resuming, a reconnect) is not a person seeking: it doesn't stop the DJ
  let selfSeek = false;
  // the person's DJ settings: how loud the DJ's voice is (of the music's volume) and how loud the music stays under it (djLevels)
  let djVol = 0.9, djDuck = 0.2, djCueOn = true;
  // The clip's voice goes through a light chain so it sits on top of the mix: a high-pass at 100 Hz (no boom from the music bed), a gentle presence
  // lift at 3 kHz, and a soft compressor. Only when the DJ's own AudioContext is running (a suspended one would silence the clip): else straight out.
  let djCtx = null, djNodes = null;
  const DJ_LIFT_DB = 12;
  const djContext = () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      if (!djCtx) djCtx = new AC();
      wake(djCtx);
      return djCtx.state === "running" ? djCtx : null;
    } catch { return null; }
  };
  const djChain = (a) => {
    const ctx = djContext(); if (!ctx || a.dataset.chain) return;
    try {
      const src = ctx.createMediaElementSource(a);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 100; hp.Q.value = 0.7;
      const pres = ctx.createBiquadFilter(); pres.type = "peaking"; pres.frequency.value = 3000; pres.Q.value = 0.9; pres.gain.value = 3;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
      // Aura's clips come out near -27 LUFS, mastered pop near -8: even over music turned down to 15 % the voice was lost (owner, 27 Oct). So the voice
      // is lifted 12 dB after the compressor, and a hard limiter just under full scale keeps the lifted peaks from clipping.
      const lift = ctx.createGain(); lift.gain.value = Math.pow(10, DJ_LIFT_DB / 20);
      const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
      src.connect(hp); hp.connect(pres); pres.connect(comp); comp.connect(lift); lift.connect(lim); lim.connect(ctx.destination);
      a.dataset.chain = "1"; djNodes = { highpass: hp, presence: pres, compressor: comp, lift, limiter: lim };
    } catch { }
  };
  // the cue before the voice: a soft rising whoosh of filtered noise made here (no recording, nothing to license), well under the voice. A band-pass
  // sweeping 300 Hz -> 3 kHz with a raised-cosine swell to its top at 0.25 s and a fade to nothing, as DjCaptions.swoosh on the phone (owner, 7 Nov:
  // "…")
  const djSwoosh = () => {
    const ctx = djContext(); if (!ctx) return false;
    try {
      const dur = 0.42, len = Math.round(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const n = ctx.createBufferSource(); n.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.8;
      const g = ctx.createGain(), t = ctx.currentTime, peak = Math.max(0.0001, 0.3 * clipVol());
      bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3000, t + dur);
      const curve = new Float32Array(64);
      for (let i = 0; i < 64; i++) { const x = i / 63, e = x < 0.6 ? 0.5 - 0.5 * Math.cos(Math.PI * x / 0.6) : 0.5 + 0.5 * Math.cos(Math.PI * (x - 0.6) / 0.4); curve[i] = peak * e * e; }
      g.gain.setValueCurveAtTime(curve, t, dur);
      n.connect(bp); bp.connect(g); g.connect(ctx.destination); n.start(t); n.stop(t + dur + 0.01);
      djSwooshes++;
      return true;
    } catch { return false; }
  };
  let djSwooshes = 0;
  const DJ_CUE_LEAD_MS = 250;   // DjCaptions.CueLeadMs: the voice starts this long after the cue
  const clipVol = () => Math.min(1, Math.max(0, baseVolume * fadeGain * djVol));
  // a timer, not animation frames, so it also runs in a tab in the background (where it goes straight to the end: timers there are slowed to once a second or less)
  const duckTo = (target, ms) => {
    clearInterval(duckTimer); duckTimer = 0;
    const from = duckGain, t0 = performance.now();
    if (ms <= 0 || document.hidden || Math.abs(from - target) < 0.001) { duckGain = target; applyVol(); return; }
    duckTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      duckGain = from + (target - from) * k; applyVol();
      if (k >= 1) { clearInterval(duckTimer); duckTimer = 0; }
    }, 20);
  };
  // stops whatever the DJ is saying; unduck: bring the music back up (not when another clip follows at once)
  const djHalt = (unduck) => {
    djTok++;
    if (djLetGo) { const go = djLetGo; djLetGo = null; go(); }
    if (djAudio) { const a = djAudio; djAudio = null; try { a.pause(); a.removeAttribute("src"); a.load(); } catch { } }
    if (djSpeaking) { djSpeaking = false; try { speechSynthesis.cancel(); } catch { } }
    if (unduck) duckTo(1, audio.paused ? 0 : 600);   // (always: it also cancels a duck that has only just begun)
  };
  const djBusy = () => !!djAudio || djSpeaking;
  audio.addEventListener("pause", () => { if (djBusy()) djHalt(true); });
  audio.addEventListener("seeking", () => { if (selfSeek) { selfSeek = false; return; } if (djBusy()) djHalt(true); });
  // the device's voices: a British English one first, then any English one; until the list has loaded the browser picks from the language alone
  const djVoice = () => {
    try {
      if (!djVoices || !djVoices.length) { djVoices = speechSynthesis.getVoices() || []; speechSynthesis.onvoiceschanged = () => { try { djVoices = speechSynthesis.getVoices() || []; } catch { } }; }
      const lang = (v) => (v.lang || "").replace("_", "-").toLowerCase();
      return djVoices.find((v) => lang(v) === "en-gb") || djVoices.find((v) => lang(v).startsWith("en")) || null;
    } catch { return null; }
  };
  // synced lyrics: the line being sung is found from the audio clock every frame, so the highlight lands with the voice
  let lyr = null;
  // glides the lyrics' own panel so [el] sits in its middle. The panel is the line's own (a page can hold more than one) and the distance is measured
  // on screen: offsetTop counts from whatever ancestor is positioned, which is not the panel, so the lines lit up but the panel stayed put (owner, 5 Nov)
  // (on the lyrics page the line sits a little above the middle, 42 %, where the eye reads: more of what's coming shows below it; 10 Dec)
  // the full view on a PC: where the cover beside the words begins, ends and has its middle, from the panel's top (living-sleeve.css, 5d3); null anywhere else
  const lyricRoom = (panel) => {
    const cover = matchMedia("(min-width: 761px) and (orientation: landscape), (min-width: 1101px)").matches && panel.closest(".ls.lyrics-tab:not(.simple)")?.querySelector(".ls-stage .ls-cover");
    const r = cover ? cover.getBoundingClientRect() : null, ok = !!r?.height;
    if (ok) {
      // (its laid out height: it breathes with the music)
      const h = cover.offsetHeight, mid = r.top + r.height / 2 - panel.getBoundingClientRect().top, max = panel.clientHeight;
      panel._mid = Math.round(Math.min(Math.max(mid, 60), max - 60));
      const key = [Math.max(0, Math.round(mid - h / 2)), Math.min(max, Math.round(mid + h / 2)), panel._mid, max].join();
      if (panel._room !== key) { panel._room = key; const [a, b, m, H] = key.split(","); for (const [k, v] of [["a", a], ["b", b], ["m", m], ["end", H - m]]) panel.style.setProperty("--ly-" + k, v + "px"); }
    }
    panel.classList.toggle("in-line", ok);
    return ok ? panel._mid : null;
  };
  // (also as the words open, before any line is sung, and when the window or the cover takes another size)
  const lyricSize = new ResizeObserver(() => { const p = document.querySelector(".ls.lyrics-tab .ls-side .ls-panel"); if (!p) return; lyricRoom(p); const cur = p.querySelector("#lyrics .cur"); if (cur) centreLyric(cur, "instant"); });
  let lyricFor = null;
  new MutationObserver(() => {
    const list = document.querySelector(".ls.lyrics-tab .ls-side .ls-panel #lyrics"); if (list === lyricFor) return;
    lyricFor = list; lyricSize.disconnect(); if (!list) return;
    const cover = list.closest(".ls").querySelector(".ls-stage .ls-cover"); lyricSize.observe(list.closest(".ls-panel")); if (cover) lyricSize.observe(cover);
  }).observe(document.documentElement, { childList: true, subtree: true });
  const centreLyric = (el, behavior) => {
    const panel = el.closest(".ls-panel, .np-panel"); if (!panel) return;
    const p = panel.getBoundingClientRect(), r = el.getBoundingClientRect();
    const mid = lyricRoom(panel) ?? p.height * (panel.closest(".ls.lyrics-tab") ? .42 : .5);
    const to = panel.scrollTop + (el.getBoundingClientRect().top + r.height / 2) - (p.top + mid);
    // the glide (owner's pick, 10 Dec night): 700 ms on the app's one easing, cubic-bezier(.2, .8, .2, 1), not the browser's own smooth scroll
    if (behavior !== "smooth" || matchMedia("(prefers-reduced-motion: reduce)").matches) { panel.scrollTo({ top: to, behavior }); return; }
    const from = panel.scrollTop, t0 = performance.now(), run = (panel._glide = {});
    const step = (now) => {
      if (panel._glide !== run || !el.isConnected) return;   // (the lyrics closed: another tab must not be scrolled to their line)
      const k = Math.min(1, (now - t0) / 700);
      panel.scrollTop = from + (to - from) * ease(k);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // cubic-bezier(.2, .8, .2, 1) at time x (Newton steps on the curve's x, then its y)
  const ease = (x) => {
    const bx = (t) => 3 * (1 - t) * (1 - t) * t * .2 + 3 * (1 - t) * t * t * .2 + t * t * t, by = (t) => 3 * (1 - t) * (1 - t) * t * .8 + 3 * (1 - t) * t * t + t * t * t;
    let t = x;
    for (let i = 0; i < 6; i++) { const d = (bx(t + 1e-4) - bx(t)) / 1e-4; if (!d) break; t = Math.min(1, Math.max(0, t - (bx(t) - x) / d)); }
    return by(t);
  };
  // the words painted one by one go back to what their line says. Also when the lyrics are sent again in the middle of a line (its timing moved, its word times
  // came in): forgotten there, that line stayed half empty after it was sung
  const unlight = () => { for (const w of lyr?.lit || []) w.style.removeProperty("background-position-x"); };
  const lyricTick = () => {
    if (lyr) {
      const ms = audio.currentTime * 1000;
      let lo = 0, hi = lyr.on.length - 1, c = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (lyr.on[m] <= ms) { c = m; lo = m + 1; } else hi = m - 1; }
      if (c !== lyr.cur) {
        const items = document.querySelectorAll("#lyrics li");
        if (items.length === lyr.times.length) {
          items.forEach((li, i) => { li.classList.toggle("cur", i === c); li.classList.toggle("past", i < c); });
          unlight();   // (a line sung is full, one to come empty: lyrics-words.css)
          lyr.lit = lyr.words && lyr.words[c] ? [...items[c].querySelectorAll(".lw")] : null; lyr.fill = [];
          lyr.cur = c;
          const el = items[c];
          // the first line after the lyrics open (Info -> Lyrics, a new song) jumps straight to the current line: gliding down from the top took seconds (owner, 5 Nov)
          if (el) centreLyric(el, lyr.placed ? "smooth" : "instant");
          lyr.placed = true;
        }
      }
      // word by word: each word of the line fills with light over exactly the time it is sung; only the words that moved are touched
      if (lyr.lit && lyr.cur === c) {
        const at = lyr.words[c];
        lyr.lit.forEach((w, i) => {
          const k = ms >= at[2 * i + 1] ? 1 : ms <= at[2 * i] ? 0 : (ms - at[2 * i]) / (at[2 * i + 1] - at[2 * i]);
          if (k !== lyr.fill[i]) { lyr.fill[i] = k; w.style.backgroundPositionX = ((1 - k) * 100).toFixed(1) + "%"; }
        });
      }
    }
    // every frame while synced lyrics play; otherwise four times a second is plenty (a loop on every frame keeps the browser drawing frames on every page)
    if (lyr && !audio.paused) requestAnimationFrame(lyricTick); else setTimeout(lyricTick, 250);
  };
  requestAnimationFrame(lyricTick);
  // Live views for the Info tab: spectrum, bars, spectrogram, loudness, stereo. Playback itself goes straight from the audio element to the
  // output (no Web Audio in its path, so the browser never resamples it to a fixed rate). The graphs read a silent twin of the same stream
  // through an AudioContext opened at the file's own sample rate, so the spectrum reaches the file's real Nyquist. Not done on iOS.
  // Once the music itself goes through Web Audio (the EQ or Mega Bass is on), the graphs read that instead, and the twin (a second download) is let go.
  let breathing = true; try { breathing = localStorage.getItem('flacie.vizCover') !== '0'; } catch { }
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let npWaveRaf = 0, npWaveT = 0, npWaveOff = null, npWaveWake = () => { }, npWaveBusy = false, waveChain = Promise.resolve(), waveNow = '', pressAt = -1e9;
  document.addEventListener('click', () => { pressAt = performance.now(); }, { capture: true, passive: true });
  const waveCache = new Map(), waveAsking = new Map();   // shapes kept for the songs about to play, and the ones being asked for
  let twinNext = null, bus = null, nextFor = "";   // the next song's copy, loaded ahead while the graphs are open; where every copy is plugged in; the next song's address
  let actx = null, an = null, anL = null, anR = null, twin = null, vizOn = false, vizStyle = "curve", vs = {}, vh = null, vp = null, cp = null, ctxKey = "", vizCut = 0, vizCutLabel = "";
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const AC = window.AudioContext || window.webkitAudioContext;
  const auraEars = new Set();   // the Lyrics page's glows listening to the graph (aura)
  const closeGraph = () => {
    if (twin) { try { twin.pause(); twin.removeAttribute("src"); twin.load(); } catch { } twin = null; }
    if (liveSound) { liveSound.getTracks().forEach((t) => t.stop()); liveSound = liveTrack = livePlug = null; }
    dropTwinNext(); bus = null;
    if (actx && actx !== toneCtx) { try { actx.close(); } catch { } }   // (the playback graph is the music itself: never closed here)
    actx = an = anL = anR = null; ctxKey = "";
  };
  onPlaybackGraph = () => { if ((twin || (actx && actx !== toneCtx)) && !(toneCtx && vizRate > toneCtx.sampleRate + 1)) closeGraph(); };
  const dropTwinNext = () => { if (twinNext) { try { twinNext.pause(); if (twinNext._node) twinNext._node.disconnect(); twinNext.removeAttribute("src"); twinNext.load(); } catch { } twinNext = null; } };
  window.__flacieTwinNext = () => !!twinNext && twinNext.readyState >= 3;   // (for its test: the next copy is there and can play)
  // a copy plugged into the graphs (an audio element can be plugged in only once, so its plug is kept on the element)
  const plugIn = (el) => { const n = actx.createMediaElementSource(el); n.connect(bus); el._node = n; return el; };
  // the graph started late on each new song (owner, 12 Nov: "…"): its copy only began downloading when the song
  // began. Now the next song's copy loads while this one plays and is swapped in the moment the song changes
  const warmTwin = (u) => {
    if (u) nextFor = u;
    if (!nextFor || !actx || !bus || !twin || actx === toneCtx) return;
    if (twinNext && twinNext._for === nextFor) return;   // (asked for by the address it was given: the element's own src is written differently)
    // only once the song playing has fully downloaded (owner, 12 Nov: the next song once took ~30 s to start): the graphs' copy of the next song must
    // never take the line from the music itself
    const b = audio.buffered, d = audio.duration;
    if (!(isFinite(d) && d > 0 && b.length && b.end(b.length - 1) >= d - 1)) return;
    dropTwinNext();
    if (flacie.metered()) return;   // on mobile data the copy is a second download of every song: not ahead of time as well
    try { const el = new Audio(); el.preload = "auto"; el._for = nextFor; el.src = new URL(nextFor, location.href).href; twinNext = plugIn(el); } catch { twinNext = null; }
  };
  // A station is never asked for twice: the second copy counted as this player tuning in afresh, its recording at the server was put away for the copy's,
  // and the sound stopped at the next small drop (27 Dec, 4m7). The graphs read what the player itself is playing, without a hand in how it is heard.
  // Every connection is a new track, plugged in within a fifth of a second
  let liveSound = null, liveTrack = null, livePlug = null;
  const hearLive = () => {
    const t = liveSound?.getAudioTracks().find((x) => x.readyState === "live"); if (!t || t === liveTrack || !bus) return;
    try { livePlug?.disconnect(); livePlug = actx.createMediaStreamSource(new MediaStream([t])); livePlug.connect(bus); liveTrack = t; } catch { }
  };
  const syncTwin = () => {
    // from a song to a station or back: the graphs open afresh with their next picture
    const src = audio.src;
    if (actx && actx !== toneCtx && src && isLive(src) !== (ctxKey === "live")) { closeGraph(); return; }
    if (ctxKey === "live") { hearLive(); return; }
    if (!twin || !src) return;
    if (twin.src !== src) {
      if (twinNext && twinNext.src === src) {
        const old = twin; twin = twinNext; twinNext = null; window.__flacieTwinSwaps = (window.__flacieTwinSwaps || 0) + 1;
        try { old.pause(); if (old._node) old._node.disconnect(); old.removeAttribute("src"); old.load(); } catch { }
      } else twin.src = src;
    }
    warmTwin();
    // kept within about 40 ms of what is heard (owner, 11 Nov: "…"): it used to be corrected only once 0.3 s out, by a jump that
    // stalls it; now a small gap is closed by running the copy a touch faster or slower, and only a big one (a seek, a new song) jumps
    const gap = audio.currentTime - twin.currentTime;
    if (Math.abs(gap) > 0.5) { try { twin.currentTime = audio.currentTime; } catch { } twin.playbackRate = audio.playbackRate; }
    else { const nudge = Math.abs(gap) > 0.04 ? Math.max(-0.06, Math.min(0.06, gap * 0.6)) : 0; const r = audio.playbackRate * (1 + nudge); if (Math.abs(twin.playbackRate - r) > 0.001) twin.playbackRate = r; }
    if (audio.paused !== twin.paused) { if (audio.paused) twin.pause(); else twin.play().catch(() => { }); }
  };
  ["play", "pause", "seeked", "loadstart", "ratechange"].forEach(ev => audio.addEventListener(ev, syncTwin));
  // the twin is a second download of the song: it stops while the tab is hidden (nothing is drawn then), and the graphs open it again when they are shown
  document.addEventListener("visibilitychange", () => { if (document.hidden && actx) closeGraph(); });
  let liveLookAt = -1e9;   // when a graph last looked whether a station plays: asked for every frame, looked at twice a second (a change of source is told by loadstart)
  let vizRate = 0;   // the rate the Info tab's graph was opened at (to open it again)
  const buildGraph = (rate) => {
    // the music itself goes through Web Audio (the EQ): read it there, one download
    // ... unless the song's own rate is above that graph's (it was opened at the rate of the song playing when the EQ came on): then the graphs
    // read the silent full-rate copy, so a 192 kHz file's spectrum reaches 96 kHz, not 22 (2f2, owner 18 Dec: "…"). Not on mobile data, where that copy would be a second download of a big file.
    const now = performance.now(), known = !!actx && now - liveLookAt < 500; if (!known) liveLookAt = now;
    const live = known ? ctxKey === "live" : isLive(audio.src), above = !live && eqF && rate > toneCtx.sampleRate + 1 && !ios && AC && !flacie.metered();
    if (eqF && !above) { if (actx !== toneCtx) { closeGraph(); actx = toneCtx; an = eqAn; anL = eqL; anR = eqR; ctxKey = "play"; } return true; }
    if (ios || !AC) return false;
    if (live && !audio.captureStream) { if (!toneGraph()) return false; toneApply(); return buildGraph(rate); }   // (Safari, Firefox: the station goes through the sound graph)
    const key = live ? "live" : String(rate || 0);
    if (actx && ctxKey === key) return true;
    if (known && isLive(audio.src) !== live) { liveLookAt = -1e9; return buildGraph(rate); }   // (never a copy of a station: looked at afresh before anything is opened)
    if (twin && flacie.metered()) return true;   // on mobile data they stay as they were opened: another rate is a new copy, the same song downloaded again (1p, 23 Dec)
    closeGraph();
    try {
      try { actx = !live && rate >= 8000 && rate <= 192000 ? new AC({ sampleRate: rate, latencyHint: "interactive" }) : new AC(); } catch { actx = new AC(); }
      // every copy of the song goes into one bus, so the next song's copy can be swapped in without touching the analysers
      bus = actx.createGain(); const src = bus;
      if (live) liveSound = audio.captureStream(); else twin = plugIn(Object.assign(new Audio(), { preload: "auto" }));
      // nothing here reaches the speakers: the analysers feed a gain of zero (which keeps them running)
      const sink = actx.createGain(); sink.gain.value = 0; sink.connect(actx.destination);
      const a = actx.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = 0.5; src.connect(a); a.connect(sink);
      // left and right on their own; the gain node first turns a mono file into two equal channels, so a mono song reads the same on both sides
      const up = actx.createGain(); up.channelCount = 2; up.channelCountMode = "explicit"; up.channelInterpretation = "speakers";
      const split = actx.createChannelSplitter(2);
      const l = actx.createAnalyser(), r = actx.createAnalyser(); l.fftSize = r.fftSize = 2048; l.smoothingTimeConstant = r.smoothingTimeConstant = 0;
      src.connect(up); up.connect(split); split.connect(l, 0); split.connect(r, 1); l.connect(sink); r.connect(sink);
      an = a; anL = l; anR = r; ctxKey = key;
      wake(actx);
      syncTwin(); warmTwin();
      return true;
    } catch { closeGraph(); return false; }
  };

  const db = (x) => 20 * Math.log10(Math.max(x, 1e-6));
  let deskFrame = null, deskSync = 0;   // the iPod desk's frame (vizFrame)
  const clockOut = [0, 0, true];
  // one buffer for the whole page, filled once per drawing (a new one every frame was garbage for the collector to sweep up mid-animation)
  let freqBuf = null, freqAt = -1, waveBuf = null, waveAt = -1, vizFrame = 0;
  // (3f6, owner 20 Dec: "…"): the sound is read off the analyser once a frame and shared by every
  // graph drawn in that frame (the wall's tiles each read it again before: a fresh frequency analysis per tile, twelve a frame). The same numbers, so the same look
  const freqData = () => { if (!freqBuf || freqBuf.length !== an.frequencyBinCount) { freqBuf = new Uint8Array(an.frequencyBinCount); freqAt = -1; } if (freqAt !== vizFrame) { an.getByteFrequencyData(freqBuf); freqAt = vizFrame; } return freqBuf; };
  const waveData = () => { const n = an.fftSize; if (!waveBuf || waveBuf.length !== n) { waveBuf = new Uint8Array(n); waveAt = -1; } if (waveAt !== vizFrame) { an.getByteTimeDomainData(waveBuf); waveAt = vizFrame; } return waveBuf; };
  const fill = (g, x, y, w, h, r, color, alpha) => { g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.globalAlpha = 1; };
  // Design I's graphs: drawn in the cover's colours (accent, tone, ground from the player, flacie.npAccent), labels in DM Mono, soft rounded shapes, no hard boxes
  const rgbArr = (s) => { s = (s || "").trim(); if (s[0] === "#") { const n = parseInt(s.length === 4 ? s.slice(1).replace(/./g, "$&$&") : s.slice(1, 7), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } const m = s.match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : [255, 255, 255]; };
  const rgba = (s, a) => { const [r, g, b] = rgbArr(s); return `rgba(${r},${g},${b},${a})`; };
  // the spectrogram's colours: the ground, through the tone and the cover's colour, to near white; built again only when the cover changes
  let lutKey = "", lut = null;
  const lutFor = (c) => {
    const key = c.ground + c.tone + c.accent; if (key === lutKey) return lut;
    const gr = rgbArr(c.ground), tn = rgbArr(c.tone), ac = rgbArr(c.accent);
    const stops = [[0, ...gr.map(v => v * .5)], [.3, ...tn], [.65, ...ac], [1, ...ac.map(v => v + (255 - v) * .8)]], out = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const t = i / 255; let k = 1; while (k < stops.length - 1 && stops[k][0] < t) k++;
      const a = stops[k - 1], b = stops[k], u = (t - a[0]) / (b[0] - a[0]);
      for (let q = 0; q < 3; q++) out[i * 3 + q] = a[q + 1] + (b[q + 1] - a[q + 1]) * u;
    }
    lutKey = key; lut = out; return out;
  };
  const labelFont = (f, size = 10.5) => { f.g.font = `500 ${size * f.dpr}px 'DM Mono', ui-monospace, monospace`; f.g.textBaseline = "alphabetic"; f.g.fillStyle = f.c.dim; };
  // one motion for every graph (3t1, 22 Dec): up quickly but never in one jump, down like something with weight, and the same speed on a 60, 90 or 120 Hz screen
  // and in the wall's 30 a second. vk: how many sixtieths of a second since this graph was last drawn
  let vk = 1;
  const vizStep = (f) => { vk = Math.max(0, Math.min(6, (f.ts - (vs.at ?? f.ts - 16.7)) / 16.7)); vs.at = f.ts; f.k = vk; f.m = vs; };
  const vizEase = (a, v, fall) => v > a ? a + (v - a) * (1 - Math.pow(.35, vk)) : Math.max(v, a - fall * vk * (.6 + .8 * a));
  // the cover's own colours along a graph, deep sounds to high ones
  const hueLine = (g, c, x0, x1, a = 1) => { const gr = g.createLinearGradient(x0, 0, x1, 0), n = c.pal.length - 1; c.pal.forEach((p, i) => gr.addColorStop(n ? i / n : 0, rgba(p, a))); return gr; };
  // the same colours as [n] steps, made once per cover
  let stepKey = "", stepCols = [];
  const hueSteps = (c, n) => {
    const key = n + c.pal.join(); if (key === stepKey) return stepCols; const p = c.pal.map(rgbArr), last = p.length - 1; stepKey = key;
    return stepCols = Array.from({ length: n }, (_, i) => { const t = i / Math.max(1, n - 1) * last, k = Math.min(last - 1, Math.floor(t)), u = t - k; return `rgb(${p[k].map((v, q) => Math.round(v + (p[k + 1][q] - v) * u)).join()})`; });
  };
  const vizColours = (cv) => {
    const css = getComputedStyle(cv), v = (n, d) => css.getPropertyValue(n).trim() || d, accent = v("--accent", "#ff4d8d");
    return { accent, dim: v("--ink-2", "") || v("--faint", "#8a8a94"), ink: v("--ink", "#f4f3f7"), tone: v("--tone", "#2a2a33"), ground: v("--ground", "#0b0b0e"), pal: [accent, v("--pal-2", accent), v("--pal-3", accent)] };
  };
  const hzLabel = (k) => k === 0 ? "0" : (k / 1000) + "K";

  // ---- spectrum: how loud each pitch is, 0 Hz on the left to the file's top on the right: a glowing line over a soft fill, the slowly falling peaks as dots ----
  const drawCurve = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2, bins = data.length;
    const maxHz = nyq, stepHz = maxHz > 48000 ? 20000 : maxHz > 26000 ? 10000 : 5000, use = Math.floor(bins * maxHz / nyq), bottom = h - 20 * dpr, top = 10 * dpr, span = bottom - top;
    if ((vs.nq = (vs.nq || 0) + 1) % 30 === 1) g.canvas.dataset.nyquist = String(Math.round(nyq));   // its top, for the 2f2 browser test
    if (!cp || cp.length !== use) cp = new Float32Array(use);
    g.clearRect(0, 0, w, h); labelFont(f); g.lineWidth = dpr;
    for (let k = 0; k <= maxHz; k += stepHz) {
      const x = Math.min(w - 1, k / maxHz * w);
      g.fillStyle = rgba(c.ink, .14); for (let y = top; y < bottom; y += 6 * dpr) g.fillRect(x, y, dpr, 2 * dpr);   // dotted guides
      g.fillStyle = c.dim; g.textAlign = k === 0 ? "left" : "center"; g.fillText(hzLabel(k), k === 0 ? 2 : Math.min(x, w - 14 * dpr), h - 4 * dpr);
    }
    if (vizCut > 0 && maxHz > vizCut) { // where an encoder at this file's bitrate usually cuts the sound off
      const x = vizCut / maxHz * w; g.fillStyle = rgba(c.ink, .45); for (let y = top; y < bottom; y += 6 * dpr) g.fillRect(x, y, dpr, 3 * dpr);
      // its words on the left of the line, or on the right where the left has no room (a hi-res file puts the line near the left edge): never cut
      const words = (vizCutLabel || "usually ends here").toUpperCase(), tw = g.measureText(words).width, left = x - 6 * dpr - tw >= 2 * dpr;
      g.textAlign = left ? "right" : "left"; g.fillStyle = c.ink; g.fillText(words, left ? x - 6 * dpr : x + 6 * dpr, top + 8 * dpr);
    }
    const pts = [];
    for (let i = 0; i < use; i++) { const v = data[i] / 255; cp[i] = Math.max(v, cp[i] - 0.004 * vk); pts.push([i / (use - 1) * w, bottom - Math.pow(v, 1.15) * span]); }
    const path = (p) => { g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length - 1; i++) { const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2; g.quadraticCurveTo(p[i][0], p[i][1], mx, my); } };
    const grad = g.createLinearGradient(0, top, 0, bottom); grad.addColorStop(0, rgba(c.accent, .55)); grad.addColorStop(1, rgba(c.accent, 0));
    g.beginPath(); path(pts); g.lineTo(w, bottom); g.lineTo(0, bottom); g.closePath(); g.fillStyle = grad; g.fill();
    g.save(); g.shadowColor = c.accent; g.shadowBlur = 12 * dpr; g.beginPath(); path(pts); g.strokeStyle = hueLine(g, c, 0, w); g.lineWidth = 2.5 * dpr; g.lineJoin = "round"; g.stroke(); g.restore();
    // peaks: a dot every few pixels
    const every = Math.max(1, Math.round(use / (w / (5 * dpr)))); g.fillStyle = rgba(c.ink, .75);
    for (let i = 0; i < use; i += every) { const y = bottom - Math.pow(cp[i], 1.15) * span; if (y < bottom - 2 * dpr) { g.beginPath(); g.arc(i / (use - 1) * w, y, 1.3 * dpr, 0, 7); g.fill(); } }
    g.fillStyle = rgba(c.ink, .18); g.fillRect(0, bottom, w, dpr);
  };

  // ---- visualizer: rounded bars mirrored about a centre line, deep sounds left, high right, each with a floating peak dot ----
  const drawLeds = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2, bins = data.length;
    const N = Math.max(20, Math.min(64, Math.floor(w / (10 * dpr)))), lo = 35, hi = Math.min(nyq, 18000);
    if (!vh || vh.length !== N) { vh = new Float32Array(N); vp = new Float32Array(N); }
    g.clearRect(0, 0, w, h);
    const slot = w / N, bw = Math.max(3 * dpr, slot * 0.62), mid = (h - 16 * dpr) / 2, half = mid - 6 * dpr;
    const grad = g.createLinearGradient(0, mid - half, 0, mid + half); grad.addColorStop(0, rgba(c.ink, .9)); grad.addColorStop(.38, rgba(c.ink, 0)); grad.addColorStop(.62, rgba(c.ink, 0)); grad.addColorStop(1, rgba(c.ink, .9)); const hue = hueLine(g, c, 0, w);
    for (let i = 0; i < N; i++) {
      const f0 = lo * Math.pow(hi / lo, i / N), f1 = lo * Math.pow(hi / lo, (i + 1) / N);
      const b0 = Math.floor(f0 / nyq * bins), b1 = Math.max(b0 + 1, Math.ceil(f1 / nyq * bins));
      let m = 0; for (let k = b0; k < b1 && k < bins; k++) m = Math.max(m, data[k]);
      const v = Math.min(1, Math.pow(m / 255, 1.5) * (1 + 0.7 * i / N)); // the highs carry less energy in real music, so they are lifted a little
      vh[i] = vizEase(vh[i], v, 0.035); vp[i] = Math.max(vh[i], vp[i] - 0.008 * vk);
      const x = i * slot + (slot - bw) / 2, bh = Math.max(bw, vh[i] * half);
      g.fillStyle = rgba(c.ink, .06); g.beginPath(); g.roundRect(x, mid - half, bw, half * 2, bw / 2); g.fill();
      g.fillStyle = hue; g.beginPath(); g.roundRect(x, mid - bh, bw, bh * 2, bw / 2); g.fill(); g.fillStyle = grad; g.fill();
      if (vp[i] > .03) { g.fillStyle = c.ink; const py = vp[i] * half + 4 * dpr; g.beginPath(); g.arc(x + bw / 2, mid - py, bw / 2.4, 0, 7); g.arc(x + bw / 2, mid + py, bw / 2.4, 0, 7); g.fill(); }
    }
    labelFont(f); g.textAlign = "left"; g.fillText("BASS", 7 * dpr, h - 3 * dpr); g.textAlign = "center"; g.fillText("MID", w / 2, h - 3 * dpr); g.textAlign = "right"; g.fillText("TREBLE", w - 7 * dpr, h - 3 * dpr);
  };

  // ---- spectrogram: a waterfall in the cover's colours. Pitch up the side, newest sound at the right edge, scrolling left as the song plays ----
  const drawWall = (f) => {
    const { g, w, h, dpr, c } = f, x0 = 40 * dpr, x1 = w, y0 = 2 * dpr, y1 = h - 20 * dpr, pw = Math.round(x1 - x0), ph = Math.round(y1 - y0), speed = 60 * dpr, L = lutFor(c);
    if (!vs.buf || vs.buf.width !== pw || vs.buf.height !== ph) { vs.buf = document.createElement("canvas"); vs.buf.width = pw; vs.buf.height = ph; vs.last = f.ts; vs.acc = 0; const b = vs.buf.getContext("2d"); b.fillStyle = `rgb(${L[0]},${L[1]},${L[2]})`; b.fillRect(0, 0, pw, ph); }
    const bg = vs.buf.getContext("2d"), nyq = actx.sampleRate / 2, maxHz = nyq, stepHz = maxHz > 48000 ? 16000 : maxHz > 26000 ? 8000 : 4000;
    const dt = Math.min(100, f.ts - (vs.last || f.ts)); vs.last = f.ts;
    if (f.playing) vs.acc += dt / 1000 * speed;
    const step = Math.floor(vs.acc);
    if (step >= 1) {
      vs.acc -= step;
      bg.drawImage(vs.buf, -step, 0);
      const data = freqData(), use = Math.floor(data.length * maxHz / nyq);
      // the new column is written as pixels in one go (a fillRect per row, with a colour string for each, was most of a full-screen frame: owner, 25 Nov)
      if (!vs.col || vs.col.width !== step || vs.col.height !== ph) vs.col = bg.createImageData(step, ph);
      const px = vs.col.data;
      for (let y = 0; y < ph; y++) {
        const k0 = Math.floor((ph - 1 - y) * use / ph), k1 = Math.max(k0 + 1, Math.floor((ph - y) * use / ph)); let m = 0;
        for (let k = k0; k < k1; k++) if (data[k] > m) m = data[k];
        const i = Math.round(Math.pow(m / 255, 1.25) * 255);
        for (let x = 0, o = y * step * 4; x < step; x++, o += 4) { px[o] = L[i * 3]; px[o + 1] = L[i * 3 + 1]; px[o + 2] = L[i * 3 + 2]; px[o + 3] = 255; }
      }
      bg.putImageData(vs.col, pw - step, 0);
    }
    g.clearRect(0, 0, w, h);
    g.save(); g.beginPath(); g.roundRect(x0, y0, pw, ph, 12 * dpr); g.clip(); g.drawImage(vs.buf, x0, y0);
    for (let k = stepHz; k <= maxHz; k += stepHz) { const y = y1 - k / maxHz * ph; g.fillStyle = rgba(c.ink, k === 16000 || k === 20000 ? .4 : .14); for (let x = x0; x < x1; x += 6 * dpr) g.fillRect(x, y, 2 * dpr, dpr); }
    g.restore();
    labelFont(f); g.textAlign = "right"; g.textBaseline = "middle";
    for (let k = 0; k <= maxHz; k += stepHz) { const y = y1 - k / maxHz * ph; g.fillStyle = k === 16000 || k === 20000 ? c.ink : c.dim; g.fillText(hzLabel(k), x0 - 8 * dpr, Math.min(y1 - 5 * dpr, Math.max(y0 + 6 * dpr, y))); }
    g.textBaseline = "alphabetic"; g.fillStyle = c.dim; g.textAlign = "left"; g.fillText(`${Math.round(pw / speed)} S AGO`, x0, h - 4 * dpr); g.textAlign = "right"; g.fillText("NOW", x1 - 4 * dpr, h - 4 * dpr);
  };

  // ---- loudness: the level right now as a big number and a row of lit capsules with a peak tick, then the last ten seconds as a soft hill ----
  const drawLoud = (f) => {
    const { g, w, h, dpr, c } = f, buf = vs.t || (vs.t = new Float32Array(2048));
    an.getFloatTimeDomainData(buf);
    let pk = 0, sq = 0; for (let i = 0; i < buf.length; i++) { const v = buf[i]; if (Math.abs(v) > pk) pk = Math.abs(v); sq += v * v; }
    const rdb = db(Math.sqrt(sq / buf.length)), pdb = db(pk);
    vs.r = vs.r === undefined ? rdb : vs.r + (rdb - vs.r) * (1 - Math.pow(.75, vk)); vs.ph = Math.max(pdb, (vs.ph ?? -90) - 0.4 * vk);
    const hist = vs.hist || (vs.hist = []);
    if (f.playing && (!vs.lh || f.ts - vs.lh > 33)) { vs.lh = f.ts; hist.push(rdb); if (hist.length > 300) hist.shift(); }
    const lo = -60, X = (d) => Math.max(0, Math.min(1, (d - lo) / -lo));
    g.clearRect(0, 0, w, h);
    // readout
    const num = vs.r <= -59 ? "−∞" : vs.r.toFixed(1);
    g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = c.ink; g.font = `500 ${34 * dpr}px 'DM Mono', ui-monospace, monospace`;
    g.fillText(num, 7 * dpr, 34 * dpr); const tw = g.measureText(num).width;
    labelFont(f, 11); g.fillText("DB AVERAGE NOW", tw + 10 * dpr, 32 * dpr);
    g.textAlign = "right"; g.fillStyle = c.ink; g.fillText(`PEAK ${vs.ph <= -89 ? "−∞" : vs.ph.toFixed(1)} DB`, w - 4 * dpr, 32 * dpr);
    // meter: capsules that light up to the level; the last few turn warm near 0 dB
    const my = 48 * dpr, mh = 14 * dpr, n = Math.max(20, Math.floor(w / (9 * dpr))), cw = w / n, lit = X(vs.r) * n, pki = Math.min(n - 1, Math.floor(X(vs.ph) * n));
    for (let i = 0; i < n; i++) {
      const hot = i >= n * .88, col = i < lit ? (hot ? "#ff7a5c" : c.accent) : rgba(c.ink, .08);
      g.fillStyle = i === pki ? c.ink : col; g.beginPath(); g.roundRect(i * cw + dpr, my, cw - 2.5 * dpr, mh, 3 * dpr); g.fill();
    }
    // history
    const hy0 = my + mh + 18 * dpr, hy1 = h - 20 * dpr, hh = hy1 - hy0; labelFont(f);
    g.textAlign = "left";
    for (const d of [-12, -24, -36, -48]) { const y = hy1 - X(d) * hh; g.fillStyle = rgba(c.ink, .12); for (let x = 0; x < w; x += 6 * dpr) g.fillRect(x, y, 2 * dpr, dpr); g.fillStyle = c.dim; g.fillText(d + "", 2, y - 4 * dpr); }
    if (hist.length > 1) {
      const px = (i) => w - (hist.length - 1 - i) / 299 * w, py = (i) => hy1 - X(hist[i]) * hh, gr = g.createLinearGradient(0, hy0, 0, hy1); gr.addColorStop(0, rgba(c.accent, .6)); gr.addColorStop(1, rgba(c.accent, 0));
      g.beginPath(); g.moveTo(px(0), hy1); for (let i = 0; i < hist.length; i++) g.lineTo(px(i), py(i)); g.lineTo(px(hist.length - 1), hy1); g.closePath(); g.fillStyle = gr; g.fill();
      g.save(); g.shadowColor = c.accent; g.shadowBlur = 10 * dpr; g.beginPath(); for (let i = 0; i < hist.length; i++) i ? g.lineTo(px(i), py(i)) : g.moveTo(px(i), py(i)); g.strokeStyle = c.accent; g.lineWidth = 2.5 * dpr; g.lineJoin = "round"; g.stroke(); g.restore();
    }
    labelFont(f); g.textAlign = "left"; g.fillText("10 S AGO", 7 * dpr, h - 4 * dpr); g.textAlign = "right"; g.fillText("NOW", w - 7 * dpr, h - 4 * dpr);
  };

  // ---- stereo: a phase scope (what left and right do together) in a soft disc, a capsule meter for each side on its own side of it, and a line that says
  // how wide the sound is (24 Dec, 4i8: it fills its room; before, both meters were two thin columns at the right). Upright: the meters lie under the disc ----
  const stereoFit = (w, h, u, small) => {
    const foot = small ? 0 : 24 * u, wide = w >= h * 1.15, gap = (small ? 6 : 14) * u, under = small ? 26 * u : 68 * u;
    const s = Math.max(20, Math.floor(wide ? Math.min(h - foot - 4 * u, w * .5) : Math.min(w - 8 * u, h - foot - under)));
    const lab = small || (w - s) / 2 - gap < 56 * u ? 0 : 30 * u;   // (no numbers where they would leave the meters no room)
    return { foot, wide, lab, gap, s, cx: w / 2, cy: wide ? (h - foot) / 2 : s / 2 + 2 * u, mw: Math.max(6 * u, Math.min(s * .8, (w - s) / 2 - gap - lab - 2 * u)), under };
  };
  const drawStereo = (f) => {
    const { g, w, h, dpr, c } = f, bl = vs.l || (vs.l = new Float32Array(2048)), br = vs.rr || (vs.rr = new Float32Array(2048));
    anL.getFloatTimeDomainData(bl); anR.getFloatTimeDomainData(br);
    let sl = 0, sr = 0, slr = 0, pl = 0, pr = 0;
    for (let i = 0; i < bl.length; i++) { const l = bl[i], r = br[i]; sl += l * l; sr += r * r; slr += l * r; if (Math.abs(l) > pl) pl = Math.abs(l); if (Math.abs(r) > pr) pr = Math.abs(r); }
    const rl = db(Math.sqrt(sl / bl.length)), rr = db(Math.sqrt(sr / br.length)), corr = sl + sr > 1e-9 ? slr / Math.sqrt(Math.max(1e-12, sl * sr)) : 0;
    vs.sm = vs.sm || [rl, rr, pl, pr]; const near = 1 - Math.pow(.75, vk); vs.sm[0] += (rl - vs.sm[0]) * near; vs.sm[1] += (rr - vs.sm[1]) * near;
    vs.pk = vs.pk || [-90, -90]; vs.pk[0] = Math.max(db(pl), vs.pk[0] - 0.4 * vk); vs.pk[1] = Math.max(db(pr), vs.pk[1] - 0.4 * vk);
    vs.cor = vs.cor === undefined ? corr : vs.cor + (corr - vs.cor) * (1 - Math.pow(.9, vk));
    const fit = stereoFit(w, h, dpr, f.small), { s, cx, cy } = fit, R = s / 2 - 6 * dpr;
    if (!vs.sc || vs.sc.width !== s || vs.sc.height !== s) { vs.sc = document.createElement("canvas"); vs.sc.width = s; vs.sc.height = s; }
    const sg = vs.sc.getContext("2d"), gx = s / 2;
    // the trail fades slowly, so the cloud reads as a shape, not a flicker
    sg.globalCompositeOperation = "destination-out"; sg.fillStyle = `rgba(0,0,0,${1 - Math.pow(.88, vk)})`; sg.fillRect(0, 0, s, s); sg.globalCompositeOperation = "source-over";
    // 2e9 (owner, 18 Dec: "…"): the cloud is scaled to the song's own level (its recent peak), so it fills the disc whatever the
    // volume; it was drawn at the raw level and shrank to a small blob in the middle
    let peak = 0; for (let i = 0; i < bl.length; i++) { const m = Math.max(Math.abs(bl[i]), Math.abs(br[i])); if (m > peak) peak = m; }
    vs.amp = Math.max(peak, (vs.amp || 0) * 0.985, 0.003);
    const k = (R * 0.92) / (vs.amp * 1.4142); let far = 0;   // (left and right both at the peak, together or apart, land just inside the rim)
    if (f.playing) { sg.fillStyle = c.accent; sg.globalAlpha = .8;
      for (let i = 0; i < bl.length; i += 2) { const l = bl[i], r = br[i]; let dx = (r - l) * 0.7071 * k, dy = -(l + r) * 0.7071 * k; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; } if (d > far) far = d; sg.beginPath(); sg.arc(gx + dx, gx + dy, 1.4 * dpr, 0, 7); sg.fill(); }
      sg.globalAlpha = 1; }
    // how far the cloud reaches, as a share of the disc (read by the 2e9 browser test)
    if ((vs.fr = (vs.fr || 0) + 1) % 20 === 0) g.canvas.dataset.stereoSpread = Math.min(1, far / R).toFixed(2);
    g.clearRect(0, 0, w, h);
    const disc = g.createRadialGradient(cx, cy, 0, cx, cy, R); disc.addColorStop(0, rgba(c.tone, .32)); disc.addColorStop(1, rgba(c.tone, .08));  // faint, so the cloud shows on it
    g.fillStyle = disc; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.lineWidth = dpr; g.strokeStyle = rgba(c.ink, .14); g.setLineDash([3 * dpr, 4 * dpr]);
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx - R * .7071, cy - R * .7071); g.lineTo(cx + R * .7071, cy + R * .7071); g.moveTo(cx + R * .7071, cy - R * .7071); g.lineTo(cx - R * .7071, cy + R * .7071); g.stroke(); g.setLineDash([]);
    g.drawImage(vs.sc, cx - s / 2, cy - s / 2);
    labelFont(f); g.fillStyle = c.ink; g.textAlign = "center"; if (fit.wide) g.fillText("L", cx - R * .7071 - 8 * dpr, cy - R * .7071 - 2 * dpr); if (fit.wide) g.fillText("R", cx + R * .7071 + 8 * dpr, cy - R * .7071 - 2 * dpr);
    // the two level meters: capsules, stacked on either side of the disc, or in two rows under it
    const X = (d) => Math.max(0, Math.min(1, (d + 60) / 60)), sides = [[vs.sm[0], vs.pk[0], "L", c.accent], [vs.sm[1], vs.pk[1], "R", c.ink]];
    const len = fit.wide ? h - fit.foot - 22 * dpr : w - 30 * dpr, rows = Math.max(10, Math.floor(len / (7 * dpr))), step = len / rows, mb = 4 * dpr + len, rowH = (fit.under - 14 * dpr) / 2;
    sides.forEach(([v, p, name, col], i) => {
      const x = i ? cx + s / 2 + fit.gap + fit.lab : cx - s / 2 - fit.gap - fit.lab - fit.mw, y0 = s + 10 * dpr + i * (rowH + 4 * dpr), lit = X(v) * rows, top = Math.min(rows - 1, Math.floor(X(p) * rows));
      for (let r = 0; r < rows; r++) { g.fillStyle = r === top ? c.ink : r < lit ? col : rgba(c.ink, .07); g.beginPath();
        if (fit.wide) g.roundRect(x, mb - (r + 1) * step + dpr, fit.mw, step - 2.5 * dpr, 3 * dpr); else g.roundRect(22 * dpr + r * step + dpr, y0, step - 2.5 * dpr, rowH, 3 * dpr); g.fill(); }
      labelFont(f); g.fillStyle = c.ink; g.textAlign = "center"; if (fit.wide) g.fillText(name, x + fit.mw / 2, mb + 14 * dpr); else g.fillText(name, 10 * dpr, y0 + rowH / 2 + 4 * dpr);
      if (fit.wide && fit.lab) { labelFont(f); g.textAlign = i ? "right" : "left"; for (const d of [0, -12, -24, -36, -48]) g.fillText(d + "", i ? x - 6 * dpr : x + fit.mw + 6 * dpr, Math.max(12 * dpr, mb - X(d) * len + 4 * dpr)); }
    });
    // how wide: the same sound in both is mono, two different ones are wide
    if (!f.small) { const y = h - 9 * dpr, half = Math.min(w * .28, 170 * dpr), at = Math.max(0, Math.min(1, 1 - vs.cor));
      g.lineCap = "round"; g.lineWidth = 3 * dpr; g.strokeStyle = rgba(c.ink, .16); g.beginPath(); g.moveTo(cx - half, y); g.lineTo(cx + half, y); g.stroke();
      g.fillStyle = c.accent; g.beginPath(); g.arc(cx - half + at * 2 * half, y, 5.5 * dpr, 0, 7); g.fill();
      labelFont(f); g.textAlign = "right"; g.fillText("MONO", cx - half - 12 * dpr, y + 4 * dpr); g.textAlign = "left"; g.fillText("WIDE", cx + half + 12 * dpr, y + 4 * dpr); }
  };

  // ---- circle (owner, 11 Nov: "…"): bars radiating from a ring that swells with the bass, mirrored left and right ----
  const drawRing = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2, bins = data.length;
    const N = 72, lo = 35, hi = Math.min(nyq, 16000);
    if (!vh || vh.length !== N) { vh = new Float32Array(N); vp = new Float32Array(N); }
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.24, room = Math.min(w, h) * 0.24;
    let bass = 0; for (let k = 0; k < Math.max(2, Math.floor(150 / nyq * bins)); k++) bass = Math.max(bass, data[k]); bass /= 255;
    vs.b = vizEase(vs.b || 0, bass, 0.03);
    const r0 = R * (1 + 0.12 * Math.pow(vs.b, 2));
    const glow = g.createRadialGradient(cx, cy, r0 * 0.2, cx, cy, r0 * 1.15); glow.addColorStop(0, rgba(c.accent, 0.28 + 0.3 * vs.b)); glow.addColorStop(1, rgba(c.accent, 0));
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, r0 * 1.15, 0, 7); g.fill();
    g.strokeStyle = rgba(c.ink, 0.18); g.lineWidth = 2 * dpr; g.beginPath(); g.arc(cx, cy, r0, 0, 7); g.stroke();
    const cols = hueSteps(c, N);
    g.lineCap = "round"; g.lineWidth = Math.max(2 * dpr, (2 * Math.PI * r0 / (N * 2)) * 0.55);
    for (let i = 0; i < N; i++) {
      const f0 = lo * Math.pow(hi / lo, i / N), f1 = lo * Math.pow(hi / lo, (i + 1) / N);
      const b0 = Math.floor(f0 / nyq * bins), b1 = Math.max(b0 + 1, Math.ceil(f1 / nyq * bins));
      let m = 0; for (let k = b0; k < b1 && k < bins; k++) m = Math.max(m, data[k]);
      const v = Math.min(1, Math.pow(m / 255, 1.6) * (1 + 0.8 * i / N));
      vh[i] = vizEase(vh[i], v, 0.04); vp[i] = Math.max(vh[i], vp[i] - 0.01 * vk);
      const len = 3 * dpr + vh[i] * room;
      for (const side of [1, -1]) {
        const a = -Math.PI / 2 + side * (i + 0.5) / N * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
        g.strokeStyle = cols[i];
        g.beginPath(); g.moveTo(cx + ca * (r0 + 4 * dpr), cy + sa * (r0 + 4 * dpr)); g.lineTo(cx + ca * (r0 + 4 * dpr + len), cy + sa * (r0 + 4 * dpr + len)); g.stroke();
        if (vp[i] > 0.05) { const pr = r0 + 8 * dpr + vp[i] * room; g.fillStyle = rgba(c.ink, 0.7); g.beginPath(); g.arc(cx + ca * pr, cy + sa * pr, 1.6 * dpr, 0, 7); g.fill(); }
      }
    }
  };

  // ---- waveform: the sound itself, an oscilloscope trace that holds still on the beat (it starts each frame where the wave crosses upwards) ----
  const drawScope = (f) => {
    const { g, w, h, dpr, c } = f;
    const n = an.fftSize, d = waveData();
    g.clearRect(0, 0, w, h);
    const mid = (h - 16 * dpr) / 2, amp = mid - 8 * dpr;
    g.strokeStyle = rgba(c.ink, 0.1); g.lineWidth = dpr; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
    let start = 0; for (let i = 1; i < n / 2; i++) if (d[i - 1] < 128 && d[i] >= 128) { start = i; break; }
    const span = Math.min(n - start, Math.floor(n / 2));
    // at most a point every 2 px: 1,024 points in two wide round-jointed strokes, every frame, was the full-screen waveform's lag (owner, 25 Nov). Each point
    // keeps the biggest swing in its stretch, so a sharp peak is never smoothed away
    const pts = Math.max(2, Math.min(span, Math.round(w / (2 * dpr)))), per = span / pts;
    const path = () => {
      g.beginPath();
      for (let p = 0; p < pts; p++) {
        let v = 128; for (let i = Math.floor(p * per), e = Math.max(i + 1, Math.floor((p + 1) * per)); i < e; i++) { const s = d[start + i]; if (Math.abs(s - 128) > Math.abs(v - 128)) v = s; }
        const x = p / (pts - 1) * w, y = mid - (v - 128) / 128 * amp; if (p) g.lineTo(x, y); else g.moveTo(x, y);
      }
    };
    g.lineJoin = "round"; g.lineCap = "round";
    g.strokeStyle = rgba(c.accent, 0.25); g.lineWidth = 8 * dpr; path(); g.stroke();
    g.strokeStyle = c.accent; g.lineWidth = 2.5 * dpr; path(); g.stroke();
    labelFont(f); g.textAlign = "left"; g.fillText("THE SOUND, LIVE", 7 * dpr, h - 3 * dpr);
  };

  // the average loudness (0-1) of the pitches from f0 to f1 Hz
  const bandOf = (data, nyq, f0, f1) => { const bins = data.length, b0 = Math.floor(f0 / nyq * bins), b1 = Math.max(b0 + 1, Math.ceil(f1 / nyq * bins)); let s = 0, n = 0; for (let k = b0; k < b1 && k < bins; k++) { s += data[k]; n++; } return n ? s / n / 255 : 0; };
  // ---- orbit (owner, 12 Nov: "…"): three rings, bass inside, mids, highs outside, each swelling and glowing with its part of the
  //      sound, with dots circling them faster the louder it is (the middle ones the other way). The same on Android (InfoPanel.kt orbit) ----
  const drawOrbit = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2;
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = (h - 14 * dpr) / 2, base = Math.min(w, h - 14 * dpr) / 2 - 10 * dpr;
    if (!vs.a) { vs.a = [0, 1, 2]; vs.e = [0, 0, 0]; }
    const bands = [[30, 160], [160, 2000], [2000, 12000]], lift = [1, 1.5, 2.6];
    for (let i = 0; i < 3; i++) {
      const e = Math.min(1, Math.pow(bandOf(data, nyq, bands[i][0], bands[i][1]), 1.2) * lift[i]);
      vs.e[i] = vizEase(vs.e[i], e, 0.025); const v = vs.e[i];
      const r = base * (0.34 + 0.3 * i) * (1 + 0.1 * v);
      g.lineWidth = (6 + 14 * v) * dpr; g.strokeStyle = rgba(c.accent, 0.08 + 0.12 * v); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
      g.lineWidth = (1.5 + 3 * v) * dpr; g.strokeStyle = i === 1 ? rgba(c.ink, 0.35 + 0.6 * v) : rgba(c.accent, 0.35 + 0.65 * v); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
      if (f.playing) vs.a[i] += vk * (0.004 + 0.06 * v) * (i === 1 ? -1 : 1);
      g.fillStyle = i === 1 ? c.accent : c.ink;
      for (let k = 0; k < 3; k++) { const an2 = vs.a[i] + k * 2.0944; g.beginPath(); g.arc(cx + Math.cos(an2) * r, cy + Math.sin(an2) * r, (2.5 + 4 * v) * dpr, 0, 7); g.fill(); }
    }
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, base * 0.3); core.addColorStop(0, rgba(c.accent, 0.25 + 0.5 * vs.e[0])); core.addColorStop(1, rgba(c.accent, 0));
    g.fillStyle = core; g.beginPath(); g.arc(cx, cy, base * 0.3, 0, 7); g.fill();
    labelFont(f); g.textAlign = "left"; g.fillText("BASS IN THE MIDDLE, HIGHS OUTSIDE", 7 * dpr, h - 3 * dpr);
  };
  // ---- skyline: the spectrum as a city at night, bass in the middle and the highs out to both sides, mirrored in the water below ----
  const drawSkyline = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2, bins = data.length;
    const half = Math.max(12, Math.min(48, Math.floor(w / (16 * dpr)))), N = half * 2, lo = 35, hi = Math.min(nyq, 16000);
    if (!vh || vh.length !== N) { vh = new Float32Array(N); vp = new Float32Array(N); }
    g.clearRect(0, 0, w, h);
    const slot = w / N, bw = Math.max(2 * dpr, slot * 0.7), base = (h - 14 * dpr) * 0.7, top = base - 8 * dpr;
    const grad = g.createLinearGradient(0, base - top, 0, base); grad.addColorStop(0, rgba(c.ink, .9)); grad.addColorStop(.5, rgba(c.ink, 0)); const hue = [hueLine(g, c, w / 2, 0), hueLine(g, c, w / 2, w)];
    for (let j = 0; j < half; j++) {
      const f0 = lo * Math.pow(hi / lo, j / half), f1 = lo * Math.pow(hi / lo, (j + 1) / half);
      const b0 = Math.floor(f0 / nyq * bins), b1 = Math.max(b0 + 1, Math.ceil(f1 / nyq * bins));
      let m = 0; for (let k = b0; k < b1 && k < bins; k++) m = Math.max(m, data[k]);
      const v = Math.min(1, Math.pow(m / 255, 1.6) * (1 + 0.8 * j / half));
      for (const i of [half - 1 - j, half + j]) {
        vh[i] = vizEase(vh[i], v, 0.03); vp[i] = Math.max(vh[i], vp[i] - 0.006 * vk);
        const x = i * slot + (slot - bw) / 2, bh = Math.max(2 * dpr, vh[i] * top);
        g.fillStyle = hue[i < half ? 0 : 1]; g.beginPath(); g.roundRect(x, base - bh, bw, bh, [bw / 2, bw / 2, 0, 0]); g.fill(); g.fillStyle = grad; g.fill();
        g.fillStyle = rgba(c.accent, 0.18); g.fillRect(x, base + 2 * dpr, bw, bh * 0.35);
        if (vp[i] > .03) { g.fillStyle = c.ink; g.fillRect(x, base - vp[i] * top - 4 * dpr, bw, 2 * dpr); }
      }
    }
    g.fillStyle = rgba(c.ink, .12); g.fillRect(0, base, w, dpr);
    labelFont(f); g.textAlign = "left"; g.fillText("HIGHS", 7 * dpr, h - 3 * dpr); g.textAlign = "center"; g.fillText("BASS", w / 2, h - 3 * dpr); g.textAlign = "right"; g.fillText("HIGHS", w - 7 * dpr, h - 3 * dpr);
  };

  // ---- dust (owner's pick A "Glowing cloud", 16 Dec, 1r4; after a TikTok's particle waveform): the last few seconds as a cloud of light flowing left,
  // thick and bright where the song is loud, thin soft mist where it is quiet, in the cover's colours (2e6). A speck keeps its place in the cloud and drifts as it ages. The phone's is the same ----
  let dustL = null, dustId = 0, dustAcc = 0, dustT = 0, dustGlow = null, dustFor = '';
  const dustRnd = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  // thickest in the middle, but reaching the edges: three dice added together hardly ever land out there by themselves
  const dustSpread = (u) => Math.sign(u) * Math.pow(Math.abs(u), .62);
  // one soft glow per colour, drawn once and stamped small or large: thousands of blurred dots would be far too slow
  // the specks' colours from the cover's accent (owner, 18 Dec, 2e6: "…"): the accent, a light and two soft tints of it; an accent nearly as dark as the background is lifted
  // toward white until the specks show. The phone's Dust.palette is the same
  const dustPalette = (hex) => {
    // the page gives the accent as #rrggbb or rgb(r, g, b)
    const t = String(hex).trim(), m = /^#?([0-9a-f]{6})/i.exec(t), r = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(t);
    let c = m ? [0, 2, 4].map((i) => parseInt(m[1].substr(i, 2), 16)) : r ? [+r[1], +r[2], +r[3]] : [168, 168, 168];
    const lum = (c) => (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255, mix = (c, t) => c.map((v) => Math.round(v * (1 - t) + 255 * t));
    for (let i = 0; i < 10 && lum(c) < .36; i++) c = mix(c, .15);
    return [c, mix(c, .5), mix(c, .25), mix(c, .7)].map((x) => x.join(','));
  };
  const dustGlows = (accent) => (dustFor === accent && dustGlow) || (dustFor = accent, dustGlow = dustPalette(accent).map((rgb) => {
    const s = document.createElement('canvas'); s.width = s.height = 48; const x = s.getContext('2d'), r = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(.14, `rgba(${rgb},.9)`); r.addColorStop(.4, `rgba(${rgb},.18)`); r.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = r; x.fillRect(0, 0, 48, 48); return s;
  }));
  const drawDust = (f) => {
    const { g, w, h, dpr, c } = f, wide = w / dpr > 600, glows = dustGlows(c.accent);
    // at most 280 columns however wide the screen is: full screen on a big monitor stays smooth
    const cols = Math.max(60, Math.min(280, Math.round(w / dpr / 3.2))), per = wide ? 15 : 13, big = Math.max(1, Math.min(1.8, w / dpr / cols / 3.2));
    if (!dustL || dustL.length !== cols) { dustL = new Float32Array(cols); dustT = performance.now(); }
    const n = an.fftSize, d = waveData();
    let sq = 0; for (let i = 0; i < n; i++) { const x = (d[i] - 128) / 128; sq += x * x; }
    // measured against the loudest of the last while, so the cloud fills its space whatever the volume (owner, 17 Dec, 1x0: "…": turned down, or on a quiet station, it was a thin line across the middle)
    const rms = Math.sqrt(sq / n); if (!audio.paused) vs.loud = Math.max(rms, (vs.loud || rms) * .9985);
    const level = rms < .0008 ? 0 : .42 + .58 * Math.pow(Math.min(1, rms / Math.max(vs.loud || 0, .0008)), 1.3);
    const now = performance.now(), dt = Math.min(100, now - dustT), t = now / 1000; dustT = now;
    if (!audio.paused) dustAcc += dt / (wide ? 7000 : 4000) * cols;
    while (dustAcc >= 1) { dustAcc -= 1; dustId++; dustL.copyWithin(0, 1); dustL[cols - 1] = level; }
    g.clearRect(0, 0, w, h);
    const mid = h / 2;
    g.globalCompositeOperation = 'lighter';
    for (let col = 0; col < cols; col++) {
      const l = dustL[col]; if (l < .02) continue;
      const x = (col + 1 - dustAcc) / cols * w, back = cols - 1 - col, age = back / cols, id = (dustId - back) % 9973;
      for (let k = 0; k < per; k++) {
        const s = id * 31 + k, u = dustSpread((dustRnd(s) + dustRnd(s + .37) + dustRnd(s + .71) - 1.5) / 1.5), far = Math.abs(u), gold = far < Math.pow(.42 * l + .12, .62);
        const y = mid + u * l * h * (wide ? .5 : .58) + Math.sin(t * .9 + s) * 3 * dpr * (1 + age * 4) * l, px = x + Math.sin(t * .6 + s * 2) * 4 * dpr * age;
        const r = (1.6 + dustRnd(s + 5) * 3.4) * (gold ? 1.5 : 1.05) * (back < 5 ? 1.5 : 1) * big * dpr;
        g.globalAlpha = Math.max(0, (.85 - far * .6) * (1 - age * .55));
        g.drawImage(glows[gold ? (k % 3 ? 0 : 1) : (k % 2 ? 2 : 3)], px - r, y - r, r * 2, r * 2);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  };

  // ---- bars (owner, 12 Nov: "…"): the classic analyser, bars standing up from the floor, bass on the left, a cap that falls slowly ----
  const drawBars = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2, bins = data.length;
    const N = Math.max(16, Math.min(72, Math.floor(w / (12 * dpr)))), lo = 35, hi = Math.min(nyq, 18000);
    if (!vh || vh.length !== N) { vh = new Float32Array(N); vp = new Float32Array(N); }
    g.clearRect(0, 0, w, h);
    const slot = w / N, bw = Math.max(3 * dpr, slot * 0.72), floor = h - 16 * dpr, top = floor - 6 * dpr;
    const grad = g.createLinearGradient(0, floor - top, 0, floor); grad.addColorStop(0, rgba(c.ink, .9)); grad.addColorStop(.45, rgba(c.ink, 0)); const hue = hueLine(g, c, 0, w);
    for (let i = 0; i < N; i++) {
      const f0 = lo * Math.pow(hi / lo, i / N), f1 = lo * Math.pow(hi / lo, (i + 1) / N);
      const b0 = Math.floor(f0 / nyq * bins), b1 = Math.max(b0 + 1, Math.ceil(f1 / nyq * bins));
      let m = 0; for (let k = b0; k < b1 && k < bins; k++) m = Math.max(m, data[k]);
      const v = Math.min(1, Math.pow(m / 255, 1.5) * (1 + 0.7 * i / N));
      vh[i] = vizEase(vh[i], v, 0.03); vp[i] = Math.max(vh[i], vp[i] - 0.005 * vk);
      const x = i * slot + (slot - bw) / 2, bh = Math.max(2 * dpr, vh[i] * top);
      g.fillStyle = rgba(c.ink, .05); g.beginPath(); g.roundRect(x, floor - top, bw, top, bw / 3); g.fill();
      g.fillStyle = hue; g.beginPath(); g.roundRect(x, floor - bh, bw, bh, [bw / 3, bw / 3, 2 * dpr, 2 * dpr]); g.fill(); g.fillStyle = grad; g.fill();
      if (vp[i] > .02) { g.fillStyle = c.ink; g.fillRect(x, floor - vp[i] * top - 5 * dpr, bw, 2.5 * dpr); }
    }
    labelFont(f); g.textAlign = "left"; g.fillText("BASS", 7 * dpr, h - 3 * dpr); g.textAlign = "right"; g.fillText("TREBLE", w - 7 * dpr, h - 3 * dpr);
  };
  // ---- aura: the song as light. The bass a big glow rising from the bottom, the mids on the left, the highs on the right, all in the cover's colours ----
  const drawAura = (f) => {
    const { g, w, h, dpr, c } = f, data = freqData(), nyq = actx.sampleRate / 2;
    if (!vs.e) vs.e = [0, 0, 0];
    const parts = [[30, 160, 1], [160, 2000, 1.5], [2000, 12000, 2.6]];
    for (let i = 0; i < 3; i++) { const e = Math.min(1, Math.pow(bandOf(data, nyq, parts[i][0], parts[i][1]), 1.2) * parts[i][2]); vs.e[i] = vizEase(vs.e[i], e, 0.02); }
    vs.t = (vs.t || 0) + (f.playing ? vk * (0.006 + 0.02 * vs.e[1]) : 0);
    g.clearRect(0, 0, w, h);
    g.save(); g.globalCompositeOperation = "lighter";
    const blob = (x, y, r, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
    const m = Math.max(w, h);
    blob(w / 2, h * 1.05, m * (0.35 + 0.35 * vs.e[0]), c.accent, 0.35 + 0.5 * vs.e[0]);
    blob(w * (0.25 + 0.06 * Math.sin(vs.t * 1.3)), h * (0.45 + 0.1 * Math.cos(vs.t)), m * (0.18 + 0.22 * vs.e[1]), c.accent, 0.18 + 0.4 * vs.e[1]);
    blob(w * (0.75 + 0.06 * Math.cos(vs.t * 1.7)), h * (0.35 + 0.1 * Math.sin(vs.t * 1.1)), m * (0.12 + 0.2 * vs.e[2]), c.ink, 0.12 + 0.35 * vs.e[2]);
    g.restore();
    // a horizon that ripples with the bass
    g.strokeStyle = rgba(c.ink, 0.35 + 0.4 * vs.e[0]); g.lineWidth = 2 * dpr; g.beginPath();
    for (let x = 0; x <= w; x += 6 * dpr) { const y = h * 0.72 + Math.sin(x / w * 12 + vs.t * 6) * (4 + 26 * vs.e[0]) * dpr * Math.sin(x / w * Math.PI); if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    labelFont(f); g.textAlign = "left"; g.fillText("BASS BELOW, MIDS LEFT, HIGHS RIGHT", 7 * dpr, h - 3 * dpr);
  };

  const views = { curve: drawCurve, leds: drawLeds, wall: drawWall, loud: drawLoud, stereo: drawStereo, ring: drawRing, scope: drawScope, orbit: drawOrbit, skyline: drawSkyline, dust: drawDust, bars: drawBars, aura: drawAura };
  // the five picked on 22 Dec (3t1) live in viz-more.js, fetched the first time the graphs are opened
  let moreViews = null;
  const vizMore = () => moreViews ||= new Promise((ok) => {
    const s = document.createElement("script"); s.src = window.flacieVizMore || "viz-more.js"; s.onload = () => { try { Object.assign(views, window.flacieViews({ freq: freqData, nyq: () => actx.sampleRate / 2, bandOf, rgba, hueSteps, still, art: () => vizArt })); } catch { } ok(); };
    s.onerror = () => { moreViews = null; ok(); }; document.head.append(s);
  });
  let vizArt = "";   // the playing song's cover
  let lastSync = 0;
  const vizDraw = (ts) => {
    if (!vizOn) return;
    requestAnimationFrame(vizDraw);
    vizFrame++;
    const cv = document.getElementById("viz"); if (!cv) return;
    if (!an && !buildGraph(vizRate)) return;   // (closed while the tab was hidden)
    if (ts - lastSync > 200) {
      lastSync = ts; syncTwin();
      // the full-screen graph's seek bar and time follow the song (TrackInfoPanel's .graph-now; not while it is being dragged)
      const box = cv.closest(".graph-box");
      if (box && (box.classList.contains("full") || document.fullscreenElement === box)) {
        const inp = box.querySelector(".graph-seek input"), pos = box.querySelector(".graph-pos");
        if (inp && document.activeElement !== inp && isFinite(audio.duration)) { inp.max = String(Math.max(1, Math.floor(audio.duration))); inp.value = String(Math.floor(audio.currentTime)); inp.style.setProperty("--fill", (audio.currentTime / audio.duration * 100).toFixed(1) + "%"); }
        if (pos) { const t = Math.floor(audio.currentTime), m = Math.floor(t / 60); pos.textContent = (m >= 60 ? Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0") : m) + ":" + String(t % 60).padStart(2, "0"); }
      }
    }
    // the canvas's size is measured when it changes (a ResizeObserver), not read off the page every frame; a graph that is not on screen is not drawn
    if (vizCv !== cv) {
      vizCv = cv; vizBox = null; vizSeen = true; vizCtx = null; if (vizRo) vizRo.disconnect(); if (vizIo) vizIo.disconnect();
      vizRo = new ResizeObserver(() => { vizBox = [cv.clientWidth, cv.clientHeight]; }); vizRo.observe(cv);
      vizIo = new IntersectionObserver(([e]) => { vizSeen = e.isIntersecting; }); vizIo.observe(cv);
    }
    // (and read off the page ten times a second as well: going full screen did not always report a resize, so the big graph was drawn at the small one's size
    // and looked blurry, 26 Nov)
    const nowMs = performance.now();
    if (!vizBox || nowMs - (vizBoxAt || 0) > 100) { vizBox = [cv.clientWidth, cv.clientHeight]; vizBoxAt = nowMs; }   // whole css pixels, as the box is laid out (a 119.7px box drawn for 120 was soft at 3x)
    if (!vizSeen || !vizBox[0] || !vizBox[1]) return;
    // sharp (one canvas pixel per screen pixel) up to about 4 million pixels; past that (a full-screen graph at 2x on a big screen was 8 million pixels a
    // frame and ran at 10-20 frames a second: owner, 25 Nov, "…") it is drawn at 4 million and scaled up by the browser
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(4e6 / (vizBox[0] * vizBox[1]))), w = Math.round(vizBox[0] * dpr), h = Math.round(vizBox[1] * dpr);
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; vs = {}; }
    // the colours are read off the graph itself, so inside the player they are the cover's (accent, tone, ground): twice a second, not every frame (each
    // read made the browser work out the page's styles again)
    if (!vizCol || ts - vizColAt > 500 || ts < vizColAt) {
      vizColAt = ts; vizCol = vizColours(cv);
    }
    if (!vizCtx) vizCtx = cv.getContext("2d");
    vizF.g = vizCtx; vizF.w = w; vizF.h = h; vizF.dpr = dpr; vizF.ts = ts; vizF.playing = !audio.paused; vizF.c = vizCol;
    vizStep(vizF); views[vizStyle]?.(vizF);
  };
  // ---- the wall (owner, 17 Dec, 2a5): every graph at once, small, each in its own canvas. The drawings keep what they remember (peaks, the trail) in the
  // variables above, so each tile's own are put in their place while it draws. Half the tiles are drawn each frame: thirty times a second each ----
  let wallOn = false, wallTiles = [], wallTurn = 0, wallCol = null, wallColAt = 0, vizFromBox = null, vizFromId = "";
  const wallF = { small: true };
  const wallDraw = (ts) => {
    if (!wallOn) return;
    requestAnimationFrame(wallDraw);
    vizFrame++;
    if (!an && !buildGraph(vizRate)) return;
    if (ts - lastSync > 200) { lastSync = ts; syncTwin(); wallFind(); }
    if (!wallTiles.length) return;
    if (!wallCol || ts - wallColAt > 500 || ts < wallColAt) {
      wallColAt = ts; wallCol = vizColours(wallTiles[0].cv);
    }
    wallTurn ^= 1;
    const keep = [vs, vh, vp, cp, dustL, dustId, dustAcc, dustT, vizCut], dpr = Math.min(window.devicePixelRatio || 1, 2);
    vizCut = 0;
    wallTiles.forEach((t, i) => {
      if ((i & 1) !== wallTurn || !t.seen || !t.box[0] || !t.box[1]) return;
      const w = Math.round(t.box[0] * dpr), h = Math.round(t.box[1] * dpr);
      if (t.cv.width !== w || t.cv.height !== h) { t.cv.width = w; t.cv.height = h; t.mem = null; }
      [vs, vh, vp, cp, dustL, dustId, dustAcc, dustT] = t.mem || [{}, null, null, null, null, 0, 0, performance.now()];
      wallF.g = t.g; wallF.w = w; wallF.h = h; wallF.dpr = dpr; wallF.ts = ts; wallF.playing = !audio.paused; wallF.c = wallCol;
      try { vizStep(wallF); views[t.id](wallF); } catch { }
      t.mem = [vs, vh, vp, cp, dustL, dustId, dustAcc, dustT];
    });
    [vs, vh, vp, cp, dustL, dustId, dustAcc, dustT, vizCut] = keep;
  };
  let wallRo = null, wallIo = null;
  const wallDrop = () => { if (wallRo) wallRo.disconnect(); if (wallIo) wallIo.disconnect(); wallRo = wallIo = null; wallTiles = []; };
  // the tiles on the page now (looked at again five times a second: the page may have drawn them anew)
  const wallFind = () => {
    const cvs = [...document.querySelectorAll(".viz-tile canvas")];
    if (cvs.length === wallTiles.length && cvs.every((c, i) => wallTiles[i].cv === c)) return;
    wallDrop();
    wallTiles = cvs.map(cv => {
      const g = cv.getContext("2d"); g.fillText = () => { };   // no tiny scale labels in a tile: its name is under it
      return { cv, g, id: cv.parentElement.dataset.viz, box: [cv.clientWidth, cv.clientHeight], seen: true, mem: null };
    });
    const of = el => wallTiles.find(t => t.cv === el);
    wallRo = new ResizeObserver(es => es.forEach(e => { const t = of(e.target); if (t) t.box = [e.target.clientWidth, e.target.clientHeight]; }));
    wallIo = new IntersectionObserver(es => es.forEach(e => { const t = of(e.target); if (t) t.seen = e.isIntersecting; }));
    wallTiles.forEach(t => { wallRo.observe(t.cv); wallIo.observe(t.cv); });
  };
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // one box grows out of (or shrinks into) another
  const growFrom = (el, from, ms) => {
    if (!el || !from || still()) return;
    const to = el.getBoundingClientRect(); if (!to.width || !to.height) return;
    el.animate([{ transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`, opacity: .35, zIndex: 3 },
      { opacity: 1, offset: .45 }, { transformOrigin: "0 0", transform: "none", opacity: 1, zIndex: 3 }], { duration: ms, easing: "cubic-bezier(.2,.9,.25,1)" });
  };
  // a tile pressed, or the way back to the wall: where it is now is where the other grows out of (before the page is drawn again)
  document.addEventListener("click", e => {
    const t = e.target.closest?.(".viz-tile, .gs-all"); if (!t) return;
    if (t.matches(".viz-tile")) window.flacie.vizFrom(t); else window.flacie.vizBack(t);
  }, true);
  let vizCv = null, vizBox = null, vizSeen = true, vizRo = null, vizIo = null, vizCol = null, vizColAt = 0, vizCtx = null, vizBoxAt = 0;
  // opening or closing the full-screen graph measures the canvas again at once (it was drawn at the small size for a moment and looked blurry, 26 Nov)
  window.flacieVizDirty = () => { vizBox = null; };
  const vizF = {};
  // a device lying turned (the Desk look tilts it a few degrees): its angle, from the CSS rotate of it and what holds it; and the zoom it is drawn at (the page's fit)
  const tiltOf = el => { let a = 0; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const m = /^(-?[\d.]+)deg$/.exec(getComputedStyle(n).rotate || ""); if (m) a += +m[1]; } return a; };
  // (the page itself is never zoomed: an older Android WebView gives the screen's density as the zoom of its root, and a box came out 2.6 times too large, 24 Dec)
  const zoomOf = el => { let z = 1; for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) { const v = parseFloat(getComputedStyle(n).zoom); if (v > 0) z *= v; } return z; };
  // an element's box in screen pixels, where touches are. Browsers before Chromium 128 (the WebView of many Android phones among them) report a box inside a zoomed
  // element unzoomed, so a press on the wheel, the letters, the song bar or the volume of an enlarged iPod landed beside it (24 Dec for the touch iPods). Asked once
  let zoomInRect;
  const onScreen = el => {
    if (zoomInRect === undefined) {
      const p = document.createElement("div"); p.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;zoom:2"; p.innerHTML = '<div style="width:100px;height:0"></div>';
      document.body.appendChild(p); zoomInRect = p.firstChild.getBoundingClientRect().width > 150; p.remove();
    }
    const r = el.getBoundingClientRect(), k = zoomInRect ? 1 : zoomOf(el);
    return k === 1 ? r : { left: r.left * k, top: r.top * k, width: r.width * k, height: r.height * k };
  };
  // the iPod screens' long text (as on a real iPod): a line too long (the title bar, the highlighted row, Now Playing) for the screen scrolls inside itself, pausing at both ends (ipod.css: .mq, from how far,
  // --mq, and how long, --mqt; still, with an ellipsis, when motion is reduced). A line is measured again only when its text changes, the highlighted row
  // moves, or the screen's size changes, so the clock and the progress bar ticking never restart it
  const MQ = ".lcd-hdr b, .lcd-pane b, .lcd-pane span, .lcd-pane small, .ios-nav b, .lcd-list li.sel .lcd-label, .lnp-meta b, .lnp-meta span, .cf-cap b, .cf-cap span, .ios-np-meta b, .ios-np-meta span, .ios-np-meta small, .ios-mini-t b, .strip-song b, .strip-song span, .tnp-top b, .tnp-top span, .tnp-foot > b, .tnp-foot > span, .tnp-foot > small";
  const marquee = (root, sel = MQ) => {
    // (a line that scrolls is marked data-mq, an attribute the page never writes: a class would be wiped whenever the screen is drawn again, every second on
    // the touch iPods, and the scroll started over each time, a shake and half a second of movement. A line whose text and width are as they were keeps scrolling)
    const measure = e => {
      const key = e.matches(sel) ? e.textContent + "|" + e.clientWidth : "";
      if (key && key === e._mqKey && e.hasAttribute("data-mq")) return;
      e._mqKey = key;
      if (e.hasAttribute("data-mq")) e.removeAttribute("data-mq");
      const over = key ? e.scrollWidth - e.clientWidth : 0;
      // (the text slides inside a wrapper of its own, moved by the GPU: an indent changed on every frame waits for the page's main thread, which on a busy
      // desk drew no steps in between, so the text sat still and then jumped to its end. The page's own text node is moved in, not copied, so it keeps updating)
      let w = e.firstElementChild && e.firstElementChild.classList.contains("mq-in") ? e.firstElementChild : null;
      if (over > 2) {
        if (!w) { w = document.createElement("span"); w.className = "mq-in"; while (e.firstChild) w.appendChild(e.firstChild); e.appendChild(w); }
        e.style.setProperty("--mq", -(over + 6) + "px"); e.style.setProperty("--mqt", (4 + over / 30).toFixed(1) + "s"); e.style.setProperty("--mqn", String(Math.round(over + 6))); void e.offsetWidth; e.setAttribute("data-mq", "");
      } else if (w) { while (w.firstChild) e.insertBefore(w.firstChild, w); w.remove(); }
    };
    // (measuring changes a line's class, which the observer below sees: those changes are taken off its list, or every line measured itself again on every
    // frame for as long as the screen was open, and a long one started its scroll over each time)
    const all = () => { root.querySelectorAll("[data-mq]").forEach((e) => { e._mqKey = null; measure(e); }); root.querySelectorAll(sel).forEach((e) => { e._mqKey = null; measure(e); }); mo.takeRecords(); };
    let queued = new Set(), frame = 0;
    const seen = rs => { for (const r of rs) { touched(r.target); r.addedNodes.forEach(touched); } };
    const flush = () => { frame = 0; seen(mo.takeRecords()); const q = queued; queued = new Set(); q.forEach(measure); mo.takeRecords(); };
    const touched = n => {
      const el = n.nodeType === 1 ? n : n.parentElement; if (!el) return;
      // a line whose text changed; or, a row that became (or stopped being) the highlighted one, its label
      const line = el.closest(sel); if (line) queued.add(line);
      if (el.matches && el.matches(".lcd-list li")) { const l = el.querySelector(".lcd-label"); if (l) queued.add(l); }
      el.querySelectorAll && el.querySelectorAll(sel).forEach(x => queued.add(x));
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const mo = new MutationObserver(seen);
    mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class"] });
    let w = root.clientWidth, h = root.clientHeight;
    const ro = new ResizeObserver(() => { if (root.clientWidth !== w || root.clientHeight !== h) { w = root.clientWidth; h = root.clientHeight; all(); } });
    ro.observe(root); all();
    // the iPod's own letters come a moment after its first picture: a line measured in the wider ones before them went on scrolling though it fits (24 Dec)
    document.fonts?.addEventListener?.("loadingdone", all);
    return { stop() { document.fonts?.removeEventListener?.("loadingdone", all); mo.disconnect(); ro.disconnect(); if (frame) cancelAnimationFrame(frame); } };
  };
  let npRef = null, npPushed = false, npMq = null;
  let micLevelNow = null;   // F26.5: the mic's loudness while the recorder listens (null with the browser's recogniser, which gives none)
  let micRec = null;   // the speech recogniser while the mic listens (micStart), or the recorder standing in for it (micRecord)
  const micCanRecord = () => !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  // The mic without the browser's recogniser: records from the press until the person has been quiet for quietMs (or presses again), then frank's
  // /api/dj/hear writes down what was said (Cloudflare's Whisper) and the words go to the page like the recogniser's. Nobody speaks within waitMs
  // (8 s on a first press): it lets go quietly. Never more than 15 s. The recording is sent once and not kept.
  const micRecord = (ref, waitMs, quietMs) => {
    if (!micCanRecord()) return false;
    if (micRec) { micRec._gone = true; try { micRec.abort(); } catch { } }
    let stream = null, rec = null, ctx = null, poll = 0, cancelled = false, finished = false, spoke = false, lastLoud = 0, t0 = 0;
    const chunks = [];
    const release = () => {
      clearInterval(poll);
      try { stream && stream.getTracks().forEach(t => t.stop()); } catch { }
      try { ctx && ctx.close(); } catch { }
      if (micRec === me) micRec = null;
    };
    const finish = (send) => {
      micLevelNow = null;
      if (finished) return; finished = true;
      if (!send || !spoke) cancelled = true;
      try { rec && rec.state !== "inactive" ? rec.stop() : done(); } catch { done(); }
    };
    const done = async () => {
      release();
      if (me._gone) return;
      if (cancelled || !chunks.length) { ref.invokeMethodAsync("Ended").catch(() => { }); return; }
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      try {
        const r = await fetch("/api/dj/hear", { method: "POST", credentials: "same-origin", body: blob,
          headers: { "Content-Type": blob.type, "X-Seconds": ((performance.now() - t0) / 1000).toFixed(1) },
          // a writing-down that never answers must not leave the mic on "listening"
          signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
        const j = r.ok ? await r.json() : null;
        if (me._gone) return;
        if (j && j.text && j.text.trim()) {
          const t = j.text.trim();
          // a recording's words come all at once: in the player they stand a moment before the DJ is asked, or a quick answer took their place unread (4v2)
          if (window.flacie.talkShown()) { ref.invokeMethodAsync("Hearing", t).catch(() => { }); await new Promise(r => setTimeout(r, 700)); if (me._gone) return; }
          ref.invokeMethodAsync("Heard", t).catch(() => { }); return;
        }
      } catch { }
      if (!me._gone) ref.invokeMethodAsync("Ended").catch(() => { });
    };
    const me = { stop: () => finish(true), abort: () => finish(false) };
    micRec = me;
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(s => {
      stream = s;
      if (finished) { release(); return; }
      rec = new MediaRecorder(s);
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = done;
      // loudness, to know when the person starts and stops talking
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      t0 = performance.now(); lastLoud = t0;
      rec.start(250);
      // speech and quiet are judged against the room's own noise, measured in the first 300 ms: a fixed level heard a loud room as talking
      // until the 15 s limit (owner, 5 Nov: "…")
      let floor = 0, samples = 0;
      poll = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const now = performance.now(), rms = Math.sqrt(sum / buf.length);
        micLevelNow = rms;   // F26.5: the DJ bar's meter
        if (now - t0 < 300) { floor = (floor * samples + rms) / ++samples; return; }
        if (!spoke) floor = floor * 0.95 + Math.min(rms, floor * 1.5 + 0.002) * 0.05;   // follows a room that changes, never a voice
        if (rms > Math.max(0.02, floor * 2.5)) { spoke = true; lastLoud = now; }
        if (!spoke && now - t0 > (waitMs > 0 ? waitMs : 8000)) finish(false);
        else if (spoke && now - lastLoud > (quietMs > 0 ? quietMs : 1200)) finish(true);
        else if (now - t0 > 15000) finish(true);
      }, 100);
    }).catch(() => { finished = true; release(); ref.invokeMethodAsync("Ended").catch(() => { }); });
    return true;
  };
  // One step back off the player. A menu over it that closed a moment ago still has its history entry for 0.15 s (the sheets further down): both go in
  // one step then, or closing the player right after picking something in its menu did nothing and had to be pressed again
  const npStep = (withMenu) => {
    if (history.state && history.state.sheet && window.flacieSheetGone && window.flacieSheetGone(withMenu)) history.go(-2); else history.back();
  };
  const npClosed = () => { if (npRef) try { window.flacieMotion?.npClosing?.(); } catch { } for (const el of document.querySelectorAll(".np.ls")) { el.style.pointerEvents = "none"; if (npRef) { el.classList.add("closing"); setTimeout(() => { if (el.isConnected && !document.body.classList.contains("np-open")) { el.classList.remove("closing"); el.style.pointerEvents = ""; for (const a of el.getAnimations()) a.cancel(); } }, 6000); } }   /* (it goes in this frame: the server's own word for it comes later, 4u1) */ const r = npRef; npRef = null; npPushed = false; document.body.classList.remove("np-open"); if (r) r.invokeMethodAsync("Closed").catch(() => { }); };
  // Back onto a "#now-playing" entry (after following a link out of the full-screen player) brings the player back instead of landing on the bare page
  let barRef = null;
  window.addEventListener("popstate", () => {
    // still on the player's own entry: Back closed a sheet over the player (its entry sat above), not the player
    if (npRef && history.state && history.state.np) return;
    if (npRef) npClosed();
    else if (location.hash === "#now-playing" && barRef) { npPushed = true; barRef.invokeMethodAsync("ReopenFull").catch(() => { }); }
    else npPushed = false;
  });
  // A long list (Blazor's Virtualize) learns how tall a row is from the box round the rows it has drawn, and the rows at the bottom are still tipping in (moves.css 7C):
  // the box came out a little too tall, times 14,000 songs that is 300 rows, so the list jumped there and back in the middle of a scroll and drew every row anew
  // both times (3y8, 26 Dec). The room between its two spacers is the true height, whatever moves in it.
  const boxOf = Range.prototype.getBoundingClientRect;
  Range.prototype.getBoundingClientRect = function () {
    const p = this.startContainer, a = p === this.endContainer && p.nodeType === 1 && p.childNodes[this.startOffset - 1], b = a && p.childNodes[this.endOffset];
    if (!b || a.style?.flexShrink !== "0" || b.style?.flexShrink !== "0") return boxOf.call(this);
    const from = a.getBoundingClientRect(), to = b.getBoundingClientRect();
    return new DOMRect(from.left, from.bottom, from.width, Math.max(0, to.top - from.bottom));
  };
  // the filter bar on Explore slides away while scrolling down and comes back as soon as you scroll up
  let lastY = 0, scrolled = null;
  window.addEventListener("scroll", () => {
    // the floating search box gets a band behind it once the page moves under it (the mood chips showed round it, owner 5 Nov)
    // (only when it changes: 3e4, this ran on every step of a scroll)
    const y = window.scrollY;
    if ((y > 8) !== scrolled) { scrolled = y > 8; document.body.classList.toggle("scrolled", scrolled); }
    const d = y - lastY, b = document.querySelector(".x-bar");
    if (!b) { lastY = y; return; }
    if (Math.abs(d) < 8) return;
    b.classList.toggle("away", d > 0 && y > 160 && !b.querySelector(".dd-menu:not(.m-ghost)")); lastY = y;   // (not while one of its lists is open: the bar took it off the screen with it, 3f7)
  }, { passive: true });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && npRef && !outside && !document.querySelector(".dj-pop, .inv-pop")) window.flacie.npBack(); });   // (an open pop-up closes first: watchOutside)
  // keyboard shortcuts for the player: Space play/pause, Left/Right seek 5 s, N next, P previous. Ignored while typing and on controls that use the key themselves.
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (!audio.src && !pendingLoad)) return;
    const t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select" || (t && t.isContentEditable)) return;
    const k = e.key;
    if (k === " " || k === "Spacebar") { if (tag === "button" || tag === "a" || tag === "summary") return; e.preventDefault(); if (skipping() && !inGap()) keyPlay(pendingLoad ? !pendingPlay : skipStop || audio.paused && !leaving); else window.flacie.toggle(); }
    else if (k === "ArrowRight") { e.preventDefault(); audio.currentTime = Math.min(audio.duration || Infinity, audio.currentTime + 5); }
    else if (k === "ArrowLeft") { e.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime - 5); }
    else if (k === "n" || k === "N") askSkip(1);
    else if (k === "p" || k === "P") askSkip(-1);
    // volume to max and back (owner, 30 Nov: "…")
    else if (k === "M" && e.shiftKey) send("OnMax");
  });
  // / jumps to the search box; ? lists the shortcuts (a small dialog, Escape or a click outside closes it). Not while typing.
  const shortcutList = [["Space", "Play or pause"], ["← / →", "Back or forward 5 seconds"], ["N", "Next song"], ["P", "Previous song"], ["Shift+M", "Volume to max, and back"], ["/", "Search"], ["?", "This list"], ["Esc", "Close the player or a menu"]];
  const showShortcuts = () => {
    let d = document.getElementById("kb-help");
    if (d) { d.remove(); return; }
    d = document.createElement("div");
    d.id = "kb-help"; d.className = "kb-help"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", "Keyboard shortcuts"); d.tabIndex = -1;
    const box = document.createElement("div"); box.className = "kb-box";
    const h = document.createElement("h2"); h.textContent = "Keyboard shortcuts"; box.appendChild(h);
    const dl = document.createElement("dl");
    for (const [k, v] of shortcutList) { const dt = document.createElement("dt"); const kb = document.createElement("kbd"); kb.textContent = k; dt.appendChild(kb); const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); }
    box.appendChild(dl); d.appendChild(box);
    d.addEventListener("pointerdown", e => { if (e.target === d) d.remove(); });
    document.body.appendChild(d); d.focus();
  };
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : "";
    if (e.key === "Escape") { document.getElementById("kb-help")?.remove(); return; }
    if (tag === "input" || tag === "textarea" || tag === "select" || (t && t.isContentEditable)) return;
    if (e.key === "/") { const i = document.querySelector(".top-search input"); if (i) { e.preventDefault(); i.focus(); i.select(); } }
    else if (e.key === "?") { e.preventDefault(); showShortcuts(); }
  });
  // Back (or Forward) to a page returns to the place in it: each page's scroll is kept (this tab only) and put back once the page is tall enough again
  (() => {
    const KEY = "flacie.scroll";
    const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { return {}; } };
    const here = () => location.pathname + location.search, END = "#end", left = () => document.documentElement.scrollHeight - innerHeight - scrollY;
    let restoring = 0, saveTimer = 0;
    addEventListener("scroll", () => {
      if (restoring || saveTimer) return;
      saveTimer = setTimeout(() => { saveTimer = 0; if (restoring) return; const m = read(), k = here(); m[k] = scrollY; if (left() < 4) m[k + END] = 1; else delete m[k + END]; try { sessionStorage.setItem(KEY, JSON.stringify(m)); } catch { } }, 200);
    }, { passive: true });
    // the person scrolls while it waits: their scroll wins
    for (const ev of ["wheel", "touchstart", "keydown"]) addEventListener(ev, () => { restoring = 0; }, { passive: true });
    addEventListener("popstate", () => {
      const m = read(), y = m[here()], end = m[here() + END];
      if (!(y > 0)) return;
      // left at its very end, it is back at its very end: a long list knows how high its last rows are only once they are drawn, and with names on two lines
      // it stopped short of the end (4l1). More than half a screen is not that, but a page with more on it now: it stays where it was
      const foot = (id, till) => { if (id !== restoring) return; const more = left(); if (more > 0 && more < innerHeight * 0.5) scrollTo(0, scrollY + more + 1); if (Date.now() < till) setTimeout(foot, 80, id, till); else restoring = 0; };
      // up to 8 s for the list to grow back (3 s was too short on a busy PC or a slow line: Back landed half way, 3 Dec); then as far as it goes
      const until = Date.now() + 8000, id = ++restoring;
      const go = () => {
        if (id !== restoring) return;
        if (document.documentElement.scrollHeight >= y + innerHeight * 0.5) { scrollTo(0, y); setTimeout(() => { if (id !== restoring) return; scrollTo(0, y); if (end) foot(id, Date.now() + 1500); else restoring = 0; }, 250); return; }
        if (Date.now() < until) setTimeout(go, 100); else { scrollTo(0, Math.min(y, document.documentElement.scrollHeight - innerHeight)); restoring = 0; }
      };
      setTimeout(go, 60);
    });
  })();
  // the DJ panel is drawn outside Now Playing, so it missed the cover's colours the other pop-ups have (owner, 3 Dec: "…"): when it opens, it takes Now Playing's colours (else the page's)
  (() => {
    const VARS = ["--np-accent", "--np-accent-2", "--np-accent-fg", "--ground", "--tone", "--tonefg"];
    const wear = window.flacieDjWear = (pop) => { const src = document.querySelector(".np.ls") || document.documentElement; const cs = getComputedStyle(src); for (const v of VARS) { const x = cs.getPropertyValue(v).trim(); if (x) pop.style.setProperty(v, x); } };   // (its stand-in asks for them too, press.js)
    const paint = (pop) => { wear(pop);
      // and its place, before it is drawn: asked for by the server it came a moment later, and the panel stood in the corner first and then went over (5d2, 1 Jan)
      window.flacie.placeDjPop?.(); };
    const obs = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof Element) { if (n.matches(".dj-pop")) paint(n); n.querySelectorAll?.(".dj-pop").forEach(paint); } });
    const go = () => obs.observe(document.body, { childList: true, subtree: true });
    if (document.body) go(); else addEventListener("DOMContentLoaded", go, { once: true });
  })();
  // Now Playing's boxes that hide their overflow can still be scrolled sideways by the browser (a focus or a scroll-into-view inside them), which
  // slid the cover and the title off the left edge (owner, 3 Dec: "clipping", the cover cut off on a PC): any such sideways scroll is put back
  document.addEventListener("scroll", (e) => {
    const el = e.target;
    if (!(el instanceof Element) || el.scrollLeft === 0 || !el.closest(".np.ls")) return;
    if (getComputedStyle(el).overflowX === "hidden") el.scrollLeft = 0;
  }, true);
  // one menu at a time (4n7): a press outside an open menu closes it, and so does opening another with the keyboard, by pressing the menu's own button, which Blazor
  // handles. Not those that close themselves: with a layer behind them (.scrim; another menu's button can stand over that layer, and then it does count), or watched (watchOutside: Now Playing's, the bar's, the small pills)
  const MENU = ".menu:not(.m-ghost), .pb-menu:not(.m-ghost), .dl-menu:not(.m-ghost), .account-menu:not(.m-ghost)", closed = new WeakMap();
  const closeMenus = (at, self) => {
    for (const m of document.querySelectorAll(MENU)) {
      const host = m.parentElement, b = host && [...host.querySelectorAll(':scope > button[aria-expanded="true"]')].pop();
      if (!b || m.contains(at) || b.contains(at) || self && host.querySelector(":scope > .scrim") && !at.closest?.('button[aria-haspopup="menu"]')) continue;
      if (m.closest(".np-more, .bar-more, .chip-menu")) { if (!self) window.flacie.dismissOutside?.(at); continue; }
      if (performance.now() - (closed.get(m) || -9999) < 1500) continue;   // (this very menu: pressed already, the server has not answered yet: a second press opened it again)
      closed.set(m, performance.now()); b.click();
    }
  };
  const byKeys = (e) => { const b = e.detail === 0 && e.isTrusted && e.target.closest?.('button[aria-haspopup="menu"]'); if (b) closeMenus(b, false); };
  document.addEventListener("pointerdown", (e) => closeMenus(e.target, true), true);
  document.addEventListener("click", byKeys, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { const b = document.querySelector('.menu:not(.m-ghost, .chip-pop, .bar-menu, .np-more *)')?.parentElement?.querySelector(':scope > button[aria-expanded="true"]'); if (b && !b.parentElement.querySelector(":scope > .scrim")) b.click(); } });
  // a focus mark is for the keyboard (4n6): a menu opened with the mouse or a finger puts the focus in it too, and some browsers drew the ring round its first button
  const how = (by) => { if (document.documentElement.dataset.by !== by) document.documentElement.dataset.by = by; };
  document.addEventListener("pointerdown", () => how("pointer"), true);
  document.addEventListener("keydown", (e) => { if (!["Control", "Shift", "Alt", "Meta"].includes(e.key)) how("keys"); }, true);
  // the page's More card closes itself on Escape while the focus is in it; after a choice in it the focus comes back a trip to the server later, and an Escape in
  // between was lost (25 Dec, the red 1z-playlists): then its own button is pressed
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !e.target?.closest?.(".page-buttons")) document.querySelector(".pb-more > button[aria-expanded=true]")?.click(); });
  // any pop-up or dialog with a "tap outside to close" layer (button.scrim, .modal-scrim: the account menu, More, song menus, pickers) closes with Escape too: the topmost
  // open one, as a tap outside it would (the press-everything test found the account menu stayed open over the page, 3 Dec)
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;   // (even when a box used Escape first: an open pop-up is what the person sees)
    const open = Array.from(document.querySelectorAll("button.scrim, .modal-scrim, .shr-back")).filter(s => s.getClientRects().length > 0);
    if (open.length) open[open.length - 1].click(); else closeInvite();
  });
  // the Invite list (jams, live stations) has no layer behind it: a tap outside or Escape presses its own button again (3v2, 22 Dec: only that button closed it)
  const closeInvite = () => document.querySelector(".inv:has(> .inv-pop) > button[aria-expanded=true]")?.click();
  document.addEventListener("pointerdown", e => { if (!e.target.closest(".inv")) closeInvite(); }, true);
  // a reload keeps the #now-playing in the address but not the player; drop it
  if (location.hash === "#now-playing") history.replaceState(null, "", location.pathname + location.search);
  // ---- mini player (picture in picture): the cover, the title and a few controls in a small window that stays on top when you switch tabs or apps ----
  // Chrome and Edge open a real little page (Document Picture-in-Picture) with buttons; other browsers get a video picture-in-picture of the cover that
  // carries the play / previous / next buttons of Media Session. The sound keeps playing from this tab either way.
  const pip = (() => {
    let cur = { title: "", artist: "", art: "" }, win = null, el = null, vidWin = null, canvas = null, vid = null, img = null, lastDraw = 0, lyrics = null, css = null;
    const ICON = {
      prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
      next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
      play: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    };
    const CSS = "*{box-sizing:border-box}body{margin:0;background:#0d0d12;color:#f2f2f6;font:14px system-ui,-apple-system,Segoe UI,sans-serif;height:100vh;display:flex;flex-direction:column;overflow:hidden}"
      + ".art{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:12px 12px 0}.art img{max-width:100%;max-height:100%;aspect-ratio:1;object-fit:cover;border-radius:12px;box-shadow:0 8px 30px #0008;background:#1b1b24}"
      + ".t{padding:10px 16px 0;text-align:center}.t b{display:block;font-size:15px;overflow-wrap:break-word}.t span{display:block;color:#a8a8b8;font-size:12.5px;margin-top:2px;overflow-wrap:break-word}"   // (wrapped, never cut with "…": owner, 7 Dec)
      + "input[type=range]{width:calc(100% - 32px);margin:10px 16px 0;accent-color:#ff4f7b;height:16px}.c{display:flex;justify-content:center;align-items:center;gap:14px;padding:6px 0 14px}"
      + "button{border:0;background:none;color:#f2f2f6;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;cursor:pointer}button:hover{background:#ffffff1c}"
      + "button.p{background:#f2f2f6;color:#0d0d12;width:52px;height:52px}button.p:hover{background:#fff}";
    const supportedDoc = () => "documentPictureInPicture" in window;
    const supportedVid = () => !!document.pictureInPictureEnabled;
    function paint() {
      if (win && el) window.flaciePip.paint(el, audio, cur);
      if (vidWin) draw();
    }
    function draw() {
      if (!canvas) return;
      const c = canvas.getContext("2d"), W = canvas.width;
      c.fillStyle = "#0d0d12"; c.fillRect(0, 0, W, W);
      if (img && img.complete && img.naturalWidth) { const r = Math.max(W / img.naturalWidth, W / img.naturalHeight); c.drawImage(img, (W - img.naturalWidth * r) / 2, (W - img.naturalHeight * r) / 2, img.naturalWidth * r, img.naturalHeight * r); }
      const g = c.createLinearGradient(0, W * 0.6, 0, W); g.addColorStop(0, "#0d0d1200"); g.addColorStop(1, "#0d0d12ee"); c.fillStyle = g; c.fillRect(0, W * 0.6, W, W * 0.4);
      c.fillStyle = "#f2f2f6"; c.font = "600 30px Archivo,system-ui,sans-serif"; c.textAlign = "left"; c.fillText((cur.title || "").slice(0, 34), 24, W - 62);
      c.fillStyle = "#c4c4d2"; c.font = "22px Archivo,system-ui,sans-serif"; c.fillText((cur.artist || "").slice(0, 44), 24, W - 28);
      if (isFinite(audio.duration) && audio.duration > 0) { c.fillStyle = "#ffffff30"; c.fillRect(0, W - 6, W, 6); c.fillStyle = "#ff4f7b"; c.fillRect(0, W - 6, W * audio.currentTime / audio.duration, 6); }
    }
    // read before it is needed: the window must be asked for in the press itself
    const getCss = () => fetch("/mini-player.css", { credentials: "same-origin" }).then(r => r.ok ? r.text() : CSS).catch(() => CSS).then(t => css = t);
    let pressed = null;
    const told = () => { barRef?.invokeMethodAsync("OnPip", !!(win || vidWin)).catch(() => { }); };
    // F19: the window's content and styles live in flacie-pip.js and mini-player.css
    async function openDoc() {
      const style = css === null ? getCss() : null;
      const w = await window.documentPictureInPicture.requestWindow({ width: 340, height: 520 });
      el = window.flaciePip.build(w, audio, css ?? await style, () => askSkip(-1), () => askSkip(1));
      window.flaciePip.setLyrics(el, lyrics);
      win = w; w.addEventListener("pagehide", () => { win = null; el = null; told(); });
      paint();
    }
    async function openVid() {
      if (!canvas) { canvas = document.createElement("canvas"); canvas.width = canvas.height = 480; vid = document.createElement("video"); vid.muted = true; vid.playsInline = true; vid.srcObject = canvas.captureStream(5); vid.addEventListener("leavepictureinpicture", () => { vidWin = null; told(); }); }
      draw(); await vid.play().catch(() => { });
      vidWin = await vid.requestPictureInPicture();
    }
    function setArt(url) { if (!url) { img = null; return; } img = new Image(); img.onload = () => { paint(); }; img.src = url; }
    ["play", "pause", "timeupdate"].forEach(ev => audio.addEventListener(ev, () => { const n = Date.now(); if (ev !== "timeupdate" || n - lastDraw > 900) { lastDraw = n; if (win || vidWin) paint(); } }));
    return {
      supported: () => supportedDoc() || supportedVid(),
      active: () => !!(win || vidWin),
      meta(title, artist, art) { cur = { title, artist, art }; lyrics = null; if (el) window.flaciePip.setLyrics(el, null); setArt(art); paint(); },
      lyrics(lines) { lyrics = lines; if (el) window.flaciePip.setLyrics(el, lines); paint(); },
      ready() { if (css === null) getCss(); },
      /** The browser asks for it by itself (another tab was opened while music plays): never closes one that is open (4p1). */
      async open() { if (win || vidWin) return true; const on = await this.toggle(); if (on) told(); return on; },
      press() { pressed = this.toggle(); },
      async pressed() { const p = pressed; pressed = null; return p ? await p : this.toggle(); },
      async toggle() {
        if (win) { win.close(); return false; }
        if (vidWin) { try { await document.exitPictureInPicture(); } catch { } return false; }
        try { if (supportedDoc()) await openDoc(); else if (supportedVid()) await openVid(); else return false; return true; } catch { return false; }
      },
    };
  })();
  document.addEventListener("click", (e) => { if (e.target.closest?.("[data-pip-toggle]")) pip.press(); }, true);
  document.addEventListener("pointerover", (e) => { if (e.target.closest?.("[data-pip-toggle]")) pip.ready(); }, { passive: true });
  if ("mediaSession" in navigator) {
    // Chrome can open the mini player by itself when you switch to another tab while music plays
    try { navigator.mediaSession.setActionHandler("enterpictureinpicture", () => { pip.open(); }); } catch { }
  }
  let outside = null, pendingLoad = 0, pendingPlay = false, lastLoadAt = -1e9;
  // Play or Pause pressed while a song of a burst of skips waits to load: kept for when it does. The player is silent during the wait, so Pause was taken
  // for Play and the music went on (22 Dec, found by 1l-ratings)
  const pendingSet = (on) => { if (!pendingLoad) return false; pendingPlay = on; if (!on) bridgeDrop(); send("OnState", on); return true; };
  // Pause pressed just as a song ends: until the server has sent the next one the player is stopped, so Pause was taken for Play and the next song played
  // on (23 Dec, behind a red 1z-viz-no-info). It is kept for the song that comes. True = it was pressed in that gap; pressed again, it plays after all
  let endedAt = 0, stopNext = false;
  const inGap = () => endedAt > 0 && performance.now() - endedAt < 4000;
  const holdNext = () => { if (!inGap()) return false; stopNext = !stopNext; send("OnState", !stopNext); return true; };
  // The space bar or a media key pressed while Next or Previous is still on its way to the server (26 Dec, 3o9): it paused the song being left, and the one
  // that came played on. The Pause button goes through the server behind the skip, so it never had this. Pause is kept for the song that comes
  let skips = 0, skipAt = 0, skipStop = false;
  const skipping = () => skips > 0 && performance.now() - skipAt < 3000;
  const skipAsked = () => { skips = skipping() ? skips + 1 : 1; skipAt = performance.now(); skipStop = false; };
  const keyPlay = (on) => { skipStop = !on; if (leaving) { send("OnState", on); showPlay(); return; } if (on) window.flacie.play(); else { if (!pendingSet(false)) { audio.pause(); send("OnState", false); } } };
  // ---- the press itself acts, here in the page; the server is told after (4u1) ----
  // Play, pause, next and previous went to the server and back first: on a slow line, or with a busy server, the music went on for as long as that took. What the page may
  // do alone is written on the bar (data-here): nothing in a Jam, only pausing on a station that is played together.
  const here = () => document.querySelector(".player[data-here]")?.dataset.here || "", keyOf = (e) => e.target.closest?.("[data-key]");
  // the song is being left: silent from the press on, until the next one comes. Nothing within three seconds (the line went): it plays on
  let leaving = false, leaveTimer = 0, passed = null, leftAt = -9999;
  const left = () => { document.querySelector(".player[data-gone]")?.removeAttribute("data-gone"); leaving = false; clearTimeout(leaveTimer); songSoon(null); };
  // Next and Previous show it as they are pressed: the old song's cover and name dim, and the bar has the next one's name when it is known (its button is drawn anew with the song)
  let soonBack = null, soonTimer = 0;
  const songSoon = (way) => {
    clearTimeout(soonTimer); soonBack?.(); soonBack = null; document.documentElement.classList.toggle("song-soon", !!way); if (!way) return;
    soonTimer = setTimeout(() => songSoon(null), 4000);
    const bar = document.querySelector(".player[data-here=all]"), said = way > 0 && bar?.dataset.pipNext, cut = said ? said.lastIndexOf(" · ") : -1, b = bar?.querySelector(".bar-song .bar-text b"), by = bar?.querySelector(".bar-song .bar-text small"); if (cut < 1 || !b || !by) return;
    // (only the words are changed, not the nodes: they are Blazor's)
    const put = (el, to) => { const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), was = []; for (let n = walk.nextNode(); n; n = walk.nextNode()) { was.push([n, n.nodeValue]); n.nodeValue = was.length === 1 ? to : ""; } return was; };
    const was = [...put(b, said.slice(0, cut)), ...put(by, said.slice(cut + 3))], now = was.map(([n]) => n.nodeValue);
    soonBack = () => was.forEach(([n, v], i) => { if (n.nodeValue === now[i]) n.nodeValue = v; });
  };
  const leave = (next) => {
    if (leaving || pendingLoad || here() !== "all" || audio.paused || !audio.src || lineDown() || (next && !nextFor)) return;   // (nothing comes after it: the server says what happens)
    leaving = true; djHalt(true); audio.pause(); passed?.(); passed = next && !isLive(nextFor) && performance.now() - leftAt > 1500 ? startRead(nextFor) : null; leftAt = performance.now();   // (a song passed over is read no further, and in a row of quick skips none is read ahead)
    leaveTimer = setTimeout(() => { left(); if (!skipStop) audio.play().catch(() => { }); showPlay(); }, 3000);
  };
  // Previous, more than three seconds into a song: the same song from its start
  const restart = () => {
    if (here() !== "all" || leaving || pendingLoad || lineDown() || isLive(audio.src) || !(audio.currentTime > 3)) return false;
    djHalt(true); send("OnRestarted"); window.flacie.seek(0); return true;
  };
  const askSkip = (way) => { if (way < 0 && restart()) return; skipAsked(); leave(way > 0); songSoon(way); send(way > 0 ? "OnNext" : "OnPrev"); };
  // Every Play button wears what the player really does, in the same frame; the server's own icon takes over when it comes (its label says which one it is)
  const showPlay = () => {
    const on = leaving ? !skipStop : pendingLoad ? pendingPlay : !audio.paused;
    for (const b of document.querySelectorAll('[data-key="play"]')) {
      const svg = b.querySelector("svg"), was = b.querySelector("svg > .now"); if (!svg) continue;
      if (here() === "" || b.getAttribute("aria-label") === (on ? "Pause" : "Play")) { was?.remove(); delete b.dataset.now; continue; }
      if (b.dataset.now === (on ? "pause" : "play") && was) continue;
      was?.remove(); const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); g.setAttribute("class", "now"); g.innerHTML = window.flacieIcons?.svg?.[on ? "pause" : "play"] || "";
      if (!g.innerHTML) continue; svg.append(g); b.dataset.now = on ? "pause" : "play";
    }
  };
  new MutationObserver((ms) => { if (ms.some((m) => m.target.dataset.now)) showPlay(); }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["aria-label"] });
  document.addEventListener("click", e => {
    const mine = keyOf(e)?.dataset.key;
    if (e.target.closest?.('.ls-next, .ls-prev, button[aria-label="Next"], button[aria-label="Previous"]')) skipAsked(); else if (mine !== "play" || !here()) { skips = 0; skipStop = false; }
  }, true);
  // before Blazor, which listens on the document: what is done here does not go there as well
  document.documentElement.addEventListener("click", e => {
    // closing Now Playing needs nobody's word (an open sheet over it on a phone closes first, by the server)
    const shut = e.target.closest?.('.np .ls-glass[aria-label="Close Now Playing"]'); if (shut && npRef && !(document.querySelector(".np.panel-open") && window.flacie.sheetMode())) { e.stopPropagation(); window.flacie.npBack(true); return; }
    // a link in Now Playing: the player starts to go in the press, the page comes under it (the history and the rest stay the link's own way)
    const to = e.target.closest?.('.np a[href^="/"]:not([target], [download])'); if (to && npRef && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.defaultPrevented) { const np = to.closest(".np"); try { window.flacieMotion?.npClosing?.(); } catch { } np.classList.add("closing"); setTimeout(() => { if (np.isConnected) { np.classList.remove("closing"); for (const a of np.getAnimations()) a.cancel(); } }, 6000); return; }
    const from = e.target.closest?.(".player .time-restart"); if (from && restart()) { e.stopPropagation(); if (from.firstChild?.nodeType === 3) from.firstChild.nodeValue = "0:00"; return; }
    if (e.target.closest?.(".player .bar-stop") && here() === "all" && !lineDown()) { audio.pause(); const p = document.querySelector(".player"); p.dataset.gone = ""; setTimeout(() => p.removeAttribute("data-gone"), 6000); return; }
    const b = keyOf(e), h = here(), key = b?.dataset.key; if (!b || b.disabled || !h || !audio.src && !pendingLoad || lineDown()) return;
    if (key === "next") { songSoon(1); leave(true); }
    else if (key === "prev") { if (restart()) { skips = 0; e.stopPropagation(); } else { songSoon(-1); leave(false); } }
    else if (key === "play") {
      const on = leaving ? skipStop : pendingLoad ? !pendingPlay : audio.paused; if (on && h !== "all") return;   // (a station is joined again by the server)
      e.stopPropagation(); if (!on) { send("OnPaused"); djHalt(true); }
      if (skipping() && !inGap()) keyPlay(on); else window.flacie.toggle();
      showPlay();
    }
  });
  let ipod = null, touchOs = null;
  // Search's ask-ahead watchers (aheadWatch), one per group of rows
  const aheads = {};
  // The next song's first bytes are read early by the server and kept there (nothing is sent here: 4l1), so a skip starts at once. One prefetch at a time, started only
  // once the current song can play (the song asked for gets the connection and the server first), and replaced, never added to, when the queue moves on.
  // A song the pointer rests on (150 ms, so a sweep across a shelf fetches nothing) or the keyboard reaches: its start is fetched as an early read, which the
  // server keeps, so pressing it starts at once instead of after the server's first byte (3 s from Listen again on the owner's server). Once per song;
  // nothing of it is sent here (4l1), so it costs no data.
  const warmed = new Set(); let warmTimer = 0;
  const warm = (u) => {
    if (!u || warmed.has(u)) return;
    if (warmed.size > 40) warmed.clear();
    warmed.add(u);
    fetch(u + (u.includes("?") ? "&" : "?") + "pre=1&none=1", { credentials: "same-origin", headers: { Range: "bytes=0-1048575" } }).then(r => r.body?.cancel()).catch(() => { });
  };
  const warmFrom = (e) => { if (e.pointerType === "touch") return; const el = e.target?.closest?.("[data-warm]"); clearTimeout(warmTimer); if (el) warmTimer = setTimeout(() => warm(el.dataset.warm), e.type === "focusin" ? 0 : 150); };
  document.addEventListener("pointerover", warmFrom, { passive: true });
  document.addEventListener("focusin", warmFrom);
  // The press itself (4i2, 24 Dec), on any song in a list too: the server starts reading the song while the finger is still down, and sends the page nothing, so it
  // is done on mobile data as well. A finger that starts to scroll reads nothing: it counts after 40 ms on its place, or when it goes up before that.
  let pressing = null;
  const ahead = (u) => { if (!audio.src.endsWith(u) && pre !== u) fetch(u.replace("/stream?", "/stream/ahead?"), { credentials: "same-origin" }).catch(() => { }); };
  const pressEnd = (go) => { const p = pressing; pressing = null; if (p) { clearTimeout(p.timer); if (go) ahead(p.u); } };
  document.addEventListener("pointerdown", (e) => {
    pressEnd(false); if (e.button || !e.isPrimary) return;
    const el = e.target?.closest?.("[data-warm], .track-main"), song = el?.closest("[data-song]")?.dataset.song, u = el?.dataset.warm || (song ? "/stream?p=" + encodeURIComponent(song) : "");
    if (!u.startsWith("/stream?")) return;
    if (e.pointerType === "mouse") return ahead(u);
    pressing = { u, x: e.clientX, y: e.clientY, timer: setTimeout(() => pressEnd(true), 40) };
  }, { passive: true, capture: true });
  document.addEventListener("pointermove", (e) => { if (pressing && Math.hypot(e.clientX - pressing.x, e.clientY - pressing.y) > 8) pressEnd(false); }, { passive: true });
  document.addEventListener("pointerup", () => pressEnd(true), { passive: true, capture: true });
  document.addEventListener("pointercancel", () => pressEnd(false), { passive: true });
  // A service's song (4r7): its row's address comes as soon as its link is found (aheadReady), and as the finger goes down a second player opens it, silent. The tap itself goes
  // to the server and back before the player is told; by then the song's start is on its way, and Chromium gives it to the player too: one trip along the line instead of two, and
  // nothing is read twice. Opened for a press only. Other browsers share nothing between two players, so there it is left.
  const readyRows = new Map(), starts = new Map(), shares = /Chrome\//.test(navigator.userAgent);
  const PLAYS = ".card-open, .open-song, .k-play, .sc-play, .sc-go, .sr-go, .detail-play, .track-main";
  let startsSoon = null;
  const startRead = (u) => {
    if (!shares || starts.has(u) || audio.src.endsWith(u)) return;
    const el = document.createElement("audio"), st = { here: false, then: null }, here = () => { st.here = true; st.then?.(); };
    el.preload = "metadata"; el.muted = true; el.addEventListener("loadedmetadata", here, { once: true }); el.addEventListener("error", here, { once: true });
    starts.set(u, st); el.src = u; window.__flacieStarts = (window.__flacieStarts || 0) + 1;
    const drop = () => { if (starts.get(u) !== st) return; starts.delete(u); clearTimeout(late); el.removeAttribute("src"); el.load(); }, late = setTimeout(drop, 6000);
    return drop;
  };
  // the player opens the song once its start is here (half a second at most): asked for before that, it would go along the line for it once more
  const onceStarted = (u, open) => {
    const st = starts.get(u); if (!st || st.here) return open();
    audio.pause(); audio.removeAttribute("src"); audio.load();
    const mine = pendingLoad = setTimeout(open, 500); st.then = () => { if (pendingLoad === mine) { clearTimeout(mine); open(); } };
  };
  const startEnd = (go) => { const p = startsSoon; startsSoon = null; if (p) { clearTimeout(p.timer); if (go) startRead(p.u); } };
  document.addEventListener("pointerdown", (e) => {
    startEnd(false); if (e.button || !e.isPrimary || !e.target?.closest?.(PLAYS)) return;
    const song = e.target.closest("[data-song]")?.dataset.song, u = readyRows.get(e.target.closest("[data-ahead-key]")?.dataset.aheadKey) || (song?.startsWith("/api/stream?") ? song : "");
    if (!u) return;
    if (e.pointerType === "mouse") return startRead(u);
    startsSoon = { u, x: e.clientX, y: e.clientY, timer: setTimeout(() => startEnd(true), 40) };
  }, { passive: true, capture: true });
  document.addEventListener("pointermove", (e) => { if (startsSoon && Math.hypot(e.clientX - startsSoon.x, e.clientY - startsSoon.y) > 8) startEnd(false); }, { passive: true });
  document.addEventListener("pointerup", () => startEnd(true), { passive: true, capture: true });
  document.addEventListener("pointercancel", () => startEnd(false), { passive: true });
  let pre = null, preTok = 0, preTimer = 0;
  const dropPre = () => { pre = null; };
  const prefetch = (u) => {
    const tok = ++preTok; clearTimeout(preTimer);
    if (!u) { dropPre(); return; }
    if (pre === u) return;
    const go = () => {
      if (tok !== preTok) return;
      preTimer = setTimeout(() => {
        if (tok !== preTok || pre === u) return;
        pre = u; fetch(u + (u.includes("?") ? "&" : "?") + "pre=1&none=1", { credentials: "same-origin" }).then(r => r.body?.cancel()).catch(() => { });   // the server reads only its start, as background work
        window.__flaciePrefetches = (window.__flaciePrefetches || 0) + 1;
      }, 400);
    };
    audio.addEventListener("canplay", go, { once: true });
    if (audio.src && audio.readyState >= 3) go();
  };
  return {
    dustPalette,   // the dust's colours from a cover's accent (2e6), read by the browser checks
    prefetchOpen() { return pre ? 1 : 0; },
    pipSupported() { return pip.supported(); },
    pipActive() { return pip.active(); },
    pipToggle() { return pip.toggle(); },
    pipPressed() { return pip.pressed(); },
    // the current song's synced lyrics for the mini player ([{t: ms, text}]), sent by the player bar while the mini player is open
    pipLyrics(lines) { pip.lyrics(lines); },
    // tap-to-ear: the playing song's source becomes the lossless file at the same moment (offset worked out on the server), an equal-power dip around it.
    // setTimeout, not animation frames: those stop in a hidden tab, which would leave it silent
    swapTo(url, offsetSec, gain) {
      const wasPlaying = !audio.paused;
      const ramp = (down, done) => {
        let i = 0;
        const tick = () => { i++; const x = Math.min(1, i / 5); swapGain = down ? Math.cos(x * Math.PI / 2) : Math.sin(x * Math.PI / 2); applyVol(); if (x < 1) setTimeout(tick, 10); else if (done) done(); };
        tick();
      };
      const go = () => {
        const at = Math.max(0, audio.currentTime + (Number(offsetSec) || 0));
        swapMatch = Math.min(1.41, Math.max(0.71, Number(gain) || 1));
        selfSeek = true;
        audio.src = url;
        audio.addEventListener("loadedmetadata", () => { selfSeek = true; audio.currentTime = at; }, { once: true });
        if (wasPlaying) {
          audio.addEventListener("playing", () => ramp(false), { once: true });
          setTimeout(() => { if (swapGain < 1) { swapGain = 1; applyVol(); } }, 4000);   // never left quiet
          audio.play().catch(() => { swapGain = 1; applyVol(); });
        } else { swapGain = 1; applyVol(); }
      };
      if (wasPlaying) ramp(true, go); else go();
    },
    // live radio: the song on air changes with no new load; the mini player, the lock screen and the tab follow it (owner, 14 Dec: "…": it kept the station's name and a broken picture while Now Playing showed the song)
    nowMeta(title, artist, art) {
      vizArt = art || ""; pip.meta(title, artist, art);
      if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork: art ? [{ src: art, sizes: "500x500", type: "image/jpeg" }] : [] });
      document.title = title ? `${title} · ${artist}` : "FLACie";
    },
    load(ref, url, title, artist, album, art, autoplay, dur, startAt, nextUrl) {
      dotnet = ref;
      if ((stopNext && inGap()) || (skipStop && skipping())) autoplay = false;
      if (skips > 0 && --skips === 0) skipStop = false;
      left();
      endedAt = 0; stopNext = false;
      swapMatch = 1; swapGain = 1;
      vizArt = art || ""; pip.meta(title, artist, art);
      if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album, artwork: art ? [{ src: art, sizes: "500x500", type: "image/jpeg" }] : [] });
      document.title = title ? `${title} · ${artist}` : "FLACie";
      const open = () => {
        pendingLoad = 0;
        livePlayed = false; liveHoldOff(); livePos = 0; liveCame = 0; liveJoined = false; clearTimeout(liveTimer); liveTimer = 0; liveTries = 0;
        liveOff = !pendingPlay; brokeAt = 0;
        if (!pendingPlay) bridgeDrop();
        audio.src = url;
        liveConnectAt = isLive(url) ? performance.now() : 0;
        autoplay = pendingPlay;
        if (autoplay) buffering(true);
        if (startAt > 0) audio.addEventListener("loadedmetadata", () => { selfSeek = true; audio.currentTime = startAt; }, { once: true });
        if (autoplay && isLive(url)) liveHold();
        else if (autoplay) audio.play().catch(() => send("OnState", false)); else { audio.pause(); send("OnState", false); }
      };
      // A burst of skips: songs the user passes over never open a stream. The first load of a burst starts at once (a single play is not
      // delayed); a load that follows another within half a second drops whatever was loading and waits for the next skip: longer than the
      // gap between the skips themselves (150-800 ms). Each skip goes through the server first, so quick taps can reach here 300 ms apart, and a
      // fixed 150 ms wait let every song in such a burst open its stream (10 Dec: 20 skips opened 12 streams).
      pendingPlay = !!autoplay;
      const now = performance.now(), gap = now - lastLoadAt, burst = gap < 500;
      lastLoadAt = now;
      if (pendingLoad) { clearTimeout(pendingLoad); pendingLoad = 0; }
      if (bridge) { if (autoplay && isLive(url) && !bridge.on) bridgeCarry(); else bridgeDrop(); }
      if (burst) { audio.pause(); audio.removeAttribute("src"); audio.load(); pendingLoad = setTimeout(open, Math.min(800, Math.max(150, gap * 1.6))); } else onceStarted(url, open);
      nextFor = nextUrl || "";   // the graphs load their copy of it once this song's copy is in place (syncTwin)
      prefetch(nextUrl);   // after the new source is set (or the old one cleared): "can play" then means this song
    },
    loadsStarted() { return lastLoadAt; },
    // the graphs page's strip of names: the one shown slides to the middle (10 Dec), without moving the page up or down
    centreStrip() {
      const on = document.querySelector(".gs-strip .gtab.on"), strip = on && on.parentElement;
      if (strip) strip.scrollTo({ left: strip.scrollLeft + on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
    // starts the Info tab's live view; false when this browser can't do it
    viz(id, style, rate, cutHz, cutLabel) {
      window.flacie.centreStrip();
      vizCut = cutHz | 0; vizCutLabel = cutLabel || "";
      vizStyle = style; vs = {}; vizMore().then(() => { if (!views[vizStyle]) vizStyle = "curve"; }); vizRate = rate | 0;
      wallOn = false; wallDrop();
      if (!buildGraph(vizRate) || !an) return false;
      if (vizFromBox) { growFrom(document.querySelector(".graph-box.gs .gs-graph"), vizFromBox, 460); vizFromBox = null; }
      if (!vizOn) { vizOn = true; requestAnimationFrame(vizDraw); }
      return true;
    },
    vizStop() { vizOn = wallOn = false; wallDrop(); vizFromBox = null; if (!auraEars.size) closeGraph(); },
    // the wall of every graph; false when this browser can't do it
    vizWall(rate) {
      vizOn = false; vizRate = rate | 0; vizMore();
      if (!buildGraph(vizRate) || !an) return false;
      wallFind();
      if (vizFromBox) { growFrom(document.querySelector('.viz-tile[data-viz="' + vizFromId + '"]'), vizFromBox, 420); vizFromBox = null; }
      if (!wallOn) { wallOn = true; requestAnimationFrame(wallDraw); }
      return true;
    },
    // where the tile pressed is, so the graph can grow out of it; and where the graph is, so it can shrink back into its tile
    vizFrom(tile) { vizFromBox = tile.getBoundingClientRect(); vizFromId = tile.dataset.viz; },
    vizBack(btn) {
      const box = btn.closest(".graph-box"); if (box.classList.contains("full") || document.fullscreenElement === box) window.flacie.graphFull(box);
      const g = box.querySelector(".gs-graph, .bars"), v = box.querySelector("canvas.viz"); vizFromBox = g ? g.getBoundingClientRect() : null;
      vizFromId = v ? Object.keys(views).find(k => v.classList.contains(k)) || "" : "rate";
    },
    // the iPod desk's earbuds: one frame of the same analyser (the graph is built on first use and follows the song); null where it can't run.
    // Called every frame: the same buffer each time, and the silent twin is put back in step twice a second (play, pause and seek do it at once anyway).
    vizFrame() {
      // (opened at the file's own rate when it is known, so the spectrum reaches half of it: 48 kHz for a 96 kHz file)
      // ... unless the music itself goes through Web Audio (the EQ): then always that, whatever the file's rate (4d8, 23 Dec: a hi-res song coming
      // after the EQ was turned on opened a second copy for the meters). Only the Info tab's own graphs, while they are open, keep their full-rate copy
      if (!buildGraph(eqF && !vizOn && !wallOn ? 0 : toneRateHint) || !an) return null;
      // a context opened before any click (a reload in the Desk look) stays suspended: ask again once the song plays, which a click started
      if (!audio.paused) wake(actx);
      const now = performance.now(); if (now - deskSync > 500) { deskSync = now; syncTwin(); }
      if (!deskFrame || deskFrame.freq.length !== an.frequencyBinCount) deskFrame = { freq: new Uint8Array(an.frequencyBinCount), playing: false };
      an.getByteFrequencyData(deskFrame.freq); deskFrame.playing = !audio.paused; deskFrame.rate = actx.sampleRate; deskFrame.fileRate = toneRateHint;
      return deskFrame;
    },
    vizRelease() { if (!vizOn && !auraEars.size) closeGraph(); },
    // the song's own clock, read in the page (the iPod desk's journal times its lyrics with it): [position s, length s, paused], the same array each time
    // where the sound is now, for a Jam to line devices up by: the audio clock moves in steps (up to 170 ms), so it is read just as it steps. In ms, with how
    // long that took; [-1, 0] when no sound is moving just now
    async placeNow() {
      const from = performance.now(), was = audio.currentTime;
      while (!audio.paused && audio.currentTime === was && performance.now() - from < 400) await new Promise((r) => setTimeout(r, 8));
      return audio.paused || audio.seeking || audio.readyState < 3 || audio.currentTime === was ? [-1, 0] : [audio.currentTime * 1000, performance.now() - from];
    },
    clock() { clockOut[0] = audio.currentTime || 0; clockOut[1] = isFinite(audio.duration) ? audio.duration : 0; clockOut[2] = audio.paused; return clockOut; },
    // mobile data (or Data Saver): the graphs' second copy of the song is not fetched without asking. Chrome on Android says so; elsewhere nothing is reported (not metered)
    metered() { const c = navigator.connection; return !!c && (c.saveData === true || c.type === "cellular"); },
    // the output device's own rate: a context made with no rate takes it
    outputRate() { try { if (!AC) return 0; const c = new AC(); const r = c.sampleRate; c.close(); return r; } catch { return 0; } },
    // this browser's distance from UTC in minutes, positive west of Greenwich (so UTC+1 is -60): the DJ's "good morning" follows the listener's clock, not the server's
    utcOffset() { return new Date().getTimezoneOffset(); },
    // what this browser is, for the admin dashboard
    async clientInfo() {
      let who = {};
      try { who = await (await fetch("/api/whoami", { credentials: "same-origin" })).json(); } catch { }
      const ua = navigator.userAgent;
      let browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
      try { if (navigator.brave && await navigator.brave.isBrave()) browser = "Brave"; } catch { }
      const model = (/Android [\d.]+; ([^;)]+)/.exec(ua) || [])[1];
      const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" + (model && model !== "K" ? " (" + model.trim() + ")" : "") : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
      return { ip: who.ip || "", ua, browser, os, screen: `${screen.width}×${screen.height}`, language: navigator.language || "" };
    },
    // the Simple view is one page: a part asked for by name (by the DJ) is scrolled to
    // It stays the goal while the parts above it still fill (the words come in later and pushed it hundreds of px down), until a hand moves the page
    npSection(id) {
      const el = document.querySelector(`.np-s [data-sec="${id}"]`); if (!el) return;
      const go = () => el.scrollIntoView({ block: id === "queue" ? "nearest" : "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm") ? "auto" : "smooth" });
      window.__npPart?.abort(); const on = window.__npPart = new AbortController(), o = { capture: true, passive: true, signal: on.signal };
      let first = true; const seen = new ResizeObserver(() => { if (first) { first = false; return; } go(); });
      for (const part of el.parentElement.children) { if (part === el) break; seen.observe(part); }
      on.signal.addEventListener("abort", () => seen.disconnect());
      for (const t of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(t, () => on.abort(), o);
      setTimeout(() => on.abort(), 3000); go();
    },
    // a tab in the full-screen player starts at its top, not wherever the last tab was scrolled to
    panelTop() {
      const p = document.querySelector(".ls-panel, .np-panel"); if (!p) return;
      // Up next starts with the song playing now (the played songs are at the end since 10 Dec)
      p.scrollTop = 0;
    },
    // is the player laid out as a phone (tabs open a sheet over the cover)?
    sheetMode() { return window.matchMedia("(max-width: 760px), (max-width: 1100px) and (orientation: portrait)").matches; },
    // a song that failed (Jellyfin did not answer, the music stopped) is asked for again when play is pressed: an element in error does not load again by itself
    toggle() {
      if (leaving) { keyPlay(skipStop); return; }
      if (pendingSet(!pendingPlay) || holdNext()) return;
      if (audio.paused) askAgain(); audio.paused ? audio.play().catch(() => {}) : audio.pause();
    },
    play() { if (pendingSet(true)) return; const held = stopNext && inGap(); endedAt = 0; stopNext = false; if (held) { send("OnState", false); return; }   // (repeat one starts the same song again this way)
      askAgain(); audio.play().catch(() => send("OnState", false)); },
    // [words]: for each line [start, end, start, end ...] of its words in ms, or null; none at all for a song timed by the line
    setLyrics(times, words) {
      // when a line's turn comes. A line is lit a hair early: the eye needs it before it is sung. Timed by the word, the page glides up in the
      // quiet before the line (at most 450 ms of it), never while the one above is still being sung
      const on = times.map((t, i) => {
        if (!words || !words[i]) return t - 150;
        const sung = i > 0 ? (words[i - 1] ? words[i - 1].at(-1) : times[i - 1]) : 0;
        return Math.max(t - 450, Math.min(t, sung));
      });
      for (let i = 1; i < on.length; i++) on[i] = Math.max(on[i], on[i - 1]);
      unlight(); lyr = { times, words, on, cur: -2 };
    },
    clearLyrics() { unlight(); lyr = null; },
    // keeps the line being sung in the middle of the lyrics panel, scrolling only that panel (never the page behind it)
    scrollLyric() {
      const el = document.querySelector("#lyrics .cur");
      if (el) centreLyric(el, "smooth");
    },
    // the full-screen player is a history entry, so the browser's Back button closes it
    // the arrows in a shelf heading scroll the row below it, a page at a time
    scrollRow(btn, dir) { const row = btn.closest(".shelf")?.querySelector(".row-scroll"); if (row) row.scrollBy({ left: dir * row.clientWidth * 0.85, behavior: "smooth" }); },
    // a row of tabs wider than the screen starts with the page's own tab in sight (Genres and Charts stood past the edge, 3s1)
    ownTab(row) { const on = row?.querySelector('[aria-selected="true"]'); if (on && row.scrollWidth > row.clientWidth) { const a = on.getBoundingClientRect(), b = row.getBoundingClientRect(); row.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2; } },
    // the arrows on a shelf's covers (3u2): at the middle of the first cover, and only the ways there is more row to see
    shelfArrows(shelf) {
      const ar = shelf?.querySelector(":scope > .arrows"), row = ar?.previousElementSibling; if (!row) return;
      const card = row.querySelector(".cover, .radio-cover, .mood-tile") || row.firstElementChild; if (!card) return;
      const c = card.getBoundingClientRect(), s = shelf.getBoundingClientRect(), left = row.scrollLeft, most = row.scrollWidth - row.clientWidth;
      ar.style.top = Math.round(c.top - s.top + c.height / 2) + "px";
      ar.firstElementChild.disabled = left < 8; ar.lastElementChild.disabled = left > most - 8;
    },
    // the phone player: a sideways swipe moves between Lyrics, the cover, Info and Up next (never skips the song)
    paneSwipe(el, ref) {
      if (!el || el._swipe) return; el._swipe = true;
      let x0 = null, y0 = 0;
      // over a graph a swipe goes to the next graph, not the next page, also when it starts on the seek line under it: there only the thumb, or a tap, seeks (4s3, 4s4)
      const step = d => el.querySelector(".graph-box.gs .gs-step." + (d < 0 ? "next" : "prev"))?.click();
      let seek = null, grab = false, sx = 0, box = null;
      const seekTo = (x, done) => { const r = seek.getBoundingClientRect(), give = window.flacieGive; if (done) give.home(seek); else give.pull(seek, give.at(give.past(x, box.left, box.right)));
        const v = Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * seek.max); seek.value = v; seek.dispatchEvent(new Event(done ? "change" : "input", { bubbles: true })); };
      el.addEventListener("pointerdown", e => {
        const line = e.pointerType === "mouse" || !el.querySelector(".graph-box.gs") || !matchMedia("(hover: none) and (pointer: coarse)").matches ? null : e.target.closest(".ls-side-seek");
        seek = line && !e.target.closest("button") ? line.querySelector("input") : null; if (!seek) return;
        const r = box = seek.getBoundingClientRect(); sx = e.clientX; grab = Math.abs(e.clientX - (r.left + r.width * seek.value / seek.max)) <= 28;
        line.setPointerCapture?.(e.pointerId);
      });
      el.addEventListener("pointermove", e => { if (seek && grab) seekTo(e.clientX, false); });
      el.addEventListener("pointerup", e => { if (!seek) return; const dx = e.clientX - sx; if (grab || Math.abs(dx) < 10) seekTo(e.clientX, true); else if (Math.abs(dx) > 40) step(dx); seek = null; x0 = null; });
      el.addEventListener("pointercancel", () => { if (seek) window.flacieGive.home(seek); seek = null; });
      let graph = false;
      el.addEventListener("pointerdown", e => { graph = !!e.target.closest(".graph-box.gs"); x0 = (e.pointerType === "mouse" || e.target.closest("input[type=range],button.play,.seek")) ? null : e.clientX; y0 = e.clientY; });
      el.addEventListener("pointerup", e => {
        if (x0 === null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
        if (!matchMedia("(max-width: 1024px) and (orientation: portrait)").matches) return;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) graph ? step(dx) : ref.invokeMethodAsync("PaneSwipe", dx < 0 ? 1 : -1);
      });
      el.addEventListener("pointercancel", () => { x0 = null; });
    },
    // Living Sleeve: the full-screen player's two colours, read from the cover once per cover (a 24 px copy, so it costs nothing). The main colour is the
    // most vivid one in the picture, lifted until dark text on it is easy to read (the play button); the second is the next most common hue, for the other field.
    // Design I's seek bar: the song's own loudness as bars (from /api/wave, worked out once), the played part in the cover's colour, starting at 12 o'clock
    // and going clockwise. Two shapes, whichever is on screen: on a phone a RING round the play button (bars hanging in from its outer edge); on a PC a FRAME
    // round the cover (bars standing out from a rounded square just outside the picture). The shape stays still; only the played part moves.
    // A press or drag on the bars seeks: the range input in the ring gets the value (input while dragging, change on release).
    // Redrawn four times a second while the player is open and the tab is shown, and at once when the size changes or while dragging.
    coverBreathes(on) { breathing = !!on; try { localStorage.setItem('flacie.vizCover', on ? '1' : '0'); } catch { } },
    npWave(cv, url, box, fcv, fbox) {
        flacie.npWaveStop();
        if (!cv) return;
        const np = cv.closest('.ls, .np'), input = box?.querySelector('input[type=range]');
        let shape = null, last = 0, on = '#e8774f', onAt = -1e9, ctWas = -1, ctAt = 0, lastPlayed = -1, lastKey = '', drag = null;
        const got = (a) => { if (cv.isConnected && Array.isArray(a) && a.length) { shape = a; lastPlayed = -1; npWaveWake(); } };
        if (url) { waveNow = url; const known = waveCache.get(url); if (known) got(known); else flacie.npWaveGet(url).then(got); }
        // a loudly mastered song barely changes level, so its bars are stretched between its own quiet and loud parts (the 3rd and 97th percentiles):
        // the shape always shows where it builds and drops, instead of a ring of equal bars
        let lo = 0, hi = 255, spanFor = null;
        const span = () => { if (spanFor === shape) return; spanFor = shape; const v = [...shape].sort((x, y) => x - y); lo = v[Math.floor(v.length * .03)]; hi = Math.max(lo + 1, v[Math.floor(v.length * .97)]); };
        // the frame is a loop: the last bar stands beside the first at 12 o'clock, so the bars either side of that seam (about 6% each) ease towards the height
        // where the two ends meet, and a loud ending never jumps to a quiet start (the Android app does the same, WaveBars.blendSeam)
        let seamFor = null, seamN = 0, seamH = null;
        const levelAt = (i, n) => {
            if (seamFor !== shape || seamN !== n) {
                seamFor = shape; seamN = n; const h = Array.from({ length: n }, (_, k) => rawLevel(k, n));
                const k = Math.max(3, Math.floor(n * .06)), meet = (h[0] + h[n - 1]) / 2; seamH = h.slice();
                for (let j = 0; j < k && n >= 8; j++) { const w = .5 * (1 + Math.cos(Math.PI * j / k)); seamH[j] = h[j] + (meet - h[j]) * w; seamH[n - 1 - j] = h[n - 1 - j] + (meet - h[n - 1 - j]) * w; }
            }
            return seamH[i];
        };
        const rawLevel = (i, n) => { if (!shape) return .4; span(); const a = Math.floor(i / n * shape.length), b = Math.max(a + 1, Math.floor((i + 1) / n * shape.length)); let m = 0; for (let k = a; k < b; k++) m = Math.max(m, shape[k]); return .12 + .88 * Math.min(1, Math.max(0, (m - lo) / (hi - lo))); };
        // the frame's geometry, in CSS pixels: the cover's square (side S, corner r) grown by a gap; walk(t) gives the point and outward normal at a fraction t of the way round
        const frameGeo = () => {
            const W = fcv.clientWidth, F = parseFloat(getComputedStyle(fbox).getPropertyValue('--frame')) || 40, S = W - 2 * F, gap = 8, a = S / 2 + gap, rr = 26 + gap, side = 2 * a - 2 * rr, arc = Math.PI / 2 * rr;
            const P = 4 * side + 4 * arc;
            const walk = (t) => {
                let d = ((t % 1) + 1) % 1 * P;
                const segs = [[side / 2, (u) => [u, -a, 0, -1]],
                    [arc, (u) => { const q = -Math.PI / 2 + u / rr; return [a - rr + rr * Math.cos(q), -a + rr + rr * Math.sin(q), Math.cos(q), Math.sin(q)]; }],
                    [side, (u) => [a, -a + rr + u, 1, 0]],
                    [arc, (u) => { const q = u / rr; return [a - rr + rr * Math.cos(q), a - rr + rr * Math.sin(q), Math.cos(q), Math.sin(q)]; }],
                    [side, (u) => [a - rr - u, a, 0, 1]],
                    [arc, (u) => { const q = Math.PI / 2 + u / rr; return [-a + rr + rr * Math.cos(q), a - rr + rr * Math.sin(q), Math.cos(q), Math.sin(q)]; }],
                    [side, (u) => [-a, a - rr - u, -1, 0]],
                    [arc, (u) => { const q = Math.PI + u / rr; return [-a + rr + rr * Math.cos(q), -a + rr + rr * Math.sin(q), Math.cos(q), Math.sin(q)]; }],
                    [side / 2, (u) => [-a + rr + u, -a, 0, -1]]];
                for (const [len, f] of segs) { if (d <= len) return f(d); d -= len; }
                return [0, -a, 0, -1];
            };
            return { W, F, S, a, P, walk, L: F - gap - 4 };
        };
        const ringFrac = (e) => { const r = box.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; const d = Math.hypot(x, y) / (r.width / 2); return d < .55 || d > 1.05 ? null : ((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1; };
        const frameFrac = (e) => {
            const r = fcv.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, G = frameGeo();
            if (Math.max(Math.abs(x), Math.abs(y)) < G.S / 2) return null;   // on the picture itself: that is play / pause
            let best = 0, bd = 1e9; for (let i = 0; i < 400; i++) { const [px, py] = G.walk(i / 400), dd = (px - x) ** 2 + (py - y) ** 2; if (dd < bd) { bd = dd; best = i / 400; } }
            return best;
        };
        const put = (f, type) => { if (!input) return; drag = f; input.value = String(Math.round(f * Number(input.max || 1))); input.dispatchEvent(new Event(type, { bubbles: true })); lastPlayed = -1; npWaveWake(); };
        const hook = (el, frac, bars) => {
            if (!el || el.dataset.ring) return; el.dataset.ring = '1'; let ends = null, wide = 0; const give = window.flacieGive;
            el.addEventListener('pointerdown', e => { if (e.target.closest('button') || e.button > 0) return; const f = frac(e); if (f === null) return; el.setPointerCapture(e.pointerId); ends = give.ends(f); wide = el.clientWidth * 3; put(f, 'input'); e.preventDefault(); });
            el.addEventListener('pointermove', e => { if (drag !== null && el.hasPointerCapture(e.pointerId)) { const f = frac(e); if (f !== null) { const g = ends(f); give.pull(bars, give.at(g.over * wide, 6)); put(g.f, 'input'); } } });
            el.addEventListener('pointerup', e => { if (drag === null) return; const f = frac(e); put(f === null ? drag : ends(f).f, 'change'); drag = null; give.home(bars); });
            el.addEventListener('pointercancel', () => { drag = null; give.home(bars); });
        };
        hook(box, ringFrac, cv); if (fcv && fbox) hook(fbox, frameFrac, fcv);
        const size = (c, dpr) => { const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return [w, h]; };
        // the place Listen carried the song on from (data-mark on the ring and the frame): three full-height gold bars
        const marked = (el, i, n) => { const m = parseFloat(el?.dataset.mark); return m >= 0 && Math.abs(i - Math.min(n - 1, Math.floor(m * n))) <= 1; };
        const drawRing = (played, on, dpr) => {
            const [w, h] = size(cv, dpr), g = cv.getContext('2d'); if (!w || !h) return;
            const R = Math.min(w, h) / 2, n = 80, bw = Math.max(2 * dpr, R * .048), maxL = R * .27, minL = R * .05;
            g.clearRect(0, 0, w, h); g.save(); g.translate(w / 2, h / 2);
            for (let i = 0; i < n; i++) {
                const mk = marked(box, i, n), part = mk ? 0 : Math.min(1, Math.max(0, played * n - i)), L = mk ? maxL : Math.max(minL, levelAt(i, n) * maxL);
                g.fillStyle = mk ? '#ffc94d' : part >= 1 ? on : 'rgba(244,239,230,.25)';
                g.beginPath(); g.roundRect(-bw / 2, -R, bw, L, bw / 2); g.fill();
                // the bar being played lights up bit by bit, so the ring moves on smoothly instead of a whole bar at a time (3e8)
                if (part > 0 && part < 1) { g.globalAlpha = part; g.fillStyle = on; g.beginPath(); g.roundRect(-bw / 2, -R, bw, L, bw / 2); g.fill(); g.globalAlpha = 1; }
                g.rotate(2 * Math.PI / n);
            }
            g.restore();
        };
        const drawFrame = (played, on, dpr) => {
            const [w, h] = size(fcv, dpr), g = fcv.getContext('2d'); if (!w || !h) return;
            const G = frameGeo(), bw = 3, n = Math.max(60, Math.round(G.P / (bw * 3.4)));   // (owner, 10 Dec: the ring was busy: fewer bars with more air between them, the unplayed part quieter)
            g.clearRect(0, 0, w, h); g.save(); g.scale(dpr, dpr); g.translate(G.W / 2, G.W / 2); g.lineCap = 'round'; g.lineWidth = bw;
            for (let i = 0; i < n; i++) {
                const mk = marked(fbox, i, n), [x, y, nx, ny] = G.walk((i + .5) / n), L = mk ? G.L : Math.max(4.5, levelAt(i, n) * G.L);   // (at least 4.5, so a silent song's bars are short dashes: from 1.5 to L - 1.5 a bar of 3 would be a zero-length line, which draws nothing)
                const part = mk ? 0 : Math.min(1, Math.max(0, played * n - i));
                g.strokeStyle = mk ? '#ffc94d' : part >= 1 ? on : 'rgba(244,239,230,.13)';
                g.beginPath(); g.moveTo(x + nx * 1.5, y + ny * 1.5); g.lineTo(x + nx * (L - 1.5), y + ny * (L - 1.5)); g.stroke();
                // the bar being played lights up bit by bit (3e8, owner: "…")
                if (part > 0 && part < 1) { g.globalAlpha = part; g.strokeStyle = on; g.stroke(); g.globalAlpha = 1; }
            }
            g.restore();
        };
        // the big cover breathes (4j4, 24 Dec): a slow swell, deeper where the song is loud (the same loudness the bars show, so no sound is read for it). Ten steps a
        // second, and the browser moves it between them; still while paused, with less motion asked for, and with the switch under the visualisers off
        const cover = np?.querySelector('.ls-cover'); let breathAt = 0, breathT = 0, breathWas = -1;
        const breathe = (now, played) => {
            if (!cover || now - breathAt < 100) return;
            const dt = Math.min(.2, (now - breathAt) / 1000); breathAt = now;
            const on = !flacie.clock()[2] && breathing && !np.classList.contains('still') && !np.hasAttribute('data-calm') && !lessMotion.matches && cover.offsetParent;
            let v = 0;
            if (on) { breathT += dt; const n = 200, x = Math.min(n - 1, played * n), a = Math.floor(x), l = levelAt(a, n) + (levelAt(Math.min(n - 1, a + 1), n) - levelAt(a, n)) * (x - a); v = (.5 - .5 * Math.cos(breathT * 2 * Math.PI / 3.6)) * (.008 + .016 * Math.min(1, Math.max(0, l))); } else breathT = 0;
            if (Math.abs(v - breathWas) < .0002) return; breathWas = v; cover.style.setProperty('--np-breath', v.toFixed(4));
        };
        // a paused song's ring stands still: then it only looks again four times a second (its mark), and at once when something about it changes (it asked for 60 frames
        // a second for as long as the player was open, each reading the page's layout, 4t4)
        const draw = (now) => {
            npWaveRaf = 0; look(now);
            if (!document.hidden && drag === null && lastPlayed >= 0 && breathWas <= 0 && flacie.clock()[2]) npWaveT = setTimeout(npWaveWake, 250);
            else npWaveRaf = requestAnimationFrame(draw);
        };
        const look = (now) => {
            const frame = !!(fcv && fcv.offsetParent), key = (frame ? 'f' : 'r') + (frame ? fcv.clientWidth : cv.clientWidth) + '|' + ((frame ? fbox : box)?.dataset.mark ?? '');
            // every frame while the song moves (3e8: at most four a second looked like 2 fps); a paused song draws nothing new
            if (document.hidden) return; last = now;
            // the audio clock moves in steps (about six a second): between them the time runs on from the last step, so the bars move every frame (3e8)
            const c = flacie.clock();
            if (c[0] !== ctWas || c[2]) { ctWas = c[0]; ctAt = now; }
            const t = c[2] ? c[0] : c[0] + Math.min(.5, (now - ctAt) / 1000);
            const long = c[1] || (input && audio.src && !isLive(audio.src) && Number(input.max) > 1 ? Number(input.max) : 0);   // (a song sent without its length: the page knows it, and the ring stood dark at 4:30 of 5:29; 4u3)
            const played = drag ?? (long > 0 ? Math.min(1, t / long) : 0), dpr = devicePixelRatio || 1;
            if (key !== lastKey) { lastKey = key; lastPlayed = -1; }
            breathe(now, played);
            if (played === lastPlayed && lastPlayed >= 0) return; lastPlayed = played;
            // (the cover's colour is read twice a second, not on every frame: reading it makes the page work out its styles)
            if (now - onAt > 500) { onAt = now; on = getComputedStyle(np).getPropertyValue('--np-accent').trim() || '#e8774f'; }
            if (frame) drawFrame(played, on, dpr); else if (cv.offsetParent) drawRing(played, on, dpr);
        };
        npWaveWake = () => { clearTimeout(npWaveT); npWaveT = 0; npWaveRaf ||= requestAnimationFrame(draw); };
        const wake = npWaveWake, sizes = new ResizeObserver(wake); sizes.observe(cv); if (fcv) sizes.observe(fcv);
        for (const e of ["play", "seeking"]) audio.addEventListener(e, wake);
        npWaveOff = () => { sizes.disconnect(); for (const e of ["play", "seeking"]) audio.removeEventListener(e, wake); };
        wake();
    },
    // nobody has sent this song's shape yet: this browser reads the whole file once (quietly: not a play, behind the song being listened to), decodes it,
    // measures how loud each of 200 slices is (RMS, which follows the ear better than peaks) and sends the bars to the server, which keeps them for
    // everyone. Skipped on mobile data and for files over 200 MB; one at a time.
    npWaveMake(url) {
        // one at a time: the next one waits for the one being worked out (each reads a whole file)
        const run = waveChain.then(() => flacie.npWaveMakeNow(url));
        waveChain = run.catch(() => null);
        return run;
    },
    // a song's shape, from this page's memory, else the server, else worked out here; kept for the songs about to play
    npWaveGet(url) {
        waveNow = url;
        if (waveCache.has(url)) return Promise.resolve(waveCache.get(url));
        let p = waveAsking.get(url);
        if (!p) {
            // a shape the server only estimated (X-Wave: rough, from the FLAC frames) is shown at once; a browser that can decode the song works out the exact one
            // in the background and sends it, so the next person gets that
            // At first only a shape the server has already (known=1, quick). A new one costs a read of the whole file, there and often here too, so it is
            // asked for once the song has stood for a moment and nothing is being pressed (the presses are ahead of the songs the server sends back): a burst of skips had every song it passed read whole (23 Dec, 1g-burst)
            const kept = (r) => r.status === 200 ? r : null;
            p = fetch(url + '&known=1', { credentials: 'same-origin' }).then(kept).catch(() => null)
                .then(async (r) => { if (r) return r; do await new Promise((ok) => setTimeout(ok, 600)); while (waveNow === url && performance.now() - pressAt < 600); return waveNow === url ? fetch(url, { credentials: 'same-origin' }) : null; }).then(r => {
                if (!r) return null;
                if (r.ok && r.headers.get('X-Wave') === 'rough' && !flacie.metered()) flacie.npWaveMake(url).then(a => { if (Array.isArray(a) && a.length) waveCache.set(url, a); });
                return r.ok ? r.json() : r.status === 404 ? flacie.npWaveMake(url) : null;
            }).catch(() => null)
                .then(a => { waveAsking.delete(url); if (Array.isArray(a) && a.length) { waveCache.set(url, a); while (waveCache.size > 12) waveCache.delete(waveCache.keys().next().value); } return a; });
            waveAsking.set(url, p);
        }
        return p;
    },
    // while a song plays: the next songs' shapes the server already has are fetched, so each is drawn the moment it starts. Not on mobile data. They are never
    // worked out here in advance (that reads a whole file each): the song someone picks would wait behind them, and a song from Listen again showed no ring.
    npWavePrefetch(paths) {
        if (flacie.metered() || !Array.isArray(paths)) return;
        paths.reduce((chain, p) => chain.then(() => {
            const url = '/api/wave?p=' + encodeURIComponent(p);
            if (waveCache.has(url)) return null;
            return fetch(url + '&known=1', { credentials: 'same-origin' }).then(r => r.status === 200 ? r.json() : null).then(a => { if (Array.isArray(a) && a.length) waveCache.set(url, a); }).catch(() => null);
        }), Promise.resolve());
    },
    /** The path of the song whose shape the player is drawing (for the tests). */
    npWaveFor() { try { return new URL(waveNow, location.href).searchParams.get('p') ?? ''; } catch { return ''; } },
    async npWaveMakeNow(url) {
        if (flacie.metered() || npWaveBusy) return null;
        npWaveBusy = true;
        // owner, 9 Nov: "…". This read is a whole second copy of a song (often 50-150 MB of FLAC), so it waits until the song
        // being heard has 30 s (or the rest of it) in hand, gives up after two minutes of waiting, and lets go at once if the song starts buffering
        const ahead = () => {
            try {
                if (!audio.src || audio.paused) return true;
                if (audio.readyState < 3) return false;
                const t = audio.currentTime, want = Math.min(isFinite(audio.duration) ? audio.duration : Infinity, t + 30) - 0.5;
                for (let i = 0; i < audio.buffered.length; i++) if (audio.buffered.start(i) <= t + 0.5 && audio.buffered.end(i) >= want) return true;
                return false;
            } catch { return false; }
        };
        const stop = new AbortController();
        const stalled = () => stop.abort();
        try {
            for (let waited = 0; !ahead(); waited += 1000) { if (waited >= 120000) return null; await new Promise(r => setTimeout(r, 1000)); }
            audio.addEventListener('waiting', stalled); audio.addEventListener('stalled', stalled);
            const p = new URL(url, location.href).searchParams.get('p');
            const r = await fetch('/stream?wave=1&p=' + encodeURIComponent(p), { credentials: 'same-origin', signal: stop.signal });
            if (!r.ok || Number(r.headers.get('Content-Length') || 0) > 200e6) return null;
            const buf = await r.arrayBuffer();
            const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 22050);
            const audioBuf = await ctx.decodeAudioData(buf);
            const d = audioBuf.getChannelData(0), n = 200, rms = new Array(n).fill(0), step = Math.max(1, Math.floor(d.length / n / 2000));
            for (let b = 0; b < n; b++) {
                const from = Math.floor(d.length * b / n), to = Math.max(from + 1, Math.floor(d.length * (b + 1) / n));
                let sum = 0, cnt = 0; for (let i = from; i < to; i += step) { sum += d[i] * d[i]; cnt++; }
                rms[b] = Math.sqrt(sum / Math.max(1, cnt));
            }
            const max = Math.max(...rms) || 1, bars = rms.map(v => Math.round(255 * v / max));
            fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bars) }).catch(() => { });
            return bars;
        } catch { return null; } finally { npWaveBusy = false; audio.removeEventListener('waiting', stalled); audio.removeEventListener('stalled', stalled); }
    },
    npWaveStop() { cancelAnimationFrame(npWaveRaf); clearTimeout(npWaveT); npWaveRaf = npWaveT = 0; npWaveWake = () => { }; npWaveOff?.(); npWaveOff = null; },
    // design I: the whole app wears the colours of the song playing (the menu's highlight, buttons, chips): the cover's colours on the page itself
    appAccent(url) {
        flacie.npAccent(document.documentElement, url);
    },
    // the floating bar's edge as one path from the top middle, clockwise round its corners (PlayerBar's .bar-ring): redrawn when the bar's size changes
    barRing(bar) {
      if (!bar || bar._ring) return;
      const draw = () => {
        const w = bar.clientWidth, h = bar.clientHeight, i = 1.5, r = Math.min(parseFloat(getComputedStyle(bar).borderTopLeftRadius) || 20, h / 2) - i;
        const d = `M${w / 2} ${i}H${w - i - r}A${r} ${r} 0 0 1 ${w - i} ${i + r}V${h - i - r}A${r} ${r} 0 0 1 ${w - i - r} ${h - i}H${i + r}A${r} ${r} 0 0 1 ${i} ${h - i - r}V${i + r}A${r} ${r} 0 0 1 ${i + r} ${i}Z`;
        bar.querySelectorAll('.bar-ring path').forEach((p) => p.setAttribute('d', d));
      };
      bar._ring = new ResizeObserver(draw); bar._ring.observe(bar); draw();
    },
    // One song = one accent everywhere (owner, 11 Dec: the bar was orange while Now Playing was blue for the same song). Each cover is read once
    // and the result shared by every element showing it (the page, the bar, Now Playing, the mini player). A read that fails (the cover still
    // being fetched) keeps the colours already showing and tries again, instead of painting the orange default for good; a slow read of an
    // earlier cover never paints over the one showing now.
    npAccent(el, url) {
        if (!el) return;
        if (flacie.metered()) el.dataset.calm = '';
        el._accUrl = url || null;
        if (!url) { accentPaint(el, null); return; }
        const known = accentKnown.get(url);
        if (known) { accentPaint(el, known); return; }
        accentWaiting.add(el);
        accentRead(url, 0);
    },
    // The cover's main colour, a second one and the one behind everything, as three { h, s } (s 0: a plain neutral). The colour most of the cover is wins, helped
    // by how strong it is, so a small bright speck doesn't beat it (a black and green cover once got orange buttons). Hues are averaged round
    // the colour wheel (reds either side of 0° used to average into cyan). Deep colours count too: a very dark green cover used to find
    // nothing and keep the last song's colour. A cover with no real colour (black and white, greys) gets a neutral, not an invented hue.
    coverColours(d) {
        const BINS = 24, bins = Array.from({ length: BINS }, () => ({ w: 0, x: 0, y: 0, s: 0, n: 0 }));
        let all = 0, coloured = 0;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            all++;
            const [h, s, l] = flacie.hsl(d[i], d[i + 1], d[i + 2]);
            // near black, near white and greys have no colour of their own (s of a very dark pixel is unreliable, so its chroma is checked too)
            const chroma = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
            if (l < .03 || l > .96 || s < .15 || chroma < .07) continue;
            coloured++;
            const w = (.15 + s) * (.15 + s) * (.5 + .5 * Math.min(1, l / .3)), b = bins[Math.floor(h / (360 / BINS)) % BINS], a = h * Math.PI / 180;
            b.w += w; b.x += Math.cos(a) * w; b.y += Math.sin(a) * w; b.s += s; b.n++;
        }
        // a colour family: a bin with its two neighbours (a hue split across a bin edge stays one colour)
        const family = (k) => [k - 1, k, k + 1].map((j) => bins[(j + BINS) % BINS]).reduce((o, b) => ({ w: o.w + b.w, x: o.x + b.x, y: o.y + b.y, s: o.s + b.s, n: o.n + b.n }), { w: 0, x: 0, y: 0, s: 0, n: 0 });
        const hueOf = (f) => (Math.atan2(f.y, f.x) * 180 / Math.PI + 360) % 360;
        const neutral = { h: 0, s: 0 };
        if (!all || coloured / all < .04) return [neutral, neutral, neutral];
        const fams = bins.map((_, k) => family(k)).map((f) => ({ h: hueOf(f), s: Math.max(.3, Math.min(.85, f.s / Math.max(1, f.n))), w: f.w })).sort((p, q) => q.w - p.w);
        const one = fams[0];
        const far = (p) => Math.min(Math.abs(p.h - one.h), 360 - Math.abs(p.h - one.h)) >= 45;
        const next = fams.find((p) => p.w > one.w * .15 && far(p));
        // what the page and its menus stand on: the second colour only when the cover really has plenty of it (at least half as much as the first), so a
        // red cover with a speck of green is red all over, not red buttons on green (owner, 15 Dec)
        const back = next && next.w >= one.w * .5 ? next : one;
        return [{ h: one.h, s: one.s, lead: one.w / bins.reduce((t, b) => t + b.w, 0) }, next ? { h: next.h, s: next.s } : { h: one.h, s: one.s }, { h: back.h, s: back.s }];
    },
    /**
     * Every colour a cover has, for the player's background (10 Dec): up to six colour families, the biggest first, each at least 28° round the
     * colour wheel from the others and at least 3% of the coloured part of the cover, each at its own lightness (kept between dim and bright
     * so a glow reads on the dark page). A cover with fewer colours repeats them at other lightnesses, so six glows never all look the same;
     * a cover with no colour at all gives soft greys. Returns six "rgb(...)" strings.
     */
    coverPalette(d) {
        const BINS = 36, bins = Array.from({ length: BINS }, () => ({ w: 0, x: 0, y: 0, s: 0, l: 0, n: 0 }));
        let coloured = 0, all = 0, grey = 0;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 128) continue;
            all++;
            const [h, s, l] = flacie.hsl(d[i], d[i + 1], d[i + 2]);
            const chroma = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
            if (chroma < .1 || l < .06 || l > .95) { grey += l; continue; }
            coloured++;
            const w = (.2 + s) * (.4 + Math.min(1, l / .35)), b = bins[Math.floor(h / (360 / BINS)) % BINS], a = h * Math.PI / 180;
            b.w += w; b.x += Math.cos(a) * w; b.y += Math.sin(a) * w; b.s += s; b.l += l; b.n++;
        }
        const out = [];
        const add = (h, s, l) => { const [r, g, b] = flacie.rgbOf(h / 360, s, l); out.push(`rgb(${r}, ${g}, ${b})`); };
        if (!all || coloured / all < .04) {
            const gl = all ? Math.min(.6, Math.max(.3, grey / Math.max(1, all - coloured))) : .4;
            [gl, gl + .12, gl - .08, gl + .2, gl - .14, gl + .05].forEach((l) => add(0, 0, Math.max(.2, Math.min(.75, l))));
            return out;
        }
        const fams = bins.map((_, k) => [k - 1, k, k + 1].map((j) => bins[(j + BINS) % BINS]).reduce((o, b) => ({ w: o.w + b.w, x: o.x + b.x, y: o.y + b.y, s: o.s + b.s, l: o.l + b.l, n: o.n + b.n }), { w: 0, x: 0, y: 0, s: 0, l: 0, n: 0 }))
            .filter((f) => f.n > 0).map((f) => ({ h: (Math.atan2(f.y, f.x) * 180 / Math.PI + 360) % 360, s: f.s / f.n, l: f.l / f.n, w: f.w, n: f.n }))
            .sort((p, q) => q.w - p.w);
        const picked = [];
        for (const f of fams) {
            if (picked.length >= 6) break;
            if (f.n < coloured * .03 && picked.length > 0) continue;
            if (picked.some((p) => Math.min(Math.abs(p.h - f.h), 360 - Math.abs(p.h - f.h)) < 28)) continue;
            picked.push(f);
        }
        const tone = (f, dl) => add(f.h, Math.max(.35, Math.min(.9, f.s)), Math.max(.32, Math.min(.68, f.l + dl)));
        picked.forEach((f) => tone(f, 0));
        for (let k = 0; out.length < 6; k++) tone(picked[k % picked.length], k % 2 ? -.14 : .14);
        return out;
    },
    hsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn;
        if (!dd) return [0, 0, l];
        const s = dd / (1 - Math.abs(2 * l - 1));
        const h = mx === r ? ((g - b) / dd + 6) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
        return [h * 60, s, l];
    },
    rgbOf(h, s, l) {
        const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
        return [f(0), f(8), f(4)];
    },
    /**
     * The Lyrics page's background (every other page of the player stands still, 3h3a, 23 Dec): five big soft glows in the cover's colours
     * (CSS: .ls-aura i, drifting on the GPU). This only makes them swell a little with the music's lows and highs, read beside the playing song
     * (listen, below: the song itself is never touched): two CSS numbers on [el]'s .ls-aura, 12 times a second at most, nothing while paused, hidden,
     * on battery saver (data-calm) or with reduced motion. Without the graph no script runs at all. (A canvas here crashed Chrome's page after
     * a few Now Playing opens: 10 Dec.) Returns { stop() }.
     */
    aura(el) {
      const box = el && el.querySelector(":scope > .ls-aura"); if (!box) return { stop() { } };
      const root = el.closest(".ls") || el;
      const calm = matchMedia("(prefers-reduced-motion: reduce)");
      let timer = 0, lo = 0, mid = 0, hi = 0, peak = 0, buf = null;
      // the lyrics page is a visualiser (10 Dec): with it open while the music plays, the glows follow the music. What they read is never the playing
      // song itself (4j8, 24 Dec: it was moved into a sound graph the first time Lyrics opened, a click in the sound): the graph that is there when the EQ
      // is on, else the silent copy the Visualisers read. Only once the page has had a click (sticky activation), and never on mobile data, where that
      // copy would be a second download: there, on an iPhone and in browsers that can't tell, the glows keep their slow drift.
      let synced = 0, deafTo = false;
      const ahead = () => { const b = audio.buffered, t = audio.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + .1 && b.end(i) >= t) return b.end(i) - t >= 8 || b.end(i) >= audio.duration - 1; return false; };
      const listen = () => {
        if (!root.classList.contains("lyrics-tab") || audio.paused || !navigator.userActivation?.hasBeenActive) return;
        if (eqF) { wake(toneCtx); return; }
        if (deafTo || flacie.metered() || !isFinite(audio.duration)) return;   // (a live station's copy would be a second line to it)
        if (!an && !ahead()) return;   // on a slow line the song comes first: its copy waits until enough of the song itself is here
        auraEars.add(box);
        if (!an && !buildGraph(toneRateHint)) { deafTo = true; auraEars.delete(box); return; }
        const now = performance.now(); if (now - synced > 500) { synced = now; wake(actx); syncTwin(); }
      };
      const deaf = () => { if (auraEars.delete(box) && !auraEars.size && !vizOn && !wallOn && actx !== toneCtx) closeGraph(); };
      // the cover breathes with the kick (--np-kick on the player; the finished look, 10 Dec night): set by the page-wide glows only
      const breath = el.matches(".ls-fields");
      let kicked = false;
      const quiet = () => { if (kicked) { root.style.setProperty("--np-kick", "0"); kicked = false; } };
      const tick = () => {
        if (!box.isConnected) { stop(); return; }
        if (document.hidden || root.classList.contains("still") || root.hasAttribute("data-calm") || calm.matches || box.clientWidth === 0) { quiet(); return; }
        listen();
        // the song's own analyser (the EQ) or the silent copy's. The Visualisers' page is calm (owner, 10 Dec 21:10): nothing moves there
        const src = root.classList.contains("viz-tab") ? null : eqAn ? (toneCtx.state === "running" ? eqAn : null) : an && actx?.state === "running" ? an : null;
        if (!src) { quiet(); return; }
        if (!buf || buf.length !== src.frequencyBinCount) buf = new Uint8Array(src.frequencyBinCount);
        src.getByteFrequencyData(buf);
        const n = buf.length, avg = (a, b) => { let x = 0; for (let i = a; i < b; i++) x += buf[i]; return x / Math.max(1, b - a) / 255; };
        const l = avg(1, Math.max(2, n >> 6)), m = avg(n >> 6, n >> 4), h = avg(n >> 4, n >> 2);
        lo += (l - lo) * .45; mid += (m - mid) * .35; hi += (h - hi) * .35;
        peak = Math.max(peak * .86, l > lo * 1.12 ? l : 0);   // a kick: the lows jumping above their own average, fading out
        const st = box.style;
        st.setProperty("--aura-lo", lo.toFixed(2)); st.setProperty("--aura-mid", mid.toFixed(2)); st.setProperty("--aura-hi", hi.toFixed(2)); st.setProperty("--aura-kick", peak.toFixed(2));
        if (breath && breathing) { root.style.setProperty("--np-kick", peak.toFixed(2)); kicked = true; } else if (breath) quiet();
      };
      // no timer behind a page that stands still: it runs only while Lyrics is up and playing (a phone's closed sheet, and the ground hidden there, count as not)
      const sync = () => {
        const on = root.classList.contains("lyrics-tab") && !root.classList.contains("still") && (breath ? box.clientWidth > 0 : root.classList.contains("panel-open"));
        if (on && !timer) timer = setInterval(tick, 84); else if (!on && timer) { clearInterval(timer); timer = 0; quiet(); deaf(); }
      };
      const seen = new MutationObserver(sync), stop = () => { clearInterval(timer); timer = 0; deaf(); seen.disconnect(); removeEventListener("resize", sync); };
      seen.observe(root, { attributes: true, attributeFilter: ["class"] }); addEventListener("resize", sync); sync();
      return { stop };
    },
    npOpen(ref) {
      npRef = ref; document.body.classList.add("np-open");
      // a station's name slides between the top buttons when it is too long for the room there (4t3); only the top row is watched
      npMq?.stop(); const topRow = document.querySelector(".np .ls-top"); npMq = topRow ? marquee(topRow, ".np-live-mq") : null;
      // the "swipe for Lyrics" tip: the first three times the player opens in this browser, until OK
      try { const n = +(localStorage.getItem("flacie.playerTips") || 0); if (n < 3) { localStorage.setItem("flacie.playerTips", n + 1); const tip = document.getElementById("ls-tip"); if (tip) tip.hidden = false; } } catch { }
      if (!npPushed) { history.pushState({ np: 1 }, "", location.pathname + location.search + "#now-playing"); npPushed = true; }
    },
    playerTipDone() { try { localStorage.setItem("flacie.playerTips", 3); } catch { } const tip = document.getElementById("ls-tip"); if (tip) tip.hidden = true; },
    // a link inside the full-screen player: drop the player's #now-playing history entry (history.back), then go, so Back from the new page returns to the page under the player
    // car mode keeps the screen awake while it is open (the browser's wake lock; it is dropped when the tab is hidden, so it is taken again when the tab comes back)
    async carWake(on) {
      const w = flacie._carWake || (flacie._carWake = { lock: null, on: false, back: () => { if (w.on && document.visibilityState === "visible") flacie.carWake(true); } });
      w.on = on;
      if (on) {
        document.removeEventListener("visibilitychange", w.back); document.addEventListener("visibilitychange", w.back);
        try { if (navigator.wakeLock && !w.lock) { w.lock = await navigator.wakeLock.request("screen"); w.lock.addEventListener("release", () => { w.lock = null; }); } } catch { }
      } else {
        document.removeEventListener("visibilitychange", w.back);
        try { if (w.lock) await w.lock.release(); } catch { } w.lock = null;
      }
      return !!w.lock;
    },
    // the DJ was asked for something in Now Playing's More menu: the menu is opened and that line pressed, as a finger would
    async npMenu(word) {
        const seen = (e) => e && e.getClientRects().length > 0;
        const find = async (look) => { for (let i = 0; i < 40; i++) { const e = look(); if (e) return e; await new Promise((r) => setTimeout(r, 50)); } return null; };
        const item = () => [...document.querySelectorAll('.np .np-more [role="menuitem"]')].find((e) => seen(e) && e.textContent.trim().startsWith(word));
        if (!item()) (await find(() => [...document.querySelectorAll('.np .ls-more-btn')].find(seen)))?.click();
        // the player's own rows and the song's rarer ones are a step further in (4m9)
        const step = item() ? null : await find(() => item() || [...document.querySelectorAll(word === "Equaliser" ? ".np .sm-place" : ".np .sm-last")].find(seen));
        if (step && !item()) step.click();
        const line = await find(item);
        if (!line) return;
        if (line.getAttribute('aria-expanded') !== 'true') line.click();
        setTimeout(() => line.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
    },
    npGo(url) {
      const go = () => window.Blazor ? Blazor.navigateTo(url) : (location.href = url);
      if (!npPushed) { go(); return; }
      // the player slides away first, then the page changes (owner, 12 Nov: Settings from the player "…": the two used to run
      // on top of each other); at most 450 ms, then the page changes anyway
      const after = () => {
        window.removeEventListener("popstate", after);
        const t0 = performance.now();
        const wait = () => { if (!document.querySelector(".np") || performance.now() - t0 > 450) go(); else requestAnimationFrame(wait); };
        requestAnimationFrame(wait);
      };
      window.addEventListener("popstate", after);
      npStep();
    },
    // [button]: the player's own Close was pressed, so it closes, a menu still open or fading over it along with it (Escape closes the menu first)
    npBack(button) { if (npPushed) npStep(button); else npClosed(); },
    // Settings' search box: keeps the groups (.set) whose text has every typed word, hides the rest, and says so when none does
    settingsFind(q) {
      const words = (q || "").toLowerCase().split(/\s+/).filter(Boolean);
      const all = (els) => { const t = els.map((e) => e.textContent).join(" ").toLowerCase(); return words.every((w) => t.includes(w)); };
      // each group's settings: a row is one; a small heading and what follows it, up to the next row or heading, is one
      const secs = [...document.querySelectorAll("section.set")].map((sec) => {
        const head = sec.querySelector(":scope > .set-head h2"), sets = []; let open = null;
        for (const el of sec.children) {
          if (el.classList.contains("set-head")) continue;
          if (el.matches(".switch-row, .set-row, .form, .dj-level")) { sets.push([el]); open = null; }
          else if (el.tagName === "H3") sets.push(open = [el]);
          else if (open) open.push(el); else sets.push([el]);
        }
        return { sec, sets, whole: !!head && all([head]) };
      });
      const one = words.length > 0 && secs.some((s) => s.whole || s.sets.some(all));   // words that only meet across a group: that group stays whole, as before
      let shown = 0;
      for (const { sec, sets, whole } of secs) {
        const hits = one && !whole ? sets.filter(all) : sets, hit = one ? whole || hits.length > 0 : all([sec]);
        sec.hidden = !hit; if (hit) shown++;
        for (const set of sets) for (const el of set) el.classList.toggle("find-off", one && !hits.includes(set));
      }
      document.querySelector(".set-find")?.previousElementSibling?.classList.toggle("find-off", words.length > 0);   // the list of groups: what was found comes first
      const none = document.querySelector(".set-none"); if (none) none.hidden = shown > 0;
    },
    // Share on a detail page: the device's share sheet ("shared"), else the link copied ("copied"); "" when neither worked, "cancelled" when the person closed the sheet
    async shareLink(title, link) {
      const url = link || location.href;
      if (navigator.share) { try { await navigator.share({ title, url }); return "shared"; } catch (e) { if (e && e.name === "AbortError") return "cancelled"; } }
      try { await navigator.clipboard.writeText(url); return "copied"; } catch { return ""; }
    },
    // the reload after the server comes back: the song is there again at the second it had reached, paused (4j6, 24 Dec: it began to play by itself).
    // [playing]: only for a page put back while the server was there all along (autoRecover), whose music never stopped
    recoverReload(playing, at) {
      try { sessionStorage.setItem("flacie.recover", JSON.stringify({ playing: !!playing, t: +at || 0, cut: !playing && !!audio.src && (cutOff || !audio.paused) })); } catch { }
      if (playing) { liveQuiet(); if (liveQuietAt) try { sessionStorage.setItem("flacie.quiet", JSON.stringify({ at: Date.now() - (performance.now() - liveQuietAt), of: liveQuietOf, pos: liveQuietPos })); } catch { } }
      location.reload();
    },
    // read once, after that reload (PlayerState.RestoreAsync)
    takeRecover() {
      try { const v = sessionStorage.getItem("flacie.recover"); sessionStorage.removeItem("flacie.recover"); return v; } catch { return null; }
    },
    // when Blazor gives up on the live connection ("rejected": the server was restarted and has forgotten this page; "failed": it could not be reached in time),
    // wait for the server to answer again and reload, instead of leaving a stuck "Can't reach FLACie" toast
    autoRecover() {
      let polling = false;
      // [still]: the server has answered all the time, so this is no restart: the music goes on. After a restart it never does (4j6)
      const poll = async (still) => {
        try { const r = await fetch("/healthz", { cache: "no-store" }); if (r.ok) { window.flacie.recoverReload(still === true && !audio.paused, audio.currentTime); return; } } catch { }
        // every 2 to 3.5 s, at random, so the tabs and phones that lost the server together do not all knock in the same instant when it comes back
        setTimeout(poll, 2000 + Math.random() * 1500);
      };
      const check = () => {
        const m = document.getElementById("components-reconnect-modal");
        if (!m || polling) return;
        if (m.classList.contains("components-reconnect-rejected") || m.classList.contains("components-reconnect-failed")) { polling = true; poll(); }
      };
      const m = document.getElementById("components-reconnect-modal");
      if (m) new MutationObserver(check).observe(m, { attributes: true, attributeFilter: ["class"] });
      document.addEventListener("components-reconnect-state-changed", check);
      // an error ended the page's live connection: the sound played on and no button did anything until a reload (owner, 17 Dec, 2b0). The page is put back
      // by itself, the music on from the same place; not over and over, if the page can't be drawn at all
      const dead = document.getElementById("blazor-error-ui");
      if (dead) new MutationObserver(() => {
        if (dead.style.display !== "block" || polling) return;
        // told to the server first, so the next one can be read there: which page, and how long it had been open
        try { navigator.sendBeacon("/api/diag", new Blob([JSON.stringify({ events: [{ at: Date.now(), kind: "page-died", text: location.pathname + " after " + Math.round(performance.now() / 1000) + " s" }] })], { type: "application/json" })); } catch { }
        let times = []; try { times = JSON.parse(sessionStorage.getItem("flacie.died") || "[]").filter(t => Date.now() - t < 120000); } catch { }
        if (times.length >= 3) return;
        try { sessionStorage.setItem("flacie.died", JSON.stringify([...times, Date.now()])); } catch { }
        polling = true; poll(true);
      }).observe(dead, { attributes: true, attributeFilter: ["style"] });
    },
    // iPod mode: fit the device to the window, focus it for the keys, and run the wheel: a drag around the ring becomes degrees (sent a few times a second; the page turns them into
    // list rows), a tap is a zone (MENU, next, previous, play/pause, the middle button), a press held on next/previous seeks and held on MENU goes home, and a flick coasts on.
    ipodInit(stage, device, wheel, ref, cfg, fitEl) {
      window.flacie.ipodDispose();
      // the device is zoomed to fill the free area (the window less the panel); the zoom sits on a wrapper the page never re-renders, so a change of model or look cannot wipe it
      const fit = () => {
        const w = +device.dataset.w || 300, h = +device.dataset.h || 500;
        let s = Math.max(0.3, Math.min((stage.clientWidth - 24) / w, (stage.clientHeight - 24) / h, 3));
        // a black-and-white screen (data-px: how big one of its pixels is at zoom 1) is crisp when each of its pixels is a whole number of the display's: a size a
        // little smaller is taken for that, where one is near, and the screen starts on a whole pixel
        const px = +device.dataset.px * (devicePixelRatio || 1), n = Math.floor(px * s + 0.001), whole = px > 0 && n > 0 && n / px >= s * 0.88;
        if (whole) s = n / px;
        fitEl.style.zoom = String(s); fitEl.style.position = "relative"; fitEl.style.left = fitEl.style.top = "0";
        const lcd = whole && device.querySelector(".ipod-lcd");
        if (lcd) { const r = lcd.getBoundingClientRect(), d = devicePixelRatio || 1, off = v => (Math.round(v * d) / d - v) / s; fitEl.style.left = off(r.left) + "px"; fitEl.style.top = off(r.top) + "px"; }
      };
      fit(); addEventListener("resize", fit); stage.focus();
      const ro = new ResizeObserver(fit); ro.observe(stage);
      const mo = new MutationObserver(fit); mo.observe(device, { attributes: true, attributeFilter: ["data-w", "data-h", "data-px"] });
      const cleanup = { ro, mo, mq: marquee(stage) };
      // the keys the device uses are the device's alone: a focused button must not also click on Enter or Space, and the page-wide shortcuts (Space, arrows) must not act as well
      const keys = e => { if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) e.preventDefault(); };
      stage.addEventListener("keydown", keys);
      if (!wheel) { ipod = { fit, wheel: null, stage, keys, ...cleanup }; return innerWidth >= 860; }   // touch models: no wheel, the screen is the FLACie player
      const st = ipod = { ...cleanup, fit, wheel, stage, keys, cfg: cfg || { deg: 34 }, last: null, acc: 0, moved: 0, rotating: false, zone: null, held: false, timer: null, hold: null, samples: [], coast: 0, ctx: null };
      const box = () => onScreen(wheel);
      // a device lying turned (the Desk look tilts it a few degrees): its own angle, from the CSS rotate of the wheel and what holds it. The box on screen is then
      // bigger than the wheel (by |cos| + |sin|), and the zones turn with the device; read at each press (the look can change between presses)
      const ang = e => { const r = box(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI - (st.tilt || 0); };
      const zoneOf = e => {
        const tilt = st.tilt = tiltOf(wheel), t = tilt * Math.PI / 180;
        const r = box(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy), R = r.width / 2 / (Math.abs(Math.cos(t)) + Math.abs(Math.sin(t)));
        if (d > R) return null;
        if (d < R * 0.36) return "center";
        let a = Math.atan2(dy, dx) * 180 / Math.PI - tilt; if (a < -180) a += 360; if (a >= 180) a -= 360;
        return a >= -135 && a < -45 ? "menu" : a >= -45 && a < 45 ? "next" : a >= 45 && a < 135 ? "play" : "prev";
      };
      const flush = () => { if (st.acc !== 0) { const d = st.acc; st.acc = 0; const v = Math.abs(speed()); ref.invokeMethodAsync("Turned", d, v).catch(() => { }); } };
      const speed = () => {
        const s = st.samples; if (s.length < 2) return 0;
        const a = s[0], b = s[s.length - 1], dt = b.t - a.t; return dt > 0 ? (b.a - a.a) * 1000 / dt : 0;
      };
      // the 3rd generation's wheel only scrolls (and its middle selects): its MENU, previous, next and play/pause are the row of buttons above it, so a tap
      // on its ring is no button (read at each press: the model can change while the wheel stays)
      const ringless = () => device.dataset.controls === "row";
      // a press held on next/previous seeks (again and again while held), held on MENU goes home: the ring's zones and the 3rd generation's buttons alike
      const holdLater = () => {
        st.hold = setTimeout(() => {
          if (st.rotating || st.last === null || (!st.key && st.zone !== "center" && ringless())) return;
          if (st.zone === "next" || st.zone === "prev") { st.held = true; const go = () => { if (st.last === null) return; ref.invokeMethodAsync("Hold", st.zone).catch(() => { }); st.hold = setTimeout(go, 130); }; go(); }
          else if (st.zone === "menu" || st.zone === "center") { st.held = true; ref.invokeMethodAsync("Hold", st.zone).catch(() => { }); }
        }, 500);
      };
      const down = e => {
        const z = zoneOf(e); if (!z) return;
        st.coast && cancelAnimationFrame(st.coast); st.coast = 0;
        st.zone = z; st.key = null; st.last = ang(e); st.moved = 0; st.slop = 0; st.rotating = false; st.held = false; st.samples = [{ t: performance.now(), a: 0 }]; st.total = 0;
        st.timer = setInterval(flush, 30);
        wheel.classList.add("turning");
        holdLater();
      };
      // a button of its own (the 3rd generation's row, data-zone="menu" etc.): pressed like that zone of the ring, never turned. Listened for on the device,
      // as the row comes and goes with the model while the device stays
      const keyDown = e => {
        const k = e.target.closest && e.target.closest("[data-zone]"); if (!k || !device.contains(k) || (e.pointerType === "mouse" && e.button !== 0)) return;
        e.preventDefault();
        st.coast && cancelAnimationFrame(st.coast); st.coast = 0;
        st.zone = k.dataset.zone; st.key = k; st.last = 0; st.moved = 0; st.slop = 0; st.rotating = false; st.held = false; st.samples = []; st.total = 0;
        k.classList.add("down");
        holdLater();
      };
      const move = e => {
        if (st.last === null || st.key) return;
        let d = ang(e) - st.last; st.last = ang(e);
        if (d > 180) d -= 360; if (d < -180) d += 360;
        st.moved += Math.abs(d); st.slop = (st.slop || 0) + d;
        if (st.zone !== "center" && st.moved > 8 && !st.rotating) { st.rotating = true; d = st.slop; }   // the first few degrees are not lost
        if (!st.rotating) return;
        st.total += d; st.acc += d;
        const s = st.samples; s.push({ t: performance.now(), a: st.total }); while (s.length > 2 && s[s.length - 1].t - s[0].t > 100) s.shift();
      };
      const up = () => {
        if (st.last === null) return; st.last = null; clearInterval(st.timer); clearTimeout(st.hold); wheel.classList.remove("turning");
        const key = st.key; if (key) { key.classList.remove("down"); st.key = null; }
        const v = speed(), zone = st.zone, rotating = st.rotating, held = st.held; flush();
        if (!rotating && !held && (key || zone === "center" || !ringless())) ref.invokeMethodAsync("Zone", zone).catch(() => { });
        if (rotating && Math.abs(v) >= 300) {
          // the coast of a flick: slows down exponentially (350 ms), at most 40 rows in all, ends at a hair above standstill; a touch stops it
          let w = v, t0 = performance.now(), sent = 0; const limit = 40 * (st.cfg.deg || 34);
          const step = t => {
            const dt = Math.min(100, t - t0); t0 = t; w *= Math.exp(-dt / 350);
            const d = w * dt / 1000; sent += Math.abs(d);
            if (Math.abs(w) < 45 || sent > limit) { st.coast = 0; ref.invokeMethodAsync("Released").catch(() => { }); return; }
            ref.invokeMethodAsync("Turned", d, Math.abs(w)).catch(() => { });
            st.coast = requestAnimationFrame(step);
          };
          st.coast = requestAnimationFrame(step);
        } else ref.invokeMethodAsync("Released").catch(() => { });
      };
      st.down = down; st.move = move; st.up = up; st.keyDown = keyDown; st.device = device;
      wheel.addEventListener("pointerdown", down); device.addEventListener("pointerdown", keyDown); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
      return innerWidth >= 860;
    },
    ipodConfig(cfg) { if (ipod) ipod.cfg = cfg; },
    ipodFit() { if (ipod) ipod.fit(); },
    // the clicker: a short tick from the page (Web Audio), a press a little lower; the phone buzzes where it can
    ipodTick(kind, sound, vol, haptic) {
      try {
        if (haptic && navigator.vibrate) navigator.vibrate(kind === "press" ? 8 : 3);
        if (!sound) return;
        const ctx = ipod && (ipod.ctx || (ipod.ctx = new (window.AudioContext || window.webkitAudioContext)())); if (!ctx) return;
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime, level = [0.04, 0.1, 0.22][vol] ?? 0.1;
        o.type = "square"; o.frequency.value = kind === "press" ? 900 : 1900;
        g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.035);
      } catch { }
    },
    ipodBox(el) { const r = onScreen(el); return [r.left, r.top, r.width, r.height]; },
    ipodClock() { return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); },
    // room for the panel beside the stage (what ipodInit answers for the iPod; the other scenes ask this)
    wideScreen() { return innerWidth >= 860; },
    /** Mega Bass (the Discman scene): about +9 dB more on the bass band (on top of the EQ's own). Returns whether it is on. */
    bass(on) {
      on = !!on;
      if (on && !toneGraph()) return false;
      mega = on; toneApply(); return mega;
    },
    /** Whether Mega Bass is on (as asked: the gain follows a moment later). */
    megaOn() { return !!mega; },
    /** The bass band's gain now, in dB (0 while the music has never gone through the EQ). */
    bassLevel() { return eqF ? eqF[0].gain.value : 0; },
    /** The EQ (the iPod desk's preamp): five bands, -12..+12 dB each, kept for next time. The music goes through Web Audio only once a band is moved off
     *  flat (an element once routed cannot be taken back; flat is then 0 dB everywhere, nothing changes). Returns the bands as set. */
    eq(bands) {
      const b = EQ_HZ.map((_, i) => Math.max(-12, Math.min(12, Math.round(Number(bands && bands[i]) || 0))));
      if (b.some((g) => g) && !toneGraph()) return eqGains.slice();
      eqGains = b; toneApply(); eqSave(); return eqGains.slice();
    },
    eqGet() { return eqGains.slice(); },
    /** The band centres, in Hz. */
    eqBands() { return EQ_HZ.slice(); },
    /** The preamp's BASS and TREBLE knobs: the outer two bands. Returns [bass, treble] as set. */
    tone(low, high) { const b = eqGains.slice(); b[0] = Number(low) || 0; b[4] = Number(high) || 0; const r = this.eq(b); return [r[0], r[4]]; },
    toneGet() { return [eqGains[0], eqGains[4]]; },
    /** The bands' gains now, in dB: { low, high, bands }. */
    toneLevel() { const g = eqF ? eqF.map((f) => f.gain.value) : [0, 0, 0, 0, 0]; return { low: g[0], high: g[4], bands: g }; },
    /** The file's own sample rate, when known: the EQ's graph is opened at it (made later, it is not resampled on its way through). */
    toneRate(hz) { toneRateHint = Number(hz) || 0; },
    /** What the visualisers read: "playback" (the music itself, through the EQ: one download), "twin" (a silent second copy), "station" (a station's own sound), or "" (nothing open). */
    vizSource() { return actx && actx === toneCtx ? "playback" : twin ? "twin" : liveSound ? "station" : ""; },
    /** The meter the preamp shows ("vu", "spec" or "eq"), kept for next time. */
    meter(m) {
      if (m === "vu" || m === "spec" || m === "eq") { try { localStorage.setItem("flacie.meter", m); } catch { } return m; }
      try { const v = localStorage.getItem("flacie.meter"); return v === "spec" || v === "eq" ? v : "vu"; } catch { return "vu"; }
    },
    /** The same scrolling for other screens (the listening scenes' displays): the lines matching sel under root. Returns { stop() }. */
    marqueeIn(root, sel) { return marquee(root, sel); },
    async ipodBattery() { try { const b = await navigator.getBattery(); return [Math.round(b.level * 100), b.charging]; } catch { return [100, false]; } },
    // a text box the server never rewrites while it is being typed in (see TextBox.razor): the browser debounces and tells the server once
    textBox(el, ref, value, ms) {
      if (!el) return;
      let t = null; const send = () => { clearTimeout(t); t = null; ref.invokeMethodAsync("OnText", el.value).catch(() => { }); };
      const input = () => { clearTimeout(t); t = setTimeout(send, ms); };
      // letters typed before the page went live (carried over from the server-drawn box, see textBoxCarry) or while this call was on its way are the person's: kept and told to the server
      const typed = (el._tbCarried || document.activeElement === el) && el.value !== value;
      el._tbCarried = false;
      if (typed) setTimeout(input, 0); else el.value = value;
      const key = e => { if (e.key === "Enter" && t !== null) send(); };
      const search = () => send();   // the x of a search box
      el.addEventListener("input", input); el.addEventListener("keydown", key); el.addEventListener("search", search);
      el._tb = { input, key, search, flush: () => { if (t !== null) send(); } };
    },
    textBoxSet(el, value) { if (el && document.activeElement !== el && el.value !== value) el.value = value; },
    textBoxOff(el) { if (el && el._tb) { el.removeEventListener("input", el._tb.input); el.removeEventListener("keydown", el._tb.key); el.removeEventListener("search", el._tb.search); el._tb = null; } },
    ipodDate() { return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }); },
    // the touch iPods' scrolling: a mouse can drag a list like a finger does (touch screens scroll by themselves); a drag is not a tap; the end of a long list asks for more rows.
    // A quick sideways swipe (a finger or a mouse, at least 40 points of the screen, mostly sideways) is told to the system (Swipe: +1 to the left, -1 to the right),
    // which pages the nanos' home screens and goes back; a swipe is not a tap either. Quick by the finger's own clock (timeStamp), not by when a busy device got round to it (23 Dec)
    iosInit(root, ref) {
      window.flacie.iosDispose();
      let sc = null, x0 = 0, y0 = 0, top0 = 0, dragged = false, k = 1, t = 0, sw = null;
      const down = e => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        // the screen's own points per screen pixel (the fit's zoom and the screen's scale), and the way the device lies (a drag is measured along it)
        t = tiltOf(root) * Math.PI / 180;
        sw = { x: e.clientX, y: e.clientY, at: e.timeStamp, s: (onScreen(root).width / (root.offsetWidth || 1)) / (Math.abs(Math.cos(t)) + Math.abs(Math.sin(t))) || 1 };
        if (e.pointerType !== "mouse") return;
        sc = e.target.closest(".ios-scroll"); if (!sc) return;
        k = zoomOf(root) || 1;
        x0 = e.clientX; y0 = e.clientY; top0 = sc.scrollTop; dragged = false;
      };
      const move = e => { if (!sc) return; const dy = -(e.clientX - x0) * Math.sin(t) + (e.clientY - y0) * Math.cos(t); if (!dragged && Math.abs(dy) > 5) dragged = true; if (dragged) sc.scrollTop = top0 - dy / k; };
      const up = e => {
        if (sw && e && e.clientX !== undefined && ref) {
          const ddx = e.clientX - sw.x, ddy = e.clientY - sw.y, dx = (ddx * Math.cos(t) + ddy * Math.sin(t)) / sw.s, dy = (-ddx * Math.sin(t) + ddy * Math.cos(t)) / sw.s;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && e.timeStamp - sw.at < 900) { dragged = true; ref.invokeMethodAsync("Swipe", dx < 0 ? 1 : -1).catch(() => { }); }
        }
        sw = null; sc = null; setTimeout(() => { dragged = false; }, 0);
      };
      const click = e => { if (dragged) { e.stopPropagation(); e.preventDefault(); } };
      root.addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); root.addEventListener("click", click, true);
      touchOs = { root, down, move, up, click, io: null };
    },
    /** An endless list (search's SoundCloud results, 10 Dec): [ref].More() when [el] (the list's last line) comes within a screen of view, once per call. */
    nearEnd(el, ref) {
      if (!el) return;
      if (el._ne) el._ne.disconnect();
      el._ne = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { el._ne.disconnect(); el._ne = null; ref.invokeMethodAsync("More").catch(() => { }); } }, { rootMargin: "800px" });
      el._ne.observe(el);
    },
    /** A long song list (TrackList, 3y8): [el] stands for the rows not drawn yet. Near the screen, [ref].More(rows) asks for as many as it takes to fill it. */
    restOfList(el, ref) {
      const list = el?.parentElement, first = list?.firstElementChild; if (!first || first === el) return;
      const row = (el.getBoundingClientRect().top - first.getBoundingClientRect().top) / (list.children.length - 1);
      if (row > 20) list.style.setProperty("--row", row.toFixed(2) + "px");
      if (list._rest) list._rest.disconnect();
      const io = list._rest = new IntersectionObserver(es => {
        if (!es.some(e => e.isIntersecting)) return;
        io.disconnect(); if (el.isConnected) ref.invokeMethodAsync("More", Math.ceil((innerHeight + 1600 - el.getBoundingClientRect().top) / Math.max(20, row))).catch(() => { });
      }, { rootMargin: "1200px" });
      io.observe(el);
    },
    iosMore(el, ref) {
      if (!touchOs || !el) return;
      if (touchOs.io) touchOs.io.disconnect();
      touchOs.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { touchOs.io.disconnect(); ref.invokeMethodAsync("More").catch(() => { }); } }, { rootMargin: "300px" });
      touchOs.io.observe(el);
    },
    // a jump to a letter: the row at [index] comes to the top of the list; the rows before it are asked for ([ref].Earlier()) as the top comes near (Safari does not hold the place by itself)
    iosTo(list, index) { const row = list && list.querySelectorAll(".ios-row")[index]; if (row) list.scrollTop = row.offsetTop - list.offsetTop; },
    /** How far down [el] a press at [y] is, 0 to 1 (-1: not there). */
    iosDown(el, y) { const r = el && onScreen(el); return r?.height ? Math.min(1, Math.max(0, (y - r.top) / r.height)) : -1; },
    /** How far along the bar [id] a press at [x] is, 0 to 1 (-1: not there). */
    iosAcross(id, x) { const e = touchOs?.root.querySelector(`[data-testid="${id}"]`), r = e && onScreen(e); return r?.width ? Math.min(1, Math.max(0, (x - r.left) / r.width)) : -1; },
    iosUp(el, ref) {
      if (!touchOs || !el) return;
      if (touchOs.up1) touchOs.up1.disconnect();
      const io = touchOs.up1 = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); const l = el.parentElement, h = l.scrollHeight; ref.invokeMethodAsync("Earlier").then(() => requestAnimationFrame(() => { if (!CSS.supports("overflow-anchor", "auto")) l.scrollTop += l.scrollHeight - h; })).catch(() => { }); } }, { root: el.parentElement, rootMargin: "300px 0px 0px 0px" });
      io.observe(el);
    },
    iosDispose() {
      if (!touchOs) return;
      if (touchOs.up1) touchOs.up1.disconnect();
      touchOs.root.removeEventListener("pointerdown", touchOs.down); removeEventListener("pointermove", touchOs.move); removeEventListener("pointerup", touchOs.up); touchOs.root.removeEventListener("click", touchOs.click, true);
      if (touchOs.io) touchOs.io.disconnect(); touchOs = null;
    },
    ipodDispose() {
      if (!ipod) return;
      try { ipod.ro && ipod.ro.disconnect(); ipod.mo && ipod.mo.disconnect(); ipod.mq && ipod.mq.stop(); } catch { }
      removeEventListener("resize", ipod.fit); if (ipod.wheel) ipod.wheel.removeEventListener("pointerdown", ipod.down); if (ipod.device) ipod.device.removeEventListener("pointerdown", ipod.keyDown); ipod.stage.removeEventListener("keydown", ipod.keys);
      removeEventListener("pointermove", ipod.move); removeEventListener("pointerup", ipod.up); removeEventListener("pointercancel", ipod.up);
      clearInterval(ipod.timer); clearTimeout(ipod.hold); if (ipod.coast) cancelAnimationFrame(ipod.coast); try { ipod.ctx && ipod.ctx.close(); } catch { } ipod = null;
    },
    // the cold tap (9 Dec): tells the server which rows of a group ([data-ahead=group], each with data-ahead-key) are on screen, top to bottom, so it
    // finds their stream links before the tap (StreamAhead.cs). A row has to stay on screen 150 ms to count: a fast scroll past asks nothing.
    aheadWatch(group, ref) {
      if (aheads[group]) aheads[group].stop();
      const watched = new Set(), vis = new Set();
      let t = 0, raf = 0, dead = false;
      const send = () => {
        t = 0; if (dead) return;
        const keys = [...vis].filter(e => e.isConnected).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(e => e.dataset.aheadKey).filter(k => k);   // (a song that has landed is a row without a key)
        ref.invokeMethodAsync("Seen", keys).catch(() => stop());
      };
      const soon = () => { if (!t && !dead) t = setTimeout(send, 150); };
      const io = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) vis.add(e.target); else vis.delete(e.target); } soon(); });
      // rows come and go as results land and versions open: new ones are watched, removed ones let go (a removed row on screen is news too)
      const scan = () => {
        raf = 0; if (dead) return;
        let gone = false;
        for (const el of watched) if (!el.isConnected) { watched.delete(el); io.unobserve(el); if (vis.delete(el)) gone = true; }
        for (const el of document.querySelectorAll('[data-ahead="' + group + '"]')) if (!watched.has(el)) { watched.add(el); io.observe(el); }
        if (gone) soon();
      };
      // a row Blazor kept but gave another song (the next search's results): no scroll happened, yet what is on screen changed
      const mo = new MutationObserver(ms => { if (ms.some(m => m.type === "attributes")) soon(); if (!raf && !dead) raf = requestAnimationFrame(scan); });
      const stop = () => { dead = true; io.disconnect(); mo.disconnect(); clearTimeout(t); if (raf) cancelAnimationFrame(raf); if (aheads[group] && aheads[group].stop === stop) delete aheads[group]; };
      aheads[group] = { stop };
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-ahead", "data-ahead-key"] });
      scan();
    },
    // a row's song can be played now, from this address (StreamAhead.cs)
    aheadReady(key, url) { if (readyRows.size > 400) readyRows.clear(); readyRows.set(key, url); },
    aheadStop(group) { if (aheads[group]) aheads[group].stop(); },
    // a grid of tiles that draws only the rows on or near the screen (Albums, Artists: TileGridBase.cs). Tells the server the grid's columns (the page's
    // own layout decides them, as many as fit), the distance from one row's top to the next, and the rows to draw: the screen's rows and one screen more
    // above and below, in steps so a scroll asks again only every few rows. The rows not drawn are the grid's padding, the height they would have.
    tileGrid(el, ref) {
      if (!el || el.__tileGrid) return;
      let sent = "", raf = 0, settle = 0, dead = false;
      const ask = () => { if (!raf && !dead) raf = requestAnimationFrame(measure); };
      const ro = new ResizeObserver(ask), mo = new MutationObserver(() => { ask(); settleSoon(); });
      const stop = () => {
        dead = true; el.__tileGrid = null;
        document.removeEventListener("scroll", ask, true); removeEventListener("resize", ask); ro.disconnect(); mo.disconnect(); clearTimeout(settle);
      };
      // tiles flow in when the page's grid first fills (design-j.css); rows drawn later, as the page scrolls, are just there, as when every tile was drawn
      const settleSoon = () => { if (!settle && el.children.length) settle = setTimeout(() => el.classList.add("settled"), 900); };
      function measure() {
        raf = 0;
        if (dead) return;
        if (!el.isConnected) return stop();
        const cs = getComputedStyle(el), tiles = el.children;
        const cols = cs.gridTemplateColumns.split(" ").filter(Boolean).length || 1;
        if (!tiles.length) return;
        let pitch = 0;
        if (tiles.length > cols) pitch = tiles[cols].getBoundingClientRect().top - tiles[0].getBoundingClientRect().top;
        else { const t = tiles[0], ts = getComputedStyle(t); pitch = t.getBoundingClientRect().height + parseFloat(ts.marginTop) + parseFloat(ts.marginBottom) + (parseFloat(cs.rowGap) || 0); }
        pitch = Math.round(pitch * 100) / 100;
        if (!(pitch > 0)) return;
        // row 0's top is the grid's top: the padding above stands in for the rows not drawn
        const top = el.getBoundingClientRect().top, screen = Math.max(2, Math.ceil(innerHeight / pitch)), step = Math.max(1, screen >> 1);
        const first = Math.floor(-top / pitch), last = Math.ceil((innerHeight - top) / pitch);
        const from = Math.max(0, Math.floor((first - screen) / step) * step), to = Math.max(from + screen, Math.ceil((last + screen) / step) * step);
        const key = cols + "|" + pitch + "|" + from + "|" + to;
        if (key === sent) return;
        sent = key;
        ref.invokeMethodAsync("Seen", cols, pitch, from, to).catch(() => { if (!el.isConnected) stop(); });
      }
      el.__tileGrid = { stop };
      document.addEventListener("scroll", ask, { capture: true, passive: true });
      addEventListener("resize", ask);
      ro.observe(el);
      mo.observe(el, { childList: true });
      settleSoon();
      ask();
    },
    // a song's menu is a short scrollable list: bring its last part (the Hi-Res question) into view
    menuToEnd() { document.querySelectorAll(".menu").forEach(m => { m.scrollTop = m.scrollHeight; }); },
    // a popup that closes when you click or tap anywhere outside it (selector = the popup's wrapper), or press Escape
    // a chip menu that just opened is kept whole on screen (2 Dec: the phone's sleep timer list ran past the bottom, "Turn off" out of reach):
    // it opens upward when there is more room above its button, else it takes the room below and scrolls
    // the DJ panel over the DJ button that opened it (the bar's or Now Playing's, whichever is on screen), kept inside the window; a phone keeps its
    // bottom sheet (orbit/living-sleeve CSS)
    placeDjPop() {
      // (an upright tablet has the sheet too, the same rule as its CSS: placed by a button at the top it went off the screen, 3r5)
      const pop = document.querySelector('.dj-pop'); if (!pop || matchMedia('(max-width: 760px), (max-width: 1100px) and (orientation: portrait)').matches) return;
      const btn = [...document.querySelectorAll('.ls-dj, .bar-dj')].find((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight && r.bottom > 0; });
      if (!btn) return;
      // (its size without the opening spring: offsetWidth, not the box read mid-animation)
      const b = btn.getBoundingClientRect(), w = pop.offsetWidth, m = 16;
      pop.style.left = Math.max(m, Math.min(innerWidth - w - m, b.left + b.width / 2 - w / 2)) + 'px';
      pop.style.right = 'auto';
      // its button at the top of a low window (a phone on its side): it opens under it (3r5)
      const under = innerHeight - b.bottom - 10 - m, over = b.top - 10 - m;
      if (over < 240 && under > over) {
        pop.style.top = (b.bottom + 10) + 'px'; pop.style.bottom = 'auto'; pop.style.maxHeight = under + 'px';
        pop.style.setProperty('--m-o', `${Math.round(Math.max(0, Math.min(w, b.left + b.width / 2 - parseFloat(pop.style.left))))}px 0px`);
        return;
      }
      pop.style.top = 'auto'; pop.style.bottom = (innerHeight - b.top + 10) + 'px';
      pop.style.maxHeight = Math.max(240, b.top - 10 - m) + 'px';
      // (counted from its foot, which stays put: the panel grows upwards when its last rows arrive, and the point was 30 px off, 22 Dec)
      // it springs out of the button (3e8): the point of the button in the panel's own box, now that the panel is where it stays
      const left = parseFloat(pop.style.left), h = pop.offsetHeight, top = innerHeight - (innerHeight - b.top + 10) - h;
      pop.style.setProperty('--m-o', `${Math.round(Math.max(0, Math.min(w, b.left + b.width / 2 - left)))}px calc(100% - ${Math.round(h - Math.max(0, Math.min(h, b.top + b.height / 2 - top)))}px)`);
    },
    // a pop-up that opens upwards is never taller than the room over its foot: on a phone on its side its first rows and its X were off the screen (3r5)
    keepIn(pop) {
      if (getComputedStyle(pop).position !== 'absolute') return;
      const host = pop.offsetParent, top = (host ? host.getBoundingClientRect().top : 0) + pop.offsetTop, foot = top + pop.offsetHeight;
      if (top >= 8 || foot > innerHeight || foot < 128) return;
      pop.style.setProperty('box-sizing', 'border-box'); pop.style.setProperty('max-height', Math.floor(foot - 8) + 'px', 'important'); pop.style.overflowY = 'auto'; pop.style.overscrollBehavior = 'contain';
    },
    fitPop(root) {
      const pop = root && root.querySelector('.chip-pop'); if (!pop) return;
      for (const k of ['top', 'bottom', 'max-height']) pop.style.removeProperty(k);
      // a phone's menus are bottom sheets (fixed to the bottom, sized by kit.css): they fit already; capping one made it a sliver (1l-ratings)
      if (getComputedStyle(pop).position === 'fixed') return;
      // where the menu is laid out (offsetTop: not where its opening animation has it this frame), and its list's full height
      const m = 8, host = pop.offsetParent, need = pop.scrollHeight;
      const top = (host ? host.getBoundingClientRect().top : 0) + pop.offsetTop, below = innerHeight - m - top;
      if (need <= below) { window.flacie.keepIn(pop); return; }
      const a = (root.firstElementChild || root).getBoundingClientRect(), above = a.top - m - 8;
      // too little room under it: it opens upward from its button instead
      if (below < 160 && above > below) {
        pop.style.setProperty('top', 'auto', 'important'); pop.style.setProperty('bottom', 'calc(100% + 8px)', 'important');
        pop.style.setProperty('max-height', Math.floor(above) + 'px', 'important');
      } else pop.style.setProperty('max-height', Math.max(120, Math.floor(below)) + 'px', 'important');
      pop.style.overflowY = 'auto';
    },
    /** Another menu is opened with the keyboard: the watched one goes, as for a press outside it. */
    dismissOutside(at) { if (outside && !at.closest(outside.selector)) outside.down({ target: at }); },
    watchOutside(selector, ref) {
      window.flacie.unwatchOutside();
      const down = e => { if (!e.target.closest(selector)) window.flaciePress?.close(selector), ref.invokeMethodAsync("Dismiss").catch(() => { }); };
      const key = e => { if (e.key === "Escape") window.flaciePress?.close(selector), ref.invokeMethodAsync("Dismiss").catch(() => { }); };
      outside = { down, key, selector };
      // after the click that opened it has finished, or it would close at once
      setTimeout(() => { if (outside && outside.down === down) { document.addEventListener("pointerdown", down, true); document.addEventListener("keydown", key); } }, 0);
    },
    // a dropdown just opened: open upwards when there is more room above than below, line up with the right edge when it would run off the screen,
    // and scroll the chosen option into view
    // the device's language setting ("en-GB"): live radio lists the stations of its country first (no location or IP look-up)
    deviceLocale() { return navigator.language || ""; },
    deviceZone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } },
    // the device's rough position for local radio (the browser asks the person first); null when refused or unknown
    whereAmI() {
        return new Promise(ok => {
            if (!navigator.geolocation) return ok(null);
            navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), () => ok(null), { enableHighAccuracy: false, timeout: 10000, maximumAge: 3600000 });
        });
    },
    ddPlace(root) {
      const menu = root && root.querySelector(".dd-menu"); if (!menu) return;
      root.closest(".x-bar")?.classList.remove("away");   // (opened while the bar was just sliding away: it comes back, or it takes the list along)
      menu.classList.remove("up", "right"); menu.style.maxHeight = "";
      const r = root.getBoundingClientRect(), h = Math.min(menu.scrollHeight, 240), below = innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < h && above > below; if (up) menu.classList.add("up");
      // no side has room for all of it (a phone on its side): as tall as the room there, and it scrolls; a sheet keeps its own height (3r5)
      if (Math.max(below, above) < h && getComputedStyle(menu).position === "absolute") menu.style.maxHeight = Math.max(96, Math.floor(up ? above : below)) + "px";
      if (r.left + menu.offsetWidth > innerWidth - 8) menu.classList.add("right");
      const sel = menu.querySelector(".sel"); if (sel) menu.scrollTop = Math.max(0, sel.offsetTop - menu.clientHeight / 2 + sel.offsetHeight / 2);
    },
    unwatchOutside() {
      if (!outside) return;
      document.removeEventListener("pointerdown", outside.down, true); document.removeEventListener("keydown", outside.key); outside = null;
    },
    // times on the Downloads page: the exact local time in a tooltip, and the clock time itself where the row asks for it (data-abs)
    times() {
      document.querySelectorAll("time[data-utc]").forEach(t => {
        const d = new Date(t.dataset.utc); if (isNaN(d)) return;
        t.title = d.toLocaleString();
        if (t.dataset.abs === "1") t.textContent = d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + (t.dataset.rel ? " (" + t.dataset.rel + ")" : "");
        else if (t.dataset.abs === "time") t.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      });
    },
    npReset() { npRef = null; npPushed = false; document.body.classList.remove("np-open"); },
    setBarRef(r) { barRef = r; },
    stash(key, json) { try { localStorage.setItem(key, json); } catch { } },
    // the saved queue's second only (its songs are saved already), when the saved queue is still this one at this song (another tab may have saved
    // its own since): false asks the player for a full save instead
    stashPlace(key, p, i, path) {
      try {
        const o = JSON.parse(localStorage.getItem(key) || "null");
        if (!o || o.i !== i || !Array.isArray(o.q) || o.q[i] !== path) return false;
        o.p = p; localStorage.setItem(key, JSON.stringify(o)); return true;
      } catch { return false; }
    },
    unstash(key) { try { return localStorage.getItem(key); } catch { return null; } },
    // the Now Playing page you were on, given back only where the screen is wider than a phone (owner, 15 Dec, queue 1p8: "…"): a folded phone opens on the cover as before
    npTabBack() { try { return Math.min(innerWidth, screen.width || innerWidth) >= 600 ? localStorage.getItem("flacie.nptab") : null; } catch { return null; } },
    ready() { return !leaving && audio.readyState >= 3; },
    pause() { left(); endedAt = 0; stopNext = false; pendingSet(false); audio.pause(); bridgeDrop(); },   // (from the server at the end of the queue: nothing more comes, Play is Play again)
    // the Search page with nothing typed: the cursor in the search bar (not on a phone, where the keyboard would cover the page at once)
    focusSearch() { if (matchMedia("(pointer: fine)").matches) document.querySelector(".top-search input")?.focus(); },
    playing() { return !audio.paused; },
    // the X on the bar: stop and let go of the file
    stop() { if (pendingLoad) { clearTimeout(pendingLoad); pendingLoad = 0; } audio.pause(); audio.removeAttribute("src"); audio.load(); document.title = "FLACie"; if ("mediaSession" in navigator) navigator.mediaSession.metadata = null; },
    seek(s) { if (isFinite(s)) { selfSeek = false; audio.currentTime = s; } },
    // playback speed with the pitch kept (setting src reloads the element, which would reset playbackRate: the default is set too)
    rate(r) {
      if (r === undefined || r === null) return liveHolding ? liveRateWas : audio.playbackRate / (ver ? ver.r : 1);
      const x = Math.min(3, Math.max(0.5, Number(r) || 1));
      // a station banking its cushion keeps its slow silent speed: the speed asked for comes in when the sound does
      if (liveHolding) { liveRateWas = x; return x; }
      audio.defaultPlaybackRate = audio.playbackRate = x * (ver ? ver.r : 1); keepPitch(ver ? ver.keep : true);
      return x;
    },
    // "Make a version": the song playing turns into one of the styles, or back (null)
    version(id) { return setVersion(id); },
    // the song playing is made ready to go on by itself while the station comes back (bridgeCarry, at the next load). False: it can't here, and the station is
    // simply gone back to. Not on an iPhone or iPad: no second player may start there without a press, and a page can't set its volume.
    async songGoesOn() {
      if (ios || audio.paused || !audio.src || isLive(audio.src)) return false;
      bridgeDrop();
      const el = new Audio(), src = audio.src, b = bridge = { el, on: false, out: 1, loud: loudGain * swapMatch, timer: 0, unused: 0 };
      el.muted = true; el.loop = true; el.preload = "auto";   // (loop: a station that stays away leaves no silence either)
      const until = performance.now() + 4000;
      const told = (name, go) => new Promise((ok, no) => { const t = setTimeout(() => no(name), Math.max(0, until - performance.now())); el.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); el.addEventListener("error", () => { clearTimeout(t); no("error"); }, { once: true }); go(); });
      const same = () => bridge === b && audio.src === src && !audio.paused;
      try {
        await told("loadedmetadata", () => { el.src = src; });
        await told("seeked", () => { el.currentTime = audio.currentTime + 0.1; });
        await el.play();
        if (el.readyState < 3) await told("canplay", () => { });
        // (the seek and the start took a moment: once more, now that its sound is at hand)
        if (same() && Math.abs(el.currentTime - audio.currentTime) > 0.08) await told("seeked", () => { el.currentTime = audio.currentTime + 0.03; });
        if (!same() || el.readyState < 3) throw 0;
        b.unused = setTimeout(() => { if (bridge === b && !b.on) bridgeDrop(); }, 5000);
        return true;
      } catch { if (bridge === b) bridgeDrop(); else { el.pause(); el.removeAttribute("src"); el.load(); } return false; }
    },
    // on to [at] seconds with a short dip over the join (an ad break's song made shorter: a whole number of bars is left out, so the beat runs on)
    cutTo(at) {
      duckTo(0, 160);
      setTimeout(() => { const up = () => { clearTimeout(t); audio.removeEventListener("seeked", up); duckTo(1, 220); }; const t = setTimeout(up, 2500); audio.addEventListener("seeked", up); audio.currentTime = at; }, 170);
    },
    // the sleep timer's fade-out scales the volume the person set
    fade(g) { fadeGain = Math.min(1, Math.max(0, Number(g))); applyVol(); if (djAudio) djAudio.volume = clipVol(); return audio.volume; },
    xfade(secs, fin, fout) {
      if (secs === undefined || secs === null) return xfadeGain;
      xfadeSecs = Math.max(0, Number(secs) || 0); xfadeIn = !!fin; xfadeOut = !!fout;
      if (xfadeSecs <= 0) { xfadeGain = 1; applyVol(); } else xfadeWake();
      return xfadeGain;
    },
    // the volume limit in percent (100 = off); no argument: the current one
    volumeLimit(p) {
      if (p === undefined || p === null) return Math.round(volLimit * 100);
      volLimit = Math.min(1, Math.max(0.05, (Number(p) || 100) / 100)); applyVol();
      try { localStorage.setItem("flacie.volLimit", String(volLimit)); } catch { }
      return Math.round(volLimit * 100);
    },
    // even out volume: the song's own gain as a multiplier (1 = untouched)
    // the new looks this person turned off (FLACie.Core.Looks): an old-<id> class each on the page, so the old look is back at once
    oldLooks(csv) {
      const want = new Set(String(csv || "").split(",").filter(Boolean).map(x => "old-" + x));
      const html = document.documentElement;
      [...html.classList].filter(c => c.startsWith("old-") && !want.has(c)).forEach(c => html.classList.remove(c));
      want.forEach(c => html.classList.add(c));
      try { localStorage.setItem("flacie.oldLooks", [...want].join(" ")); } catch { }
    },
    // the song's own even-out gain (1 = untouched), for the volume dial's numbers
    loudGain() { return loudGain; },
    /** How much a quiet song is lifted past full volume, 1 = not (4x9). */
    lifted() { return liftFx?.on ? liftFx.want : 1; },
    loud(f) { if (f === undefined || f === null) return audio.volume; loudGain = Math.min(4, Math.max(0, Number(f) || 1)); applyVol(); return audio.volume; },
    // the person moving a volume bar or the dial: applied at once, and for a moment the server's echoes of the earlier levels are ignored (they
    // land after the next notch or drag step and would put the old level back)
    userVolume(v) { userVolAt = performance.now(); return this.volume(v, true); },
    volume(v, mine) {
      // the graphs read their own twin of the stream at full volume, so they look the same at any volume
      if (v === undefined || v === null) return baseVolume;
      if (!mine && performance.now() - userVolAt < 900) return baseVolume;
      const x = Math.min(1, Math.max(0, v));
      baseVolume = x; applyVol();
      if (djAudio) djAudio.volume = clipVol();
      try { localStorage.setItem("flacie.volume", String(x)); } catch { }
      return x;
    },
    // ---- the AI DJ (see duckTo / djHalt above) ----
    // the person's "DJ volume" and "Music under the DJ", 0-100 each
    djLevels(vol, duck) {
      const pc = (x, d) => { const n = Number(x); return isFinite(n) ? Math.min(1, Math.max(0, n / 100)) : d; };
      djVol = pc(vol, 0.9); djDuck = pc(duck, 0.2);
      if (djAudio) djAudio.volume = clipVol();
    },
    // the next song's clip, fetched ahead (one at a time, replaced when the next song changes)
    djPreload(url) {
      if (!url || (djPre && djPre.dataset.u === url)) return;
      if (djPre) { try { djPre.removeAttribute("src"); djPre.load(); } catch { } }
      djPre = new Audio(); djPre.preload = "auto"; djPre.dataset.u = url; djPre.src = url;
    },
    // says one clip over what is playing, and answers when it has ended (false: the voice wasn't ready within readyMs, so it was not said)
    djLine(url, readyMs) {
      return new Promise((resolve) => {
        const a = new Audio(); a.preload = "auto"; a.dataset.u = url;
        let done = false;
        const end = (said) => { if (done) return; done = true; clearTimeout(late); resolve(said); };
        const late = setTimeout(() => { a.removeAttribute("src"); end(false); }, readyMs);
        a.addEventListener("canplaythrough", () => {
          if (done) return;
          clearTimeout(late); setTimeout(() => end(true), 20000);
          ["ended", "error", "pause"].forEach((e) => a.addEventListener(e, () => end(true), { once: true }));
          djPre = a; window.flacie.djPlay(url, null, false, 0, 0);
        }, { once: true });
        a.addEventListener("error", () => end(false), { once: true });
        a.src = url;
      });
    },
    // how long the clip fetched ahead lasts (ms), so PlayerState can time it (DjTiming); null until the browser knows
    djClipMs(url) {
      const d = djPre && djPre.dataset.u === url ? djPre.duration : NaN;
      return isFinite(d) && d > 0 ? Math.round(d * 1000) : null;
    },
    // plays the clip over the song that has just started. The music ducks only once the clip is really playing (its address can take a few seconds while
    // the server is still making it), and if it hasn't started 1.5 s after it was due the moment has passed: no duck and no line. A clip that fails
    // before it starts (Cloudflare failed after the line was planned, so the server answers 404) is said by the device's own voice instead when [backup]
    // is on, as long as it is within 6 s of when it was due. Whatever happens, the music is back up 20 s after the clip was due at the latest.
    // Timing (DjTiming in FLACie.Core, worked out by PlayerState): [clipAt] is the place in the song where the clip starts (0 = at once, as before), so
    // that it ends just before the singing; [songDelay] holds the song back under a line longer than the intro (at most 1.5 s), or under the whole line
    // with "Talk before the song" (at most 20 s, the clip's own limit): it plays silently, then
    // goes back to its start and comes in quietly under the end of the line. The clip is never cut short by either.
    djPlay(url, text, backup, clipAt, songDelay) {
      if (!url) return;
      djHalt(false);
      const tok = ++djTok;
      clipAt = Math.max(0, Number(clipAt) || 0);
      songDelay = Math.min(20000, Math.max(0, Number(songDelay) || 0));
      const upMs = clipAt > 0 || songDelay > 0 ? 500 : 600;   // timed: back up in the half second before the singing
      const a = djPre && djPre.dataset.u === url ? djPre : new Audio(url);
      if (a === djPre) djPre = null;
      djAudio = a; a.volume = clipVol();
      djChain(a);
      const mine = () => tok === djTok;
      let started = false, over = false, songAt = 0, dueAt = 0, holding = false, heldSrc = "", cued = 0;   // songAt / dueAt: when the song began to play / the clip was due (performance.now())
      const letGo = () => {
        if (!holding) return;
        holding = false; if (djLetGo === letGo) djLetGo = null;
        // back to the start of a song that only played silently (a held back one has gone on for up to the whole line)
        // (only the song that was held back: if the player has moved on it is left alone; owner, 5 Nov, a bounce to the song before)
        if (heldSrc && audio.src === heldSrc && !audio.paused && audio.currentTime * 1000 < songDelay + 3000) { selfSeek = true; audio.currentTime = 0; }
        duckTo(started && !over ? djDuck : 1, 300);
      };
      const done = () => { if (!mine() || over) return; over = true; djAudio = null; letGo(); duckTo(1, upMs); };
      const failed = () => {
        if (!mine() || over) return;
        if (started) { done(); return; }
        over = true; djAudio = null; letGo();
        if (backup && text && (!dueAt || performance.now() - dueAt < 10000)) window.flacie.djSay(text);
        else duckTo(1, 600);   // (nothing was ducked by this clip; this undoes one left over from a line it replaced)
      };
      // F17: the caption is shown from this moment, when the voice is really heard
      a.addEventListener("playing", () => { if (!mine() || over || started) return; started = true; send("OnDjSpeaking"); if (!holding) duckTo(djDuck, 400); });
      a.addEventListener("ended", done, { once: true });
      a.addEventListener("error", failed, { once: true });
      const startClip = () => {
        if (!mine() || over) return;
        dueAt = performance.now();
        setTimeout(() => { if (mine() && djAudio === a) djHalt(true); }, 20000);   // safety: a clip that never says it ended
        if (a.error) { failed(); return; }   // the clip fetched ahead has already failed
        const go = () => { if (mine() && !over) a.play().catch((e) => { if (e && e.name === "AbortError") return; failed(); }); };
        // the swoosh only once the clip can really play: on a slow connection it sounded and then no voice came (owner, 30 Oct). Not loaded within the
        // 1.5 s the line has, it is dropped with no swoosh at all (the watch below)
        const cueThenGo = () => { if (!mine() || over) return; cued = performance.now(); if (djCueOn && djSwoosh()) setTimeout(go, DJ_CUE_LEAD_MS); else go(); };
        if (a.readyState >= 3) cueThenGo(); else a.addEventListener("canplay", cueThenGo, { once: true });
      };
      // counted from when the song is really playing (it may still be loading when this is called)
      const songStarted = () => {
        if (!mine() || songAt) return;
        songAt = performance.now();
        if (songDelay > 0) {
          holding = true; heldSrc = audio.src; djLetGo = letGo; duckTo(0, 0);
          setTimeout(() => { if (mine()) letGo(); }, songDelay);
        }
        // a clip the server is still making (1.5-4.5 s after a skip) is waited for until 7 s in, then read by the device's voice when Backup voice allows
        // it, else waited for until 10 s in; one whose swoosh has played gets 1.5 s more to sound. It was dropped at 1.5 s / 4 s, often just after its
        // swoosh (owner, 7 Nov: "…"). As on Android (DjLine.late)
        const giveUp = () => { if (!mine() || over || started) return; if (cued && performance.now() - cued < 1500) setTimeout(giveUp, 1500 - (performance.now() - cued)); else djHalt(true); };
        const watch = () => setTimeout(() => {
          if (!mine() || over || started) return;
          if (cued) { giveUp(); return; }
          if (backup && text) { try { a.pause(); } catch { } failed(); }
          else setTimeout(giveUp, 3000);
        }, 7000);
        if (clipAt > 0) setTimeout(() => { startClip(); watch(); }, Math.max(0, (clipAt - audio.currentTime * 1000) / (audio.playbackRate || 1)));
        else { dueAt = songAt; watch(); }
      };
      if (!audio.paused && audio.readyState >= 3) songStarted(); else audio.addEventListener("playing", songStarted, { once: true });
      // at once, as before: the clip starts with the song (it may still be loading)
      if (clipAt === 0) startClip();
    },
    // says the line with the device's own voice (no clip could be made): the music ducks once it really speaks, and is back up 20 s later at the latest
    djSay(text) {
      if (!text || !("speechSynthesis" in window)) return;
      djHalt(false);
      const tok = ++djTok;
      const done = () => { if (tok !== djTok || !djSpeaking) return; djSpeaking = false; duckTo(1, 600); };
      try {
        const u = new SpeechSynthesisUtterance(text);
        const v = djVoice(); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
        u.volume = clipVol();
        u.onstart = () => { if (tok === djTok && djSpeaking) { send("OnDjSpeaking"); duckTo(djDuck, 400); } };
        u.onend = done; u.onerror = done;
        djSpeaking = true;
        speechSynthesis.speak(u);
        // (some browsers never say a line ended: the music comes back up after the time the line could take at most, and never more than 20 s on)
        setTimeout(done, Math.min(20000, Math.max(4000, text.length * 90)));
        setTimeout(() => { if (tok === djTok && djSpeaking) djHalt(true); }, 20000);
      } catch { djSpeaking = false; duckTo(1, 0); }
    },
    // a skip, a new queue, the DJ turned off: stop at once and bring the music back up
    // (a clip fetched ahead for the next song is kept: the DJ may still speak there)
    djStop() { djHalt(true); },
    // the person's "Cue sound" switch
    djCue(on) { djCueOn = on !== false; },
    // for the tests: how far the music is ducked, and whether the DJ is talking
    djState() {
      const n = djNodes;
      return { duck: duckGain, clip: !!djAudio, speaking: djSpeaking, vol: djVol, under: djDuck, clipVolume: djAudio ? djAudio.volume : null, cue: djCueOn, swooshes: djSwooshes,
        chain: n ? { highpass: n.highpass instanceof BiquadFilterNode && n.highpass.type, hz: n.highpass.frequency.value, presence: n.presence instanceof BiquadFilterNode && n.presence.type,
          presenceHz: n.presence.frequency.value, compressor: n.compressor instanceof DynamicsCompressorNode,
          liftDb: Math.round(20 * Math.log10(n.lift.gain.value)), limiter: n.limiter instanceof DynamicsCompressorNode && n.limiter.ratio.value >= 20 } : null };
    },
    // ---- "talk to the DJ" (DjMic.razor): the browser's own speech recogniser, listening only from a press until the person stops talking (or presses again).
    // Only the words it recognised go back to the page; no sound is kept or sent to FLACie. ----
    micAvailable() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition) || micCanRecord(); },
    // waitMs: how long to wait for the person to begin (0: the browser's own wait, for the first press); quietMs: how long after the last word means their turn is over
    // (DjConversation.ListenWindowMs / EndOfSpeechMs). Nobody speaks within waitMs: it lets go quietly (Ended). The words so far go back once quietMs passes with nothing new,
    // or when the browser ends the session itself.
    // F26.5: the DJ bar's level meter while the mic listens: the recorder's loudness when there is one, else a gentle wobble that says "listening"
    micLevel() { return micLevelNow; },
    djBarMeter(el) {
      if (!el || el._meter) return; el._meter = true;
      const bars = [...el.querySelectorAll('i')];
      const step = (t) => {
        if (!el.isConnected) return;
        const lvl = micLevelNow;
        bars.forEach((b, i) => {
          const v = lvl === null ? 0.35 + 0.25 * Math.sin(t / 180 + i * 1.3) : Math.min(1, lvl * 9 * (0.6 + 0.4 * Math.sin(t / 90 + i)));
          b.style.transform = `scaleY(${Math.max(0.15, v).toFixed(2)})`;
        });
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    micStart(ref, waitMs, quietMs) {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      // Brave's recogniser never works (its service is off): straight to recording, or the first words were lost while it failed (owner, 5 Nov)
      let recorderOnly = !!navigator.brave; try { recorderOnly = recorderOnly || localStorage.getItem("flacie.micRecord") === "1"; } catch { }
      if (!R || recorderOnly) return micRecord(ref, waitMs, quietMs);
      // an older session that is still closing says nothing more: its "Ended" used to end the new one (owner, 9 Nov: the mic stuck on "listening")
      if (micRec) { micRec._gone = true; try { micRec.abort(); } catch { } }
      const rec = new R(); micRec = rec;
      rec.lang = navigator.language || "en-GB"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
      let said = false, text = "", waitT = 0, quietT = 0, ended = false;
      // never more than 15 s, like the recorder: a recogniser left open while music plays hears words with no pause and never let go (owner, 9 Nov)
      const capT = setTimeout(() => { if (!said) { rec._gone = true; try { rec.abort(); } catch { } if (micRec === rec) micRec = null; clear(); ended = true; ref.invokeMethodAsync("Ended").catch(() => { }); } }, 15000);
      const clear = () => { clearTimeout(waitT); clearTimeout(quietT); clearTimeout(capT); };
      const deliver = () => {
        clear();
        const t = text.trim();
        if (said || !t || rec._gone) return;
        said = true;
        try { rec.stop(); } catch { }
        ref.invokeMethodAsync("Heard", t).catch(() => { });
      };
      if (waitMs > 0) waitT = setTimeout(() => { if (!said && !text) { try { rec.abort(); } catch { } } }, waitMs);
      rec.onresult = (e) => {
        if (said) return;
        clearTimeout(waitT);
        let t = "";
        for (let i = 0; i < e.results.length; i++) t += (i ? " " : "") + e.results[i][0].transcript;
        text = t;
        ref.invokeMethodAsync("Hearing", t).catch(() => { });
        clearTimeout(quietT); quietT = setTimeout(deliver, quietMs > 0 ? quietMs : 1200);
      };
      rec.onspeechstart = () => clearTimeout(waitT);
      const end = () => {
        clear(); if (micRec === rec) micRec = null;
        if (ended || rec._gone) return; ended = true;
        if (text.trim()) deliver(); else if (!said) ref.invokeMethodAsync("Ended").catch(() => { });
      };
      // Brave has the recogniser but turns off the service behind it: "network" at once, and the mic seemed to stop by itself (owner, 5 Nov).
      // Then this browser records instead, now and from now on.
      let broken = false;
      rec.onerror = (e) => {
        if (!said && !text && (e.error === "network" || e.error === "service-not-allowed" || e.error === "language-not-supported") && micCanRecord()) {
          broken = true; clear(); if (micRec === rec) micRec = null;
          try { localStorage.setItem("flacie.micRecord", "1"); } catch { }
          micRecord(ref, waitMs, quietMs);
          return;
        }
        end();
      };
      rec.onend = () => { if (!broken) end(); };
      try { rec.start(); } catch { micRec = null; return micRecord(ref, waitMs, quietMs); }
      return true;
    },
    micStop() { if (micRec) { try { micRec.stop(); } catch { } } },
    // lets go without sending what was heard (the music came back, or the page gave up waiting): nothing more comes from that session
    micAbort() { const r = micRec; micRec = null; micLevelNow = null; if (r) { r._gone = true; try { r.abort(); } catch { } } },
    // ---- the talk bar (4w8, docs/mockups/bar-words): the words in the player while the mic is talked to, then the DJ's. [who]: "you", "dj" or "".
    // Yours come as they are heard; the DJ's appear one by one in the time it takes to say them; a line too long for its box glides along.
    // is the player's talk box in sight (the DJ's answer shows there then, not as a message too)?
    talkShown() {
      return [...document.querySelectorAll(".np .ls-dock-mic, .np .ls-chips")].some(e => {
        const r = e.getBoundingClientRect(), hit = r.width && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && e.contains(hit);
      });
    },
    talk(np, who, text, ms) {
      if (!np) return;
      clearTimeout(np._twT); clearInterval(np._twI);
      if (who === "you" && !(text || "").trim()) who = "";   // the box is there while words are written, not while the mic only waits (4y3); the lit mic says it listens
      if (!who) {
        delete np.dataset.talk;
        np._twT = setTimeout(() => np.querySelectorAll(".tw-tx").forEach(x => { x.textContent = ""; x.style.transform = ""; }), 500);
        return;
      }
      // a phone: the label opens to the names' width
      const names = np.querySelector(".ls-names");
      if (names) np.style.setProperty("--tw-w", names.clientWidth + "px");
      np.dataset.talk = who;
      const words = (text || "").split(/\s+/).filter(Boolean);
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
      np.querySelectorAll(".tw").forEach(box => {
        const x = box.querySelector(".tw-lane." + who + " .tw-tx"), gl = x.parentElement, said = box.querySelector(".sr-only");
        const glide = () => { const d = Math.max(0, x.scrollWidth - gl.clientWidth); x.style.transform = `translateX(${-d}px)`; gl.classList.toggle("far", d > 0); };
        let keep = 0;
        while (keep < words.length && x.children[keep] && x.children[keep].textContent === words[keep]) keep++;
        while (x.children.length > keep) { x.lastChild.remove(); x.lastChild.remove(); }   // each word is its span and a space
        const add = w => { const s = document.createElement("span"); s.className = "tw-w"; s.textContent = w; x.append(s, " "); glide(); };
        if (!words.length) glide();
        if (said) said.textContent = (who === "you" ? "You: " : "DJ: ") + text;
        box._add = { from: keep, add };
      });
      const boxes = [...np.querySelectorAll(".tw")];
      let n = boxes.length ? boxes[0]._add.from : 0;
      const step = () => { if (n >= words.length) { clearInterval(np._twI); return; } boxes.forEach(b => b._add.add(words[n])); n++; };
      if (who === "you" || calm) while (n < words.length) step();
      else { step(); np._twI = setInterval(step, Math.max(60, Math.min(320, (ms || 4000) / Math.max(1, words.length)))); }
    },
    // the DJ is saying something (a clip or the device's voice): the conversation waits for it before listening again
    djTalking() { return !!djAudio || djSpeaking; },
  };
})();

// Download tags ("Recently downloaded · 5s ago", see DownloadTag.razor). The age is worked out here once a second from the age the server gave when it drew the
// line, so the page is not drawn again for it and the line never moves. The wording and the 60 minute window are the server's (DownloadTags.AgeLabel) and the phone's.
// In narrow places (a card, the player bar on a narrow window, any list on a phone) the short form is used: "Downloaded · 4m ago".
window.flacieDl = (() => {
  const WINDOW = 60 * 60 * 1000, FUTURE = 60 * 1000;
  const ageLabel = (ms, compact) => {
    if (ms >= WINDOW || ms < -FUTURE) return null;
    if (ms < 5000) return "just now";
    if (ms < 60000) return Math.floor(ms / 1000) + "s ago";
    return Math.floor(ms / 60000) + (compact ? "m ago" : " min ago");
  };
  // the whole line for a download that finished ms ago: "Recently downloaded · 4 min ago" or, compact, "Downloaded · 4m ago"; null once it is over an hour
  const tagText = (ms, compact) => { const a = ageLabel(ms, compact); return a === null ? null : (compact ? "Downloaded" : "Recently downloaded") + " · " + a; };
  const narrow = window.matchMedia("(max-width: 560px)"), wide = window.matchMedia("(max-width: 900px)");
  // cards are narrow whatever the window; the player bar's text column is small below 900 px; everything else is short on a phone
  const compactFor = el => !!el.closest(".card") || (el.closest(".player") ? wide.matches : narrow.matches);
  const live = document.getElementsByClassName("dl-age");
  const tick = () => {
    if (live.length === 0) return;
    const now = performance.now();
    for (const el of live) {
      const given = el.getAttribute("data-age");
      const tag = el.closest(".dl-tag");
      // drawn again by the server: start from the age it gave this time
      if (el.__given !== given) { el.__given = given; el.__t0 = now; if (tag) tag.hidden = false; }
      const compact = compactFor(el);
      const label = ageLabel(Number(given) + (now - el.__t0), compact);
      // an hour has passed: it is a normal library song again, the line goes away
      if (label === null) { if (tag) tag.hidden = true; continue; }
      const text = el.firstChild;
      if (text && text.nodeType === 3) { if (text.nodeValue !== label) text.nodeValue = label; }
      else if (el.textContent !== label) el.textContent = label;
      const pre = tag && tag.querySelector(".dl-pre[data-compact]");
      if (pre) { const w = compact ? pre.getAttribute("data-compact") : pre.getAttribute("data-full"); if (pre.textContent !== w) pre.textContent = w; }
    }
  };
  setInterval(tick, 1000);
  // a tag that was just drawn (or drawn again with a new age) is put right at once, not up to a second later
  try { new MutationObserver(tick).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-age"] }); } catch { }
  for (const m of [narrow, wide]) try { m.addEventListener("change", tick); } catch { }
  return { ageLabel, tagText, tick };
})();

// Personal look-and-feel tweaks (Settings > Look and feel), kept in this browser and applied on every page load
window.flacieUi = (() => {
  const KEY = "flacie.ui";
  const defaults = { accent: "", compact: false, badges: true, motion: true, artbg: true, theme: "dark", curve: false, swipeR: 0, swipeL: 0 };
  // the theme: dark (the default), light, or system (follows the computer, and changes with it); App.razor's <head> sets it first, before the page is drawn
  const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const themeOf = p => p.theme === "light" ? "light" : p.theme === "system" ? (dark && !dark.matches ? "light" : "dark") : "dark";
  const read = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { ...defaults }; } };
  const lighter = hex => { const n = parseInt(hex.slice(1), 16); const m = c => Math.round(c + (255 - c) * 0.28); return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(m).map(v => v.toString(16).padStart(2, "0")).join(""); };
  const apply = p => {
    const r = document.documentElement;
    if (/^#[0-9a-f]{6}$/i.test(p.accent)) { r.style.setProperty("--accent", p.accent); r.style.setProperty("--accent-2", lighter(p.accent)); r.style.setProperty("--accent-fg", window.flacieAccentFg(p.accent)); }
    else { r.style.removeProperty("--accent"); r.style.removeProperty("--accent-2"); r.style.removeProperty("--accent-fg"); }
    r.classList.toggle("pref-compact", !!p.compact);
    r.classList.toggle("pref-nobadges", p.badges === false);
    r.classList.toggle("pref-calm", p.motion === false);
    r.classList.toggle("pref-noartbg", p.artbg === false);
    r.classList.toggle("pref-curve", p.curve === true);
    r.classList.toggle("pref-rowswipe", p.swipeR > 0 || p.swipeL > 0);
    r.dataset.theme = themeOf(p);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", r.dataset.theme === "light" ? "#f6f3ee" : "#0b0b0e");
  };
  apply(read());
  if (dark) dark.addEventListener("change", () => apply(read()));
  return {
    get: () => JSON.stringify(read()),
    set(json) { try { localStorage.setItem(KEY, json); } catch { } apply(read()); },
  };
})();

// textBoxCarry: the page is first drawn by the server and goes live a moment later, when Blazor draws it again with new elements. A person can already be typing in the first
// search box; its letters, the focus and the caret move to the new box with the same label as soon as it is put in (before the next key), so nothing typed is lost.
(() => {
  const key = el => el instanceof HTMLInputElement && !el._tb ? el.getAttribute("aria-label") : null;
  // each box typed in, and until when its letters wait for a new box: only those typed before the page is live wait, as the old box can be gone a moment before the new
  // one is in (its letters were dropped there, 22 Dec). Later a box that goes is really gone, and its words must not turn up in the next page's box
  const typed = new Map(); let focused = null, telling = false;
  const early = () => ({ page: location.href, until: "live" in document.documentElement.dataset ? 0 : performance.now() + 15000 });
  document.addEventListener("input", e => { if (key(e.target) && !telling) typed.set(e.target, early()); }, true);
  document.addEventListener("focusin", e => { focused = e.target; }, true);
  new MutationObserver(() => {
    for (const [old, waits] of [...typed]) {
      if (old.isConnected) continue;
      const label = key(old), now = label && [...document.querySelectorAll("input[aria-label]")].find(n => n !== old && n.getAttribute("aria-label") === label);
      if (!now && waits.page === location.href && performance.now() < waits.until) continue;
      typed.delete(old);
      if (!now || now._tb || now.value === old.value) continue;
      now.value = old.value; now._tbCarried = true; typed.set(now, waits);   // (the page can be drawn once more: then from this one)
      // a plain box (not a TextBox, which asks for itself) only hears of letters through its input event: without it the button beside it stayed grey
      setTimeout(() => { if (now.isConnected && !now._tb && now.value === old.value) { telling = true; try { now.dispatchEvent(new Event("input", { bubbles: true })); } finally { telling = false; } } }, 0);
      if (focused === old && (document.activeElement === document.body || !document.activeElement)) { now.focus(); try { now.setSelectionRange(old.selectionStart, old.selectionEnd); } catch { } }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

// A graph of the Info tab on the whole screen (owner, 8 Nov): the browser's own full screen where it has one (Esc closes it), else the box fills the window.
// [onlyOpen]: a click on the graph opens it but never closes it.
flacie.graphFull = (box, onlyOpen) => {
  // the canvas is sized for the new box at once, whether or not the graph is drawing just then (paused, or between frames): it looked blurry for a moment
  const fit = () => { try { window.flacieVizDirty?.(); const cv = box && box.querySelector('canvas.viz'); if (!cv) return; const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(4e6 / (r.width * r.height))), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } } catch { } };
  for (const ms of [0, 60, 200, 450, 900]) setTimeout(fit, ms);
  if (!box) return;
  const on = document.fullscreenElement === box || box.classList.contains("full");
  if (on) { if (onlyOpen) return; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); box.classList.remove("full"); return; }
  if (box.requestFullscreen) box.requestFullscreen({ navigationUI: "hide" }).catch(() => box.classList.add("full"));
  else box.classList.add("full");
  const esc = (e) => { if (e.key === "Escape") { box.classList.remove("full"); removeEventListener("keydown", esc); } };
  addEventListener("keydown", esc);
};

// The Edit playlist page's rows, moved by their ≡ handle (as the phone's EditPlaylistScreen). Dragging only shifts the rows on screen; the drop tells
// the page the new place once, and the page saves it and draws the list again. Up and Down on a focused handle move its row one place.
flacie.dragRows = (list, page) => {
  if (!list || list._dragRows) return;
  list._dragRows = true;
  const rows = () => [...list.querySelectorAll(":scope > li")];
  const handles = () => [...list.querySelectorAll(":scope > li .pe-handle")];
  let drag = null;
  const clear = () => { for (const r of rows()) { r.style.transform = ""; r.classList.remove("dragging", "shifting"); } };
  list.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".pe-handle");
    if (!h || e.button > 0) return;
    const all = rows(), row = h.closest("li"), from = all.indexOf(row);
    if (from < 0) return;
    // the places as they were when the drag began: the goal is found against these, so the rows sliding aside never move it
    const tops = all.map((r) => r.getBoundingClientRect().top), step = all.length > 1 ? tops[1] - tops[0] : row.offsetHeight;
    drag = { id: e.pointerId, row, all, from, to: from, y0: e.clientY, mid: tops[from] + row.offsetHeight / 2, mids: all.map((r, i) => tops[i] + r.offsetHeight / 2), step };
    h.setPointerCapture(e.pointerId);
    row.classList.add("dragging");
    for (const r of all) if (r !== row) r.classList.add("shifting");
    e.preventDefault();
  });
  list.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0, c = drag.mid + dy;
    drag.row.style.transform = `translateY(${dy}px)`;
    let to = 0;
    drag.mids.forEach((m, i) => { if (i !== drag.from && m < c) to++; });
    drag.to = to;
    drag.all.forEach((r, i) => {
      if (i === drag.from) return;
      const shift = drag.from < to && i > drag.from && i <= to ? -drag.step : drag.from > to && i >= to && i < drag.from ? drag.step : 0;
      r.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { from, to } = drag; drag = null;
    clear();
    if (from !== to) page.invokeMethodAsync("Moved", from, to, false).catch(() => { });
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);
  list.addEventListener("keydown", (e) => {
    const h = e.target.closest(".pe-handle");
    if (!h || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = handles().indexOf(h), to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (from < 0 || to < 0 || to >= handles().length) return;
    page.invokeMethodAsync("Moved", from, to, true).catch(() => { });
  });
};
flacie.focusRow = (list, i) => { list?.querySelectorAll(":scope > li .pe-handle")[i]?.focus(); };


// ONE APP 1k, the one frame's gestures: on a Full screen page (Car) a swipe down from the top half closes it, the same as its close button
// (data-frame-close); nothing else uses that swipe. Back is the browser's own (and its edge swipe).
(() => {
  let sx = 0, sy = 0, on = false;
  addEventListener("touchstart", (e) => {
    on = !!document.querySelector(".app.frame-full") && e.touches.length === 1 && e.touches[0].clientY < innerHeight / 2;
    if (on) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
  }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!on) return; on = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (dy > 120 && Math.abs(dx) < dy / 2) document.querySelector(".app.frame-full [data-frame-close]")?.click();
  }, { passive: true });
})();

// ONE APP 1k, sheets (menus, More, pickers): a swipe down on a sheet that is scrolled to its top closes it, the same as Escape or a tap outside.
// A long one, or a quick short flick, as on the phone (3f7, 24 Dec: only how far it went counted)
(() => {
  const SHEETS = ".menu:not(.np-menu):not(.bar-menu), .account-menu, .dd-menu, .dl-menu";
  let sheet = null, sy = 0, sx = 0, st = 0;
  addEventListener("touchstart", (e) => {
    sheet = e.target.closest?.(SHEETS) ?? null;
    if (sheet && sheet.scrollTop > 0) sheet = null;
    if (sheet) { sy = e.touches[0].clientY; sx = e.touches[0].clientX; st = e.timeStamp; }
  }, { passive: true });
  addEventListener("touchend", (e) => {
    if (!sheet) return;
    const t = e.changedTouches[0], dy = t.clientY - sy, dx = t.clientX - sx; sheet = null;
    if (dy < (dy > 0.7 * (e.timeStamp - st) ? 30 : 80) || Math.abs(dx) > dy / 2) return;
    document.querySelector(".top-account .scrim")?.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  }, { passive: true });
})();

// Back closes an open sheet or pop-up first, before leaving the page or the player (item 7, owner 30 Nov: "like Spotify"). A sheet that opens
// gets a history entry of its own (the same address); Back pops it and closes the sheet. A sheet closed another way (a tap outside, Escape, a
// swipe, picking something) drops its entry again, so the next Back leaves the page as before.
(() => {
  const OPEN = ".menu, .account-menu, .dd-menu, .dl-menu, #kb-help, .dj-pop, .inv-pop";
  let pushed = false, ignore = false, queued = false, closing = 0, leaving = false;
  addEventListener("beforeunload", () => { leaving = true; });
  addEventListener("pageshow", () => { leaving = false; });
  const open = () => document.querySelector(OPEN);
  // closed the way a person would: the account panel's scrim, the shortcuts list away, a tap outside (the menus that watch for one), then the
  // open menu's own toggle; Escape only with no player open, as Escape also closes the player
  // one way each (two would toggle a menu shut and open again): the scrim, else the list removed, else the menu's own toggle, else a tap outside
  const close = () => {
    const scrim = document.querySelector(".top-account .scrim, .shr-back"); if (scrim) { scrim.click(); return; }
    const help = document.getElementById("kb-help"); if (help) { help.remove(); return; }
    const toggle = [...document.querySelectorAll('button[aria-expanded="true"]')].find((b) => b.parentElement?.querySelector(OPEN)); if (toggle) { toggle.click(); return; }
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    setTimeout(() => { if (open() && !document.body.classList.contains("np-open")) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }, 300);
  };
  const check = () => {
    queued = false;
    const o = !!open();
    if (o && !pushed) { if (Date.now() - closing < 1500) return; if (history.state && history.state.sheet) { pushed = true; return; }   // (reopened before its entry went: that entry is reused)
      history.pushState({ sheet: 1 }, "", location.href); pushed = true; }
    // closed another way: its entry goes again, a moment later and only if the person isn't already leaving for another page (stepping back
    // then would cancel the page being opened)
    else if (!o && pushed) {
      pushed = false;
      const at = location.href;
      // (not when a menu is open again by then: a quick second press of the DJ button reopened it, this late step then took the new menu's entry,
      // and the next close stepped back off Now Playing, closing it; owner, 2 Dec: "…")
      setTimeout(() => { if (!leaving && !pushed && Date.now() - passed > 1000 && !open() && location.href === at && history.state && history.state.sheet) { ignore = true; history.back(); } }, 150);
    }
  };
  // once a frame at most: the page changes often (the clock, lyrics), and a query per change is wasted
  // watched once there is a body: a page that loads this script in its head (the desk.js harness) has none yet, and observe threw
  const mo = new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(check); } });
  const watch = () => mo.observe(document.body, { childList: true, subtree: true });
  if (document.body) watch(); else addEventListener("DOMContentLoaded", watch, { once: true });
  // the menu whose entry is still on top has closed: whoever steps back past it takes that entry along, and it is not taken off again here
  let passed = 0;
  window.flacieSheetGone = (withMenu) => {
    const o = !!open(); if (ignore || o && !withMenu) return false;
    pushed = o; passed = Date.now(); return true;   // (one still open is closed as its entry goes, below)
  };
  // the song menu's steps on a phone (4d7): Back goes one step back in it, as its ‹ does, and only the first one closes it (not one opened straight
  // on a step by the row's +: that one closes)
  const stepBack = () => {
    const b = [...document.querySelectorAll(".song-sheet:not(.m-ghost):not([data-direct]) .sm-back")].filter((x) => x.offsetParent).pop(); if (!b) return false;
    b.click(); history.pushState({ sheet: 1 }, "", location.href); return pushed = true;
  };
  addEventListener("popstate", () => {
    if (ignore) { ignore = false; return; }
    if (pushed && stepBack()) return;
    if (pushed) { pushed = false; if (open()) { closing = Date.now(); close(); } return; }
  });
})();

// the Retro / iPod theme's files are only on /retro and /ipod (App.razor). Moving there from the app loads them first: the stylesheets where they
// stood in the page (between the two halves of the look, App.razor, so the cascade is as it was), then the scripts in order; then the move goes on in place (no reload,
// the music keeps playing). (A Blazor location-changing handler did this first; … moved: 1d-g2.)
window.flacieHasRetro = () => !!window.retro && !!window.desk;
window.flacieLoadRetro = (css, js) => {
  if (window.flacieHasRetro()) return Promise.resolve();
  if (window._flacieRetroLoading) return window._flacieRetroLoading;
  const before = document.querySelector('link[rel=stylesheet][data-after-retro]');
  const loaded = (el) => new Promise((ok) => { el.onload = ok; el.onerror = ok; });
  const sheets = css.map((href) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; const p = loaded(l); before ? before.before(l) : document.head.append(l); return p; });
  window._flacieRetroLoading = Promise.all(sheets).then(async () => {
    for (const src of js) { const s = document.createElement("script"); s.src = src; const p = loaded(s); document.body.append(s); await p; }
  }).finally(() => { window._flacieRetroLoading = null; });
  return window._flacieRetroLoading;
};
const isRetroPath = (u) => /^\/(retro|ipod)(\/|$)/.test(new URL(u, location.href).pathname);
const retroReady = () => window.flacieHasRetro() ? Promise.resolve() : window.flacieLoadRetro(window.flacieRetroAssets?.css || [], window.flacieRetroAssets?.js || []);
// a link into Retro: fetch first, then let Blazor move (in place)
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || window.flacieHasRetro()) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !isRetroPath(u.href)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  retroReady().then(() => window.Blazor?.navigateTo ? window.Blazor.navigateTo(u.pathname + u.search + u.hash) : location.assign(u.href));
}, true);
// a move into Retro by code (Blazor.navigateTo): the same, once Blazor is there
(function wrapNav() {
  const B = window.Blazor;
  if (!B || !B.navigateTo) { setTimeout(wrapNav, 100); return; }
  if (B._flacieRetroWrap) return;
  const go = B.navigateTo.bind(B);
  B.navigateTo = (u, o) => window.flacieHasRetro() || !isRetroPath(u) ? go(u, o) : retroReady().then(() => go(u, o));
  B._flacieRetroWrap = true;
})();

// The cover's double tap (3c1): the -10 s / +10 s tag shows at once, drawn here in the browser; the skip itself is the page's (owner, 20 Dec 3e1:
// "…"). Left half goes back, right half goes on, the same split as the page uses.
document.addEventListener("click", (e) => {
  const el = e.target.closest && e.target.closest(".ls-cover");
  if (!el || e.detail < 2) return;
  const r = el.getBoundingClientRect(), back = e.clientX - r.left < r.width / 2;
  el.querySelectorAll(".ls-skipflash").forEach((x) => x.remove());
  const tag = document.createElement("span");
  tag.className = "ls-skipflash " + (back ? "back" : "on"); tag.setAttribute("aria-hidden", "true");
  tag.textContent = back ? "◀◀  10 s" : "10 s  ▶▶";
  el.appendChild(tag); setTimeout(() => tag.remove(), 700);
}, true);

// Press and hold Now Playing's cover: the song runs at 2x (the pitch kept) until the finger or mouse lets go, then back to the speed it had
// (owner, 30 Nov). A plain click still plays / pauses; the click that ends a hold is swallowed so it does not pause too. As on the phone.
(() => {
  let timer = 0, held = null, swallow = false;
  let x0 = 0, y0 = 0;
  const audioPlaying = () => window.flacie && window.flacie.playing();
  const end = () => {
    clearTimeout(timer); timer = 0;
    if (!held) return;
    window.flacie.rate(held.rate); held.el.classList.remove("fast"); held = null; swallow = true;
    setTimeout(() => { swallow = false; }, 400);
  };
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest && e.target.closest(".ls-cover");
    if (!el || e.button > 0) return;
    x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => {
      timer = 0;
      if (!audioPlaying()) return;
      held = { el, rate: window.flacie.rate() }; window.flacie.rate(2); el.classList.add("fast");
    }, 450);
  }, true);
  for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, end, true);
  window.addEventListener("blur", end);
  // a finger that slides away (a swipe) is not a hold
  document.addEventListener("pointermove", (e) => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) { clearTimeout(timer); timer = 0; } }, true);
  document.addEventListener("click", (e) => { if (swallow && e.target.closest && e.target.closest(".ls-cover")) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
  // a long press on a phone opens the browser's picture menu: not on the cover
  document.addEventListener("contextmenu", (e) => { if (e.target.closest && e.target.closest(".ls-cover")) e.preventDefault(); }, true);
})();

// The mouse dragged over album art: the browser would start its own drag of the link or picture under it, and what it hangs on the pointer is a
// white card (3u6). Never for something with a picture in it; a plain text link still drags, and so does anything of ours that asks to (draggable=true).
addEventListener("dragstart", (e) => {
  const t = e.target;
  if (t.nodeType !== 1 || t.closest("[draggable=true]")) return;
  if (t.matches("img, svg, canvas") || t.querySelector("img, .cover, canvas")) e.preventDefault();
}, true);

// Drag with the mouse like a swipe (item 28, owner 30 Nov: "…"): any row that scrolls sideways (shelves of covers, chips,
// tabs, the circle selector on a narrow window) follows a mouse drag, glides on with the drag's speed when let go, and settles on its snap points.
// A drag never counts as a click on what it started on; a click without moving still is one. Touch and pens scroll as they always did.
(() => {
  const SKIP = "input, textarea, select, [contenteditable], [draggable=true], .pe-handle, .seek, .vol, .dab-screen";   // (the station dial has its own: it changes station)
  const scroller = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && e.scrollWidth > e.clientWidth + 4) return e;
    }
    return null;
  };
  let box = null, x0 = 0, left0 = 0, moved = false, lastX = 0, lastT = 0, v = 0, snap = "";
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest?.(SKIP)) return;
    box = scroller(e.target); if (!box) return;
    x0 = lastX = e.clientX; left0 = box.scrollLeft; lastT = performance.now(); moved = false; v = 0;
  }, true);
  addEventListener("pointermove", (e) => {
    if (!box) return;
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) < 6) return;
    if (!moved) { moved = true; snap = box.style.scrollSnapType; box.style.scrollSnapType = "none"; box.style.scrollBehavior = "auto"; document.body.classList.add("drag-scrolling"); }
    box.scrollLeft = left0 - dx;
    const over = box.scrollLeft - left0 + dx; window.flacieGive.pull(box, Math.abs(over) > 1 ? window.flacieGive.at(over) : 0);   // (what the row did not take: it is at its end)
    const t = performance.now(); v = (e.clientX - lastX) / Math.max(1, t - lastT); lastX = e.clientX; lastT = t;
    e.preventDefault();
  }, true);
  const end = () => {
    if (!box) return;
    const b = box; box = null;
    document.body.classList.remove("drag-scrolling"); window.flacieGive.home(b);
    if (!moved) return;
    // the glide: the drag's speed (px per ms), slowing each frame; then the row's own snapping takes over again
    let speed = performance.now() - lastT > 80 ? 0 : -v * 16;   // (held still before it was let go: it stays there)
    const glide = () => {
      if (Math.abs(speed) < 0.5) { b.style.scrollSnapType = snap; return; }
      b.scrollLeft += speed; speed *= 0.92; requestAnimationFrame(glide);
    };
    requestAnimationFrame(glide);
    // the click that ends a drag is not a click
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
  };
  addEventListener("pointerup", end, true);
  addEventListener("pointercancel", end, true);
  // a tile that is a link: the browser would pick the link itself up after a few pixels and take the pointer away, and the row stood still
  addEventListener("dragstart", (e) => { if (box) e.preventDefault(); }, true);
})();

// The half circles of Home's circle selector on a phone (owner, 1 Dec): a swipe up or down turns the covers round the arc, it settles on a
// cover, and that cover is picked (shown in the display beside it; picking never plays). Covers past the ends of the arc fade out.
(() => {
  // (SHOW 55, not 75: further round, the arc's covers ran past the stage's top and bottom edge and were cut, owner 2 Dec)
  const STEP = 34, SHOW = 55, PX = 0.35;   // degrees between covers, how far round the arc covers show, degrees a pixel of swipe turns
  const narrow = () => matchMedia("(max-width: 760px), (max-width: 1100px) and (orientation: portrait)").matches;
  // the half circle LOOPS (owner, 2 Dec: "…"): the turn is unbounded and each cover's angle is wrapped round the circle
  const wrapA = (a, n) => { const full = n * STEP; a = ((a % full) + full) % full; return a > full / 2 ? a - full : a; };
  const paint = (ring) => {
    const turn = +(ring.dataset.turn || 0), slots = ring.querySelectorAll(".opair-slot"), n = slots.length;
    const start = ring.closest(".opair-side")?.classList.contains("right") ? 180 : 0;
    slots.forEach((s, i) => { const a = wrapA(i * STEP + turn, n); s.style.setProperty("--a", (start + a) + "deg"); s.classList.toggle("off", Math.abs(a) > SHOW); });
  };
  const pickedIndex = (ring) => { const n = ring.querySelectorAll(".opair-slot").length; return ((Math.round(-(+(ring.dataset.turn || 0)) / STEP) % n) + n) % n; };
  const settle = (ring) => {
    ring.dataset.turn = String(Math.round(+(ring.dataset.turn || 0) / STEP) * STEP); paint(ring);
    ring.querySelectorAll(".opair-item")[pickedIndex(ring)]?.click();
  };
  // a SIDEWAYS swipe turns it; up and down stay the page's scroll (owner: "…")
  let ring = null, x0 = 0, y0 = 0, t0 = 0, moved = false, dead = false;
  addEventListener("pointerdown", (e) => {
    const stage = e.target.closest?.(".opair-stage");
    if (!stage || !narrow() || stage.closest(".opair.inf")) return;   // (the infinity, mockup 23, doesn't turn: its covers are tapped)
    ring = stage.querySelector("[data-orbit-turn]"); if (!ring) return;
    x0 = e.clientX; y0 = e.clientY; t0 = +(ring.dataset.turn || 0); moved = false; dead = false;
  }, true);
  addEventListener("pointermove", (e) => {
    if (!ring || dead) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (!moved) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { dead = true; return; } if (Math.abs(dx) < 8) return; }
    moved = true;
    const dir = ring.closest(".opair-side")?.classList.contains("right") ? -1 : 1;
    ring.dataset.turn = String(t0 + dir * dx * PX); ring.style.transition = "none"; paint(ring);
  }, true);
  const up = () => {
    if (!ring) return;
    const r = ring; ring = null; r.style.transition = "";
    if (!moved) return;
    settle(r);
    const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
    addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
  };
  addEventListener("pointerup", up, true); addEventListener("pointercancel", up, true);
  // a cover tapped on the arc turns the short way round to the middle
  addEventListener("click", (e) => {
    const item = e.target.closest?.(".opair-stage .opair-item"); if (!item || !narrow() || item.closest(".opair.inf")) return;
    const r = item.closest("[data-orbit-turn]"), all = [...r.querySelectorAll(".opair-item")], i = all.indexOf(item), n = all.length;
    const now = -(+(r.dataset.turn || 0)) / STEP; let d = (i - now) % n; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    r.dataset.turn = String(-Math.round(now + d) * STEP); paint(r);
  });
  // a new half circle starts with covers above and below the middle (the third one in the middle, picked so its display shows it); on a PC the
  // rings don't turn
  const ringObserver = new MutationObserver(() => document.querySelectorAll("[data-orbit-turn]").forEach((r) => {
    if (r.dataset.turn) return;
    if (!narrow() || r.closest(".opair.inf")) { r.dataset.turn = "0"; return; }
    const k = Math.min(2, r.querySelectorAll(".opair-slot").length - 1);
    r.dataset.turn = String(-Math.max(0, k) * STEP); paint(r);
    if (k > 0) r.querySelectorAll(".opair-item")[k]?.click();
  }));
  // once there is a body (a page loading this script in its head has none yet)
  const watchRing = () => ringObserver.observe(document.body, { childList: true, subtree: true });
  if (document.body) watchRing(); else addEventListener("DOMContentLoaded", watchRing, { once: true });
})();

// ---- the volume's feel (owner, 3 Dec: "…") and the volume dial ----
// Same rule as FLACie.Core.VolumeFeel and the phone's VolumeFeel.kt: slow drags follow the pointer, fast ones go up to four times as far.
(() => {
  const gain = (speed) => Math.min(4, Math.exp(Math.max(0, Math.abs(speed) - 0.3) * 1.6));
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));

  // every volume slider: a press puts the level where it is pressed, then a drag moves it by the drag times the gain
  document.addEventListener("pointerdown", (e) => {
    const r = e.target.closest && e.target.closest('input[type=range][aria-label="Volume"]');
    if (!r || e.button > 0 || r.disabled) return;
    e.preventDefault();
    const box = r.getBoundingClientRect();
    // an upright one (Now Playing's on a PC, 4w8) goes up as the pointer does
    const up_ = box.height > box.width, len = up_ ? box.height : box.width, at = (ev) => up_ ? box.bottom - ev.clientY : ev.clientX - box.left;
    let level = clamp(at(e) / len), lx = at(e), lt = e.timeStamp;
    const set = () => { r.value = String(Math.round(level * 100)); fire(r, "input"); };
    set();
    try { r.setPointerCapture(e.pointerId); } catch { }
    r.focus({ preventScroll: true });
    const move = (ev) => {
      const dx = at(ev) - lx, dt = Math.max(1, ev.timeStamp - lt);
      level = clamp(level + (dx / len) * gain(dx / dt)); lx = at(ev); lt = ev.timeStamp; set();
    };
    const up = () => { r.removeEventListener("pointermove", move); r.removeEventListener("pointerup", up); r.removeEventListener("pointercancel", up); fire(r, "change"); };
    r.addEventListener("pointermove", move); r.addEventListener("pointerup", up); r.addEventListener("pointercancel", up);
  }, true);

  // the wheel on any volume bar or the dial: 2% a notch, up to three times that when the wheel is spun fast (notches under 80 ms apart)
  const wheelStep = (el, e) => {
    const dt = e.timeStamp - (el._wheelAt || -1e9); el._wheelAt = e.timeStamp;
    const fast = dt < 80 ? Math.min(3, 80 / Math.max(dt, 1)) : 1;
    return (e.deltaY < 0 || e.deltaX < 0 ? 1 : -1) * 0.02 * fast;
  };
  // (on the bar itself, from the moment the mouse meets it: on the whole page every notch of every scroll waited for the page's own thread to say that it was not
  // for a volume bar, and a frame was late for each, 4t4)
  const turned = (e) => {
    const r = e.currentTarget;
    if (r.disabled || (!e.deltaY && !e.deltaX)) return;
    e.preventDefault();
    r.value = String(Math.round(clamp(Number(r.value) / 100 + wheelStep(r, e)) * 100)); fire(r, "input");
    clearTimeout(r._wheelT); r._wheelT = setTimeout(() => fire(r, "change"), 250);
  };
  document.addEventListener("pointerover", (e) => { const r = e.target; if (r.matches?.('input[type=range][aria-label="Volume"]')) r.addEventListener("wheel", turned, { passive: false }); }, { capture: true, passive: true });   // (the same one twice counts once)

  // the dial: drag round it (faster turns go further), the wheel, the arrow keys; it clicks every 5% (a buzz on phones that have one)
  const paint = (d, level) => {
    d.style.setProperty("--lv", String(level));
    d.style.setProperty("--ang", (135 + 270 * level) + "deg");
    const pct = d.querySelector(".vd-pct"), db = d.querySelector(".vd-db");
    if (pct) pct.textContent = Math.round(level * 100) + "%";
    if (db) db.textContent = level <= 0.0005 ? "Silent" : level >= 0.9995 ? "0 dB" : (20 * Math.log10(level)).toFixed(1) + " dB";
    d.setAttribute("aria-valuenow", String(Math.round(level * 100)));
    d.setAttribute("aria-valuetext", Math.round(level * 100) + "%");
    d.querySelectorAll(".vd-tick").forEach((t, i) => t.classList.toggle("lit", i / 20 <= level + 1e-9));
    const tick = Math.floor(level * 20 + 1e-9);
    if (d._tick !== undefined && tick !== d._tick) {
      try { navigator.vibrate && navigator.vibrate(tick === 0 || tick === 20 ? 18 : 5); } catch { }
      // a small press of the knob for each click (an animation of its own: no forced layout on every notch)
      const face = d.querySelector(".vd-face");
      if (face && face.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) face.animate([{ scale: "1" }, { scale: ".97" }, { scale: "1" }], { duration: 120, easing: "ease-out" });
    }
    d._tick = tick;
  };
  const commit = (d) => { const inp = d.querySelector("input.vd-value"); if (inp) { inp.value = String(Math.round(d._level * 100)); fire(inp, "change"); } };
  const setLevel = (d, level, live = true) => { d._userAt = performance.now(); d._level = clamp(level); paint(d, d._level); if (live) window.flacie.userVolume(d._level); };
  const stats = (d) => {
    const s = d.closest(".vdial-page")?.querySelector("[data-stat=song]");
    if (s && window.flacie.loudGain) { const f = window.flacie.loudGain(); s.textContent = f <= 0 ? "Silent" : Math.abs(f - 1) < 0.005 ? "Untouched" : ((f > 1 ? "+" : "") + (20 * Math.log10(f)).toFixed(1) + " dB"); }
  };
  const bind = (d) => {
    if (d._bound) return; d._bound = true;
    d._level = clamp(Number(d.dataset.level) || 0); paint(d, d._level); stats(d);
    const knob = d.querySelector(".vd-face") || d;
    knob.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      const box = knob.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, rad = box.width / 2;
      let la = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI, lt = e.timeStamp;
      try { knob.setPointerCapture(e.pointerId); } catch { }
      d.classList.add("vd-held");
      const move = (ev) => {
        const a = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI;
        let da = a - la; if (da > 180) da -= 360; if (da < -180) da += 360;
        const dt = Math.max(1, ev.timeStamp - lt), speed = (Math.abs(da) * Math.PI / 180 * rad) / dt;
        setLevel(d, d._level + (da / 270) * gain(speed)); la = a; lt = ev.timeStamp;
      };
      const up = () => { knob.removeEventListener("pointermove", move); knob.removeEventListener("pointerup", up); knob.removeEventListener("pointercancel", up); d.classList.remove("vd-held"); commit(d); };
      knob.addEventListener("pointermove", move); knob.addEventListener("pointerup", up); knob.addEventListener("pointercancel", up);
    });
    d.addEventListener("wheel", (e) => { if (!e.deltaY && !e.deltaX) return; e.preventDefault(); setLevel(d, d._level + wheelStep(d, e)); clearTimeout(d._wt); d._wt = setTimeout(() => commit(d), 250); }, { passive: false });
    d.addEventListener("keydown", (e) => {
      const step = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
      const to = e.key === "Home" ? 0 : e.key === "End" ? 1 : undefined;
      if (step === undefined && to === undefined) return;
      e.preventDefault(); setLevel(d, to ?? d._level + step); commit(d);
    });
  };
  // dials come and go with the pop-up; each is wired once, and a level changed elsewhere (Max, Min, another device) is drawn on it
  // (not for a moment after the person moved it: the server's echo of the last notch can land after the next one and undo it)
  window.flacie.dialSync = (level) => document.querySelectorAll(".vdial").forEach((d) => { bind(d); if (performance.now() - (d._userAt || -1e9) < 900) { stats(d); return; } d._level = clamp(level); paint(d, d._level); stats(d); });
  // (only added nodes are looked at: the page changes every second while a song plays)
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches(".vdial")) bind(n); else n.querySelectorAll && n.querySelectorAll(".vdial").forEach(bind); } })
    .observe(document.documentElement, { childList: true, subtree: true });
})();

// Home's half circles on a phone-width browser (4 Dec, as the phone app): a sideways swipe on one side turns it one cover (the next or the one before)
(() => {
  let sx = 0, sy = 0, side = null;
  document.addEventListener("pointerdown", (e) => {
    const s = e.target.closest && e.target.closest(".home-hero > .opair.inf .opair-side");
    // (a phone, and a tablet held upright: the half circles' width, orbit.css; 5 Dec sweep, the tablet got the PC's squeezed rings)
    if (!s || !matchMedia("(max-width: 760px), (max-width: 1100px) and (orientation: portrait)").matches) { side = null; return; }
    side = s; sx = e.clientX; sy = e.clientY;
  }, true);
  document.addEventListener("pointerup", (e) => {
    if (!side) return;
    const dx = e.clientX - sx, dy = e.clientY - sy, s = side; side = null;
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    const steps = Math.min(3, Math.max(1, Math.round(Math.abs(dx) / 70)));
    const left = s.classList.contains("left");
    const rel = (left ? (dx < 0 ? 1 : -1) : (dx > 0 ? 1 : -1)) * steps;
    const slot = s.querySelector('.opair-slot[data-rel="' + rel + '"] .opair-item');
    if (slot) slot.click();
  }, true);
})();

// Home's half circle (3r4, 22 Dec; OrbitDial.razor): the covers in an arc over the big one, five out at a time. The turning runs here, every frame, so
// it keeps up with the pointer; where it stops is told to the page (Settled), which changes the big cover. A drag sideways or round slides them; on a
// touch screen up and down stay the page's scroll. It settles cover by cover, never moves on its own, and the arrow keys turn it a cover at a time.
(() => {
  // 45 degrees between covers: two each side of the top, the outer ones level with the big one's middle
  const STEP0 = Math.PI / 4, VIS0 = 2.6;
  const wrap = (o, n) => { o = ((o % n) + n) % n; return o >= n / 2 ? o - n : o; };
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dials = new Set();
  function lay(d) {
    const W = d.stage.clientWidth, H = d.stage.clientHeight; if (!W || !H) return;
    const n0 = d.stage.querySelectorAll(".odial-item").length;
    // the big one takes half the width, or what the height leaves it; the covers round it .42 of that (4v0, 28 Dec: small covers stood in a wide, empty column). The phone's DialLayout.arc is the same
    const S = n0 ? Math.min(W * .52, (H - 12) / 1.42) : Math.min(W * .52, H - 12), cd = S * .42, y0 = n0 ? Math.max(0, (H - S - cd - 12) / 2) + cd + 12 : 8;
    d.cd = cd; d.S = S; d.cx = W / 2; d.cy = y0 + S / 2; d.step = STEP0;
    d.rx = Math.min(W / 2 - cd / 2 - 3, S / 2 + cd * .72); d.ry = S / 2 + cd * .5 + 8;
    // few covers: one that turns past the end comes in at the other, so it is faded out by the time it jumps there
    d.vis = Math.min(VIS0, n0 % 2 ? n0 / 2 : n0 / 2 + .3);
    d.items = [...d.stage.querySelectorAll(".odial-item")]; d.n = d.items.length;
    for (const el of d.items) { el.style.width = d.cd + "px"; el.style.height = d.cd + "px"; }
    d.stage.style.setProperty("--odial-s", d.S + "px");
    d.stage.style.setProperty("--odial-top", y0.toFixed(1) + "px");
    d.dirty = true; start();
  }
  // (fuller than a circle: the covers go round the big one's corners)
  const bend = (v) => Math.sign(v) * Math.pow(Math.abs(v) < 1e-9 ? 0 : Math.abs(v), .55);
  function draw(d) {
    const n = d.n; if (!n) return;
    d.items.forEach((el, k) => {
      const STEP = d.step || STEP0, VIS = d.vis || VIS0;
      const o = wrap(k - d.p, n), far = Math.max(0, Math.abs(o) - 2), a = Math.max(-2, Math.min(2, o)) * STEP, f = Math.min(1, Math.abs(o) / VIS);
      const op = Math.max(0, Math.min(1, (VIS - Math.abs(o)) / .3));   // (the ones at the ends fade as they turn away)
      el.style.transform = `translate(${(d.cx + d.rx * bend(Math.sin(a)) - d.cd / 2).toFixed(1)}px,${(d.cy - d.ry * bend(Math.cos(a)) + far * d.cd * .7 - d.cd / 2).toFixed(1)}px) scale(${(1 - Math.min(1, far) * .3).toFixed(3)})`;
      el.style.opacity = op.toFixed(3); el.style.zIndex = String(30 - Math.round(f * 10));
      el.style.visibility = op < .03 ? "hidden" : "visible"; el.tabIndex = op < .5 ? -1 : 0;
    });
  }
  const idx = (d) => ((Math.round(d.p) % d.n) + d.n) % d.n;
  function goTo(d, k) { if (!d.n) return; d.v = 0; d.target = Math.round(d.p + wrap(k - d.p, d.n)); d.idle = performance.now(); start(); }
  let last = performance.now(), running = false;
  function frame(t) {
    const dt = Math.max(0, Math.min(.05, (t - last) / 1000)); last = t; let moves = false;
    for (const d of [...dials]) {
      if (!d.stage.isConnected) { dials.delete(d); continue; }
      if (d.drag) { /* the pointer has it */ }
      else if (d.spin) {
        // Spin: an ease-out whirl to the cover chosen, a tick each time a cover passes the top (as the phone's dial)
        const sp = d.spin, k = Math.min(1, (t - sp.t0) / sp.dur), e = 1 - Math.pow(1 - k, 3);
        d.p = sp.from + (sp.to - sp.from) * e; d.dirty = true;
        const at = idx(d); if (at !== sp.last) { sp.last = at; if (navigator.vibrate) { try { navigator.vibrate(3); } catch { } } }
        if (k >= 1) { d.p = sp.to; d.spin = null; d.net.invokeMethodAsync("SpinDone", idx(d)).catch(() => { }); }
      }
      else if (d.target != null) {
        d.p += (d.target - d.p) * (still() ? 1 : 1 - Math.exp(-dt * 11)); d.dirty = true;
        if (Math.abs(d.target - d.p) < .002) { d.p = d.target; d.target = null; if (d.tell) { d.tell = false; d.net.invokeMethodAsync("Settled", idx(d)).catch(() => { }); } }
      } else if (d.v) {
        d.p += d.v * dt; d.v *= Math.exp(-dt * 3.2); d.dirty = true;
        if (Math.abs(d.v) < .9) { d.v = 0; d.target = Math.round(d.p); }
      }
      // (no drift on its own any more: owner, 6 Dec, of the phone's: "…"; the web does the same)
      if (d.dirty) { d.dirty = false; draw(d); }
      moves ||= !!(d.spin || d.target != null || d.v);
    }
    // (only while a dial turns: it ran 60 times a second for as long as Home was open, 4t4)
    if (moves) requestAnimationFrame(frame); else running = false;
  }
  function start() { if (!running) { running = true; last = performance.now() - 16; requestAnimationFrame(frame); } }
  function bind(stage, net, at) {
    const d = { stage, net, p: at, v: 0, target: null, idle: performance.now(), drag: null, visible: true, tell: false };
    stage._odial = d; dials.add(d); lay(d); draw(d); start();
    new ResizeObserver(() => { lay(d); draw(d); }).observe(stage);
    new IntersectionObserver((es) => { d.visible = es.some(e => e.isIntersecting); }).observe(stage);
    const ang = (e) => { const r = stage.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - d.cy, e.clientX - r.left - d.cx); };
    let st = null, moved = false;
    // the drift holds still while a mouse is over the ring, so a cover never slides out from under the pointer as it is clicked
    stage.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") d.over = true; });
    stage.addEventListener("pointerleave", () => { d.over = false; d.idle = performance.now(); clearTimeout(d.hoverT); if (d.hovered != null && !d.drag) { goTo(d, d.hovered); } d.hovered = null; });
    // a mouse resting on a cover makes it the big one (the ring holds still under the pointer; it turns that cover to the top on leaving)
    // (not the cover a click's own turn slides under a mouse that stays where it was: that one took the place of the cover clicked, 23 Dec)
    const rest = (e) => {
      if (e.pointerType !== "mouse" || d.drag || st) return;
      if (d.clicked) { if (Math.hypot(e.clientX - d.clicked[0], e.clientY - d.clicked[1]) < 8) return; d.clicked = null; }
      const it = e.target.closest && e.target.closest(".odial-item"); clearTimeout(d.hoverT);
      if (!it) return;
      d.hoverT = setTimeout(() => { d.hovered = +it.dataset.i; net.invokeMethodAsync("Hovered", d.hovered).catch(() => { }); }, 120);
    };
    stage.addEventListener("pointerover", rest); stage.addEventListener("pointermove", (e) => { if (d.clicked) rest(e); });
    stage.addEventListener("pointerdown", (e) => {
      if (e.button > 0 || !d.n) return;
      clearTimeout(d.hoverT); d.hovered = null;
      st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), a: ang(e), acc: 0, p0: d.p, samples: [], touch: e.pointerType !== "mouse" };
      moved = false; d.target = null; d.v = 0; d.idle = Infinity;
      if (d.spin) { d.spin = null; d.net.invokeMethodAsync("SpinDone", idx(d)).catch(() => { }); }
    });
    stage.addEventListener("pointermove", (e) => {
      if (!st || e.pointerId !== st.id) return;
      const dx = e.clientX - st.x0, dy = e.clientY - st.y0;
      if (!d.drag) {
        if (Math.hypot(dx, dy) < 7) return;
        // a touch moving mostly up or down is the page's scroll (the stage lets the browser have it: touch-action pan-y)
        if (st.touch && Math.abs(dy) > Math.abs(dx) * 1.1) { st = null; d.idle = performance.now(); return; }
        d.drag = true; moved = true; try { stage.setPointerCapture(e.pointerId); } catch { }
        // it goes from where it is, not from where the finger came down: those first pixels were a jump (3o4)
        st.x0 = e.clientX; st.a = ang(e); st.round = false; return;
      }
      // one cover has nowhere to turn to (more of them go round without an end): it gives, and springs back
      if (d.n === 1) { window.flacieGive.pull(d.items[0], window.flacieGive.at(dx)); return; }
      const a = ang(e); let da = a - st.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; st.a = a; st.acc += da;
      const before = Math.round(d.p);
      // round the ring, or a straight swipe sideways (owner, 6 Dec: "…"): whichever turns it further
      const round = st.acc / (d.step || STEP0), swipe = dx / (d.cd * 1.15), by = st.round ? round : swipe, other = st.round ? swipe : round;
      // (one takes over from the other only when both turn it the same way, and from where it stands: below the middle they go opposite ways, and the
      // circle sprang from one side to the other under the finger; 3o4)
      if (Math.abs(other) > Math.abs(by) && other * by >= 0) { st.round = !st.round; st.p0 += other - by; d.p = st.p0 - other; }
      else d.p = st.p0 - by;
      d.dirty = true; start();
      st.samples.push([performance.now(), d.p]); if (st.samples.length > 6) st.samples.shift();
      if (Math.round(d.p) !== before && navigator.vibrate) { try { navigator.vibrate(4); } catch { } }
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      const s = st; st = null;
      if (!d.drag) { d.idle = performance.now(); return; }
      d.drag = null; if (d.n === 1) window.flacieGive.home(d.items[0]);
      // only the moves of the last 100 ms count: dragged, held still, then let go, it settles where it is (the phone's review, 8 Dec: it coasted
      // up to five covers on old speed)
      const now = performance.now(); while (s.samples.length > 1 && now - s.samples[0][0] > 100) s.samples.shift();
      if (s.samples.length && now - s.samples[s.samples.length - 1][0] > 100) s.samples.length = 0;
      let v = 0; const a = s.samples[0], b = s.samples[s.samples.length - 1];
      if (a && b && b[0] > a[0]) v = (b[1] - a[1]) / ((b[0] - a[0]) / 1000);
      d.v = still() ? 0 : Math.max(-9, Math.min(9, v));
      if (Math.abs(d.v) < .9) { d.v = 0; d.target = Math.round(d.p); }
      d.tell = true; d.idle = performance.now(); start();
    };
    stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
    // a drag is not a click: the cover under the pointer at its end is not picked
    stage.addEventListener("click", (e) => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); return; }
      const it = e.target.closest(".odial-item"); if (it) { if (e.detail) d.clicked = [e.clientX, e.clientY]; goTo(d, +it.dataset.i); } }, true);
    stage.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") { goTo(d, idx(d) + 1); d.tell = true; e.preventDefault(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { goTo(d, idx(d) - 1); d.tell = true; e.preventDefault(); }
      else if ((e.key === "Enter" || e.key === " ") && e.target === stage) { net.invokeMethodAsync("PlayCurrent").catch(() => { }); e.preventDefault(); }
    });
  }
  window.flacie.orbitDial = (stage, net, at) => { if (stage && !stage._odial) bind(stage, net, at); };
  window.flacie.orbitDialLayout = (stage) => { const d = stage && stage._odial; if (d) { lay(d); draw(d); } };
  window.flacie.orbitDialTo = (stage, k) => { const d = stage && stage._odial; if (d) goTo(d, k); };
  // Spin (owner, 8 Dec): round `turns` whole times, then on to cover `k`; still (reduced motion): straight there
  window.flacie.orbitDialSpin = (stage, k, turns) => {
    const d = stage && stage._odial; if (!d || !d.n) return;
    const from = d.p, to = Math.round(d.p) + (turns || 2) * d.n + wrap(k - Math.round(d.p), d.n);
    d.v = 0; d.target = null;
    if (still()) { d.p = Math.round(d.p + wrap(k - d.p, d.n)); d.dirty = true; d.net.invokeMethodAsync("SpinDone", idx(d)).catch(() => { }); start(); return; }
    d.spin = { from, to, t0: performance.now(), dur: 1700 + 120 * Math.min(d.n, 10), last: idx(d) }; start();
  };
  window.flacie.orbitDialGone = (stage) => { const d = stage && stage._odial; if (d) dials.delete(d); };
})();

// "What's this song?" on the web (Recognise.razor, 6 Dec): 10 s from the mic (or, with tab = true, a browser tab's sound), the level drawn live by the
// page, then sent to /api/recognise; the answer (JSON text) goes back to the component. A bar per 100 ms of level goes to onLevel.
window.flacie.recognise = async (net, tab) => {
  let stream;
  try {
    stream = tab ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }) : await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch { return JSON.stringify({ error: tab ? "No tab sound was shared." : "The microphone wasn't allowed." }); }
  const audio = new MediaStream(stream.getAudioTracks());
  if (!audio.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); return JSON.stringify({ error: "That tab is sharing no sound." }); }
  const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(audio).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const tick = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); net.invokeMethodAsync("Level", m / 128).catch(() => { }); }, 100);
  const rec = new MediaRecorder(audio); const parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  rec.start(); await new Promise(r => setTimeout(r, 10000)); rec.stop(); await done;
  clearInterval(tick); stream.getTracks().forEach(t => t.stop()); ctx.close();
  try {
    const res = await fetch("/api/recognise", { method: "POST", body: new Blob(parts, { type: rec.mimeType }), credentials: "same-origin" });
    return res.ok ? await res.text() : JSON.stringify({ error: "FLACie couldn't check it (" + res.status + ")." });
  } catch { return JSON.stringify({ error: "FLACie couldn't be reached." }); }
};

// Hum to search (queue 1b5): 12 s of humming or singing from the mic, the level to the page as it goes, then /api/hum; stops early when the page
// is closed (Stopped). The recording is sent once and not kept.
window.flacie.hum = async (net) => {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } }); }
  catch { return JSON.stringify({ error: "The microphone wasn't allowed." }); }
  const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const rec = new MediaRecorder(stream); const parts = [];
  rec.ondataavailable = e => parts.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  let ticks = 0, gone = false;
  rec.start();
  await new Promise(r => {
    const tick = setInterval(async () => {
      an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
      net.invokeMethodAsync("Level", m / 128).catch(() => { });
      if (++ticks % 5 === 0) gone = await net.invokeMethodAsync("Stopped").catch(() => true);
      if (gone || ticks >= 120) { clearInterval(tick); r(); }
    }, 100);
  });
  rec.stop(); await done; stream.getTracks().forEach(t => t.stop()); ctx.close();
  if (gone) return JSON.stringify({ error: "Stopped." });
  try {
    const res = await fetch("/api/hum", { method: "POST", body: new Blob(parts, { type: rec.mimeType }), credentials: "same-origin" });
    return res.ok || res.status === 409 ? await res.text() : JSON.stringify({ error: "FLACie couldn't check it (" + res.status + ")." });
  } catch { return JSON.stringify({ error: "FLACie couldn't be reached." }); }
};

// The song's chip in the top bar (TopBar.razor, 7 Dec): a name wider than the chip rolls round slowly (a copy follows it so it loops), never cut
// with "…" (owner: "…"); looked at again when the window changes size.
(() => {
  const roll = (chip) => {
    const nm = chip && chip.querySelector(".tc-name"); if (!nm) return;
    const sp = nm.firstElementChild; if (!sp.dataset.t) sp.dataset.t = sp.textContent;
    sp.textContent = sp.dataset.t; nm.classList.remove("roll");
    if (nm.clientWidth > 0 && sp.offsetWidth > nm.clientWidth + 1) {
      sp.textContent = sp.dataset.t + "   ·   " + sp.dataset.t + "   ·   "; nm.classList.add("roll"); nm.style.setProperty("--dur", (sp.offsetWidth / 30) + "s");
    }
  };
  window.flacie.chipRoll = (chip) => { if (chip) { delete chip.querySelector(".tc-name span")?.dataset.t; roll(chip); } };
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => roll(document.querySelector(".top-chip")), 150); });
})();

// The top search box's placeholder in whole words that fit (owner, 7 Dec: "…"): the long line, a shorter one,
// or "Search", measured against the box as the window (or the song's chip beside it) changes its width.
(() => {
  const LINES = ["Search songs, albums, artists, or music to download", "Search songs, albums, artists", "Search", ""];
  const ctx = document.createElement("canvas").getContext("2d");
  const fit = () => {
    for (const box of document.querySelectorAll(".top-search input[type=search], .top-search input")) {
      const cs = getComputedStyle(box); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
      const pick = LINES.find((l) => ctx.measureText(l).width <= room) ?? "";
      if (box.placeholder !== pick) box.placeholder = pick;
    }
  };
  let t; const soon = () => { clearTimeout(t); t = setTimeout(fit, 80); };
  addEventListener("resize", soon);
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true });
  soon();
})();

// Every other box's placeholder in whole words that fit too (8 Dec: the Songs list's "Search songs by title, artist or a" at 360 px): the words
// that fit, from the start, without a dangling "or", "by", "and" or comma at the end. The page's own placeholder is kept in data-full, so Blazor
// setting it again (another tab) is taken as the new full line.
(() => {
  const ctx = document.createElement("canvas").getContext("2d");
  const TAIL = /[\s,;:–-]+(or|and|by|of|to|for|in|the|a|&)?\s*$/i;
  const fitOne = (box) => {
    const now = box.getAttribute("placeholder") ?? "";
    if (now !== box.dataset.pick) box.dataset.full = now;
    const full = box.dataset.full ?? "";
    if (!full || !box.clientWidth) return;
    const cs = getComputedStyle(box); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
    let pick = full;
    if (ctx.measureText(full).width > room) {
      const words = full.split(" "); pick = "";
      for (let n = words.length - 1; n >= 1; n--) {
        let c = words.slice(0, n).join(" ");
        for (let i = 0; i < 3; i++) c = c.replace(TAIL, "");
        if (c && ctx.measureText(c).width <= room) { pick = c; break; }
      }
    }
    box.dataset.pick = pick;
    if (now !== pick) box.setAttribute("placeholder", pick);
  };
  const fit = () => { for (const box of document.querySelectorAll("input[placeholder]:not(.top-search input), textarea[placeholder]")) fitOne(box); };
  let t; const soon = () => { clearTimeout(t); t = setTimeout(fit, 80); };
  addEventListener("resize", soon);
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["placeholder"] });
  soon();
})();

// "What's this song?" in quick checks (owner, 7 Dec: "…"): the recording runs on, and what has
// been heard so far goes to /api/recognise after 2.5 s and then every 2.5 s (one check at a time), each answer handed to the page (net.Heard),
// which says whether it is sure; the listening stops at once when it is, or after 30 s. A tab's sound is one stream, shared once.
window.flacie.recogniseLive = async (net, tab) => {
  let stream;
  try { stream = tab ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }) : await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return JSON.stringify({ error: tab ? "No tab sound was shared." : "The microphone wasn't allowed." }); }
  const audio = new MediaStream(stream.getAudioTracks());
  if (!audio.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); return JSON.stringify({ error: "That tab is sharing no sound." }); }
  const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(audio).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const tick = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); net.invokeMethodAsync("Level", m / 128).catch(() => { }); }, 100);
  const rec = new MediaRecorder(audio); const parts = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
  rec.start(500);
  const t0 = performance.now();
  let done = false, busy = false, nextAt = 2500, lastError = null, answers = 0;
  const check = async () => {
    busy = true;
    try {
      const res = await fetch("/api/recognise", { method: "POST", body: new Blob(parts, { type: rec.mimeType }), credentials: "same-origin" });
      const text = res.ok ? await res.text() : JSON.stringify({ error: "FLACie couldn't check it (" + res.status + ")." });
      if (res.ok) answers++; else lastError = text;
      if (res.ok && await net.invokeMethodAsync("Heard", text)) done = true;
    } catch { lastError = JSON.stringify({ error: "FLACie couldn't be reached." }); }
    busy = false;
  };
  while (!done) {
    await new Promise(r => setTimeout(r, 100));
    if (await net.invokeMethodAsync("Stopped").catch(() => true)) break;
    const t = performance.now() - t0;
    if (t >= 30000) break;
    if (!busy && t >= nextAt && parts.length) { nextAt = t + 2500; check(); }
  }
  // the last check, if one is still out
  while (busy) await new Promise(r => setTimeout(r, 100));
  try { rec.stop(); } catch { }
  clearInterval(tick); stream.getTracks().forEach(t => t.stop()); ctx.close();
  return answers ? JSON.stringify({ ok: true }) : (lastError ?? JSON.stringify({ error: "FLACie couldn't hear anything." }));
};

// The player bar swipes away (owner, 7 Dec: "…"), as the phone's mini player
// (NowPlayingUi.kt ModernMiniPlayer): it follows the finger, or a mouse drag, anywhere on the page and turns into the song's chip on the way (owner,
// 20 Dec, 3f5); let go past a third of its width, 140 px up, or with a flick, and it flies to the chip's place at the top (PlayerBar.TuckFromSwipe);
// else it springs back. A tap stays a tap, the seek lines and the volume are left alone, and only a clear pull sideways or up picks it up. The first time the bar shows, a word on it (once ever, in this browser).
(() => {
  let ref = null, g = null, eat = false;
  const SKIP = "input, select, textarea, [contenteditable], .seek, .vol, .bar-menu, .bar-tuck-key";
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
  // How much of the chip it is by now, 0 to 1: it starts to turn 24 px from home and is the chip 224 px away (BarDrag.morph in the phone app).
  const morph = (dx, dy) => { const k = Math.min(1, Math.max(0, (Math.hypot(dx, dy) - 24) / 200)); return k * k * (3 - 2 * k); };
  // The chip it turns into: a picture of it, over the page. The real one is only there once the bar is put away.
  const said = (bar) => [".bar-text b", ".bar-text small"].map((q) => bar.querySelector(q)?.textContent?.trim()).filter(Boolean).join(" \u00b7 ");
  const dress = (el, bar) => {
    const art = bar.querySelector(".cover"), [pic, name] = el.children; name.textContent = said(bar); pic.replaceChildren();
    if (art) { const c = art.cloneNode(true); c.removeAttribute("id"); c.removeAttribute("style"); pic.append(c); }
    // the name takes the room there is while the shape is still wide; as the chip it has the chip's own (24 Dec: a word fell off halfway, beside an empty half)
    if (el.isConnected) { name.style.flexBasis = ""; name.style.whiteSpace = "nowrap"; name.style.flexBasis = Math.max(parseFloat(getComputedStyle(name).flexBasis) || 0, Math.ceil(name.scrollWidth) + 1) + "px"; name.style.whiteSpace = ""; }
  };
  const ghostOf = (bar) => {
    const el = document.createElement("div"); el.className = "bar-ghost"; el.setAttribute("aria-hidden", "true"); el.inert = true;
    el.append(document.createElement("span"), document.createElement("b"));
    el.style.cssText = getComputedStyle(bar).getPropertyValue("--np-accent") ? "--np-accent:" + getComputedStyle(bar).getPropertyValue("--np-accent") : "";
    document.body.append(el); dress(el, bar); return el;
  };
  const put = (s, dx, dy) => {
    const k = morph(dx, dy), { r, cw, ch } = s, w = r.width + (cw - r.width) * k, h = r.height + (ch - r.height) * k;
    // narrower and lower, and always under the finger
    const left = Math.max(0, Math.min(r.width - w, s.grab - w / 2)), top = (r.height - h) / 2;
    s.bar.style.translate = dx + "px " + dy + "px";
    s.bar.style.clipPath = k ? `inset(${top}px ${r.width - w - left}px ${top}px ${left}px round ${18 + k}px)` : "";
    // the chip's body comes up over the bar at the bar's own size and shrinks with it: its edge shows all the way. The bar's words go, then the chip's come
    s.face.style.opacity = String(Math.max(0, 1 - k * 3.5)); s.bar.style.opacity = k < .3 ? "1" : "0";
    s.gx = r.left + dx + left; s.gy = r.top + dy + top;
    Object.assign(s.ghost.style, { translate: s.gx + "px " + s.gy + "px", width: w + "px", height: h + "px", opacity: String(Math.min(1, k / .25)) });
    s.ghost.style.setProperty("--in", String(Math.min(1, Math.max(0, (k - .12) / .3))));
  };
  // far enough to be put away when it is let go, held still (a flick has its own rule)
  const far = (s) => -s.dy > 140 || Math.abs(s.dx) > s.w / 3;
  const clear = (s) => { for (const p of ["translate", "opacity", "clipPath"]) s.bar.style[p] = ""; s.face.style.opacity = s.face.style.transition = ""; };
  window.flacie.barSwipe = (r) => {
    ref = r;
    if (!r) return;
    let seen = null; try { seen = localStorage.getItem("flacie.barSwipeHint"); } catch { }
    if (seen) return;
    try { localStorage.setItem("flacie.barSwipeHint", "1"); } catch { }
    // the hint: a small line over the bar for a few seconds while the bar leans one way and back, the way it goes (not a toast: that would push
    // out whatever the page itself has just said)
    setTimeout(() => {
      const bar = document.querySelector(".player:not(.docked)"); if (!bar) return;
      const tip = document.createElement("div"); tip.className = "bar-swipe-hint"; tip.setAttribute("role", "status");
      tip.textContent = "Swipe the bar left or right to tuck it away at the top";
      document.body.appendChild(tip);
      if (!still()) bar.animate([{ translate: "0 0" }, { translate: "-8px 0" }, { translate: "0 0" }, { translate: "8px 0" }, { translate: "0 0" }], { duration: 1100, easing: "ease-in-out" });
      setTimeout(() => { tip.classList.add("going"); setTimeout(() => tip.remove(), 400); }, 4500);
    }, 1500);
  };
  addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button > 0) return;   // (also before the server has said hello: the pull was a tap then, and opened Now Playing, 24 Dec)
    const bar = e.target.closest?.(".player");
    if (!bar || bar.classList.contains("docked") || e.target.closest(SKIP)) return;
    g = { bar, id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, on: false, pts: [[e.timeStamp, e.clientX, e.clientY]] };
  }, true);
  addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.on) {
      // dragged up it goes into the chip too (owner, 19 Dec, 3c0: "…"): only a clear
      // 24 px mostly-upward drag counts; down, or a slant, is the page's scroll
      if (dy > 10 && dy > Math.abs(dx)) { g = null; return; }
      if (!(-dy > 24 && -dy > Math.abs(dx) * 1.5) && !(Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5)) { if (Math.abs(dx) > 24 || -dy > 24) g = null; return; }
      g.on = true; g.bar.getAnimations().forEach((a) => { if (a instanceof CSSTransition) a.finish(); });
      g.face = g.bar.querySelector(".bar") ?? g.bar; g.r = g.bar.getBoundingClientRect(); g.w = g.r.width || innerWidth; g.grab = g.x0 - g.r.left;
      g.ghost = ghostOf(g.bar); g.cw = g.ghost.offsetWidth; g.ch = g.ghost.offsetHeight;
      g.bar.dataset.swiping = ""; g.bar.style.transition = "";
      g.bar.getAnimations().forEach((a) => { if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.cancel(); });   // (the hint's lean)
      try { g.bar.setPointerCapture(e.pointerId); } catch { }
      getSelection()?.removeAllRanges();
    }
    g.dx = dx; g.dy = dy; put(g, dx, dy);
    if (said(g.bar) !== g.ghost.children[1].textContent) dress(g.ghost, g.bar);   // the next song began while it was carried
    // a light tick where letting go starts to put it away, and where it stops to: felt, so the eyes can stay on the page
    if (far(g) !== !!g.far) { g.far = !g.far; try { navigator.vibrate?.(8); } catch { } }
    g.pts.push([e.timeStamp, e.clientX, e.clientY]); while (g.pts.length > 2 && e.timeStamp - g.pts[0][0] > 100) g.pts.shift();
    e.preventDefault();
  }, true);
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const s = g; g = null;
    if (!s.on) return;   // a tap: left to the bar
    // the click that ends a swipe is not a click on what it started on
    eat = true; setTimeout(() => { eat = false; }, 350);
    // its speed (px per ms) over the last tenth of a second, and at least the last step of the move (a slow stream of moves still has one); a
    // finger held still before it lets go is no flick
    const k = Math.max(0, Math.min(s.pts.length - 2, s.pts.findIndex((p) => e.timeStamp - p[0] <= 100)));
    const [t0, x0, y0] = s.pts[k], v = (e.clientX - x0) / Math.max(16, e.timeStamp - t0), vy = (e.clientY - y0) / Math.max(16, e.timeStamp - t0);
    // up needs a real pull: 140 px, or a quick flick that has gone 60 px; a short or slow lift springs back (owner, 20 Dec 3e0: "…")
    const away = !!ref && e.type === "pointerup" && (far(s) || (vy < -1.2 && -s.dy > 60) || (Math.abs(v) > 0.5 && Math.abs(v) > Math.abs(vy) && Math.sign(v) === Math.sign(s.dx)));
    delete s.bar.dataset.swiping;
    if (away) {
      ref?.invokeMethodAsync("TuckFromSwipe").catch(() => { });
      // the bar is the chip already: it goes out where it is, and is back in its own place, unseen, once it is put away
      s.bar.style.transition = still() ? "none" : "opacity .1s"; s.bar.style.opacity = "0"; s.ghost.style.opacity = "1"; s.ghost.style.setProperty("--in", "1");
      let n = 0;
      const back = () => {
        if (s.bar.classList.contains("docked") || ++n > 40 || !s.bar.isConnected) { s.bar.style.transition = "none"; clear(s); requestAnimationFrame(() => { s.bar.style.transition = ""; }); }
        else setTimeout(back, 25);
      };
      setTimeout(back, 100);
      // and the chip flies to where the real one has just come up, which shows as it lands
      let m = 0;
      const land = () => {
        const chip = document.querySelector(".topbar .top-chip");
        if (!chip && ++m < 30) { setTimeout(land, 25); return; }
        if (!chip || still()) { s.ghost.remove(); return; }
        chip.style.visibility = "hidden";
        const to = { left: chip.offsetLeft, width: chip.offsetWidth };
        for (let p = chip.offsetParent; p; p = p.offsetParent) to.left += p.offsetLeft;
        const t = chip.closest(".topbar").getBoundingClientRect(), y = t.top + (t.height - s.ch) / 2;
        const fly = s.ghost.animate([{ translate: `${s.gx}px ${s.gy}px`, width: s.ghost.offsetWidth + "px", height: s.ghost.offsetHeight + "px" }, { translate: `${to.left}px ${y}px`, width: to.width + "px", height: s.ch + "px" }], { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "forwards" });
        fly.onfinish = fly.oncancel = () => { chip.style.visibility = ""; chip.style.animation = "none"; s.ghost.remove(); };
      };
      land();
    } else {
      const calm = still(), t = "cubic-bezier(.3, 1.2, .5, 1)";
      s.ghost.style.transition = calm ? "none" : "opacity .12s"; s.ghost.style.opacity = "0"; setTimeout(() => s.ghost.remove(), 160);
      s.bar.style.transition = calm ? "none" : `translate .34s ${t}, clip-path .3s ${t}, opacity .12s`;
      s.face.style.transition = calm ? "none" : "opacity .2s .08s"; s.face.style.opacity = ""; s.bar.style.translate = ""; s.bar.style.opacity = ""; s.bar.style.clipPath = "inset(0 round 18px)";
      setTimeout(() => { if (s.bar.dataset.swiping === undefined) { s.bar.style.transition = s.face.style.transition = ""; s.bar.style.clipPath = ""; } }, 380);
    }
  };
  addEventListener("pointerup", end, true);
  addEventListener("pointercancel", end, true);
  // Escape while it is carried: home it goes, whatever is let go later
  addEventListener("keydown", (e) => { if (e.key !== "Escape" || !g?.on) return; e.preventDefault(); e.stopPropagation(); const id = g.id; end({ type: "pointercancel", pointerId: id, timeStamp: e.timeStamp, clientX: g.x0 + g.dx, clientY: g.y0 + g.dy }); addEventListener("pointerup", () => { eat = true; setTimeout(() => { eat = false; }, 350); }, { capture: true, once: true }); }, true);
  addEventListener("click", (e) => { if (eat) { eat = false; e.stopPropagation(); e.preventDefault(); } }, true);
  // a cover picture would start the browser's own picture drag under a mouse
  addEventListener("dragstart", (e) => { if (e.target.closest?.(".player")) e.preventDefault(); }, true);
})();

// A menu opens as the mouse goes down, not when it comes up again (3e8, 22 Dec): a press lasts about a tenth of a second, and the trip to the server came on top
// of it. Only what opens something, only a mouse (a finger may be about to scroll), and not in the player bar, which can be carried away by its buttons too.
(() => {
  let pressed = null;
  document.addEventListener("pointerdown", (e) => {
    pressed = null;
    if (!e.isTrusted || e.pointerType !== "mouse" || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !("live" in document.documentElement.dataset)) return;
    const b = e.target.closest?.("button[aria-haspopup][aria-expanded=false]");
    if (!b || b.disabled || b.closest(".player")) return;
    pressed = b;
    b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY }));
  });
  // the click of the same press is that one: it would close it again
  window.addEventListener("click", (e) => { if (!e.isTrusted || !pressed || !e.detail) return; const mine = pressed === e.target || pressed.contains(e.target); pressed = null; if (mine) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
})();

// Escape pressed before the menu is there (it is still on its way from the server): it is closed as it comes, instead of standing open by itself (3f7, 23 Dec)
(() => {
  let asked = null, at = 0;
  document.addEventListener("click", (e) => { const b = e.target.closest?.("button[aria-haspopup][aria-expanded=false]"); if (b) { asked = b; at = performance.now(); } }, true);
  document.addEventListener("keydown", (e) => {
    const b = asked;
    if (e.key !== "Escape" || !e.isTrusted || !b || performance.now() - at > 1500 || b.getAttribute("aria-expanded") !== "false") return;
    asked = null;
    const off = () => { look.disconnect(); clearTimeout(end); document.removeEventListener("click", again, true); };
    const again = (c) => { if (b.contains(c.target)) off(); };   // pressed once more meanwhile: that press counts
    const look = new MutationObserver(() => { if (b.getAttribute("aria-expanded") !== "true") return; off(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    const end = setTimeout(off, 3000);
    look.observe(b, { attributes: true, attributeFilter: ["aria-expanded"] });
    document.addEventListener("click", again, true);
  }, true);
})();

// The rolling words (owner, 7 Dec: "…"): words that must stay on one line (the bar's song, a page's title in the
// top bar, Now Playing's artist, a dial's label...) slide slowly to their end and back when they are wider than their box, never cut with "…". Rows
// and cards wrap instead (the CSS). Only the box's own scroll moves, so Blazor's text is never touched; with less motion asked for, they wrap.
(() => {
  const ROLL = [".bar-text b", ".bar-text small", ".rn-text b", ".dd-val", ".graph-song b", ".graph-song small", ".dl-activity span", ".home-hero-actions .carry-title",
    ".home-now-text b", ".home-now-text > span", ".car-artist", ".frame-title", ".ls-where", ".ls-artist", ".dj-bar-dj span",
    ".ls-stage .ls-peek b", ".ls-side .ls-peek b", ".ls-dock-next .ls-peek b", ".ls-dock-next .ls-peek small", ".ls-side-song b", ".ls-side-song small", ".orbit-title", ".orbit-sub", ".opair-title", ".opair-sub",
    ".vdial-stats dd", ".pl-stats dd", ".odial-label-text b", ".odial-label-text small", ".ocap-text small"].join(",");
  const SPEED = 28, WAIT = 1600;   // px a second; ms still at each end
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
  const rolling = new Map();   // element -> { over, x, dir, until }
  let raf = 0, last = 0, rest = 0;
  const ask = () => { clearTimeout(rest); rest = 0; raf ||= requestAnimationFrame(step); };
  const step = (t) => {
    clearTimeout(rest); rest = 0; let wake = Infinity;
    raf = 0; const dt = last ? Math.min(100, t - last) : 0; last = t;
    for (const [el, s] of rolling) {
      if (!el.isConnected) { rolling.delete(el); continue; }
      if (t < s.until) { wake = Math.min(wake, s.until); continue; }
      wake = 0; s.x += s.dir * SPEED * dt / 1000;   // (the first frame after a rest moves nothing: an end counts only when it goes there, or it rests there for ever)
      if (s.dir > 0 && s.x >= s.over) { s.x = s.over; s.dir = -1; s.until = t + WAIT; } else if (s.dir < 0 && s.x <= 0) { s.x = 0; s.dir = 1; s.until = t + WAIT; }
      el.scrollLeft = s.x;
    }
    // (while they all stand still at an end it waits for the first to go on: no frames for nothing, 4t4)
    if (!rolling.size) last = 0; else if (wake > t) { last = 0; rest = setTimeout(ask, wake - t); } else raf = requestAnimationFrame(step);
  };
  const look = () => {
    const calm = still();
    for (const el of document.querySelectorAll(ROLL)) {
      if (!el.clientWidth) continue;
      const over = el.scrollWidth - el.clientWidth;
      if (over > 1 && !calm) {
        const s = rolling.get(el);
        if (s) { s.over = over; if (s.x > over) s.x = over; }
        else { rolling.set(el, { over, x: 0, dir: 1, until: performance.now() + WAIT }); el.scrollLeft = 0; }
        if (el.dataset.roll !== "on") el.dataset.roll = "on";
      } else if (over > 1) { if (el.dataset.roll !== "wrap") el.dataset.roll = "wrap"; }
      else if (el.dataset.roll === "on" || (el.dataset.roll === "wrap" && !calm)) { rolling.delete(el); el.scrollLeft = 0; delete el.dataset.roll; }
    }
    if (rolling.size) ask();
  };
  let timer = 0;
  const soon = () => { if (!timer) timer = setTimeout(() => { timer = 0; look(); }, 250); };
  new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  addEventListener("resize", soon);
  // (asked once the page is in: asking for the fonts while it still loads makes the browser lay the half-read page out on the spot, 3y7)
  addEventListener("load", () => document.fonts?.ready.then(soon));
  soon();
})();

// The song's chip at the top is only tapped (Now Playing grows out of it) or held (play / pause); Now Playing pulled down is what brings the bar back
// (owner, 16 Dec: "…"). Pulling the
// chip itself did that before. motion.js calls untuck as the pulled player lands in the bar's place
window.flacie.chipHome = ref => { window.flacie.untuck = () => ref.invokeMethodAsync("UntuckFromPull").catch(() => { }); };

/* ---- a song menu opens by the button that opened it (owner, 15 Dec: "…"): pinned beside the ⋯ or + with the menu open,
   below it, or above when there is no room, kept on screen, and it grows out of that button ---- */
(() => {
  const place = (m) => {
    const host = m.parentElement; if (!host || innerWidth <= 760 || m.closest(".np, .ls") && !m.matches(".song-sheet")) return;   // Now Playing's small ones are placed by its own rules; a phone width gets a sheet
    const btn = [...host.querySelectorAll(':scope > [aria-expanded="true"], :scope > .k-plus')].pop() || host.querySelector('[aria-expanded="true"]');
    if (!btn) return;
    // (the button by its own size: under the mouse it is drawn a few pixels bigger and higher (moves.js), and the menu jumped by those when it was placed again)
    const g = btn.getBoundingClientRect(), lift = getComputedStyle(btn).translate.split(" ").map(parseFloat), bx = g.left + g.width / 2 - (lift[0] || 0), by = g.top + g.height / 2 - (lift[1] || 0), bw = btn.offsetWidth || g.width, bh = btn.offsetHeight || g.height;
    const b = { left: bx - bw / 2, right: bx + bw / 2, top: by - bh / 2, bottom: by + bh / 2, width: bw }, vw = innerWidth, vh = innerHeight, pad = 8;
    m.style.position = "fixed"; m.style.right = "auto"; m.style.bottom = "auto"; m.style.zIndex = "300";
    // its full height first; then as tall as the room on the side it opens to, and its rows scroll (it neither covers its button nor runs off the screen).
    // (its own size, not the size on screen: it is still growing out of the button)
    m.style.maxHeight = (vh - 2 * pad) + "px";
    // (the song menu, 4d7: its own rows are always all in sight, over its button where the window is too low; a longer panel beside it moves up or down by itself)
    const panels = m.classList.contains("song-sheet"), root = panels && m.querySelector(".sm-root"); if (panels) m.style.setProperty("--sm-h", (vh - 2 * pad) + "px");
    const w = m.offsetWidth, full = root ? root.offsetHeight : m.offsetHeight, was = m._at;
    const below = vh - b.bottom - pad - 6, above = b.top - pad - 6, down = panels && m.dataset.down ? m.dataset.down === "1" : below >= full || below >= above;
    if (panels) { m.dataset.down = down ? "1" : "0"; m.toggleAttribute("data-up", !down); }   // (a taller panel beside it never makes the menu change sides)
    const h = Math.min(full, vh - 2 * pad, root ? full : Math.max(down ? below : above, 320));
    m.style.maxHeight = h + "px";
    const top = down ? Math.min(b.bottom + 6, vh - pad - h) : Math.max(pad, b.top - 6 - h);
    if (panels) for (const p of m.querySelectorAll(".sm-p:not(.sm-root)")) {
      const off = down ? vh - pad - top - p.offsetHeight : top + h - pad - p.offsetHeight, by = Math.min(0, off) + "px";
      p.style.marginTop = down ? by : ""; p.style.marginBottom = down ? "" : by;
      if (!sized.has(p)) { sized.add(p); grew.observe(p); }
    }
    const left = Math.max(pad, Math.min(b.right - w, vw - pad - w));
    m.style.left = left + "px"; m.style.top = top + "px";
    // a moved or animated row makes "fixed" count from the row, not the window: measure where it landed and shift by the difference
    // (where its corner would be without the growing: that scales it round its origin)
    const c = getComputedStyle(m), k = c.scale === "none" ? 1 : parseFloat(c.scale), t = new DOMMatrix(c.transform === "none" ? undefined : c.transform), [ox, oy] = c.transformOrigin.split(" ").map(parseFloat);
    const box = m.getBoundingClientRect(), got = { left: box.left - ox - k * (t.e - ox * t.a), top: box.top - oy - k * (t.f - oy * t.d) };
    if (Math.abs(got.left - left) > 1 || Math.abs(got.top - top) > 1) {
      m.style.left = (2 * left - got.left) + "px"; m.style.top = (2 * top - got.top) + "px";
      // (a list still sliding in, a slow moment: when that row stands still "fixed" counts from the window again, and the menu flew off the top of the screen, 23 Dec;
      // one that is over but keeps its last state is still listed and says so at once: waited for, it placed the menu for ever and the page froze)
      for (let e = host; e && e !== document.body; e = e.parentElement) for (const a of e.getAnimations()) if (a.playState !== "finished" && !waits.has(a)) { waits.add(a); a.finished.catch(() => { }).then(() => { waits.delete(a); if (m.isConnected) place(m); }); }
    }
    m._at = [left, top];
    // it grows out of the tap (motion.js): moved while it does, that point stays where it was on the screen
    const o = m.dataset.grown && was && m.style.transformOrigin.split(" ").map(parseFloat);
    m.style.transformOrigin = o ? `${o[0] + was[0] - left}px ${o[1] + was[1] - top}px` : (b.left + b.width / 2 - left) + "px " + (down ? "0px" : h + "px");
    if (!sized.has(m)) { sized.add(m); grew.observe(m); }
    if (root && !sized.has(root)) { sized.add(root); grew.observe(root); }   // (the menu round it keeps its size when its own rows grow)
  };
  // some of its rows come a moment after it opens: placed again when it gets longer, or its last rows were under the screen's edge
  const sized = new WeakSet(), size = new WeakMap(), waits = new WeakSet();
  const grew = new ResizeObserver(es => { for (const { target: m } of es) { if (!m.isConnected) { grew.unobserve(m); continue; } const k = m.offsetWidth + "x" + m.offsetHeight, old = size.get(m); size.set(m, k); if (old !== k) place(m.closest(".menu.nps") || m); } });
  // the keyboard goes along into a panel that opens (4d7), and back to the row that opened it when that one goes again. No on-screen keyboard: a finger's focus never lands in a field
  const from = new WeakMap(), shown = (e) => e.isConnected && e.offsetParent;
  const into = (p) => {
    const m = p.closest(".song-sheet:not(.m-ghost)"); if (!m) return; if (innerWidth > 760) place(m);
    from.set(p, [...m.querySelectorAll('.sm-r[aria-expanded="true"]')].filter((r) => !p.contains(r)).pop());
    const to = [...p.querySelectorAll("button:not(:disabled), a[href], input")].find((e) => shown(e) && !(e.matches("input") && matchMedia("(pointer: coarse)").matches));
    if (!to) p.tabIndex = -1; (to || p).focus({ preventScroll: true });
  };
  const outOf = (p, m) => { const r = from.get(p); if (r && shown(r) && m.isConnected && !m.contains(document.activeElement)) r.focus({ preventScroll: true }); };
  const seen = (root) => { if (!(root instanceof Element)) return; if (root.matches(".sm-p")) into(root); if (root.matches(".menu.nps")) place(root); root.querySelectorAll?.(".menu.nps").forEach(place); };
  try { new MutationObserver(ms => { for (const m of ms) for (const n of m.removedNodes) if (from.has(n)) outOf(n, m.target); for (const m of ms) for (const n of m.addedNodes) seen(n); }).observe(document.documentElement, { childList: true, subtree: true }); } catch { }
  addEventListener("resize", () => document.querySelectorAll(".menu.nps").forEach(place));
  // Now Playing's own menus open upwards from its buttons: kept under the window's top edge, also when their last rows come later (keepIn, 3r5)
  const NP = ".np-menu:not(.m-ghost), .ls-volpill-pop:not(.m-ghost)", keep = (m) => window.flacie.keepIn(m), taller = new ResizeObserver(es => { for (const { target: m } of es) if (m.isConnected) keep(m); else taller.unobserve(m); });
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof Element && n.matches(NP)) { keep(n); taller.observe(n); } }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("resize", () => document.querySelectorAll(NP).forEach(m => { m.style.removeProperty("max-height"); keep(m); }));
})();

// A song swiped right or left with a finger (owner, 17 Dec, 1y4), as the phone's rows (Gestures.kt SwipeRow): off until Settings says what each way does.
// The row follows the finger, what it will do shows in the room it leaves, and past 88 px it is done when let go; else it springs back. A mouse keeps
// its drag for the rows that scroll, up and down is the page's scroll, and the screen's very edge is the browser's own Back.
(() => {
  const FAR = 88, MOST = 132, EDGE = 24;
  const WHAT = { 1: ["Play next", "queue", "#2a5fb0"], 2: ["", "heart", "#d9427a"], 3: ["Add to queue", "plus", "#2a5fb0"] };
  let ref = null, g = null, eat = false;
  window.flacie.rowSwipe = (r) => { ref = r; };
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
  const does = () => { try { const p = JSON.parse(window.flacieUi.get()); return { r: +p.swipeR || 0, l: +p.swipeL || 0 }; } catch { return { r: 0, l: 0 }; } };
  const panel = (s, act) => {
    s.panel?.remove(); s.act = act; const [label, icon, colour] = WHAT[act]; const heart = s.row.querySelector('button[aria-label$="liked songs"]');
    const b = document.createElement("span"); b.className = "row-act"; b.setAttribute("aria-hidden", "true"); b.style.background = colour;
    b.innerHTML = window.flacieIcons?.svg?.[icon] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${window.flacieIcons.svg[icon]}</svg>` : ""; const w = document.createElement("b"); w.textContent = label || heart?.getAttribute("aria-label") || "Add to liked songs"; b.append(w);
    s.row.append(b); s.panel = b;
  };
  addEventListener("pointerdown", (e) => {
    if (g || e.pointerType !== "touch" || !e.isPrimary || !ref || !document.documentElement.classList.contains("pref-rowswipe")) return;
    const row = e.target.closest?.(".track[data-song]"); if (!row || e.target.closest("input, .menu, [role=menu]") || e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
    g = { row, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, on: false, act: 0, does: does() };
  }, true);
  addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 10) return;
      if (!(dx > 0 ? g.does.r : g.does.l)) { g = null; return; }
      g.on = true; g.row.classList.add("row-swiping"); g.row.style.transition = "none";
      try { g.row.setPointerCapture(e.pointerId); } catch { }
    }
    const act = dx > 0 ? g.does.r : g.does.l; g.x = act ? Math.max(-MOST, Math.min(MOST, dx * .9)) : 0;
    if (act && (act !== g.act || (g.x > 0) !== g.right)) { panel(g, act); g.right = g.x > 0; g.panel.classList.toggle("left", !g.right); }
    g.row.style.translate = g.x + "px 0";
    if (g.panel) { g.panel.style.width = Math.abs(g.x) + "px"; g.panel.classList.toggle("armed", Math.abs(g.x) >= FAR); }
    e.preventDefault();
  }, true);
  const end = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const s = g; g = null; if (!s.on) return;
    eat = true; setTimeout(() => { eat = false; }, 350);   // the click that ends a swipe plays nothing
    if (e.type === "pointerup" && Math.abs(s.x) >= FAR) { ref?.invokeMethodAsync("RowSwiped", s.row.dataset.song, s.act).catch(() => { }); if (s.panel) window.flacieMotion?.sparks?.(s.panel); }
    const calm = still(); const t = calm ? "none" : ".34s cubic-bezier(.3, 1.2, .5, 1)";
    s.row.style.transition = calm ? "none" : "translate " + t; s.row.style.translate = "0 0"; if (s.panel) { s.panel.style.transition = calm ? "none" : "width " + t; s.panel.style.width = "0"; }
    setTimeout(() => { s.panel?.remove(); if (g?.row === s.row) return; s.row.classList.remove("row-swiping"); s.row.style.transition = ""; s.row.style.translate = ""; }, calm ? 0 : 360);
  };
  addEventListener("pointerup", end, true); addEventListener("pointercancel", end, true);
  addEventListener("click", (e) => { if (eat) { eat = false; e.stopPropagation(); e.preventDefault(); } }, true);
})();

// Search pressed on a touch screen's keyboard: the keyboard goes, so the results have the screen (3t5). With a mouse and keys the box keeps the cursor
addEventListener("submit", (e) => { if (e.target.matches?.("form.top-search") && matchMedia("(pointer: coarse)").matches) e.target.querySelector("input")?.blur(); }, true);
// While typing there, the top result is brought above the keyboard once it is drawn: the page moves up by what is missing, the box stays in view (3t5)
let topResultLook = 0;
addEventListener("input", (e) => {
  const box = e.target.closest?.(".page-search"); if (!box || !matchMedia("(pointer: coarse)").matches) return;
  clearInterval(topResultLook); let looks = 0;
  topResultLook = setInterval(() => {
    const card = document.querySelector('section[aria-label="Top result"] .sr-hero');
    if (++looks > 12 || !box.contains(document.activeElement)) return clearInterval(topResultLook);
    if (!card) return;
    const missing = card.getBoundingClientRect().bottom + 8 - (window.visualViewport?.height ?? innerHeight), room = box.getBoundingClientRect().top - 8;
    if (missing > 1 && room > 1) scrollBy({ top: Math.min(missing, room), behavior: "instant" });
  }, 250);
}, true);

// A button pressed before the page is live (the server draws the page first, its buttons work once the connection is up: a moment here, seconds on a
// weak signal) did nothing, so the profile button "sometimes doesn't work" (3t8). The last such press is kept and done as soon as the page is live
// (MainLayout says so), on the same button, once, and only on the page it was pressed on. Links and forms work without the connection and are left alone.
(() => {
  let live = false, early = null, down = null, wait = 0;
  const name = (b) => (b.getAttribute("aria-label") || b.textContent || "").replace(/\s+/g, " ").trim();
  const same = (n) => [...document.querySelectorAll("button")].filter((b) => name(b) === n);
  const kept = (e) => {
    const b = e.target.closest?.("button");
    if (!b || b.disabled || b.hasAttribute("onclick") || b.type === "submit" && b.form || !name(b)) return null;
    return { name: name(b), at: same(name(b)).indexOf(b), when: performance.now(), page: location.href, el: b };
  };
  const again = (p) => {
    if (!p || performance.now() - p.when > 15000) return;
    // (the page's own part can come a moment after the frame round it)
    const until = performance.now() + 3000; let done = false; addEventListener("pointerdown", () => { done = true; }, { capture: true, once: true });
    const press = () => {
      if (done || location.href !== p.page) return;
      const b = same(p.name)[p.at];
      if (b && !b.disabled) b.click(); else if (performance.now() < until) setTimeout(press, 100);
    };
    press();
  };
  addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    if (e.target.closest?.("button")) clearTimeout(wait);
    if (!live) early = kept(e);
  }, true);
  // Pressed before, let go after: the live page has put another button in its place meanwhile, and a mouse makes no click of that (23 Dec). A finger mostly
  // does, on the new one, so a click that still comes is the press.
  addEventListener("pointerdown", (e) => { clearTimeout(wait); down = live || !e.isTrusted || e.button ? null : kept(e); }, true);
  addEventListener("pointercancel", () => { down = null; }, true);
  addEventListener("pointerup", (e) => {
    const p = down; down = null;
    if (!p || p.el.isConnected || !same(p.name)[p.at]?.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
    wait = setTimeout(() => { if (live) again(p); else early = p; }, 80);
  }, true);
  // a button pressed in a page's copy (motion.js, pages kept as they were left), done once the live page is there. Only one of the page itself: its place
  // is counted there, the copy being the first of the two
  window.flacie.pressOf = (b) => name(b) ? { name: name(b), at: same(name(b)).indexOf(b), when: performance.now(), page: location.href, el: b } : null;
  window.flacie.pressAgain = again;
  window.flacie.live = () => {
    if (live) return; live = true; document.documentElement.dataset.live = "";   // (the tests wait for this instead of some seconds)
    const p = early; early = null; again(p);
  };
})();

// 2e5: a page's songs saved to this computer: the browser downloads the zip the server sends (GET /api/save/{token}), the page stays as it is
window.flacieSaveFile = (url) => { const a = document.createElement('a'); a.href = url; a.download = ''; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); };

// Search held asks the DJ (4d1): the question box opens. There is no button of its own on the page (4k8, 25 Dec). The one-time hint is kept in this browser.
flacie.djHold = (() => {
  const KEY = "flacie.djhold";
  const bound = new WeakMap();
  const bind = (el, net) => {
    if (!el || bound.has(el)) return false;
    const stop = new AbortController(), on = (t, e, f, o) => t.addEventListener(e, f, { signal: stop.signal, ...o });
    const tell = (m) => net.invokeMethodAsync(m).catch(() => { });
    // Search held (4d1): the question box. A finger or mouse that goes elsewhere is a scroll or a drag, and the lift after a hold doesn't go to Search
    let from = null, asked = false, wait; const gone = () => { clearTimeout(wait); from = null; };
    const spot = (e) => e.target.closest?.("[data-dj-hold]");
    // on a wide window the box opens by what was held: beside the menu's Search, under the search box (23 Dec: it came up in the far corner). Search in the bar at
    // the foot of a phone has it above the bar
    const beside = (s) => {
      const r = s.getBoundingClientRect(), box = s.dataset.djHold === "box", x = box ? r.left : r.right + 16;
      if (innerWidth < 761 || r.bottom > innerHeight / 2) { delete el.dataset.at; return; }
      el.dataset.at = box ? "box" : "menu"; el.style.setProperty("--at-x", Math.max(12, Math.min(innerWidth - 352, x)) + "px"); el.style.setProperty("--at-y", (box ? r.bottom + 8 : r.top) + "px");
    };
    // the search box (23 Dec) only while it is empty, not on its own buttons; a finger held in the field itself stays the browser's (paste)
    const holds = (e) => { const s = spot(e); return s && (s.dataset.djHold !== "box" || !(s.querySelector("input")?.value || e.target.closest("button") || (e.pointerType === "touch" && e.target.closest("input")))); };
    on(document, "pointerdown", (e) => { gone(); asked = false; if (!holds(e) || e.button !== 0 || !e.isPrimary) return; from = [e.clientX, e.clientY]; const s = spot(e); wait = setTimeout(() => { asked = true; from = null; navigator.vibrate?.(12); beside(s); tell("Asked"); }, 450); }, { capture: true });
    on(document, "pointermove", (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) gone(); }, { capture: true, passive: true });
    for (const n of ["pointerup", "pointercancel", "dragstart"]) on(document, n, gone, { capture: true });
    on(document, "contextmenu", (e) => { if (spot(e) && (asked || from)) e.preventDefault(); }, { capture: true });   // (a right click keeps the browser's own menu)
    on(document, "click", (e) => { if (asked && spot(e)) { asked = false; e.preventDefault(); e.stopPropagation(); } }, { capture: true });
    on(document, "pointerdown", (e) => { if (!el.contains(e.target) && el.classList.contains("open") && !document.querySelector(".djh-spot.on")) tell("Closed"); }, { capture: true });   // (while a button is lit that one is pressed)
    // a touch keyboard covers the page's foot without making the page shorter: how much, so the open box stands on it (4d1, 24 Dec). Zoomed in with two fingers is no keyboard
    const vv = window.visualViewport, keys = () => el.style.setProperty("--kb", `${vv.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop))}px`);
    if (vv) { on(vv, "resize", keys); on(vv, "scroll", keys); keys(); }
    on(document, "keydown", (e) => { if (e.key === "Escape" && el.classList.contains("open")) tell("Closed"); });
    on(document, "dj-ask", () => { delete el.dataset.at; tell("Asked"); });
    on(document, "dj-done", () => { if (el.classList.contains("open")) tell("Closed"); });
    bound.set(el, () => { stop.abort(); clearTimeout(wait); });
    try { if (localStorage.getItem(KEY)) return false; localStorage.setItem(KEY, "1"); } catch { return false; }
    setTimeout(() => tell("TipSeen"), 7000); return true;
  };
  return {
    bind, gone: (el) => { bound.get(el)?.(); bound.delete(el); },
    ask: () => document.dispatchEvent(new Event("dj-ask")),   // Settings' own button for it
    done: () => document.dispatchEvent(new Event("dj-done")),   // the lit button was pressed: the question box goes too
  };
})();

// The DJ helper's light (owner, 18 Dec, 2g5/2g8): the page dims, and a soft rounded light glides from the DJ's box to the button asked about, with a
// label by it. It waits a moment for a page that is still coming in; a part of Now Playing opens the player first. null clears it.
flacie.djSpot = async (spot, label, page) => {
  const ask = flacie.djAsk = (flacie.djAsk || 0) + 1;   // closed or asked again while this one still looks for its button: it stops
  const old = document.querySelector(".djh-spot"), oldLab = document.querySelector(".djh-spot-label");
  if (!spot) { for (const e of [old, oldLab]) if (e) { e.classList.remove("on"); setTimeout(() => e.remove(), 400); } return; }
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== "hidden"; };
  const find = () => [...document.querySelectorAll(`[data-help~="${spot}"]`)].find(seen);
  if (page === "nowplaying" && !document.querySelector(".np.open, .np[open], .np-open") && !find()) document.querySelector("button.bar-song[data-np]")?.click();
  let el = find();
  for (let i = 0; !el && i < 30; i++) { await new Promise((r) => setTimeout(r, 100)); if (ask !== flacie.djAsk) return; el = find(); }
  const from = document.querySelector(".djh-card")?.getBoundingClientRect();
  const light = old || Object.assign(document.createElement("div"), { className: "djh-spot" });
  const lab = oldLab || Object.assign(document.createElement("div"), { className: "djh-spot-label" });
  if (!old) {
    document.body.append(light, lab);
    if (from) Object.assign(light.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" });
    light.getBoundingClientRect();   // start the glide from the DJ button
  }
  if (!el) { lab.textContent = label || ""; light.classList.remove("on"); lab.classList.add("on", "free"); return; }
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  await new Promise((r) => setTimeout(r, 350));
  if (ask !== flacie.djAsk) return;
  const r = el.getBoundingClientRect(), pad = 8;
  Object.assign(light.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
  light.classList.add("on");
  lab.textContent = label || "";
  lab.classList.remove("free");
  const below = r.bottom + 48 < innerHeight;
  Object.assign(lab.style, { left: Math.max(12, Math.min(innerWidth - 12 - Math.min(260, innerWidth - 24), r.left)) + "px", top: (below ? r.bottom + pad + 10 : r.top - pad - 46) + "px" });
  lab.classList.add("on");
  // it follows the button if the page moves under it, and goes when the button is pressed
  const keep = () => { if (!light.isConnected || ask !== flacie.djAsk) { removeEventListener("scroll", keep, { capture: true }); return; } const q = el.getBoundingClientRect(); Object.assign(light.style, { left: q.left - pad + "px", top: q.top - pad + "px" }); };
  addEventListener("scroll", keep, { passive: true, capture: true });
  // ...and so does the question box: it lay over the menu that the button opened (23 Dec, 3z5)
  el.addEventListener("click", () => { if (ask === flacie.djAsk) { flacie.djSpot(null); flacie.djHold.done(); } }, { once: true });
};
// a page broke and was caught (PageGuard): told to the server, as a page whose connection died is
flacie.pageProblem = (shown) => { try { navigator.sendBeacon("/api/diag", new Blob([JSON.stringify({ events: [{ at: Date.now(), kind: "page-broke", text: location.pathname + (shown ? " twice, said" : " put back") }] })], { type: "application/json" })); } catch { } window.__pageBroke = (window.__pageBroke || 0) + 1; };
// "Do it" for a button the helper showed: presses it, as a person would
flacie.djPress = (spot) => { const e = [...document.querySelectorAll(`[data-help~="${spot}"]`)].find((x) => x.getBoundingClientRect().width > 0); if (e) e.click(); };
// the width of an element, for a double tap that skips back on the left half and on on the right (3c1)
window.flacie && (window.flacie.boxW = el => el ? el.getBoundingClientRect().width : 0);

// Home on a PC: the three columns end just above the player bar. Where they start depends on the heading above them (a playing song's is
// taller), so it is measured here and handed to the CSS as --tri-top; measured again whenever the page changes size (the bar going into the chip
// and back, a new song's heading, the window), never on scroll (owner, 20 Dec 3e0).
(() => {
  let queued = false;
  const fit = () => {
    queued = false;
    const t = document.querySelector(".home-hero .home-tri, .home-tri"); if (!t) return;
    // (everything stands as the last time left it: nothing to work out. The columns were laid out from nothing, 30 to 60 ms, each time something else on the page changed
    // its size, also in the middle of a scroll, and once more for the room this itself had given, 4t4)
    if (watched === t && !anew && same(t)) { strip(t); return; }
    const settled = anew; anew = false;
    // (where it stands in the page, not where it is drawn: the page rises as it comes in, and read then it was up to 10 px too low, 5b7)
    let y = 0; for (let e = t; e; e = e.offsetParent) y += e.offsetTop; const top = y + "px";
    if (t.style.getPropertyValue("--tri-top") !== top) t.style.setProperty("--tri-top", top);
    // Home put in again just as it stood (its copy, and the live page that takes the copy's place): it gets what was worked out for it. Worked out again, twice, the page
    // stood still for 0.2 s each time in the middle of its own arrival (5b7)
    const is = watched !== t ? mark(t, top) : "", had = is && known?.is === is ? known : null; if (had) wear(t, had.marks);
    if (watched !== t) { watched = t; fitted = ""; seen.disconnect(); seen.observe(t, { childList: true, characterData: true, subtree: true }); opened.disconnect(); opened.observe(t, { attributes: true, attributeFilter: ["class"] });
      // and once more when its covers and words have come in: measured while they rise, the letters read up to 12 px off on a slow PC (a low window, 26 Dec)
      if (!had?.settled) Promise.allSettled(t.getAnimations({ subtree: true }).filter(a => a.effect?.getComputedTiming().endTime < 1e4).map(a => a.finished)).then(() => { if (watched === t) { fitted = ""; anew = true; soon(); } }); }
    if (had) { strip(t); flacie.homeWorn = (flacie.homeWorn || 0) + 1; }
    else { for (const p of ["--sink", "--past", "--acts", "--trim"]) t.style.removeProperty(p); trim(t); level(t); foot(t); strip(t); longTitles(t); known = { is: mark(t, top), marks: marks(t), settled }; }
    // the room for the songs also changes when only what stands above them does (a heading or the greeting on one more line, a font that came late): the
    // rows were then still cut for the old height and ran 10 px past the column (24 Dec, 4h5)
    const box = t.querySelector(".htri-mid > .htri-sel"); if (box !== sized) { sized = box; room.disconnect(); if (box) for (const x of [box, t.querySelector(".htri-sel-text"), box.querySelector(":scope > ol.tracks")]) if (x) room.observe(x); }   // (all three: the list of a short pick keeps its height, 4i0)
    left = look(t);
  };
  // what a block of Home is, before any fitting: the window, its words and its parts; and all that the fitting writes on it
  let known = null; const WRITES = ["--sink", "--past", "--acts", "--trim", "--grow", "--row", "--cols"], MARKS = ["data-over", "data-short", "data-long", "data-rest", "data-cut", "data-fit"];
  const parts = t => [t, ...t.getElementsByTagName("*")].filter(x => !x.closest(".menu, .m-ghost, .m-pill"));
  const mark = (t, top) => [innerWidth, innerHeight, top, document.documentElement.classList.contains("bar-shown"), !!document.querySelector(".home-hero ~ .shelf .shelf-head"), t.textContent, ...parts(t).map(x => x.className?.baseVal ?? x.className)].join("|");
  const marks = t => parts(t).map(x => [WRITES.map(p => x.style?.getPropertyValue(p) ?? ""), MARKS.map(a => x.getAttribute(a))]);
  const wear = (t, all) => parts(t).forEach((x, i) => {
    WRITES.forEach((p, k) => { const v = all[i][0][k]; if (x.style && x.style.getPropertyValue(p) !== v) v ? x.style.setProperty(p, v) : x.style.removeProperty(p); });
    MARKS.forEach((a, k) => { const v = all[i][1][k]; if (x.getAttribute(a) !== v) v === null ? x.removeAttribute(a) : x.setAttribute(a, v); });
  });
  // what the fitting goes by and what it wrote: the window, every part of the block with its place and size, and where the next row's heading stands
  // (not a song's menu, which hangs in the block but takes no room in it: opened and closed, it had the columns laid out again five times, 60 to 75 ms each. And the
  // place on the page, not in whatever holds it: a row that moves, or has a menu open, holds its own words for that while and nothing had moved, 4t4)
  const look = t => {
    const open = [...t.querySelectorAll(".menu, .m-ghost")], tops = new Map(), top = x => { if (!x) return 0; let y = tops.get(x); if (y === undefined) tops.set(x, y = (x.offsetTop ?? 0) + top(x.offsetParent) + (x.offsetParent?.clientTop ?? 0)); return y; };
    const words = open.reduce((w, m) => w.replace(m.textContent, ""), t.textContent), parts = [t, ...t.getElementsByTagName("*")].filter(x => !open.some(m => m.contains(x)));
    const head = [...document.querySelectorAll(".home-hero ~ .shelf .shelf-head")].find(x => x.offsetParent), out = [innerWidth, innerHeight, [top(t)], words, head, [top(head)], head?.offsetHeight];
    for (const x of parts) out.push(x, [top(x)], x.offsetWidth, x.offsetHeight, x.className?.baseVal ?? x.className, x.hasAttribute("data-over"));
    for (const x of [t, ...t.querySelectorAll("ol.tracks, .htri-tiles")]) out.push(x.getAttribute("style"));
    return out;
  };
  const same = t => { const now = look(t); return !!left && now.length === left.length && now.every((v, i) => v === left[i] || Array.isArray(v) && Array.isArray(left[i]) && Math.abs(v[0] - left[i][0]) <= 1); };   // (a place is a sum of rounded ones: a pixel either way is the same)
  // all three columns end on the same line (3z8, 4a1): as many whole rows of songs as fit, the rest behind Show all, and the random picks in the
  // number of columns that fills the height best with whole rows
  let left = null, anew = false;   // (left: how the last fitting left the block; anew: its covers and words have come in, or the letters: once more whatever it looks like)
  let watched = null, fitted = "", extra = 0, sized = null, chosenFor = 0, highest = 1e6;   // (chosenFor: the height the picks were laid out for)
  const room = new ResizeObserver(() => soon());
  const seen = new MutationObserver(() => soon()), opened = new MutationObserver(() => soon());   // (its songs or cards; Show all)
  const level = t => {
    const ol = t.querySelector(".htri-sel > ol.tracks"), tiles = t.querySelector(".htri-tiles"), wide = matchMedia("(min-width: 761px)").matches, three = matchMedia("(min-width: 1280px)").matches;
    const whole = t.classList.contains("whole"), drawn = ol ? ol.children.length : 0, songs = +ol?.dataset.total || drawn;   // (4v9: a long pick is sent with its first rows only, data-total says how many songs it has)
    const more = t.querySelector(".htri-rest > ol.tracks");
    t.style.removeProperty("--grow"); t.removeAttribute("data-rest");
    let grow = 0, rows = 2, row = 56;   // (a narrow window: two short songs, as the phone)
    if (wide && ol && !whole) { const least = Math.min(songs, 3) * 56; if (ol.clientHeight < least) grow = least - ol.clientHeight; }
    // (a name of three lines over the buttons: the half circle is as small as it gets, and the block grows for the rest, 4i5)
    if (three && !whole) grow = Math.max(grow, (t.querySelector(".htri-dial")?.offsetHeight ?? 0) - (tiles?.closest(".htri-grid")?.offsetHeight ?? 1e6));
    // no taller than leaves the next row's heading and the top of its covers in the window: a deal with long names asked for a third row of picks, and nothing showed
    // under the block any more (5b4). (Read while the block has not grown yet)
    if (three && tiles) { const gone = parseFloat(getComputedStyle(t).getPropertyValue("--bar")) || 0; highest = tiles.clientHeight + Math.max(0, innerHeight - gone - 158 - low(tiles.closest(".htri-grid"))); }
    if (tiles?.children.length) {
      if (three) grow += cover(tiles, tiles.clientHeight + grow);
      else {
        fitted = ""; const c = wide ? Math.min(tiles.children.length, Math.max(4, Math.floor((tiles.clientWidth + 12) / 146))) : 3;
        tiles.setAttribute("data-fit", ""); tiles.style.setProperty("--cols", c);
        [...tiles.children].forEach((x, i) => x.toggleAttribute("data-over", i >= (wide ? c : 12)));
      }
    }
    if (grow > 0) t.style.setProperty("--grow", Math.ceil(grow) + "px");
    // a short pick (4f0): under its own songs a line of 44 px and as many that go with it as fill the column; where that has no room for one, its own rows share it
    const fill = (high, own) => {
      const head = 44 + (more ? parseFloat(getComputedStyle(more.closest(".htri-sel")).rowGap) || 0 : 0), n = more ? Math.min(more.children.length, Math.floor((high - head) / 54) - own) : 0; if (n < 1) return 0;
      // (one or two rows may be taller: at 68 px two of them ended up to 26 px above the line where a third did not fit, 24 Dec)
      const r = Math.min([68, 96, 82][own + n] ?? 68, Math.floor((high - head) / (own + n) * 100) / 100);
      more.style.setProperty("--row", r + "px"); [...more.children].forEach((x, i) => x.toggleAttribute("data-over", i >= n));
      t.setAttribute("data-rest", ""); return r;
    };
    if (!ol) { const st = t.querySelector(".htri-radio-rows"); t.toggleAttribute("data-cut", !!st && [...st.children].some(x => !x.offsetHeight || x.offsetLeft > st.offsetLeft + st.clientWidth - 8)); if (wide && more) { const box = more.closest(".htri-sel"), above = more.parentElement.previousElementSibling; fill(box.clientHeight - (above ? above.offsetTop + above.offsetHeight - (above.offsetParent === box ? 0 : box.offsetTop) : 0), 0); } return; }   // (an empty list, or a song with nothing after it)
    if (wide && !whole) { const high = ol.clientHeight; rows = Math.max(1, Math.floor(high / 54)); row = songs >= rows ? Math.min(68, Math.floor(high / rows * 100) / 100) : fill(high, songs) || Math.min(84, Math.floor(high / songs * 100) / 100); }
    ol.style.setProperty("--row", row + "px");
    [...ol.children].forEach((x, i) => x.toggleAttribute("data-over", !whole && i >= rows));
    t.toggleAttribute("data-cut", songs > Math.min(rows, drawn));
  };
  // a song's name longer than its two lines is marked, so the stylesheet can fade where it is cut (names that fit look as ever)
  const longTitles = t => { for (const x of t.querySelectorAll(".htri-col .track-title")) x.toggleAttribute("data-long", x.scrollHeight > x.clientHeight + 4); };
  // where the words of an element end, as laid out: the covers and rows rise and turn into their places, and that is not counted
  const low = e => { let y = e.offsetHeight; for (let x = e; x; x = x.offsetParent) y += x.offsetTop; return y; };
  // ... and where the letters themselves end: their boxes leave another 1 to 3 px under them in each column, so lines that ended together looked uneven (1280x720, 25 Dec)
  const ink = e => { const r = document.createRange(); r.selectNodeContents(e); const a = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return low(e) + (a.height && b.height ? (a.bottom - b.bottom) * e.offsetHeight / b.height : 0); };
  // two columns (a tablet): the songs' one is as high as the half circle with its buttons, or their last words stood up to 150 px apart (4i0)
  const trim = t => {
    const dial = t.querySelector(".htri-dial"), mid = t.querySelector(".htri-mid"); if (!dial || !mid || t.classList.contains("whole") || matchMedia("(max-width: 760px), (min-width: 1280px)").matches || dial.offsetTop !== mid.offsetTop) return;
    const less = mid.offsetHeight - dial.offsetHeight; if (less) t.style.setProperty("--trim", less + "px");   // (lower or higher: with the name over its buttons the half circle is the taller one on a tablet, 4i5)
  };
  // the last words of every column on one line (4i0, 24 Dec): the picks' last line, what the buttons are called, and who sings the last song
  const foot = t => {
    if (!matchMedia("(min-width: 761px)").matches || t.classList.contains("whole")) return;
    const seen = q => [...t.querySelectorAll(q)].filter(x => x.offsetParent), words = seen(".htri-acts.under .ocap-act"), rows = seen(".htri-mid li.track"), last = rows.at(-1);
    const labels = () => Math.max(...words.map(b => low(b) - (b.offsetHeight - 30) / 2));   // (the icon's own foot: it stands in a button of 56 px, 4m3, 5b4)
    let line = words.length ? labels() : 0;
    if (matchMedia("(min-width: 1280px)").matches) {
      if (!seen(".htri-tile-line").length) return; const put = () => { line = Math.max(...seen(".htri-tile-line").map(ink)); return words.length ? labels() - line : 0; };
      t.style.setProperty("--acts", put() + "px");
      // on a low window the half circle is as small as it gets, so the room under the buttons did not lift them: the block grows by what is left (1280x720, 24 Dec)
      // (once was not always enough: half of it went over the half circle and the words stood 3 px under the line, 25 Dec)
      for (let i = 0, left = put(); left > .5 && i < 5; i++, left = put()) t.style.setProperty("--grow", Math.ceil((parseFloat(t.style.getPropertyValue("--grow")) || 0) + left) + "px");
      // the block that grew has room for other rows: two rows of picks were pulled up to 84 px apart in it (4m6, 27 Dec)
      const tiles = t.querySelector(".htri-tiles");
      if (tiles.clientHeight > chosenFor + 8) {
        const had = parseFloat(t.style.getPropertyValue("--grow")) || 0, high = tiles.clientHeight, more = cover(tiles, high);
        if (more > 0) t.style.setProperty("--grow", Math.ceil(had + more) + "px"); put();
      }
    }
    if (!last || !line) return;
    const text = [...last.querySelectorAll(".track-title, .track-sub, .dl-tag")].filter(x => x.offsetParent && x.offsetHeight).at(-1) ?? last, list = last.parentElement, at = parseFloat(list.style.getPropertyValue("--row")) || last.offsetHeight, own = rows.length;
    // every row a little higher or lower, so the last one's words are there and the rows stay even
    let row = at; for (let i = 0; i < 3; i++) { const d = line - ink(text); if (Math.abs(d) < 1) break; row = Math.min(Math.max(row + d / (own - .5), 53), Math.max(at + 14, 78)); for (const l of t.querySelectorAll(".htri-mid ol.tracks")) l.style.setProperty("--row", row.toFixed(2) + "px"); }
    const mid = t.querySelector(".htri-mid"), over = low(last) - low(mid); if (over > 0) t.style.setProperty("--sink", over + "px");
    // (four songs and nothing beside them: rows of 90 px, and the last one ran up to 5 px into the next row's heading on a low window, 4i0 again, 25 Dec)
    const head = [...document.querySelectorAll(".home-hero ~ .shelf .shelf-head")].find(x => x.offsetParent), past = over > 0 && head ? low(last) + 1 - (low(head) - head.offsetHeight) : 0; if (past > 0) t.style.setProperty("--past", past + "px");
  };
  // the columns and rows of covers for a height; gives back how much more height they need (only where whole rows would leave a hole)
  const cover = (tiles, h) => {
    const every = [...tiles.children], key = [tiles.clientWidth, Math.round(h), tiles.textContent].join("|");
    if (key === fitted && tiles.hasAttribute("data-fit")) return extra;
    fitted = key; chosenFor = h; tiles.setAttribute("data-fit", "");
    // a pick with a very long name made the whole block taller and pushed the rows below off a small laptop (23 Dec): it waits for the next deal
    // while enough others were dealt. The same when such a name leaves one row only, with a hole under it
    const hole = () => { const t = all.filter(x => !x.hasAttribute("data-over")); return h - Math.max(...t.map(x => x.offsetTop + x.offsetHeight)) + t[0].offsetTop; };
    let all = every, over = layout(tiles, all, h);
    for (let i = 0; i < 6 && (over > 16 || hole() > 8) && all.length > 6; i++) {
      // (the row after the last one shown counts too: a long name just there is what kept that row out, and taking a shown one away left the hole, 23 Dec)
      const near = all.slice(0, shown.n + shown.c);
      // (a block that grew: the line under a name is cut to one line anyway, so only the names count. Going by the whole height it took away picks that would have been as
      // low as any, left two names of two lines in rows of their own, and the next heading stood 14 to 36 px in the window, 5a6)
      const high = shown.over ? shown.names : shown.tall, tallest = near.reduce((a, b) => high.get(b) > high.get(a) ? b : a);
      if (shown.over && hole() <= 8 && near.slice(0, shown.n).every(x => high.get(x) < 20)) break;   // (nothing left to win)
      all = all.filter(x => x !== tallest); over = layout(tiles, all, h);
      for (const x of every) if (!all.includes(x)) x.setAttribute("data-over", "");
    }
    return extra = over;
  };
  let shown = null;   // what the last layout chose: how many, in how many columns, and how tall each pick and its name are at that width
  const layout = (tiles, all, h) => {
    const w = tiles.clientWidth;
    for (const x of tiles.children) { x.toggleAttribute("data-over", !all.includes(x)); x.removeAttribute("data-short"); }
    // rows that far apart no longer look like one block: over 26 px more than usual, one row more is better (two rows stood 100 px apart at 1440x900, 4m6)
    let best = null; const gap = 14, wider = (d) => d <= 26 ? d : 26 + (d - 26) * 10;
    const most = Math.max(2, Math.floor((w + 12) / 132));
    for (let c = Math.min(3, most); c <= most; c++) {   // (a third column only where every cover stays 120 px or more: at 95 px they were small in a big room, 4v0; where three fit there are never only two, 5a2)
      tiles.style.setProperty("--cols", c);
      const tall = all.map(x => x.offsetHeight), each = new Map(all.map((x, i) => [x, tall[i]])), names = new Map(all.map(x => [x, x.querySelector(".htri-tile-title")?.offsetHeight ?? 0]));
      for (let r = 1, used = 0; r * c <= all.length; r++) {
        used += (r > 1 ? gap : 0) + Math.max(...tall.slice((r - 1) * c, r * c));
        // too tall: the block grows by what is missing. The covers were made smaller than their columns, down to 92 px with 55 between them (4m6, 26 Dec)
        const spare = h - used, over = Math.max(0, -spare);
        const cost = (spare < 0 ? over : r === 1 ? spare * 4 :   /* one row over a hole is the last choice (1280x720, 4v0) */ wider(spare / (r - 1))) + (r === 1 ? 80 : 0) + (r > 2 ? (r - 2) * 30 : 0) + Math.max(0, used - Math.max(h, highest)) * 20;
        if (!best || cost < best.cost - 2) best = { c, tall: each, names, n: r * c, cost, over };
        if (spare < 0) break;
      }
    }
    shown = best; if (!best) { tiles.style.removeProperty("--cols"); return 0; }
    tiles.style.setProperty("--cols", best.c); all.forEach((x, i) => x.toggleAttribute("data-over", i >= best.n));
    // (a smaller cover can wrap its name onto one more line)
    // (where the covers end once they stand still: scrollHeight counts them as they grow in, and left a hole or ran into the row below)
    // (the last row; every row where the block has to grow for them: at 1280x720 three rows of two-line names pushed the next heading out of the window, 4v0)
    for (const x of all.slice(best.over ? 0 : best.n - best.c, best.n)) { const l = x.querySelector(".htri-tile-line"); if (l?.children.length > 1 && l.offsetHeight > 20) x.setAttribute("data-short", ""); }
    const seenTiles = all.slice(0, best.n), first = seenTiles[0].offsetTop, end = Math.max(...seenTiles.map(x => x.offsetTop + x.offsetHeight));
    return Math.max(0, end - first - h);
  };
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(fit); } };
  // a narrow window (4y8): the half circle scrolled away stands at the top as a small row, as long as the songs of the pick are there
  let looks = null, looked = null; const gone = new Map();
  const strip = t => {
    const ring = t.querySelector(".htri-spin"), list = t.querySelector(".htri-mid"), key = innerWidth <= 760 && ring && list ? ring : null; if (looked === key && (!key || gone.has(list))) return;
    looks?.disconnect(); gone.clear(); looked = key; t.removeAttribute("data-strip"); if (!key) return;
    const top = parseFloat(getComputedStyle(t.querySelector(".htri-strip") ?? t).top) || 64;
    looks = new IntersectionObserver(all => { for (const e of all) gone.set(e.target, !e.isIntersecting && e.boundingClientRect.top < top); t.toggleAttribute("data-strip", gone.get(ring) === true && gone.get(list) === false); }, { rootMargin: `-${Math.round(top + 40)}px 0px 100000px 0px` });
    gone.set(list, false); looks.observe(ring); looks.observe(list);
  };
  document.addEventListener("click", e => { if (e.target.closest?.(".htri-strip .on")) window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  const start = () => { new ResizeObserver(soon).observe(document.body); soon(); };
  window.flacie && (window.flacie.homeLevel = soon);   // Home.razor, once it is drawn: the block can be put in again without the page changing size
  window.addEventListener("resize", soon);
  document.fonts?.ready.then(() => { fitted = ""; known = null; anew = true; soon(); });
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();

// morning, afternoon or evening by this device's own clock, for Home's greeting (4h5; the phone's greeting() has the same hours)
{
  const day = () => { const h = new Date().getHours(), d = h >= 5 && h < 12 ? "m" : h >= 12 && h < 18 ? "a" : "e"; if (document.documentElement.dataset.day !== d) document.documentElement.dataset.day = d; };
  day(); setInterval(day, 60_000); document.addEventListener("visibilitychange", day);
}

// is this window wide (761 px and up)? Home leaves out what a phone never shows: a cookie says it before the page is drawn, and Home hears it when it becomes wide
{
  const wide = matchMedia("(min-width: 761px)"); let home = null;
  const keep = () => { document.cookie = `flacie.narrow=${wide.matches ? "" : 1}; path=/; max-age=${wide.matches ? 0 : 31536000}; samesite=lax`; };
  keep(); wide.addEventListener("change", () => { keep(); if (wide.matches) home?.invokeMethodAsync("NowWide").catch(() => { }); });
  window.flacie && (window.flacie.homeWide = ref => { home = ref; return wide.matches; });
}

// (3f6, owner 20 Dec: "…") the Home pieces that move for ever (the drifting cover behind the greeting, the glow,
// the mood tiles' light, the ring round the artist playing, the record dial) are marked .unseen while they are off the screen, and the stylesheet holds
// their movement still until they come back (200px early, so they are moving again before anyone sees them)
(() => {
  const SEL = ".home-hero-art, .home-aura, .mood-tile, .artist-bubble, .opair-ring, .opair-dial, .opair-display, main.content .row-scroll, main.content .row-scroll[data-moved] > .card, main.content .mood-cards";
  if (!("IntersectionObserver" in window)) return;
  const mark = es => { for (const e of es) e.target.classList.toggle("unseen", !e.isIntersecting); };
  // a row coming back plays its cards' rise again (.unseen held it): only for the cards in sight. A phone shows three, and the nine past the edge rose too, each a
  // layer of its own for most of a second: half the work of scrolling Home (24 Dec). Read before anything is written, so nothing is laid out twice
  const rows = es => {
    const far = []; for (const { target: r, isIntersecting: on } of es) if (on && r.matches(".row-scroll")) { const end = r.scrollLeft + r.clientWidth, from = r.offsetLeft;
      for (const c of [...r.children].slice(0, 12)) { const x = c.offsetLeft - (c.offsetParent === r ? 0 : from); far.push([c, x > end || x + c.offsetWidth < r.scrollLeft]); } }
    mark(es); for (const [c, is] of far) c.toggleAttribute("data-far", is);
  };
  const io = new IntersectionObserver(rows, { rootMargin: "200px" });
  // a card in a row: the same 200 px, beside its row too. One watcher for both would add the two margins up, and rows 400 px off the screen kept moving (24 Dec)
  const cards = new IntersectionObserver(mark, { scrollMargin: "200px" });
  const watched = new WeakSet();
  let timer = 0;
  const scan = () => { timer = 0; for (const el of document.querySelectorAll(SEL)) if (!watched.has(el)) { watched.add(el); (el.matches(".row-scroll > .card") ? cards : io).observe(el); } };
  const soon = () => { if (!timer) timer = setTimeout(scan, 300); };
  const start = () => { new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); scan(); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  // a row's covers only shrink once it is moved sideways: until then, and back at its start, it carries none of that (24 Dec: work at every
  // frame of scrolling Home, for rows nobody had touched). The scroll event comes before the frame is drawn, so the first pixel moves as it did
  document.addEventListener("scroll", e => {
    const r = e.target; if (!r.classList?.contains("row-scroll")) return;
    const moved = r.scrollLeft !== 0; if (moved === r.hasAttribute("data-moved")) return;
    r.toggleAttribute("data-moved", moved); if (moved) scan();
  }, { capture: true, passive: true });
})();

// the shelf arrows are placed when a mouse or a key comes to a shelf, and again as its row moves (nothing runs while Home just stands there)
{
  const at = e => { const s = e.target.closest?.(".shelf"); if (s) window.flacie?.shelfArrows?.(s); };
  let last = null;
  document.addEventListener("pointerover", e => { if (e.pointerType !== "mouse") return; const s = e.target.closest?.(".shelf"); if (s !== last) { last = s; at(e); } }, { passive: true });
  document.addEventListener("focusin", at);
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");
  document.addEventListener("scroll", e => { if (mouse.matches && e.target.classList?.contains("row-scroll")) at(e); }, { capture: true, passive: true });
}

// A page tapped while the signal is gone: the address changed and nothing else did, for up to half a minute, until the browser found out that the line
// was dead (22 Dec, 3r3). After 2.5 s without an answer the connection's own notice says so; it goes with the first thing the server draws.
(() => {
  let timer = 0, watch = null;
  const box = () => document.getElementById("components-reconnect-modal");
  const done = () => { clearTimeout(timer); timer = 0; watch?.disconnect(); watch = null; box()?.classList.remove("rc-wait"); };
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target || a.hasAttribute("download") || !document.getElementById("components-reconnect-modal")) return;
    const to = new URL(a.href, location.href);
    if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
    done();
    const main = document.querySelector("main.content"); if (!main) return;
    watch = new MutationObserver(done); watch.observe(main, { childList: true, subtree: true });
    const title = document.querySelector("head title"); if (title) watch.observe(title, { childList: true, characterData: true, subtree: true });
    timer = setTimeout(() => { if (location.pathname === to.pathname) box()?.classList.add("rc-wait"); else done(); }, 2500);
  }, true);
  addEventListener("pagehide", done);
})();

// A search opened by its address: the Top result waits for its cover's colours, and they were asked for only once the page was live, a third of a second
// after its results were there (24 Dec). They are read from the server's drawing, and the copy Blazor puts in goes on from where the first one was.
(() => {
  let at = null;
  const go = () => {
    const first = document.querySelector(".sr-best[data-tint]"); if (!first) return;
    first.addEventListener("animationstart", (e) => { if (e.target === first && e.animationName === "sr-tint-in") at = first.getAnimations().find((a) => a.animationName === "sr-tint-in")?.startTime ?? document.timeline.currentTime; });   // (its own start: this word of it comes a frame or more later, and the copy stepped back by that much)
    const watch = new MutationObserver(() => {
      if (first.isConnected) return;
      const next = document.querySelector(".sr-best[data-tint]"); if (!next && !document.querySelector("main.content")) return;   // (still being put in)
      watch.disconnect();
      if (!next || !first.dataset.accent || next.dataset.tint !== first.dataset.tint) return;
      window.flacie.npAccent(next, next.dataset.tint);   // (known by now, so the card is in its colours before it is drawn)
      for (const a of next.getAnimations()) if (at !== null && a.animationName === "sr-tint-in") a.startTime = at;
    });
    watch.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => watch.disconnect(), 15000);
    window.flacie.npAccent(first, first.dataset.tint);
  };
  if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
})();

// One cover, soft, across the top of an album's page (page-c.css .pg-band, 4a5): blurred once, at an eighth of the size, and kept as a small picture. Blurred by
// the stylesheet it was worked out again for the page as drawn, as put in live and as it moved in, each time as wide as the window (24 Dec).
(() => {
  const root = document.documentElement, BLUR = 26, GROW = 1.12, SAT = 1.1, PART = 8, made = new Map();
  if (!("filter" in CanvasRenderingContext2D.prototype)) { root.classList.add("no-soft"); return; }
  const paint = (b) => {
    const img = b.querySelector(".cover img"), W = b.clientWidth, H = b.clientHeight; if (!img || !W || !H) return;
    const key = `${img.src} ${W} ${H}`; let v = made.get(key);
    if (!v) {
      if (!img.complete || !img.naturalWidth) return;   // (its load comes back here)
      const w = Math.ceil(W / PART), h = Math.ceil(H / PART), s = Math.max(w / img.naturalWidth, h / img.naturalHeight), dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      const sheet = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d", { willReadFrequently: true }); };   // (kept off the graphics card: fetching the picture back from it held the page for up to 50 ms, 4n4)
      try {
        const a = sheet(), g = sheet();
        a.drawImage(img, (w - dw) * .5, (h - dh) * .35, dw, dh);   // as object-fit: cover, object-position: 50% 35%
        g.filter = `blur(${BLUR * GROW / PART}px) saturate(${SAT})`; g.setTransform(GROW, 0, 0, GROW, w * (1 - GROW) / 2, h * (1 - GROW) / 2); g.drawImage(a.canvas, 0, 0); g.drawImage(a.canvas, 0, 0);   // (twice: the small and the big cover lay on each other, so its blurred edges are only half as faint)
        v = `url(${g.canvas.toDataURL()})`;
      } catch { root.classList.add("no-soft"); return; }
      made.set(key, v); if (made.size > 12) made.delete(made.keys().next().value);
    }
    if (b.style.getPropertyValue("--soft") !== v) b.style.setProperty("--soft", v);
  };
  const ONE = '.pg-band[data-n="1"]', bands = document.getElementsByClassName("pg-band"), seen = new WeakSet();
  // (its size is known and it is painted before the page is drawn, so the copy Blazor puts in never shows without it)
  const size = new ResizeObserver((es) => { for (const e of es) if (e.target.isConnected && e.target.matches(ONE)) paint(e.target); });
  const look = () => { for (const b of bands) if (!seen.has(b)) { seen.add(b); size.observe(b); } };
  const of = (e) => e.target instanceof HTMLImageElement ? e.target.closest(ONE) : null;
  document.addEventListener("load", (e) => { const b = of(e); if (b) paint(b); }, true);
  document.addEventListener("error", (e) => { of(e)?.style.removeProperty("--soft"); }, true);
  new MutationObserver(look).observe(root, { childList: true, subtree: true }); look();
})();

// The station dial (4l9, 4w1; DabDial.razor): the name in dots of light, and a swipe over the display that says which station it
// would be and changes to it on release only. Only transform and opacity move.
(() => {
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("pref-calm");
  // the dots that are lit for [text] in a grid [rows] high
  function bits(text, rows, size) {
    const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }), font = `700 ${size}px Archivo,Arial,sans-serif`;
    x.font = font; const w = Math.ceil(x.measureText(text).width) + 2; c.width = w; c.height = rows;
    x.font = font; x.textBaseline = "middle"; x.fillStyle = "#fff"; x.fillText(text, 1, rows / 2 + 1);
    const d = x.getImageData(0, 0, w, rows).data;
    return { w, on: (q, r) => q >= 0 && q < w && d[(r * w + q) * 4 + 3] > 105 };
  }
  function paint(c, b, rows, step, cols) {
    const k = devicePixelRatio || 1, w = cols * step, h = rows * step;
    c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = w + "px"; c.style.height = h + "px";
    const x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = getComputedStyle(c).color;
    for (const lit of [0, 1]) {
      x.globalAlpha = lit ? 1 : .08; x.beginPath();
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) if (!!b.on(q, r) === !!lit) x.rect(q * step + .3, r * step + .3, step * .76, step * .76);
      x.fill();
    }
  }
  function words(el) {
    const name = el.querySelector(".dab-big");
    if (name) {
      const box = name.parentElement, wide = box.clientWidth, key = name.dataset.text + "|" + wide;
      if (wide && name._key !== key) {
        name._key = key; const n = Math.floor(wide / 3); let size = 19, b;
        do b = bits(name.dataset.text, 20, size--); while (b.w > n && size >= 12);
        // too long for letters of dots that can still be read: in words, on two lines if need be
        box.classList.toggle("plain", b.w > n); if (b.w <= n) paint(name, b, 20, 3, n);
      }
    }
  }
  function bind(el) {
    const d = el._dab = {};
    const move = () => el.querySelector(".dab-move"), say = () => el.querySelector(".dab-say");
    let x0 = null, y0 = 0, by = 0;
    const drop = () => {
      x0 = null; by = 0; el.classList.remove("held"); window.flacieGive.home(move());
      const s = say(); if (s) { delete s.dataset.will; delete s.dataset.by; }
    };
    el.addEventListener("pointerdown", (e) => { if (e.button > 0 || e.target.closest("button")) return; x0 = e.clientX; y0 = e.clientY; by = 0; });
    el.addEventListener("pointermove", (e) => {
      if (x0 === null) return; const dx = e.clientX - x0;
      if (!el.classList.contains("held")) { if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - y0)) return; el.classList.add("held"); try { el.setPointerCapture(e.pointerId); } catch { } }
      const was = by; by = Math.abs(dx) < 56 ? 0 : dx < 0 ? 1 : -1;
      // (it follows at a third of the way, then gives less and less: it stood dead at 60 px)
      const go = dx * .35, give = window.flacieGive; give.pull(move(), Math.max(-44, Math.min(44, go)) + give.at(give.past(go, -44, 44), 24));
      const s = say(); if (s) s.dataset.by = by > 0 ? 1 : by < 0 ? -1 : 0; if (s) s.dataset.will = by ? `Let go for ${by > 0 ? el.dataset.next : el.dataset.prev}` : "Slide further to change";
      if (by !== was && by && navigator.vibrate) { try { navigator.vibrate(4); } catch { } }
    });
    el.addEventListener("pointerup", () => { const go = x0 === null ? 0 : by; drop(); if (go) d.net.invokeMethodAsync("Step", go).catch(() => { }); });
    el.addEventListener("pointercancel", drop);
    el.addEventListener("keydown", (e) => {
      const go = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!go || e.target !== el) return;
      e.preventDefault(); e.stopPropagation(); d.net.invokeMethodAsync("Step", go).catch(() => { });
    });
    d.size = new ResizeObserver(() => words(el)); d.size.observe(el);
    document.fonts?.ready.then(() => { for (const x of el.querySelectorAll(".dab-big")) x._key = null; words(el); });
  }
  window.flacie.dab = (el, net) => { if (!el || !el.isConnected) return; if (!el._dab) bind(el); el._dab.net = net; words(el); };
  // a question over everything (4l9): the browser's own dialog; Escape or a press beside it is no
  window.flacie.askOver = (d) => { if (!d || d.open) return; d.addEventListener("click", (e) => { if (e.target !== d) return; const b = d.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) d.close(); }); d.addEventListener("keydown", (e) => { if (e.key === "Escape") e.stopPropagation(); }); d.showModal(); };
  window.flacie.dabGone = (el) => { if (el && el._dab) { el._dab.size.disconnect(); el._dab = null; } };
})();

// 4x6/4n0, the folding header of a playlist, a made list and an album (fold.css): <flacie-fold> in the header moves the name, Play and More into the header's foot
// as the header goes up (it is sticky, the browser moves it). Measured once when the page or its words change; a scroll writes transform and opacity only.
customElements.define("flacie-fold", class extends HTMLElement {
  connectedCallback() { if (this.parentElement) this._stop = flacieFold(this.parentElement); }
  disconnectedCallback() { this._stop?.(); this._stop = null; }
});
function flacieFold(head) {
  const root = document.documentElement, q = (s) => head.querySelector(s);
  let m = null, raf = 0, asked = 0;
  const still = () => root.classList.contains("pref-calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  // where an element stands in the header, whatever transforms are on the way
  const at = (e) => { let x = 0, y = 0, n = e; while (n && n !== head) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return { x, y, w: e.offsetWidth, h: e.offsetHeight }; };
  const parts = () => ({ h1: q("h1"), play: q(".pb-play"), more: q(".pb-more > .pb-sq"), gone: [...head.querySelectorAll(".page-buttons > .pb-sq")], words: [...head.querySelectorAll(".detail-artist, .pl-facts, .detail-facts, .k-slots")], shade: q(".fold-shade"), fade: q(".fold-fade") });
  const clear = (p) => { for (const e of [p.h1, p.play, p.more, p.shade, p.fade, ...p.gone, ...p.words]) if (e) { e.style.transform = ""; e.style.opacity = ""; e.style.visibility = ""; } };
  const measure = () => {
    asked = 0;
    const p = parts(); clear(p); m = null;
    head.style.removeProperty("--fh-now");
    const cs = getComputedStyle(head);
    if (cs.position !== "sticky" || !head.offsetHeight) return;   // the old playlist look
    head.style.setProperty("--fh-now", head.offsetHeight + "px");
    const H = head.offsetHeight, fb = H + parseFloat(getComputedStyle(head).top), phone = matchMedia("(max-width: 760px)").matches;
    const bar = document.querySelector(".topbar"), barTop = phone ? 0 : bar?.offsetHeight ?? 0, barH = fb - barTop, mid = H - barH / 2;
    const pad = parseFloat(cs.paddingLeft), left = head.getBoundingClientRect().left;
    const back = phone ? bar?.querySelector(".frame-back") : null, chip = phone ? bar?.querySelector(".top-chip") : null;
    const x0 = back ? back.getBoundingClientRect().right - left + 6 : pad;
    const right = chip ? chip.getBoundingClientRect().left - left - 6 : head.clientWidth - (phone ? 8 : pad);
    m = { p, H, barH, pad, dist: H - barH, barTop };
    // a short list that scrolls a little: its end came halfway through the fold, and the header stayed there, name and buttons over each other and some of them gone.
    // The page is given the rest, so its end is the whole bar (1 Jan)
    const main = head.closest("main.content");
    if (main) { main.style.removeProperty("--fold-rest"); const range = root.scrollHeight - innerHeight, rest = m.dist - range; if (range > 0 && rest > 0) main.style.setProperty("--fold-rest", Math.ceil(rest) + "px"); }
    let end = right;
    if (p.more) { const o = at(p.more); m.more = { o, x: right - o.w - o.x, y: mid - o.h / 2 - o.y }; end = right - o.w - 6; }
    if (p.h1) {
      // how wide the words of the name are (the widest of its lines), and the size at which name and Play both fit before More: never cut
      const r = document.createRange(); r.selectNodeContents(p.h1);
      const box = p.h1.getBoundingClientRect(), zoom = box.width / p.h1.offsetWidth || 1;
      const words = Math.max(0, ...[...r.getClientRects()].map((c) => (c.right - box.left) / zoom)) || p.h1.offsetWidth;
      const o = at(p.h1), size = parseFloat(getComputedStyle(p.h1).fontSize), ps = p.play ? Math.min(phone ? 42 : 48, barH - 6) : 0;
      const s = Math.min(1, (phone ? 20 : 28) / size, (end - x0 - ps - 10) / words, (barH - 4) / o.h);
      m.h1 = { s, x: x0 - o.x, y: mid - (o.h * s) / 2 - o.y };
      if (p.play) { const b = at(p.play); m.play = { words: words * (1 - s), s: ps / b.w, x: x0 + words * s + 10 - b.x, y: mid - ps / 2 - b.y }; }
    }
    // the lines under the name: how far under it they begin, so the name coming down pushes them along and is never drawn over them
    if (p.h1) { const o = at(p.h1), under = p.words.map((e) => e.offsetHeight ? at(e).y : Infinity).filter((y) => y >= o.y + o.h - 2); m.under = { gap: Math.max(0, Math.min(...under) - o.y - o.h), h: o.h }; m.was = { name: o.y, play: p.play ? at(p.play).y : 0 }; }
    watch(p); paint();
  };
  const seen = new WeakSet(), watch = (p) => { for (const e of [p.play, ...p.words]) if (e && !seen.has(e)) { seen.add(e); size.observe(e); } };
  const moved = () => m.was && m.p.h1.isConnected && (at(m.p.h1).y !== m.was.name || (m.p.play && at(m.p.play).y !== m.was.play));
  const paint = () => {
    raf = 0;
    if (!m || !head.isConnected) return;
    // a line over Play that came, went or wrapped moved the name inside a header that kept its height: folded from the old place, the name hung over the first song (5c9)
    if (moved()) { measure(); return; }
    const { p, H, barH, dist, barTop } = m;
    let k = Math.min(1, Math.max(0, (barTop - head.getBoundingClientRect().top) / dist));
    if (still()) k = k > .75 ? 1 : 0;
    // (Play runs out past the end of the name first and the name comes down after it, so the two never lie over each other on the way, 5c9)
    const first = 1 - (1 - k) ** 4, after = k ** 3;
    const move = (e, t, s, kx = k, ky = k) => { if (e && t) e.style.transform = k ? `translate(${t.x * kx}px, ${t.y * ky}px)${s ? ` scale(${1 + (t.s - 1) * k})` : ""}` : ""; };
    move(p.h1, m.h1, true, k, after); move(p.play, m.play && { ...m.play, x: m.play.x + m.play.words * (1 - k) }, true, first); move(p.more, m.more);   // (Play past the name as wide as it is by then)
    const fade = (list, by) => { const o = Math.max(0, 1 - k * by); for (const e of list) { e.style.opacity = k ? o : ""; e.style.visibility = o < .05 ? "hidden" : ""; } };
    fade(p.gone, 1.8); fade(p.words, 2.6);
    const push = m.under ? Math.max(0, after * m.h1.y - k * m.under.h * (1 - m.h1.s) - m.under.gap) : 0;
    for (const e of p.words) e.style.transform = push ? `translateY(${push}px)` : "";
    if (p.shade) p.shade.style.opacity = k * .72;
    if (p.fade) p.fade.style.opacity = k ? 1 - k : "";   // (in the bar the cover shows faintly behind the name, as drawn)
    head.classList.toggle("folded", k > .98);
    root.classList.toggle("fold-done", k > .98);
    // the More card hangs under the button wherever that is by now; the header always knows the place, so a card is there from its first frame
    // (placed after it had opened, its opening move began off the window's edge)
    if (m.more) { const { o, x, y } = m.more; head.style.setProperty("--more-x", o.x + x * k + "px"); head.style.setProperty("--more-y", o.y + y * k + o.h + 4 + "px"); }
  };
  const scrolled = () => { raf ||= requestAnimationFrame(paint); }, again = () => { asked ||= requestAnimationFrame(measure); };
  addEventListener("scroll", scrolled, { capture: true, passive: true }); addEventListener("resize", again);
  const size = new ResizeObserver(again); size.observe(head); if (q("h1")) size.observe(q("h1"));
  const words = new MutationObserver(again); words.observe(head, { childList: true, characterData: true, subtree: true });
  const account = document.querySelector(".topbar .top-account"); if (account) words.observe(account, { childList: true });
  document.fonts?.ready.then(again);
  again();
  return () => { removeEventListener("scroll", scrolled, { capture: true }); removeEventListener("resize", again); size.disconnect(); words.disconnect(); cancelAnimationFrame(raf); cancelAnimationFrame(asked); raf = asked = 0; m = null; root.classList.remove("fold-done"); head.closest("main.content")?.style.removeProperty("--fold-rest"); };
}
