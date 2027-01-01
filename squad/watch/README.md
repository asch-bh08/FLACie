# Watch

Tells a phone when the home server, the music server or the web app is down, or a disk freezes, turns read-only, fills up, gives errors or reports itself failing. `watch.mjs` runs on another machine; `disks.mjs`, if wanted, on the server itself. Each is one file, plain Node, no packages.

**Why it is here and not on the server.** Watchers that live on the machine they watch go silent with it, and so does a notification server there. So this runs on another machine and has a second sender that does not need the first. And because a watcher can die too, a second one may watch it (`pair`), and a service outside the house may miss its sign of life (`beat`).

1. Copy `config.example.json` outside the repo, fill it in, `chmod 600`. `send` is tried from the top: the first that takes the message wins, and what nobody took is kept and sent later.
2. `node watch.mjs config.json --once` looks once and prints it; nothing is sent. `--say` sends one quiet test message through **every** sender, so that the spare one is seen working before it is needed.
3. `watch.service` is a systemd user service: copy it to `~/.config/systemd/user/`, adjust the paths, `systemctl --user enable --now flacie-watch`.

**The checks.** `url` (any answer under 500; `status` and `word` make it stricter), `tcp` (host:port), and `disk: true` for the web app's `/healthz/disk`, which really writes a small file, and `heard: true` for its `/healthz/heard` (stations that go silent again and again, playlists gone that nobody deleted). `disks: true` for `disks.mjs`, below. `needs`: quiet while that one is down. `afterMin`: minutes of trouble before it is told (2; more for something that restarts often), so one missed look says nothing. `calmMin`: minutes it must be well before it is over (1), so one lucky answer ends nothing.
`self: true` marks checks on the internet itself: when all of those fail, this machine is the one that is cut off and nobody else is blamed.

**The senders.** `on`: the name of the check for the machine a sender lives on. While anything there is in trouble, the senders elsewhere go first: a sender on a failing machine may take a message and never pass it on. At least one needs no `on`; the watcher says so at its start if there is none.
`dns`: the address of a public name server, for a sender elsewhere. Without it the sender's name is looked up as this machine is set up to do, and if that leads to the server that is down, no message gets out.

**Two watchers.** Each has `listen` (its own private address and port) and `pair`: the other one's `name`, `url` and the `token` they share; one of them also has `"spare": true`. Both have the same `checks`, by name, and the same `send`.

- The first one tells; the spare looks along in silence. When the first has been silent, stuck, without internet or unable to send for 3 minutes (`afterMin` in `pair`), the spare says so and tells everything from then on.
- It knows what was told already, so nothing is said twice and an end is not missed. When the first one is well again it takes the list back.
- The first one says when the spare has been silent for 10 minutes.
- If the two cannot reach each other at all while both have internet, both tell: twice is better than never.
- `needs` in `pair`: the name of the check for the machine the other one runs on, if that is a watched one.

**The sign of life.** `beat`: `{ "url": …, "everyMin": 5 }`, an address at a service outside the house that tells when it is *not* asked for a while (Healthchecks.io is one). It is the only thing that can tell when the power or the internet of the whole house is gone. Nothing but the bare request is sent, and none while the messages are not taken.

## The disks

