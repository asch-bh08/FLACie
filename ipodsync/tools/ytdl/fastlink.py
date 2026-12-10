"""Fast stream links for tap-to-ear (spec: docs/HANDOFF-2026-12-08.md, bottom).

YouTube: one direct player call (android_vr client, visitorData) instead of yt-dlp's page, clients and formats: 0.13 s against 0.9 s.
SoundCloud: the public api-v2 with the site's own app key: search 0.27 s, link 0.07 s.
Anything that fails here falls back to yt-dlp, so a YouTube or SoundCloud change costs speed, never the song.
Encrypted (DRM) SoundCloud uploads are skipped, never decrypted.
"""
import json
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
_lock = threading.Lock()
_visitor = {"id": None}
_sc = {"id": None}


def _get(url, headers=None, timeout=8):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def _post(url, body, headers, timeout=8):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


# ---------- YouTube ----------

# 9 Dec: android_vr links stopped serving past about the first 1.5 MB (403 for every later range: YouTube's PO-token rule), so a stream died after
# about a minute. The clients are now the ones yt-dlp itself uses by default (it updates on every container start), each link is checked near its end.
FALLBACK_CLIENTS = ("visionos", "android_vr")


def _clients():
    # the constants come from the installed yt-dlp, which updates on every container start, so they track YouTube's changes
    try:
        from yt_dlp.extractor.youtube._base import INNERTUBE_CLIENTS
    except ImportError:
        from yt_dlp.extractor.youtube import INNERTUBE_CLIENTS
    try:
        from yt_dlp.extractor.youtube._video import YoutubeIE
        names = [n for n in getattr(YoutubeIE, "_DEFAULT_CLIENTS", ()) if n in INNERTUBE_CLIENTS]
    except Exception:  # noqa: BLE001 - an older or newer yt-dlp: the known-good list
        names = []
    for n in list(names) + [n for n in FALLBACK_CLIENTS if n not in names and n in INNERTUBE_CLIENTS]:
        c = INNERTUBE_CLIENTS[n]
        if c.get("REQUIRE_JS_PLAYER") or c.get("REQUIRE_AUTH"):
            continue  # needs the web player's signature code or a sign-in: yt-dlp's slow path covers those
        yield n, json.loads(json.dumps(c["INNERTUBE_CONTEXT"])), c.get("INNERTUBE_CONTEXT_CLIENT_NAME")


def _range_get(url, start, end):
    req = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def fetch_ranges(url, total, path, opener=_range_get, chunk=1 << 20, workers=4):
    """The whole file at url (total bytes) into path: closed ranges of [chunk], [workers] at once (9 Dec: a download from the link tap-to-ear
    already found, instead of yt-dlp's own two searches and start-up). Raises IOError on a short piece; returns the bytes written."""
    from concurrent.futures import ThreadPoolExecutor
    spans = [(s, min(total, s + chunk) - 1) for s in range(0, total, chunk)]

    def get(span):
        b = opener(url, span[0], span[1])
        if len(b) != span[1] - span[0] + 1:
            raise IOError(f"short piece at {span[0]}: {len(b)} bytes")
        return span[0], b

    with open(path, "wb") as f, ThreadPoolExecutor(workers) as pool:
        f.truncate(total)
        for at, b in pool.map(get, spans):
            f.seek(at)
            f.write(b)
    return total


def serves_whole(url, length):
    """A link YouTube really serves to the end: one byte near the end (a capped link answers 403 past its first stretch)."""
    if length <= 0:
        return True
    at = max(0, int(length * 0.9))
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Range": f"bytes={at}-{at}"})
    try:
        with urllib.request.urlopen(req, timeout=4) as r:
            return r.status in (200, 206)
    except Exception:  # noqa: BLE001
        return False


_tl = threading.local()


# YouTube requests this hour (search, player, visitor), and a pause after YouTube said "too many" or asked for a bot check (9 Dec, owner:
# "won't we get rate limited or IP banned?"): keep-warm stops for an hour; real taps still ask.
_yt = {"n": 0, "since": time.monotonic(), "paused_until": 0.0}


