#!/bin/bash
# One heavy job at a time on a Linux PC (the main PC has heavy.ps1):  squad/runner/heavy.sh <command ...>
# Asked who has it:  squad/runner/heavy.sh --who
# -o: a build node that stays behind after its build must not keep the turn; on 23 Dec two idle ones held it for 10 minutes while the PC did nothing.
lock="${SQUAD_HEAVY_LOCK:-/tmp/squad-heavy-$(id -u).lock}"
[ $# -gt 0 ] || { echo 'use: heavy.sh <command ...> | --who' >&2; exit 2; }
if [ "$1" = --who ]; then
  if flock -n -o "$lock" true; then echo free; else cat "$lock.who" 2>/dev/null || echo taken; fi; exit 0
fi
exec flock -o "$lock" env MSBUILDDISABLENODEREUSE=1 bash -c 'echo "since $(date +%H:%M): $(basename "$PWD"), $(basename "$2")" > "$1.who"; shift; exec "$@"' heavy "$lock" "$@"
