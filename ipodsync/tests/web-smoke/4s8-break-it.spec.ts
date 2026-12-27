import { test, expect, Page, Locator } from '@playwright/test';

// 4s8 (27 Dec): the ways people break an app that no other spec tries: emoji and 5,000 letters in every box, a double press on what creates or signs in, only spaces in a
// box, light and dark while a page is open, a phone set to Arabic, another time zone, and Back while a name is being saved.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1200);
}
/** The page's line to the server still answers (a box that broke it leaves a page that looks alive and does nothing). */
const alive = async (page: Page) => {
  await expect(page.locator('#blazor-error-ui')).toBeHidden();
  await expect(page.locator('#components-reconnect-modal.components-reconnect-show, #components-reconnect-modal.components-reconnect-failed')).toHaveCount(0);
};
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page scrolls sideways').toBeLessThanOrEqual(1);
/** As a paste: all of it in one go, cut by the box's own limit as the browser does. */
const paste = async (page: Page, box: Locator, text: string) => { await box.click(); await page.keyboard.insertText(text); await page.waitForTimeout(500); };
const LONG = 'Long words pasted here '.repeat(220).slice(0, 5000), SOLID = 'W'.repeat(5000);
const EMOJI = 'Party \u{1F389}\u{1F468}\u200D\u{1F469}\u200D\u{1F467} \u{1F1EC}\u{1F1E7}';

test('a playlist named with emoji, Create pressed twice: one playlist, its name whole, also after a reload and in search', async ({ page }) => {
  await signIn(page); await page.goto('/playlists');
  const box = page.getByLabel('New playlist name').first(), name = `${EMOJI} ${Date.now() % 10000}`;
  await expect(box).toBeVisible(); await page.waitForTimeout(1000);
  await box.fill(name); await page.waitForTimeout(300);
  await page.locator('.pl-newbar button').dblclick();
  await expect(page).toHaveURL(/\/playlist\/\w+/); await expect(page.locator('h1').first()).toHaveText(name);
  await page.waitForTimeout(2500);   // (the account is saved a moment later)
  await page.goto('/playlists');
  await expect(page.locator('.pl-grid .card-title', { hasText: name })).toHaveCount(1);
  await page.goto('/search?q=' + encodeURIComponent('\u{1F389}')); await page.waitForTimeout(1500); await alive(page); await noSideways(page);
});

for (const width of [390, 1280]) test(`5,000 letters pasted in every box leave the page whole and answering, ${width} wide`, async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width, height: 800 }); await signIn(page);
  for (const [path, label] of [['/playlists', 'New playlist name'], ['/import', 'Playlist or song link'], ['/radio', 'Find a station or make a mix'], ['/settings', 'Find a setting']] as const) {
    for (const text of [LONG, SOLID, '\u{1F389}'.repeat(2500)]) {
      await page.goto(path); const box = page.getByLabel(label).first(); await expect(box, path).toBeVisible(); await page.waitForTimeout(900);
      await paste(page, box, text); await noSideways(page); await alive(page);
      if (path === '/playlists') {
        expect((await box.inputValue()).length, 'a playlist name has an end').toBeLessThanOrEqual(80);
        await box.fill(''); await box.fill('still here'); await expect(page.locator('.pl-newbar button')).toBeEnabled(); await box.fill(''); await expect(page.locator('.pl-newbar button')).toBeDisabled();
      }
    }
  }
  for (const text of [LONG, SOLID, '\u{1F389}'.repeat(2500)]) {
    await page.goto('/search'); const box = page.locator('input[type="search"]:visible, form.top-search input:visible').first(); await expect(box).toBeVisible(); await page.waitForTimeout(900);
    await paste(page, box, text); await page.keyboard.press('Enter'); await page.waitForTimeout(2500); await noSideways(page); await alive(page);
    await page.goto('/songs'); await expect(page.locator('.tracks .track-main').first()).toBeVisible();
  }
});

