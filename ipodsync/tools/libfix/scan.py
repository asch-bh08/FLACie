"""Read every song's tags in a music folder into one JSON-lines file (read only).

usage: python3 scan.py <music root> <out.jsonl>
Each line: path, format, tags (lower-case keys), has_cover, duration, lrc (a sidecar .lrc exists).
Already-scanned paths (same size + mtime) are kept, so a rerun only reads new or changed files.
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

EXT = {".flac", ".mp3", ".m4a", ".ogg", ".opus", ".wav", ".wma"}


def probe(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", path],
                             capture_output=True, timeout=60).stdout
        j = json.loads(out or b"{}")
    except Exception as e:  # unreadable file: recorded, never touched later
        return {"error": str(e)}
    fmt = j.get("format", {})
    tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
    for s in j.get("streams", []):  # ogg/opus keep tags on the stream
        if s.get("codec_type") == "audio":
            for k, v in (s.get("tags") or {}).items():
                tags.setdefault(k.lower(), v)
    cover = any(s.get("codec_type") == "video" for s in j.get("streams", []))
    return {"format": fmt.get("format_name"), "duration": float(fmt.get("duration") or 0), "tags": tags, "has_cover": cover}


def main(root, out):
    old = {}
    if os.path.exists(out):
        for line in open(out, encoding="utf-8"):
            r = json.loads(line)
            old[r["path"]] = r
    files = []
    for d, _, names in os.walk(root):
        for n in names:
            if os.path.splitext(n)[1].lower() in EXT:
                files.append(os.path.join(d, n))
    files.sort()

    def one(p):
        st = os.stat(p)
        o = old.get(p)
        if o and o.get("size") == st.st_size and o.get("mtime") == int(st.st_mtime):
            return o
        r = {"path": p, "size": st.st_size, "mtime": int(st.st_mtime)}
        r.update(probe(p))
        r["lrc"] = os.path.exists(os.path.splitext(p)[0] + ".lrc")
        return r

    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f, ThreadPoolExecutor(4) as ex:
        for i, r in enumerate(ex.map(one, files)):
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
            if i % 1000 == 0:
                print(i, "/", len(files), flush=True)
    os.replace(tmp, out)
    print("done", len(files))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
