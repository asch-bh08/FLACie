// The player bar (4w8, fourth round). Left: two buttons and Up next, always. Middle: play, pause, skip, always. Right: six buttons, the side as wide as the left one. While the
// person or the DJ speaks, the words open right beside the play buttons and the six rearrange round them; none goes away. One template, no sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'The talk beside the play buttons', {
  a: ['Two rows of three', { '.pc .words': 'As wide as Up next', '.pc .b1': 'All six, in a block', '.ph .words': 'Above play, only while talking', '.ph .up': 'Between play and the buttons' }],
  b: ['All six above', { '.pc .b1': 'All six hop above', '.pc .words': 'The whole right side', '.ph .words': 'Above play, only while talking', '.ph .up': 'Between play and the buttons' }],
  c: ['Three above, three below', { '.pc .b1': 'Three above', '.pc .b4': 'Three below', '.pc .words': 'The whole right side', '.ph .words': 'Above play, only while talking', '.ph .up': 'Between play and the buttons' }],
  d: ['Four above, two stay', { '.pc .b1': 'Four hop above', '.pc .words': 'DJ and mic stay beside it', '.ph .words': 'Above play, only while talking', '.ph .up': 'Between play and the buttons' }],
  e: ['Small, one row', { '.pc .b1': 'All six get smaller', '.pc .words': 'Fits in the same row', '.ph .words': 'Above play, only while talking', '.ph .up': 'Between play and the buttons' }],
}, '<button data-act="rest">Without the words</button><button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
