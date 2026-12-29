import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from '../../tools/loadtest/radio-lab.mjs';

const PUB = path.join(__dirname, process.env.SMOKE_PUB || '.pub-smoke');   // (check.mjs builds into a second folder when the first is held)
async function up(url: string) { for (let i = 0; i < 300; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + url); }

/** A mock library and a FLACie of a test's own: what the tests before it left (songs played, searches, albums filled up) is not there. [mockEnv]: the mock's switches; [env]: the server's; [plant]: files in its data folder before it starts. */
export async function ownServer(mockEnv: Record<string, string> = {}, { env = {}, plant = {} }: { env?: Record<string, string>; plant?: Record<string, unknown> } = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-own-')), on: ChildProcess[] = [];
  const stop = async () => { for (const p of on.splice(0)) { const gone = new Promise((r) => p.once('exit', r)); p.kill('SIGKILL'); await gone; } fs.rmSync(data, { recursive: true, force: true }); };
  try {
    const mock = await freePort(), web = await freePort(), JF = `http://127.0.0.1:${mock}`, base = `http://127.0.0.1:${web}`;
    on.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: __dirname, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(mock), ...mockEnv } }));
    await up(JF + '/__mock');
    for (const [f, v] of Object.entries(plant)) fs.writeFileSync(path.join(data, f), JSON.stringify(v));
    let server!: ChildProcess;
    const serve = async (app: string) => {
      server = spawn('dotnet', ['FLACie.Server.dll'], { cwd: app, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: JF, FLACIE_JELLYFIN_INTERNAL_URL: JF,
        FLACIE_CATALOG_REDIRECT: JF, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', ...env } });
      on.push(server); await up(base + '/healthz');
    };
    /** FLACie is killed and started again on the same address and saved data; [app]: from another folder, as an update's new install. */
    const restart = async (app = PUB) => { const gone = new Promise((r) => server.once('exit', r)); server.kill('SIGKILL'); await gone; on.splice(on.indexOf(server), 1); await serve(app); };
    await serve(PUB);
    return { mock: JF, base, app: PUB, restart, stop };
  } catch (e) { await stop(); throw e; }
}
