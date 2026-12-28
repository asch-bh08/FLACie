// The player bar: Up next and what the person and the DJ say share one place (4w8). Five movements between them, one template, no sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Up next and the talk', {
  a: ['Rolls up', { '.slot': 'Up next rolls up, words follow' }],
  b: ['Turns over', { '.slot': 'The box turns like a card' }],
  c: ['Cover stays', { '.slot': 'Cover stays, sound bars and words' }],
  d: ['Out of the button', { '.slot': 'Words pour out of the button' }],
  e: ['Opens up', { '.slot': 'The box grows, Up next stays' }],
}, '<button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
