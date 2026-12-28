import * as fs from 'node:fs';
import { test, Page } from '@playwright/test';
import { signIn, PRESS_PAGES } from './press-everything';

// 4u1 (28 Dec): which buttons wait for the server before anything is seen. The line is 250 ms each way, so whatever shows before 60 ms was done by the browser itself.
// `held` is when the button only showed that it is pressed (data-wait): that is no answer, so it is counted apart from `ms`, the first thing that really changed.
// Numbers to work from, not a check: MEASURE_PRESSES=1 (or "phone"), with MEASURE_BUSY=1 beside a slow PC and a busy server, writes test-results/press-times.json and one line per button that waits.
const LAG = 250, SKIP = /delete|remove from (library|playlist)|sign out|log ?out|reset|erase|forget|disconnect|revoke|restart|shut ?down|leave jam|end jam|unlink|download|import|full.?screen|upload|choose (a )?file|microphone|scan/i;
const OWN = ['player', 'now', 'menu'];

test('every button on a slow line: when is the press seen', async ({ page }) => {
  test.skip(!process.env.MEASURE_PRESSES, 'only when asked for'); test.setTimeout(1_500_000);
  const phone = process.env.MEASURE_PRESSES === 'phone'; await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  let lag = 0;
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (lag) setTimeout(() => server.send(m), lag); else server.send(m); });
    server.onMessage((m) => { if (lag) setTimeout(() => ws.send(m), lag); else ws.send(m); });
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click(); await page.locator('.tracks .track-main').first().click(); await page.waitForTimeout(1500);

  // MEASURE_BUSY=1: a PC four times slower, whole songs coming down beside it, and others opening pages and searching at the same server (4u2)
  let busy = !!process.env.MEASURE_BUSY, asked = 0;
  if (busy) {
    await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const song = await page.locator('.tracks [data-song]').first().getAttribute('data-song'), get = page.context().request;
    const loop = async (urls: string[]) => { for (let i = 0; busy; i++) { await get.get(urls[i % urls.length], { timeout: 20_000 }).then((r) => r.body()).then(() => asked++).catch(() => { }); await new Promise((r) => setTimeout(r, 20)); } };
    for (let i = 0; i < 3; i++) void loop(['/stream?p=' + encodeURIComponent(song ?? '')]);
    for (let i = 0; i < 3; i++) void loop(['/songs', '/albums', '/search?q=lab', '/artists', '/library']);
  }
  const all: { route: string; name: string; at: string; ms: number | null; held: number | null; what: string }[] = [], done = new Set<string>();
  for (const route of (process.env.MEASURE_PAGES || [...OWN, ...PRESS_PAGES].join(',')).split(',')) {
    const own = OWN.includes(route);
    const open = async () => {
      lag = 0; if (!own) { await page.goto(route); await page.waitForTimeout(1200); }
      if (route === 'now') { await page.getByRole('button', { name: 'Open Now Playing' }).first().click({ timeout: 3000 }).catch(() => { }); await page.waitForTimeout(1300); }
      if (route === 'menu') { await page.locator('.tracks [aria-haspopup=menu], .tracks button[aria-label*="More" i]').first().click({ timeout: 3000 }).catch(() => { }); await page.waitForTimeout(600); }
    };
    await open();
    for (const [name, at] of await list(page, route)) {
      if (SKIP.test(name) || done.has(name + at)) continue;
      done.add(name + at); lag = LAG;
      const r = await press(page, name, at).catch(() => null); lag = 0;
      if (r) all.push({ route, name, at, ms: r.ms, held: r.held, what: r.what });
      await page.waitForTimeout(60);
      const moved = !own && new URL(page.url()).pathname !== new URL(route, page.url()).pathname;
      if (!r || moved || (r.gone && route !== 'player')) { await page.keyboard.press('Escape').catch(() => { }); await page.waitForTimeout(250); await open(); }
      else if (r.gone) { await page.keyboard.press('Escape').catch(() => { }); await page.waitForTimeout(400); }
    }
    const mine = all.filter((x) => x.route === route), late = mine.filter((x) => x.ms === null || x.ms > 60);
    console.log(`== ${route}: ${mine.length} pressed, ${late.length} wait`);
    for (const x of late) console.log(`   ${x.ms ?? 'nothing'} (held ${x.held ?? '-'}) | ${x.name} | ${x.at} | ${x.what}`);
    fs.mkdirSync('test-results', { recursive: true }); fs.writeFileSync('test-results/press-times.json', JSON.stringify(all, null, 1));
  }
  if (busy) { busy = false; console.log(`busy: ${asked} pages and songs were sent beside it`); if (asked < 100) throw new Error('the server was not busy'); }
});

