"""Timed lyrics for remixes, written as a .lrc next to the song (Jellyfin and FLACie read it). Python standard library only.

usage: python3 lyrics.py <plan.jsonl> <whisper url> [limit]

For each remix (or edit, slowed, sped up...) with no .lrc yet:
1. LRCLIB's synced lyrics for that exact version and length, when it has them;
2. else the song is heard by Whisper (the local "whisper" service, one song at a time) and its lines are timed from what it hears. Where the
   original song's words are known (LRCLIB, plain), each heard line is swapped for the original's matching line, so the words are spelt right.
A song where Whisper hears almost nothing is an instrumental: no file is written, it is noted in lyrics.log so it is not asked again.
"""
import difflib, json, os, re, sys, time, urllib.parse, urllib.request, uuid

UA = {"User-Agent": "music-library-tidy/1.0"}
VERSION_NOTE = re.compile(r"\s*(?:[(\[][^()\[\]]*[)\]]|\s-\s+[^-]+$)")
JUNK = re.compile(r"(thank you for watching|subtitles by|subscribe|amara\.org|♪+$)", re.I)


def get(url, timeout=20):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except Exception:
            pass
        time.sleep(2 + attempt * 3)
    return None


def lrclib_exact(artist, title, dur):
    q = urllib.parse.urlencode({"artist_name": artist, "track_name": title, "duration": round(dur)})
    j = get("https://lrclib.net/api/get?" + q)
    return j.get("syncedLyrics") if j else None


def original_words(artist, title):
    orig = VERSION_NOTE.sub("", title).strip() or title
    q = urllib.parse.urlencode({"artist_name": artist, "track_name": orig})
    for j in get("https://lrclib.net/api/search?" + q) or []:
        text = j.get("plainLyrics") or re.sub(r"\[\d+:\d+\.\d+\]\s*", "", j.get("syncedLyrics") or "")
        if text and not j.get("instrumental"):
            return [l.strip() for l in text.splitlines() if l.strip()]
    return []


def whisper(url, path):
    boundary = uuid.uuid4().hex
    with open(path, "rb") as f:
        data = f.read()
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio_file\"; filename=\"song{os.path.splitext(path)[1]}\"\r\n"
            f"Content-Type: application/octet-stream\r\n\r\n").encode() + data + f"\r\n--{boundary}--\r\n".encode()
    q = urllib.parse.urlencode({"encode": "true", "task": "transcribe", "output": "json"})
    req = urllib.request.Request(url.rstrip("/") + "/asr?" + q, data=body, headers={**UA, "Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=1800) as r:
        return json.loads(r.read())


def words(s):
    return re.sub(r"[^a-z0-9' ]+", " ", s.lower()).split()


def to_lrc(segments, official):
    lines = []
    for s in segments:
        text = (s.get("text") or "").strip()
        if not text or JUNK.search(text):
            continue
        # the voice filter and "no speech" score both throw away singing over a loud beat (Just Dance hoodtrap: 0.71 on clear vocals)
        if s.get("avg_logprob", 0) < -1.0 or (s.get("no_speech_prob", 0) > 0.9 and s.get("avg_logprob", 0) < -0.6):
            continue
        if official:
            w = " ".join(words(text))
            best = max(official, key=lambda o: difflib.SequenceMatcher(None, w, " ".join(words(o))).ratio())
            if difflib.SequenceMatcher(None, w, " ".join(words(best))).ratio() >= 0.55:
                text = best
        t = float(s.get("start", 0))
        lines.append(f"[{int(t // 60):02d}:{t % 60:05.2f}]{text}")
    return lines


def main(plan, url, limit=None):
    limit = int(limit) if limit else None
    logp = os.path.join(os.path.dirname(plan), "lyrics.log")
    seen = set()
    if os.path.exists(logp):
        for l in open(logp, encoding="utf-8"):
            seen.add(json.loads(l)["path"])
    log = open(logp, "a", encoding="utf-8")
    n = 0
    for line in open(plan, encoding="utf-8"):
        r = json.loads(line)
        p = r["path"]
        if not r.get("remix") or p in seen or not os.path.exists(p):
            continue
        lrc = os.path.splitext(p)[0] + ".lrc"
        if os.path.exists(lrc):
            continue
        artist, title, dur = r["artist"], r["change"].get("title") or r["title"], r.get("duration") or 0
        how, body = None, None
        try:
            synced = lrclib_exact(artist, title, dur) if dur else None
            if synced:
                how, body = "lrclib", synced.strip().splitlines()
            else:
                official = original_words(artist, title)
                t0 = time.time()
                j = whisper(url, p)
                lines = to_lrc(j.get("segments") or [], official)
                if len(lines) < 4:
                    how = "instrumental"
                else:
                    how = "whisper" + ("+words" if official else "")
                    body = lines
                print(f"{how} {time.time() - t0:.0f}s {artist} - {title}", flush=True)
        except Exception as e:
            print("FAIL", p, e, flush=True)
            continue
        if body:
            with open(lrc + ".tmp", "w", encoding="utf-8") as f:
                f.write(f"[ar:{artist}]\n[ti:{title}]\n[re:{how}]\n" + "\n".join(body) + "\n")
            os.replace(lrc + ".tmp", lrc)
        log.write(json.dumps({"path": p, "how": how, "lrc": lrc if body else None}, ensure_ascii=False) + "\n")
        log.flush()
        n += 1
        if limit and n >= limit:
            break
    print("done", n)


if __name__ == "__main__":
    main(*sys.argv[1:])
