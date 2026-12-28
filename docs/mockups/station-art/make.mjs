// Covers for the stations (4v7): DAB radio, live stations and mixes as one family, five families. node docs/mockups/station-art/make.mjs
import { make } from '../frame/make.mjs';
const all = (t) => ({ '.s-dab .gr': t, '.s-live .gr': 'Same family' });
make(import.meta.url, 'Station covers', { a: ['Big names', all('The name, very large')], b: ['A picture each', all('A drawing per station')], c: ['The song on air', all('Cover of its song')], d: ['Patterns', all('Own pattern and letters')], e: ['Neon signs', all('Glowing signs')] });
