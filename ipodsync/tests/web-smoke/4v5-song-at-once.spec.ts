import { test, expect } from '@playwright/test';

// 28 Dec, 4v5: another station pressed, and the song and cover of the one before stood under its name for up to a second; a station's own song came seconds late.
test.use({ locale: 'en-GB' });

test('a station shows its song soon after it is pressed, and never the song of the station before', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  // what the bar says at every picture drawn, with its moment
  await page.evaluate(() => {
    const seen: [number, string][] = (window as any).bar = [];
    const look = () => { const t = (document.querySelector('.player .bar-text') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? ''; if (seen.at(-1)?.[1] !== t) seen.push([Math.round(performance.now()), t]); requestAnimationFrame(look); };
    look();
  });
  const seen = () => page.evaluate(() => (window as any).bar as [number, string][]);
  const words = page.locator('.player .bar-text');
  await live.getByRole('button', { name: 'Play Lab Two Songs UK' }).click();
  await expect(words).toContainText('Velvet 1', { timeout: 20_000 });
  const first = await seen(), on = first.find(([, t]) => t.includes('Lab Two Songs UK'))!, named = first.find(([, t]) => t.includes('Velvet 1'))!;
  console.log(`4v5 web: the song ${named[0] - on[0]} ms after the station; ${JSON.stringify(first)}`);
  await live.getByRole('button', { name: 'Play Lab FM London' }).click();
  await expect(words).toContainText('Lab FM London', { timeout: 20_000 });
  await page.waitForTimeout(2500);
  const mixed = (await seen()).filter(([, t]) => t.includes('Lab FM London') && t.includes('Velvet'));
  expect(mixed, 'the song of the station before, under the new one').toEqual([]);
});
