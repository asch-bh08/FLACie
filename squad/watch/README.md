# Watch

Tells a phone when the home server, the music server or the web app is down, or its disk freezes, turns read-only or fills up. One file, plain Node 20, no packages.

**Why it is here and not on the server.** Watchers that live on the machine they watch go silent with it, and so does a notification server there. So this runs on another machine and has a second sender that does not need the first.

1. Copy `config.example.json` outside the repo, fill it in, `chmod 600`. `send` is tried from the top: the first that takes the message wins, and what nobody took is kept and sent later.
2. `node watch.mjs config.json --once` looks once and prints it; nothing is sent.
3. `watch.service` is a systemd user service: copy it to `~/.config/systemd/user/`, adjust the paths, `systemctl --user enable --now flacie-watch`.

**The checks.** `url` (any answer under 500; `status` and `word` make it stricter), `tcp` (host:port), and `disk: true` for the web app's `/healthz/disk`, which really writes a small file, and `heard: true` for its `/healthz/heard` (stations that go silent again and again, playlists gone that nobody deleted). `needs`: quiet while that one is down. `afterMin`: minutes of trouble before it is told (2; more for something that restarts often).
`self: true` marks checks on the internet itself: when all of those fail, this machine is the one that is cut off and nobody else is blamed.

Tests with a pretend server and pretend senders: `node --test squad/watch/test/*.test.mjs`.
