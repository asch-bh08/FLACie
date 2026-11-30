# Design audit (web)

Made by tests/web-smoke/design-audit.spec.ts (AUDIT=1) on 2026-11-30. The type scale: 30, 24, 16, 14, 11 px (design/tokens.json).

## Font families in use (5; the scale has 3: Instrument Serif, Archivo, DM Mono)
- **Inter**: 26 page views
- **Instrument Serif**: 24 page views
- **Archivo**: 24 page views
- **DM Mono**: 14 page views
- **ui-monospace**: 2 page views

## Font sizes outside the scale (20 sizes)
- **15px**: 490 places, e.g. PC 1440x900 /: span.avatar "T"; PC 1440x900 /: button.btn "Shuffle all"; PC 1440x900 /: b "Home"
- **12.5px**: 122 places, e.g. PC 1440x900 /: small "The Prodigy"; PC 1440x900 /: small "Brass Monkeys"; PC 1440x900 /: small "Yeah Yeah Yeahs"
- **10.5px**: 27 places, e.g. PC 1440x900 /search: span.badge "✦ Hi-Res"; PC 1440x900 /search: span.badge "MP3"; PC 1440x900 /search: span.badge "FLAC"
- **13px**: 20 places, e.g. PC 1440x900 /: kbd "?"; PC 1440x900 /: span "Aurora Vale"; PC 1440x900 /search: span.track-sub "Hires Lab"
- **26px**: 18 places, e.g. phone 390x844 /: h2 "Quick"; phone 390x844 /: i "picks"; phone 390x844 /: h2 "Browse by"
- **11.5px**: 16 places, e.g. PC 1440x900 /: p.rail-label "More"; PC 1440x900 /search: p.rail-label "More"; PC 1440x900 /search?q=lab: p.rail-label "More"
- **34px**: 16 places, e.g. PC 1440x900 /: h2 "Quick"; PC 1440x900 /: i "picks"; PC 1440x900 /: h2 "Browse by"
- **10px**: 11 places, e.g. PC 1440x900 /: em.pick-q "FLAC"; PC 1440x900 /: em.pick-q "Hi-Res"; PC 1440x900 /search: span.badge "Jellyfin"
- **14.5px**: 10 places, e.g. PC 1440x900 /settings: p.dj-note "Cloudflare isn't set up "; PC 1440x900 /settings: p "Signed in with"; PC 1440x900 /settings: b "tester"
- **12px**: 8 places, e.g. PC 1440x900 /search: span.dd-label "Sort"; PC 1440x900 /search: span.track-time "2:00"; PC 1440x900 /search?q=lab: span.track-time "2:00"
- **13.5px**: 6 places, e.g. PC 1440x900 /devices: p.dv-note "Nothing playing here. Us"; PC 1440x900 /devices: p.dv-note "Connecting to Jellyfin…"; PC 1440x900 /devices: p.dv-note "The last 24 hours on eac"
- **20px**: 5 places, e.g. PC 1440x900 /: span.mood-name "Relax"; PC 1440x900 /: span.mood-name "Workout"; PC 1440x900 /: span.mood-name "Party"
- **18px**: 5 places, e.g. phone 390x844 /: span.mood-name "Relax"; phone 390x844 /: span.mood-name "Workout"; phone 390x844 /: span.mood-name "Party"
- **18.5px**: 4 places, e.g. PC 1440x900 /import: h2.imp-title "Paste a playlist link"; PC 1440x900 /import: h2.imp-title "Imports"; phone 390x844 /import: h2.imp-title "Paste a playlist link"
- **64px**: 2 places, e.g. PC 1440x900 /: h1 "Put on"; PC 1440x900 /: i "something"
- **46px**: 2 places, e.g. PC 1440x900 /search?q=lab: span.sr-hero-title "Lab"; PC 1440x900 /search?q=lab: i "1"
- **22px**: 2 places, e.g. PC 1440x900 /car: span.car-artist "Pick something on Home"; phone 390x844 /car: b.car-title "Nothing playing"
- **33.5px**: 2 places, e.g. phone 390x844 /: h1 "Put on"; phone 390x844 /: i "something"
- **31px**: 2 places, e.g. phone 390x844 /search?q=lab: span.sr-hero-title "Lab"; phone 390x844 /search?q=lab: i "1"
- **40px**: 1 places, e.g. PC 1440x900 /car: b.car-title "Nothing playing"

## Icons drawn outside the one set (0 on 0 kinds of element)
