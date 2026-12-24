import { test, expect } from '@playwright/test';
import { signIn, open, layerInfo } from './sharp-helpers';

// (The cover drifting beside the 2007 system's menus, and the row of them under the upright nanos', are pictures on a layer of their own; no text is on it.)
// A finished screen slide or fade must not keep its fill, which keeps a compositor layer (a resampled bitmap) over the screen's text.
test.describe('screen animations let go', () => {
  test.beforeEach(async ({ page }) => { await signIn(page); await page.setViewportSize({ width: 1920, height: 1080 }); });

  for (const model of ['ipod4', 'classic6', 'nano4']) {
    test(`${model}: after the screen settles no animation or layer is left inside it`, async ({ page }) => {
      await open(page, { model, look: 1, panel: false });
      // a screen change plays the slide, then it must let go of its fill
      await page.getByTestId('ipod-keys').focus();
      await page.keyboard.press('Enter'); await page.waitForTimeout(1300);
      const anims = await page.getByTestId('ipod-lcd').evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => !((a.effect as KeyframeEffect).target as Element).closest('.lcd-pane, .lcd-strip')).length);
      expect(anims).toBe(0);
      const ls = await layerInfo(page);
      // Beside a moving cover the browser draws the still part of the screen as a piece of its own. That is fine as long as its letters are drawn just as sharp: the
      // same picture, to the pixel, as with the cover taken away.
      const moving = page.locator('.ipod-lcd').locator('.lcd-pane, .lcd-strip');
      if (await moving.count()) {
        const list = page.getByTestId('ipod-list'), look = async () => (await list.screenshot()).toString('base64');
        const beside = await look(); await page.addStyleTag({ content: '.pane-drift, .strip-run { display: none !important }' }); await page.waitForTimeout(300); const alone = await look();
        const far = await page.evaluate(async ([a, b]) => {
          const px = async (d: string) => { const m = new Image(); m.src = 'data:image/png;base64,' + d; await m.decode(); const c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d')!; x.drawImage(m, 0, 0); return { w: m.width, d: x.getImageData(0, 0, m.width, m.height).data }; };
          const [{ w, d: p }, { d: q }] = [await px(a), await px(b)]; const cols: Record<number, number> = {}; let n = 0, ink = 0; for (let i = 0; i < p.length; i += 4) { const x = i / 4 % w; if (Math.abs(p[i] - q[i]) > 24 && x < w - 1) { n++; cols[x] = (cols[x] ?? 0) + 1; } if (Math.abs(p[i] - p[0]) > 60) ink++; } return { n: p.length === q.length ? n : -1, ink, where: JSON.stringify(cols) + ' of ' + w };
        }, [beside, alone]);
        expect(far.ink, 'there are letters to look at').toBeGreaterThan(200); expect(far.n, 'pixels of the menu that change when the moving cover goes (its last column touches the cover); columns ' + far.where).toBe(0);
      } else expect(ls.filter((l) => l.inLcd).map((l) => l.name)).toEqual([]);
    });
  }

});
