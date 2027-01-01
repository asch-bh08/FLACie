import { test, expect, Page } from '@playwright/test';

// 4p4, 4p5, 4n2, 4n3 at the edges: the smallest phone, big letters, a wide window. Wherever Jellyfin's mark is drawn it is whole, in the colours of the quality beside
// it, and no page writes the word; the Up next line of a PC stays inside its place.
const SIZES: [string, number, number, number][] = [['320', 320, 568, 1], ['320-big', 320, 568, 1.3], ['390', 390, 844, 1], ['1024-big', 1024, 700, 1.3], ['1440', 1440, 900, 1], ['2560', 2560, 1440, 1]];
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}
const size = async (page: Page, [, w, h, text]: typeof SIZES[0]) => {
  await page.setViewportSize({ width: w, height: h }); await page.evaluate((t) => { document.documentElement.style.fontSize = t === 1 ? '' : `${t * 100}%`; }, text); await page.waitForTimeout(500);
};
/** What is wrong with the marks drawn now: cut off, out of the window, on another drawing, or in other colours than the quality beside it. And how many there are. */
const marks = (page: Page) => page.evaluate(() => {
  const wrong: string[] = []; let n = 0; const seen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && (e as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  for (const m of document.querySelectorAll<HTMLElement>('.s-lb-i')) {
    if (!seen(m)) continue; n++; const r = m.getBoundingClientRect(), row = m.closest('.track, .ls-chips')!.getBoundingClientRect();
    if (r.left < -1 || r.right > innerWidth + 1 || r.right > row.right + 1) wrong.push(`cut: ${Math.round(r.left)}-${Math.round(r.right)} in ${Math.round(row.right)}`);
    const label = m.parentElement!, q = m.nextElementSibling, l = label.getBoundingClientRect();
    // (one box round the mark and its word, 5c6: the mark is drawn in its word's own colour, level with it)
    if (getComputedStyle(m, '::before').backgroundColor !== getComputedStyle(label).color) wrong.push(`${label.textContent!.trim()}: the mark is not in its label's colour`);
    if (getComputedStyle(label).backgroundColor === 'rgba(0, 0, 0, 0)') wrong.push(`${label.textContent!.trim()}: no box behind the label`);
    if (Math.abs(l.top + l.height / 2 - r.top - r.height / 2) > 2) wrong.push(`${label.textContent!.trim()}: the mark is not level with its word`);
    if (l.right > innerWidth + 1 || label.scrollWidth > label.clientWidth + 1) wrong.push(`${label.textContent!.trim()}: the label is cut`);
    // (as laid out: a row that still comes in is tilted, and the boxes round two tilted parts always overlap, 29 Dec)
    if (q && seen(q) && (q as HTMLElement).offsetLeft < m.offsetLeft + m.offsetWidth - 1) wrong.push(`${label.textContent!.trim()}: the mark lies on the word`);
  }
  return { n, wrong: [...new Set(wrong)] };
});
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test('song rows and Now Playing: the mark is whole and as its quality label, from 320 with big letters to 2560', async ({ page }) => {
  test.setTimeout(150_000); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/songs'); await expect(page.locator('.track').first()).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1200);
  for (const s of SIZES) { await size(page, s); const m = await marks(page); await shot(page, `songs-${s[0]}`); console.log(`songs ${s[0]}: ${m.n} marks`); expect(m.wrong, `songs at ${s[0]}`).toEqual([]); if (s[1] >= 1024) expect(m.n).toBeGreaterThan(0); }
  await size(page, SIZES[4]);
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(1500); await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click(); await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator('.ls-chips .ls-from')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(800);
  for (const s of SIZES) {
    await size(page, s); await expect.poll(async () => (await marks(page)).wrong, { message: `Now Playing at ${s[0]}`, timeout: 6000 }).toEqual([]);   // (its colours fade over to the new cover's, the mark a frame before or after the label, 27 Dec)
    await shot(page, `np-${s[0]}`); console.log(`now playing ${s[0]}: ${(await marks(page)).n} marks`);
    const next = page.locator('.ls-dock-next button');
    if (s[1] >= 1024) { const [a, b] = [await next.boundingBox(), await page.locator('.ls-transport .ls-shuf').boundingBox()]; expect(a, `the Up next line at ${s[0]}`).toBeTruthy(); expect(a!.width).toBeGreaterThanOrEqual(40); expect(a!.x + a!.width, `clear of Shuffle at ${s[0]}`).toBeLessThanOrEqual(b!.x); }
    else await expect(next).toBeHidden();
    expect(await page.evaluate(() => [...document.querySelectorAll('.ls *')].filter((e) => !e.children.length && /^\s*Jellyfin\s*$/i.test(e.textContent ?? '') && e.getBoundingClientRect().width > 2 && (e as HTMLElement).checkVisibility({ opacityProperty: true })).map((e) => e.className)), `the word at ${s[0]}`).toEqual([]);
  }
});
