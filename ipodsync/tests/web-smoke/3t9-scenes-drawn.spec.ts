import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3t9 (22 Dec): what fresh eyes found badly drawn in the Retro scenes: things that hung off the device they belong to.
const SCENES = ['ipod', 'car', 'hifi', 'boombox', 'minidisc', 'discman'];
async function scene(page: Page, name: string, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate((n) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 1, scene: n })), SCENES.indexOf(name));
  await page.goto('/retro');
  await expect(page.locator(`[data-testid=retro][data-scene=${name}]`)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);
}
const box = (page: Page, s: string) => page.locator(s).first().evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; });

test('hi-fi: the keys stay on the receiver, the tonearm on its deck', async ({ page }) => {
  await signIn(page);
  for (const [w, h] of [[1440, 900], [1920, 1080], [390, 844], [768, 1024]]) {
    await scene(page, 'hifi', w, h);
    const rec = await box(page, '.hf-receiver'), keys = await box(page, '.hf-switches button'), deck = await box(page, '.hf-plinth'), head = await box(page, '.hf-arm .head');
    expect(keys.b, `keys at ${w}`).toBeLessThanOrEqual(rec.b);
    expect(head.b, `tonearm at ${w}`).toBeLessThanOrEqual(deck.b + 2);
  }
});

test('Discman: the display holds its lines, the remote is plugged in; car: the heater scale stands still', async ({ page }) => {
  await signIn(page);
  for (const [w, h] of [[1440, 900], [844, 390], [390, 844]]) {
    await scene(page, 'discman', w, h);
    // (measured in the player's own upright plane: it lies tilted)
    const over = await page.locator('.dm-lcd').evaluate((l) => { const t = l.querySelector('.cdtext') as HTMLElement, s = [...l.querySelectorAll<HTMLElement>('.seg')]; return [t.offsetTop, (l as HTMLElement).offsetHeight - Math.max(...s.map((x) => x.offsetTop + x.offsetHeight)), Math.max(...s.map((x) => x.offsetHeight / parseFloat(getComputedStyle(x).fontSize)))]; });
    expect(over[0], `top at ${w}`).toBeGreaterThan(0); expect(over[1], `bottom at ${w}`).toBeGreaterThanOrEqual(0); expect(over[2], 'one line each').toBeLessThan(1.5);
    if (w > h) expect((await box(page, '.dm-rcable .under')).l, `cable at ${w}`).toBeLessThan((await box(page, '.dm-body')).r - 10);
  }
  await scene(page, 'car', 1440, 900);
  const turn = () => page.locator('.car-climate .dial.temp').evaluate((d) => { const deg = (v: string) => v === 'none' ? 0 : parseFloat(v); return deg(getComputedStyle(d).rotate) + deg(getComputedStyle(d, '::after').rotate); });
  expect(Math.abs(await turn())).toBeLessThan(.5);
});

// 4h4 (24 Dec): what fresh eyes found once every player was drawn like the real one
test('hi-fi: START is a key on the corner, the card and 33 clear the record; the disc player\'s track clears its time; the car\'s keys are whole words', async ({ page }) => {
  await signIn(page);
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    await scene(page, 'hifi', w, h);
    const rec = await box(page, '.hf-record'), key = await box(page, '.hf-start'), card = await box(page, '.hf-card'), badge = await box(page, '.hf-badge'), mid = (rec.l + rec.r) / 2;
    expect(key.r - rec.l, `START over the record at ${w}`).toBeLessThan((rec.r - rec.l) * .15);
    expect(await page.locator('.hf-start').evaluate((k: HTMLElement) => k.offsetWidth / k.offsetHeight), `START is a square key at ${w}, in the deck's own tilted plane`).toBeLessThan(1.8);
    expect(card.r, `the card at ${w}`).toBeLessThanOrEqual(rec.l + 1); expect(badge.r, `33 at ${w}`).toBeLessThan(mid - (rec.r - rec.l) * .3);
    await scene(page, 'discman', w, h);
    const gap = await page.locator('.dm-lcd').evaluate((l) => { const [a, b] = [...l.querySelectorAll<HTMLElement>('.seg')]; a.textContent = '88'; b.textContent = '8:88'; return b.offsetLeft - (a.offsetLeft + a.offsetWidth); });
    expect(gap, `track and time at ${w}`).toBeGreaterThan(3);
    await scene(page, 'car', w, h);
    for (const t of await page.locator('.cu-pre small').allTextContents()) expect(t).not.toContain('…');
  }
  await scene(page, 'car', 390, 844);
  expect(await page.locator('.cu-pre').evaluateAll((k) => k.filter((x) => { const s = x.querySelector('small')!; return s.scrollWidth > x.clientWidth; }).map((x) => x.textContent))).toEqual([]);
});

// 4h4 (24 Dec): the same on a phone, upright and on its side, with a finger and with a mouse
for (const finger of [true, false]) test.describe(finger ? 'a finger' : 'a mouse', () => {
  test.use(finger ? { hasTouch: true, isMobile: true } : {});
  test('on a phone nothing on the turntable lies on something else, OPEN stays on its key, both tapes are whole', async ({ page }) => {
    await signIn(page);
    for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) {
      await scene(page, 'hifi', w, h);
      // (measured in the deck's own plane: it lies tilted)
      const d = await page.locator('.hf-plinth').evaluate((p) => {
        const q = (s: string) => p.querySelector(s) as HTMLElement, pl = q('.hf-platter'), key = q('.hf-start'), badge = q('.hf-badge'), pitch = q('.hf-pitch'), r = pl.offsetWidth / 2, cx = pl.offsetLeft + r, cy = pl.offsetTop + r;
        const far = (x: number, y: number) => Math.hypot(x - cx, y - cy) - r, words = document.createRange(); words.selectNodeContents(key);
        return { key: far(key.offsetLeft + key.offsetWidth, key.offsetTop), badge: far(badge.offsetLeft + badge.offsetWidth, badge.offsetTop + badge.offsetHeight), foot: (p as HTMLElement).offsetHeight - pl.offsetTop - pl.offsetHeight, pitch: far(pitch.offsetLeft, pitch.offsetTop),
          spill: key.scrollWidth - key.clientWidth };
      });
      for (const k of ['key', 'badge', 'foot', 'pitch'] as const) expect(d[k], `${k} clear of the platter at ${w}x${h}`).toBeGreaterThanOrEqual(0);
      expect(d.spill, `START inside its key at ${w}x${h}`).toBeLessThanOrEqual(0);
      await scene(page, 'discman', w, h);
      expect(await page.locator('.dm-open').evaluate((k: HTMLElement) => { const s = k.querySelector('span')!; return [s.offsetWidth <= k.offsetWidth + 1, s.offsetHeight <= k.offsetHeight + 1]; }), `OPEN on its key at ${w}x${h}`).toEqual([true, true]);
      await scene(page, 'boombox', w, h);
      const a = await page.locator('.bb-cass span').evaluateAll((l) => l.map((s) => (s as HTMLElement).offsetWidth / (s.parentElement as HTMLElement).offsetWidth));
      expect(a.length).toBe(2); for (const x of a) expect(x, `a label as wide as its tape at ${w}x${h}`).toBeGreaterThan(.8);
      const [l, r] = await page.locator('.bb-cass').evaluateAll((c) => c.map((x) => x.getBoundingClientRect().top)); expect(Math.abs(l - r), `both tapes at one height at ${w}x${h}`).toBeLessThan(2);
    }
  });
});
