# What FLACie can do

Made from the code by `node ipodsync/tools/inventory/inventory.mjs`; the words are in `ipodsync/tools/inventory/features.mjs`. 115 features. Every control: [ACTIONS.md](ACTIONS.md).

## Play music

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Play, pause, next, previous | The buttons on every player | yes | yes |  |
| Seek | Drag or tap the time line; hold for fine steps | yes | yes |  |
| Shuffle | Plain shuffle or the DJ's own order rules | yes | yes |  |
| Repeat all or one |  | yes | yes |  |
| Autoplay | When the queue ends, songs that fit go on by themselves | yes | yes |  |
| Fade between songs | Crossfade; albums stay gapless | yes | yes |  |
| Even out volume | Every song equally loud | yes | yes |  |
| Volume dial | A big dial, "to max" and back | yes | yes |  |
| Volume limit | Never louder than you set | no | yes | by design: a browser cannot see how loud the computer is |
| Equaliser | Bands and presets | yes | yes |  |
| Playback speed |  | yes | yes |  |
| Sleep timer | Minutes, end of song, end of album | yes | yes |  |
| Mini player | The bar under every page; on the computer also picture in picture | yes | yes |  |
| Player at the top | A chip at the top instead of the bar | yes | yes |  |
| Weak signal | Next songs come from the phone or in a smaller version when the signal is bad | no | yes | by design: for a phone on the move |
| Keys and headset buttons | Space, arrows, / and ? on a keyboard; play and pause on headphones | yes | yes |  |
| Streaming from the server | Original file when the device can play it, else made to fit | yes | yes |  |

## Now Playing

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Full player | Cover, controls, queue at the side | yes | yes |  |
| Lyrics | Line by line or word by word, tap a line to jump, move them earlier or later | yes | yes |  |
| Visualisers | Moving graphs of the song | yes | yes |  |
| Song info | Codec, bit rate, bit depth, where the file is from | yes | yes |  |
| Signal path | What happens to the sound between the file and your ears | yes | yes |  |
| Up next | See, move and remove what is coming, put a song on top, save it as a playlist | yes | yes |  |
| One or two columns | Swap sides or show one column | yes | yes |  |
| Look and feel | Cover styles, colours, animations | yes | yes |  |

## Home and suggestions

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Home | Quick picks, new picks, your mixes, recently added | yes | yes |  |
| The carousel | A ring of covers you turn | yes | yes |  |
| See all of a row |  | yes | yes |  |
| Made for you | New mixes every day from what you play | yes | yes |  |
| Playlist suggestions | Songs that fit this playlist | yes | yes |  |
| Learns from listening | Plays, skips and hearts from all your devices steer the picks | yes | yes |  |
| Less like this, never pick | Tell it what you do not want | yes | yes |  |
| Bring your listening | Your history from another music app | yes | yes |  |
| Rate a song | Stars | yes | yes |  |
| Liked songs | The heart, the same on every device | yes | yes |  |
| Recently played |  | yes | yes |  |
| Private session | What you play stays out of your history | yes | yes |  |

## Library

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Library page | Everything you have in one place | yes | yes |  |
| Artists |  | yes | yes |  |
| Albums |  | yes | yes |  |
| Songs |  | yes | yes |  |
| Genres |  | yes | yes |  |
| Song menu | Everything you can do with a song: hold it, or the three dots | yes | yes |  |
| Select many songs | Play, queue or add them all at once | yes | yes |  |
| Fix a wrong match | Find the right album on MusicBrainz, choose a cover | yes | yes |  |
| Covers filled in | Missing covers are found by themselves | yes | yes |  |
| Versions of one song | The same song in other files is shown once | yes | yes |  |
| Library kept up to date | New files appear without a reload | yes | yes |  |
| Finds the song again | A song whose file moved or was swapped plays from its other copy | no | yes | by design: the web always asks the server for the current file |
| Voice memos | From a connected iPod | no | yes | by design: they live on the iPod |

## Search and explore

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Search | Songs, artists, albums and playlists while you type; forgives typing mistakes | yes | yes |  |
| Music you do not have yet | Search also finds songs outside your library and plays or fetches them | yes | yes |  |
| Paste a link | A Spotify, YouTube, Tidal or other link in the search field opens that song or list | yes | yes |  |
| Explore | Filter by genre, codec, bit rate, bit depth, sample rate, first letter | yes | yes |  |
| Recent searches |  | yes | yes |  |
| What's this song? | Listens and names it, the screen edge glows; also hums, and on the phone in the background | yes | yes |  |

## Playlists

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Playlists | Make, rename, delete, change the order | yes | yes |  |
| Remove duplicates |  | yes | yes |  |
| Import a playlist | From a link (Spotify, Tidal, YouTube ...) or a file; missing songs are fetched | yes | yes |  |
| Follow the import | What is found, coming or failed | yes | yes |  |
| Charts | Top lists of a country as playlists, new every day | yes | partly | partly: the phone has the settings, the chart page itself is web only |
| Share inside the server | With one person or everyone | yes | yes |  |
| Share as a link | Song, album or playlist, with a picture | yes | yes |  |

