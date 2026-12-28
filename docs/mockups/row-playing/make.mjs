// The song that plays, in a list (4u7): five small moving signs in the song's own colour. node docs/mockups/row-playing/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Playing song', { a: ['Bars for the number', { '.on .eq': 'Instead of the number' }], b: ['Bars on the cover', { '.on .pic': 'Over its cover' }], c: ['Ring round the cover', { '.on .pic': 'Ring moves with it' }], d: ['Wave under the name', { '.on .wv': 'Wave for the artist' }], e: ['Wide bars at the end', { '.on .eq': 'Before the time' }] });
