import { test, expect, Page } from '@playwright/test';
import { stands } from './stands';

// 3f6 (owner, 20 Dec: "…"): the wall of graphs reads the sound once a
// frame however many tiles it draws, and the Home pieces that move for ever hold still while they are off the screen.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(800);
}

test('the wall reads the sound once a frame, not once a tile', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as any; w.__reads = 0; w.__frames = 0;
    for (const n of ['getByteFrequencyData', 'getByteTimeDomainData'] as const) {
      const o = (AnalyserNode.prototype as any)[n]; (AnalyserNode.prototype as any)[n] = function (this: AnalyserNode, ...a: any[]) { w.__reads++; return o.apply(this, a); };
    }
    const tick = () => { w.__frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
  if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
  await expect(page.locator('.viz-tile')).toHaveCount(17, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const m = await page.evaluate(async () => {
    const w = window as any, r0 = w.__reads, f0 = w.__frames, t0 = performance.now();
    let long = 0, prev = t0; await new Promise<void>((res) => { const s = (t: number) => { if (t - prev > 34) long++; prev = t; if (t - t0 < 3000) requestAnimationFrame(s); else res(); }; requestAnimationFrame(s); });
    const secs = (performance.now() - t0) / 1000;
    return { readsPerFrame: (w.__reads - r0) / (w.__frames - f0), fps: (w.__frames - f0) / secs, long };
  });
  console.log('WALL', JSON.stringify(m));
  // the wall's tiles share each frame's reading (one of each kind at most, plus Now Playing's own level): it was one per tile drawn, about six a frame
  expect(m.readsPerFrame).toBeLessThanOrEqual(2.5);
});

test('Home: the moving pieces off the screen hold still, the ones on it move', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  await page.goto('/');
  await page.waitForTimeout(1500);
  const state = () => page.evaluate(() => [...document.querySelectorAll('.home-hero-art, .mood-tile')].map((e) => {
    const r = e.getBoundingClientRect(), on = r.bottom > -200 && r.top < innerHeight + 200;
    return { on, unseen: e.classList.contains('unseen') };
  }));
  let s = await state();
  expect(s.filter((x) => x.on && x.unseen)).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  s = await state();
  expect(s.filter((x) => x.on && x.unseen)).toEqual([]);
  expect(s.filter((x) => !x.on && !x.unseen)).toEqual([]);
  console.log('HOME', JSON.stringify({ pieces: s.length, held: s.filter((x) => x.unseen).length }));
});

// 3f9 (owner, 20 Dec: "…" ... "…"): a sideways row off the screen drops its cards' scroll-linked
// effects (each card was a layer the browser moved on every frame of a scroll); the rows on the screen keep them
test('Home: rows off the screen run no card effects, rows on it do', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await signIn(page);
  await page.goto('/');
  await page.waitForTimeout(1500);
  const rows = () => page.evaluate(() => [...document.querySelectorAll('main.content .row-scroll')].map((r) => {
    const b = r.getBoundingClientRect(), on = b.bottom > 0 && b.top < innerHeight, far = b.bottom < -260 || b.top > innerHeight + 260;
    const anims = [...r.querySelectorAll(':scope > *, :scope > .card .cover')].reduce((n, e) => n + e.getAnimations().length, 0);
    return { on, far, anims, held: r.classList.contains('unseen') };
  }));
  for (const y of [0, 1400, 700, 2600]) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(800);
    const s = await rows();
    console.log('ROWS', y, JSON.stringify(s));
    // far off the screen: nothing runs; on the screen: never held, so it moves exactly as before
    expect(s.filter((x) => x.far && x.anims > 0)).toEqual([]);
    expect(s.filter((x) => x.on && x.held)).toEqual([]);
  }
});

// 24 Dec: in a row on the screen, the cards past its edges drop them too. On a phone about a hundred covers were layers, and scrolling Home took nearly twice the work
test('Home on a phone: only the covers in sight can shrink, and one that comes in sideways does', async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page); await page.goto('/');
  const row = page.locator('main.content .row-scroll:has(> .card:nth-child(12) .cover)').first(); await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(900); await stands(page, 'main.content');   // (a cover still coming in was 99 %, 24 Dec)
  const covers = () => row.evaluate((r) => { const b = r.getBoundingClientRect(); return [...r.querySelectorAll(':scope > .card')].map((c) => { const k = c.getBoundingClientRect(), v = c.querySelector('.cover')!;
    return { near: k.right > b.left - 1 && k.left < b.right + 1, far: k.right < b.left - 230 || k.left > b.right + 230, runs: v.getAnimations().some((a) => (a as CSSAnimation).animationName === 'mv-front'), size: Math.round(v.getBoundingClientRect().width / (v as HTMLElement).offsetWidth * 100) }; }); });
  const still = await covers(); expect(still.filter((c) => c.runs)).toEqual([]);   /* a row nobody has moved carries nothing: all full size (24 Dec, half the work of a scroll) */ expect(still.some((c) => c.far)).toBe(true); expect(still.filter((c) => c.near && c.size < 100)).toEqual([]);
  // of its first twelve, the ones past the edge do not rise when the row comes back, the ones in sight do
  const held = await row.evaluate((r) => { const b = r.getBoundingClientRect(); return [...r.children].slice(0, 12).map((c) => { const k = c.getBoundingClientRect(); return { seen: k.right > b.left && k.left < b.right, name: getComputedStyle(c).animationName }; }); });
  expect(held.filter((c) => (c.name === 'flow-in') !== c.seen), JSON.stringify(held)).toEqual([]); expect(held.some((c) => !c.seen)).toBe(true);
  // the row moved to its middle, half a card gone at the front: that one is smaller, the far ones on both sides are held
  await row.evaluate((r) => { const c = r.children[5] as HTMLElement; r.style.scrollSnapType = 'none'; r.scrollLeft = c.offsetLeft + c.offsetWidth / 2 - (r as HTMLElement).offsetLeft; }); await page.waitForTimeout(600);
  const moved = await covers(); expect(moved.filter((c) => c.near && !c.runs)).toEqual([]); expect(moved.filter((c) => c.far && c.runs)).toEqual([]); expect(moved.some((c) => c.near && c.size < 97), JSON.stringify(moved)).toBe(true);
  // and back at its start it carries nothing again, every cover full size
  await row.evaluate((r) => { r.scrollLeft = 0; }); await page.waitForTimeout(600); const back = await covers(); expect(back.filter((c) => c.runs || (c.near && c.size < 100))).toEqual([]);
});
