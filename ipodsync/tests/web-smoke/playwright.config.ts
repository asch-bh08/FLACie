import { defineConfig } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

// Starts a fake Jellyfin (mock-jellyfin.mjs) and FLACie Web pointed at it, then drives the real pages in Chromium.
// Needs the .NET 9 SDK. Run: npm ci && npx playwright install chromium && npm test
// The last spec trips the login throttle on purpose, so a second local run needs a fresh server (stop the dotnet process first).
// Only ever talks to the mock: global-setup.ts refuses to run unless the Jellyfin at MOCK_PORT answers GET /__mock with {"mock":true}
// (so a tunnel to a real server on that port, or a stray process, stops the run). There is no way to point this at a real Jellyfin.
// MOCK_PORT / WEB_PORT move both servers, so a second checkout can run its specs without reusing another run's servers (every spec follows them)
//
// LANES (3y2): spec files run side by side, each lane with its own mock, its own FLACie Web and its own data folder, so no spec sees another's plays or
// playlists. GitHub's machines have 4 cores and ran one browser: two lanes there, one elsewhere (SMOKE_LANES says otherwise). Playwright loads this file again in every worker with
// TEST_PARALLEL_INDEX set: the ports are moved to that lane's here, before its specs read them.
const LANES = Math.max(1, Number(process.env.SMOKE_LANES || (process.env.CI ? 2 : 1)));
const first = JSON.parse(process.env.SMOKE_FIRST ??= JSON.stringify({ MOCK_PORT: Number(process.env.MOCK_PORT || 8196), WEB_PORT: Number(process.env.WEB_PORT || 5290), FM_PORT: Number(process.env.FM_PORT || 8197), WHISPER_PORT: Number(process.env.WHISPER_PORT || 8201) }));
const lane = (n: number) => ({ mock: first.MOCK_PORT + 20 * n, web: first.WEB_PORT + 20 * n, fm: first.FM_PORT + 20 * n, whisper: first.WHISPER_PORT + 20 * n, data: n === 0 ? '.data-smoke' : `.data-smoke-${n}` });
const mine = lane(Number(process.env.TEST_PARALLEL_INDEX || 0));
if (process.env.TEST_PARALLEL_INDEX !== undefined)
  Object.assign(process.env, { MOCK_PORT: String(mine.mock), WEB_PORT: String(mine.web), FM_PORT: String(mine.fm), WHISPER_PORT: String(mine.whisper), SMOKE_DATA: mine.data });
