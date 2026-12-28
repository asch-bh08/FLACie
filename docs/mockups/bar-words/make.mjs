// The player bar with the DJ's words (4w8, sixth round): ten ways, on the real buttons, icons and sizes. In A to D the mic sits beside the words and they come out of it.
// The volume is one button with an upright slider on hover, or the bar of today: a switch in every one. No sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Talking in the player bar', {
  a: ['The mic stretches', { '.pc .wb': 'The mic button itself grows left into the words', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  b: ['Out of the play row', { '.pc .wb': 'The mic sits by Repeat and grows right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  c: ['The mic unfolds up', { '.pc .wb': 'The mic opens up into a card', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  d: ['A drop leaves the mic', { '.pc .wb': 'The words pull out of the mic', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  e: ['The bar of today', { '.pc .wb': 'The words fill the gap', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  f: ['Buttons step up', { '.pc .tiles': 'The whole right side', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  g: ['A line over the bar', { '.pc .wb': 'One long line', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  h: ['Speech bubbles', { '.pc .wb': 'Points at who is talking', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  i: ['Above play', { '.pc .wb': 'Rises from the play button', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
  j: ['Big captions', { '.pc .wb': 'Big, no box', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'Words above play, only while talking' }],
}, '<button data-act="vol" class="on">Upright volume</button><button data-act="rest">Without the words</button><button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
