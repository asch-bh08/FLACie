"""FLACie remix studio's job server (docs/PLAN-2026-12-10-remix-studio.md); FLACie Web is its only client (X-Api-Key: the file mover's key, /key).

POST /remix {"path": "music/Artist/Album/01 Song.flac", "style": "bass", "preview": false}  -> {"id", "state"}
     path is relative to the music disk's root (/data here, /media/Movies on frank), as the file mover's paths are.
GET  /remix/<id>        -> {"id", "state": queued|running|done|failed, "stage", "percent", "path" (once done; relative), "lufs", "truePeak", "error"}
GET  /remix/<id>/audio  -> a preview's 10 s FLAC
GET  /health            -> {"ok": true}
After a preview the whole song is split quietly while nothing else waits: the version made next has its longest step behind it.
One job at a time (previews before made versions: they are short and someone is listening), and only while frank has the memory for it.
"""
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import time
import traceback
import uuid
from collections import OrderedDict

import remix

API_KEY = open("/key").read().strip() if os.path.exists("/key") else os.environ.get("REMIX_KEY", "")
ROOT = os.environ.get("REMIX_ROOT", "/data")
CACHE = os.environ.get("REMIX_CACHE", "/cache")
PORT = int(os.environ.get("REMIX_PORT", "8093"))
MIN_FREE_MB = int(os.environ.get("REMIX_MIN_FREE_MB", "2500"))  # Demucs needs about 2 GB; wait while Whisper or the DJ has the memory
KEEP_JOBS = 300

jobs = OrderedDict()
lock = threading.Lock()
wake = threading.Condition(lock)
prep = None  # the song to split ahead, of the last preview


def free_mb():
    try:
        with open("/proc/meminfo") as f:
            m = dict(line.split(":", 1) for line in f)
        return int(m["MemAvailable"].split()[0]) // 1024
    except Exception:
        return 1 << 20


def public(j):
    return {k: j[k] for k in ("id", "state", "stage", "percent", "style", "preview", "path", "title", "lufs", "truePeak", "sourceLufs", "seconds", "error",
                              "queued") if k in j}


def submit(rel, style, preview):
    full = remix.resolve(rel, ROOT)
    if not os.path.isfile(full):
        raise FileNotFoundError("no such song")
    if style not in remix.STYLES:
        raise ValueError("no such style")
    if "(FLACie " in os.path.basename(full):
        raise ValueError("that is a version FLACie made already")
    with lock:
        for j in jobs.values():  # the same ask while it is waiting or being made: the same job
            if j["src"] == full and j["style"] == style and j["preview"] == preview and j["state"] in ("queued", "running"):
                return j
        if not preview:
            name, title = remix.out_name(full, style, remix.probe(full)["tags"])
            made = os.path.join(os.path.dirname(full), name)
            if os.path.exists(made):  # made before: nothing to do
                j = {"id": uuid.uuid4().hex[:12], "src": full, "style": style, "preview": False, "state": "done", "stage": "done", "percent": 100,
                     "path": os.path.relpath(made, ROOT), "title": title, "queued": time.time()}
                jobs[j["id"]] = j
                return j
        j = {"id": uuid.uuid4().hex[:12], "src": full, "style": style, "preview": preview, "state": "queued", "stage": "queued", "percent": 0,
             "queued": time.time()}
        jobs[j["id"]] = j
        while len(jobs) > KEEP_JOBS:
            jobs.popitem(last=False)
        wake.notify_all()
        return j


def ahead_command(full):
    return ["nice", "-n", "19", sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "remix.py"), full, "--split", "--cache", CACHE]