/** What can be pressed there, three of a kind at most. */
const list = (page: Page, route: string) => page.evaluate((route) => {
  const out: [string, string][] = [], kinds = new Map<string, number>(), box = ({ player: '.player', now: '.np', menu: '[role=menu]' } as Record<string, string>)[route];
  const root = box ? [...document.querySelectorAll(box)].find((e) => e.getBoundingClientRect().width > 0) : document; if (!root) return out;
  for (const b of root.querySelectorAll<HTMLElement>('button,[role=button],[role=menuitem],[role=tab],[role=switch],a[href]:not([href*=":"]),input[type=checkbox]')) {
    const r = b.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || (b as HTMLButtonElement).disabled || b.closest('[aria-hidden=true],[inert]') || (!box && b.closest('.player')) || getComputedStyle(b).visibility === 'hidden') continue;
    const name = (b.getAttribute('aria-label') || b.textContent || b.title || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const at = b.tagName.toLowerCase() + '.' + [...b.classList].filter((c) => c !== 'on' && c !== 'active').slice(0, 2).join('.'), n = kinds.get(at) ?? 0;
    if (!name || n >= (at.includes('.') && at.split('.')[1] ? 3 : 8)) continue;
    kinds.set(at, n + 1); out.push([name, at]);
  }
  return out;
}, route);

// (28 Dec: a cover that came just before the press made that link's own answer noise, and the play icon's redraw a second later was taken for it)
// (and the pressed page's own shape always counts: right after a play button the place it goes into had just changed too, and 0.2 s read as 1.4 s)
/** Presses it and says when the page first changed, and what changed; what moves by itself (a clock, the bars) is not an answer. */
const press = (page: Page, name: string, at: string) => page.evaluate(async ([name, at]) => {
  const [tag, ...cls] = at.split('.');
  const b = [...document.querySelectorAll<HTMLElement>(tag)].find((b) => b.getBoundingClientRect().width > 4 && cls.filter(Boolean).every((c) => b.classList.contains(c))
    && (b.getAttribute('aria-label') || b.textContent || b.title || '').replace(/\s+/g, ' ').trim().slice(0, 50) === name);
  if (!b) return null;
  b.scrollIntoView({ block: 'center' });
  const say = (m: MutationRecord) => {
    const e = (m.target.nodeType === 1 ? m.target : m.target.parentElement) as Element | null, n = m.addedNodes[0] as Element | undefined;
    return `${e?.tagName.toLowerCase()}.${(e?.getAttribute('class') ?? '').split(' ').slice(0, 2).join('.')}${m.attributeName ? '@' + m.attributeName : n ? '+' + (n.getAttribute?.('class') || n.nodeName) : ''}`.slice(0, 90);
  };
  // (the page's own word for `another song` or `Now Playing opens`: the root element is noisy, these two change the picture)
  const big = () => ['song-soon', 'np-sink'].filter((c) => document.documentElement.classList.contains(c)).join(); let wasBig = '';
  const noise = new Set<Node>(); let t0 = 0, first: number | null = null, held: number | null = null, what = '';
  const mo = new MutationObserver((ms) => { for (const m of ms) { if (!t0) { if (!b.contains(m.target)) noise.add(m.target); continue; } if (!b.contains(m.target) && ([...m.addedNodes, ...m.removedNodes] as Element[]).some((n) => n.classList?.contains('now'))) continue; if (m.attributeName === 'data-wait') { if (m.target === b && b.hasAttribute('data-wait')) held ??= Math.round(performance.now() - t0); continue; } if (first === null && m.target === document.documentElement && big() !== wasBig) { first = Math.round(performance.now() - t0); what = 'html: ' + (big() || 'no ' + wasBig); } if (first !== null || (noise.has(m.target) && !([...m.addedNodes] as Element[]).some((n) => n.classList?.contains('kept-page'))) || (m.target.nodeType === 1 ? m.target as Element : m.target.parentElement)?.closest('time')) continue; first = Math.round(performance.now() - t0); what = say(m); } });
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  await new Promise((r) => setTimeout(r, 400));
  wasBig = big(); t0 = performance.now(); b.click();
  await new Promise((r) => setTimeout(r, 1600)); mo.disconnect();
  return { ms: first as number | null, held: held as number | null, what, gone: !b.isConnected || b.getBoundingClientRect().width < 4 || !!document.querySelector('button.scrim') };
}, [name, at]);
