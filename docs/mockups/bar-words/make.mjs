// The player bar (4w8, fourth round). Left: two buttons and Up next, always. Middle: play, pause, skip, always. Right: six buttons, the side as wide as the left one. While the
// person or the DJ speaks, the words open right beside the play buttons and the six rearrange round them; none goes away. One template, no sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'The talk beside the play buttons', {
  a: ['Two rows of three', { '.words': 'As wide as Up next', '.b1': 'All six, in a block' }],
  b: ['All six above', { '.b1': 'All six hop above', '.words': 'The whole right side' }],
  c: ['Three above, three below', { '.b1': 'Three above', '.b4': 'Three below', '.words': 'The whole right side' }],
  d: ['Four above, two stay', { '.b1': 'Four hop above', '.words': 'DJ and mic stay beside it' }],
  e: ['Small, one row', { '.b1': 'All six get smaller', '.words': 'Fits in the same row' }],
}, '<button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
