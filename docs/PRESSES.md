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
