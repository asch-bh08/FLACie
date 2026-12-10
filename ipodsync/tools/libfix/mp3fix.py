"""The MP3s apply.py had to leave: rewriting them through ffmpeg dropped the LAME/Xing header that holds their exact length (they came out
~0.5 s longer), so its check refused them. Here only the ID3 tag at the front is rewritten (mutagen); every byte of audio after it stays.

usage: python3 mp3fix.py <plan.jsonl> <backup dir> <music root>

Same rules as apply.py: a whole-file backup first, the edit made on a temp copy, checked, then swapped in, and logged to <backup dir>/applied.jsonl
(so `apply.py --restore` puts these back too). The check: the bytes after the ID3v2 tag (less any ID3v1 tag at the end) are identical.
"""
import json, os, shutil, sys, tempfile

from mutagen.id3 import ID3, ID3NoHeaderError, APIC, TALB, TIT2, TPE1, TPE2, TDRC, TRCK, TPOS, TXXX

from apply import fetch

FRAMES = {"artist": TPE1, "title": TIT2, "album": TALB, "album_artist": TPE2, "date": TDRC, "track": TRCK, "disc": TPOS}


def audio_bytes(path):
    """The file less its ID3v2 tag at the front and an ID3v1 tag at the end: what must not change."""
    data = open(path, "rb").read()
    start = 0
    if data[:3] == b"ID3" and len(data) > 10:
        size = (data[6] << 21) | (data[7] << 14) | (data[8] << 7) | data[9]
        start = 10 + size + (10 if data[5] & 0x10 else 0)
    end = len(data) - 128 if data[-128:-125] == b"TAG" else len(data)
    return data[start:end]


def tag(path, change, tmpdir):
    try:
        t = ID3(path)
    except ID3NoHeaderError:
        t = ID3()
    for k, frame in FRAMES.items():
        if change.get(k):
            t.setall(frame.__name__, [frame(encoding=1, text=[str(change[k])])])
    if change.get("album_artist"):
        for key in list(t.keys()):
            if key.startswith("TXXX:") and key[5:].lower().replace(" ", "") in ("albumartist",):
                del t[key]
    if change.get("cover"):
        cover = os.path.join(tmpdir, "cover.jpg")
        fetch(change["cover"], cover)
        t.delall("APIC")
        t.add(APIC(encoding=3, mime="image/jpeg", type=3, desc="Cover", data=open(cover, "rb").read()))
    t.save(path, v2_version=3, v1=1)


def main(plan, backup, root):
    os.makedirs(backup, exist_ok=True)
    applied = os.path.join(backup, "applied.jsonl")
    done = set()
    if os.path.exists(applied):
        done = {json.loads(l)["path"] for l in open(applied, encoding="utf-8")}
    log = open(applied, "a", encoding="utf-8")
    n = bad = 0
    with tempfile.TemporaryDirectory() as tmpdir:
        for line in open(plan, encoding="utf-8"):
            row = json.loads(line)
            p = row["path"]
            ch = {k: v for k, v in row["change"].items() if k != "kind"}
            if not ch or ch.get("skip") or p in done or not p.lower().endswith(".mp3") or not os.path.exists(p):
                continue
            bk = os.path.join(backup, "files", os.path.relpath(p, root))
            tmp = os.path.join(os.path.dirname(p), ".libfix-tmp.mp3")
            try:
                os.makedirs(os.path.dirname(bk), exist_ok=True)
                if not os.path.exists(bk):
                    shutil.copyfile(p, bk)
                shutil.copyfile(p, tmp)
                tag(tmp, ch, tmpdir)
                if audio_bytes(tmp) != audio_bytes(p):
                    raise RuntimeError("audio bytes changed")
                got = ID3(tmp)
                if ch.get("title") and str(got.get("TIT2")) != ch["title"]:
                    raise RuntimeError("title not written")
                if ch.get("cover") and not got.getall("APIC"):
                    raise RuntimeError("cover not written")
                os.replace(tmp, p)
                log.write(json.dumps({"path": p, "backup": bk, "change": ch, "how": "mutagen"}, ensure_ascii=False) + "\n")
                log.flush()
                n += 1
            except Exception as e:  # noqa: BLE001 - one bad file never stops the rest; the original stays as it was
                bad += 1
                print("FAIL", p, e, flush=True)
                if os.path.exists(tmp):
                    os.remove(tmp)
    print("done written", n, "failed", bad)


if __name__ == "__main__":
    main(*sys.argv[1:])
