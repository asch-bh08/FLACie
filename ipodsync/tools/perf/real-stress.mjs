// How many listeners the real music server carries, and what gives way first (4m8). Only reads and plays, under a test account; at night, when nobody listens.
//   node real-stress.mjs --keys <file with address=, user=, password=; outside the repo> [--steps 1,5,10,20,40,80] [--seconds 40] [--mobile 1,2,4,8] [--out file.json]
// One listener: opens a page (the newest albums, or an album's songs), a cover, a search now and then, and plays a song at the speed it is listened to
// (the real file, as at home), all from another song each time. --mobile: songs made smaller on the way, as on mobile data, which is real work for the server.
// It goes a step up only while the last was fine, and stops by itself: a tenth of the starts over 3 s, a page's middle over four times that of one listener
// (and over 1 s), more than 2 in 100 refused, or a song that arrives slower than it is listened to. Nothing is told to the server as played; it signs out at the end.
// The address never gets into what it prints.
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const nums = (t) => String(t).split(',').map(Number).filter((n) => n > 0);
const keys = Object.fromEntries(fs.readFileSync(arg('keys'), 'utf8').split(/\r?\n/).map((l) => /^(\w+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2].trim()]));
const BASE = keys.address.replace(/\/+$/, ''), SECONDS = +arg('seconds', 40), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = (t) => String(t).split(BASE).join('<server>').split(new URL(BASE).hostname).join('<server>');
const auth = (token) => ({ Authorization: `MediaBrowser Client="FLACie test", Device="stress", DeviceId="flacie-stress", Version="1"${token ? `, Token="${token}"` : ''}` });
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const signed = await fetch(`${BASE}/Users/AuthenticateByName`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ Username: keys.user, Pw: keys.password }), signal: AbortSignal.timeout(15000) }).catch((e) => { console.log('not reached: ' + hide(e.cause?.code || e.message)); process.exit(1); });
if (!signed.ok) { console.log('sign-in refused: ' + signed.status); process.exit(1); }
const me = await signed.json(), H = auth(me.AccessToken), U = me.User.Id, rows = [];
const json = async (p) => { const r = await fetch(BASE + p, { headers: H, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };
let stop = false; process.on('SIGINT', () => { stop = true; });

try {
  const songs = (await json(`/Users/${U}/Items?IncludeItemTypes=Audio&Recursive=true&SortBy=Random&Fields=MediaSources&EnableUserData=false&Limit=600`)).Items
    .map((i) => ({ id: i.Id, name: i.Name || 'love', s: (i.RunTimeTicks || 0) / 1e7, size: i.MediaSources?.[0]?.Size || 0 })).filter((i) => i.s > 60 && i.size);
  const albums = (await json(`/Users/${U}/Items?IncludeItemTypes=MusicAlbum&Recursive=true&SortBy=Random&EnableUserData=false&Limit=300`)).Items.map((i) => ({ id: i.Id, cover: !!i.ImageTags?.Primary }));
  if (songs.length < 20 || albums.length < 10) throw new Error(`too little to play under this account: ${songs.length} songs, ${albums.length} albums`);
  console.log(`${songs.length} songs and ${albums.length} albums to choose from; a song is ${Math.round(songs.reduce((t, x) => t + x.size * 8 / x.s, 0) / songs.length / 1000)} kbit/s on average`);

  const step = async (n, mobile) => {
    const M = { page: [], cover: [], search: [], start: [], fed: [], wrong: 0, asked: 0, bytes: 0, why: {} }, until = performance.now() + SECONDS * 1000;
    const timed = async (k, p) => {
      M.asked++; const t = performance.now();
      try { const r = await fetch(BASE + p, { headers: H, signal: AbortSignal.timeout(20000) }); M.bytes += (await r.arrayBuffer()).byteLength; if (!r.ok) throw new Error('http ' + r.status); M[k].push(performance.now() - t); }
      catch (e) { M.wrong++; const w = `${k}: ${e.name === 'TimeoutError' ? 'over 20 s' : hide(e.cause?.code || e.message)}`; M.why[w] = (M.why[w] || 0) + 1; }
    };
    const play = async (i) => {
      const s = pick(songs), rate = mobile ? 128000 / 8 : s.size / s.s, sid = `stress${Date.now()}${i}`, cut = new AbortController(), t = performance.now(); M.asked++;
      const late = setTimeout(() => cut.abort(), 20000); let first = 0, got = 0;
      try {
        const r = await fetch(BASE + (mobile ? `/Audio/${s.id}/stream.mp3?audioCodec=mp3&audioBitRate=128000&playSessionId=${sid}&deviceId=flacie-stress` : `/Audio/${s.id}/stream?static=true`), { headers: H, signal: cut.signal });
        if (!r.ok) throw new Error('http ' + r.status);
        const rd = r.body.getReader();
        while (performance.now() < until) {
          const { done, value } = await rd.read(); if (done) break;
          got += value.length; M.bytes += value.length; if (!first && got >= 32768) { first = performance.now(); clearTimeout(late); M.start.push(first - t); }
          // (ten seconds ahead, then as fast as it is listened to)
          const ahead = first ? got / rate - (performance.now() - first) / 1000 : 0; if (ahead > 10) await sleep(Math.min((ahead - 10) * 1000, Math.max(0, until - performance.now())));
        }
        if (first) { const heard = (performance.now() - first) / 1000; if (heard > 5) M.fed.push(Math.min(got / rate, 1e6) / heard); }
      } catch (e) { M.wrong++; const w = `song: ${cut.signal.aborted ? 'no sound in 20 s' : hide(e.cause?.code || e.message)}`; M.why[w] = (M.why[w] || 0) + 1; }
      finally { clearTimeout(late); cut.abort(); if (mobile) await fetch(`${BASE}/Videos/ActiveEncodings?deviceId=flacie-stress&playSessionId=${sid}`, { method: 'DELETE', headers: H }).catch(() => { }); }
    };
    const listener = async (i) => {
      await sleep(Math.random() * 4000); const song = play(i);
      while (performance.now() < until && !stop) {
        const a = pick(albums);
        await timed('page', Math.random() < 0.5 ? `/Users/${U}/Items?IncludeItemTypes=MusicAlbum&Recursive=true&SortBy=DateCreated&SortOrder=Descending&EnableUserData=false&Limit=50` : `/Users/${U}/Items?ParentId=${a.id}&Fields=MediaSources,Genres&EnableUserData=true`);
        if (a.cover) await timed('cover', `/Items/${a.id}/Images/Primary?maxWidth=300&quality=90`);
        if (Math.random() < 0.3) await timed('search', `/Users/${U}/Items?IncludeItemTypes=Audio&Recursive=true&EnableTotalRecordCount=false&Limit=50&SearchTerm=${encodeURIComponent(pick(songs).name.slice(0, 5))}`);
        await sleep(Math.min(3000 + Math.random() * 5000, Math.max(0, until - performance.now())));
      }
      await song;
    };
    await Promise.all(Array.from({ length: n }, (_, i) => listener(i)));
    const r = { listeners: n, mobile: !!mobile, at: new Date().toISOString().slice(11, 19), page: [pct(M.page, .5), pct(M.page, .9)], cover: [pct(M.cover, .5), pct(M.cover, .9)], search: [pct(M.search, .5), pct(M.search, .9)], start: [pct(M.start, .5), pct(M.start, .9)],
      slowestSong: M.fed.length ? +Math.min(...M.fed).toFixed(2) : null, asked: M.asked, wrong: M.wrong, why: M.why, mbit: +(M.bytes * 8 / 1e6 / SECONDS).toFixed(1) };
    rows.push(r); console.log(JSON.stringify(r)); return r;
  };
  for (const [list, mobile] of [[nums(arg('steps', '1,5,10,20,40,80')), false], [nums(arg('mobile', '1,2,4,8')), true]]) {
    let one = null;
    for (const n of list) {
      if (stop) break; const r = await step(n, mobile); one ??= r;
      const gone = r.wrong > Math.max(1, r.asked * 0.02) ? 'asks refused or too late' : r.start[1] > 3000 ? 'songs start late' : r.page[0] > 1000 && r.page[0] > one.page[0] * 4 ? 'pages slow' : r.slowestSong !== null && r.slowestSong < 0.95 ? 'a song arrives slower than it is listened to' : '';
      if (gone) { console.log(`stopped at ${n} ${mobile ? 'on mobile data' : 'listeners'}: ${gone}`); break; }
      await sleep(8000);
    }
  }
} catch (e) { console.log('ended: ' + hide(e.cause?.code || e.message)); process.exitCode = 1; }
finally { await fetch(`${BASE}/Sessions/Logout`, { method: 'POST', headers: H }).catch(() => { }); if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(rows, null, 1)); }
