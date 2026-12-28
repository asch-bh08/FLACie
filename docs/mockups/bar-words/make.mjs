// The player bar (4w8, second round): Up next always stands on the left; a second bar opens on the right only while the person or the DJ speaks, as wide as Up next,
// and the other buttons move out of its way. Five movements, one template, no sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'A second bar for the talk', {
  a: ['Slide aside', { '.words': 'Opens here, only while talking', '.up': 'Always stays' }],
  b: ['Drop away', { '.words': 'Comes from above, buttons drop', '.up': 'Always stays' }],
  c: ['Stack up', { '.o2': 'Buttons stack like cards', '.words': 'Opens here' }],
  d: ['Mic opens', { '.words': 'Grows out of the mic', '.up': 'Always stays' }],
  e: ['Nothing hides', { '.o1': 'Buttons step aside, still usable', '.words': 'Opens here' }],
}, '<button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
