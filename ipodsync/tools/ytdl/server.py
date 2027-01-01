"""FLACie yt-dlp service ("last resort" for songs Soulseek, the open sources and Lidarr do not have).

POST /resolve {"url"} | {"videoId"} | {"artist", "title"}: a stream link only (fastlink.py)
POST /ytdl  {"artist": "...", "title": "...", "durationSec": 213, "to": "Music/Artist/Artist - Title"}   (X-Api-Key, the file mover's key)
Searches YouTube (official "Topic" uploads and official audio first), checks the length and the title, downloads the audio into
/data/<to>.<ext> and answers {"ok": true, "ext": "m4a", "bytes": 3456789, "durationSec": 213, "channel": "..."}.
It only ever takes the single best matching upload and never a playlist. Taking audio from YouTube is against YouTube's terms of
service; the app keeps this source OFF until the user switches it on in Settings.
"""
import http.server
import json
import os
import re
import shutil
import socketserver
import subprocess
import tempfile
import threading
import time
import unicodedata
import urllib.parse
import urllib.request

import fastlink
import spectrum

# the file mover's key: a file mounted at /key, or YTDL_KEY
API_KEY = open("/key").read().strip() if os.path.isfile("/key") else os.environ.get("YTDL_KEY", "")
if not API_KEY:
    raise SystemExit("YTDL_KEY is empty: this helper needs the file mover's key (docs/SELF-HOSTING.md, Extras)")
ROOT = "/data"
# the song -> video matches, shared by every account; in /cache when the container has one (a folder of its own on the host, so a rebuild or
# restart keeps them: 9 Dec, the cold tap's search is skipped for any song matched before), else /tmp. Never inside /data: Jellyfin watches it
LINKS = fastlink.LinkCache("/cache/flacie-links.json" if os.path.isdir("/cache") else "/tmp/flacie-links.json")
MAX_BYTES = 120 * 1024 * 1024
# FLACIE_RACE=0 turns the cold tap race off (back to YouTube Music, then yt-dlp's search, one after the other)
RACE = os.environ.get("FLACIE_RACE", "1") != "0"
GATE = threading.Semaphore(2)  # at most two searches (remixes, playlists, sets) at once
# downloads have their own three, so a song someone is waiting for never queues behind a search (8 Dec: "cut the download time")
DL_GATE = threading.Semaphore(6)  # (9 Dec: FLACie Web sends three YouTube and three SoundCloud at once)

# uploads that are a different recording of the song unless the wanted title says so itself
BAD = ["live", "cover", "remix", "karaoke", "instrumental", "sped up", "speed up", "slowed", "reverb", "nightcore", "8d", "mashup", "tribute", "acoustic",
       "reaction", "tutorial", "lesson", "piano version", "bass boosted", "loop", "1 hour", "extended", "mv", "fanmade", "fan made"]


VERSION_WORD = re.compile(r"\b(live|remix|mix|acoustic|instrumental|demo|cover|karaoke|session|unplugged|vip|rework|bootleg|extended|sped|slowed|reverb|a cappella|acapella|nightcore)\b", re.I)
PART_MARKER = re.compile(r"^\s*(pt|part)\b", re.I)
TRAILING_GROUP = re.compile(r"\s*[(\[]([^)\]]*)[)\]]\s*$")
DASH_NOTE = re.compile(r"\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|from\b|single version|album version|original (?:motion picture )?soundtrack|mono\b|stereo\b|bonus|deluxe|explicit|clean|radio edit)[^-]*$", re.I)


def base_title(t):
    """The song's own name: '(feat. X)', '(From "Some Movie")', '(Remastered 2011)', ' - Remastered' go; '(Live)', '(Remix)', '(Part 2)' stay (same rules as the apps)."""
    s = re.sub(r"\s*[\(\[](feat|ft|with|featuring)[^\)\]]*[\)\]]", "", t or "", flags=re.I).strip()
    for _ in range(4):
        m = TRAILING_GROUP.search(s)
        if not m or m.start() == 0 or VERSION_WORD.search(m.group(1)) or PART_MARKER.search(m.group(1)):
            break
        s = s[:m.start()].rstrip()
    s = DASH_NOTE.sub("", s).strip()
    return s or (t or "").strip()


REMIX = re.compile(r"[\(\[]([^\)\]]*\b(?:remix|mix|edit|bootleg|vip|rework|flip|refix|dub)\b[^\)\]]*)[\)\]]|\s[-\u2013]\s([^-\u2013()\[\]]*\b(?:remix|mix|edit|bootleg|vip|rework|flip|refix|dub)\b[^-\u2013()\[\]]*)$", re.I)
PLAIN_VERSION = re.compile(r"^\s*(?:official\s+)?(?:radio|album|single|original|extended)\s+(?:edit|mix|version)\s*$", re.I)


def remix(t):
    """The remix's name ('kryd hoodtrap remix'), or None (a radio edit or original mix is none). Same rules as RemixMatch in FLACie.Core."""
    for m in REMIX.finditer(t or ""):
        r = (m.group(1) or m.group(2) or "").strip()
        if r and not PLAIN_VERSION.search(r):
            return norm(r)
    return None


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\s*[\(\[](feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]", "", s)
    s = re.sub(r"\s+(feat\.?|ft\.?|featuring)\s.*$", "", s)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


def lead_artist(a):
    first = re.split(r"\s*(?:;|,|&|/|\sx\s|\s(?:feat\.?|ft\.?|featuring|with)\s)\s*", a or "", flags=re.I)[0]
    n = norm(first)
    return n[4:] if n.startswith("the ") and len(n) > 4 else n


def real_seconds(path):
    """How long the file really plays (ffprobe), or 0 when it cannot be read."""
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], capture_output=True, text=True, timeout=30)
        return float(r.stdout.strip() or 0)
    except Exception:
        return 0.0


