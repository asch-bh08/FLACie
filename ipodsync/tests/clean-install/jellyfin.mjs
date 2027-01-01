// A new Jellyfin taken through its own first-start steps (the calls its wizard makes): one user, one music library. Ends when the songs are in.
const JF = `http://${process.env.LAN}:8096`, pass = process.env.JF_PASSWORD;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let token = '';
async function jf(method, path, body) {
  const r = await fetch(JF + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `MediaBrowser Client="clean-install", Device="ci", DeviceId="ci", Version="1"${token ? `, Token="${token}"` : ''}` }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${r.status}`);
  const t = await r.text(); try { return JSON.parse(t); } catch { return t; }
}
async function until(what, f, tries = 90) {
  for (let i = 0; i < tries; i++) { try { const v = await f(); if (v) return v; } catch (e) { if (i === tries - 1) throw e; } await sleep(2000); }
  throw new Error('waited too long for ' + what);
}
await until('Jellyfin', () => jf('GET', '/Startup/Configuration'));
await jf('POST', '/Startup/Configuration', { UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
await until('the first user', () => jf('GET', '/Startup/User'));
await jf('POST', '/Startup/User', { Name: 'stranger', Password: pass });
await jf('POST', '/Startup/RemoteAccess', { EnableRemoteAccess: true, EnableAutomaticPortMapping: false });
await jf('POST', '/Startup/Complete');
token = (await until('signing in', () => jf('POST', '/Users/AuthenticateByName', { Username: 'stranger', Pw: pass }))).AccessToken;
await jf('POST', '/Library/VirtualFolders?name=Music&collectionType=music&paths=%2Fmedia%2Fmusic&refreshLibrary=true', { LibraryOptions: {} });
let seen;
const n = await until('the songs', async () => { const a = await jf('GET', '/Items?IncludeItemTypes=Audio&Recursive=true'); seen = a; return a.TotalRecordCount >= 6 && a.TotalRecordCount; }, 60).catch(async (e) => {
  console.log('songs seen:', JSON.stringify((seen?.Items ?? []).map((i) => i.Name)), 'libraries:', JSON.stringify(await jf('GET', '/Library/VirtualFolders')).slice(0, 1500));
  throw e;
});
console.log(`Jellyfin ${(await jf('GET', '/System/Info')).Version}: ${n} songs`);
