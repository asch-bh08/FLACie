import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4j1 (24 Dec): the floating DJ button and the round Play beside a row of Home never lie on each other, wherever the page is scrolled to and at any size.
test('the DJ button makes way for every Play that scrolls past it', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page); await page.goto('/'); await setupDone(page); await expect(page.locator('main .shelf-play').first()).toBeAttached({ timeout: 20_000 });
  for (const [width, height, left] of [[390, 844, false], [320, 568, false], [390, 844, true], [820, 1180, false], [1440, 900, false], [1920, 1080, false]] as const) {
    await page.setViewportSize({ width, height }); await page.evaluate((l) => document.documentElement.classList.toggle('djb-left', l), left); await page.waitForTimeout(500);
    const m = await page.evaluate(async () => {
      const dj = document.querySelector('.djh')!, btn = document.querySelector('.djh-btn')!, plays = [...document.querySelectorAll('main .shelf-play, main .orbit-play, main .onair .tuner-btn')], frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      let met = 0, most = 0; const on: string[] = [], top = document.documentElement.scrollHeight - innerHeight, home = (dj as HTMLElement).offsetTop;
      // every place where a Play is near the button, in steps of 6 px; the rest of the page can't meet it
      const stops = new Set<number>(); for (const p of plays) { const y = p.getBoundingClientRect().top + scrollY; for (let d = -70; d <= 70; d += 6) { const s = Math.round(y - home + d); if (s >= 0 && s <= top) stops.add(s); } }
      for (const s of [...stops].sort((a, b) => a - b)) {
        scrollTo({ top: s, behavior: 'instant' }); await frame(); const b = btn.getBoundingClientRect(); if (!b.width) return { met: -1, most, on };
        for (const p of plays) { const r = p.getBoundingClientRect(); if (!r.width) continue; if (r.top < b.bottom && r.bottom > b.top) met++; if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) on.push(`${Math.round(s)}: ${p.getAttribute('aria-label')}`); }
        most = Math.max(most, Math.abs(parseFloat((dj as HTMLElement).style.translate || '0')));
      }
      scrollTo({ top: 0, behavior: 'instant' }); await frame(); return { met, most, on };
    });
    expect(m.on, `${width}${left ? ' left' : ''}`).toEqual([]);
    if (width <= 390 && !left) { expect(m.met, `${width}: they really passed each other`).toBeGreaterThan(3); expect(m.most).toBeGreaterThan(40); }
  }
});

// 25 Dec: it read every row's place on every frame, and scrolling Home cost half as much work again. Now a few times a second; the frames between only follow the scroll.
test('making way does not read every row on every frame of a scroll', async ({ page }) => {
  await signIn(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await setupDone(page); await expect(page.locator('main .shelf-play').first()).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  const m = await page.evaluate(async () => {
    const one = document.querySelector('main .shelf-play')!, real = one.getBoundingClientRect.bind(one); let reads = 0, frames = 0;
    one.getBoundingClientRect = () => { reads++; return real(); };
    for (; frames < 90; frames++) { scrollBy({ top: 12, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(r)); }
    return { reads, frames };
  });
  expect(m.reads, 'it is still looked at').toBeGreaterThan(0); expect(m.reads, `in ${m.frames} frames`).toBeLessThan(m.frames / 2);
});
