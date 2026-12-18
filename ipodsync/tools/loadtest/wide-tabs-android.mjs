// The wide Now Playing panel's switch on an unfolded Fold (1l2): the web's icon slots in the web's order. Shots in --shots.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, shot } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, launch, seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/wide-tabs');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`wide-tabs: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');
// one pixel of a screenshot, through Python's own PNG reading (no packages)
const pixel = async (png, x, y) => { try { return JSON.parse(execFileSync('python', ['-I', '-c', PX, png, String(Math.round(x)), String(Math.round(y))], { encoding: 'utf8' })); } catch { return null; } };
const PX = `import sys,zlib,struct,json
d=open(sys.argv[1],'rb').read();x,y=int(sys.argv[2]),int(sys.argv[3]);i=8;w=h=0;ct=0;idat=b''
while i<len(d):
  n=struct.unpack('>I',d[i:i+4])[0];t=d[i+4:i+8];c=d[i+8:i+8+n]
  if t==b'IHDR':w,h,_,ct=struct.unpack('>IIBB',c[:10])
  if t==b'IDAT':idat+=c
  i+=12+n
bpp=4 if ct==6 else 3;raw=zlib.decompress(idat);st=w*bpp;prev=bytearray(st);p=0
for r in range(y+1):
  f=raw[p];line=bytearray(raw[p+1:p+1+st]);p+=1+st
  for k in range(st):
    a=line[k-bpp] if k>=bpp else 0;b=prev[k];cc=prev[k-bpp] if k>=bpp else 0
    if f==1:line[k]=(line[k]+a)&255
    elif f==2:line[k]=(line[k]+b)&255
    elif f==3:line[k]=(line[k]+(a+b)//2)&255
    elif f==4:
      pa=abs(b-cc);pb=abs(a-cc);pc=abs(a+b-2*cc);line[k]=(line[k]+(a if pa<=pb and pa<=pc else b if pb<=pc else cc))&255
  prev=line
print(json.dumps(list(prev[x*bpp:x*bpp+3])))`;

// five playlists in the account's profile (songs 40-99), so the dial's other set has something
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const names = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: names.map((n, k) => ({ id: 'dial' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 12 }, (_, i) => song(40 + k * 12 + i)) })) });

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));
// a song from the dial, then the screen of an unfolded Fold, then Now Playing from the bar
tapNav('Home'); await sleep(3000); await dismissGuide();
let h = await dumpSure();
const play = h.find((x) => /^Play /.test(x.desc || '') && x.w > 200);
check('the dial is on Home', !!play);
if (play) { tapNode(play); await sleep(4000); }
sh('wm size 1812x2176'); sh('wm density 420'); await sleep(4000);
sh('cmd statusbar collapse'); launch(); await sleep(3000);
h = await dumpSure();
shot(S('0-unfolded-home'));
// Home's side Up next: every song name drawn whole, never squeezed to a letter a line (2e0)
const upNames = h.filter((x) => /^Song \d+$/.test(x.text || '') && x.cx > 900);
check('Home side: song names in the Up next rows', upNames.length >= 2, upNames.length + ' names');
check('Home side: each name on one line, not one letter wide', upNames.length > 0 && upNames.every((x) => x.w > x.h), upNames.map((x) => `${x.text} ${x.w}x${x.h}`).join('; '));
const bar = h.find((x) => /^Open player$|Open Now Playing/i.test(x.desc || x.text || ''));
check('the button is there to open Now Playing', !!bar);
if (bar) { tapNode(bar); await sleep(4000); }
shot(S('1-unfolded-np'));
h = await dumpSure();
// the panel's switch is the web's (owner, 15 Dec, 1l2: "dont add text maek the mamcth web ... have lutrocs on the left uo nedt on the far
// rifht"): four icon slots, Lyrics, Visualisers, Info, Up next from left to right, and no words on them
const words = ['Lyrics', 'Visualisers', 'Info', 'Up next'];
// the panel's (its own row at the top of the panel); the foot row under the cover has Lyrics and Visualisers too
const top = (w, nodes) => nodes.filter((x) => (x.desc || '') === w && x.w < 260 && x.w > 80).sort((a, b) => a.cy - b.cy)[0];
const tabs = words.map((w) => top(w, h));
check('the wide panel has the four icon slots', tabs.every(Boolean), tabs.map((t) => t ? `${t.cx},${t.cy}` : 'none').join(' '));
if (tabs.every(Boolean)) check('Lyrics first, Up next last, in one row, as on the web', tabs.every((t, i) => i === 0 || (t.cx > tabs[i - 1].cx && Math.abs(t.cy - tabs[0].cy) < 40)));
check('no word tabs', !h.some((x) => /^(Up next|Visuals|Lyrics|Info)$/.test(x.text || '')), h.filter((x) => /^(Up next|Visuals|Lyrics|Info)$/.test(x.text || '')).map((x) => x.text).join(','));
// each opens its page and is the one shown as chosen
for (const [i, w] of words.entries()) {
  if (!tabs[i]) continue;
  tapNode(tabs[i]); await sleep(1800);
  // chosen = filled: the slot's middle is the light ink (cream), the others are dark glass
  const n = top(w, await dumpSure());
  const png = path.join(SHOTS, `_t${i}.png`); shot(png);
  const px = n ? await pixel(png, n.x1 + 10, n.cy) : null;
  check(`${w} opens and shows as chosen (filled)`, !!px && px[0] + px[1] + px[2] > 500, px ? px.join(',') : 'gone');
  shot(S(`${i + 2}-${w.replace(' ', '-').toLowerCase()}`));
}
sh('wm size reset'); sh('wm density reset');
done();
