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
const refuse = (why) => { console.error('REFUSING TO RUN: ' + why); process.exit(3); };
/** Only ever a Jellyfin nobody has used: on GitHub's own machine, and its first-start steps never done. Asked before anything is written. */
async function onlyBrandNew() {
  if (process.env.GITHUB_ACTIONS !== 'true') refuse("this sets up a Jellyfin, and only does so on GitHub's own machine");
  // (while it is still starting it answers without saying whether it has been set up)
  const info = await until('Jellyfin', async () => { const r = await fetch(JF + '/System/Info/Public'), i = r.ok && await r.json(); return typeof i?.StartupWizardCompleted === 'boolean' && i; });
  if (info.StartupWizardCompleted !== false) refuse('this Jellyfin is already in use');
}
await onlyBrandNew();
await until('its first-start steps', () => jf('GET', '/Startup/Configuration'));
await jf('POST', '/Startup/Configuration', { UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
await until('the first user', () => jf('GET', '/Startup/User'));
await jf('POST', '/Startup/User', { Name: 'stranger', Password: pass });
await jf('POST', '/Startup/RemoteAccess', { EnableRemoteAccess: true, EnableAutomaticPortMapping: false });
await jf('POST', '/Startup/Complete');
token = (await until('signing in', () => jf('POST', '/Users/AuthenticateByName', { Username: 'stranger', Pw: pass }))).AccessToken;
await jf('POST', '/Library/VirtualFolders?name=Music&collectionType=music&paths=%2Fmedia%2Fmusic&refreshLibrary=true', { LibraryOptions: {} });
// (once the songs of a brand-new Jellyfin were not in after five minutes: the scan is asked for again after every 40 s without them)
let seen, looks = 0;
const n = await until('the songs', async () => { if (++looks % 20 === 0) { console.log('asked to scan again'); await jf('POST', '/Library/Refresh'); } const a = await jf('GET', '/Items?IncludeItemTypes=Audio&Recursive=true'); seen = a; return a.TotalRecordCount >= 6 && a.TotalRecordCount; }, 120).catch(async (e) => {
  console.log('songs seen:', JSON.stringify((seen?.Items ?? []).map((i) => i.Name)), 'libraries:', JSON.stringify(await jf('GET', '/Library/VirtualFolders')).slice(0, 1500));
  throw e;
});
console.log(`Jellyfin ${(await jf('GET', '/System/Info')).Version}: ${n} songs`);
