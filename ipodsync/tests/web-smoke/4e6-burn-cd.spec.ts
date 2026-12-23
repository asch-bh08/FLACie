import { test, expect, request as pwRequest, APIRequestContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// Songs on an audio CD (4e6, 23 Dec): the plan the web and the phone share, and the files a burning program opens.
const TOKEN = { 'X-Emby-Token': 'mock-token' };
let web: APIRequestContext;
test.beforeAll(async ({ baseURL }) => {
  web = await pwRequest.newContext({ baseURL, extraHTTPHeaders: TOKEN });
  await expect(async () => expect((await (await web.get('/api/account')).json()).songs).toBeGreaterThan(0)).toPass({ timeout: 30_000 });
});
test.afterAll(async () => { await web.dispose(); });

type Plan = { name: string; left: number; fitsMs: number; discs: { ms: number; link: string; songs: { path: string; title: string; artist: string; year: number; durationMs: number }[] }[] };
const plan = async (q: string) => { const r = await web.get('/api/cd/plan?' + q); expect(r.status()).toBe(200); return await r.json() as Plan; };

test('favourites of some years: only those years, no more than fits, and a song left out makes room', async () => {
  const all = await plan('discs=1'); expect(all.name).toBe('Favourites'); const songs = all.discs.flatMap((d) => d.songs); expect(songs.length).toBeGreaterThan(0);
  for (const d of all.discs) expect(d.ms).toBeLessThanOrEqual(d.songs.length ? all.fitsMs : 0);
  const years = songs.map((x) => x.year), y = years[0], one = await plan(`from=${y}&to=${y}`);
  expect(one.discs.flatMap((d) => d.songs).every((x) => x.year === y)).toBe(true); expect(one.name).toBe(`${y} favourites`);
  const without = await plan('discs=1&without=' + encodeURIComponent(songs[0].path)); expect(without.discs.flatMap((d) => d.songs).map((x) => x.path)).not.toContain(songs[0].path);
  expect((await plan('from=1901&to=1902')).discs).toEqual([]);
  expect((await web.get('/api/cd/plan?playlist=nope')).status()).toBe(404);
});

test('a disc comes as WAV files a CD takes, a cue sheet with every song and how to burn it', async () => {
  test.setTimeout(120_000);
  const p = await plan('discs=1'), d = p.discs[0]; const r = await web.get(d.link, { timeout: 90_000 }); expect(r.status()).toBe(200); expect(r.headers()['content-disposition']).toContain('.zip');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-')); fs.writeFileSync(path.join(dir, 'cd.zip'), await r.body());
  try {
    execFileSync('python3', ['-I', '-c', 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', path.join(dir, 'cd.zip'), path.join(dir, 'out')]);
    const files = fs.readdirSync(path.join(dir, 'out')), wavs = files.filter((f) => f.endsWith('.wav')).sort(); expect(files).not.toContain('Not on the disc.txt');
    expect(wavs.length).toBe(d.songs.length); expect(files).toContain('How to burn this.txt');
    for (const f of wavs) { const b = fs.readFileSync(path.join(dir, 'out', f)); expect([b.readUInt16LE(22), b.readUInt32LE(24), b.readUInt16LE(34)], f).toEqual([2, 44100, 16]); }
    const cue = fs.readFileSync(path.join(dir, 'out', files.find((f) => f.endsWith('.cue'))!), 'utf8'); for (const f of wavs) expect(cue).toContain(`FILE "${f}" WAVE`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('somebody else’s link, or a made-up one, gives nothing', async () => { expect((await web.get('/api/cd/0123456789abcdef')).status()).toBe(404); });
