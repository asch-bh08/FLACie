import { test, expect, type Locator, type Page } from '@playwright/test';

// A station that was played is found again (1g9): under Frequently played on Radio, in Search by its name (also when the station list does not answer)
// and first in Home's radio row, at the smallest phone, a common phone and a wide window, with nothing cut off or scrolling sideways.
// As "guest", whom no other test plays a station as: the one played here is the only one, so it has to be the first. The phone's half is radio-places-android.mjs.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const NAME = 'Lab FM London';
test.use({ locale: 'en-GB' });

/** The card is whole: inside the window from side to side, its name not clipped, and the page no wider than the window. */
async function whole(page: Page, card: Locator, where: string) {
  await expect(card, where).toBeVisible({ timeout: 20_000 });
  await expect(async () => { await card.scrollIntoViewIfNeeded({ timeout: 2000 }); }, `${where}: into view`).toPass({ timeout: 15_000 });   // (a row of Home can be drawn anew just then)
  await page.waitForTimeout(400);
  expect(await card.evaluate((c) => {
    const out: string[] = [], b = c.getBoundingClientRect(), n = c.querySelector<HTMLElement>('.radio-pop-name')!;
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push('the page scrolls sideways');
    if (b.left < -1 || b.right > innerWidth + 1) out.push(`the card reaches from ${b.left} to ${b.right} of ${innerWidth}`);
    if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1) out.push('the name is cut');
    return out;
  }), where).toEqual([]);
}

test('a played station is found under Frequently played, in Search by name and first in Home\'s radio row', async ({ page, request }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('guest'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/radio');
  const live = page.getByRole('list', { name: 'DAB stations' });
  await expect(live).toBeVisible({ timeout: 20_000 });
  await live.getByRole('button', { name: `Play ${NAME}` }).click();
  await expect(page.locator('.player .live-heart > button').first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await (await page.request.get('/api/radio/frequent')).json()).map((x: { name: string }) => x.name), { timeout: 20_000 }).toContain(NAME);
  // (26 Dec: ON AIR and STOPPED ran over the radio's line in the bar, in the 44 px meant for a time)
  expect(await page.locator('.player .bar-live-seek').evaluate((s) => { const w = s.querySelector('span')!, l = s.querySelector('input')!.getBoundingClientRect(); return w.scrollWidth - w.clientWidth <= 1 && w.getBoundingClientRect().right <= l.left; }), 'the word beside the radio line is clear of it').toBe(true);
  try {
    for (const [w, h] of [[320, 568], [390, 844], [1440, 900]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/radio');
      await whole(page, page.getByRole('region', { name: 'Frequently played' }).getByRole('button', { name: `Play ${NAME}` }), `Radio ${w}`);
      await page.goto('/');
      const first = page.getByRole('group', { name: 'Radio stations' }).locator('> *').first();
      await expect(first, `Home ${w}`).toHaveAttribute('aria-label', `Play ${NAME}`, { timeout: 20_000 });
      await page.waitForTimeout(1200);   // (Home's rows settle)
      await whole(page, first, `Home ${w}`);
      // the station list is away: what Search shows then is what was played
      await request.get(`${MOCK}/__radio/down?on=1`);
      await page.goto('/search?q=Lab%20FM');
      await whole(page, page.getByRole('region', { name: 'Radio stations' }).getByRole('button', { name: `Play ${NAME}` }), `Search ${w}`);
      await expect(page.getByText('Nothing matches'), 'a station is found, so never that nothing matches').toHaveCount(0);   // (26 Dec: it said so right above the station)
      await request.get(`${MOCK}/__radio/down?on=0`);
    }
  } finally { await request.get(`${MOCK}/__radio/down?on=0`); }
});
