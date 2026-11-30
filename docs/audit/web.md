# Design audit (web)

Made by tests/web-smoke/design-audit.spec.ts (AUDIT=1) on 2026-11-30. The type hierarchy (design/tokens.json "type", PC px): display 64, title 34, section 26, item 15, body 15, meta 13, label 11, lyrics 22. Each off-scale size names the role it is nearest to.

## Font families in use (4; the design has 3: Instrument Serif, Archivo, DM Mono)
- **Archivo**: 26 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **Instrument Serif**: 24 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **DM Mono**: 21 page views, e.g. PC 1440x900 /; PC 1440x900 /search
- **ui-monospace** (NOT in the design): 2 page views, e.g. PC 1440x900 /; phone 390x844 /

## Font sizes outside the scale (18 sizes)
- **12.5px → meta (13px)**: 68 places, e.g. PC 1440x900 /: small "The Prodigy"; PC 1440x900 /: small "Brass Monkeys"; PC 1440x900 /: small "Yeah Yeah Yeahs"
- **24px → section (26px)**: 41 places, e.g. PC 1440x900 /search: h2.section "Recently added"; PC 1440x900 /search: i "songs"; PC 1440x900 /search: i "albums"
- **14px → body (15px)**: 28 places, e.g. phone 390x844 /: small "Chosen for you from what"; phone 390x844 /: small "In your library, not pla"; phone 390x844 /: small "More Classical"
- **14px → item (15px)**: 26 places, e.g. PC 1440x900 /: small "Chosen for you from what"; PC 1440x900 /: small "In your library, not pla"; PC 1440x900 /: small "More Classical"
- **30px → title (34px)**: 24 places, e.g. PC 1440x900 /: span.wordmark "FLAC"; PC 1440x900 /: i "ie"; PC 1440x900 /: h2 "Welcome to"
- **10.5px → label (11px)**: 15 places, e.g. PC 1440x900 /search: span.badge "✦ Hi-Res"; PC 1440x900 /search: span.badge "MP3"; PC 1440x900 /search: span.badge "FLAC"
- **20px → lyrics (22px)**: 5 places, e.g. PC 1440x900 /: span.mood-name "Relax"; PC 1440x900 /: span.mood-name "Workout"; PC 1440x900 /: span.mood-name "Party"
- **10px → label (11px)**: 5 places, e.g. PC 1440x900 /search: span.badge "Jellyfin"; PC 1440x900 /search?q=lab: span.badge "24"; PC 1440x900 /search?q=lab: span.badge "Jellyfin"
- **14.5px → item (15px)**: 5 places, e.g. PC 1440x900 /settings: p.dj-note "Cloudflare isn't set up "; PC 1440x900 /settings: p "Signed in with"; PC 1440x900 /settings: b "tester"
- **18px → item (16px)**: 5 places, e.g. phone 390x844 /: span.mood-name "Relax"; phone 390x844 /: span.mood-name "Workout"; phone 390x844 /: span.mood-name "Party"
- **14.5px → body (15px)**: 5 places, e.g. phone 390x844 /settings: p.dj-note "Cloudflare isn't set up "; phone 390x844 /settings: p "Signed in with"; phone 390x844 /settings: b "tester"
- **46px → title (34px)**: 2 places, e.g. PC 1440x900 /search?q=lab: span.sr-hero-title "Lab"; PC 1440x900 /search?q=lab: i "1"
- **18.5px → item (15px)**: 2 places, e.g. PC 1440x900 /import: h2.imp-title "Paste a playlist link"; PC 1440x900 /import: h2.imp-title "Imports"
- **33.5px → display (34px)**: 2 places, e.g. phone 390x844 /: h1 "Put on"; phone 390x844 /: i "something"
- **31px → title (30px)**: 2 places, e.g. phone 390x844 /search?q=lab: span.sr-hero-title "Lab"; phone 390x844 /search?q=lab: i "1"
- **18.5px → lyrics (20px)**: 2 places, e.g. phone 390x844 /import: h2.imp-title "Paste a playlist link"; phone 390x844 /import: h2.imp-title "Imports"
- **16px → item (15px)**: 1 places, e.g. PC 1440x900 /devices: b.dv-name "Chrome on Windows"
- **40px → title (34px)**: 1 places, e.g. PC 1440x900 /car: b.car-title "Nothing playing"

## The elements behind each off-scale size (what to move onto the role)
- **24px → section**: h2.section, i, h1.frame-title, h2.k-section, h2.dv-h, h2, p.frame-title
- **14px → body**: small, span.dd-val, span, a, span.sr-hero-sub, p.hint, span.hint
- **30px → title**: span.wordmark, i, h2, h1.sr-only, h1.k-title
- **14px → item**: small, span.dd-val, span, p.hint, span.hint
- **14.5px → item**: p.dj-note, p, b, span
- **14.5px → body**: p.dj-note, p, b, span
- **10.5px → label**: span.badge, h3
- **46px → title**: span.sr-hero-title, i
- **33.5px → display**: h1, i
- **31px → title**: span.sr-hero-title, i
- **12.5px → meta**: small
- **20px → lyrics**: span.mood-name
- **10px → label**: span.badge
- **16px → item**: b.dv-name
- **18.5px → item**: h2.imp-title
- **40px → title**: b.car-title
- **18px → item**: span.mood-name
- **18.5px → lyrics**: h2.imp-title

## Icons drawn outside the one set (0 on 0 kinds of element)
