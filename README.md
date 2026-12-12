# Dead Ringer

**Dead Ringer** is a zero-dependency social deduction and rapid-fire interrogation party game inspired by *Raja Mantri Chor Sipahi* (*Chor Police*). Playable **locally on one device (Pass & Play)** or **online across phones, tablets, and laptops** using 5-character room codes, live text chat, and WebRTC voice.

## Features
- **Two Modes in One App:**
  - **Local Pass & Play:** Works completely offline (`file://` or any static server), with optional **Audio Moderator** voice cues.
  - **Online Rooms:** Authoritative Python 3 server (`server.py`) with 5-character room codes, `?room=CODE` invite links, per-player secret role sanitization, simultaneous role reveal, live SSE chat, and peer-to-peer WebRTC voice.
- **Role Safeguards & Rules:**
  - **Detective Ambush:** Choose between **Close Call** (Detective survives; no elimination) or **Crossfire** (random Civilian eliminated).
  - **Victim Silence:** Eliminated Victim is automatically muted in both text chat (`403`) and WebRTC microphone tracks during `INTERROGATION` and `ACCUSATION`.
  - **Configurable Scoring & Length:** Fixed rounds or Target Score (with sudden-death tiebreakers), customizable Killer/Detective/Civilian points, optional customizable False Accusation Penalty, countdown timer, and an 18-card non-repeating interrogation prompt deck.
- **Installable PWA:** Includes `manifest.webmanifest` and `sw.js`.

## Quick Start

### Option 1: Online Multiplayer (Python 3 stdlib, no `pip install` needed)
```powershell
python server.py
```
Open `http://localhost:8000` (or the printed LAN URL on other devices).

#### Enabling Microphone Voice Chat on LAN Mobile Devices
Browsers require a secure context (`https://` or `localhost`) for `navigator.mediaDevices.getUserMedia()`. To enable live WebRTC voice across phones on your local Wi-Fi:
```powershell
python server.py --ssl
```
This auto-generates a local self-signed certificate in `certs/` (when `openssl` is available) and starts HTTPS on port `8000`. You can also supply your own certificate:
```powershell
python server.py --cert path/to/cert.pem --key path/to/key.pem --port 8443
```

### Option 2: Local Pass & Play Only
Open `index.html` directly in any browser, or run any static server:
```powershell
python -m http.server 8000
```

### Option 3: GitHub Pages (Frontend) + Render (Online Backend)
- **Render Backend:** Deploy this repo as a Python Web Service using `render.yaml` (`Start Command: python server.py`, single instance). Your live Render backend (`https://dead-ringer.onrender.com`) also serves the full web app directly.
- **GitHub Pages Frontend:** Enable GitHub Pages on `main` / `/ (root)`. When opened on `*.github.io`, `src/comms/onlineClient.js` automatically connects to `https://dead-ringer.onrender.com` (using CORS + SSE) for Online Rooms, while keeping **Local Pass & Play** available instantly even when the Render free-tier instance is waking up.
- You can override the API origin at runtime via `?api=https://your-backend.example.com`.

#### Private TURN Relay Configuration (Recommended for Mobile Voice)
To keep TURN credentials out of your public repository, configure them as **Environment Variables** on Render (served only to authenticated room players via `GET /api/ice-servers`):
- `STUN_URLS` — optional comma-separated STUN URLs (e.g. `stun:stun.relay.metered.ca:80`)
- `TURN_URLS` — comma-separated TURN/TURNS URLs (e.g. `turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:443,turns:global.relay.metered.ca:443?transport=tcp`)
- `TURN_USERNAME` & `TURN_CREDENTIAL` — your TURN credentials
- *(Alternative)* `METERED_APP_DOMAIN` & `METERED_API_KEY` (to fetch ephemeral Metered credentials server-side), or `ICE_SERVERS_JSON` (full JSON array).

## Running the Test Suite
Run all Python backend unit tests, HTTP/HTTPS + SSE integration tests, and headless browser JS engine/WebRTC unit tests:
```powershell
python -m unittest discover -s tests -v
```
Or open `tests/test_game_engine.html` directly in a browser to inspect the JS unit test results.
