"""Work out what each song's tags and cover should be (changes nothing): reads scan.jsonl, writes plan.jsonl + a summary.

usage: python3 plan.py <scan.jsonl> <plan.jsonl> [cache.json]

The rules (owner, 10 Dec):
- a song filed on a compilation ("Love Songs 2020", "Now 84", album artist "Various Artists") gets its own album: the artist's album it is on
  first, else its single or EP, never another compilation. Album, album artist, year, track and disc number and the cover all follow.
- a song with no cover gets its album's cover.
- a remix (or edit, slowed, sped up...) is its own thing: its title says so, it keeps its own cover, and it is never moved onto the original's album.
- a field is only filled in when missing or clearly wrong; nothing else is touched. WMA files are left alone (tags can't be written safely).
Catalogue: Deezer's public API (no key), cached in cache.json so a rerun asks nothing twice.
"""
import json, os, re, sys, time, unicodedata
import requests

VERSION = re.compile(r"\b(remix|flip|edit|bootleg|rework|vip|mashup|mash-up|hoodtrap|jerk|jersey|sped\s*up|slowed|nightcore|phonk|refix|re-?edit|bass\s*boosted|amapiano|drill|garage|dnb|d&b|drum\s*(?:and|&|n)\s*bass|hardtekk|hardstyle|reverb)\b", re.I)
# "radio edit" / "single edit" are the song itself, not someone's version of it
PLAIN_EDIT = re.compile(r"\b(radio|single|album|clean|explicit|original)\s+(edit|version|mix)\b", re.I)
COMP_NAME = re.compile(r"\b(now that'?s what i call|now \d+|various|ministry of sound|hits?|anthems?|summer|party|workout|karaoke|tribute|love songs|greatest|classics|collection|compilation|essentials|the best of|best of the|\d{4} (?:hits|mix))\b", re.I)
NOT_ALBUM = re.compile(r"\b(karaoke|instrumental|live at|live from|tribute|made famous|cover|lullaby|8-bit|piano version)\b", re.I)
WRITABLE = (".flac", ".mp3", ".m4a", ".ogg", ".opus")


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\s*[(\[].*?[)\]]", "", s)
    s = re.sub(r"\s+-\s+.*$", "", s)
    s = re.sub(r"\b(feat|ft|featuring)\b.*$", "", s)
    s = s.replace("&", "and")
    return re.sub(r"[^a-z0-9]+", "", s)


def lead(artist):
    """The act itself for album artist: only guests come off (feat., ft., with, x, commas), so "Mumford & Sons" stays whole."""
    return re.split(r"\s*(?:,|;| x | feat\.? | ft\.? | featuring | with |/)\s*", artist or "", flags=re.I)[0].strip()


def same_act(name, artist):
    """A release or track artist is this song's act: the whole lead name, or its first name before "&"/"and"."""
    n = norm(name)
    return bool(n) and n in (norm(lead(artist)), norm(primary(artist)))


def primary(artist):
    return re.split(r"\s*(?:,|;|&| x | feat\.? | ft\.? | featuring | and | with |/)\s*", artist or "", flags=re.I)[0].strip()


def is_remix(title):
    t = PLAIN_EDIT.sub("", title or "")
    return bool(VERSION.search(t))


def notes(s):
    return re.findall(r"[(\[]([^()\[\]]+)[)\]]", s or "") + re.findall(r"\s-\s+([^-]+)$", s or "")


