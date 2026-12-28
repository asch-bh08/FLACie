// The player bar with the DJ's words (4w8, sixth round): ten ways, on the real buttons, icons and sizes. Both sides are always equally wide, with and without the words.
// The volume is one button with an upright slider on hover, or the bar of today: a switch in every one. No sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Talking in the player bar', {
  a: ['The mic stretches', { '.pc .wb': 'The mic grows left into the words', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  b: ['The mic leads', { '.pc .wb': 'The mic slides to Repeat, words follow', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  c: ['The mic unfolds up', { '.pc .wb': 'A card over the buttons', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  d: ['A drop leaves the mic', { '.pc .wb': 'Words pulled out of the mic', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  e: ['Four and four', { '.pc .wb': 'Mic opens as Up next does', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  f: ['Buttons step up', { '.pc .wb': 'The whole right side', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  g: ['A line over the bar', { '.pc .wb': 'One long line', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  h: ['Speech bubbles', { '.pc .wb': 'Points at who is talking', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  i: ['Above play', { '.pc .wb': 'Rises from the play button', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  j: ['Big captions', { '.pc .wb': 'Big, no box', '.pc .up': 'Always as wide a side as the right', '.pc .vw': 'Hover: the slider stands up', '.ph .low': 'The cover makes room for the words, then grows back' }],
  k: ['Out of the label', { '.lab': 'The label opens into the words, like the ad break', '.pc .vw': 'Hover: the slider stands up' }],
}, '<button data-act="vol" class="on">Upright volume</button><button data-act="long">Long song names</button><button data-act="rest">Without the words</button><button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
