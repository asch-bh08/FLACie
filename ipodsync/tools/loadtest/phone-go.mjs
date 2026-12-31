// The way to each page of the phone app from a fresh start, for the walks that go by many of them: phone-pages-android.mjs, presses-android.mjs.
import { sh, sleep, dump, label, tapNode } from './adbui.mjs';

export const tap = async (re, minY = 0, maxY = 1e9, scroll = false) => {
  for (let i = 0; i < 8; i++) {
    const n = dump()?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY);
    if (n) { tapNode(n); await sleep(2500); return; }
    if (scroll) sh('input swipe 540 1600 540 900 400');
    await sleep(1500);
  }
  throw new Error(`not found: ${re}; on screen: ${(dump() || []).map(label).filter(Boolean).slice(0, 25).join(' | ')}`);
};
export const lib = async (re) => { await tap(/^(Library|Explore)$/, 1800); await tap(re, 300, 2050, true); };
export const go = {
  home: async () => { },
  album: async () => { await lib(/^Albums$/); await tap(/Album \d+/, 600); },
  artist: async () => { await lib(/^Artists$/); await tap(/Artist \d+/, 600); },
  liked: () => lib(/^(Liked songs|Favou?rites)$/),
  search: () => tap(/^Search$/, 1800),
  library: () => tap(/^(Library|Explore)$/, 1800), settings: () => tap(/^Settings$/, 1800),
  songs: () => lib(/^Songs$/), albums: () => lib(/^Albums$/), playlists: () => lib(/^Your playlists$/), radio: () => lib(/^Radio$/), import: () => lib(/^Import music/),
  // (What's this song? is there only with FLACie Web behind the app: recognise-android.mjs has that and photographs it)
  playing: async () => { await lib(/^Songs$/); await tap(/^Song \d+$/, 500, 1850); await tap(/^Song \d+$/, 1930, 2130); },
};
