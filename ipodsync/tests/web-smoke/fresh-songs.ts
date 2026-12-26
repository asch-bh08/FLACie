import { expect, Page } from '@playwright/test';

// 24 Dec, behind the red 3z5-lyrics-timing: FLACie keeps the start of the last six songs it read ahead, for ten minutes and per account (SongHeadCache), and the
// mock's songs change length with /__tunes. A test before this one had "Static 6" read ahead at 3 s; the next one got that copy instead of the 45 s one, the
// song was over in the middle of it, and the timing buttons rightly went with their song. A real song never changes length under its address.
/** After /__tunes was switched, signed in: six other songs are read ahead, so none of the starts kept from before is left. */
export async function freshSongs(page: Page, long = true) {   // (long: false after /__tunes is off again, 26 Dec: 3o9 waited 20 s for the end of a 3 s song the Jam test had left at 45 s)
  const mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
  await Promise.all([31, 32, 33, 34, 35, 36].map(async (n) => {
    const r = await page.request.get(`/stream?p=${encodeURIComponent(`${mock}/Audio/s${n}/stream?static=true`)}&pre=1`);
    expect(r.ok(), `song s${n} read ahead`).toBeTruthy(); const size = (await r.body()).length; expect(size > 100_000, `a song of the length asked for (${size} bytes)`).toBe(long);
  }));
}
