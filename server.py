"""Zero-dependency Cross-Platform Multiplayer Server for Dead Ringer.

Serves the static PWA client plus authoritative room-code API, Server-Sent Events
(SSE) real-time push, live text chat, and WebRTC signaling over Python 3 stdlib.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import queue
import shutil
import socket
import ssl
import subprocess
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse
import urllib.request

import server_engine as engine

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

ROOMS_LOCK = threading.RLock()
ROOMS: Dict[str, Dict[str, Any]] = {}
# Map (room_code, player_id) -> list of subscriber queues
SUBSCRIBERS: Dict[Tuple[str, str], List[queue.Queue]] = {}


DEFAULT_PUBLIC_ICE_SERVERS: List[Dict[str, Any]] = [
    {"urls": "stun:stun.l.google.com:19302"},
    {"urls": "stun:stun1.l.google.com:19302"},
]


def get_ice_servers() -> List[Dict[str, Any]]:
    raw_json = os.environ.get("ICE_SERVERS_JSON", "").strip()
    if raw_json:
        try:
            parsed = json.loads(raw_json)
            if isinstance(parsed, list) and parsed:
                return parsed
        except Exception:
            pass

    metered_domain = os.environ.get("METERED_APP_DOMAIN", "").strip()
    metered_key = os.environ.get("METERED_API_KEY", "").strip()
    if metered_domain and metered_key:
        try:
            url = f"https://{metered_domain}/api/v1/turn/credentials?apiKey={metered_key}"
            with urllib.request.urlopen(url, timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data, list) and data:
                    return data
        except Exception:
            pass

    servers: List[Dict[str, Any]] = list(DEFAULT_PUBLIC_ICE_SERVERS)
    stun_urls = [u.strip() for u in os.environ.get("STUN_URLS", "").split(",") if u.strip()]
    for u in stun_urls:
        servers.append({"urls": u})

    turn_urls = [u.strip() for u in os.environ.get("TURN_URLS", "").split(",") if u.strip()]
    turn_user = os.environ.get("TURN_USERNAME", "").strip()
    turn_cred = os.environ.get("TURN_CREDENTIAL", "").strip()
    for u in turn_urls:
        entry: Dict[str, Any] = {"urls": u}
        if turn_user:
            entry["username"] = turn_user
        if turn_cred:
            entry["credential"] = turn_cred
        servers.append(entry)
    return servers


def broadcast_state(room_code: str) -> None:
    with ROOMS_LOCK:
        room = ROOMS.get(room_code)
        if not room:
            return
        targets = [(pid, list(qs)) for (rc, pid), qs in SUBSCRIBERS.items() if rc == room_code]
        for pid, q_list in targets:
            payload = engine.sanitize_state_for_player(room, pid)
            msg = ("state", payload)
            for q in q_list:
                q.put(msg)


def broadcast_chat(room_code: str, entry: Dict[str, Any]) -> None:
    with ROOMS_LOCK:
        targets = [list(qs) for (rc, _pid), qs in SUBSCRIBERS.items() if rc == room_code]
        for q_list in targets:
            for q in q_list:
                q.put(("chat", entry))


def relay_signal(room_code: str, target_player_id: str, signal_payload: Dict[str, Any]) -> None:
    with ROOMS_LOCK:
        q_list = list(SUBSCRIBERS.get((room_code, target_player_id), []))
        for q in q_list:
            q.put(("signal", signal_payload))


def timer_loop() -> None:
    tick_count = 0
    while True:
        time.sleep(1.0)
        tick_count += 1
        changed_rooms: List[str] = []
        with ROOMS_LOCK:
            for code, room in ROOMS.items():
                if engine.tick_room_timer(room):
                    engine.touch_room(room)
                    changed_rooms.append(code)
            if tick_count % 60 == 0:
                removed = engine.cleanup_stale_rooms(ROOMS)
                for code in removed:
                    for key in [k for k in SUBSCRIBERS if k[0] == code]:
                        SUBSCRIBERS.pop(key, None)
        for code in changed_rooms:
            broadcast_state(code)


class DeadRingerHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def log_message(self, format: str, *args: Any) -> None:
        # Keep console output concise
        pass

    def handle(self) -> None:
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
            pass

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        allowed_origin = os.environ.get("ALLOWED_ORIGIN", "*")
        self.send_header("Access-Control-Allow-Origin", allowed_origin)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def guess_type(self, path: str) -> str:
        if path.endswith(".webmanifest"):
            return "application/manifest+json"
        if path.endswith(".js"):
            return "application/javascript; charset=utf-8"
        if path.endswith(".svg"):
            return "image/svg+xml"
        return mimetypes.guess_type(path)[0] or "application/octet-stream"

    def read_json_body(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def send_json(self, status: int, data: Dict[str, Any]) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authenticate(self, room_code: str, player_id: str, token: str) -> Dict[str, Any]:
        room = ROOMS.get(room_code)
        if not room:
            raise KeyError("Room not found.")
        player = engine.find_player(room, player_id)
        if not player or player["token"] != token:
            raise PermissionError("Invalid player session token.")
        return room

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            self.send_json(HTTPStatus.OK, {"ok": True, "rooms": len(ROOMS)})
            return

        if parsed.path == "/api/ice-servers":
            self.handle_ice_servers(parsed.query)
            return

        if parsed.path == "/api/rooms/events":
            self.handle_sse(parsed.query)
            return

        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def handle_ice_servers(self, raw_query: str) -> None:
        params = parse_qs(raw_query)
        room_code = (params.get("room", [""])[0]).strip().upper()
        player_id = (params.get("playerId", [""])[0]).strip()
        token = (params.get("token", [""])[0]).strip()
        with ROOMS_LOCK:
            try:
                self.authenticate(room_code, player_id, token)
            except (KeyError, PermissionError) as exc:
                self.send_json(HTTPStatus.UNAUTHORIZED, {"error": str(exc)})
                return
        self.send_json(HTTPStatus.OK, {"iceServers": get_ice_servers()})

    def handle_sse(self, raw_query: str) -> None:
        params = parse_qs(raw_query)
        room_code = (params.get("room", [""])[0]).strip().upper()
        player_id = (params.get("playerId", [""])[0]).strip()
        token = (params.get("token", [""])[0]).strip()

        with ROOMS_LOCK:
            try:
                room = self.authenticate(room_code, player_id, token)
            except (KeyError, PermissionError) as exc:
                self.send_json(HTTPStatus.UNAUTHORIZED, {"error": str(exc)})
                return

            q: queue.Queue = queue.Queue()
            key = (room_code, player_id)
            SUBSCRIBERS.setdefault(key, []).append(q)
            initial_state = engine.sanitize_state_for_player(room, player_id)

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        def write_event(event_name: str, data: Any) -> None:
            chunk = f"event: {event_name}\ndata: {json.dumps(data)}\n\n".encode("utf-8")
            self.wfile.write(chunk)
            self.wfile.flush()

        try:
            write_event("state", initial_state)
            while True:
                try:
                    event_name, data = q.get(timeout=15.0)
                    write_event(event_name, data)
                except queue.Empty:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError, ssl.SSLError):
            pass
        finally:
            with ROOMS_LOCK:
                lst = SUBSCRIBERS.get(key)
                if lst and q in lst:
                    lst.remove(q)
                    if not lst:
                        SUBSCRIBERS.pop(key, None)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        try:
            body = self.read_json_body()
        except Exception:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON body."})
            return

        if parsed.path == "/api/rooms":
            self.handle_create_room(body)
        elif parsed.path == "/api/rooms/join":
            self.handle_join_room(body)
        elif parsed.path == "/api/rooms/action":
            self.handle_room_action(body)
        elif parsed.path == "/api/rooms/chat":
            self.handle_room_chat(body)
        elif parsed.path == "/api/rooms/signal":
            self.handle_room_signal(body)
        else:
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found."})

    def handle_create_room(self, body: Dict[str, Any]) -> None:
        with ROOMS_LOCK:
            try:
                code = engine.generate_room_code(set(ROOMS.keys()))
                room = engine.create_room(code, body.get("name", ""), body.get("settings"))
                ROOMS[code] = room
                host = room["gameState"]["players"][0]
                state = engine.sanitize_state_for_player(room, host["id"])
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        self.send_json(
            HTTPStatus.CREATED,
            {
                "roomCode": code,
                "playerId": host["id"],
                "token": host["token"],
                "state": state,
            },
        )

    def handle_join_room(self, body: Dict[str, Any]) -> None:
        code = str(body.get("roomCode", "")).strip().upper()
        with ROOMS_LOCK:
            room = ROOMS.get(code)
            if not room:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": f"Room '{code}' not found."})
                return
            try:
                player = engine.join_room(room, body.get("name", ""), body.get("token"))
                engine.touch_room(room)
                state = engine.sanitize_state_for_player(room, player["id"])
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        broadcast_state(code)
        self.send_json(
            HTTPStatus.OK,
            {
                "roomCode": code,
                "playerId": player["id"],
                "token": player["token"],
                "state": state,
            },
        )

    def handle_room_action(self, body: Dict[str, Any]) -> None:
        code = str(body.get("roomCode", "")).strip().upper()
        player_id = str(body.get("playerId", "")).strip()
        token = str(body.get("token", "")).strip()
        action = str(body.get("action", "")).strip()

        leave_result: Optional[Dict[str, Any]] = None
        with ROOMS_LOCK:
            try:
                room = self.authenticate(code, player_id, token)
                if action == "updateSettings":
                    if player_id != room["hostId"]:
                        raise PermissionError("Only the host can change settings.")
                    engine.apply_settings_patch(room["settings"], body.get("settings") or {})
                    if room["gameState"]["phase"] == "LOBBY":
                        room["gameState"]["remainingSeconds"] = room["settings"]["timerSeconds"]
                elif action == "startMatch":
                    engine.start_match(room, player_id)
                elif action == "submitSecretReady":
                    engine.submit_secret_ready(room, player_id, body.get("targetId"))
                elif action == "forceRevealCrime":
                    engine.force_reveal_crime(room, player_id)
                elif action == "startInterrogation":
                    engine.start_interrogation(room, player_id)
                elif action == "drawPrompt":
                    engine.draw_next_prompt(room, player_id)
                elif action == "toggleTimerPause":
                    engine.toggle_timer_pause(room, player_id)
                elif action == "openAccusation":
                    engine.open_accusation(room, player_id)
                elif action == "cancelAccusation":
                    engine.cancel_accusation(room, player_id)
                elif action == "makeAccusation":
                    engine.make_accusation(room, player_id, str(body.get("accusedId", "")))
                elif action == "proceedRound":
                    engine.proceed_round(room, player_id)
                elif action == "togglePlayerActive":
                    engine.toggle_player_active(room, player_id, str(body.get("targetPlayerId", "")))
                elif action == "resetToLobby":
                    engine.reset_to_lobby(room, player_id)
                elif action == "leaveRoom":
                    leave_result = engine.leave_room(room, player_id)
                    SUBSCRIBERS.pop((code, player_id), None)
                    if leave_result["roomEmpty"]:
                        ROOMS.pop(code, None)
                        for key in [k for k in SUBSCRIBERS if k[0] == code]:
                            SUBSCRIBERS.pop(key, None)
                else:
                    raise ValueError(f"Unknown action '{action}'.")

                if not leave_result or not leave_result["roomEmpty"]:
                    engine.touch_room(room)
                state = None if leave_result else engine.sanitize_state_for_player(room, player_id)
            except KeyError as exc:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
                return
            except PermissionError as exc:
                self.send_json(HTTPStatus.FORBIDDEN, {"error": str(exc)})
                return
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        if leave_result:
            if not leave_result["roomEmpty"]:
                if leave_result.get("chatEntry"):
                    broadcast_chat(code, leave_result["chatEntry"])
                broadcast_state(code)
            self.send_json(HTTPStatus.OK, {"ok": True, "left": True, "roomClosed": leave_result["roomEmpty"]})
            return

        broadcast_state(code)
        self.send_json(HTTPStatus.OK, {"ok": True, "state": state})

    def handle_room_chat(self, body: Dict[str, Any]) -> None:
        code = str(body.get("roomCode", "")).strip().upper()
        player_id = str(body.get("playerId", "")).strip()
        token = str(body.get("token", "")).strip()

        with ROOMS_LOCK:
            try:
                room = self.authenticate(code, player_id, token)
                entry = engine.add_chat_message(room, player_id, body.get("text", ""))
                engine.touch_room(room)
            except KeyError as exc:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
                return
            except PermissionError as exc:
                self.send_json(HTTPStatus.FORBIDDEN, {"error": str(exc)})
                return
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        broadcast_chat(code, entry)
        self.send_json(HTTPStatus.OK, {"ok": True, "message": entry})

    def handle_room_signal(self, body: Dict[str, Any]) -> None:
        code = str(body.get("roomCode", "")).strip().upper()
        player_id = str(body.get("playerId", "")).strip()
        token = str(body.get("token", "")).strip()
        target_id = str(body.get("targetPlayerId", "")).strip()

        with ROOMS_LOCK:
            try:
                room = self.authenticate(code, player_id, token)
                if not engine.find_player(room, target_id):
                    raise ValueError("Target peer not found.")
                engine.touch_room(room)
            except KeyError as exc:
                self.send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
                return
            except PermissionError as exc:
                self.send_json(HTTPStatus.FORBIDDEN, {"error": str(exc)})
                return
            except Exception as exc:
                self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        relay_signal(
            code,
            target_id,
            {
                "fromPlayerId": player_id,
                "kind": body.get("kind"),
                "payload": body.get("payload"),
            },
        )
        self.send_json(HTTPStatus.OK, {"ok": True})


def get_lan_ips() -> List[str]:
    ips: List[str] = []
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    return ips


def find_openssl_bin() -> Optional[str]:
    found = shutil.which("openssl")
    if found:
        return found
    for candidate in (
        r"C:\Program Files\Git\usr\bin\openssl.exe",
        r"C:\Program Files (x86)\Git\usr\bin\openssl.exe",
    ):
        if os.path.isfile(candidate):
            return candidate
    return None


def ensure_dev_certificate(cert_dir: str, lan_ips: List[str]) -> Tuple[str, str]:
    cert_path = os.path.join(cert_dir, "cert.pem")
    key_path = os.path.join(cert_dir, "key.pem")
    if os.path.isfile(cert_path) and os.path.isfile(key_path):
        return cert_path, key_path

    openssl_bin = find_openssl_bin()
    if not openssl_bin:
        raise RuntimeError(
            "HTTPS requested without --cert/--key and 'openssl' was not found. "
            "Provide --cert and --key PEM files or install OpenSSL."
        )

    os.makedirs(cert_dir, exist_ok=True)
    unique_ips = []
    for ip in ["127.0.0.1"] + list(lan_ips):
        if ip and ip not in unique_ips:
            unique_ips.append(ip)

    alt_lines = ["DNS.1 = localhost"] + [
        f"IP.{idx + 1} = {ip}" for idx, ip in enumerate(unique_ips)
    ]
    cnf_content = "\n".join(
        [
            "[req]",
            "default_bits = 2048",
            "prompt = no",
            "default_md = sha256",
            "distinguished_name = dn",
            "x509_extensions = v3_req",
            "",
            "[dn]",
            "CN = DeadRinger-LAN",
            "",
            "[v3_req]",
            "subjectAltName = @alt_names",
            "",
            "[alt_names]",
            *alt_lines,
            "",
        ]
    )
    cnf_path = os.path.join(cert_dir, "openssl.cnf")
    with open(cnf_path, "w", encoding="utf-8") as fh:
        fh.write(cnf_content)

    env = dict(os.environ)
    env["MSYS_NO_PATHCONV"] = "1"
    env["OPENSSL_CONF"] = cnf_path

    cmd = [
        openssl_bin,
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-sha256",
        "-days",
        "365",
        "-nodes",
        "-config",
        cnf_path,
        "-keyout",
        key_path,
        "-out",
        cert_path,
    ]
    try:
        subprocess.run(cmd, check=True, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    finally:
        if os.path.isfile(cnf_path):
            os.remove(cnf_path)
    return cert_path, key_path


def build_ssl_context(
    use_ssl: bool = False,
    cert_file: Optional[str] = None,
    key_file: Optional[str] = None,
    lan_ips: Optional[List[str]] = None,
) -> Optional[ssl.SSLContext]:
    if not use_ssl and not cert_file and not key_file:
        return None
    if bool(cert_file) != bool(key_file):
        raise ValueError("Both --cert and --key must be provided together.")
    if not cert_file:
        cert_dir = os.path.join(BASE_DIR, "certs")
        cert_file, key_file = ensure_dev_certificate(cert_dir, lan_ips or get_lan_ips())

    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=cert_file, keyfile=key_file)
    return ctx


def run_server(
    host: str = "0.0.0.0",
    port: int = 8000,
    use_ssl: bool = False,
    cert_file: Optional[str] = None,
    key_file: Optional[str] = None,
) -> None:
    t = threading.Thread(target=timer_loop, daemon=True)
    t.start()
    lan_ips = get_lan_ips()
    ssl_ctx = build_ssl_context(use_ssl=use_ssl, cert_file=cert_file, key_file=key_file, lan_ips=lan_ips)
    httpd = ThreadingHTTPServer((host, port), DeadRingerHandler)
    scheme = "http"
    if ssl_ctx:
        httpd.socket = ssl_ctx.wrap_socket(httpd.socket, server_side=True)
        scheme = "https"

    print(f"Dead Ringer Multiplayer Server running on {scheme}://localhost:{port}")
    for ip in lan_ips:
        print(f"  LAN / Mobile URL: {scheme}://{ip}:{port}")
    if ssl_ctx:
        print("  Note: For self-signed HTTPS on LAN phones, accept the browser certificate warning once to enable WebRTC mic.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Dead Ringer server...")
        httpd.shutdown()


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Dead Ringer Cross-Platform Multiplayer Server")
    parser.add_argument("--host", default="0.0.0.0", help="Bind address (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")), help="Port (default: 8000)")
    parser.add_argument("--ssl", action="store_true", help="Enable HTTPS (auto-generates certs/cert.pem if omitted)")
    parser.add_argument("--cert", default=None, help="Path to TLS certificate PEM file")
    parser.add_argument("--key", default=None, help="Path to TLS private key PEM file")
    return parser.parse_args(argv)


if __name__ == "__main__":
    args = parse_args()
    run_server(
        host=args.host,
        port=args.port,
        use_ssl=args.ssl,
        cert_file=args.cert,
        key_file=args.key,
    )