def preview(real, said):
    """A preview instead of the song: SoundCloud serves a 30 s clip of some tracks while naming the whole track's length (owner, 6 Nov: a 30 s Ice MC
    Megamix filed as the song). Well short of the length the source names, or under 45 s when it names none."""
    if real <= 0:
        return False
    return real < said * 0.8 if said and said > 60 else real < 45


def resolve(rel):
    full = os.path.normpath(os.path.join(ROOT, rel.lstrip("/")))
    if not full.startswith(ROOT + os.sep):
        raise ValueError("path escapes root")
    return full


def search(query, n=8, site="ytsearch"):
    p = subprocess.run(["yt-dlp", "--no-warnings", "--flat-playlist", "--dump-json", f"{site}{n}:{query}"], capture_output=True, text=True, timeout=45)
    out = []
    for line in p.stdout.splitlines():
        try:
            out.append(json.loads(line))
        except ValueError:
            pass
    return out


def rank(cands, artist, title, dur, relaxed=False):
    a, t = lead_artist(artist), norm(base_title(title))
    tw = set(t.split())
    want_remix = remix(title)
    remixer = (want_remix or "").split(" ")[0] if want_remix else ""
    scored, seen = [], set()
    for c in cands:
        vid = c.get("id")
        if not vid or vid in seen or c.get("live_status") in ("is_live", "is_upcoming"):
            continue
        seen.add(vid)
        ct, chan = norm(c.get("title")), norm(c.get("channel") or c.get("uploader"))
        # a remix keeps its name: only that remix matches it, and an original never takes a remix (F7)
        if remix(c.get("title") or "") != want_remix:
            continue
        if not ((tw <= set(ct.split())) if relaxed else (t in ct)) or not (a in ct or a in chan or (remixer and (remixer in ct or remixer in chan))):
            continue
        d = c.get("duration") or 0
        if dur > 0 and d > 0 and abs(d - dur) > 8:
            continue
        if any(re.search(rf"\b{re.escape(b)}\b", ct) and not re.search(rf"\b{re.escape(b)}\b", t + " " + a) for b in BAD):
            continue
        score = 0
        if (c.get("channel") or c.get("uploader") or "").endswith("- Topic"):
            score += 6  # YouTube's auto-generated official audio
        if a and a in chan:
            score += 3
        if "official audio" in ct or ct.endswith(" audio"):
            score += 2
        if "vevo" in chan:
            score += 1
        if dur > 0 and d > 0:
            score += max(0, 3 - abs(d - dur) // 2)
        score += min(2, (c.get("view_count") or 0) // 50_000_000)
        scored.append((score, c))
    scored.sort(key=lambda x: -x[0])
    return [c for _, c in scored[:3]]


# F25: the hosts /playlist reads (anything else is refused), and how many songs it lists at most (same rules as PlaylistLinks in FLACie.Core)
PLAYLIST_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"}
PLAYLIST_MAX = 500
SETS_MAX = 50


def playlist_allowed(url):
    try:
        u = urllib.parse.urlparse(url)
    except ValueError:
        return False
    return u.scheme == "https" and (u.hostname or "").lower() in PLAYLIST_HOSTS


def read_playlist(url):
    """F25.1 POST /playlist {"url"}: a YouTube / YouTube Music playlist (--flat-playlist gives titles) or a SoundCloud set (needs the full read: flat
    gives no titles). Answers {name, tracks: [{title, artist, durationMs}]}, artist being the uploader; FLACie cleans YouTube titles itself."""
    if not playlist_allowed(url):
        raise ValueError("only YouTube and SoundCloud playlist links")
    sc = "soundcloud.com" in (urllib.parse.urlparse(url).hostname or "")
    cmd = ["yt-dlp", "--no-warnings", "-J", "--playlist-end", str(PLAYLIST_MAX)] + ([] if sc else ["--flat-playlist"]) + [url]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=200)
    try:
        j = json.loads(p.stdout or "{}")
    except ValueError:
        j = {}
    tracks = []
    for e in (j.get("entries") or [])[:PLAYLIST_MAX]:
        if not e:
            continue
        title = (e.get("track") or e.get("title") or "").strip()
        artist = (e.get("artist") or e.get("uploader") or e.get("channel") or "").strip()
        if title:
            tracks.append({"title": title[:200], "artist": artist[:200], "durationMs": int((e.get("duration") or 0) * 1000)})
    if not tracks:
        raise LookupError("no songs at that link")
    return {"name": (j.get("title") or "")[:200], "tracks": tracks}


def artist_sets(q):
    """F25.3 POST /artist-sets {"q"}: the artist's own SoundCloud account (the uploader named exactly like the artist among the first five search
    hits; none means no lists) and its sets (names and links only, cheap). Answers {account, sets: [{title, url}]}."""
    q = (q or "").strip()[:100]
    if not q:
        raise ValueError("missing artist")
    p = subprocess.run(["yt-dlp", "--no-warnings", "--flat-playlist", "--print", "%(uploader)s|%(uploader_url)s", f"scsearch5:{q}"], capture_output=True, text=True, timeout=60)
    account = None
    for line in p.stdout.splitlines():
        name, _, url = line.partition("|")
        if norm(name) == norm(q) and url.startswith("https://soundcloud.com/"):
            account = url.rstrip("/")
            break
    if not account:
        return {"account": None, "sets": []}
    p = subprocess.run(["yt-dlp", "--no-warnings", "--flat-playlist", "-J", "--playlist-end", str(SETS_MAX), account + "/sets"], capture_output=True, text=True, timeout=60)
    try:
        j = json.loads(p.stdout or "{}")
    except ValueError:
        j = {}
    sets = [{"title": (e.get("title") or "")[:200], "url": e.get("url") or ""} for e in (j.get("entries") or [])[:SETS_MAX]
            if e and (e.get("url") or "").startswith("https://soundcloud.com/")]
    return {"account": account, "sets": sets}


FIND_MAX = 12


YT_FIND_MAX = 8


def find_tracks(q):
    """POST /find-tracks {"q"} (owner, 6 Dec: "remixes from SoundCloud in the results: under the song when you search it normally, the top result when
    you search for them"): SoundCloud's tracks for a search through yt-dlp's own SoundCloud search (scsearch, names, links and lengths only, cheap;
    one is downloaded with /ytdl {url} when picked). Answers {tracks: [{title, uploader, url, duration, art, plays, genre}]}."""
    q = (q or "").strip()[:120]
    if len(q) < 2:
        raise ValueError("missing words")
    try:
        fast = fastlink.sc_tracks(q, 30)
        if fast is not None:
            return {"tracks": fast}
    except Exception as e:  # noqa: BLE001 - yt-dlp's search below still answers
        print(f"fast SoundCloud search failed ({e}); yt-dlp instead: {q}", flush=True)
    out = []
    for e in search(q, 15, "scsearch"):
        url = e.get("webpage_url") or e.get("url") or ""
        if not url.startswith("https://soundcloud.com/"):
            continue
        art = ""
        for th in e.get("thumbnails") or []:
            if th.get("id") in ("t500x500", "t300x300", "large"):
                art = th.get("url") or art
                if th.get("id") == "t500x500":
                    break
        out.append({"title": (e.get("title") or "")[:200], "uploader": (e.get("uploader") or "")[:200], "url": url[:400],
                    "duration": float(e.get("duration") or 0), "art": art[:400], "plays": int(e.get("view_count") or 0),
                    "genre": ((e.get("genres") or [""])[0] or "")[:60]})
    return {"tracks": out}


def find_sets(q):
    """POST /find-sets {"q"} (owner, 12 Nov: "…"): anyone's
    public SoundCloud playlists whose name matches, through yt-dlp's own SoundCloud API access (search/playlists; names, links and counts only, cheap;
    their songs are read with /playlist when one is opened). Answers {sets: [{title, url, uploader, tracks, likes, art}]}."""
    q = (q or "").strip()[:120]
    if len(q) < 3:
        raise ValueError("missing name")
    import yt_dlp
    sets = []
    errors = []
    try:
        ydl = yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True})
        ie = ydl.get_info_extractor("SoundcloudSearch")
        ie.initialize()
        r = ie._call_api(ie._API_V2_BASE + "search/playlists", q, query={"q": q, "limit": FIND_MAX, "linked_partitioning": 1}, headers=ie._HEADERS)
        for e in (r.get("collection") or [])[:FIND_MAX]:
            url = (e or {}).get("permalink_url") or ""
            if not url.startswith("https://soundcloud.com/") or "/sets/" not in url:
                continue
            sets.append({"source": "soundcloud", "title": (e.get("title") or "")[:200], "url": url, "uploader": ((e.get("user") or {}).get("username") or "")[:200],
                         "tracks": int(e.get("track_count") or 0), "likes": int(e.get("likes_count") or 0), "art": (e.get("artwork_url") or "")[:400]})
    except Exception as e:  # SoundCloud failing must not lose YouTube's answers
        errors.append("soundcloud: " + str(e)[:200])
    # YouTube playlists with that name (13 Nov: playlist by name for YouTube too): YouTube's own search with its "playlists" filter, names and links only
    try:
        from urllib.parse import quote_plus
        y = yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "extract_flat": True, "playlistend": YT_FIND_MAX})
        r = y.extract_info("https://www.youtube.com/results?search_query=" + quote_plus(q) + "&sp=EgIQAw%253D%253D", download=False)
        for e in (r.get("entries") or [])[:YT_FIND_MAX]:
            url = (e or {}).get("url") or ""
            if not url.startswith("https://www.youtube.com/playlist?list="):
                continue
            sets.append({"source": "youtube", "title": (e.get("title") or "")[:200], "url": url, "uploader": (e.get("channel") or e.get("uploader") or "")[:200],
                         "tracks": int(e.get("playlist_count") or 0), "likes": 0, "art": ""})
    except Exception as e:
        errors.append("youtube: " + str(e)[:200])
    if not sets and errors:
        raise RuntimeError("; ".join(errors))
    return {"sets": sets}


