import { test, expect, Page } from '@playwright/test';
// (named 1w- so it runs before 2-login, whose wrong-password tests lock this address out of signing in)

// ONE APP 1g-2, layout B ("mode slots", docs/parity/np-1g2.html): on a phone Shuffle and Repeat are slots in the row of quiet actions; with Lyrics
// or Info open the sheet keeps the song in reach at its foot (its line, a full-width seek line, previous / play / next, Shuffle and Repeat); an
// unfolded screen gives the cover the room.
const STATE = 'test-results/np-1g2-state.json';
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.context().storageState({ path: STATE });
  await page.close();
});

async function open(page: Page, url: string) {
  const state = JSON.parse(require('fs').readFileSync(STATE, 'utf8'));
  await page.context().addCookies(state.cookies);
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }).catch(() => null);
  await page.goto(url); await ws; await page.waitForTimeout(1200);
}

async function openPlayer(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await open(page, '/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toBeVisible();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(1000);
}

test('phone: the row of quiet actions is Lyrics, Info, More (shuffle and repeat end the play row); Lyrics keeps the song in reach at the foot', async ({ page }) => {
  await openPlayer(page, 390, 844);
  // icons only since 28 Nov (owner: "…"): their names are their labels
  const words = await page.locator('.ls-actions > .ls-slot, .ls-actions .ls-more-btn').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(words).toEqual(['Lyrics', 'Visualisers', 'Info', 'More options']);   // (Visualisers: their own button since 10 Dec, owner)
  expect((await page.locator('.ls-actions').innerText()).trim()).toBe('');
  // Info opens the Info pane (owner, 28 Nov: "where's Info")
  await page.locator('.ls-actions').getByRole('button', { name: 'Info', exact: true }).click();
  // F (owner, 15 Dec): no tabs at the top on a phone; the Info button at the foot is lit and goes back to the cover
  const footInfo = page.locator('.ls-side .ls-actions').getByRole('button', { name: 'Info', exact: true });
  await expect(footInfo).toHaveClass(/\bon\b/);
  await footInfo.click();
  await expect(page.locator('.ls-side .ls-actions')).toHaveCount(0);   // the page has gone, and its own row of buttons with it
  await page.locator('.ls-actions').getByRole('button', { name: 'Lyrics', exact: true }).click();
  const ctl = page.locator('.ls-side-ctl');
  await expect(ctl).toBeVisible();
  for (const sel of ['.ls-side-seek input', '.ls-side-play', '.ls-side-tr .ls-slot-shuf', '.ls-side-tr .ls-slot-rep']) await expect(ctl.locator(sel)).toBeInViewport();
  // the seek line has the sheet's width, not squashed between two buttons
  const seek = (await ctl.locator('.ls-side-seek input').boundingBox())!;
  expect(seek.width).toBeGreaterThan(390 - 60);
  const before = await ctl.locator('.ls-slot-shuf').getAttribute('aria-pressed');
  await ctl.locator('.ls-slot-shuf').click(); await page.waitForTimeout(300);
  expect(await ctl.locator('.ls-slot-shuf').getAttribute('aria-pressed')).not.toBe(before);
  await ctl.locator('.ls-slot-shuf').click();
});

test('unfolded (690x829): the cover takes the room', async ({ page }) => {
  await openPlayer(page, 690, 829);
  const frame = (await page.locator('.ls-frame').boundingBox())!;
  expect(frame.width).toBeGreaterThan(330);
  // owner, 28 Nov: bigger than it was (345)
  // (365 until 22 Dec: the artist has a line to itself since, with the quality under it, 3t2)
  expect((await page.locator('.ls-cover').boundingBox())!.width).toBeGreaterThanOrEqual(357.5);   // (358 to the eye: the frame round it is a fraction of the window)
});

test('a tablet upright (768x1024) is laid out as a tall phone: the cover takes the width, oO0Oo under it', async ({ page }) => {
  await openPlayer(page, 768, 1024);
  const cover = (await page.locator('.ls-cover').boundingBox())!;
  expect(cover.width).toBeGreaterThan(440);
  const tr = ['.ls-shuf', '.ls-prev', '.ls-ring', '.ls-next', '.ls-rep'];
  const boxes = await Promise.all(tr.map(async (s) => (await page.locator('.ls-transport ' + s).boundingBox())!));
  // one row, below the cover, smallest at the ends and the play button the biggest ("oO0Oo")
  for (const b of boxes) { expect(Math.abs((b.y + b.height / 2) - (boxes[2].y + boxes[2].height / 2))).toBeLessThan(4); expect(b.y).toBeGreaterThan(cover.y + cover.height); }
  expect(boxes[0].height).toBeLessThan(boxes[1].height); expect(boxes[1].height).toBeLessThan(boxes[2].height);
  expect(boxes[4].height).toBeLessThan(boxes[3].height); expect(boxes[3].height).toBeLessThan(boxes[2].height);
});
