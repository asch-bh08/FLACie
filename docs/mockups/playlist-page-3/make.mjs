// The playlist page, third round (4n0): nine ways to give the room to the songs, as the page looks on an ordinary day. node docs/mockups/playlist-page-3/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Playlist page', {
  a: ['One line at the top', { '.a-top': 'The whole header is the top bar' }],
  b: ['Folds into the bar', { '.fold .art': 'Cover flies into the bar on scroll' }],
  c: ['The playlist is a row', { '.c-row': 'Same height and columns as a song' }],
  d: ['Under your thumb', { '.dock': 'All buttons at the bottom' }],
  e: ['Pull the cover down', { '.pull .head': 'Tap or pull down for the big cover' }],
  f: ['Play wears the cover', { '.f-bar .wide': 'The cover is inside Play' }],
  g: ['Covers to jump by', { '.strip': 'Swipe covers, tap to jump' }],
  h: ['A column beside the songs', { '.col': 'Stays put while songs scroll' }],
  i: ['Four squares', { '.tiles': 'Cover and buttons, all one size' }],
}, '<button data-act="four" class="on">Four covers</button><button data-act="len" data-n="short">Short</button><button data-act="len" data-n="normal" class="on">Normal</button><button data-act="len" data-n="long">Long</button><button data-act="long">Long names</button>');
