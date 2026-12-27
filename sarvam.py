"""Thin Sarvam API wrapper using only the standard library."""
import json, os, uuid, urllib.request

BASE = "https://api.sarvam.ai"

def _post(path, body, content_type):
    req = urllib.request.Request(BASE + path, data=body, headers={
        "api-subscription-key": os.environ["SARVAM_API_KEY"], "Content-Type": content_type})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)

def _json(path, payload):
    return _post(path, json.dumps(payload).encode(), "application/json")

def teammate(text, language):
    """Rephrase a scripted line as a stressed teammate in the chosen language."""
    system = (f"You are a stressed engineering teammate on a call. Say this in {language}, "
              "in at most two short sentences. Keep technical words in English. Add no new facts.")
    out = _json("/v1/chat/completions", {"model": "sarvam-105b-conversations", "messages": [
        {"role": "system", "content": system}, {"role": "user", "content": text}]})
    return out["choices"][0]["message"]["content"]

def speak(text, code):
    out = _json("/text-to-speech", {"text": text, "target_language_code": code, "model": "bulbul:v3"})
    return out["audios"][0]

def transcribe(audio):
    mark = uuid.uuid4().hex
    body = (f'--{mark}\r\nContent-Disposition: form-data; name="model"\r\n\r\nsaaras:v3\r\n'
            f'--{mark}\r\nContent-Disposition: form-data; name="file"; filename="a.webm"\r\n'
            'Content-Type: audio/webm\r\n\r\n').encode() + audio + f"\r\n--{mark}--\r\n".encode()
    return _post("/speech-to-text", body, f"multipart/form-data; boundary={mark}")["transcript"]
