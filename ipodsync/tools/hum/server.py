"""FLACie hum-to-search helper (queue 1b5, docs/hum-design.md); FLACie Web is its only client (X-Api-Key: the file mover's key, /key).

POST /match   body: a recording (webm, ogg, wav...)  -> {"songs": [{"path": "Music/Artist/Album/01 Song.flac", "score": 0.9}, ...]}
              paths are relative to the music disk's root (/data here, /media/Movies on frank), as the remix helper's are.
GET  /status  -> {"indexed", "total", "building"}
GET  /health  -> {"ok": true}
The tune of every song is worked out once, slowly, newest songs first, at the lowest priority, and kept under /cache/index; a stopped
helper carries on where it was.
"""
import hashlib
import http.server
import json
import os
import socketserver
import tempfile
import threading
import time
import traceback

import numpy as np

import hum

API_KEY = open("/key").read().strip() if os.path.exists("/key") else os.environ.get("HUM_KEY", "")
ROOT = os.environ.get("HUM_ROOT", "/data")
MUSIC = os.environ.get("HUM_MUSIC", "music,Music")   # the folders under ROOT that hold the library (frank: music has it all)
CACHE = os.environ.get("HUM_CACHE", "/cache")
PORT = int(os.environ.get("HUM_PORT", "8094"))
AUDIO = (".flac", ".mp3", ".m4a", ".ogg", ".opus", ".wav", ".aac")

index = {}          # relative path -> steps
state = {"total": 0, "building": False}
lock = threading.Lock()


def key_of(rel):
    return hashlib.sha1(rel.encode()).hexdigest()


def store_path(rel):
    return os.path.join(CACHE, "index", key_of(rel) + ".json")


def save(rel, mtime, steps):
    os.makedirs(os.path.join(CACHE, "index"), exist_ok=True)
    tmp = store_path(rel) + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"path": rel, "mtime": mtime, "steps": [int(x) for x in steps]}, f)
    os.replace(tmp, store_path(rel))


def load_all():
    d = os.path.join(CACHE, "index")
    if not os.path.isdir(d): return
    for name in os.listdir(d):
        if not name.endswith(".json"): continue
        try:
            with open(os.path.join(d, name)) as f: o = json.load(f)
            with lock: index[o["path"]] = np.array(o["steps"], dtype=np.int8)
        except (OSError, ValueError, KeyError):
            pass


def songs_newest_first():
    out, seen = [], []
    for top in MUSIC.split(","):
      d = os.path.join(ROOT, top.strip())
      # the same folder twice (a disk that ignores case) is walked once
      if not os.path.isdir(d) or any(os.path.samefile(d, x) for x in seen): continue
      seen.append(d)
      for dirpath, _, files in os.walk(d):
        for fn in files:
            if fn.lower().endswith(AUDIO):
                full = os.path.join(dirpath, fn)
                try: out.append((os.path.getmtime(full), os.path.relpath(full, ROOT).replace(os.sep, "/")))
                except OSError: pass
    out.sort(reverse=True)
    return out


def build(melody=hum.melody, pause=0.0):
    """Work out every song not yet indexed (or changed since). [melody] is swapped in tests."""
    state["building"] = True
    try:
        todo = songs_newest_first()
        state["total"] = len(todo)
        for mtime, rel in todo:
            p = store_path(rel)
            if os.path.exists(p):
                try:
                    with open(p) as f:
                        if json.load(f).get("mtime") == mtime: continue
                except (OSError, ValueError): pass
            try:
                s = hum.steps(melody(os.path.join(ROOT, rel)))
            except Exception:
                traceback.print_exc(); s = np.zeros(0, int)
            save(rel, mtime, s)
            with lock: index[rel] = np.array(s, dtype=np.int8)
            if pause: time.sleep(pause)
    finally:
        state["building"] = False


def builder():
    while True:
        try: build()
        except Exception: traceback.print_exc()
        time.sleep(6 * 3600)   # new songs are picked up a few times a day


class Handler(http.server.BaseHTTPRequestHandler):
    def _reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authed(self):
        if not API_KEY or self.headers.get("X-Api-Key") != API_KEY:
            self._reply(401, {"error": "unauthorized"})
            return False
        return True

    def do_GET(self):
        if self.path == "/health": return self._reply(200, {"ok": True})
        if not self._authed(): return
        if self.path == "/status":
            with lock: n = len(index)
            return self._reply(200, {"indexed": n, "total": state["total"], "building": state["building"]})
        return self._reply(404, {"error": "not found"})

    def do_POST(self):
        if not self._authed(): return
        if self.path != "/match": return self._reply(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length", 0))
        if n <= 0 or n > 8 * 1024 * 1024: return self._reply(413, {"error": "send a recording up to 8 MB"})
        data = self.rfile.read(n)
        with tempfile.NamedTemporaryFile(suffix=".rec", delete=False) as f:
            f.write(data); tmp = f.name
        try:
            q = hum.steps(hum.melody(tmp, seconds=30))
            with lock: idx = dict(index)
            hits = hum.match(q, idx)
            return self._reply(200, {"songs": [{"path": k, "score": s} for k, s in hits], "steps": len(q)})
        except Exception as e:
            traceback.print_exc()
            return self._reply(400, {"error": "couldn't hear a tune in that"})
        finally:
            try: os.remove(tmp)
            except OSError: pass

    def log_message(self, format, *args):
        pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    load_all()
    threading.Thread(target=builder, daemon=True).start()
    with Server(("0.0.0.0", PORT), Handler) as httpd:
        print(f"flacie-hum on {PORT}, {len(index)} songs indexed", flush=True)
        httpd.serve_forever()
