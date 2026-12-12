import os
from http.server import BaseHTTPRequestHandler, HTTPServer

MARKER = b"PocketHost CF-P02 synthetic Python fixture"

class Handler(BaseHTTPRequestHandler):
    def respond(self, send_body):
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(MARKER)))
        self.end_headers()
        if send_body:
            self.wfile.write(MARKER)

    def do_GET(self):
        self.respond(True)

    def do_HEAD(self):
        self.respond(False)

HTTPServer((os.environ["HOST"], int(os.environ["PORT"])), Handler).serve_forever()
