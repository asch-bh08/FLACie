# squad/shots: pictures without a screen

Both print the file path and size only; open the picture only when you need to see it. Exit 3 = this computer can't do it (the line says what to do).

- Web (Windows or Linux): `node squad/shots/web-shot.mjs --page /albums --size phone|desktop --out a.jpg [--build] [--full]`
  This worktree's FLACie Web against the mock library, on its own free ports, with a build and data folder per account (`SQUAD_ACCOUNT`) in `.run/`.
  After changing code add `--build`. It needs .NET, and Playwright's Chromium (`npm ci && npx playwright install chromium` in ipodsync/tests/web-smoke;
  a worktree without its own uses the main checkout's).
- Phone (the Windows PC only): `node squad/shots/phone-shot.mjs --page home|songs|albums|album|artists|artist|liked|library|search|settings|playing --out a.jpg [--apk app.apk]`
  Every cover is a drawn album cover (`ipodsync/tools/loadtest/covers.mjs`), and the picture waits until the app says the page wears its cover's colours.
  Boots the emulator through `heavy.ps1` (`SQUAD_HEAVY`), so it waits its turn; uses this worktree's newest APK. Elsewhere ask the hub (`shot`, kind phone).