def youtube_said(text):
    """Called with an error from YouTube: a 429 or a bot check pauses keep-warm for an hour."""
    t = str(text or "").lower()
    if "429" in t or "too many requests" in t or "not a bot" in t or "confirm you" in t:
        _yt["paused_until"] = time.monotonic() + 3600
        print(f"YouTube pushed back ({t[:80]}): keep-warm paused for an hour", flush=True)


def _mark(step, t0):
    """Adds a step's time (ms) to this call's timings (out["t"]), so a slow lookup says where the time went (9 Dec)."""
    if step in ("search", "player", "visitor", "ytdlp-search", "ytdlp-link"):
        _yt["n"] += 1
    t = getattr(_tl, "t", None)
    if t is not None:
        t[step] = t.get(step, 0) + round((time.monotonic() - t0) * 1000)


def visitor(fresh=False):
    with _lock:
        if fresh or not _visitor["id"]:
            t0 = time.monotonic()
            m = re.search(r'"(Cg[A-Za-z0-9_\-%]{10,})"', _get("https://www.youtube.com/sw.js_data"))
            _visitor["id"] = urllib.parse.unquote(m.group(1)) if m else None
            _visitor["at"] = time.monotonic()
            _mark("visitor", t0)
        return _visitor["id"]


def youtube_direct(video_id):
    errors = []
    for cname, ctx, name in _clients():
        try:
            return _direct_with(video_id, ctx, name, cname)
        except LookupError as e:
            errors.append(f"{cname}: {e}")
    raise LookupError("; ".join(errors) or "youtube: no client")


def _direct_with(video_id, ctx, name, cname):
    for attempt in (0, 1):
        vid = visitor(fresh=attempt == 1)
        ctx["client"]["visitorData"] = vid
        headers = {"User-Agent": ctx["client"].get("userAgent") or UA, "X-Goog-Visitor-Id": vid or "", "Origin": "https://www.youtube.com"}
        if name:
            headers["X-YouTube-Client-Name"] = str(name)
            headers["X-YouTube-Client-Version"] = ctx["client"].get("clientVersion", "")
        t0 = time.monotonic()
        r = _post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {"context": ctx, "videoId": video_id, "contentCheckOk": True, "racyCheckOk": True}, headers)
        _mark("player", t0)
        status = (r.get("playabilityStatus") or {}).get("status")
        if status == "LOGIN_REQUIRED" and attempt == 0:
            continue  # stale visitor id: fetch a new one once
        if status != "OK":
            raise LookupError(f"youtube {status}")
        fmts = [f for f in (r.get("streamingData") or {}).get("adaptiveFormats", []) if f.get("mimeType", "").startswith("audio/mp4") and f.get("url")]
        if not fmts:
            raise LookupError("no plain m4a link")
        f = max(fmts, key=lambda f: f.get("bitrate", 0))
        size = int(f.get("contentLength") or 0)
        t0 = time.monotonic()
        whole = serves_whole(f["url"], size)
        _mark("check", t0)
        if not whole:
            raise LookupError("link cut short")
        return {"streamUrl": f["url"], "source": "youtube", "videoId": video_id, "format": "AAC", "container": "m4a",
                "bitrate": round(f.get("bitrate", 0) / 1000), "durationSec": int((r.get("videoDetails") or {}).get("lengthSeconds") or 0),
                "bytes": size, "via": "direct:" + cname}
    raise LookupError("LOGIN_REQUIRED")


def youtube_ytdlp(video_id):
    p = subprocess.run(["yt-dlp", "--no-warnings", "-f", "bestaudio[ext=m4a]/bestaudio", "-J", f"https://www.youtube.com/watch?v={video_id}"],
                       capture_output=True, text=True, timeout=30)
    j = json.loads(p.stdout)
    f = (j.get("requested_formats") or [j])[0]
    return {"streamUrl": j.get("url") or f.get("url"), "source": "youtube", "videoId": video_id, "format": (f.get("acodec") or "").split(".")[0].upper().replace("MP4A", "AAC"),
            "container": j.get("ext", ""), "bitrate": round(j.get("abr") or 0), "durationSec": int(j.get("duration") or 0), "bytes": int(j.get("filesize") or 0), "via": "yt-dlp"}


# whole links by video id, until shortly before YouTube's own expiry (the link's expire=, about 6 h): a repeat ask skips the player call and the
# end check (9 Dec: "can't this already be done?")
_links = {}


