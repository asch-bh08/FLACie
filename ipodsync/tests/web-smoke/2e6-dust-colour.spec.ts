import { test, expect } from '@playwright/test';

// 2e6 (owner, 18 Dec): "match the dust specs to the colour based on album art like the other visualisers, make sure its not the background colour".
// The dust's four colours come from the cover's accent; one as dark as the background is lifted until it shows. The phone's Dust.palette is the same.
test('the dust takes the cover colour and never the background', async ({ page }) => {
  await page.goto('/login');
  const p = await page.evaluate(() => {
    const f = (window as any).flacie, lum = (s: string) => { const [r, g, b] = s.split(',').map(Number); return (.2126 * r + .7152 * g + .0722 * b) / 255; };
    const bright = f.dustPalette('#e04a6a'), dark = f.dustPalette('#2a1014');
    return { bright0: bright[0], darkLums: dark.map(lum), darkRedFirst: dark[0].split(',').map(Number), rgb: f.dustPalette('rgb(40, 120, 220)')[0] };
  });
  expect(p.bright0).toBe('224,74,106');
  expect(p.rgb).toBe('40,120,220');   // the page's own form of the accent
  for (const l of p.darkLums) expect(l).toBeGreaterThan(.043 + .3);
  expect(p.darkRedFirst[0]).toBeGreaterThan(p.darkRedFirst[1]);
});
