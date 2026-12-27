import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

const PUB = path.join(__dirname, '.pub-smoke');
async function up(url: string) { for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + url); }

/** A mock library and a FLACie of a test's own: what the tests before it left (songs played, searches, albums filled up) is not there. [mockEnv]: the mock's switches. */
export async function ownServer(mockEnv: Record<string, string> = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-own-')), on: ChildProcess[] = [];
  const stop = async () => { for (const p of on.splice(0)) { const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone; } fs.rmSync(data, { recursive: true, force: true }); };
  try {
    const mock = await freePort(), web = await freePort(), JF = `http://127.0.0.1:${mock}`, base = `http://127.0.0.1:${web}`;
    on.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: __dirname, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(mock), ...mockEnv } }));
    await up(JF + '/__mock');
    on.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: PUB, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: JF, FLACIE_JELLYFIN_INTERNAL_URL: JF,
      FLACIE_CATALOG_REDIRECT: JF, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' } }));
    await up(base + '/healthz');
    return { mock: JF, base, stop };
  } catch (e) { await stop(); throw e; }
}
