# Dead Ringer — Technical Architecture

## 1. Design Goals
- **Zero-dependency runtime:** Runs offline as a local Pass-and-Play web app (`file://` or static HTTP) and online via a zero-dependency Python 3 stdlib multiplayer server (`python server.py`).
- **Strict separation of concerns:** Pure game rules & state transitions live in `src/engine/gameEngine.js` (local) and `server_engine.py` (authoritative online rooms), decoupled from DOM rendering (`src/ui/`) and transport/comms (`src/comms/`).
- **Privacy-first online sync:** `server_engine.py` runs `sanitize_state_for_player` per connected client so secret roles remain hidden until `ROUND_SUMMARY`.

## 2. Directory Layout
```text
Dead Ringer/
├── GDD.md                          # Core Game Design Document
├── README.md                       # Quickstart, LAN/HTTPS voice guide & test instructions
├── index.html                      # Application shell, PWA tags & ordered script loader
├── manifest.webmanifest            # Standalone PWA manifest
├── sw.js                           # Network-first app-shell service worker (excludes /api/)
├── styles.css                      # Noir party-game theme & responsive layout
├── server.py                       # Zero-dependency Python HTTP/HTTPS + SSE + API server
├── server_engine.py                # Authoritative multiplayer room state machine & sanitization
├── assets/
│   └── icon.svg                    # Vector app icon
├── src/
│   ├── data/
│   │   └── prompts.js              # 18-card interrogation question deck
│   ├── engine/
│   │   └── gameEngine.js           # Local pure state machine, scoring, ambush & leaver rules
│   ├── audio/
│   │   └── sfx.js                  # Web Audio API sound effects + optional TTS cueing
│   ├── comms/
│   │   ├── commsStub.js            # Local pass-and-play permissions & alibi log
│   │   ├── onlineClient.js         # REST + EventSource (SSE) room client & session reconnect
│   │   └── voiceRtc.js             # WebRTC peer-to-peer mesh audio & Victim auto-muting
│   ├── ui/
│   │   ├── screens.js              # Local pass-and-play phase renderers & modals
│   │   └── onlineScreens.js        # Online lobby, simultaneous secret reveal, chat & voice dock
│   └── app.js                      # Unified controller wiring local/online modes, timers & storage
├── tests/
│   ├── test_game_engine.html       # Browser-runnable JS engine, comms & WebRTC unit tests
│   ├── test_server_engine.py       # Python unit tests for server_engine.py edge cases
│   └── test_multiplayer.py         # End-to-end HTTP/HTTPS, SSE, chat & headless JS test suite
└── docs/
    ├── ARCHITECTURE.md             # This document
    ├── ROADMAP.md                  # Completed phases & future enhancements
    └── reports/                    # Step-by-step progress & verification reports
```

## 3. State & Phase Flow
- **Local Pass-and-Play:** `SETUP` → `ROLE_REVEAL` → (`CRIME_AUDIO_SELECT` if Audio Moderator) → `CRIME_ANNOUNCEMENT` → `INTERROGATION` → `ACCUSATION` → `ROUND_SUMMARY` → (`ROLE_REVEAL` or `GAME_OVER`)
- **Online Multiplayer:** `LOBBY` → `SECRET_PHASE` → `CRIME_ANNOUNCEMENT` → `INTERROGATION` → `ACCUSATION` → `ROUND_SUMMARY` → (`SECRET_PHASE` or `GAME_OVER`)

## 4. Voice & Chat Architecture
- **Text Chat (`/api/rooms/chat` + SSE `chat`):** Live room chat feed enforced server-side by `add_chat_message` (`403 Forbidden` for the eliminated Victim during `INTERROGATION` and `ACCUSATION`).
- **Voice Channel (`src/comms/voiceRtc.js` + `/api/rooms/signal`):** Peer-to-peer WebRTC mesh audio with deterministic initiator rules, late-joiner `voice-ready` renegotiation, ICE buffering, and automatic Victim mic track muting (`roleForcedMuted`) during `INTERROGATION` and `ACCUSATION`. Requires `localhost` or HTTPS (`python server.py --ssl`).
