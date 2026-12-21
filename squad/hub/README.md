# Hub

One small web service to watch and control the Claude accounts that work on the app. Plain Node 20, no packages, no build step, no model calls.
How it talks to the PCs: `../CONTRACT.md`.

    SQUAD_HUB_CONFIG=/etc/squad-hub/config.json node server.mjs     # run
    node --test                                                      # tests (fake Jellyfin, fake PCs)

**Set up**
1. Copy `config.example.json` outside the repo and fill it in. `publicUrl` must be the exact address people open: other origins are refused.
2. A token for each PC: `node -e "const c=require('crypto'),t=c.randomBytes(32).toString('base64url');console.log(t,c.createHash('sha256').update(t).digest('hex'))"`.
   The first part goes in that PC's runner config, the second in `hostTokenHashes`.
3. `hub.service` is a systemd template. The service listens on 127.0.0.1 only; put `tailscale serve` in front of it at `/hub`.
4. Open it on a device with Tailscale on and sign in: the first time it shows the code to add to an authenticator app.

**Who can do what.** Tailscale + signed in: everything. Public side + signed in: read only, no screenshots. The server decides, from the headers
`tailscale serve` adds (`Tailscale-User-Login`) and Funnel marks (`Tailscale-Funnel-Request`). So never put another proxy in front that passes those
headers through, and never bind it to anything but 127.0.0.1.

**Lost the authenticator?** Stop the service, remove that user under `users` in `<dataDir>/auth.json`, start it, sign in with Tailscale on.

**Files:** `server.mjs` routes and permissions, `lib/auth.mjs` sign-in, `lib/squad.mjs` handover and watchdog rules, `public/` the page.
Data (`auth.json`, `squad.json`, `shots/`) is private: `auth.json` holds the authenticator secret.

Icons: Lucide (ISC licence).