def _expiry(url):
    m = re.search(r"[?&]expire=(\d+)", url or "")
    return int(m.group(1)) - 600 if m else time.time() + 3000


def youtube(video_id):
    hit = _links.get(video_id)
    if hit and hit[0] > time.time():
        return dict(hit[1], kept=True)
    out = _youtube(video_id)
    if out.get("streamUrl"):
        _links[video_id] = (_expiry(out["streamUrl"]), dict(out))
        if len(_links) > 2000:
            for k in sorted(_links, key=lambda k: _links[k][0])[:500]:
                _links.pop(k, None)
    return out


def drop_link(video_id):
    _links.pop(video_id, None)


def _youtube(video_id):
    try:
        return youtube_direct(video_id)
    except Exception as e:  # noqa: BLE001 - any failure falls back to the slow, sure path
        t0 = time.monotonic()
        r = youtube_ytdlp(video_id)
        _mark("ytdlp-link", t0)
        r["directError"] = str(e)
        return r


# ---------- SoundCloud ----------

def sc_client_id(fresh=False):
    with _lock:
        if fresh or not _sc["id"]:
            page = _get("https://soundcloud.com/")
            for src in reversed(re.findall(r'<script crossorigin src="(https://a-v2\.sndcdn\.com/assets/[^"]+\.js)"', page)):
                m = re.search(r'client_id\s*:\s*"([A-Za-z0-9]{32})"', _get(src))
                if m:
                    _sc["id"] = m.group(1)
                    break
        return _sc["id"]


def _sc_api(path, params):
    for attempt in (0, 1):
        q = urllib.parse.urlencode({**params, "client_id": sc_client_id(fresh=attempt == 1)})
        try:
            return json.loads(_get(f"https://api-v2.soundcloud.com{path}?{q}"))
        except urllib.error.HTTPError as e:
            if e.code == 401 and attempt == 0:
                continue  # app key rotated
            raise


def _sc_link(track, allow_hls=True):
    if track.get("policy") == "BLOCK":
        raise LookupError("soundcloud: blocked here")
    if track.get("policy") == "SNIP" or (track.get("full_duration") or 0) > (track.get("duration") or 0) + 5000:
        raise LookupError("soundcloud: 30-second preview only")  # e.g. Drake's own God's Plan upload
    # plain MP3 first: it goes through FLACie Web's Range proxy as it is (HLS would need its playlist rewritten); HLS only when asked for
    # then HLS (9 Dec: 70% of tracks are HLS only; FLACie Web joins a media playlist into one file): AAC 160k before 96k, never the adaptive
    # master playlist (audio/mpegurl), which only lists the others
    order = {"progressive": 0, "hls": 1}
    def rank(t, proto):
        mime = (t.get("format") or {}).get("mime_type", "")
        return (order.get(proto, 9), 0 if "160" in str(t.get("preset", "")) else 1)
    codes = sorted(((t, (t.get("format") or {}).get("protocol", "")) for t in (track.get("media") or {}).get("transcodings", [])
                    if "mpegurl" not in (t.get("format") or {}).get("mime_type", "")), key=lambda x: rank(*x))
    for t, proto in codes:
        if "encrypted" in proto:
            continue  # DRM: skip, never decrypt
        if proto == "hls" and not allow_hls:
            continue
        if proto in ("hls", "progressive"):
            u = _sc_api(urllib.parse.urlparse(t["url"]).path, {"track_authorization": track.get("track_authorization", "")})
            mime = (t.get("format") or {}).get("mime_type", "")
            return {"streamUrl": u["url"], "source": "soundcloud", "url": track.get("permalink_url", ""), "protocol": proto,
                    "format": "AAC" if "mp4" in mime else ("Opus" if "opus" in mime else "MP3"), "container": "hls" if proto == "hls" else "mp3",
                    "bitrate": (96 if "96" in str(t.get("preset", "")) else 160) if "mp4" in mime else 128, "durationSec": round((track.get("duration") or 0) / 1000), "bytes": 0, "via": "direct",
                    "title": track.get("title") or "", "uploader": (track.get("user") or {}).get("username") or ""}
    raise LookupError("soundcloud: only encrypted streams")


