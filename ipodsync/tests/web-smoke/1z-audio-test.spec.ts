// The Audio test page as a report: four checks answered one question at a time in the sheet, the answer staying on its line, Stop and the level at
// the foot all the while, and every single test still in the list under it.
import { test, expect, Page } from '@playwright/test';

async function open(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.goto('/headphones');
  await page.waitForTimeout(1500);   // wired up once the live connection is up
}
const row = (page: Page, k: string) => page.locator(`[data-check="${k}"]`);
const answer = (page: Page, a: string) => page.locator('#at-ans').getByRole('button', { name: a, exact: true }).click();
const peak = (page: Page) => page.evaluate(() => (window as any).hp.peak());

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) test(`the four checks fill in the report (${size.width} wide)`, async ({ page }) => {
  await page.setViewportSize(size); await open(page);
  await expect(page.locator('#at-say')).toHaveText('Nothing tested yet');
  await expect(page.locator('.at-bar')).toBeInViewport({ ratio: 1 });

  await row(page, 'sides').click();
  await expect(page.locator('#at-sheet')).toBeVisible();
  await expect(page.locator('#at-ans button').last()).toBeInViewport({ ratio: 1 });
  await page.locator('#hp-level').fill('60');
  await expect.poll(() => peak(page), { timeout: 8000 }).toBeGreaterThan(20);
  await answer(page, 'Left'); await expect(page.locator('#at-sheet')).toBeVisible(); await answer(page, 'Right');
  await expect(page.locator('#at-sheet')).toBeHidden();
  await expect(row(page, 'sides')).toContainText('Left and right are correct'); await expect(row(page, 'sides')).toHaveClass(/good/);
  await expect(page.locator('#at-say')).toHaveText('1 of 4 done');

  await row(page, 'mid').click(); await answer(page, 'Left');
  await expect(row(page, 'mid')).toContainText('Louder on the left'); await expect(row(page, 'mid')).toHaveClass(/bad/);

  await row(page, 'bass').click(); await expect(page.locator('#at-now')).toHaveText('25 Hz'); await answer(page, 'I hear it');
  await expect(row(page, 'bass')).toContainText('You hear from 25 Hz: deep enough');

  await row(page, 'treble').click(); await expect(page.locator('#at-now')).toHaveText('10 kHz'); await answer(page, 'It is gone');
  await expect(row(page, 'treble')).toContainText('You hear up to 10 kHz: high sounds are soft');
  await expect(page.locator('#at-say')).toHaveText('2 things to look at');

  // the same check again replaces its answer
  await row(page, 'mid').click(); await answer(page, 'Middle');
  await expect(row(page, 'mid')).toContainText('Voices sit in the middle'); await expect(page.locator('#at-say')).toHaveText('1 thing to look at');
});

test('Stop, Escape and a press beside the sheet end a check without an answer; reaching the end of the climb is one', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  const closed = async () => { await expect(page.locator('#at-sheet')).toBeHidden(); await expect(page.locator('#hp-root')).not.toHaveClass(/live/); await expect(page.locator('#at-say')).toHaveText('Nothing tested yet'); };
  await row(page, 'sides').click(); await answer(page, 'Left'); await page.getByRole('button', { name: 'Stop', exact: true }).click(); await closed();
  await row(page, 'sides').click(); await page.keyboard.press('Escape'); await closed();
  await expect(row(page, 'sides')).toBeFocused();
  await row(page, 'mid').click(); await page.locator('.at-shade').click({ position: { x: 40, y: 120 } }); await closed();
  // stopped half way, the two sides are asked from the start again
  await row(page, 'sides').click(); await answer(page, 'Right'); await expect(page.locator('#at-sheet')).toBeVisible(); await answer(page, 'Left');
  await expect(row(page, 'sides')).toContainText('Swapped');
  await row(page, 'bass').click();
  await expect(row(page, 'bass')).toContainText('No deep sounds heard', { timeout: 20_000 }); await expect(page.locator('#at-sheet')).toBeHidden();
});

test('every single test is in the list, and the foot tells what to listen for while one plays', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  await expect(page.locator('.at-list summary')).toHaveCount(8);
  await expect(page.locator('#hp-scope')).toBeHidden();
  await page.locator('[data-panel="bass"] summary').click(); await page.locator('[data-act="kick"]').click();
  await expect(page.locator('#hp-scope')).toBeInViewport({ ratio: 1 }); await expect(page.locator('#hp-status')).toContainText('Kick drum');
  await page.locator('.at-stop').click(); await expect(page.locator('#hp-scope')).toBeHidden();
});

test('another ear while the tone plays keeps it playing, with the foot and its row still saying so', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  await page.locator('[data-panel="tone"] summary').click(); await page.locator('[data-act="tone"]').click();
  await expect(page.locator('#hp-scope')).toBeVisible();
  await page.locator('.hp-chip', { has: page.locator('input[value="L"]') }).click();
  await expect(page.locator('#hp-scope')).toBeVisible(); await expect(page.locator('#hp-status')).toContainText('1 kHz sine');
  await expect(page.locator('.hp-test.playing [data-act="tone"]')).toHaveAttribute('data-on', '1');
  // and that row's button still stops it
  await page.locator('[data-act="tone"]').click(); await expect(page.locator('#hp-scope')).toBeHidden();
});
