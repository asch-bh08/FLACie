# Home: the circle selector for Quick picks and Playlists (owner, 30 Nov)

(The owner calls the rings "the circle selector".)

The owner's sketches: covers as circles around a big centre circle, like a ring of moons. The second sketch puts two rings side by side, one for **Quick picks** and one for **Playlists**: different but made to go together. "Not a copy of the sketch, a vision."

## What it does

- **Two rings on a PC and tablet:** Quick picks on the left, Playlists on the right. Each is a ring of round covers around a big centre circle.
- **The centre shows what you point at or press:** the cover large, its name and artist (or the playlist's name and song count), and Play. It's lit and raised like Now Playing's cover: the frame of bars, the cover's colour glow.
- **Hovering:** the cover under the pointer grows, lights up in its colour, and lifts. Its neighbours move aside a little so nothing overlaps.
- **One cover size per ring:** no mix of big and small cards (the owner: "commit to the large covers or small").
- **Phone: two carousels,** one for Quick picks and one for Playlists. Each is a ring you scroll round with a swipe, where the cover at the front is big and the rest shrink round the sides; it plays when tapped.

## The hero: what's playing, given the empty space (owner, 30 Nov)

- **What it fills:** the big picture at the top of Home is mostly empty above "Put on something".
- **What goes there:** what's playing, with room to breathe: the cover's picture as the background (as now), and over it, blended in rather than in a box, the song, the artist and either the line being sung (synced lyrics) or the song's info (format, quality).
- **Tap to open:** pressing it opens Now Playing.
- **Gaps closed:** the greeting, Carry on / Playing now and Shuffle all move up into that space, so the rings and the rest of Home get the room below. There's no empty band, and still nothing to scroll for.
- **Nothing playing:** the space goes back to Carry on and the greeting, still tight.

## Browse by mood (owner, 30 Nov: "I like this but make it better")

- **The colours:** each mood's flat colour (teal, navy, plum, maroon, olive, green) doesn't fit the page. Each card takes its colour from its own covers, toned down to sit on the page's ground like Now Playing does, so the row reads as one family.
- **The shape stays rectangular:** the cards and the fanned covers are kept, so Home isn't all circles. The owner worried the circle selector "could be too many circles", so the moods are a contrast to it.
- **To try once the circle selector is up:** if two rings plus moods feel busy, the Playlists ring falls back to a row of the same round covers without the ring. Decide from screenshots with the owner.

## The section buttons (owner, 30 Nov)

- **Quick picks' play:** the round outlined play beside "Quick picks" is the only play button of its kind in the app. It becomes the kit's play button, the same as everywhere else.
- **"All" beside Your playlists:** it goes. The Playlists ring holds every playlist, so there is nothing more to show; the Playlists page in Library stays for the full list. If there are too many playlists to fit, the ring scrolls round rather than cutting any off.

## The rules that matter most

- **No wrong taps.**
  - A cover only acts on a tap that didn't move: a scroll or swipe never plays anything.
  - On a phone the first tap brings a side cover to the front, and only the front cover plays.
  - On a PC a click on a ring cover shows it in the centre, and Play in the centre plays it.
  - Every target is at least 44 px / 48 dp, with gaps between neighbours.
- **Scrolling round:**
  - The ring keeps turning a little after the swipe and stops with one cover clearly at the front.
  - A slow drag follows the finger exactly.
  - Arrow keys and the mouse wheel turn it on a PC.
  - It has to be reachable with a keyboard and readable by a screen reader: the ring is a list, and the centre says what is chosen.
- **Fits every window:** the rings size themselves to the room Home has left, with no half rows and nothing to scroll for, on every size in the parity walk (320x640 up to 2560x1440, both ways round, tablets, the Fold).
- **One look:**
  - The sizes, corners and glow go into design/tokens.json, so the web and the phone draw the same thing.
  - Each side does what suits it: a ring with hover on a PC, a carousel on a phone.
- **Speed:**
  - Only transform and opacity animate, and nothing runs when nobody touches it.
  - Covers load small first.
  - It stays smooth with 20k songs.
  - Reduced motion: no turning animation, just a step.

## Tests to write first

- Web, every size in the parity list:
  - both rings fully on screen, none overlapping;
  - hover grows one cover and the centre shows it;
  - a drag across the ring plays nothing;
  - a click shows it in the centre, and Play plays it.
- Phone emulator, at 320, 360 (S22), 390, 412, the Fold and a tablet:
  - a swipe turns the ring and plays nothing;
  - a tap on the front cover plays it;
  - a tap on a side cover only brings it to the front.
- Screen reader labels on both.

## Order

1. Tokens and tests (the hero included).
2. Web ring and centre.
3. Phone carousels.
4. The size walk on both, with screenshots to the owner before release.
