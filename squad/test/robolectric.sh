#!/usr/bin/env bash
# The Android image the phone's unit tests draw on, fetched before they start (24 Dec). Robolectric gets it itself in the middle of a test, once and without
# trying again: Maven's server said "429, too many requests" and ten tests were red with nothing wrong in the app. Here: tried again, a second source, checked.
#   bash squad/test/robolectric.sh [<maven folder>]     (default ~/.m2/repository). The version is Robolectric 4.13's own for sdk 34.
set -euo pipefail
v=14-robolectric-10818077-i6; n=android-all-instrumented; p=org/robolectric/$n/$v; dir="${1:-$HOME/.m2/repository}/$p"; f=$n-$v
sources=(https://repo1.maven.org/maven2 https://maven-central.storage-download.googleapis.com/maven2)
good() { [ -s "$dir/$f.$1" ] && [ -s "$dir/$f.$1.sha512" ] && [ "$(sha512sum < "$dir/$f.$1" | cut -c1-128)" = "$(cut -c1-128 "$dir/$f.$1.sha512")" ]; }
mkdir -p "$dir"
for x in pom jar; do
  for try in 1 2 3; do
    for s in "${sources[@]}"; do
      good $x && break 2
      # (curl waits by itself when told 429 or 5xx, and as long as the server asks)
      curl -fsSL --retry 3 --retry-max-time 90 --connect-timeout 15 -o "$dir/$f.$x.sha512" "$s/$p/$f.$x.sha512" && curl -fsSL --retry 3 --retry-max-time 180 --connect-timeout 15 -o "$dir/$f.$x" "$s/$p/$f.$x" || echo "not from $s (try $try)"
    done
  done
  good $x || { echo "could not fetch $f.$x"; exit 1; }
done
echo "ready: $f ($(du -m "$dir/$f.jar" | cut -f1) MB)"
