import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3t9 (22 Dec): Retro when things are not as they should be: nothing playing, a very long name, no connection.
const SCENES = ['ipod', 'car', 'hifi', 'boombox', 'minidisc', 'discman'];
const LONG = 'Symphony for the Very Long Winter Evenings Beside the Harbour, Part Two (Live at the Old Theatre, 25th Anniversary Edition)';
const pic = async (page: Page, n: string) => { if (process.env.RETRO_PICS) await page.screenshot({ path: `${process.env.RETRO_PICS}/${n}.png` }); };
async function open(page: Page, scene: string) {
  await page.evaluate((s) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 1, scene: s })), SCENES.indexOf(scene));
  await page.goto('/retro');
  await expect(page.locator(`[data-testid=retro][data-scene=${scene}]`)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(700);
}
/** What sticks out of the scene, or makes the page scroll sideways. */
const out = (page: Page) => page.evaluate(() => {
  const r = document.querySelector('[data-testid=retro]')!.getBoundingClientRect(), u = document.querySelector('[data-testid=retro-unit]')?.getBoundingClientRect(), bad: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page scrolls sideways');
  if (u && (u.left < r.left - 4 || u.right > r.right + 4 || u.top < r.top - 4 || u.bottom > r.bottom + 4)) bad.push('device out of the scene');
  return bad;
});

for (const scene of SCENES.slice(1)) test(`${scene}: nothing playing, a long name, no connection`, async ({ page }) => {
  // (the page's own line to the server, so it can be cut as a lost signal does)
  let down = false; const lines: (() => void)[] = [];
  await page.routeWebSocket(/_blazor/, (ws) => { if (down) { void ws.close({ code: 1011 }); return; } const server = ws.connectToServer(); lines.push(() => { void server.close(); void ws.close({ code: 1011 }); }); });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') require('fs').appendFileSync('/tmp/a3-polish-stack.txt', scene + ' CONSOLE ' + m.text() + '\n'); }); page.on('pageerror', (e) => require('fs').appendFileSync('/tmp/a3-polish-stack.txt', scene + ' ' + e.stack + '\n'));
  await signIn(page);
  await open(page, scene);
  // (opened on a wide window the Retro panel is open; on a phone it is a sheet over the scene, so it is closed as a person would)
  const panel = page.getByTestId('ipod-panel');
  if ((await panel.getAttribute('class'))!.includes('open')) await page.getByTestId('ipod-gear').click();
  await expect(panel).not.toHaveClass(/\bopen\b/);
  for (const [w, h] of [[320, 568], [768, 1024], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350);
    expect(await out(page), `empty at ${w}`).toEqual([]);
    await pic(page, `${scene}-empty-${w}`);
  }
  // Play with nothing in it starts your music
  await page.locator('[data-testid=retro] [data-ctl=play]').first().click();
  await expect(page.getByTestId('retro')).toHaveAttribute('data-playing', 'true', { timeout: 8000 });
  // a very long name stays on its display
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByTestId('retro-title').first().evaluate((e, t) => { ((e.querySelector('span:not(.mq-in)') ?? e) as HTMLElement).textContent = t; }, LONG);
  await page.waitForTimeout(400);
  expect(await out(page), 'long name').toEqual([]);
  await pic(page, `${scene}-long-320`);
  // the line drops for a while: the scene stays as it is, and its Play key works again once the line is back
  down = true; for (const l of lines.splice(0)) l();
  await page.waitForTimeout(4000);
  expect(await out(page), 'no line').toEqual([]);
  await expect(page.getByTestId('retro-title').first()).toBeAttached();
  await pic(page, `${scene}-offline-320`);
  down = false;
  const was = await page.getByTestId('retro').getAttribute('data-playing');
  await expect(async () => {
    if (await page.getByTestId('retro').getAttribute('data-playing') === was) await page.locator('[data-testid=retro] [data-ctl=play]').first().click({ timeout: 1000 });
    expect(await page.getByTestId('retro').getAttribute('data-playing')).not.toBe(was);
  }).toPass({ timeout: 20_000, intervals: [700] });
  expect(errors).toEqual([]);
});
