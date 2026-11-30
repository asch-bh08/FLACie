# Design audit (web)

Made by tests/web-smoke/design-audit.spec.ts (AUDIT=1) on 2026-11-30. The type hierarchy (design/tokens.json "type", PC px): display 64, title 34, section 26, item 15, body 15, meta 13, label 11, lyrics 22. Each off-scale size names the role it is nearest to.

## Font families in use (5; the design has 3: Instrument Serif, Archivo, DM Mono)
- **Inter** (NOT in the design): 26 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **Instrument Serif**: 24 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **Archivo**: 24 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **DM Mono**: 14 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **ui-monospace** (NOT in the design): 2 page views, e.g. PC 1440x900 /; phone 390x844 /

## Font sizes outside the scale (21 sizes)
- **14px → item (15px)**: 141 places, e.g. PC 1440x900 /: a.active "Home"; PC 1440x900 /: a "Search"; PC 1440x900 /: a "Library"
- **12.5px → meta (13px)**: 122 places, e.g. PC 1440x900 /: small "The Prodigy"; PC 1440x900 /: small "Brass Monkeys"; PC 1440x900 /: small "Yeah Yeah Yeahs"
- **24px → section (26px)**: 41 places, e.g. PC 1440x900 /search: h2.section "Recently added"; PC 1440x900 /search: i "songs"; PC 1440x900 /search: i "albums"
- **14px → body (15px)**: 35 places, e.g. phone 390x844 /: small "Chosen for you from what"; phone 390x844 /: small "In your library, not pla"; phone 390x844 /: small "More Classical"
- **10.5px → label (11px)**: 27 places, e.g. PC 1440x900 /search: span.badge "✦ Hi-Res"; PC 1440x900 /search: span.badge "MP3"; PC 1440x900 /search: span.badge "FLAC"
- **30px → title (34px)**: 24 places, e.g. PC 1440x900 /: span.wordmark "FLAC"; PC 1440x900 /: i "ie"; PC 1440x900 /: h2 "Welcome to"
- **11.5px → label (11px)**: 16 places, e.g. PC 1440x900 /: p.rail-label "More"; PC 1440x900 /search: p.rail-label "More"; PC 1440x900 /search?q=lab: p.rail-label "More"
- **10px → label (11px)**: 11 places, e.g. PC 1440x900 /: em.pick-q "FLAC"; PC 1440x900 /: em.pick-q "Hi-Res"; PC 1440x900 /search: span.badge "Jellyfin"
- **12px → meta (13px)**: 8 places, e.g. PC 1440x900 /search: span.dd-label "Sort"; PC 1440x900 /search: span.track-time "2:00"; PC 1440x900 /search?q=lab: span.track-time "2:00"
- **16px → item (15px)**: 7 places, e.g. PC 1440x900 /library: b "Favourites"; PC 1440x900 /library: b "Playlists"; PC 1440x900 /library: b "Artists"
- **13.5px → meta (13px)**: 6 places, e.g. PC 1440x900 /devices: p.dv-note "Nothing playing here. Us"; PC 1440x900 /devices: p.dv-note "Connecting to Jellyfin…"; PC 1440x900 /devices: p.dv-note "The last 24 hours on eac"
- **20px → lyrics (22px)**: 5 places, e.g. PC 1440x900 /: span.mood-name "Relax"; PC 1440x900 /: span.mood-name "Workout"; PC 1440x900 /: span.mood-name "Party"
- **14.5px → item (15px)**: 5 places, e.g. PC 1440x900 /settings: p.dj-note "Cloudflare isn't set up "; PC 1440x900 /settings: p "Signed in with"; PC 1440x900 /settings: b "tester"
- **18px → item (16px)**: 5 places, e.g. phone 390x844 /: span.mood-name "Relax"; phone 390x844 /: span.mood-name "Workout"; phone 390x844 /: span.mood-name "Party"
- **14.5px → body (15px)**: 5 places, e.g. phone 390x844 /settings: p.dj-note "Cloudflare isn't set up "; phone 390x844 /settings: p "Signed in with"; phone 390x844 /settings: b "tester"
- **46px → title (34px)**: 2 places, e.g. PC 1440x900 /search?q=lab: span.sr-hero-title "Lab"; PC 1440x900 /search?q=lab: i "1"
- **18.5px → item (15px)**: 2 places, e.g. PC 1440x900 /import: h2.imp-title "Paste a playlist link"; PC 1440x900 /import: h2.imp-title "Imports"
- **33.5px → display (34px)**: 2 places, e.g. phone 390x844 /: h1 "Put on"; phone 390x844 /: i "something"
- **31px → title (30px)**: 2 places, e.g. phone 390x844 /search?q=lab: span.sr-hero-title "Lab"; phone 390x844 /search?q=lab: i "1"
- **18.5px → lyrics (20px)**: 2 places, e.g. phone 390x844 /import: h2.imp-title "Paste a playlist link"; phone 390x844 /import: h2.imp-title "Imports"
- **40px → title (34px)**: 1 places, e.g. PC 1440x900 /car: b.car-title "Nothing playing"

## Icons drawn outside the one set (0 on 0 kinds of element)
