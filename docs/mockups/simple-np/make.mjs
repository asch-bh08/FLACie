// Now Playing for casual listeners (4u9): five simple views, the full one a press away. node docs/mockups/simple-np/make.mjs
import { make } from '../frame/make.mjs';
const s = { '.sw': 'Back to full' };
make(import.meta.url, 'Simple Now Playing', { a: ['Cover and five buttons', { '.bd>.cv': 'Big cover, no graphs', ...s }], b: ['Cover fills the screen', { '.bd .nm': 'Words on the cover', ...s }], c: ['Queue in sight', { '.qs': 'Queue always there', ...s }], d: ['Very large buttons', { '.bigs': 'Easy to hit', ...s }], e: ['Covers in a row', { '.str': 'Swipe to the next song', ...s }] });
