import { pressPages } from './press-everything';

// Owner, 3 Dec: "…". Every page, at a phone's
// size and a PC's, has every button on it pressed in turn: menus, pop-ups, toggles, chips, the player's controls. After each press the page must
// raise no page error, no console error, no Blazor error banner and no server error (5xx); Escape then closes whatever opened, and the page is
// reloaded if the press took it elsewhere. Buttons that delete, sign out, reset or send something away are left alone (named below); so are
// links (the pages they go to are pressed in their own turn). The report lists how many buttons each page had and what was pressed.

const PAGES = ['/', '/explore', '/songs', '/albums', '/artists', '/genres', '/charts', '/favorites', '/library', '/playlists', '/search?q=harbour',
  '/devices', '/settings', '/account', '/dashboard', '/downloads', '/jam', '/headphones', '/artist/Aurora%20Vale', '/genre/Rock', '/retro'];

for (const [w, h, size] of [[390, 844, 'phone'], [1440, 900, 'PC']] as const) pressPages(PAGES, w, h, size);