class Deezer:
    def __init__(self, path):
        self.path = path
        self.c = json.load(open(path)) if path and os.path.exists(path) else {}
        self.last = 0
        self.n = 0

    def get(self, url):
        if url in self.c:
            return self.c[url]
        for attempt in range(4):
            wait = 0.15 - (time.time() - self.last)
            if wait > 0:
                time.sleep(wait)
            self.last = time.time()
            try:
                r = requests.get(url, timeout=20, headers={"User-Agent": "music-library-tidy/1.0"})
                j = r.json()
                if isinstance(j, dict) and j.get("error", {}).get("code") == 4:  # quota: wait and ask again
                    time.sleep(5)
                    continue
                self.c[url] = j
                self.n += 1
                if self.n % 200 == 0:
                    self.save()
                return j
            except Exception:
                time.sleep(2 + attempt * 3)
        return None

    def save(self):
        if self.path:
            json.dump(self.c, open(self.path + ".tmp", "w"))
            os.replace(self.path + ".tmp", self.path)

    def search(self, artist, title):
        q = requests.utils.quote(f'artist:"{artist}" track:"{title}"')
        j = self.get(f"https://api.deezer.com/search?q={q}&limit=25") or {}
        return j.get("data") or []

    def album(self, aid):
        return self.get(f"https://api.deezer.com/album/{aid}") or {}

    def track(self, tid):
        return self.get(f"https://api.deezer.com/track/{tid}") or {}

    def album_search(self, artist, album):
        q = requests.utils.quote(f'artist:"{artist}" album:"{album}"')
        j = self.get(f"https://api.deezer.com/search/album?q={q}&limit=10") or {}
        return j.get("data") or []


def main_act(acts):
    """The act on at least half of a folder's album's songs, or None."""
    if not acts:
        return None
    top = max(set(acts), key=acts.count)
    return top if acts.count(top) * 2 >= len(acts) else None


def many_acts(acts):
    """4+ different acts and none on half the songs: a compilation however it is named."""
    return len(set(acts)) >= 4 and main_act(acts) is None


def is_comp_album(a):
    if not a:
        return True
    if a.get("record_type") == "compile":
        return True
    art = (a.get("artist") or {}).get("name", "")
    return "various" in art.lower()


def own_release(dz, artist, title, dur, remix):
    """The song's own release on Deezer: (track, album), album first, then EP, then single; never a compilation."""
    want_t = norm(title)
    best = None
    for tr in dz.search(primary(artist), title if remix else re.sub(r"\s*[(\[].*?[)\]]", "", title).strip() or title):
        if not same_act((tr.get("artist") or {}).get("name"), artist):
            continue
        tt = tr.get("title", "")
        if norm(tt) != want_t or is_remix(tt) != remix:
            continue
        if remix and norm(" ".join(notes(tt))) != norm(" ".join(notes(title))):
            continue
        if dur and tr.get("duration") and abs(tr["duration"] - dur) > (8 if not remix else 4):
            continue
        a = dz.album((tr.get("album") or {}).get("id"))
        if is_comp_album(a) or NOT_ALBUM.search(a.get("title", "")) or not same_act((a.get("artist") or {}).get("name"), artist):
            continue
        rank = {"album": 0, "ep": 1, "single": 2}.get(a.get("record_type"), 3)
        key = (rank, a.get("release_date") or "9999")
        if best is None or key < best[0]:
            best = (key, tr, a)
    return (best[1], best[2]) if best else (None, None)


def tag(t, *names):
    for n in names:
        if t.get(n):
            return t[n].strip()
    return ""


