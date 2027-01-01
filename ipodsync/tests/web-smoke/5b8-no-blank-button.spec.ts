import { test, expect, Page } from '@playwright/test';
import { signIn } from './press-everything';

// 5b8 (1 Jan): in Now Playing a button stayed a blank light block after presses. Every frame while its buttons are pressed in quick turns, on a near and on a slow line:
// each button that has an icon shows it, and none stays dimmed once the presses are over.
async function open(page: Page, view: 'Full' | 'Simple') {
  const line = { lag: 0 };
  await page.setViewportSize({ width: 1900, height: 950 });
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (line.lag) setTimeout(() => server.send(m), line.lag); else server.send(m); });
    server.onMessage((m) => { if (line.lag) setTimeout(() => ws.send(m), line.lag); else ws.send(m); });
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause');
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.np .ls-names h2').first()).toBeVisible(); await page.waitForTimeout(900);
  if (view === 'Simple') { await page.getByTestId('np-view').getByRole('button', { name: 'Simple', exact: true }).click(); await expect(page.getByTestId('np-simple')).toBeVisible(); await page.waitForTimeout(600); }
  return line;
}
/** In the page: which of Now Playing's buttons cannot be read now: nothing drawn in it, faded away, or drawn in the colour it stands on. */
const unread = () => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (v: string) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const over = (a: number[], b: number[]) => { const o = a[3] / 255; return [0, 1, 2].map((i) => a[i] * o + b[i] * (1 - o)); };
  const lum = (p: number[]) => { const q = p.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * q[0] + .7152 * q[1] + .0722 * q[2]; };
  const bad: string[] = [];
  for (const b of document.querySelectorAll<HTMLElement>('.np button')) {
    const r = b.getBoundingClientRect(); if (r.width < 24 || r.height < 24 || r.bottom < 0 || r.top > innerHeight || !b.checkVisibility({ opacityProperty: true, visibilityProperty: true } as any)) continue;
    const g = rgba(getComputedStyle(b).backgroundColor); if (g[3] < 128) continue;   // (without a ground of its own it is no block)
    const marks = [...b.querySelectorAll<HTMLElement>('svg :is(path, rect, circle, line, polyline, polygon, ellipse), span, b, small')].filter((x) => x instanceof SVGElement || [...x.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim()));
    const words = [...b.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim()); if (!marks.length && !words && !b.querySelector('svg')) continue;
    const ground = [g[0], g[1], g[2]], reads = (e: Element, v: string) => { let o = 1; for (let x: Element | null = e; x && x !== b; x = x.parentElement) o *= +getComputedStyle(x).opacity; const k = rgba(v); k[3] *= o; const a = lum(over(k, ground)), z = lum(ground); return (Math.max(a, z) + .05) / (Math.min(a, z) + .05) > 1.5; };
    const ok = words && reads(b, getComputedStyle(b).color) || marks.some((m) => { const q = m.getBoundingClientRect(), s = getComputedStyle(m); return q.width + q.height > 1 && (m as any).checkVisibility() && (m instanceof SVGElement ? s.stroke !== 'none' && reads(m, s.stroke) || s.fill !== 'none' && reads(m, s.fill) : reads(m, s.color)); });
    if (!ok) bad.push(`${b.className} "${b.getAttribute('aria-label') ?? b.textContent!.trim()}"`);
  }
  return bad;
};
for (const view of ['Full', 'Simple'] as const) for (const lag of [0, 300]) test(`${view}, ${lag} ms: every button of Now Playing can be read while they are pressed`, async ({ page }) => {
  test.setTimeout(100_000);
  const line = await open(page, view); line.lag = lag;
  await page.evaluate((f) => { (window as any).__unread = (0, eval)(`(${f})`); }, unread.toString());
  // each button once, and the player's own keys in quick turns; looked at in every second frame from the press on
  const r = await page.evaluate(async ([lag]) => {
    const look = (window as any).__unread as () => string[], seen: Record<string, number> = {}, done: string[] = [], frame = () => new Promise(requestAnimationFrame);
    const watch = async (why: string, ms: number) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await frame(); await frame(); for (const b of look()) seen[`${b} after ${why}`] = (seen[`${b} after ${why}`] ?? 0) + 1; } };
    const skip = /^(Close|Full|Simple|Car mode|Retro|Settings|Go to|Devices|Jam|Share|Talk|Picture|Full ?screen|Sign|Save|Download)/i, key = (b: HTMLElement) => b.getAttribute('aria-label') ?? b.textContent!.trim();
    for (let i = 0; i < 45; i++) {
      const b = [...document.querySelectorAll<HTMLButtonElement>('.np button')].find((x) => !x.disabled && x.offsetWidth && x.checkVisibility() && !skip.test(key(x)) && !x.closest('.q-item, .ls-lyrics') && !done.includes(key(x))); if (!b) break;
      done.push(key(b)); b.click(); await watch(key(b), 260 + lag * 2);
      if (document.querySelector('.np [aria-haspopup][aria-expanded=true]')) { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); (document.querySelector('.np [aria-haspopup][aria-expanded=true]') as HTMLElement)?.click(); await watch('closing ' + key(b), 200 + lag * 2); }
    }
    for (const keys of [['play', 'play', 'play'], ['next', 'play', 'play'], ['prev', 'prev', 'next']]) {
      for (const k of keys) { const b = [...document.querySelectorAll<HTMLElement>(k === 'play' ? '.np [data-key=play]' : `.np button[aria-label="${k === 'next' ? 'Next' : 'Previous'}"]`)].find((x) => x.offsetWidth); b?.click(); await watch(keys.join('+'), 90); }
      await watch(keys.join('+'), 700 + lag * 2);
    }
    await new Promise((f) => setTimeout(f, 800)); return { seen, done, left: look(), dim: [...document.querySelectorAll<HTMLElement>('.np [data-wait]')].map(key) };
  }, [lag]);
  console.log(JSON.stringify(r));
  expect(r.done.length).toBeGreaterThan(8); expect(r.left).toEqual([]); expect(r.dim).toEqual([]);
  expect(Object.entries(r.seen).filter(([, n]) => n > 3), 'longer than a moment').toEqual([]);
});
