"""A small, local-only shopping list; entries stay in the user's browser."""
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

PAGE = Path(__file__).with_name("page.html").read_bytes()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            status, kind, body = 200, "text/html; charset=utf-8", PAGE
        elif path == "/health":
            status, kind, body = 200, "text/plain", b"ready"
        else:
            status, kind, body = 404, "text/plain", b"Not found"
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ["PORT"])
    with ThreadingHTTPServer((host, port), Handler) as server:
        server.serve_forever()