def soundcloud(url, allow_hls=True):
    return _sc_link(_sc_api("/resolve", {"url": url}), allow_hls)


def sc_gettable(track):
    """Whether FLACie can play and keep this track: whole (not a 30 s preview or blocked) with at least one transcoding that isn't encrypted."""
    if track.get("policy") in ("SNIP", "BLOCK") or (track.get("full_duration") or 0) > (track.get("duration") or 0) + 5000:
        return False
    codes = (track.get("media") or {}).get("transcodings") or []
    return any(not any(k in ((t.get("format") or {}).get("protocol") or "") for k in ("encrypted", "cbc", "ctr")) for t in codes)


def sc_tracks(query, limit=15, offset=0):
    """SoundCloud's tracks for a search straight from its API (9 Dec: 0.2-0.5 s, was 2.4-3.5 s through yt-dlp's scsearch), only the ones FLACie
    can get, in /find-tracks' shape. None when the API can't be asked (the caller falls back to yt-dlp)."""
    # offset: the next page as the list is scrolled (owner, 10 Dec: "don't cap it, make it how a real music service would")
    j = _sc_api("/search/tracks", {"q": query, "limit": limit, "offset": max(0, int(offset))})
    if j is None:
        return None
    out = []
    for t in j.get("collection") or []:
        url = t.get("permalink_url") or ""
        if not url.startswith("https://soundcloud.com/") or not sc_gettable(t):
            continue
        art = (t.get("artwork_url") or (t.get("user") or {}).get("avatar_url") or "").replace("-large.", "-t500x500.")
        out.append({"title": (t.get("title") or "")[:200], "uploader": ((t.get("user") or {}).get("username") or "")[:200], "url": url[:400],
                    "duration": round((t.get("duration") or 0) / 1000, 1), "art": art[:400], "plays": int(t.get("playback_count") or 0),
                    "genre": (t.get("genre") or "")[:60]})
    return out


def soundcloud_search(query):
    return (_sc_api("/search/tracks", {"q": query, "limit": 5}) or {}).get("collection", [])


# ---------- song search + link cache ----------

class LinkCache:
    """title|artist -> link, kept forever in a small JSON file; an entry is dropped when its link stops working."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.data = {}
        try:
            if path:
                with open(path, encoding="utf-8") as f:
                    self.data = json.load(f)
        except (OSError, ValueError):
            pass

    @staticmethod
    def key(artist, title):
        norm = lambda s: re.sub(r"\s+", " ", str(s or "").casefold()).strip()
        return f"{norm(title)}|{norm(artist)}"

    def get(self, artist, title):
        return self.data.get(self.key(artist, title))

    def put(self, artist, title, link):
        with self.lock:
            self.data[self.key(artist, title)] = link
            self._save()

    def drop(self, artist, title):
        with self.lock:
            if self.data.pop(self.key(artist, title), None) is not None:
                self._save()

    def _save(self):
        if not self.path:
            return
        try:
            tmp = self.path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(self.data, f)
            import os
            os.replace(tmp, self.path)
        except OSError:
            pass  # a cache that can't be written still works for this run


_ytm = {"api": None}


def ytmusic_search(artist, title, dur=0):
    """YouTube Music song search (0.36 s, against 1.9 s for two yt-dlp searches): the videoId of the best song match, or None."""
    if not _ytm["api"]:
        from ytmusicapi import YTMusic
        _ytm["api"] = YTMusic()
    t0 = time.monotonic()
    res = _ytm["api"].search(f"{artist} {title}", filter="songs", limit=5) or []
    _mark("search", t0)
    return pick_song(res, artist, title, dur)


def pick_song(results, artist, title, dur=0):
    a = str(artist or "").casefold()
    t = re.sub(r"\s*[\(\[].*?[\)\]]", "", str(title or "")).casefold().strip()
    best, best_score = None, 0
    for r in results:
        vid = r.get("videoId")
        if not vid:
            continue
        names = " ".join(x.get("name", "") for x in (r.get("artists") or [])).casefold()
        rt = str(r.get("title") or "").casefold()
        score = (2 if a and a in names else 0) + (2 if t and t in rt else 0)
        rd = r.get("duration_seconds") or 0
        if dur and rd and abs(rd - dur) > 15:
            score -= 2
        if score > best_score:
            best, best_score = vid, score
    return best if best_score >= 3 else None


def warm():
    """At start, in the background: YouTube Music's client, the visitor id and SoundCloud's key, so the first tap isn't 3 s (9 Dec)."""
    for step in (lambda: ytmusic_search("Sia", "Chandelier"), lambda: visitor(), lambda: sc_client_id()):
        try:
            step()
        except Exception:  # noqa: BLE001 - a cold first tap is slower, never broken
            pass


