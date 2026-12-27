import { test, expect, Page } from '@playwright/test';

// 4p4/4p5: beside a quality label the Jellyfin mark has the label's colours; both are in the theme colour, FLAC too (4s6), but for Hi-Res's gold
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

test('song rows: the mark has the ground, ink, outline and height of the quality beside it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // a Hi-Res file is known as one only once it has been read: play the Lab's first song, then look
  await page.goto('/artist/Hires%20Lab');
  await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-chips > .fmt.hires')).toBeVisible({ timeout: 20_000 });
  await page.goto('/songs');
  await expect(page.locator('.track .pills .badge.jellyfin').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  const pairs = await page.locator('.track .pills').evaluateAll((els) => els.flatMap((p) => {
    const m = p.querySelector('.badge.jellyfin') as HTMLElement | null, q = m?.nextElementSibling as HTMLElement | null;
    if (!m || !q || !q.classList.contains('fmt')) return [];
    const look = (e: HTMLElement) => { const s = getComputedStyle(e); return [s.backgroundColor, s.backgroundImage, s.color, Math.round(e.getBoundingClientRect().height)].join(' | '); };
    return [{ kind: q.classList.contains('hires') ? 'hires' : q.classList.contains('lossless') ? 'lossless' : 'other', mark: look(m), label: look(q) }];
  }));
  for (const kind of ['hires', 'lossless']) {
    const p = pairs.find((x) => x.kind === kind);
    expect(p, `a ${kind} row with the mark`).toBeTruthy();
    expect(p!.mark, kind).toBe(p!.label);
    if (kind === 'lossless') expect(p!.label, 'FLAC is no longer green').not.toMatch(/184, 240, 168|78, 224, 161|29, 42, 28/);
  }
  await page.screenshot({ path: test.info().outputPath('rows.png') });
});

// a playlist, Liked and Recent draw their labels themselves: the mark stood there in the page's colour beside a green FLAC (27 Dec)
test('a page of songs with its own labels: the mark is as the label beside it there too', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs');
  const heart = page.locator('.track button[aria-label="Add to liked songs"]:visible').first();
  await heart.click(); await page.waitForTimeout(800);
  await page.goto('/favorites');
  const rows = page.locator('.pl-page .track .pills:has(> .badge.jellyfin:visible + .badge.fmt:visible)');
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(700);
  const pairs = await rows.evaluateAll((els) => els.map((p) => {
    const m = p.querySelector('.badge.jellyfin') as HTMLElement, q = m.nextElementSibling as HTMLElement;
    const look = (e: HTMLElement) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.borderColor, s.borderRadius, Math.round(e.getBoundingClientRect().height)].join(' | '); };
    return { mark: look(m), label: look(q) };
  }));
  for (const p of pairs) expect(p.mark).toBe(p.label);
  await page.goto('/songs'); await page.locator('.track button[aria-label=\"Remove from liked songs\"]:visible').first().click({ timeout: 15_000 }); await page.waitForTimeout(800);   // as it was, for the specs after this one
});

test('Now Playing: the mark and the quality chip beside it have one ground, ink and height', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const mark = page.locator('.ls-chips > .ls-from'), label = page.locator('.ls-chips > .fmt');
  await expect(mark).toBeVisible({ timeout: 20_000 });
  await expect(label).toHaveClass(/hires|lossless/);
  await page.waitForTimeout(700);
  const look = (e: Element) => { const s = getComputedStyle(e); return [s.backgroundColor, s.color, Math.round(e.getBoundingClientRect().height)].join(' | '); };
  expect(await mark.evaluate(look)).toBe(await label.evaluate(look));
  await page.screenshot({ path: test.info().outputPath('np.png') });
});
