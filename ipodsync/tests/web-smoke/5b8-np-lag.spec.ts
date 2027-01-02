import { test, expect, type CDPSession, type Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 5b8, 5d2 (1 Jan): what made Now Playing and every menu late. Measured with tools/perf/np-film.mjs and smooth.mjs; here only the causes:
// - the page behind the player had all its styles worked out again just after the player opened and in the first picture of its closing
// - a style rule that ended in "button" after :has() did the same to every button of the page whenever anything was put in or taken out
// - the sleeve that grows out of the bar was a clip, drawn by the page's own thread, and stood still while that was busy with the player
/** The most elements one pass over the styles had while `act` and the time after it ran. */
async function most(page: Page, cdp: CDPSession, act: () => Promise<unknown>, ms: number) {
  const ev: any[] = [], on = (e: any) => ev.push(...e.value); cdp.on('Tracing.dataCollected', on);
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'blink.user_timing'] } } as any);
  await page.evaluate(() => performance.mark('act')); await act(); await page.waitForTimeout(ms);
  const end = new Promise((f) => cdp.once('Tracing.tracingComplete', f)); await cdp.send('Tracing.end'); await end; cdp.off('Tracing.dataCollected', on);
  const t0 = ev.find((e) => e.name === 'act'); expect(t0, 'the trace came').toBeTruthy();
  return Math.max(0, ...ev.filter((e) => e.name === 'UpdateLayoutTree' && e.pid === t0.pid && e.ts >= t0.ts).map((e) => e.args.elementCount ?? 0));
}
const click = (page: Page, label: string) => page.evaluate((l) => [...document.querySelectorAll<HTMLElement>(`button[aria-label="${l}"]`)].find((b) => b.getClientRects().length)!.click(), label);

test('The page behind Now Playing is left as it was, and nothing added to a page touches its buttons', async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: 1900, height: 945 });
  await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('.track button.track-main').first().click(); await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause');
  await page.locator('.player [data-key=play]').click();   // (the test songs last three seconds)
  // a few thousand elements behind it, as a large library has
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'many'; d.innerHTML = '<p><button>a</button><span>b</span></p>'.repeat(1000); document.querySelector('main.content')!.append(d); });
  await page.mouse.move(5, 5); await page.waitForTimeout(1500);
  const cdp = await page.context().newCDPSession(page);
  expect.soft(await most(page, cdp, () => page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<p>x</p>'; document.body.append(d); }), 300), 'something small put into the page').toBeLessThan(900);
  await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(300); const high = () => page.evaluate(() => document.querySelector('main.content')!.clientHeight), was = await high();
  await click(page, 'Open Now Playing'); await expect(page.locator('.np .ls-names h2').first()).toBeVisible();
  await expect.soft(page.locator('main.content')).toHaveCSS('content-visibility', 'hidden');
  expect.soft(Math.abs(await high() - was), 'the page is as long as it was').toBeLessThan(3); await page.waitForTimeout(500);
  expect.soft(await most(page, cdp, () => click(page, 'Close Now Playing'), 1200), 'Now Playing closing').toBeLessThan(2500);
  await expect(page.locator('.np')).toHaveCount(0); await expect(page.locator('#many')).toBeVisible();
  expect(Math.abs(await high() - was)).toBeLessThan(3);
});

test('The sleeve that grows out of the bar moves without the page\'s own thread', async ({ page }) => {
  test.setTimeout(60_000); await page.setViewportSize({ width: 1900, height: 945 });
  await signIn(page); await page.goto('/songs'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  await page.locator('.track button.track-main').first().click(); await expect(page.locator('.player [data-key=play]')).toHaveAttribute('aria-label', 'Pause'); await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const bar = document.querySelector('.player .bar')!.getBoundingClientRect(); [...document.querySelectorAll<HTMLElement>('button[aria-label="Open Now Playing"]')].find((b) => b.getClientRects().length)!.click();
    const box = document.querySelector('.np-soon')!, all = box.getAnimations({ subtree: true }); for (const a of all) a.pause();
    const at = (t: number) => { for (const a of all) a.currentTime = t; const g = (box.querySelector('i') ?? box).getBoundingClientRect(); return [g.left, g.top, g.right].map(Math.round); };
    return { props: [...new Set(all.flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k))))].filter((k) => !/^(offset|easing|composite|computedOffset|transformOrigin)$/.test(k)), bar: [bar.left, bar.top, bar.right].map(Math.round), start: at(0), end: at(559.9), top: Math.round(box.getBoundingClientRect().top) };
  });
  expect(r.props).toEqual(['transform']);
  r.start.forEach((v, i) => expect(Math.abs(v - r.bar[i]), 'it starts on the bar').toBeLessThan(3));
  expect(r.end[0]).toBeLessThanOrEqual(1); expect(r.end[1], 'its round corners end above the edge').toBeLessThanOrEqual(r.top - 20); expect(r.end[2]).toBeGreaterThanOrEqual(1899);
  await page.screenshot({ path: 'test-results/shots/5b8-sleeve-end.png' });
});
