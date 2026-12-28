// Library's large playlist card (4n5): the whole cover of the song that plays first, five cards. node docs/mockups/library-card/make.mjs
import { make } from '../frame/make.mjs';
make(import.meta.url, 'Library card', { a: ['Cover and the next songs', { '.lc>.cv': 'Whole first cover' }], b: ['Half circle like Home', { '.arc': 'Swipe to choose the start' }], c: ['Stack of covers', { '.stk': 'Next ones behind it' }], d: ['Strip of what follows', { '.strip': 'The next songs, small' }], e: ['Large cover, buttons on it', { '.lc .pic': 'Buttons on the cover' }] });
