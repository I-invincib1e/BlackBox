"""Run: python server.py  then open http://localhost:8000"""
import json, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import game, sarvam

PAGE = Path(__file__).parent / "static" / "index.html"
LANGS = {"en-IN": "English", "hi-IN": "Hindi"}

def voice(line, code):
    """Fall back to the scripted text if there is no key or Sarvam fails."""
    if not os.environ.get("SARVAM_API_KEY"):
        return {"text": line, "audio": None}
    try:
        said = sarvam.teammate(line, LANGS[code])
        return {"text": said, "audio": sarvam.speak(said, code)}
    except Exception as err:
        print("Sarvam error:", err)
        return {"text": line, "audio": None}

class Handler(BaseHTTPRequestHandler):
    def send(self, data, kind="application/json", status=200):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            self.send(PAGE.read_bytes(), "text/html; charset=utf-8")
        else:
            self.send({"error": "not found"}, status=404)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size > 3_000_000:
                return self.send({"error": "too large"}, status=413)
            raw = self.rfile.read(size)
            if self.path == "/transcribe":
                return self.send({"text": sarvam.transcribe(raw)})
            d = json.loads(raw)
            if self.path == "/start":
                s = game.public(d["level"])
                return self.send(s | voice(s["call"], d["lang"]))
            if self.path == "/evidence":
                return self.send({"text": game.evidence(d["level"], d["kind"])})
            if self.path == "/hint":
                tip = game.hint(d["level"], d["used"])
                return self.send(voice(tip or "No help this time. You've got this.", d["lang"]))
            if self.path == "/fix":
                return self.send(game.check(d["level"], d["fix"], d["reason"]))
            self.send({"error": "not found"}, status=404)
        except Exception as err:
            print("Request failed:", err)
            self.send({"error": "request failed"}, status=400)

if __name__ == "__main__":
    print("http://localhost:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
