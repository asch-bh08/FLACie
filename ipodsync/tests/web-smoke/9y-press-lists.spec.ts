import { test, expect } from '@playwright/test';
import { pressEverything, signIn } from './press-everything';

// A playlist of one's own, its edit page, a playlist made for you and a song's radio (3v2): every button on them can be pressed without an error, on a phone and a PC.
for (const [w, h, size] of [[390, 844, 'phone'], [1440, 900, 'PC']] as const) {
  test.describe(`press everything on a list (${size})`, () => {
    for (const what of ['made', 'station', 'playlist', 'edit'] as const) {
      test(`${what} at ${size}: every button can be pressed without an error`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: w, height: h });
        await signIn(page);
        const made = 'made:genre:electronic';
        let route = what === 'made' ? '/made/' + encodeURIComponent(made) : '/radio/station/lab';
        if (what === 'playlist' || what === 'edit') {
          const saved = await page.request.post('/api/made/' + encodeURIComponent(made) + '/save');
          expect(saved.ok()).toBe(true);
          const { id } = await saved.json();
          route = '/playlist/' + encodeURIComponent(id) + (what === 'edit' ? '/edit' : '');
        }
        const { pressed, problems } = await pressEverything(page, route, size);
        expect(pressed.length, 'buttons pressed on ' + route).toBeGreaterThan(2);
        expect(problems, 'errors while pressing every button on ' + route).toEqual([]);
      });
    }
  });
}
