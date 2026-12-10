"""Write plan.jsonl's changes into the songs: tags and cover, the audio copied untouched (no re-encode).

usage: python3 apply.py <plan.jsonl> <backup dir> <music root> [limit]
       python3 apply.py --restore <applied.jsonl>      (puts every backed-up file back)

Each file is first copied whole into the backup dir (same relative path), the new file is written next to it as a temp file, checked (same audio
codec, same length, the new tags there) and only then swapped in. Every file written is logged to <backup dir>/applied.jsonl.
"""
import json, os, shutil, subprocess, sys, tempfile, urllib.request

KEYS = {"artist": "artist", "title": "title", "album": "album", "album_artist": "album_artist", "date": "date", "track": "track", "disc": "disc"}
# other spellings of album artist that would otherwise sit next to the new one
OLD_AA = ["album artist", "albumartist", "ALBUM ARTIST"]


def probe(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", p], capture_output=True).stdout or b"{}")
    a = next((s for s in j.get("streams", []) if s.get("codec_type") == "audio"), {})
    tags = {k.lower(): v for k, v in ((j.get("format") or {}).get("tags") or {}).items()}
    for k, v in (a.get("tags") or {}).items():
        tags.setdefault(k.lower(), v)
    return a.get("codec_name"), float((j.get("format") or {}).get("duration") or 0), tags, any(s.get("codec_type") == "video" for s in j.get("streams", []))


def fetch(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "music-library-tidy/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r, open(dest, "wb") as f:
        data = r.read()
        if len(data) < 2000 or data[:3] != b"\xff\xd8\xff":  # not a jpeg
            raise ValueError("cover is not a jpeg")
        f.write(data)


def write(path, change, tmpdir):
    ext = os.path.splitext(path)[1].lower()
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", path]
    cover = None
    if change.get("cover") and ext in (".flac", ".mp3", ".m4a"):
        cover = os.path.join(tmpdir, "cover.jpg")
        fetch(change["cover"], cover)
        cmd += ["-i", cover, "-map", "0:a", "-map", "1:0"]
    else:
        cmd += ["-map", "0:a", "-map", "0:v?"]
    cmd += ["-c", "copy", "-map_metadata", "0"]
    for k, tk in KEYS.items():
        if change.get(k):
            cmd += ["-metadata", f"{tk}={change[k]}"]
    if change.get("album_artist"):
        for o in OLD_AA:
            cmd += ["-metadata", f"{o}="]
    if cover:
        cmd += ["-disposition:v:0", "attached_pic", "-metadata:s:v:0", "comment=Cover (front)", "-metadata:s:v:0", "title=Cover"]
    if ext == ".mp3":
        cmd += ["-id3v2_version", "3"]
    out = os.path.join(os.path.dirname(path), ".libfix-tmp" + ext)
    cmd += [out]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[-300:])
    return out


def check(old, new, change):
    oc, od, _, _ = probe(old)
    nc, nd, nt, ncov = probe(new)
    if nc != oc:
        raise RuntimeError(f"codec changed {oc} -> {nc}")
    if abs(nd - od) > 0.5:
        raise RuntimeError(f"length changed {od} -> {nd}")
    for k in ("title", "album"):
        if change.get(k) and nt.get(k, "").strip() != change[k].strip():
            raise RuntimeError(f"{k} not written")
    if change.get("cover") and os.path.splitext(old)[1].lower() in (".flac", ".mp3", ".m4a") and not ncov:
        raise RuntimeError("cover not written")


def main(plan, backup, root, limit=None):
    limit = int(limit) if limit else None
    os.makedirs(backup, exist_ok=True)
    log = open(os.path.join(backup, "applied.jsonl"), "a", encoding="utf-8")
    done = set()
    if os.path.exists(os.path.join(backup, "applied.jsonl")):
        for l in open(os.path.join(backup, "applied.jsonl"), encoding="utf-8"):
            done.add(json.loads(l)["path"])
    n = bad = 0
    with tempfile.TemporaryDirectory() as tmpdir:
        for line in open(plan, encoding="utf-8"):
            row = json.loads(line)
            ch = {k: v for k, v in row["change"].items() if k != "kind"}
            if not ch or ch.get("skip") or row["path"] in done:
                continue
            p = row["path"]
            if not os.path.exists(p):
                continue
            bk = os.path.join(backup, "files", os.path.relpath(p, root))
            new = None
            try:
                os.makedirs(os.path.dirname(bk), exist_ok=True)
                if not os.path.exists(bk):
                    shutil.copyfile(p, bk)
                new = write(p, ch, tmpdir)
                check(p, new, ch)
                os.replace(new, p)
                log.write(json.dumps({"path": p, "backup": bk, "change": ch}, ensure_ascii=False) + "\n")
                log.flush()
                n += 1
            except Exception as e:
                bad += 1
                print("FAIL", p, e, flush=True)
                if new and os.path.exists(new):
                    os.remove(new)
            if n % 100 == 0 and n:
                print("written", n, "failed", bad, flush=True)
            if limit and n >= limit:
                break
    print("done written", n, "failed", bad)


def restore(applied):
    for l in open(applied, encoding="utf-8"):
        r = json.loads(l)
        if os.path.exists(r["backup"]):
            shutil.copyfile(r["backup"], r["path"])
    print("restored")


if __name__ == "__main__":
    if sys.argv[1] == "--restore":
        restore(sys.argv[2])
    else:
        main(*sys.argv[1:])
