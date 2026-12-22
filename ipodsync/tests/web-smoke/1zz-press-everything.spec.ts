import { pressHalf } from './press-everything';

// Owner's ask of 3 Dec. Every page, at a phone's size and a PC's, has every button on it pressed in turn: menus, pop-ups, toggles, chips, the
// player's controls. After each press the page must raise no page error, no console error, no Blazor error banner and no server error (5xx); Escape
// then closes whatever opened, and the page is reloaded if the press took it elsewhere. Buttons that delete, sign out, reset or send something away
// are left alone (named in press-everything.ts); so are links (the pages they go to are pressed in their own turn). The report lists how many
// buttons each page had and what was pressed.
// In four files (22 Dec, 4b9): as one it took 23 minutes in one lane, and every run waited for it. The pages are PRESS_PAGES in press-everything.ts.
pressHalf('first', 'phone', __filename);
