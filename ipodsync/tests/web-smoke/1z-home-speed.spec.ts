import { test, expect, Page } from '@playwright/test';

// The owner: Home takes 1-2 s to load. Measured from navigation to the first shelf of songs, signed in, after a first visit (the usual case).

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

const PLAIN = 330;   // ms, /devices on a quiet machine

test('Home shows its shelves quickly', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  for (const n of [0, 1, 2]) { await page.locator('.tracks .track-main').nth(n).click(); await page.waitForTimeout(600); }
  await page.goto('/'); await page.locator('.shelf').first().waitFor();
  const times: number[] = [], shelves: number[] = [];
  // how busy this machine is: the same signed-in site without Home's work. On GitHub's shared machines the very same code took 273 ms one night and
  // 1,255 the next (23 Dec), so a slow machine is allowed in step with that page; a slower Home is not
  const plain = async () => { const t0 = Date.now(); await page.goto('/devices'); await page.locator('main [id^="dv-"]').first().waitFor({ timeout: 15000 }); return Date.now() - t0; };
  await plain(); const others: number[] = [];
  for (let i = 0; i < 4; i++) {
    others.push(await plain());
    const t0 = Date.now();
    await page.goto('/');
    // the top (dial, picks, random grid) first; the shelves under it a moment after (3g1, 21 Dec)
    await page.locator('.home-tri .htri-tile, .shelf .card, .shelf .pick').first().waitFor({ timeout: 15000 });
    times.push(Date.now() - t0);
    await page.locator('.shelf .card, .shelf .pick').first().waitFor({ timeout: 3000 });
    shelves.push(Date.now() - t0);
  }
  console.log('Home to its top (ms): ' + times.join(', ') + '; to the first shelf: ' + shelves.join(', '));
  console.log('the plain page (ms): ' + others.join(', '));
  const slow = Math.min(2, Math.max(1, Math.min(...others) / PLAIN));
  expect(Math.min(...times), `this machine is ${slow.toFixed(2)} times as slow as a quiet one`).toBeLessThan(1000 * slow);   // (28 Dec: 623 to 880 at best on three of GitHub's machines with the same code; whether Home got slower than the last release is measured beside it, in the round before a release)
  expect(Math.min(...shelves)).toBeLessThan(1500 * slow);
});