def split_ahead(full, poll=0.5):
    """Splits a song before its version is asked for. Someone asking for that very version waits for this split (it is the work they need, partly done);
    any other ask stops it at once. True when it ran to its end."""
    p = subprocess.Popen(ahead_command(full), stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    said = {"percent": 0}

    def listen():
        for line in p.stderr:
            m = re.fullmatch(r"(\w[\w ]*) (\d+)%", line.strip())
            if m:
                said["percent"] = int(m.group(2))
    threading.Thread(target=listen, daemon=True).start()
    while p.poll() is None:
        with lock:
            waiting = [j for j in jobs.values() if j["state"] == "queued"]
            for j in waiting:
                if j["src"] == full and not j["preview"]:
                    j["stage"], j["percent"] = "stems", said["percent"]
        if any(j["src"] != full or j["preview"] for j in waiting) or free_mb() < MIN_FREE_MB // 3:
            p.kill()
            p.wait()
            return False
        time.sleep(poll)
    return p.returncode == 0


def next_job():
    """The next job, or None when there is only a song to split ahead."""
    with lock:
        while True:
            waiting = [j for j in jobs.values() if j["state"] == "queued"]
            if waiting:
                waiting.sort(key=lambda j: (not j["preview"], j["queued"]))
                return waiting[0]
            if prep:
                return None
            wake.wait(30)


def work():
    global prep
    while True:
        j = next_job()
        if j is None:
            full = prep
            if free_mb() < MIN_FREE_MB:
                time.sleep(5)
                continue
            stopped = os.path.exists(full) and not remix.all_stems(remix.stems_dir(full, CACHE)) and not split_ahead(full)
            with lock:  # stopped for someone else's ask: once more after it, unless another song was previewed since; failed on its own: left
                if prep == full and not (stopped and any(x["state"] == "queued" for x in jobs.values())):
                    prep = None
            continue
        while free_mb() < MIN_FREE_MB:  # frank is short of memory (Whisper, a deploy): the job waits rather than risk it
            j["stage"] = "waiting for memory"
            time.sleep(15)
        j["state"], j["stage"], j["started"] = "running", "starting", time.time()

        try:
            r = run_child(j)
            j.update(r)
            j["path"] = r["path"] if j["preview"] else os.path.relpath(r["path"], ROOT)
            j["state"], j["stage"], j["percent"] = "done", "done", 100
            if j["preview"]:
                prep = j["src"]
            print(f"made {j['style']}{' preview' if j['preview'] else ''} of {os.path.basename(j['src'])} in {r['seconds']} s, "
                  f"{r['lufs']} LUFS (was {r['sourceLufs']}), {r['truePeak']} dBTP", flush=True)
        except Exception as e:  # noqa: BLE001 - the job says why; the worker carries on
            j["state"], j["stage"], j["error"] = "failed", "failed", str(e)[:300]
            print(f"failed {j['style']} of {os.path.basename(j['src'])}: {traceback.format_exc()[-800:]}", flush=True)
        clean_previews()


def run_child(j):
    """The job in a process of its own (remix.py's CLI), so Demucs' memory is all given back when it ends; its progress lines move the job along."""
    cmd = ["nice", "-n", "15", sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "remix.py"), j["src"], j["style"], "--cache", CACHE]
    if j["preview"]:
        cmd += ["--preview", "--out", os.path.join(CACHE, "previews")]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    tail = []
    for line in p.stderr:
        m = re.fullmatch(r"(\w[\w ]*) (\d+)%", line.strip())
        if m:
            j["stage"], j["percent"] = m.group(1), int(m.group(2))
        else:
            tail = (tail + [line.rstrip()])[-6:]
    out = p.stdout.read()
    if p.wait() != 0:
        if p.returncode in (-9, 137):
            raise RuntimeError("frank ran short of memory while making it; try again later")
        raise RuntimeError(" | ".join(t for t in tail if t)[-300:] or f"stopped ({p.returncode})")
    return json.loads(out.strip().splitlines()[-1])


def clean_previews(max_age=3600):
    d = os.path.join(CACHE, "previews")
    try:
        for f in os.listdir(d):
            p = os.path.join(d, f)
            if time.time() - os.path.getmtime(p) > max_age:
                os.remove(p)
    except OSError:
        pass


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

    def do_POST(self):
        if not self._authed():
            return
        if self.path != "/remix":
            return self._reply(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > 64 * 1024:
                return self._reply(413, {"error": "too big"})
            body = json.loads(self.rfile.read(n) or b"{}")
            j = submit(str(body.get("path") or ""), str(body.get("style") or ""), bool(body.get("preview")))
            return self._reply(200, public(j))
        except FileNotFoundError as e:
            return self._reply(404, {"error": str(e)})
        except (ValueError, json.JSONDecodeError) as e:
            return self._reply(400, {"error": str(e)})

    def do_GET(self):
        if self.path == "/health":
            return self._reply(200, {"ok": True})
        if not self._authed():
            return
        m = re.fullmatch(r"/remix/([0-9a-f]{12})(/audio)?", self.path)
        if not m:
            return self._reply(404, {"error": "not found"})
        j = jobs.get(m.group(1))
        if not j:
            return self._reply(404, {"error": "no such job"})
        if not m.group(2):
            out = public(j)
            if j["state"] == "queued":
                with lock:
                    out["ahead"] = sum(1 for x in jobs.values() if x["state"] in ("queued", "running") and x["queued"] < j["queued"])
            if j["preview"]:
                out.pop("path", None)
            return self._reply(200, out)
        if not j["preview"] or j["state"] != "done" or not os.path.isfile(j.get("path", "")):
            return self._reply(404, {"error": "no preview"})
        with open(j["path"], "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "audio/flac")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        pass


class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    threading.Thread(target=work, daemon=True).start()
    with Server(("0.0.0.0", PORT), Handler) as httpd:
        print(f"flacie-remix on {PORT}", flush=True)
        httpd.serve_forever()