def probe(rel, spectral=False):
    """ffprobe of a file under /data: what the Info panel shows for songs that were just downloaded. [spectral]: also the fake-lossless check
    (spectrum.py) under "spectrum", for an upgrade's new lossless copy (10 Dec)."""
    full = resolve(rel)
    if not os.path.isfile(full):
        raise FileNotFoundError("no such file")
    p = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", full], capture_output=True, text=True, timeout=30)
    j = json.loads(p.stdout or "{}")
    a = next((s for s in j.get("streams", []) if s.get("codec_type") == "audio"), {})
    f = j.get("format", {})
    dur = float(f.get("duration") or a.get("duration") or 0)
    out = {
        "codec": a.get("codec_name", ""),
        "bitrateKbps": int(a.get("bit_rate") or f.get("bit_rate") or 0) // 1000,
        "sampleRate": int(a.get("sample_rate") or 0),
        "bitDepth": int(a.get("bits_per_raw_sample") or a.get("bits_per_sample") or 0),
        "channels": int(a.get("channels") or 0),
        "size": int(f.get("size") or os.path.getsize(full)),
        "durationMs": int(dur * 1000),
    }
    if spectral:
        try:
            out["spectrum"] = spectrum.check(full)
        except Exception as e:  # noqa: BLE001 - no verdict is not a fake
            out["spectrum"] = {"fake": False, "error": str(e)}
    return out


