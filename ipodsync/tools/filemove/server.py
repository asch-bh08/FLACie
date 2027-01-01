import errno
import http.server
import json
import time
import mimetypes
import os
import re
import shutil
import socketserver
import tempfile
import urllib.parse
import urllib.request
import urllib.error
import ipaddress
import socket

API_KEY = os.environ.get("API_KEY", "")
if not API_KEY:
    raise SystemExit("API_KEY is empty: give the file mover a key, or anyone could move files (docs/SELF-HOSTING.md, Extras)")
# the music folder everything is filed into (the container mounts the library at /data); FILEMOVE_ROOT moves it for the tests
ROOT = os.path.realpath(os.environ.get("FILEMOVE_ROOT", "/data"))
# where /retire puts an old copy once its Hi-Res copy has been verified: inside the music folder, so it is a move, never a delete. The host empties it.
REPLACED = ".flacie-replaced"
# what this file mover can do, for GET /health: FLACie Web's upgrade worker only swaps files when "retire" is listed (an older file mover without it
# would leave two copies of a song in the library)
ROUTES = ["move", "fetch", "probe", "carry-tags", "ytdl", "file", "retire", "purge", "playlist", "artist-sets", "find-sets", "find-tracks", "shazam", "resolve"]
MAX_FETCH = 700 * 1024 * 1024
# the yt-dlp helper (tools/ytdl), when there is one
YTDL_BASE = os.environ.get("YTDL_URL", "http://172.17.0.1:8091").rstrip("/")


def put(src, dst):
    """Moves a file to its name in one step, or not at all. From another disk (slskd's downloads often are) it is copied first, beside its place as .part: a disk
    that ran full on the way left half a song in the library under its finished name (24 Dec)."""
    try:
        os.rename(src, dst)
        return
    except OSError as e:
        if e.errno != errno.EXDEV:
            raise
    tmp = dst + ".part"
    try:
        shutil.copy2(src, tmp)
        os.replace(tmp, dst)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise
    os.remove(src)


def failed(e, code):
    """(status, words) for an error: a full disk is 507, so FLACie says that and not "not found"."""
    full = isinstance(e, OSError) and e.errno in (errno.ENOSPC, errno.EDQUOT)
    return (507, {"error": "no space left on the music disk"}) if full else (code, {"error": str(e)})


