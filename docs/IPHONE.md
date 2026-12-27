# FLACie on an iPhone: where it stands (27 December 2026, item 4p9)

**In one line:** the website works as an app from the iPhone's Home Screen today; a real iPhone app has not been started and is planned after 1 January.

## Works now (the website, added to the Home Screen: Safari, Share, Add to Home Screen)
- Every page, Now Playing and Retro keep clear of the notch and the home bar, upright and sideways, on iPhone and iPad sizes.
- Opus songs, which some versions of Safari cannot play, are sent as MP3 there; all others go as they are.
- Sound comes back after a call or Siri, also with the equaliser on.

All of this is checked by tests in Chromium set up as an iPhone (`3q8-iphone*.spec.ts`). **None of it has been tried on a real iPhone.**

## Not there
| What | Why |
|---|---|
| A real iPhone app | not started; the Android app cannot be turned into one, its screens and its player are written anew |
| Songs kept on the phone for use without a connection, as the Android app does | needs the real app |
| Exact sample rate to a USB DAC, sound straight from the engine | needs the real app |
| CarPlay (3s0) | needs the real app and Apple's permission for music apps, which comes with the paid developer account |

## The way to a real app (3q9, 3q8)
1. **Built without a Mac:** GitHub's Mac machines build it; they cost nothing for a public project.
2. **Installed without the App Store:** with SideStore, as decided on 21 December. With a free Apple ID an app has to be renewed every 7 days, which SideStore does on the phone, and only three such apps can be active at once.
3. **Order of building:** sign in and play with the screen off; then Library, Search and Now Playing; then downloads; the rest after that. CarPlay last.

## Wanted from the owner before it starts
- An iPhone to try it on, and first of all the website on it: an Opus song, the buttons on the lock screen, a call while the equaliser is on.
- Only if CarPlay matters: the paid Apple developer account.