`/healthz/disk` only knows the one disk the web app writes to. `disks.mjs` looks at all of them, on the machine they are in (a virtual server does not see the real disks' health score, so there it runs on the host too). It only reads, sends nothing, and answers the watcher's question.

| Told | Found by | Over when |
| --- | --- | --- |
| frozen, very slow | one 4 KB read straight from the disk (20 s limit, 5 s is slow) | quiet for 10 minutes (`calmMin`) |
| read-only, gone | the file system's own state, also ext4's `emergency_ro` | the same |
| errors | the kernel's messages of the last hour (`errorMinutes`) that name this disk | an hour without, then 10 minutes |
| almost full | under `minFreeGB` (10, at most a tenth of the disk) or under 2% of the files left | a fifth more than that is free |
| wearing out | the disk's own health score, each half hour: failing, a value below its limit, or `badSectors` (10) unreadable places | the score is good again |

- One message per disk and matter, one when it is over, a reminder a day. A disk that comes and goes is one trouble. What cannot be told (asleep, no health score) never raises or ends an alarm; `--once` shows it as "unknown", so look there after installing.
- Every command has a time limit, and one that hangs in a frozen disk is left behind and not started again. If the system disk freezes so hard that no program can start, `disks.mjs` stops answering or gets old, and the watcher tells that.
- Per disk: `name`, `mount` and/or `device` (`/dev/disk/by-id/…`; without it the mount's own), `sleeps: true` for a disk that may spin down (no test read, which would keep it awake), `smart: true` or another device path, `smartArgs` (such as `["-d", "sat"]`).

### To install the disk look (changes the server: only after the owner's OK)

On the server, and on the host of a virtual server, as root. Needs Node 18 or newer; `smartmontools` where `smart` is on.

1. Put `disks.mjs` in `/opt/flacie-disks/`, and `disks.example.json` beside it as `config.json`, filled in, `chmod 600`. `listen` is the machine's private address, never `0.0.0.0`, and the port is not opened to the internet. The token is a new long random one.
2. `node /opt/flacie-disks/disks.mjs /opt/flacie-disks/config.json --once`: every disk says `ok`, and `health ok` where `smart` is on. Anything "unknown" is sorted out first.
3. `disks.service` to `/etc/systemd/system/flacie-disks.service`, then `systemctl daemon-reload && systemctl enable --now flacie-disks`.

On the watching machine:

4. Keep the old `watch.mjs` and config beside it, put in the new `watch.mjs`, and add to the config the `disks` check (one per machine, with its token), `on` for the server's own sender, and a sender that is elsewhere, with a long random topic the phone follows too.
5. `node watch.mjs config.json --once`: all fine. Then `--say`: **each** sender's message is seen on the phone.
6. `systemctl --user restart flacie-watch`.

A safe proof: set one disk's `minFreeGB` above what is free (it is capped at a tenth of the disk, so take a disk fuller than that) or stop `flacie-disks` for seven minutes; one message comes, and one after it is put back.
To undo: `systemctl disable --now flacie-disks`, delete `/opt/flacie-disks` and the service file, put the old `watch.mjs` and config back, restart the watcher. Nothing else was touched.

## To install the spare watcher and the sign of life (only after the owner's OK)

The spare belongs on a machine that is always on and is not the first watcher's. Best is a third one; on the home server it still notices that the first watcher died.

1. On the first watcher's machine: keep the old `watch.mjs` and config beside it, put in the new `watch.mjs`, and add to the config
   `"listen": "FIRST-PRIVATE-ADDRESS:PORT"`, `"pair": { "name": "The spare watcher", "url": "http://SPARE-PRIVATE-ADDRESS:PORT/", "token": "LONG-RANDOM-TOKEN" }` and `"dns": "PUBLIC-NAME-SERVER"` at the sender elsewhere.
2. On the spare's machine (Node 18 or newer): `watch.mjs`, and a copy of that config, `chmod 600`, with its own `listen` and
   `"pair": { "name": "The first watcher", "url": "http://FIRST-PRIVATE-ADDRESS:PORT/", "token": "THE-SAME-TOKEN", "spare": true }`. The ports are open to each other only, never to the internet.
3. On the spare: `node watch.mjs config.json --say`: **each** sender's message is seen on the phone. Then `watch.service` as above, and `loginctl enable-linger USER`, so that it also runs when nobody is signed in.
4. On the first: `systemctl --user restart flacie-watch`. Then on both `node watch.mjs config.json --once`: everything fine, the other watcher too.
5. If wanted: make a check at the service outside (period 5 minutes, grace 10), let it alert the phone, and put its address in `beat` of both watchers: then it speaks only when neither is left to do so.

A safe proof: `systemctl --user stop flacie-watch` on the first. Within five minutes "The first watcher is silent" comes, once; after `start`, "is watching again". Nothing of the home server is touched.
To undo: `systemctl --user disable --now flacie-watch` on the spare and delete its folder; on the first, put the old `watch.mjs` and config back and restart.

## Tests

`node --test squad/watch/test/*.test.mjs`: a pretend server, pretend senders and a pretend clock, a few seconds. `test/real-disk.mjs` runs on GitHub's machines only (`disk-alerts.yml`, push to `disks/…`): a throwaway Linux disk is really filled, frozen and broken, about 15 minutes.
