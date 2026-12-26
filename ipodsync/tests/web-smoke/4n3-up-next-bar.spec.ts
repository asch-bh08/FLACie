import { test, expect, Page } from '@playwright/test';

// 4n3: Now Playing on a PC has the next song between the mic and Shuffle; it covers nothing, and a tap opens Up next
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}
async function openPlayer(page: Page) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(700);
}

test('a PC, 1024 to 2560 px: the Up next line fits between the mic and Shuffle and opens Up next', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page); await openPlayer(page);
  const line = page.locator('.ls-dock-next button');
  await expect(line).toBeVisible();
  await expect(line).toHaveAccessibleName(/^Up next: ./);
  for (const [w, h] of [[1024, 700], [1100, 800], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
    const at = await box('.ls-dock-next button'), shuffle = await box('.ls-transport .ls-shuf');
    // the right edge of the buttons before it (More, devices, DJ, mic: whichever this width draws)
    const before = await page.locator('.ls-dock-l > *:not(.ls-dock-next)').evaluateAll((els) => Math.max(0, ...els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.right)));
    console.log(w, 'line', Math.round(at.x), Math.round(at.width), 'buttons end', Math.round(before), 'shuffle', Math.round(shuffle.x));
    expect(at.x, `${w}: clear of the mic`).toBeGreaterThanOrEqual(before);
    expect(at.x + at.width, `${w}: clear of Shuffle`).toBeLessThanOrEqual(shuffle.x - 4);
    expect(at.width, `${w}: wide enough to press`).toBeGreaterThanOrEqual(40);
    await page.screenshot({ path: test.info().outputPath(`bar-${w}.png`) });
  }
  await page.getByRole('tab', { name: 'Info' }).click();
  await line.click();
  await expect(page.getByRole('tab', { name: 'Up next' })).toHaveAttribute('aria-selected', 'true');
  // nothing after the last song (Autoplay off would be the same): no line
});

test('a phone: the bar line is not drawn (the line at the foot is the phone\'s)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page); await openPlayer(page);
  await expect(page.locator('.ls-dock-next')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('phone.png') });
});
