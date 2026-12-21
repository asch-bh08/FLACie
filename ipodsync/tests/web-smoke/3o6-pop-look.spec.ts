import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner, 21 Dec (3o6): "…": EQ and Sound wear the DJ
// panel's head (icon and name in the bold sans, the X) and its card.
// heart for a cover and its title in the accent; an album's songs are numbered. The phone's: PageKindTest.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('EQ, Sound and DJ pop-ups share one look', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('button[aria-label^="Play "]').first().click();
  await page.locator('button[aria-label="Open Now Playing"]').first().click();
  const np = page.getByRole('dialog', { name: 'Now Playing' });
  await np.locator('button[aria-label="Equaliser"]:visible').first().click();
  const eq = page.locator('.eq-pop');
  await expect(eq.locator('.pop-title')).toHaveText('Equaliser');
  const look = (sel: string) => page.locator(sel).evaluate(el => { const cs = getComputedStyle(el); return [cs.borderRadius, cs.backgroundColor, cs.paddingTop].join('|'); });
  const eqLook = await look('.eq-pop');
  await eq.locator('.pop-close').click();
  await expect(eq).toHaveCount(0);
  await np.locator('button[aria-label="Sound options"]:visible').first().click();
  await expect(page.locator('.ls-volpill-pop .pop-title')).toHaveText('Sound');
  expect(await look('.ls-volpill-pop')).toBe(eqLook);
  const t = (sel: string) => page.locator(sel).first().evaluate(el => { const cs = getComputedStyle(el); return [cs.fontSize, cs.fontWeight].join('|'); });
  expect(await t('.ls-volpill-pop .pop-title')).toBe('18px|700');
});
