// Home's circle selector (4y8): Show all never takes it away, and what is picked in it is what the page lists. Five ways. node docs/mockups/home-circle/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Home circle', {
  a: ['The circle stays, the list grows', { '.stage': 'Stays while you scroll', '.lh': 'Name of what you picked', '.txt.all': 'Try it: circle stays' }],
  b: ['The list scrolls by itself', { '.lbox': 'Only this part scrolls', '.lh': 'Name of what you picked', '.stage': 'Never moves' }],
  c: ['The circle becomes a row', { '.txt.all': 'Try it: circle folds to a row', '.lh': 'Name of what you picked' }],
  d: ['Cover left, songs beside it', { '.stage': 'Large cover, others around it', '.lh': 'Picked, large, with its songs' }],
  e: ['One card under the circle', { '.lh': 'Circle points at this card', '.txt.all': 'Try it: card grows downward' }],
});
