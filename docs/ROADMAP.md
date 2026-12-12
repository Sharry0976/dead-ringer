# Dead Ringer — Roadmap

## Phase 1: Playable Local Pass-and-Play Prototype (Completed)
- Zero-dependency web app (`index.html`, `styles.css`, `src/`)
- Complete round loop: Setup, Pass-and-Play Role Reveal + Blind Kill, Audio Moderator mode, Detective Ambush (`SURVIVE` / `CROSSFIRE`), Interrogation Timer & 18-card Prompt Deck, Accusation, Scoring, False Accusation Penalty, Manage Players, and Podium
- Synthesized Web Audio SFX, optional TTS cueing, & `localStorage` persistence

## Phase 2: Online Multiplayer & Room Sync (Completed)
- Zero-dependency Python 3 stdlib authoritative server (`server.py` + `server_engine.py`)
- 5-character room codes, invite links (`?room=CODE`), and `sessionStorage` reconnect tokens
- Sanitized per-player SSE snapshots (`EventSource`) hiding other players' roles until `ROUND_SUMMARY`
- Simultaneous `SECRET_PHASE` where the Killer picks a target on their own device

## Phase 3: In-Game Text Chat & PWA Support (Completed)
- Live room chat via `/api/rooms/chat` and SSE `chat` events
- Server-enforced Victim muting (`403 Forbidden`) during `INTERROGATION` & `ACCUSATION`
- Installable PWA manifest (`manifest.webmanifest`), icon, and offline-capable app-shell service worker (`sw.js`)

## Phase 4: Real-Time WebRTC Voice & LAN HTTPS (Completed)
- Peer-to-peer WebRTC mesh (`src/comms/voiceRtc.js`) relayed via `/api/rooms/signal`
- Late-joiner renegotiation (`voice-ready` / `voice-leave`), ICE candidate buffering, and automatic role-aware Victim track muting
- Optional TLS mode (`python server.py --ssl` or `--cert` / `--key`) for LAN mobile microphone access

## Phase 5: Future Enhancements (Planned)
- Custom user prompt packs and room host transfer on disconnect
- Optional SFU relay for very large lobbies (12+ players)
- Match history export and tournament/multi-match stats