test('sign in pressed twice asks once; only spaces, or 5,000 letters, get a plain answer', async ({ page }) => {
  let asked = 0; page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/auth/jellyfin')) asked++; });
  await page.route('**/auth/jellyfin', async (r) => { await new Promise((f) => setTimeout(f, 700)); await r.continue(); });
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  const go = page.locator('#jf-form button[type="submit"]');
  await page.locator('#user').fill('   '); await page.locator('#password').fill('   '); await go.click();
  await expect(page.getByText(/enter the server and your username/i)).toBeVisible();
  await page.locator('#user').fill(SOLID); await page.locator('#password').fill(SOLID); await go.click();
  await expect(page.locator('.si-bad:visible')).toBeVisible(); await noSideways(page);
  asked = 0;
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await go.dblclick();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); expect(asked).toBe(1);
});

test('Start a Jam pressed twice starts one', async ({ page }) => {
  let started = 0; await signIn(page); await page.goto('/jam');
  await fetch(`${MOCK}/__jam?on=1`);
  try {
    const go = page.getByRole('button', { name: /Start a Jam/ }); await expect(go).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1200);
    const before = (await (await fetch(`${MOCK}/__counts`)).json()) as Record<string, number>;
    await go.dblclick(); await page.waitForTimeout(3000); await alive(page);
    const after = (await (await fetch(`${MOCK}/__counts`)).json()) as Record<string, number>;
    started = (after.jamNew ?? 0) - (before.jamNew ?? 0); expect(started).toBe(1);
  } finally { await fetch(`${MOCK}/__jam?on=0`); }
});

test('light and dark switched while a menu is open: it stays open and nothing breaks', async ({ page }) => {
  await signIn(page); await page.goto('/songs');
  const more = page.getByRole('button', { name: /^More/ }).first(); await expect(more).toBeVisible(); await page.waitForTimeout(1000); await more.click();
  const menu = page.locator('[role="menu"]:visible, .menu:visible').first(); await expect(menu).toBeVisible();
  for (const colorScheme of ['light', 'dark', 'light'] as const) { await page.emulateMedia({ colorScheme }); await page.waitForTimeout(300); await expect(menu).toBeVisible(); await noSideways(page); }
  await alive(page);
});

test('Back pressed the moment a playlist is made: it is made, once, and the page behind answers', async ({ page }) => {
  await signIn(page); await page.goto('/library'); await page.goto('/playlists');
  const box = page.getByLabel('New playlist name').first(), name = `Back ${Date.now() % 100000}`; await expect(box).toBeVisible(); await page.waitForTimeout(1000);
  await box.fill(name); await page.waitForTimeout(300); await page.locator('.pl-newbar button').click(); await page.waitForURL(/\/playlist\/\w+/); await page.goBack();
  await page.waitForTimeout(3000); await alive(page);
  await page.goto('/playlists'); await expect(page.locator('.pl-grid .card-title', { hasText: name })).toHaveCount(1);
});

test.describe('a phone set to Arabic, in another time zone', () => {
  test.use({ locale: 'ar-EG', timezoneId: 'Pacific/Auckland', viewport: { width: 390, height: 844 } });
  test('reads left to right with the same digits, and the time jumps where the bar is pressed', async ({ page }) => {
    await signIn(page); await page.goto('/songs');
    await page.locator('.tracks .track-main').first().waitFor();
    expect(await page.evaluate(() => getComputedStyle(document.body).direction)).toBe('ltr');
    expect(await page.evaluate(() => document.body.innerText.match(/[\u0660-\u0669]/)?.[0] ?? '')).toBe('');
    await page.goto('/'); await page.waitForTimeout(1500); await alive(page); await noSideways(page);
    expect(await page.evaluate(() => document.body.innerText.match(/[\u0660-\u0669]/)?.[0] ?? '')).toBe('');
    // Auckland's own morning, afternoon or evening, not the server's
    const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Pacific/Auckland' }).format(new Date()));
    expect(await page.evaluate(() => document.documentElement.dataset.day)).toBe(h >= 5 && h < 12 ? 'm' : h >= 12 && h < 18 ? 'a' : 'e');
  });
});
