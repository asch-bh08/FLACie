# Every button of the website, page by page: how long until the press is seen (4u1)

GitHub's machine, 28 Dec 2026, a line that takes 250 ms each way; the release of 27 Dec beside the shared code of 28 Dec. Milliseconds from the press to the first change on the screen; `none` = nothing changed within the time looked at. Under 60: the browser answers by itself; more: it waits for the server.
Only buttons that both builds have. Made by `ipodsync/tests/web-smoke/4u1-press-times.spec.ts`; the round before a release repeats it (`look.yml`).

## PC size: 187 buttons, waiting for the server 117 before, 67 now

| page | button | before | now |
|---|---|---|---|
| player | Open Now Playing | 1 | 4 |
| player | Shuffle off | 1 | 2 |
| player | Previous | 59 | 2 |
| player | Pause | none | 1 |
| player | Next | 509 | 1 |
| player | Back to the start of the song | 510 | 14 |
| player | DJ | none | 2 |
| player | Talk to the DJ | 225 | 1 |
| player | Add to liked songs | 1 | 1 |
| player | Mini player | none | 931 |
| player | Stop | 508 | 2 |
| / | Menu | 510 | 1 |
| / | What's this song? | 511 | 517 |
| / | Account: tester | 514 | 2 |
| / | Home | none | none |
| / | Search | 2 | 2 |
| / | Library | 2 | 2 |
| / | Devices | 1 | 2 |
| / | Settings | 2 | 2 |
| / | Radio | 1 | 2 |
| / | Jam | 2 | 2 |
| / | Car mode | 1 | 2 |
| / | Library settings | 1 | 2 |
| / | Permissions | 2 | 2 |
| / | Done | 577 | 573 |
| / | Got it | 39 | 87 |
| / | Mixes for you | 2 | 95 |
| / | Play Mixes for you | 1 | 6 |
| / | MixDaily Mix 1 Aurora Vale and similar | 541 | 1389 |
| / | MixDaily Mix 2 Hires Lab and similar | 585 | 280 |
| / | MixSuggested for You Based on what you play | 572 | 265 |
| / | Scroll left | none | none |
| / | Scroll right | 139 | 145 |
| / | Radio | 534 | 275 |
| / | Play Radio | 1 | 5 |
| / | MixElectronic Radio | none | 1407 |
| / | MixJazz Radio | 526 | 239 |
| / | MixThe Prodigy Radio | 527 | 222 |
| / | Artists on repeat | 520 | 274 |
| / | Play Artists on repeat | 1 | 4 |
| / | Hires Lab | none | 1389 |
| / | Aurora Vale | 2 | 2 |
| / | Play Lantern 4 by Aurora Vale | 1 | 3 |
| / | Lab Album Hires Lab | 2 | 1542 |
| / | Aurora Album 1 Aurora Vale | none | 2 |
| /explore | Overview | none | none |
| /explore | Songs | 1 | 4 |
| /explore | Albums | 1 | 3 |
| /explore | Sort Best match | 514 | 2 |
| /explore | Filters | 546 | 511 |
| /explore | Play Lab 8 by Hires Lab | 510 | 2 |
| /explore | Add to liked songs | 1 | 1 |
| /explore | More for Lab 8 | 35 | 3 |
| /explore | Play Lab 7 by Hires Lab | 448 | 2 |
| /explore | Play Lab 6 by Hires Lab | 507 | 2 |
| /explore | See all 60 songs | 269 | 2 |
| /explore | Lab AlbumAlbumHires Lab · 2020 | 2 | 3 |
| /explore | Music for the Jilted GenerationAlbumThe Prodigy ·  | 2 | 2 |
| /explore | The Fat of the LandAlbumThe Prodigy · 1997 | 2 | 2 |
| /explore | The ProdigyArtist12 songs | 2 | 3 |
| /explore | Aurora ValeArtist8 songs | 1 | 2 |
| /explore | Brass MonkeysArtist8 songs | 2 | 2 |
| /explore | Electronic | 571 | 198 |
| /explore | Jazz | 534 | 184 |
| /explore | Pop | 534 | 203 |
| /songs | Shuffle all | 512 | 1 |
| /songs | Sort Title A–Z | 262 | 2 |
| /songs | All | 10 | 261 |
| /songs | # | 406 | 2 |
| /songs | A | 458 | 2 |
| /songs | B | 510 | 1 |
| /songs | C | 698 | 1 |
| /songs | D | 311 | 2 |
| /songs | E | 805 | 1 |
| /songs | F | 108 | 1 |
| /songs | More for Harbour 11 | 519 | 2 |
| /songs | Play Harbour 19 by Cobalt Sky | 508 | 1 |
| /songs | Play Harbour 27 by Delta Hum | 510 | 1 |
| /albums | Sort Name A–Z | 513 | 2 |
| /albums | Brass Album 1 Brass Monkeys | 2 | 2 |
| /artists | Aurora Vale8 songs | 1 | 2 |
| /artists | Brass Monkeys8 songs | 1 | 2 |
| /artists | Cobalt Sky8 songs | 1 | 2 |
| /genres | Classical8 songs | 1 | 2 |
| /genres | Electronic35 songs | 1 | 2 |
| /genres | Jazz8 songs | 1 | 2 |
| /charts | Top Songs | 512 | 514 |
| /charts | Pop | 510 | 2 |
| /charts | Hip-Hop | 511 | 2 |
| /charts | Try again | 541 | 519 |
| /favorites | Play Liked songs | 509 | 1 |
| /favorites | Shuffle | 4 | 1 |
| /favorites | More | 276 | 1 |
| /library | Playlists0 playlists | 1 | 1 |
| /library | New songs0 added | 1 | 1 |
| /library | MixesNew each day | 1 | 2 |
| /library | New playlist | 1 | 1 |
| /search?q=harbour | Clear search | 512 | 518 |
| /search?q=harbour | harbour 11 brass monkeys | 520 | 530 |
| /search?q=harbour | echo harbour | 524 | 534 |
| /search?q=harbour | All | none | none |
| /search?q=harbour | Songs | 559 | 2 |
| /search?q=harbour | Artists | 517 | 2 |
| /search?q=harbour | Play Harbour 11 | 512 | 1 |
| /search?q=harbour | More for Harbour 11 | 2 | 2 |
| /search?q=harbour | Play Harbour 3 by Aurora Vale | 512 | 2 |
| /search?q=harbour | See all songs | 268 | 275 |
| /search?q=harbour | Echo Album 1AlbumEcho Harbour · 2018 | 1 | 3 |
| /search?q=harbour | Echo Album 2AlbumEcho Harbour · 2021 | 2 | 2 |
| /search?q=harbour | Brass Album 1AlbumBrass Monkeys · 1997 | 2 | 2 |
| /search?q=harbour | Echo HarbourArtist8 songs | 1 | 2 |
| /search?q=harbour | Cobalt SkyArtist8 songs | 2 | 2 |
| /search?q=harbour | Best of Echo HarbourPlaylist8 songs · made for you | 540 | 191 |
| /devices | Carry on from Lab 8 at 0:01, Chrome on Linux (this | 279 | 1 |
| /devices | The whole last day | 439 | 250 |
| /settings | Off | none | none |
| /settings | 2 s | 512 | 2 |
| /settings | 4 s | 511 | 1 |
| /settings | 6 s | 511 | 1 |
| /settings | 8 s | 513 | 1 |
| /settings | 12 s | 510 | 1 |
| /settings | 85% | 1023 | 1 |
| /settings | 70% | 1024 | 1 |
| /settings | 50% | 1027 | 3 |
| /settings | Everywhere | none | none |
| /settings | Only in the car | 515 | 2 |
| /settings | Only on web | 516 | 1 |
| /settings | Reload library | 523 | 532 |
| /settings | Clear cache | 512 | 515 |
| /settings | Add NAS | 511 | 514 |
| /settings | Dark | 515 | 521 |
| /settings | Pink | 511 | 528 |
| /settings | Red | 511 | 2 |
| /settings | Orange | 512 | 1 |
| /settings | Ask the DJ how to do something now | 1028 | 1044 |
| /settings | Account details | 1 | 2 |
| /account | Settings | 1 | 1 |
| /account | 69Songs | 1 | 1 |
| /account | 19Albums | 1 | 1 |
| /account | 10Artists | 1 | 1 |
| /account | Manage | 535 | 185 |
| /account | Add | 564 | 172 |
| /account | Set up | 561 | 186 |
| /dashboard | Settings | 2 | 2 |
| /dashboard | Audio test | 529 | 223 |
| /dashboard | 1Accounts on | 515 | 522 |
| /dashboard | 69Songs in your library | 514 | 1 |
| /dashboard | –No music drive connected | 515 | 1 |
| /dashboard | Check artist names | 520 | 527 |
| /dashboard | Save address | 522 | 521 |
| /dashboard | Save | 515 | 237 |
| /dashboard | Send a test | 519 | 524 |
| /dashboard | Liam (American man), your pick | 524 | 526 |
| /dashboard | Check pronunciations | 514 | 521 |
| /dashboard | Move down | 514 | 516 |
| /dashboard | Move up | none | none |
| /downloads | Try all again | 520 | 524 |
| /downloads | Try again | 515 | 525 |
| /jam | Devices | 1 | 1 |
| /jam | Start a Jam | 516 | 519 |
| /jam | Look again | 516 | 518 |
| /headphones | Left and rightIs each side in the right ear? | 8 | 8 |
| /headphones | The middleDoes a voice sit in the centre? | 4 | 9 |
| /headphones | Deep soundsHow low can you still hear? | 4 | 5 |
| /headphones | High soundsHow high can you still hear? | 4 | 4 |
| /headphones | Play left ear only | 3 | 3 |
| /headphones | Play right ear only | 2 | 3 |
| /headphones | Play both ears | 2 | 2 |
| /headphones | 1 Hz lower | 1 | 1 |
| /headphones | 1 Hz higher | 0 | 1 |
| /headphones | One octave lower | 1 | 1 |
| /headphones | Stop | 2 | 2 |
| /artist/Aurora%20Vale | Play Aurora Vale | 514 | 1 |
| /artist/Aurora%20Vale | Share | 489 | 13 |
| /genre/Rock | Play Rock | 131 | 6 |
| /genre/Rock | More for Harbour 3 | 513 | 3 |
| /genre/Rock | Play Lantern 4 by Aurora Vale | 31 | 2 |
| /genre/Rock | Play Meridian 7 by Aurora Vale | 29 | 1 |
| /retro | Menu | none | none |
| /retro | Next song | none | none |
| /retro | Previous song | none | none |
| /retro | Play or pause | none | none |
| /retro | Select | none | none |
| /retro | Hide the panel | 514 | 518 |
| /retro | Player | none | none |
| /retro | Car | 529 | 531 |
| /retro | Hi-Fi | 521 | 522 |

## phone size: 190 buttons, waiting for the server 119 before, 78 now

| page | button | before | now |
|---|---|---|---|
| player | Open Now Playing | 1 | 4 |
| player | Pause | none | 2 |
| player | Next | 11 | 1 |
| now | Pause | 648 | 102 |
| now | Previous | 509 | 1 |
| now | Pause | none | 1 |
| now | Next | 508 | 1 |
| now | Lyrics | none | 1507 |
| now | Visualisers | 127 | 133 |
| now | Info | 1443 | 945 |
| now | More options | none | 1 |
| / | FLACie home | none | none |
| / | Talk to the DJ | 511 | 3 |
| / | What's this song? | 510 | 1 |
| / | Account: tester | 512 | 2 |
| / | Home | none | none |
| / | Search | 2 | 2 |
| / | Library | 2 | 2 |
| / | Devices | 2 | 2 |
| / | Settings | 2 | 2 |
| / | Library settings | 2 | 2 |
| / | Permissions | 588 | 210 |
| / | Done | 538 | 549 |
| / | Got it | 510 | 510 |
| / | Mixes for you | 522 | 219 |
| / | Play Mixes for you | 1 | 7 |
| / | MixDaily Mix 1 Aurora Vale and similar | 426 | 1400 |
| / | MixDaily Mix 2 Hires Lab and similar | 571 | 225 |
| / | MixSuggested for You Based on what you play | 557 | 222 |
| / | Scroll left | none | none |
| / | Scroll right | 64 | 51 |
| / | Workout | 523 | 524 |
| / | Radio | 559 | 219 |
| / | Play Radio | 1 | 8 |
| / | MixElectronic Radio | 184 | 1392 |
| / | MixJazz Radio | 521 | 274 |
| / | MixThe Prodigy Radio | 518 | 228 |
| / | Artists on repeat | 532 | 225 |
| / | Play Artists on repeat | 1 | 9 |
| / | Aurora Vale | 2 | 2 |
| / | Play Lantern 4 by Aurora Vale | 1 | 8 |
| / | Play Meridian 7 by Aurora Vale | 1 | 1 |
| / | Lab Album Hires Lab | 500 | 224 |
| / | Aurora Album 1 Aurora Vale | 2 | 3 |
| / | Aurora Album 2 Aurora Vale | 2 | 2 |
| /explore | Overview | none | none |
| /explore | Songs | 1 | 3 |
| /explore | Albums | 1 | 3 |
| /explore | Sort Best match | 513 | 2 |
| /explore | Filters | 511 | 517 |
| /explore | Play Lab 8 by Hires Lab | 512 | 2 |
| /explore | Add to liked songs | 1 | 2 |
| /explore | More for Lab 8 | 21 | 3 |
| /explore | Play Lab 7 by Hires Lab | 430 | 2 |
| /explore | Play Lab 6 by Hires Lab | 2 | 1 |
| /explore | See all 60 songs | 1 | 190 |
| /explore | Lab AlbumAlbumHires Lab · 2020 | 2 | 2 |
| /explore | Music for the Jilted GenerationAlbumThe Prodigy ·  | 2 | 2 |
| /explore | The Fat of the LandAlbumThe Prodigy · 1997 | 1 | 2 |
| /explore | The ProdigyArtist12 songs | 2 | 2 |
| /explore | Aurora ValeArtist8 songs | 2 | 2 |
| /explore | Brass MonkeysArtist8 songs | 1 | 2 |
| /explore | Electronic | 575 | 188 |
| /explore | Jazz | 528 | 193 |
| /explore | Pop | 545 | 193 |
| /songs | Shuffle all | 518 | 1 |
| /songs | Sort Title A–Z | 270 | 2 |
| /songs | Play Harbour 11 by Brass Monkeys | 20 | 1 |
| /songs | More for Harbour 11 | 393 | 2 |
| /songs | Play Harbour 19 by Cobalt Sky | 2 | 1 |
| /songs | Play Harbour 27 by Delta Hum | 504 | 1 |
| /albums | Sort Name A–Z | 514 | 2 |
| /albums | Brass Album 1 Brass Monkeys | 2 | 2 |
| /artists | Aurora Vale8 songs | 2 | 2 |
| /artists | Brass Monkeys8 songs | 2 | 2 |
| /artists | Cobalt Sky8 songs | 1 | 2 |
| /genres | Classical8 songs | 1 | 2 |
| /genres | Electronic35 songs | 555 | 173 |
| /genres | Jazz8 songs | 526 | 173 |
| /charts | Top Songs | 512 | 513 |
| /charts | Pop | 512 | 2 |
| /charts | Hip-Hop | 513 | 2 |
| /charts | Try again | 512 | 515 |
| /favorites | Play Liked songs | 512 | 1 |
| /favorites | Shuffle | 14 | 1 |
| /favorites | More | 256 | 1 |
| /library | Liked songs1 song | 2 | 2 |
| /library | Playlists0 playlists | 1 | 2 |
| /library | New songs0 added | 1 | 1 |
| /library | MixesNew each day | 1 | 1 |
| /library | New playlist | 515 | 174 |
| /search?q=harbour | Clear search | 516 | 516 |
| /search?q=harbour | harbour 11 brass monkeys | 522 | 526 |
| /search?q=harbour | echo harbour | 524 | 531 |
| /search?q=harbour | All | none | none |
| /search?q=harbour | Songs | 555 | 2 |
| /search?q=harbour | Artists | 519 | 2 |
| /search?q=harbour | Brass Monkeys | 527 | 181 |
| /search?q=harbour | Play Harbour 11 | 512 | 1 |
| /search?q=harbour | More for Harbour 11 | 8 | 1 |
| /search?q=harbour | Play Harbour 3 by Aurora Vale | 512 | 2 |
| /search?q=harbour | See all songs | 266 | 260 |
| /search?q=harbour | Echo Album 1AlbumEcho Harbour · 2018 | 1 | 2 |
| /search?q=harbour | Echo Album 2AlbumEcho Harbour · 2021 | 1 | 2 |
| /search?q=harbour | Brass Album 1AlbumBrass Monkeys · 1997 | 2 | 2 |
| /search?q=harbour | Echo HarbourArtist8 songs | 2 | 2 |
| /search?q=harbour | Cobalt SkyArtist8 songs | 2 | 2 |
| /search?q=harbour | Best of Echo HarbourPlaylist8 songs · made for you | 530 | 182 |
| /search?q=harbour | Server admin | 565 | 189 |
| /devices | Carry on from Lab 8 at 0:01, Chrome on Linux (this | 4 | 1 |
| /devices | The whole last day | 25 | 27 |
| /devices | JamEveryone hears the same song | 345 | 1 |
| /devices | Car modeBig buttons for the road | 524 | 173 |
| /settings | PlaybackNo fade | 1 | 2 |
| /settings | DJ | none | none |
| /settings | AppearanceDark | none | none |
| /settings | Library69 songs | none | none |
| /settings | Off | none | none |
| /settings | 2 s | 510 | 2 |
| /settings | 4 s | 511 | 1 |
| /settings | 6 s | 511 | 1 |
| /settings | 8 s | 512 | 1 |
| /settings | 12 s | 511 | 1 |
| /settings | 85% | 1026 | 1 |
| /settings | 70% | 1025 | 1 |
| /settings | 50% | 1026 | 1 |
| /settings | Everywhere | none | none |
| /settings | Only in the car | 516 | 1 |
| /settings | Only on web | 517 | 1 |
| /settings | Reload library | 520 | 521 |
| /settings | Clear cache | 516 | 512 |
| /settings | Add NAS | 514 | 513 |
| /settings | Dark | 515 | 514 |
| /settings | Pink | 515 | 509 |
| /settings | Red | 515 | 1 |
| /settings | Orange | 520 | 1 |
| /settings | Ask the DJ how to do something now | 1031 | 1030 |
| /settings | Account details | 1 | 2 |
| /account | Settings | 2 | 1 |
| /account | 69Songs | 1 | 1 |
| /account | 19Albums | 1 | 1 |
| /account | 10Artists | 1 | 2 |
| /account | Manage | 536 | 171 |
| /account | Add | 530 | 182 |
| /account | Set up | 551 | 182 |
| /dashboard | Settings | 1 | 2 |
| /dashboard | Open sources | 16 | 6 |
| /dashboard | 1Accounts on | 514 | 517 |
| /dashboard | 69Songs in your library | 490 | 1 |
| /dashboard | –No music drive connected | 515 | 1 |
| /dashboard | Check artist names | 519 | 524 |
| /dashboard | Save address | 514 | 516 |
| /dashboard | Save | 517 | 521 |
| /dashboard | Send a test | 515 | 518 |
| /dashboard | Liam (American man), your pick | 522 | 524 |
| /dashboard | Check pronunciations | 517 | 515 |
| /dashboard | Move down | 513 | 511 |
| /dashboard | Move up | none | none |
| /downloads | Running 0 | 11 | 7 |
| /downloads | Failed 1 | none | none |
| /downloads | Soulseek 3 | none | none |
| /downloads | Lidarr 0 | none | none |
| /downloads | Try all again | 521 | 526 |
| /downloads | Try again | 516 | 519 |
| /jam | Devices | 1 | 1 |
| /jam | Start a Jam | 516 | 516 |
| /jam | Look again | 516 | 521 |
| /headphones | Left and rightIs each side in the right ear? | 8 | 9 |
| /headphones | The middleDoes a voice sit in the centre? | 3 | 4 |
| /headphones | Deep soundsHow low can you still hear? | 5 | 5 |
| /headphones | High soundsHow high can you still hear? | 3 | 4 |
| /headphones | Play left ear only | 2 | 2 |
| /headphones | Play right ear only | 2 | 2 |
| /headphones | Play both ears | 2 | 3 |
| /headphones | 1 Hz lower | 0 | 1 |
| /headphones | 1 Hz higher | 1 | 1 |
| /headphones | One octave lower | 0 | 1 |
| /headphones | Stop | 2 | 2 |
| /artist/Aurora%20Vale | Play Aurora Vale | 515 | 1 |
| /artist/Aurora%20Vale | Share | 301 | 503 |
| /genre/Rock | Play Rock | 102 | 1 |
| /genre/Rock | More for Harbour 3 | 16 | 3 |
| /genre/Rock | Play Lantern 4 by Aurora Vale | 37 | 2 |
| /genre/Rock | Play Meridian 7 by Aurora Vale | 20 | 1 |
| /retro | Menu | none | none |
| /retro | Next song | none | none |
| /retro | Previous song | none | none |
| /retro | Play or pause | none | none |
| /retro | Select | none | none |
| /retro | Show the panel | 518 | 516 |

## the Android app: 246 buttons, shown by the third frame 211 before, 212 now

28 Dec 2026, every page drawn at 360 wide on a PC; the beta of 28 Dec (b149.122) beside the shared code. The frame after the finger comes down in which the button changes (a frame is 16 ms). `not shown` = no change by the finger alone, mostly fields to type in, which open the keyboard at the tap; `moves by itself` = the button is moving already, so a press cannot be told from it. Made by `PhoneFitTest.presses` with FIT_PRESS=all.

| page | button | before | now |
|---|---|---|---|
| home | Good afternoon | 2 | 2 |
| home | Search songs, albums, artists | 2 | 2 |
| home | Search | 2 | 2 |
| home | Account | 2 | 2 |
| home | Radio. Pick a station. DAB radio, live stations an | 2 | 2 |
| home | Playlists | 2 | 2 |
| home | Quick picks | 2 | 2 |
| home | A, Masterboy | 2 | 2 |
| home | Gold Dust, DJ Fresh featuring Ms Dynamite | 2 | 2 |
| home | Feel The Heat Of The Night 2003 (2003 Radio Cut) 4 | 2 | 2 |
| home | A 2, Masterboy | 2 | 2 |
| home | Louder (feat. Sian Evans) [Extended Club Mix] 1, T | 2 | 2 |
| home | Louder (feat. Sian Evans) [Extended Club Mix], The | 2 | 2 |
| home | The Power (Funk Remix Edit) - Remastered 2011 Vers | 2 | 2 |
| home | Dibby Dibby Sound (DJ Fresh & Jay Fay vs. Ms Dynam | 1 | moves by itself |
| home | Feel The Heat Of The Night 2003 (2003 Radio Cut) 1 | 2 | 2 |
| home | Gold Dust 1, DJ Fresh featuring Ms Dynamite | 2 | 2 |
| home | Play Gold Dust 1 | 2 | 2 |
| home | Pause Gold Dust 1 | 2 | 2 |
| home | Its songs | 2 | 2 |
| home | Shuffle | 2 | 2 |
| home | Play Dibby Dibby Sound (DJ Fresh & Jay Fay vs. Ms  | 2 | 2 |
| home | Pause Dibby Dibby Sound (DJ Fresh & Jay Fay vs. Ms | 2 | 2 |
| home | New picks | 2 | 2 |
| home | Previous | 1 | 1 |
| home | Play | 1 | 1 |
| home | Next | 1 | 1 |
| home | Home | 2 | 2 |
| home | Library | 2 | 2 |
| home | Devices | 2 | 2 |
| home | Settings | 2 | 2 |
| home | Daily Mix 1, Masterboy and similar | 2 | 2 |
| home | Louder (feat. Sian Evans) [Extended Club Mix] 4 | moves by itself | moves by itself |
| home | Gold Dust 7 | moves by itself | moves by itself |
| home | Earthquake 3 | moves by itself | moves by itself |
| home | Albums for you | 2 | 2 |
| home | Play Albums for you | 2 | 2 |
| home | Kryptonite (Deluxe Remastered Edition), Masterboy | moves by itself | moves by itself |
| home | Kryptonite (Deluxe Remastered Edition), DJ Fresh f | 2 | 2 |
| home | Feel The Heat Of The Night: The Greatest Hits 1990 | 2 | 2 |
| home | Recently added | 2 | 2 |
| home | Play Recently added | 2 | 2 |
| home | Kryptonite (Deluxe Remastered Edition), The Very L | moves by itself | moves by itself |
| home | A 4. Open Now Playing | 1 | 1 |
| search | Songs, albums, artists | not shown | not shown |
| search | Overview | 2 | 2 |
| search | Songs | 2 | 2 |
| search | Albums | 2 | 2 |
| search | Artists | 2 | 2 |
| search | Liked songs | 2 | 2 |
| search | Recent | 2 | 2 |
| search | Offline music | 2 | 2 |
| search | Recently added | 2 | 2 |
| search | Feel The Heat Of The Night 2003 (2003 Radio Cut) | 2 | 2 |
| search | Add to liked songs | 8 | 8 |
| search | Remove from liked songs | 8 | 8 |
| search | More options for Feel The Heat Of The Night 2003 ( | 8 | 8 |
| search | Feel The Heat Of The Night 2003 (2003 Radio Cut).  | moves by itself | moves by itself |
| search | Gold Dust | moves by itself | moves by itself |
| search | Hot Right Now | 2 | 2 |
| search | See all songs | 2 | 2 |
| search | Kryptonite (Deluxe Remastered Edition), Masterboy | 1 | 1 |
| search | Kryptonite (Deluxe Remastered Edition), DJ Fresh f | 1 | 1 |
| search | Kryptonite (Deluxe Remastered Edition), The Very L | 1 | 1 |
| search | Drum & Bass | 2 | 2 |
| search | Eurodance | 2 | 2 |
| search | Hot Right Now. Open Now Playing | 1 | 1 |
| library | Liked songs and sources | 1 | 1 |
| library | Songs | 1 | 1 |
| library | Albums | 1 | 1 |
| library | Artists | 1 | 1 |
| library | Genres | 1 | 1 |
| library | Charts | 1 | 1 |
| albums | Back | 1 | 1 |
| albums | Search | 1 | 1 |
| albums | Feel The Heat Of The Night: The Greatest Hits 1990 | 2 | 2 |
| albums | Kryptonite (Deluxe Remastered Edition), Masterboy | 2 | 2 |
| albums | Kryptonite (Deluxe Remastered Edition), DJ Fresh f | 2 | 2 |
| albums | Kryptonite (Deluxe Remastered Edition), The Very L | 2 | 2 |
| albums | Kryptonite (Deluxe Remastered Edition), Ed | moves by itself | moves by itself |
| albums | Nextlevelism, The Very Long Named Orchestra of Som | moves by itself | moves by itself |
| albums | Nextlevelism, Ed | 2 | 2 |
| albums | x, Masterboy | 2 | 2 |
| albums | x, DJ Fresh featuring Ms Dynamite | 2 | 2 |
| albums | x, The Very Long Named Orchestra of Somewhere | 2 | 2 |
| albums | x, Ed | 2 | 2 |
| artists | DJ Fresh featuring Ms Dynamite | 2 | 2 |
| artists | Ed | 2 | 2 |
| artists | Masterboy | 2 | 2 |
| playlists | Import a playlist | 1 | 1 |
| playlists | Paste a link | 1 | 1 |
| playlists | Playlist link | not shown | not shown |
| playlists | Paste | 1 | 1 |
| playlists | New playlist | 2 | 2 |
| playlists | New playlist name | 11 | 11 |
| playlists | Liked songs, 0 songs | 8 | 8 |
| playlists | Songs for a very long drive home on a Sunday eveni | 3 | 3 |
| playlist | Play | 1 | 1 |
| playlist | Share | 2 | 2 |
| playlist | More | 2 | 2 |
| playlist | Feel The Heat Of The Night 2003 (2003 Radio Cut) | 2 | 2 |
| playlist | Add to liked songs | 2 | 2 |
| playlist | Remove from liked songs | 2 | 2 |
| playlist | More options for Feel The Heat Of The Night 2003 ( | 2 | 2 |
| playlist | Gold Dust | 2 | 2 |
| playlist | More options for Gold Dust | 2 | 2 |
| playlist | Louder (feat. Sian Evans) [Extended Club Mix] | moves by itself | moves by itself |
| playlist | More options for Louder (feat. Sian Evans) [Extend | 2 | 2 |
| playlist | More options for Hot Right Now | 2 | 2 |
| playlist | More options for A | 2 | 2 |
| playlist | The Power (Funk Remix Edit) - Remastered 2011 Vers | moves by itself | moves by itself |
| playlist | More options for The Power (Funk Remix Edit) - Rem | 2 | 2 |
| playlist | Hot Right Now | 2 | 2 |
| playlist | Gold Dust 1 | not shown | not shown |
| playlist | Dibby Dibby Sound (DJ Fresh & Jay Fay vs. Ms Dynam | not shown | not shown |
| playlist | Feel The Heat Of The Night 2003 (2003 Radio Cut) 2 | moves by itself | moves by itself |
| playlist | More options for Gold Dust 2 | 2 | 2 |
| playlist | More options for Hot Right Now 2 | 2 | 2 |
| playlist | More options for A 2 | 2 | 2 |
| playlist | More options for Earthquake 2 | 2 | 2 |
| playlist | More options for Dibby Dibby Sound (DJ Fresh & Jay | 2 | 2 |
| album | Masterboy | 2 | 2 |
| album | Select | 2 | 2 |
| album | A 4 | 2 | 2 |
| album | More options for A 4 | 2 | 2 |
| album | Feel The Heat Of The Night 2003 (2003 Radio Cut) | 2 | 2 |
| album | A | 2 | 2 |
| album | Cancel | 2 | 2 |
| album | 1 | 2 | 2 |
| album | 2 | 2 | 2 |
| album | 3 | 2 | 2 |
| album | A. Open Now Playing | 1 | 1 |
| artist | 4 | not pressed | not pressed |
| artist | Feel The Heat Of The Night: The Greatest Hits 1990 | moves by itself | moves by itself |
| artist | Kryptonite (Deluxe Remastered Edition), Masterboy | 2 | 2 |
| artist | Nextlevelism, Masterboy | 2 | 2 |
| artist | More options for A 6 | 2 | 2 |
| artist | 5 | 2 | 2 |
| artist | 7 | not shown | not shown |
| artist | 8 | 2 | 2 |
| artist | More options for A 1 | 2 | 2 |
| artist | More options for A 5 | 2 | 2 |
| artist | More options for A 7 | 2 | 2 |
| artist | More options for A 3 | 2 | 2 |
| artist | Feel The Heat Of The Night 2003 (2003 Radio Cut) 4 | 1 | 1 |
| liked | Browse songs | 1 | 1 |
| radio | Find a station or make a mix | not shown | not shown |
| radio | DAB radio | 2 | 2 |
| radio | Live stations | 2 | 2 |
| radio | Mixes | 2 | 2 |
| radio | Play Masterboy Radio | 2 | 2 |
| radio | Play Drum & Bass Radio | moves by itself | 1 |
| radio | Play Classic Vinyl HD | 2 | 2 |
| radio | Play Radio Paradise Main Mix (EU) 320k AAC | 2 | 2 |
| radio | Radio Paradise Main Mix (EU) 320k AAC. Open Now Pl | moves by itself | moves by itself |
| radio | Play 101 SMOOTH JAZZ | 2 | 2 |
| radio | Play WALM 2 HD | 2 | 2 |
| radio | Play Nostalgie New York | 2 | 2 |
| radio | Drum & Bass Radio | 2 | 2 |
| radio | Play NPR 24 Hour Program Stream | 2 | 2 |
| radio | Play .977 Country | 2 | 2 |
| radio | Save 181.FM - True Blues to Your stations | 3 | 3 |
| radio | Take 181.FM - True Blues off Your stations | 3 | 3 |
| radio | Save Hip Hop Muzic Hub to Your stations | 3 | 3 |
| radio | Take Hip Hop Muzic Hub off Your stations | 3 | 3 |
| radio | Save .977 Oldies to Your stations | 3 | 3 |
| radio | Take .977 Oldies off Your stations | 3 | 3 |
| radio | Save SMOOTH JAZZ 24/7 to Your stations | 3 | 3 |
| radio | Take SMOOTH JAZZ 24/7 off Your stations | 3 | 3 |
| radio | Save ROCK FM Classic Rock to Your stations | 3 | 3 |
| radio | Take ROCK FM Classic Rock off Your stations | 3 | 3 |
| radio | Save .977 80s to Your stations | 3 | 3 |
| radio | Take .977 80s off Your stations | 3 | 3 |
| radio | Show more stations | 2 | 2 |
| radio | Save MSNBC to Your stations | 3 | 3 |
| radio | Save 181.FM - Kickin' Country to Your stations | 3 | 3 |
| radio | Play SomaFM Groove Salad (128k MP3) | 2 | 2 |
| radio | Save Lofi 24/7 to Your stations | 3 | 3 |
| radio | Play Big R Radio - Gospel Channel | 2 | 2 |
| radio | Save Big R Radio - Gospel Channel to Your stations | 3 | 3 |
| radio | Take Big R Radio - Gospel Channel off Your station | 3 | 3 |
| radio | Play 181.FM - Christmas Oldies | 2 | 2 |
| radio | Save 181.FM - Christmas Oldies to Your stations | 3 | 3 |
| radio | Take 181.FM - Christmas Oldies off Your stations | 3 | 3 |
| radio | Save Bob's Ska Radio to Your stations | 3 | 3 |
| radio | Take Bob's Ska Radio off Your stations | 3 | 3 |
| radio | Save .977 Smooth Jazz to Your stations | 3 | 3 |
| radio | Take .977 Smooth Jazz off Your stations | 3 | 3 |
| radio | 181.FM - Christmas Oldies. Open Now Playing | moves by itself | 1 |
| devices | Jam | 2 | 2 |
| devices | Car mode | 2 | 2 |
| together | Start a Jam | 2 | 2 |
| together | Live stations | 2 | 2 |
| settings | Find a setting | not shown | not shown |
| settings | Playback | 2 | 2 |
| settings | Autoplay | 2 | 2 |
| settings | Fetch ahead | 2 | 2 |
| settings | With headphones | 2 | 2 |
| settings | Always | 2 | 2 |
| settings | Never | 2 | 2 |
| settings | Download on this phone when FLACie Web can't | 2 | 2 |
| settings | Offline music | 2 | 2 |
| settings | Ultra space saver | 2 | 2 |
| settings | Lyrics in the car | 2 | 2 |
| settings | Off | 2 | 2 |
| settings | Jellyfin | 2 | 2 |
| settings | Reload | 2 | 2 |
| settings | Playlist page | 2 | 2 |
| settings | Accent colour | 2 | 2 |
| settings | Player at the top | 2 | 2 |
| settings | 181.FM - Christmas Oldies by DAB radio · United St | 1 | 1 |
| settings | Add to liked songs | 2 | 2 |
| settings | Server admin | 2 | 2 |
| settings | Licences | 2 | 2 |
| settings | Privacy | 2 | 2 |
| np | Close Now Playing | 2 | 2 |
| np | Settings | 2 | 2 |
| np | DAB radio · United States | 2 | 2 |
| np | Like | 2 | 2 |
| np | Shuffle off | 2 | 2 |
| np | Previous | 2 | 2 |
| np | Play | 2 | 2 |
| np | Next | 2 | 2 |
| np | Repeat off | 2 | 2 |
| np | UP NEXT | moves by itself | moves by itself |
| np | Back to the cover | not shown | not shown |
| np | Lyrics | 1 | 1 |
| np | Visualisers | 1 | 1 |
| np | Ribbons | 2 | 2 |
| np | Ribbons. Three ribbons in the cover's colours: the | not shown | not shown |
| np | Round bars | 2 | 2 |
| np | Round bars. Fine bars in a ring round a glow that  | not shown | not shown |
| np | Landscape | 2 | 2 |
| np | Landscape. The last few seconds as hills rolling a | not shown | not shown |
| np | Drops | 2 | 2 |
| np | Full screen | 2 | 2 |
| np | Song info | 1 | 1 |
| np | More options | 1 | 1 |
| toast | Similar to Masterboy | 2 | 2 |
| toast | Kryptonite (Deluxe Remastered Edition), Ed | 2 | 2 |
| toast | 181.FM - Christmas Oldies by DAB radio · United St | 1 | 1 |
| toast | Added “Habits (Stay High) (Some Long Remix Name)”  | moves by itself | moves by itself |
| toast | Undo | 1 | 1 |
| other-device | Listening on The old laptop in the kitchen beside  | 1 | 1 |
| other-device | Pause The old laptop in the kitchen beside the win | 1 | 1 |
| other-device | Next on The old laptop in the kitchen beside the w | 1 | 2 |