## DJ

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| DJ between songs | Talks about the song that comes: styles, how often, volume, music under it | yes | yes |  |
| Ask the DJ | Type or say what you want to hear | yes | yes |  |
| The mic | Press and talk to the DJ | yes | yes |  |
| DJ helper | Ask how something works; it shows you or does it | yes | yes |  |
| DJ per place | On or off for phone, car, web and Windows apart | yes | yes |  |
| The DJ and this song | Say more, less or nothing about it | yes | yes |  |
| The DJ changes playlists | "Add this to my gym list" | yes | yes |  |
| Words of the DJ on screen |  | yes | yes |  |
| Names said right | Checks how artists and songs are pronounced | yes | yes | the check runs on the server for both |

## Radio and together

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Live radio | Real stations, with the song name; heart it; a song instead of the ad break; comes back by itself after a drop | yes | yes |  |
| Radio from a song or artist | An endless mix | yes | yes |  |
| Stations from your music | Everyone can tune in, vote to skip | yes | yes |  |
| Jam | Listen together, one queue | yes | yes |  |
| Together | Jams, live stations and invites in one place | yes | yes |  |
| Invites | Ask someone to join; they see it at once | yes | yes |  |

## Devices, car and widgets

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Devices | See what plays where, take it over or send it | yes | yes |  |
| Carry on | Go on where another device stopped | yes | yes |  |
| Remote control | Buttons for the device that plays | yes | yes |  |
| Car mode | Big buttons, graphs, works on its side | yes | yes |  |
| Android Auto | FLACie on the car's screen, with lyrics | no | yes | by design: the phone does this |
| Alexa | Ask a speaker for your music | yes | yes |  |
| The DJ in the car | Press the mic on the car's screen and say what to play | no | yes | by design: the phone does this |
| Google Assistant | "Hey Google, play ... on FLACie" | no | yes | by design: a phone thing |
| Icon shortcuts | Hold the app icon: Carry on, What's this?, Ask the DJ, Search, Liked songs | no | yes | by design: a phone thing |
| Windows app | FLACie in its own window | yes | no | by design: the phone has its own app |
| Home screen widget | Player, up next and DJ button; set its look | no | yes | by design: a phone thing |
| Quick settings tiles | Play, and What's this song? | no | yes | by design: a phone thing |
| iPod sync | Put songs on a real iPod, edit it, back it up | yes | yes | on the computer this is its own program (IpodSync), not the web page |
| Swipes | Swipe a song or the screen | no | yes | by design: a phone thing; the web has the three dots |

## Downloads and offline

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Offline music | Keep songs, albums and playlists on the phone | no | yes | the web saves files to the computer instead |
| Save the file | The song's own file to your computer | yes | yes |  |
| Fetch missing music | Asks the services set up on the server | yes | yes |  |
| Download log | What was fetched, from where, why not | yes | yes |  |
| Get Hi-Res | A better file of a song you have | yes | yes |  |
| Lossless upgrades | Old lossy songs replaced at night, a few a day | yes | no | by design: the server does it; set in Server admin |

## Extras

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Versions of a song | Slowed, sped up and more, made for you | yes | yes |  |
| Audio test | Left and right, tones, sweep, for headphones | yes | yes |  |
| Retro | Classic players: iPod, hi-fi, boombox, car, MiniDisc and the desk | yes | yes |  |

## Account, settings and server

| Feature | What it does | Web | Phone | Note |
|---|---|---|---|---|
| Finds your server | Jellyfin on the home network shows up by itself | no | yes | by design: a browser may not look around the network |
| Sign in | Jellyfin (also Quick Connect) or a network drive | yes | yes |  |
| More sources on the phone | Jellyfin, Plex, NAS straight from the phone | yes | yes |  |
| Account | Your numbers and connections | yes | yes |  |
| Settings follow you | The same settings on every device | yes | yes |  |
| Settings |  | yes | yes |  |
| Server admin | Downloads, storage, health, notifications, DJ voice | yes | yes | the phone opens the web page |
| Setup guide | First steps for a new server | yes | no | by design: a server is set up on the web |
| Hearts copied by mistake | Takes one account's hearts out of another | yes | no | by design: Server admin is on the web |
| Notifications | ntfy messages: imports, charts, storage | yes | no | by design: set in Server admin; they arrive in the ntfy app |
| Licences and privacy |  | yes | yes |  |
| Error pages | Say what is wrong and how to get back | yes | yes |  |
| Phone overview | Numbers about your music on the phone | no | yes | on the web this is the Account page |
| Health and upkeep | For the tools, not for people | yes | no | by design |

## On one side only, and not by design

- **Charts**: partly: the phone has the settings, the chart page itself is web only
- **Offline music**: phone only. the web saves files to the computer instead
- **Phone overview**: phone only. on the web this is the Account page
