import { test, expect, Page, FrameLocator } from '@playwright/test';

// F19: the mini player (Document Picture-in-Picture) built like the full player. Headless Chromium cannot always open a real picture-in-picture
// window, so the same content (flacie-pip.js + mini-player.css) is built into a frame of the same size; its buttons press the real player bar's.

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

async function startMini(page: Page, w: number, h: number): Promise<FrameLocator> {
  await page.evaluate(async ([w, h]) => {
    document.getElementById('mp-frame')?.remove();
    const f = document.createElement('iframe'); f.id = 'mp-frame'; f.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;border:0;z-index:99999`;
    document.body.append(f);
    await new Promise((r) => setTimeout(r, 50));
    const css = await (await fetch('/mini-player.css')).text();
    const audio = new Audio();
    const v = (window as any).flaciePip.build(f.contentWindow, audio, css, () => {}, () => {});
    (window as any).__mp = v;
    (window as any).flaciePip.setLyrics(v, [{ t: 0, text: 'First line of the song' }]);
    (window as any).flaciePip.paint(v, audio, { title: document.querySelector('.bar-text b')?.textContent, artist: document.querySelector('.bar-text small')?.textContent, art: '' });
  }, [w, h]);
  return page.frameLocator('#mp-frame');
}

test('the mini player has the seek bar with times, shuffle, repeat, heart, DJ and mic, and a Next line', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/artist/Aurora%20Vale');
  await page.waitForTimeout(1500);
  await page.locator('.page-c .pb-play').click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('section.player')).not.toHaveAttribute('data-pip-next', '');
  // stands still: the mock's songs last two seconds, and the heart was given to one song and looked for on the next (24 Dec)
  await page.locator('section.player').getByRole('button', { name: 'Pause', exact: true }).first().click();
  const mp = await startMini(page, 340, 520);
  await expect(mp.locator('.mp-title')).not.toBeEmpty();
  await expect(mp.locator('.mp-frame canvas.mp-ring')).toBeVisible();   // Now Playing's dotted frame round the cover is the progress (29 Nov)
  await expect(mp.locator('.mp-pos')).toHaveText(/^\d+:\d\d$/);
  await expect(mp.locator('.mp-dur')).toHaveText(/^\d+:\d\d$/);
  for (const what of ['shuffle', 'repeat', 'heart', 'mic', 'prev', 'play', 'next']) await expect(mp.locator(`[data-do="${what}"]`)).toBeVisible();
  await expect(mp.locator('.mp-next')).toHaveText(/^Next: [^·]+ · Aurora Vale$/);
  await expect(mp.locator('.mp-lyric')).toHaveText('First line of the song');
  // its buttons are the bar's: shuffle and the heart turn on in both
  await mp.locator('[data-do="shuffle"]').click();
  await expect(page.locator('section.player [data-pip="shuffle"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(mp.locator('[data-do="shuffle"]')).toHaveAttribute('aria-pressed', 'true');
  await mp.locator('[data-do="heart"]').click();
  await expect(page.locator('section.player [data-pip="heart"]')).toHaveClass(/\bon\b/);
  await expect(mp.locator('[data-do="heart"]')).toHaveAttribute('aria-pressed', 'true');
  // the speaker: a tap is the next level, a double click is full (owner, 17 Dec, 2b2)
  const spk = mp.locator('[data-do="max"]'), vol = page.locator('section.player input[aria-label="Volume"]');
  await vol.evaluate((e: HTMLInputElement) => { e.value = '30'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(1200);
  for (const n of ['50%', '65%', '80%', '0%', '15%']) { await spk.click(); await expect(spk).toHaveText(n); await page.waitForTimeout(700); await expect(spk).toHaveText(n); }
  await spk.dblclick(); await expect(spk).toHaveText('100%'); await page.waitForTimeout(800); await expect(vol).toHaveValue('100');
  await page.locator('#mp-frame').screenshot({ path: 'test-results/shots/mini-player-tall.png' });
});

test('a window wider than it is tall shows one bar with the cover on the left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/artist/Brass%20Monkeys');
  await page.waitForTimeout(1500);
  await page.locator('.page-c .pb-play').click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  const mp = await startMini(page, 560, 150);
  await expect(mp.locator('body')).toHaveClass(/wide/);
  const art = (await mp.locator('.mp-art').boundingBox())!, side = (await mp.locator('.mp-side').boundingBox())!;
  expect(art.x + art.width).toBeLessThanOrEqual(side.x + 1);
  expect(Math.abs((art.y + art.height / 2) - (side.y + side.height / 2))).toBeLessThan(40);
  for (const what of ['shuffle', 'repeat', 'heart', 'mic', 'play']) await expect(mp.locator(`[data-do="${what}"]`)).toBeVisible();
  await page.locator('#mp-frame').screenshot({ path: 'test-results/shots/mini-player-wide.png' });
});

test('the cover keeps its size whether the lyric line is one line, two lines or none (owner, 11 Dec)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto('/artist/Aurora%20Vale');
  await page.waitForTimeout(1500);
  await page.locator('.page-c .pb-play').click();
  await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  const mp = await startMini(page, 480, 720);
  const boxes: string[] = [];
  for (const line of ['I wanna roll with him', 'Po-po-po-poker face, fu-fu-fuck her face (mum-mum-mum-mah), po-po-po-poker face, mum-mum-mum-mah', '']) {
    await page.evaluate((l) => {
      const w = window as any;
      w.flaciePip.setLyrics(w.__mp, l ? [{ t: 0, text: l }] : null);
      w.flaciePip.paint(w.__mp, new Audio(), { title: 'Poker Face', artist: 'Lady Gaga', art: '' });
    }, line);
    await page.waitForTimeout(300);
    boxes.push(JSON.stringify(await mp.locator('.mp-art').boundingBox()));
  }
  expect(new Set(boxes).size).toBe(1);
});
