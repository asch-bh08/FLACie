// The player bar with the DJ's words (4w8, fifth round), on the real bar: every button of today in its place, Up next in the empty room on the left, the words in the empty room
// on the right while someone speaks, the same gap to the play buttons. FLACie's own icons and sizes. No sound. node docs/mockups/bar-words/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'The talk in the real player bar', {
  a: ['Into the gap', { '.pc .words': 'Mirrors Up next', '.pc .tiles': 'Nothing moves', '.ph .words': 'Above play, only while talking' }],
  b: ['Volume folds', { '.pc .words': 'More room for the words', '.pc .vol': 'Folds to its icon while talking', '.ph .words': 'Above play, only while talking' }],
  c: ['Two lines', { '.pc .words': 'Two lines of words', '.pc .tiles': 'Nothing moves', '.ph .words': 'Above play, only while talking' }],
  d: ['Buttons step up', { '.pc .words': 'The whole right side', '.pc .tiles': 'Step up while talking', '.ph .words': 'Above play, only while talking' }],
  e: ['No box', { '.pc .words': 'Words without a box', '.pc .tiles': 'Nothing moves', '.ph .words': 'Above play, only while talking' }],
}, '<button data-act="rest">Without the words</button><button data-act="talk">Talk again</button><button data-act="slow">Slow motion</button><i></i>');