WARM_EVERY = 240        # s: a small search every 4 min keeps YouTube Music's connection open
VISITOR_MAX_AGE = 3600  # s: the visitor id is fetched again each hour


def keep_warm(sleep=time.sleep, rounds=None):
    """After warm(), for ever (9 Dec: the first tap after ~2.5 h idle took 6 s, over the 2 s budget, so it fell back to download-only):
    a one-song YouTube Music search every WARM_EVERY s and a fresh visitor id each hour. About 30 KB and well under a second of one thread
    each time."""
    n = 0
    while rounds is None or n < rounds:
        n += 1
        sleep(WARM_EVERY)
        if time.monotonic() - _yt["since"] >= 3600:
            print(f"YouTube requests in the last hour: {_yt['n']}", flush=True)
            _yt["n"], _yt["since"] = 0, time.monotonic()
        if time.monotonic() < _yt["paused_until"]:
            continue
        try:
            ytmusic_search("Sia", "Chandelier")
            if time.monotonic() - _visitor.get("at", 0) > VISITOR_MAX_AGE:
                visitor(fresh=True)
        except Exception as e:  # noqa: BLE001 - the next round tries again
            youtube_said(e)


# ---------- one entry point ----------

YT_ID = re.compile(r"(?:v=|youtu\.be/|/shorts/)([A-Za-z0-9_-]{11})")


def resolve_link(body, find_video, cache=None, search=None):
    """body: {url} or {videoId} or {artist, title}; find_video(artist, title) -> videoId via the helper's own ranked search.
    With artist+title only: the cache first, then YouTube Music (search), then find_video. A cached link that fails is dropped and searched again."""
    t0 = time.monotonic()
    outer = getattr(_tl, "t", None) is None
    if outer:
        _tl.t = {}
    try:
        out = _resolve(body, find_video, cache, search, t0)
        if outer:
            out["t"] = _tl.t
        return out
    finally:
        if outer:
            _tl.t = None


def _resolve(body, find_video, cache, search, t0):
    url = str(body.get("url") or "")
    artist, title = str(body.get("artist") or ""), str(body.get("title") or "")
    if not url and not body.get("videoId") and cache is not None and title:
        hit = cache.get(artist, title)
        if hit:
            try:
                out = _resolve({**body, **hit}, find_video, None, None, t0)
                out["cached"] = True
                out["ms"] = round((time.monotonic() - t0) * 1000)
                return out
            except Exception:  # noqa: BLE001 - gone or moved: forget it and look again
                cache.drop(artist, title)
                drop_link(hit.get("videoId", ""))
        vid = None
        if search:
            try:
                vid = search(artist, title, int(body.get("durationSec") or 0))
            except Exception:  # noqa: BLE001 - YouTube Music down: the old search
                vid = None
        if not vid:
            tf = time.monotonic(); vid = find_video(artist, title); _mark("ytdlp-search", tf)
        out = youtube(vid)
        cache.put(artist, title, {"videoId": vid})
        out["ms"] = round((time.monotonic() - t0) * 1000)
        return out
    if "soundcloud.com" in url:
        try:
            out = soundcloud(url, allow_hls=bool(body.get("hls", True)))
        except LookupError:
            # encrypted or blocked upload: the same song from YouTube instead
            out = youtube(find_video(str(body.get("artist") or ""), str(body.get("title") or "")))
            out["fellBackFrom"] = "soundcloud"
    else:
        m = YT_ID.search(url)
        vid = str(body.get("videoId") or "") or (m.group(1) if m else "") or find_video(str(body.get("artist") or ""), str(body.get("title") or ""))
        out = youtube(vid)
    out["ms"] = round((time.monotonic() - t0) * 1000)
    return out
