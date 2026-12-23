import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { signIn } from './sharp-helpers';
const dir = process.env.COVERS!, out = process.env.OUT!, files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort();
const pick = (process.env.PICK ?? '0,3').split(',').map((n) => files[+n % files.length]);
for (const cover of pick) for (const [name, w, h, theme] of [['phone', 390, 844, 'dark'], ['laptop', 1366, 768, 'dark'], ['pc', 1920, 1080, 'dark'], ['light', 1366, 768, 'light'], ['side', 844, 390, 'dark']] as const) test(`${name} ${cover}`, async ({ page }) => {
  if (cover !== pick[0] && ['light', 'side'].includes(name)) return;
  test.setTimeout(120_000);
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((t) => { try { localStorage.setItem('flacie.playerTips', '3'); } catch { } }, theme);
  await page.route(/\/art\//, (r) => r.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(`${dir}/${cover}`) }));
  await signIn(page);
  if (theme === 'light') await page.evaluate(() => (window as any).flacieUi.set(JSON.stringify({ theme: 'light' })));
  await page.goto('/songs');
  await page.locator('.track-main').first().click();
  await page.locator('.player .bar-text').click();
  await expect(page.locator('.np .ls-names h2')).toBeVisible();
  await page.waitForTimeout(2600);
  await page.mouse.move(w / 2, 3);
  const s = (k: string) => page.screenshot({ path: `${out}/${name}-${cover.replace('.jpg', '')}-${k}.jpg`, type: 'jpeg', quality: 85 });
  if (['phone', 'laptop'].includes(name) && cover === pick[0]) {   // the same song at the same second as the pictures before
    if (name === 'laptop') await page.getByRole('tab', { name: 'Up next', exact: true }).first().click();
    const song = name === 'phone' ? 'Harbour 19' : 'Harbour 3', at = name === 'phone' ? '0:01' : '0:00';
    await page.waitForFunction(([song, at]) => document.querySelector('.np .ls-names h2')?.textContent?.trim() === song && document.querySelector('.np .ls-times')?.textContent?.trim().startsWith(at), [song, at], { timeout: 60000, polling: 50 }).catch(() => console.log('missed'));
    await page.mouse.move(w / 2, 3); await page.waitForTimeout(300); await s('same');
  }
  await s('open');
  if (cover !== pick[0]) return;
  for (const t of name === 'phone' ? [] : ['Up next', 'Lyrics', 'Visualisers', 'Info']) { await page.getByRole('tab', { name: t, exact: true }).first().click(); await page.mouse.move(w / 2, 3); await page.waitForTimeout(1500); await s(t.replace(' ', '')); }
  if (name === 'phone') { await page.locator('.np').getByRole('button', { name: /^Lyrics/ }).first().click(); await page.waitForTimeout(1500); await s('Lyrics'); }
});