else {
  process.env.SMOKE_LANES = String(LANES);   // for global-setup.ts
  // two stations made for one search (outside playlists are off here, so FLACie would make one): read as the server starts, so written before it (3v2-station-search)
  const songs = (from: number) => ['Brass Monkeys', 'Cobalt Sky'].flatMap((Artist) => ['Harbour', 'Lantern', 'Velvet', 'Orbit'].flatMap((w) => Array.from({ length: 60 }, (_, i) => ({ Title: `${w} ${i + from}`, Artist, DurationMs: 0 }))));
  const list = [{ Id: 'test-one', Name: 'Test Station One', Lists: 1, Songs: songs(1) }, { Id: 'test-two', Name: 'Test Station Two', Lists: 1, Songs: songs(2) }];
  for (let n = 0; n < LANES; n++) {
    const dir = path.join(__dirname, process.env.SMOKE_PUB || '.pub-smoke', lane(n).data); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'radio-stations.json'), JSON.stringify({ teststation: { At: new Date().toISOString(), List: list } }));
  }
}
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  // writes a few finished downloads of known ages into the test account's download log (see global-setup.ts)
  globalSetup: './global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: LANES,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['./all-failures-reporter.ts'], ['list']] : 'list',
  // PW_CHROMIUM: a Chromium already on the machine (a cloud session's /opt/pw-browsers/chromium) instead of the one 'playwright install' fetches
  // (the worker that opens the site with the last Home: only in its own test, 4l1-last-home; page.route does not see what goes through one)
  use: { baseURL: `http://127.0.0.1:${mine.web}`, serviceWorkers: 'block', trace: 'retain-on-failure', screenshot: 'only-on-failure', ...(process.env.PW_CHROMIUM ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } } : {}) },
  webServer: Array.from({ length: LANES }, (_, n) => lane(n)).flatMap(({ mock: MOCK, web: WEB, fm: FM, whisper: WHISPER, data: DATA }, n) => [
    {
      command: 'node mock-jellyfin.mjs',
      env: { PORT: String(MOCK) },
      url: `http://127.0.0.1:${MOCK}/System/Info/Public`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      // the published app, as it ships in the Docker image (static files are only served from a publish)
      // SMOKE_PREBUILT: .pub-smoke is already this code (GitHub builds it once for all its machines; check.mjs keeps it by the code's hash)
      command: (process.env.SMOKE_PREBUILT || n > 0 ? '' : 'dotnet publish ../../src/FLACie.Server -c Release -o .pub-smoke --nologo -v q && ') + `cd ${process.env.SMOKE_PUB || '.pub-smoke'} && dotnet FLACie.Server.dll`,
      env: {
        ASPNETCORE_URLS: `http://127.0.0.1:${WEB}`,
        ASPNETCORE_ENVIRONMENT: 'Production',
        FLACIE_JELLYFIN_URL: `http://127.0.0.1:${MOCK}`,
        // pinned too, so a value left in the shell can not send the server's own requests to another Jellyfin (global-setup.ts also checks the mock's /__mock marker)
        FLACIE_JELLYFIN_INTERNAL_URL: `http://127.0.0.1:${MOCK}`,
        FLACIE_DATA: DATA,
        // F23: no outside playlists (Spotify, Deezer) in the tests: only FLACie's own lists
        FLACIE_WEB_PLAYLISTS: 'off',
        // live radio asks the mock's stand-in of radio-browser.info, never the internet
        FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${MOCK}/__radio`,
        // lyrics made by ear and their timing ask Whisper here: a stand-in that only 1z-made-lyrics.spec.ts runs (elsewhere nothing answers: no lyrics made)
        FLACIE_WHISPER_URL: `http://127.0.0.1:${WHISPER}`,
        // the remix studio set up, with nothing listening at its helper's address: its menu, its sheet and its refusals (1z-remix-studio.spec.ts)
        FLACIE_REMIX_URL: 'http://127.0.0.1:8499', FLACIE_REMIX_KEY: 'test-remix-key', FLACIE_CLEANUP_ROOT: '/',
        // a fresh install has downloads off; the specs that look at download buttons, tags and imports need them on. 1z-downloads-switch.spec.ts has a
        // block for a server started with FLACIE_DOWNLOADS=off (run it on its own ports, as that spec's header says)
        FLACIE_DOWNLOADS: process.env.FLACIE_DOWNLOADS || 'on',
        // the public music catalogs and the lyrics (LRCLIB, NetEase) are asked at the stand-in inside 1i-download-tags.spec.ts (127.0.0.1:8197) instead of the
        // internet: refused outside that spec, so a song's words come from the mock at once. (LRCLIB was the real one until 24 Dec: its answer comes before
        // Jellyfin's, and each question may wait 12 s twice, so a slow LRCLIB left the lyrics empty past a test's 15 s in a lane that had not cached them yet)
        FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${FM}`,
        // naming a hummed song would use the remix studio's key: off, so nothing outside this machine is ever asked
        FLACIE_HUM_URL: 'off',
        // the cover cache only evicts when the disk is nearly full: a small test disk must not empty it in the middle of a run
        FLACIE_CACHE_MIN_FREE_MB: '1',
        FLACIE_CACHE_MIN_FREE_PERCENT: '0',
        // the specs sign in hundreds of times from one address in a run: every rate limit is 50 times its default here (the sign-in throttle itself is
        // not a rate limit and stays as it ships: 2-login.spec.ts trips it on purpose). Production defaults: docs/SELF-HOSTING.md, Rate limits.
        FLACIE_RATE_SCALE: '50',
      },
      url: `http://127.0.0.1:${WEB}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
  ]),
});
