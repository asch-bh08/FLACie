import { expect, Page } from '@playwright/test';

// 24 Dec, behind the red 3z5-lyrics-timing: FLACie keeps the start of the last six songs it read ahead, for ten minutes and per account (SongHeadCache), and the
// mock's songs change length with /__tunes. A test before this one had "Static 6" read ahead at 3 s; the next one got that copy instead of the 45 s one, the
// song was over in the middle of it, and the timing buttons rightly went with their song. A real song never changes length under its address.
/** After /__tunes was switched, signed in: six other songs are read ahead, so none of the starts kept from before is left. */
export async function freshSongs(page: Page) {
  const mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
  await Promise.all([31, 32, 33, 34, 35, 36].map(async (n) => {
    const r = await page.request.get(`/stream?p=${encodeURIComponent(`${mock}/Audio/s${n}/stream?static=true`)}&pre=1`);
    expect(r.ok(), `song s${n} read ahead`).toBeTruthy(); expect((await r.body()).length, 'a song of the length asked for').toBeGreaterThan(100_000);
  }));
}
