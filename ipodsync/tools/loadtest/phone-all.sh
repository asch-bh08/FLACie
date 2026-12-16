#!/usr/bin/env bash
# Every phone test on the emulator, one after another, one line each (owner, 16 Dec, 1q8: "does the mobile get the same level of testing as web").
#   bash ipodsync/tools/loadtest/phone-all.sh <apk> [name ...]      names: smoke motion dj ... (none = all)
# Each gets a fresh emulator and a made-up library. Prints "ok/FAIL name  <its own summary>", the checks that failed, and a last line "phone-all: ...".
# Full output of each: C:\wt\android-shots\all-<name>-fast\driver.out.txt. Through heavy.ps1, so it never shares the PC with another emulator run.
here="$(cd "$(dirname "$0")" && pwd -W)"; apk="$(cygpath -w "$1")"; shift
[ -f "$apk" ] || { echo "phone-all: no APK at $apk"; exit 2; }
names=("$@"); [ ${#names[@]} = 0 ] && names=(smoke motion offline radio playlists search link-search dj recognise lyrics-look dock dial look nocut devices weak car)
good=0; bad=()
for n in "${names[@]}"; do
  extra=""; [ "$n" = motion ] && extra="-Motion"
  out="/c/wt/android-shots/all-$n-fast/driver.out.txt"; rm -f "$out"; t=$(date +%s)
  timeout 1200 powershell -NoProfile -ExecutionPolicy Bypass -File 'C:\FLACie-handoff\heavy.ps1' -Dir "$(cygpath -w "$here")" \
    -Cmd "powershell -NoProfile -ExecutionPolicy Bypass -File run-android.ps1 -Apk $apk -Label all-$n $extra -Driver $n-android.mjs -Port 8297" > "/tmp/phone-all-$n.log" 2>&1
  code=$(grep -aoE 'driver exit code -?[0-9]+' "/tmp/phone-all-$n.log" | tail -1 | grep -oE '[0-9-]+$')
  sum=$(tr -d '\0' < "$out" 2>/dev/null | grep -aE '[0-9]+ passed, [0-9]+ failed' | tail -1 | cut -c1-120)
  if [ "$code" = 0 ] && ! grep -qE ' [1-9][0-9]* failed' <<< "$sum"; then good=$((good+1)); echo "ok   $n  ${sum:-no count}  $(( $(date +%s)-t )) s"
  else bad+=("$n"); echo "FAIL $n  ${sum:-no result (exit ${code:-none})}  $(( $(date +%s)-t )) s"; tr -d '\0' < "$out" 2>/dev/null | grep -aE '^\W*(FAIL|✗|not ok)|"pass": ?false|Error:' | head -6 | cut -c1-220; fi
done
echo "phone-all: $good of ${#names[@]} passed${bad:+, failed: ${bad[*]}}"
[ ${#bad[@]} = 0 ]