def main(scan, out, cache=None):
    rows = [json.loads(l) for l in open(scan, encoding="utf-8")]
    rows = [r for r in rows if "error" not in r]
    # folders whose songs share one album tag but come from many artists: a compilation however it is named
    by_dir = {}
    for r in rows:
        t = r["tags"]
        by_dir.setdefault((os.path.dirname(r["path"]), tag(t, "album")), []).append(norm(primary(tag(t, "artist"))))
    dz = Deezer(cache)
    counts = {}
    with open(out, "w", encoding="utf-8") as f:
        for i, r in enumerate(rows):
            if i % 500 == 0:
                print(i, "/", len(rows), counts, flush=True)
                dz.save()
            p, t = r["path"], r["tags"]
            ext = os.path.splitext(p)[1].lower()
            artist, title, album, aa = tag(t, "artist"), tag(t, "title"), tag(t, "album"), tag(t, "album_artist", "albumartist", "album artist")
            base = os.path.splitext(os.path.basename(p))[0]
            change, why = {}, []
            # no real artist ("Unknown", "Unknown artist", none): the file name's "Artist - Title" (after any "Unknown - " and track number)
            if norm(artist) in ("", "unknown", "unknownartist", "variousartists"):
                parts = [x.strip() for x in re.sub(r"^(unknown( artist)?\s+-\s+)", "", re.sub(r"^\d{1,2}[\s.-]+", "", base), flags=re.I).split(" - ") if x.strip()]
                if len(parts) >= 2 and norm(parts[0]) not in ("", "unknown", "unknownartist"):
                    change["artist"], change["title"] = parts[0], " - ".join(parts[1:])
                    if norm(aa) in ("", "unknown", "unknownartist"):
                        change["album_artist"] = lead(parts[0])
                    why.append("artist unknown -> from the file name")
                    artist, title = change["artist"], change["title"]
            # remix said in the file name but not the title (SoundCloud saves): the title gets the version note
            fname_notes = [n for n in notes(base) if is_remix(n)]
            remix = is_remix(title) or bool(fname_notes)
            if title and not is_remix(title) and fname_notes and norm(title) and norm(title) in norm(base):
                change["title"] = f"{title} ({fname_notes[-1].strip()})"
                why.append("remix named in the file name only")
                title = change["title"]
            if not artist or not title:
                counts["no artist/title"] = counts.get("no artist/title", 0) + 1
                continue
            comp = ("various" in aa.lower()
                    or (album and COMP_NAME.search(album) and not same_act(aa, artist)
                        and not (aa and main_act(by_dir.get((os.path.dirname(p), album), [])) == norm(primary(aa))))
                    or many_acts(by_dir.get((os.path.dirname(p), album), [])))
            if comp and album:
                tr, a = own_release(dz, artist, title, r.get("duration"), remix)
                if a:
                    full = dz.track(tr["id"])
                    change.update({"album": a["title"], "album_artist": (a.get("artist") or {}).get("name") or lead(artist)})
                    if a.get("release_date"):
                        change["date"] = a["release_date"][:4]
                    if full.get("track_position"):
                        change["track"] = str(full["track_position"])
                    if full.get("disk_number"):
                        change["disc"] = str(full["disk_number"])
                    change["cover"] = a.get("cover_xl")
                    change["kind"] = a.get("record_type")
                    why.append(f"on compilation '{album}' -> own {a.get('record_type')} '{a['title']}'")
                else:
                    why.append(f"on compilation '{album}': no own release found, left")
            elif not r.get("has_cover"):
                if remix:
                    tr, a = own_release(dz, artist, title, r.get("duration"), True)
                else:
                    a = None
                    if album:
                        for c in dz.album_search(primary(aa or artist), album):
                            if norm((c.get("artist") or {}).get("name")) == norm(primary(aa or artist)) and norm(c.get("title")) == norm(album):
                                a = c
                                break
                    if not a:
                        tr, a = own_release(dz, artist, title, r.get("duration"), False)
                if a and a.get("cover_xl"):
                    change["cover"] = a["cover_xl"]
                    why.append("no cover -> " + ("the remix's own" if remix else "its album's"))
            if not aa and not comp and "album_artist" not in change and album:
                change["album_artist"] = lead(artist)
                why.append("album artist missing")
            if change and ext not in WRITABLE:
                why.append("not written: " + ext)
                change = {"skip": True, **change}
            if change or remix:
                f.write(json.dumps({"path": p, "remix": remix, "duration": r.get("duration"), "artist": artist, "title": title,
                                    "lrc": r.get("lrc"), "had_cover": r.get("has_cover"), "change": change, "why": why}, ensure_ascii=False) + "\n")
            for w in why:
                k = w.split(":")[0].split("'")[0].split("->")[0].strip()
                counts[k] = counts.get(k, 0) + 1
            if remix:
                counts["remixes"] = counts.get("remixes", 0) + 1
    dz.save()
    print("done", counts)


if __name__ == "__main__":
    main(*sys.argv[1:])
