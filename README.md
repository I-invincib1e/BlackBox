# BlackBox
Fix a broken server while a teammate calls you. Level 1 has hints. Level 2 has none.
Built for the Sarvam Year-End Hackathon.

## Run (Python 3.9+, no installs)
    export SARVAM_API_KEY=your_key    # Windows PowerShell: $env:SARVAM_API_KEY="your_key"
    python server.py                  # http://localhost:8000
    python -m unittest
Without a key it runs in text mode (no voice or recording).

## Layout
- `scenarios.json` incidents (all data is simulated)
- `game.py` rules
- `sarvam.py` chat, speech-to-text, text-to-speech
- `server.py` HTTP routes
- `static/index.html` UI

## Plan
- [x] Two incidents, text mode, tests
- [ ] Dec 28: test all three Sarvam calls with a real key; fix formats
- [ ] Dec 28: judge the spoken explanation with the LLM (now a keyword check)
- [ ] Dec 29: deploy a live link, record demo, submit

## Limits
The explanation check is keyword matching and can be fooled. Sarvam calls are untested.
