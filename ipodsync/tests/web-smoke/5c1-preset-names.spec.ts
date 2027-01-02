import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 5c1: the six presets of the radio say their station's whole name, a long one too. 5b9: no moving meter in Now Playing's Simple view on a station.
test.use({ locale: 'en-GB' });
test.setTimeout(100_000);
const LONG = ['Lab Radio 5 Live Sports Extra', 'Lab Gemeinschaftsrundfunk Oberammergau'];

async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1200);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
/** Every letter of a key's name, measured where it is drawn: inside its key, not over the picture, not under 11 px. */
const wrong = (page: Page, root: string) => page.evaluate((root) => {
  const out: string[] = []; if (document.documentElement.scrollWidth > innerWidth + 1) out.push('wider than the screen');
  for (const key of document.querySelectorAll<HTMLElement>(`${root} .dab-key`)) {
    if (!key.offsetWidth) continue;
    const s = key.querySelector<HTMLElement>(':scope > span:last-child')!, name = s.textContent!.trim(), k = key.getBoundingClientRect(), pic = key.querySelector('.station-pic')!.getBoundingClientRect(), css = getComputedStyle(s);
    if (!/[a-z]{2}/i.test(name)) out.push(`no name: "${name}"`);
    if (css.textOverflow === 'ellipsis' || css.webkitLineClamp !== 'none') out.push(`${name}: may be cut`);
    if (s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1) out.push(`${name}: cut`);
    if (parseFloat(css.fontSize) < 11) out.push(`${name}: ${css.fontSize}`);
    const r = document.createRange(); r.selectNodeContents(s);
    for (const b of r.getClientRects()) if (b.left < k.left - 1 || b.right > k.right + 1 || b.bottom > k.bottom + 1 || b.top < pic.bottom - 1) { out.push(`${name}: outside its key`); break; }
  }
  return out;
}, root);

for (const [w, h] of [[320, 700], [390, 844], [1440, 900]] as const)
  test(`whole preset names, and no meter in Simple (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/radio');
    const keys = page.locator('.radio-tune .dab-key'); await expect(keys.nth(2)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
    await expect(page.locator('.radio-tune .dab-words'), 'the display says the station in plain letters, as the phone does (5c0)').toBeVisible(); expect(await page.locator('.radio-tune .dab-name canvas').count()).toBe(0);
    expect(await wrong(page, '.radio-tune'), 'the library\'s own names').toEqual([]);
    await page.evaluate((l) => document.querySelectorAll('.radio-tune .dab-key > span:last-child').forEach((e, i) => { if (l[i]) e.firstChild!.nodeValue = l[i]; }), LONG);
    await expect(keys.first()).toContainText(LONG[0]);
    expect(await wrong(page, '.radio-tune'), 'long names').toEqual([]);
    await page.locator('.radio-tune .dab').screenshot({ path: `${process.env.SHOTS || 'test-results'}/5c1-${w}.png` });
    await page.reload(); await expect(keys.nth(2)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
    await keys.nth(1).click(); await expect(page.locator('.radio-tune .dab').getByTestId('dab-air')).toContainText('ON AIR', { timeout: 20_000 });
    await page.locator('.player .bar-song').click();
    const simple = page.getByTestId('np-view').getByRole('button', { name: 'Simple', exact: true });
    await expect(simple).toBeVisible({ timeout: 10_000 }); await simple.click();
    const face = page.getByTestId('np-simple').locator('.np-s-face'); await expect(face.locator('.np-live-song')).toBeVisible();
    await expect(face.locator('.ls-onair, .dab-meter, [data-testid="np-onair"]')).toHaveCount(0);
    expect(await wrong(page, '.np-s'), 'the small radio in Up next').toEqual([]);
  });