# the tags an upgrade carries from the old file to its new copy (10 Dec: the library fixer corrects tags and covers on the old lossy files, and the
# upgrade must not undo that): the old file's value wins; the sharer's own tag stays only where the old file had none
CARRY = ["artist", "title", "album", "album_artist", "date", "track", "disc"]


def _tags_and_pic(full):
    p = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", full], capture_output=True, text=True, timeout=30)
    j = json.loads(p.stdout or "{}")
    tags = {k.lower(): v for k, v in (j.get("format", {}).get("tags") or {}).items()}
    # an ID3 or MP4 album artist can come under other names
    for alt in ("albumartist", "album artist", "tpe2", "aart"):
        if alt in tags and "album_artist" not in tags:
            tags["album_artist"] = tags[alt]
    # the cover's codec (mjpeg, png, bmp...) when there is one, else None
    pic = next((st.get("codec_name") or "image" for st in j.get("streams", []) if st.get("codec_type") == "video" and (st.get("disposition") or {}).get("attached_pic")), None)
    return tags, pic


def _audio_md5(full):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", full, "-map", "0:a:0", "-f", "md5", "-"], capture_output=True, text=True, timeout=300)
    return p.stdout.strip() if p.returncode == 0 else None


def carry_tags(old_rel, new_rel):
    """POST /carry-tags {"from": old, "to": new}: the old file's tags (CARRY) and its embedded cover onto the new copy, the audio untouched (checked: the
    decoded audio is the same before and after). The new file is rewritten in place through a temporary file next to it."""
    old, new = resolve(old_rel), resolve(new_rel)
    if not os.path.isfile(old) or not os.path.isfile(new):
        raise FileNotFoundError("no such file")
    otags, opic = _tags_and_pic(old)
    _, npic = _tags_and_pic(new)
    base, ext = os.path.splitext(new)
    tmp = base + ".flacie-tags" + ext
    carried, meta = [], []
    for k in CARRY:
        v = otags.get(k)
        if v:
            meta += ["-metadata", f"{k}={v}"]
            carried.append(k)
    if "album_artist" in carried:
        # the sharer's other spellings of it would contradict the one carried
        for alt in ("albumartist", "album artist"):
            meta += ["-metadata", f"{alt}="]

    def attempt(pic, recode):
        # pic: "old" (the old file's cover, which the fixer may have set), "new" (the new copy's own) or None
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", new, "-i", old, "-map", "0:a"]
        if pic == "old":
            cmd += ["-map", "1:v:0", "-disposition:v:0", "attached_pic"]
        elif pic == "new":
            cmd += ["-map", "0:v:0"]
        cmd += ["-map_metadata", "0", "-c", "copy"]
        if recode:
            cmd += ["-c:v", "mjpeg"]   # a cover the new container can't hold as it is (a WMA's or an MP3's BMP / odd picture) becomes a JPEG
        return subprocess.run(cmd + meta + [tmp], capture_output=True, text=True, timeout=120)

    # the cover as it is; else turned into a JPEG; else the new copy's own cover; else none (the tags matter more than the picture)
    # (a cover other than a JPEG or a PNG, a WMA's or an MP3's BMP say, is made a JPEG first: few players show the others in a FLAC)
    tries = (([("old", False)] if opic in ("mjpeg", "png") else []) + [("old", True)] if opic else []) + ([("new", False)] if npic else []) + [(None, False)]
    before = _audio_md5(new)
    p, used = None, None
    try:
        for pic, recode in tries:
            p = attempt(pic, recode)
            if p.returncode == 0 and os.path.isfile(tmp):
                used = pic
                break
        if used is None and (p is None or p.returncode != 0 or not os.path.isfile(tmp)):
            raise RuntimeError("ffmpeg: " + ((p.stderr if p else "") or "")[-300:])
        if not before or _audio_md5(tmp) != before:
            raise RuntimeError("the audio changed while writing the tags")
        os.replace(tmp, new)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return {"ok": True, "tags": carried, "cover": used == "old"}


def find_video(artist, title, dur=0):
    # the same ranked pick the download uses, so streaming and the later lossless file are the same recording
    bt = base_title(title)
    found = search(f"{artist} {bt} official audio") + search(f"{artist} - {bt} topic", 5)
    cands = rank(found, artist, title, dur) or rank(found, artist, title, dur, relaxed=True)
    if not cands:
        raise LookupError("no matching upload")
    return cands[0]["id"]


