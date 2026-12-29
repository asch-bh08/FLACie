import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { ownServer } from './own-server';

// 4u8: the account's hearts in Jellyfin and its liked songs are one thing, both ways; the first time joins the two. (Every rule: FLACie.Tests HeartSyncTests.)
let own: Awaited<ReturnType<typeof ownServer>>; test.use({ baseURL: async ({}, use) => { await use(own?.base); } });
test.beforeAll(async () => { test.setTimeout(120_000); own = await ownServer(); await fetch(own.mock + '/__hearts?ids=s3'); });
test.afterAll(async () => { await own?.stop(); });

const hearts = () => fetch(own.mock + '/__hearts').then((r) => r.json());
const liked = (page: Page) => page.locator('.tracks .track-title').allInnerTexts().then((a) => a.map((x) => x.trim().split(' ').at(-1)).sort());

test('a heart in Jellyfin is a liked song, and a like is a heart', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page); await page.goto('/favorites');
  await expect.poll(() => liked(page), { timeout: 40_000 }).toEqual(['3']);
  const row = (n: string) => page.locator('.tracks .track', { has: page.locator('.track-title', { hasText: new RegExp(` ${n}$`) }) });
  await page.goto('/artist/Aurora%20Vale'); await page.getByRole('link', { name: /Aurora Album 1/ }).first().click();
  await expect(page.locator('.tracks .track')).toHaveCount(4, { timeout: 20_000 });
  await row('4').getByRole('button', { name: 'Add to liked songs' }).click();
  await expect.poll(hearts, { timeout: 30_000 }).toEqual(['s3', 's4']);
  // un-hearted in Jellyfin: no longer liked here once the two are looked at again (a like does that at once)
  await fetch(own.mock + '/__hearts?ids=s4');
  await row('2').getByRole('button', { name: 'Add to liked songs' }).click();
  await expect.poll(hearts, { timeout: 30_000 }).toEqual(['s2', 's4']);
  await page.goto('/favorites'); await expect.poll(() => liked(page), { timeout: 20_000 }).toEqual(['2', '4']);
});