def check_public(url):
    p = urllib.parse.urlparse(url)
    if p.scheme != "https" or not p.hostname:
        raise ValueError("only https URLs")
    for info in socket.getaddrinfo(p.hostname, p.port or 443, proto=socket.IPPROTO_TCP):
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise ValueError("address not allowed")


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Handler(http.server.BaseHTTPRequestHandler):
    def _reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authed(self):
        if self.headers.get("X-Api-Key") != API_KEY:
            self._reply(401, {"error": "unauthorized"})
            return False
        return True

    def _resolve(self, rel):
        full = os.path.normpath(os.path.join(ROOT, rel.lstrip("/")))
        if not full.startswith(ROOT + os.sep):
            raise ValueError("path escapes root")
        return full

    def do_POST(self):
        if not self._authed():
            return
        if self.path in ("/ytdl", "/probe", "/carry-tags", "/playlist", "/artist-sets", "/find-sets", "/find-tracks", "/shazam", "/resolve"):
            self._forward(self.path)
            return
        if self.path == "/fetch":
            self._fetch()
            return
        if self.path == "/retire":
            self._retire()
            return
        if self.path == "/purge":
            self._purge()
            return
        if self.path != "/move":
            self._reply(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length", 0))
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            src = self._resolve(body["from"])
            dst = self._resolve(body["to"])
            if not os.path.isfile(src):
                raise FileNotFoundError(f"source not found: {body['from']}")
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            put(src, dst)
            self._reply(200, {"ok": True})
        except Exception as e:
            self._reply(*failed(e, 400))

    def _forward(self, path):
        """POST /ytdl, /probe, /carry-tags (an upgrade's old tags and cover onto its new copy, 10 Dec), /playlist, /artist-sets, /find-sets, /find-tracks, /shazam (a heard clip, as bytes; 7 Dec) and /resolve (a stream link, 9 Dec): forwards to the flacie-ytdl container (yt-dlp and ffprobe). The caller's key is passed on as is."""
        length = int(self.headers.get("Content-Length", 0))
        data = self.rfile.read(length)
        try:
            req = urllib.request.Request(YTDL_BASE + path, data=data, method="POST", headers={"X-Api-Key": self.headers.get("X-Api-Key", ""), "Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=240) as r:
                self._reply(r.status, json.loads(r.read() or b"{}"))
        except urllib.error.HTTPError as e:
            try:
                self._reply(e.code, json.loads(e.read() or b"{}"))
            except Exception:
                self._reply(e.code, {"error": "yt-dlp service error"})
        except Exception as e:
            self._reply(502, {"error": "yt-dlp service unavailable: " + str(e)})

    def _purge(self):
        """POST /purge {"days": 30}: empties the holding folder (.flacie-replaced) of files moved there over that many days ago (F23.4: a clean-up
        that moved the wrong file can be undone for a month). Nothing outside the holding folder is ever touched."""
        length = int(self.headers.get("Content-Length", 0))
        try:
            days = max(1, int((json.loads(self.rfile.read(length) or b"{}")).get("days") or 30))
        except Exception as e:
            self._reply(400, {"error": str(e)})
            return
        held = os.path.join(ROOT, REPLACED)
        cutoff = time.time() - days * 86400
        removed = 0
        for dirpath, _, files in os.walk(held):
            for f in files:
                p = os.path.join(dirpath, f)
                try:
                    if os.path.realpath(p).startswith(os.path.realpath(held) + os.sep) and os.path.getmtime(p) < cutoff:
                        os.remove(p)
                        removed += 1
                except OSError:
                    pass
        self._reply(200, {"ok": True, "removed": removed})

    def _retire(self):
        """POST /retire {"path": "Artist/Artist - Title.m4a"}: moves a file of the music folder into .flacie-replaced/ (same subfolders), for a song
        whose better copy has been filed and verified. Nothing is deleted: the host empties .flacie-replaced when it likes. A file of the same name
        already there keeps its place and this one gets a number. Paths outside the music folder, folders, the music folder itself and files already
        in .flacie-replaced are refused."""
        length = int(self.headers.get("Content-Length", 0))
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            rel = str(body.get("path") or "").strip()
            if rel.replace("\\", "/").strip("/") in ("", "."):
                raise ValueError("missing path")
            src = self._resolve(rel)
            inside = os.path.relpath(src, ROOT).replace(os.sep, "/")
            if inside == REPLACED or inside.startswith(REPLACED + "/"):
                raise ValueError("already retired")
        except Exception as e:
            self._reply(400, {"error": str(e)})
            return
        if not os.path.isfile(src):
            self._reply(404, {"error": f"not found: {rel}"})
            return
        try:
            dst = os.path.join(ROOT, REPLACED, inside)
            base, ext = os.path.splitext(dst)
            n = 1
            while os.path.exists(dst):
                n += 1
                dst = f"{base} ({n}){ext}"
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            put(src, dst)
            self._reply(200, {"ok": True, "to": os.path.relpath(dst, ROOT).replace(os.sep, "/")})
        except Exception as e:
            self._reply(*failed(e, 500))

    def _fetch(self):
        """POST /fetch {"url": "https://...", "to": "relative/path.ext"}: downloads a public https file straight into the library.
        Used for the open sources (Internet Archive, Jamendo, Audius). Refuses private/loopback addresses (also after redirects),
        non-https URLs and files over MAX_FETCH; it comes in on the fast disk (the temp folder) and is put in the library only when complete (4x3)."""
        length = int(self.headers.get("Content-Length", 0))
        tmp = None
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            url = body["url"]
            dst = self._resolve(body["to"])
            if os.path.exists(dst):
                self._reply(200, {"ok": True, "existing": True})
                return
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix="fetch-")
            os.close(fd)
            opener = urllib.request.build_opener(SafeRedirect)
            check_public(url)
            req = urllib.request.Request(url, headers={"User-Agent": "FLACie/1.0 (personal music player)"})
            total = 0
            with opener.open(req, timeout=60) as r, open(tmp, "wb") as out:
                while True:
                    chunk = r.read(65536)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_FETCH:
                        raise ValueError("file too large")
                    out.write(chunk)
            if total < 10_000:
                raise ValueError("file too small to be a song")
            os.chmod(tmp, 0o644)   # (a temp file is private to its maker; Jellyfin has to read the song)
            put(tmp, dst)
            self._reply(200, {"ok": True, "bytes": total})
        except Exception as e:
            if tmp and os.path.exists(tmp):
                os.remove(tmp)
            self._reply(*failed(e, 400))

    def do_GET(self):
        if not self._authed():
            return
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/health":
            self._reply(200, {"ok": True, "routes": ROUTES})
            return
        if parsed.path != "/file":
            self._reply(404, {"error": "not found"})
            return
        try:
            rel = urllib.parse.parse_qs(parsed.query).get("path", [None])[0]
            if not rel:
                raise ValueError("missing path")
            full = self._resolve(rel)
            if not os.path.isfile(full):
                raise FileNotFoundError(f"not found: {rel}")
        except FileNotFoundError as e:
            # gone (swapped for a better copy, moved): 404, so a player knows to look for the song's other copy
            self._reply(404, {"error": str(e)})
            return
        except Exception as e:
            self._reply(400, {"error": str(e)})
            return

        size = os.path.getsize(full)
        content_type = mimetypes.guess_type(full)[0] or "application/octet-stream"
        range_header = self.headers.get("Range")
        start, end = 0, size - 1
        status = 200
        if range_header:
            m = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    start = int(m.group(1))
                    end = int(m.group(2)) if m.group(2) else size - 1
                else:
                    start = size - int(m.group(2))
                    end = size - 1
                status = 206
        length = end - start + 1

        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        with open(full, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(65536, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                remaining -= len(chunk)

    def log_message(self, format, *args):
        pass


class ThreadingServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    with ThreadingServer(("0.0.0.0", 8090), Handler) as httpd:
        httpd.serve_forever()