def fetch_fast(artist, title, dur, dest_noext):
    """YouTube's copy from the link tap-to-ear finds (YouTube Music search, about 0.4 s, or none when it was asked before), fetched in parallel
    1 MB ranges, tagged with ffmpeg: no yt-dlp search or start-up (9 Dec, downloads timed step by step). None when there is no direct link."""
    t0 = time.monotonic(); t = {}
    def mark(step, since):
        t[step] = round((time.monotonic() - since) * 1000)
        return time.monotonic()
    out = fastlink.resolve_link({"artist": artist, "title": title, "durationSec": dur}, lambda a, tt: find_video(a, tt, dur), LINKS, fastlink.ytmusic_search)
    u, total = out.get("streamUrl"), int(out.get("bytes") or 0)
    if not u or total <= 0 or out.get("container") != "m4a" or (dur and out.get("durationSec") and abs(int(out["durationSec"]) - dur) > max(8, dur // 20)):
        return None
    s = mark("link", t0)
    tmp = tempfile.mkdtemp(prefix="fast-")
    try:
        src = os.path.join(tmp, "a.m4a")
        fastlink.fetch_ranges(u, total, src)
        s = mark("fetch", s)
        tagged = os.path.join(tmp, "t.m4a")
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vn", "-c:a", "copy", "-metadata", f"title={title}", "-metadata", f"artist={artist}", tagged],
                           capture_output=True, text=True, timeout=60)
        final = tagged if r.returncode == 0 and os.path.getsize(tagged) > 10_000 else src
        s = mark("tag", s)
        real = real_seconds(final)
        if real < 30 or (dur and abs(real - dur) > max(8, dur // 20)):
            return None
        dest = f"{dest_noext}.m4a"
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copyfile(final, dest + ".part")
        os.replace(dest + ".part", dest)
        mark("file", s)
        ms = round((time.monotonic() - t0) * 1000)
        print(f"fast download {ms} ms {t} {out.get('t')} {total // 1024} KB {artist} - {title}", flush=True)
        return {"ok": True, "ext": "m4a", "source": "youtube", "bytes": os.path.getsize(dest), "durationSec": int(real), "channel": "", "fast": True, "ms": ms}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def fetch_best(artist, title, dur, dest_noext, source="youtube"):
    bt = base_title(title)
    sc = source == "soundcloud"
    if not sc:
        try:
            got = fetch_fast(artist, title, dur, dest_noext)
            if got:
                return got
        except Exception as e:  # noqa: BLE001 - the old path below still has its chance
            print(f"fast download failed ({e}); yt-dlp instead: {artist} - {title}", flush=True)
    t_slow = time.monotonic()
    # SoundCloud (F7): scsearch, and the producer's original file ("download") when the track offers one
    found = search(f"{artist} {bt}", 8, "scsearch") if sc else search(f"{artist} {bt} official audio") + search(f"{artist} - {bt} topic", 5)
    cands = rank(found, artist, title, dur) or rank(found, artist, title, dur, relaxed=True)
    if not cands:
        raise LookupError("no matching upload")
    last = "download failed"
    for c in cands:
        tmp = tempfile.mkdtemp(prefix="ytdl-")
        try:
            url = c.get("webpage_url") or c.get("url") if sc else f"https://www.youtube.com/watch?v={c['id']}"
            p = subprocess.run(["yt-dlp", "--no-warnings", "--no-playlist", "-f", "download/bestaudio" if sc else "bestaudio[ext=m4a]/bestaudio", "--max-filesize", "80M",
                                "-o", os.path.join(tmp, "a.%(ext)s"), url], capture_output=True, text=True, timeout=150)
            files = [f for f in os.listdir(tmp) if f.startswith("a.")]
            if p.returncode != 0 or not files:
                last = (p.stderr or "download failed").strip().splitlines()[-1][:200] if p.stderr.strip() else "download failed"
                continue
            src = os.path.join(tmp, files[0])
            ext = files[0].rsplit(".", 1)[-1]
            if ext == "webm":
                ext = "opus"
            tagged = os.path.join(tmp, "t." + ext)
            r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vn", "-c:a", "copy", "-metadata", f"title={title}", "-metadata", f"artist={artist}", tagged],
                               capture_output=True, text=True, timeout=120)
            final = tagged if r.returncode == 0 and os.path.getsize(tagged) > 10_000 else src
            size = os.path.getsize(final)
            if size < 10_000 or size > MAX_BYTES:
                last = "file size out of range"
                continue
            real = real_seconds(final)
            if preview(real, c.get("duration") or 0):
                last = f"only a {int(real)} s preview"
                continue
            dest = f"{dest_noext}.{ext}"
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            try:
                shutil.copyfile(final, dest + ".part")  # no copystat: the NAS filesystem refuses to take over permissions
                os.replace(dest + ".part", dest)
            except Exception:
                if os.path.exists(dest + ".part"):
                    os.remove(dest + ".part")
                raise
            print(f"yt-dlp download {round((time.monotonic() - t_slow) * 1000)} ms ({source}) {artist} - {title}", flush=True)
            return {"ok": True, "ext": ext, "source": source, "bytes": size, "durationSec": int(real) or c.get("duration") or 0, "channel": c.get("channel") or c.get("uploader") or ""}
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    raise RuntimeError(last)


SAFE = re.compile(r'[\\/:*?"<>|\x00-\x1f]')
TITLE_NOISE = re.compile(r"\s*[(\[](?:official\s*(?:music\s*)?(?:video|audio)|lyrics?(?:\s*video)?|audio|hd|hq|free download|out now)[)\]]", re.I)


def clean_name(s):
    return SAFE.sub(" ", s or "").strip().strip(".")[:120].strip() or "Unknown"


def split_title(title, uploader):
    """"Artist - Title (Remix)" names the artist; otherwise the uploader is the artist (a producer's own remix on their SoundCloud)."""
    t = TITLE_NOISE.sub("", title or "").strip()
    m = re.match(r"^(.+?)\s+[-–—]\s+(.+)$", t)
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return re.sub(r"\s*-\s*Topic$|VEVO$", "", uploader or "", flags=re.I).strip() or "Unknown", t or "Unknown"


def fetch_sc_fast(url, to_dir):
    """A SoundCloud link's own upload from the link tap-to-ear finds (MP3 fetched whole, or the AAC HLS playlist joined by ffmpeg): no yt-dlp
    page read or start-up (9 Dec). None when the track has no direct link (encrypted, preview only), so yt-dlp can say why."""
    t0 = time.monotonic(); t = {}
    def mark(step, since):
        t[step] = round((time.monotonic() - since) * 1000)
        return time.monotonic()
    out = fastlink.soundcloud(url, allow_hls=True)
    if not out.get("streamUrl") or not out.get("title"):
        return None
    s = mark("link", t0)
    artist, title = split_title(out["title"], out.get("uploader") or "")
    a = clean_name(artist)
    rel = "/".join(x for x in [to_dir.strip("/"), a, f"{a} - {clean_name(title)} (SoundCloud)"] if x)
    dest_noext = resolve(rel)
    hls = out.get("protocol") == "hls"
    ext = "m4a" if hls else "mp3"
    for e in ("m4a", "opus", "mp3"):
        if os.path.exists(f"{dest_noext}.{e}"):
            return {"ok": True, "ext": e, "existing": True, "artist": artist, "title": title, "path": f"{rel}.{e}", "durationSec": out.get("durationSec") or 0}
    tmp = tempfile.mkdtemp(prefix="scfast-")
    try:
        tagged = os.path.join(tmp, "t." + ext)
        src = out["streamUrl"]
        if not hls:
            src = os.path.join(tmp, "a.mp3")
            with urllib.request.urlopen(urllib.request.Request(out["streamUrl"], headers={"User-Agent": fastlink.UA}), timeout=60) as r, open(src, "wb") as f:
                shutil.copyfileobj(r, f)
            s = mark("fetch", s)
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vn", "-c:a", "copy", "-metadata", f"title={title}", "-metadata", f"artist={artist}", tagged],
                           capture_output=True, text=True, timeout=120)
        if r.returncode != 0 or not os.path.exists(tagged) or os.path.getsize(tagged) < 10_000:
            return None
        s = mark("join+tag" if hls else "tag", s)
        real = real_seconds(tagged)
        if preview(real, out.get("durationSec") or 0):
            return None
        dest = f"{dest_noext}.{ext}"
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copyfile(tagged, dest + ".part")
        os.replace(dest + ".part", dest)
        mark("file", s)
        ms = round((time.monotonic() - t0) * 1000)
        print(f"fast SoundCloud download {ms} ms {t} {os.path.getsize(dest) // 1024} KB {artist} - {title}", flush=True)
        return {"ok": True, "ext": ext, "artist": artist, "title": title, "path": f"{rel}.{ext}", "durationSec": int(real), "fast": True, "ms": ms}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# More sites a song link may come from (owner, 10 Dec: "…"): FLACie.Core PlaylistLinks.MoreSongSites is the same list, keep them
# matched. Fetched with yt-dlp's own extractor for each site only (--use-extractors all,-generic: never its catch-all, which would fetch any page
# a redirect points at), sound only (-x keeps the codec the site serves).
LINK_SITES = {
    "bandcamp.com": "Bandcamp", "mixcloud.com": "Mixcloud", "audiomack.com": "Audiomack", "audius.co": "Audius", "hearthis.at": "hearthis.at",
    "archive.org": "Internet Archive", "jamendo.com": "Jamendo", "newgrounds.com": "Newgrounds",
    "tiktok.com": "TikTok", "instagram.com": "Instagram", "x.com": "X", "twitter.com": "X", "reddit.com": "Reddit", "redd.it": "Reddit",
    "facebook.com": "Facebook", "fb.watch": "Facebook", "tumblr.com": "Tumblr", "pinterest.com": "Pinterest", "pin.it": "Pinterest",
    "snapchat.com": "Snapchat", "9gag.com": "9GAG", "imgur.com": "Imgur",
    "vimeo.com": "Vimeo", "dailymotion.com": "Dailymotion", "dai.ly": "Dailymotion", "twitch.tv": "Twitch", "kick.com": "Kick",
    "bilibili.com": "Bilibili", "b23.tv": "Bilibili", "nicovideo.jp": "Niconico", "nico.ms": "Niconico", "streamable.com": "Streamable",
    "odysee.com": "Odysee", "rumble.com": "Rumble", "vk.com": "VK", "ok.ru": "OK",
}
SOCIAL_NOISE = re.compile(r"(?:#\w+|@\w+|\|\|+|[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F])")


def link_site(url):
    """The site's name for a link on one of LINK_SITES (https, the site or a subdomain, more than its home page), else None."""
    try:
        u = urllib.parse.urlparse(url)
    except ValueError:
        return None
    h = (u.hostname or "").lower()
    if u.scheme != "https" or not u.path.strip("/") or u.username or u.port:
        return None
    for host, name in LINK_SITES.items():
        if h == host or h.endswith("." + host):
            return name
    return None


def name_from_info(info):
    """Artist and title for a link from another site: the track and artist the site names (Bandcamp, and the sound under a TikTok), else the
    title split as for SoundCloud, with hashtags, @names and emoji taken out."""
    artist = info.get("artist") or ", ".join(info.get("artists") or []) or info.get("creator") or ""
    # (TikTok names a home-made sound "original sound" or "original sound - <user>": that is no song name)
    if info.get("track") and artist and not re.match(r"(?i)^(original sound|som original|sonido original|son original|suono originale)\b", info["track"].strip()):
        return artist.strip(), info["track"].strip()
    title = re.sub(r"\s{2,}", " ", SOCIAL_NOISE.sub(" ", info.get("title") or "")).strip(" -|")
    return split_title(title, info.get("uploader") or info.get("channel") or "")


def fetch_url(url, to_dir):
    """POST /ytdl {"url", "toDir"} (owner, 8 Nov): exactly the song at a SoundCloud or YouTube link, filed as Artist/Artist - Title (SoundCloud|YouTube).ext
    under [to_dir]. Answers the artist and title it was filed under and its path from the library root."""
    site = None if playlist_allowed(url) else link_site(url)
    if not playlist_allowed(url) and not site:
        raise ValueError("not a song link from a site FLACie can get")
    if "soundcloud.com" in (urllib.parse.urlparse(url).hostname or ""):
        try:
            got = fetch_sc_fast(url, to_dir)
            if got:
                return got
        except Exception as e:  # noqa: BLE001 - yt-dlp below still has its chance
            print(f"fast SoundCloud download failed ({e}); yt-dlp instead: {url}", flush=True)
    t_slow = time.monotonic()
    only = ["--use-extractors", "all,-generic"] if site else []
    p = subprocess.run(["yt-dlp", "--no-warnings", "--no-playlist", *only, "-J", url], capture_output=True, text=True, timeout=60)
    if p.returncode != 0:
        raise LookupError((p.stderr or "could not read that link").strip().splitlines()[-1][:200] if (p.stderr or "").strip() else "could not read that link")
    info = json.loads(p.stdout)
    sc = "soundcloud.com" in (urllib.parse.urlparse(url).hostname or "")
    if site:
        artist, title = name_from_info(info)
    else:
        artist, title = split_title(info.get("title") or "", info.get("artist") or info.get("uploader") or info.get("channel") or "")
    a = clean_name(artist)
    rel = "/".join(x for x in [to_dir.strip("/"), a, f"{a} - {clean_name(title)} ({site or ('SoundCloud' if sc else 'YouTube')})"] if x)
    dest_noext = resolve(rel)
    for ext in ("m4a", "opus", "mp3", "webm", "wav", "flac", "aiff", "ogg", "aac"):
        if os.path.exists(f"{dest_noext}.{ext}"):
            return {"ok": True, "ext": ext, "existing": True, "artist": artist, "title": title, "path": f"{rel}.{ext}", "durationSec": int(info.get("duration") or 0)}
    tmp = tempfile.mkdtemp(prefix="ytdl-")
    try:
        fmt = ["-f", "bestaudio[acodec=flac]/bestaudio/best", "-x"] if site else ["-f", "download/bestaudio" if sc else "bestaudio[ext=m4a]/bestaudio"]
        d = subprocess.run(["yt-dlp", "--no-warnings", "--no-playlist", *only, *fmt, "--max-filesize", "80M",
                            "-o", os.path.join(tmp, "a.%(ext)s"), url], capture_output=True, text=True, timeout=170)
        files = [f for f in os.listdir(tmp) if f.startswith("a.") and not f.endswith((".part", ".ytdl"))]
        if d.returncode != 0 or not files:
            raise RuntimeError((d.stderr or "").strip().splitlines()[-1][:200] if (d.stderr or "").strip() else "download failed")
        src = os.path.join(tmp, files[0])
        ext = files[0].rsplit(".", 1)[-1]
        if ext == "webm":
            ext = "opus"
        tagged = os.path.join(tmp, "t." + ext)
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vn", "-c:a", "copy", "-metadata", f"title={title}", "-metadata", f"artist={artist}", tagged],
                           capture_output=True, text=True, timeout=120)
        final = tagged if r.returncode == 0 and os.path.getsize(tagged) > 10_000 else src
        size = os.path.getsize(final)
        if size < 10_000 or size > MAX_BYTES:
            raise RuntimeError("file size out of range")
        real = real_seconds(final)
        if preview(real, info.get("duration") or 0):
            raise RuntimeError(f"only a {int(real)} s preview is public")
        dest = f"{dest_noext}.{ext}"
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        try:
            shutil.copyfile(final, dest + ".part")  # no copystat: the NAS filesystem refuses to take over permissions
            os.replace(dest + ".part", dest)
        except Exception:
            if os.path.exists(dest + ".part"):
                os.remove(dest + ".part")
            raise
        return {"ok": True, "ext": ext, "artist": artist, "title": title, "path": f"{rel}.{ext}", "bytes": size, "durationSec": int(real) or int(info.get("duration") or 0)}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def shazam(clip):
    """What a heard clip is, by Shazam's catalogue (owner, 7 Dec: "…"). Uses shazamio, which talks to
    Shazam's servers the way Shazam's own app does: unofficial, against Shazam's terms like yt-dlp is against YouTube's, and it can stop working when
    Shazam changes; it is updated every start, as yt-dlp is. FLACie asks only when the owner's library has no sure answer. Answers {"found": false}
    or {"found": true, "title", "artist", "album", "cover", "atSec", "isrc", "url"}."""
    import asyncio
    from shazamio import Shazam
    with tempfile.NamedTemporaryFile(suffix=".clip", delete=False) as f:
        f.write(clip)
        raw = f.name
    wav = raw + ".wav"
    try:
        # whatever came (the phone's WAV, a browser's WebM or Ogg) as plain 16 kHz mono WAV, which Shazam's signature reads
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", raw, "-ac", "1", "-ar", "16000", wav], check=True, timeout=30)
        sz = Shazam()
        go = getattr(sz, "recognize", None) or sz.recognize_song
        out = asyncio.run(go(wav))
    finally:
        for x in (raw, wav):
            try:
                os.unlink(x)
            except OSError:
                pass
    t = (out or {}).get("track")
    if not t:
        return {"found": False}
    meta = {m.get("title"): m.get("text") for s in t.get("sections", []) for m in (s.get("metadata") or [])}
    m = (out.get("matches") or [{}])[0]
    return {"found": True, "title": t.get("title", ""), "artist": t.get("subtitle", ""), "album": meta.get("Album", ""),
            "cover": (t.get("images") or {}).get("coverarthq") or (t.get("images") or {}).get("coverart") or "",
            "atSec": m.get("offset") or 0, "isrc": t.get("isrc", ""), "url": t.get("url", "")}


