import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { openRow, toRow } from './ipod-helpers';

// The middle button held (3t9, 23 Dec): the nanos open a small menu (Browse Album, Browse Artist, Add to On-The-Go, Cancel); the ones before it put the song straight on
// the On-The-Go list and blink. The list is a playlist of the account, so it is there on the phone too.
const open = async (page: Page, model: string) => {
  await page.evaluate((m) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: m, look: 1, scene: 0 })), model);
  await page.goto('/retro'); await expect(page.getByTestId('ipod')).toHaveAttribute('data-model', model, { timeout: 20_000 });
  await expect(page.getByTestId('ipod-list')).toBeVisible({ timeout: 20_000 }); await page.getByTestId('ipod-keys').focus();
};
const hold = async (page: Page, done: () => Promise<void>) => { const b = (await page.getByTestId('ipod-center').boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); try { await done(); } finally { await page.mouse.up(); } };
const title = (page: Page) => page.getByTestId('ipod-title'), rows = (page: Page) => page.getByTestId('ipod-held-row');
/** The On-The-Go playlist's songs, as the list page of the account shows it; and it goes again, so no other spec finds it. */
const removeList = async (page: Page) => {
  await page.goto('/playlists'); await page.waitForTimeout(800); const card = page.locator('a[href^="/playlist/"]', { hasText: 'On-The-Go' }).first();
  if (!(await card.count())) return; await card.click(); await page.waitForURL(/\/playlist\//);
  await page.goto(new URL(page.url()).pathname + '/edit'); await page.getByRole('button', { name: 'Delete playlist' }).click(); await page.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForURL(/\/playlists$/, { timeout: 15_000 });
};

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1366, height: 768 }); await signIn(page); });

test('the nanos: held on a song a small menu opens; its album, its artist, or nothing', async ({ page }) => {
  await open(page, 'nano4'); await openRow(page, 'Music', 'Songs'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);
  await hold(page, async () => { await expect(rows(page)).toHaveText(['Browse Album', 'Browse Artist', 'Add to On-The-Go', 'Cancel'], { timeout: 5000 }); });
  await expect(rows(page), 'letting go chooses nothing').toHaveCount(4);
  // the menu lies on the screen whole
  const s = (await page.getByTestId('ipod-lcd').boundingBox())!, last = (await rows(page).last().boundingBox())!; expect(last.y + last.height).toBeLessThanOrEqual(s.y + s.height + 1); expect(last.x).toBeGreaterThanOrEqual(s.x - 1);
  await page.keyboard.press('Escape'); await expect(rows(page)).toHaveCount(0); await expect(title(page)).toHaveText('Songs');
  await hold(page, async () => { await expect(rows(page)).toHaveCount(4, { timeout: 5000 }); });
  await page.keyboard.press('ArrowDown'); await expect(rows(page).nth(1)).toHaveClass(/sel/); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
  await expect(title(page)).not.toHaveText('Songs'); await expect(page.getByTestId('ipod-row').first()).toBeVisible();
  await page.keyboard.press('Escape'); await expect(title(page)).toHaveText('Songs');
});

test('On-The-Go: from the hold menu of a nano, straight from the button of a black-and-white one; the list is under Playlists', async ({ page }) => {
  test.setTimeout(90_000);
  await removeList(page);   // an earlier run that was cut off may have left one
  try {
    await open(page, 'nano4'); await openRow(page, 'Music', 'Songs'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);
    const one = (await page.locator('[data-testid=ipod-row].sel .lcd-label').textContent())!.trim();
    await hold(page, async () => { await expect(rows(page)).toHaveCount(4, { timeout: 5000 }); }); await rows(page).nth(2).click(); await expect(rows(page)).toHaveCount(0);
    await open(page, 'ipod4'); await openRow(page, 'Music', 'Songs'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);
    const two = (await page.locator('[data-testid=ipod-row].sel .lcd-label').textContent())!.trim(); expect(two).not.toBe(one);
    await hold(page, async () => { await expect(page.locator('.lcd-in.flash')).toHaveCount(1, { timeout: 5000 }); }); await expect(rows(page)).toHaveCount(0); await expect(page.locator('.lcd-in.flash')).toHaveCount(0);
    await page.keyboard.press('Escape'); await openRow(page, 'Playlists'); await toRow(page, 'On-The-Go'); await page.keyboard.press('Enter'); await expect(title(page)).toHaveText('On-The-Go');
    const in_ = (await page.getByTestId('ipod-row').locator('.lcd-label').allTextContents()).map((x) => x.trim()); expect(in_).toEqual(expect.arrayContaining([one, two]));
  } finally { await removeList(page); }
});

test('the wheel spun fast through Songs goes letter by letter, and row by row again once it slows down', async ({ page }) => {
  await open(page, 'classic6'); await openRow(page, 'Music', 'Songs'); await page.waitForTimeout(400);
  // what the wheel chose, step by step (watched in the page: reading it from here would slow the spin down)
  await page.evaluate(() => {
    const w = window as unknown as { seen: { row: string; letter: string }[] }; w.seen = [];
    new MutationObserver(() => {
      const row = document.querySelector('[data-testid=ipod-row].sel .lcd-label')?.textContent?.trim() ?? '', letter = document.querySelector('[data-testid=ipod-letter]')?.textContent?.trim() ?? '';
      if (row && w.seen.at(-1)?.row !== row) w.seen.push({ row, letter });
    }).observe(document.querySelector('[data-testid=ipod-lcd]')!, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const b = (await page.getByTestId('ipod-wheel').boundingBox())!, cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width * 0.4; let a = 0;
  const to = () => page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
  const seen = () => page.evaluate(() => (window as unknown as { seen: { row: string; letter: string }[] }).seen);
  // (as far round as a thumb at 1200 degrees a second gets in the time that really passed: with fixed steps a busy computer made the spin a slow one)
  await to(); await page.mouse.down(); for (let i = 0, was = Date.now(); i < 90; i++) { const now = Date.now(); a += Math.min(130, Math.max(30, (now - was) * 1.2)) * Math.PI / 180; was = now; await to(); await page.waitForTimeout(12); }
  const fast = await seen(); await page.mouse.up();
  // the longest run of steps that each landed on another first letter: rows by themselves give one or two in a list like this
  const run = (l: { row: string }[]) => { let best = 0, now = 0; for (let i = 1; i < l.length; i++) { now = l[i].row[0].toUpperCase() !== l[i - 1].row[0].toUpperCase() ? now + 1 : 0; best = Math.max(best, now); } return best; };
  // (on a busy computer the wheel's news comes in bigger lots: L N P Q W Z was the whole way to the end in five steps, 24 Dec. So: with the letter up each step is
  // another letter, and it goes on for six of them or to the end of the list)
  const big = fast.filter((x) => x.letter); expect(big.length, JSON.stringify(fast)).toBeGreaterThanOrEqual(4); expect(run(big), JSON.stringify(fast)).toBe(big.length - 1);
  if (run(fast) < 6) expect(big.at(-1)!.letter, JSON.stringify(fast)).toBe('Z');
  // slowly back: the names under one letter come one after the other again
  const from = fast.length; await to(); await page.mouse.down(); for (let i = 0; i < 70; i++) { a -= Math.PI / 45; await to(); await page.waitForTimeout(35); } await page.mouse.up();
  const slow = (await seen()).slice(from); expect(slow.length, JSON.stringify(slow)).toBeGreaterThan(4); expect(run(slow), JSON.stringify(slow)).toBeLessThan(5);
  expect(slow.some((x, i) => i > 0 && x.row[0] === slow[i - 1].row[0]), JSON.stringify(slow)).toBe(true);
});
