# FLACie 1.0 b149.3: overnight 1-2 Dec

Released 2 Dec ~05:00: https://github.com/asch-bh08/FLACie/releases/tag/v1.0.0-b149.3 (APK + MSI). Web deployed to the home server the same minute (healthy; rollback image kept).

| | What | State |
|---|---|---|
| **Fixed** | Now Playing (phone width): cover 14 px left of centre; More slot 18 px narrower than Lyrics/Info | Done, web |
| **Fixed** | Car mode: the mic button 12 px narrower than the other four | Done, web |
| **Fixed** | Side menu lit two items (Settings + Server admin, Settings + Audio test) | Done, web |
| **Fixed** | Player bar's download tag cut ("Waiting for a pee…") | Done, web |
| **Fixed** | Phone Explore tabs cut at the edge ("Cha…"); A-Z rail squeezed too small with the filters open | Done, phone |
| **Fixed** | Retro's "Back" and "Done" words in boxes | Now the one X, web |
| **New** | Alignment gate: every page at 3 phone + 2 PC sizes; centred things centred, equal buttons equal, one lit side-menu item. The phone walk checks the same | Tool |
| **New** | Fetch songs for you: Home's recommended songs you don't have, up to 10 a day, only with room on the storage; switch on web and phone | Done |
| **New** | DJ panel (the DJ button opens every DJ setting), web + phone | Merged |
| **New** | Speed report (start, skip, seek, search, page); search answers 150 ms after typing (was 300) | Tool + done |
| **New** | Focus-ring gate (no keyboard ring cut off) | Tool |
| **Better** | Phone spacing on the one scale: 85 off-scale values -> 24 (Now Playing included, walked at 360/390/412) | Done |
| **Better** | One X close on every phone sheet; Save offline has its own icon; Download / Save offline say what they do; "Library" not "Jellyfin"; web "Save the file" | Done |
| **Better** | Lyrics: a long intro shows a lit "♪" until the singing | Done, web + phone |
| **Checked** | C# 2433 pass; phone unit 1239 pass; phone smoke 23/23 on the release APK; web 824 of 850 on the full run, then the failures rerun | |
| **Not done** | Web specs still failing on this PC: 1l-ratings and 1j-speed-sleep (phone Options pop-up; work by hand, passed on the new PC: timing here), 1i-download-tags cleanup | Next session |
| **Not done** | Logo: waiting for your pick (docs/logo-options/dial/sheet.png) | You |
| **Housekeeping** | Disk was full (2.9 GB free): deleted old installer builds b122-b139 (all on GitHub releases) | |
