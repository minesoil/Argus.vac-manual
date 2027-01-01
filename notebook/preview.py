"""Loopback-only preview with the Pages path and inert archive responses."""
from argparse import ArgumentParser
from hashlib import sha1
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import re
import sys
from urllib.parse import unquote, urlsplit

from build import clean, load

MOUNT = "/Argus.vac-manual/"
APP = {
    "index.html": "text/html; charset=utf-8",
    "dashboard.js": "text/javascript; charset=utf-8",
    "dashboard.css": "text/css; charset=utf-8",
    "notebook/labs.js": "text/javascript; charset=utf-8",
    "notebook/app.js": "text/javascript; charset=utf-8",
    "notebook/book.css": "text/css; charset=utf-8",
    "notebook/mark.svg": "image/svg+xml",
    "robot_control/navigation-v36/galley-comparison.svg": "image/svg+xml",
}
TYPE = {
    "png":"image/png","jpg":"image/jpeg","jpeg":"image/jpeg","gif":"image/gif",
    "webp":"image/webp","avif":"image/avif","mp4":"video/mp4","json":"application/json",
    "wav":"audio/wav","ogg":"audio/ogg","mp3":"audio/mpeg","m4a":"audio/mp4"
}
TEXT = set("md txt jsonl csv svg xml html htm py sh bat ps1 ini yml yaml urdf kcl ino cpp h c js cjs css conf".split())


class Static(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.serve(False)

    def do_HEAD(self):
        self.serve(True)

    def serve(self, headers_only):
        local = "127.0.0.1:" + str(self.server.server_port)
        if self.headers.get_all("Host") != [local] or not self.path.startswith(MOUNT):
            return self.send_error(404)
        if self.headers.get("Origin") not in (None,"http://"+local):
            return self.send_error(403)
        try:
            url = urlsplit(self.path)
            name = unquote(url.path[len(MOUNT):], errors="strict") or "index.html"
            if url.netloc or url.scheme or name not in self.server.index:
                return self.send_error(404)
            content = clean(name).read_bytes()
        except (ValueError, OSError):
            return self.send_error(404)
        size = len(content)
        entry = self.server.index[name]
        if name != "catalog.json" and entry.get("sha") != sha1(b"blob " + str(size).encode() + b"\0" + content).hexdigest():
            return self.send_error(409, "Rebuild the notebook after reviewing the changed file")
        extension = name.lower().split(".")[-1]
        mime = APP.get(name, TYPE.get(extension, "text/plain; charset=utf-8" if extension in TEXT else "application/octet-stream"))
        bounds = self.headers.get("Range")
        start, end = 0, size-1
        if bounds:
            m = re.fullmatch(r"bytes=(\d+)-(\d*)", bounds)
            if not m:
                return self.send_error(416)
            start = int(m[1])
            end = min(end,int(m[2])) if m[2] else end
            if start > end:
                return self.send_error(416)
        self.send_response(206 if bounds else 200)
        self.send_header("Content-Type",mime)
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Cache-Control","no-store")
        self.send_header("Accept-Ranges","bytes")
        if bounds:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length",str(end-start+1))
        if name not in APP:
            self.send_header("Content-Security-Policy","default-src 'none'; sandbox")
        if mime == "application/octet-stream":
            self.send_header("Content-Disposition","attachment")
        self.end_headers()
        if not headers_only:
            try:
                self.wfile.write(content[start:end+1])
            except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):
                pass


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--port",type=int,default=0)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1",args.port),Static) as server:
        server.index = {r["path"]:r for r in load("catalog.json")["files"]}
        if not set(APP).issubset(server.index):
            sys.exit("Build the reviewed catalog before starting the preview.")
        print(f"http://127.0.0.1:{server.server_port}{MOUNT}",flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
