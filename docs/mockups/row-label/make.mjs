// Song rows (4u6): where a song comes from and its quality as one label, five shapes. node docs/mockups/row-label/make.mjs
import { make } from '../frame/make.mjs';
const w = { '.rw:nth-child(5) .lb': 'Not here: its state' };
make(import.meta.url, 'Song label', { a: ['Two-part label', { '.rw:nth-child(2) .lb': 'Icon in its own part', ...w }], b: ['No box', { '.rw:nth-child(2) .lb': 'Icon and word only', ...w }], c: ['Outlined pill', { '.rw:nth-child(2) .lb': 'Thin round outline', ...w }], d: ['Small tile', { '.rw:nth-child(2) .lb': 'Icon above the word', ...w }], e: ['Beside the artist', { '.rw:nth-child(2) .lb': 'In the artist line', ...w }] });
