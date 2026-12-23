import { pressPages } from './press-everything';

// The pages 1zz-press-everything leaves out (3v2). They run last: some of their switches change the whole server (Admin) or the player (car mode, the iPod).
const PAGES = ['/recent', '/together', '/stations', '/radio', '/import', '/all/artists', '/album/' + encodeURIComponent('aurora vale|auroraalbum1'), '/car', '/ipod', '/admin'];

for (const [w, h, size] of [[390, 844, 'phone'], [1440, 900, 'PC']] as const) pressPages(PAGES, w, h, size, __filename);