class Handler(http.server.BaseHTTPRequestHandler):
    def _reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.headers.get("X-Api-Key") != API_KEY:
            return self._reply(401, {"error": "unauthorized"})
        if self.path == "/shazam":
            n = int(self.headers.get("Content-Length", 0))
            if n <= 0 or n > 8 * 1024 * 1024:
                return self._reply(400, {"error": "a clip of up to 8 MB"})
            try:
                return self._reply(200, shazam(self.rfile.read(n)))
            except Exception as e:
                return self._reply(502, {"error": str(e)})
        if self.path == "/resolve":
            # tap-to-ear: a playable link in about 0.15 s, no download (docs/HANDOFF-2026-12-08.md)
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                dur = int(body.get("durationSec") or 0)
                find = lambda a, t: find_video(a, t, dur)  # noqa: E731
                # the cold tap races YouTube Music, SoundCloud and YouTube (11 Dec); the one-by-one search stays as the fallback
                out = fastlink.resolve_link(body, find, LINKS, fastlink.ytmusic_search, fastlink.racers(find) if RACE else None)
                if out.get("ms", 0) > 1500:  # over 1.5 s (the web gives up at 2): say which step it was
                    print(f"slow resolve {out.get('ms')} ms {out.get('t')} via {out.get('via')}", flush=True)
                return self._reply(200, out)
            except LookupError as e:
                return self._reply(404, {"error": str(e)})
            except Exception as e:
                fastlink.youtube_said(e)
                return self._reply(502, {"error": str(e)})
        if self.path == "/carry-tags":
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                return self._reply(200, carry_tags(str(body["from"]), str(body["to"])))
            except FileNotFoundError as e:
                return self._reply(404, {"error": str(e)})
            except Exception as e:
                return self._reply(400, {"error": str(e)})
        if self.path == "/probe":
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                return self._reply(200, probe(str(body["path"]), bool(body.get("spectrum"))))
            except FileNotFoundError as e:
                return self._reply(404, {"error": str(e)})
            except Exception as e:
                return self._reply(400, {"error": str(e)})
        if self.path in ("/playlist", "/artist-sets", "/find-sets", "/find-tracks"):
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            except Exception as e:
                return self._reply(400, {"error": str(e)})
            if self.path == "/find-tracks":  # SoundCloud's own search, about 0.3 s: not queued behind playlist reads (9 Dec, remixes took 10 s)
                try:
                    off = min(max(0, int(body.get("offset") or 0)), 2000)
                    fast = fastlink.sc_tracks(str(body.get("q") or "").strip()[:120], 30, off)
                    if fast is not None:
                        return self._reply(200, {"tracks": fast})
                except Exception as e:  # noqa: BLE001 - yt-dlp's search below
                    print(f"fast SoundCloud search failed ({e})", flush=True)
            with GATE:
                try:
                    if self.path == "/find-sets":
                        return self._reply(200, find_sets(str(body.get("q") or "")))
                    if self.path == "/find-tracks":
                        return self._reply(200, find_tracks(str(body.get("q") or "")))
                    return self._reply(200, read_playlist(str(body.get("url") or "")) if self.path == "/playlist" else artist_sets(str(body.get("q") or "")))
                except ValueError as e:
                    return self._reply(400, {"error": str(e)})
                except LookupError as e:
                    return self._reply(404, {"error": str(e)})
                except Exception as e:
                    return self._reply(502, {"error": str(e)})
        if self.path != "/ytdl":
            return self._reply(404, {"error": "not found"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        except Exception as e:
            return self._reply(400, {"error": str(e)})
        if body.get("url"):
            with DL_GATE:
                try:
                    return self._reply(200, fetch_url(str(body["url"]), str(body.get("toDir") or "")))
                except ValueError as e:
                    return self._reply(400, {"error": str(e)})
                except LookupError as e:
                    return self._reply(404, {"error": str(e)})
                except Exception as e:
                    return self._reply(502, {"error": str(e)})
        try:
            artist, title = str(body["artist"]).strip(), str(body["title"]).strip()
            if not artist or not title:
                raise ValueError("artist and title are required")
            dest = resolve(str(body["to"]))
        except Exception as e:
            return self._reply(400, {"error": str(e)})
        source = "soundcloud" if str(body.get("source") or "") == "soundcloud" else "youtube"
        for ext in ("m4a", "opus", "mp3", "webm", "wav", "flac", "aiff"):  # already there: nothing to do
            if os.path.exists(f"{dest}.{ext}"):
                return self._reply(200, {"ok": True, "ext": ext, "existing": True, "bytes": os.path.getsize(f"{dest}.{ext}"), "durationSec": 0, "channel": ""})
        with DL_GATE:
            try:
                self._reply(200, fetch_best(artist, title, int(body.get("durationSec") or 0), dest, source))
            except LookupError as e:
                self._reply(404, {"error": str(e)})
            except Exception as e:
                self._reply(502, {"error": str(e)})

    def log_message(self, format, *args):
        pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


with Server(("0.0.0.0", 8091), Handler) as httpd:
    threading.Thread(target=lambda: (fastlink.warm(), fastlink.keep_warm()), daemon=True).start()
    httpd.serve_forever()
