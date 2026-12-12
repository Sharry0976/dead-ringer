"""End-to-end integration tests for the Dead Ringer Python multiplayer server."""

from __future__ import annotations

import json
import os
import re
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from unittest import mock

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import server  # noqa: E402


class MultiplayerIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        server.ROOMS.clear()
        server.SUBSCRIBERS.clear()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.DeadRingerHandler)
        cls.port = cls.httpd.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def request_json(self, method: str, path: str, body: dict | None = None) -> tuple[int, dict]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            self.base_url + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"} if data is not None else {},
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            # [Previous implementation]
            # return exc.code, json.loads(exc.read().decode("utf-8"))
            try:
                return exc.code, json.loads(exc.read().decode("utf-8"))
            finally:
                exc.close()

    def test_static_pwa_and_client_assets(self) -> None:
        assets = [
            "/",
            "/styles.css",
            "/manifest.webmanifest",
            "/sw.js",
            "/assets/icon.svg",
            "/src/data/prompts.js",
            "/src/engine/gameEngine.js",
            "/src/audio/sfx.js",
            "/src/comms/commsStub.js",
            "/src/comms/onlineClient.js",
            "/src/comms/voiceRtc.js",
            "/src/ui/screens.js",
            "/src/ui/onlineScreens.js",
            "/src/app.js",
            "/api/health",
        ]
        for path in assets:
            with urllib.request.urlopen(self.base_url + path, timeout=5) as resp:
                self.assertEqual(resp.status, 200, f"Expected 200 for {path}")
                self.assertGreater(len(resp.read()), 0, f"Expected non-empty body for {path}")

    def test_full_online_match_with_room_code_privacy_chat_signal_and_ambush(self) -> None:
        # 1. Host creates room
        status, host_res = self.request_json("POST", "/api/rooms", {"name": "Aarav"})
        self.assertEqual(status, 201)
        code = host_res["roomCode"]
        self.assertEqual(len(code), 5)

        sessions = [{"id": host_res["playerId"], "token": host_res["token"], "name": "Aarav"}]

        # 2. Three players join with code
        for name in ("Diya", "Kabir", "Meera"):
            st, res = self.request_json("POST", "/api/rooms/join", {"roomCode": code, "name": name})
            self.assertEqual(st, 200)
            sessions.append({"id": res["playerId"], "token": res["token"], "name": name})

        # 3. Host configures 2 rounds and starts match
        st, _ = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": sessions[0]["id"],
                "token": sessions[0]["token"],
                "action": "updateSettings",
                "settings": {"totalRounds": 2, "ambushRule": "SURVIVE"},
            },
        )
        self.assertEqual(st, 200)

        st, start_res = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": sessions[0]["id"],
                "token": sessions[0]["token"],
                "action": "startMatch",
            },
        )
        self.assertEqual(st, 200)
        self.assertEqual(start_res["state"]["gameState"]["phase"], "SECRET_PHASE")

        # 4. Open SSE stream for a peer to verify real-time signal & state delivery
        sse_url = (
            f"{self.base_url}/api/rooms/events?room={code}"
            f"&playerId={sessions[1]['id']}&token={sessions[1]['token']}"
        )
        sse_resp = urllib.request.urlopen(sse_url, timeout=5)
        try:
            # Read initial state event from SSE
            initial_line = ""
            while True:
                line = sse_resp.readline().decode("utf-8")
                if line.startswith("data: "):
                    initial_line = line[6:]
                    break
            sse_initial = json.loads(initial_line)
            self.assertEqual(sse_initial["viewerId"], sessions[1]["id"])
            # Verify other players' roles are hidden in sanitized state
            others_roles = [
                p["currentRole"] for p in sse_initial["gameState"]["players"] if p["id"] != sessions[1]["id"]
            ]
            self.assertTrue(all(r is None for r in others_roles))

            # Inspect each player's secret role via reconnect/join token call
            roles_by_id = {}
            for s in sessions:
                st, r = self.request_json(
                    "POST",
                    "/api/rooms/join",
                    {"roomCode": code, "name": "", "token": s["token"]},
                )
                self.assertEqual(st, 200)
                roles_by_id[s["id"]] = r["state"]["viewerRole"]

            killer_id = next(pid for pid, role in roles_by_id.items() if role == "KILLER")
            detective_id = next(pid for pid, role in roles_by_id.items() if role == "DETECTIVE")
            civilian_ids = [pid for pid, role in roles_by_id.items() if role == "CIVILIAN"]
            self.assertEqual(len(civilian_ids), 2)

            # 5. Round 1: Killer targets a Civilian; all players submit ready
            victim_target = civilian_ids[0]
            for s in sessions:
                payload = {
                    "roomCode": code,
                    "playerId": s["id"],
                    "token": s["token"],
                    "action": "submitSecretReady",
                }
                if s["id"] == killer_id:
                    payload["targetId"] = victim_target
                st, act_res = self.request_json("POST", "/api/rooms/action", payload)
                self.assertEqual(st, 200)

            self.assertEqual(act_res["state"]["gameState"]["phase"], "CRIME_ANNOUNCEMENT")
            self.assertEqual(act_res["state"]["gameState"]["victimId"], victim_target)

            # 6. Detective starts interrogation
            det_sess = next(s for s in sessions if s["id"] == detective_id)
            st, inter_res = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": det_sess["id"],
                    "token": det_sess["token"],
                    "action": "startInterrogation",
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(inter_res["state"]["gameState"]["phase"], "INTERROGATION")

            # 7. Victim cannot chat during Interrogation (403); living suspect can (200)
            vic_sess = next(s for s in sessions if s["id"] == victim_target)
            st, err_chat = self.request_json(
                "POST",
                "/api/rooms/chat",
                {
                    "roomCode": code,
                    "playerId": vic_sess["id"],
                    "token": vic_sess["token"],
                    "text": "I know who did it!",
                },
            )
            self.assertEqual(st, 403)
            self.assertIn("Victim", err_chat["error"])

            alive_civ_sess = next(s for s in sessions if s["id"] == civilian_ids[1])
            st, ok_chat = self.request_json(
                "POST",
                "/api/rooms/chat",
                {
                    "roomCode": code,
                    "playerId": alive_civ_sess["id"],
                    "token": alive_civ_sess["token"],
                    "text": "I was in the kitchen.",
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(ok_chat["message"]["text"], "I was in the kitchen.")

            # 8. WebRTC signaling relay works
            st, sig_res = self.request_json(
                "POST",
                "/api/rooms/signal",
                {
                    "roomCode": code,
                    "playerId": sessions[0]["id"],
                    "token": sessions[0]["token"],
                    "targetPlayerId": sessions[1]["id"],
                    "kind": "offer",
                    "payload": {"type": "offer", "sdp": "v=0..."},
                },
            )
            self.assertEqual(st, 200)
            self.assertTrue(sig_res["ok"])

            # 9. Detective draws prompt & catches Killer
            st, _ = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": det_sess["id"],
                    "token": det_sess["token"],
                    "action": "drawPrompt",
                },
            )
            self.assertEqual(st, 200)

            st, sum_res = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": det_sess["id"],
                    "token": det_sess["token"],
                    "action": "makeAccusation",
                    "accusedId": killer_id,
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(sum_res["state"]["gameState"]["phase"], "ROUND_SUMMARY")
            r1 = sum_res["state"]["gameState"]["lastRoundResult"]
            self.assertEqual(r1["outcome"], "DETECTIVE_WIN")
            self.assertEqual(r1["scoreDeltas"][detective_id], 600)
            self.assertEqual(r1["scoreDeltas"][killer_id], 0)
            self.assertEqual(r1["scoreDeltas"][victim_target], 200)

            # 10. Round 2: Test Detective Ambush edge case + Wrong Accusation -> Game Over
            st, r2_start = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": sessions[0]["id"],
                    "token": sessions[0]["token"],
                    "action": "proceedRound",
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(r2_start["state"]["gameState"]["currentRound"], 2)

            r2_roles = {}
            for s in sessions:
                _, r = self.request_json(
                    "POST",
                    "/api/rooms/join",
                    {"roomCode": code, "name": "", "token": s["token"]},
                )
                r2_roles[s["id"]] = r["state"]["viewerRole"]

            r2_killer = next(pid for pid, role in r2_roles.items() if role == "KILLER")
            r2_detective = next(pid for pid, role in r2_roles.items() if role == "DETECTIVE")
            r2_civ = next(pid for pid, role in r2_roles.items() if role == "CIVILIAN")

            # Killer targets the Detective -> Ambush Survive!
            for s in sessions:
                payload = {
                    "roomCode": code,
                    "playerId": s["id"],
                    "token": s["token"],
                    "action": "submitSecretReady",
                }
                if s["id"] == r2_killer:
                    payload["targetId"] = r2_detective
                st, r2_crime = self.request_json("POST", "/api/rooms/action", payload)
                self.assertEqual(st, 200)

            self.assertEqual(r2_crime["state"]["gameState"]["phase"], "CRIME_ANNOUNCEMENT")
            self.assertTrue(r2_crime["state"]["gameState"]["ambushOccurred"])
            self.assertIsNone(r2_crime["state"]["gameState"]["victimId"])

            r2_det_sess = next(s for s in sessions if s["id"] == r2_detective)
            self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": r2_det_sess["id"],
                    "token": r2_det_sess["token"],
                    "action": "startInterrogation",
                },
            )
            st, r2_sum = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": r2_det_sess["id"],
                    "token": r2_det_sess["token"],
                    "action": "makeAccusation",
                    "accusedId": r2_civ,
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(r2_sum["state"]["gameState"]["lastRoundResult"]["outcome"], "KILLER_ESCAPED")
            self.assertEqual(r2_sum["state"]["gameState"]["lastRoundResult"]["scoreDeltas"][r2_killer], 1000)

            st, final_res = self.request_json(
                "POST",
                "/api/rooms/action",
                {
                    "roomCode": code,
                    "playerId": sessions[0]["id"],
                    "token": sessions[0]["token"],
                    "action": "proceedRound",
                },
            )
            self.assertEqual(st, 200)
            self.assertEqual(final_res["state"]["gameState"]["phase"], "GAME_OVER")
            self.assertEqual(final_res["state"]["gameState"]["endReason"], "ROUNDS_COMPLETED")
        finally:
            sse_resp.close()

    def test_host_guard_and_settings_parity_over_http(self) -> None:
        status, host_res = self.request_json("POST", "/api/rooms", {"name": "HostPlayer"})
        self.assertEqual(status, 201)
        code = host_res["roomCode"]
        pid = host_res["playerId"]
        tok = host_res["token"]

        # Host can configure maxQuestions=None and custom falseAccusationPenalty
        st, upd = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": pid,
                "token": tok,
                "action": "updateSettings",
                "settings": {
                    "maxQuestions": None,
                    "useFalseAccusationPenalty": True,
                    "falseAccusationPenalty": 100,
                },
            },
        )
        self.assertEqual(st, 200)
        self.assertIsNone(upd["state"]["settings"]["maxQuestions"])
        self.assertEqual(upd["state"]["settings"]["falseAccusationPenalty"], 100)

        # Host cannot deactivate themselves
        st, err = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": pid,
                "token": tok,
                "action": "togglePlayerActive",
                "targetPlayerId": pid,
            },
        )
        self.assertEqual(st, 400)
        self.assertIn("host", err["error"].lower())

    def test_players_can_leave_anytime_over_http(self) -> None:
        _, host_res = self.request_json("POST", "/api/rooms", {"name": "Aarav"})
        code = host_res["roomCode"]
        sessions = [{"id": host_res["playerId"], "token": host_res["token"], "name": "Aarav"}]
        for name in ("Diya", "Kabir", "Meera", "Rohan"):
            _, res = self.request_json("POST", "/api/rooms/join", {"roomCode": code, "name": name})
            sessions.append({"id": res["playerId"], "token": res["token"], "name": name})

        # Host leaves in LOBBY -> p2 becomes host; then Aarav rejoins to keep 5 players
        st, leave_lobby = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": sessions[0]["id"],
                "token": sessions[0]["token"],
                "action": "leaveRoom",
            },
        )
        self.assertEqual(st, 200)
        self.assertTrue(leave_lobby["left"])
        _, rejoin = self.request_json("POST", "/api/rooms/join", {"roomCode": code, "name": "Aarav2"})
        sessions[0] = {"id": rejoin["playerId"], "token": rejoin["token"], "name": "Aarav2"}

        # New host (sessions[1]) starts 5-player match
        st, _ = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": sessions[1]["id"],
                "token": sessions[1]["token"],
                "action": "startMatch",
            },
        )
        self.assertEqual(st, 200)

        roles = {}
        for s in sessions:
            _, r = self.request_json("POST", "/api/rooms/join", {"roomCode": code, "name": "", "token": s["token"]})
            roles[s["id"]] = r["state"]["viewerRole"]

        killer_id = next(pid for pid, role in roles.items() if role == "KILLER")
        det_id = next(pid for pid, role in roles.items() if role == "DETECTIVE")
        civ_id = next(pid for pid, role in roles.items() if role == "CIVILIAN")

        for s in sessions:
            payload = {
                "roomCode": code,
                "playerId": s["id"],
                "token": s["token"],
                "action": "submitSecretReady",
            }
            if s["id"] == killer_id:
                payload["targetId"] = civ_id
            st, _ = self.request_json("POST", "/api/rooms/action", payload)
            self.assertEqual(st, 200)

        det_sess = next(s for s in sessions if s["id"] == det_id)
        st, _ = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": det_sess["id"],
                "token": det_sess["token"],
                "action": "startInterrogation",
            },
        )
        self.assertEqual(st, 200)

        # Detective leaves mid-interrogation (4 active remain) -> ROUND_SUMMARY with DETECTIVE_LEFT
        st, det_leave = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": det_sess["id"],
                "token": det_sess["token"],
                "action": "leaveRoom",
            },
        )
        self.assertEqual(st, 200)
        self.assertTrue(det_leave["left"])

        # Remaining killer inspects state via reconnect
        killer_sess = next(s for s in sessions if s["id"] == killer_id)
        _, after_det_leave = self.request_json(
            "POST",
            "/api/rooms/join",
            {"roomCode": code, "name": "", "token": killer_sess["token"]},
        )
        self.assertEqual(after_det_leave["state"]["gameState"]["phase"], "ROUND_SUMMARY")
        self.assertEqual(after_det_leave["state"]["gameState"]["lastRoundResult"]["outcome"], "DETECTIVE_LEFT")

        # Another player leaves (< 4 active) -> GAME_OVER (EARLY_PLAYER_THRESHOLD)
        st, _ = self.request_json(
            "POST",
            "/api/rooms/action",
            {
                "roomCode": code,
                "playerId": killer_sess["id"],
                "token": killer_sess["token"],
                "action": "leaveRoom",
            },
        )
        self.assertEqual(st, 200)
        civ_sess = next(s for s in sessions if s["id"] == civ_id)
        _, final_check = self.request_json(
            "POST",
            "/api/rooms/join",
            {"roomCode": code, "name": "", "token": civ_sess["token"]},
        )
        self.assertEqual(final_check["state"]["gameState"]["phase"], "GAME_OVER")
        self.assertEqual(final_check["state"]["gameState"]["endReason"], "EARLY_PLAYER_THRESHOLD")

    def test_cors_preflight_and_headers_for_github_pages(self) -> None:
        req_opt = urllib.request.Request(
            self.base_url + "/api/rooms",
            method="OPTIONS",
            headers={
                "Origin": "https://sharry0976.github.io",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        with urllib.request.urlopen(req_opt, timeout=5) as resp:
            self.assertEqual(resp.status, 204)
            self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), "*")
            self.assertIn("POST", resp.headers.get("Access-Control-Allow-Methods", ""))
            self.assertIn("Content-Type", resp.headers.get("Access-Control-Allow-Headers", ""))

        with urllib.request.urlopen(self.base_url + "/api/health", timeout=5) as resp:
            self.assertEqual(resp.status, 200)
            self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), "*")

    def test_ice_servers_endpoint_requires_room_auth_and_reads_env(self) -> None:
        # Unauthenticated requests must be rejected so TURN creds are never exposed publicly
        st_unauth, _ = self.request_json("GET", "/api/ice-servers")
        self.assertEqual(st_unauth, 401)

        _, host_res = self.request_json("POST", "/api/rooms", {"name": "Aarav"})
        code = host_res["roomCode"]
        pid = host_res["playerId"]
        tok = host_res["token"]

        env_patch = {
            "STUN_URLS": "stun:stun.relay.example:80",
            "TURN_URLS": "turn:relay.example:80,turns:relay.example:443?transport=tcp",
            "TURN_USERNAME": "secret_user",
            "TURN_CREDENTIAL": "secret_pass",
        }
        with mock.patch.dict(os.environ, env_patch, clear=False):
            st_ok, data = self.request_json(
                "GET",
                f"/api/ice-servers?room={code}&playerId={pid}&token={tok}",
            )
        self.assertEqual(st_ok, 200)
        servers = data["iceServers"]
        self.assertTrue(any(s.get("urls") == "stun:stun.relay.example:80" for s in servers))
        turn_entries = [s for s in servers if str(s.get("urls", "")).startswith("turn")]
        self.assertEqual(len(turn_entries), 2)
        self.assertTrue(all(s.get("username") == "secret_user" and s.get("credential") == "secret_pass" for s in turn_entries))

    def test_https_server_with_self_signed_cert(self) -> None:
        if not server.find_openssl_bin():
            self.skipTest("OpenSSL binary not found for self-signed cert generation")
        with tempfile.TemporaryDirectory() as tmpdir:
            cert_path, key_path = server.ensure_dev_certificate(tmpdir, ["127.0.0.1"])
            ssl_ctx = server.build_ssl_context(use_ssl=True, cert_file=cert_path, key_file=key_path)
            self.assertIsNotNone(ssl_ctx)
            https_srv = ThreadingHTTPServer(("127.0.0.1", 0), server.DeadRingerHandler)
            https_srv.socket = ssl_ctx.wrap_socket(https_srv.socket, server_side=True)
            t = threading.Thread(target=https_srv.serve_forever, daemon=True)
            t.start()
            try:
                client_ctx = ssl._create_unverified_context()
                url = f"https://127.0.0.1:{https_srv.server_address[1]}/api/health"
                with urllib.request.urlopen(url, context=client_ctx, timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    data = json.loads(resp.read().decode("utf-8"))
                    self.assertTrue(data["ok"])
            finally:
                https_srv.shutdown()
                https_srv.server_close()

    def test_js_engine_and_voice_unit_tests_in_headless_browser(self) -> None:
        browser = None
        for candidate in (
            shutil.which("chrome"),
            shutil.which("msedge"),
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ):
            if candidate and os.path.isfile(candidate):
                browser = candidate
                break
        if not browser:
            self.skipTest("No Chrome/Edge browser found for JS unit tests")

        with tempfile.TemporaryDirectory() as profile_dir:
            proc = subprocess.run(
                [
                    browser,
                    "--headless=new",
                    "--no-sandbox",
                    "--disable-gpu",
                    "--no-first-run",
                    "--disable-extensions",
                    "--disable-background-networking",
                    "--disable-sync",
                    f"--user-data-dir={profile_dir}",
                    "--virtual-time-budget=3000",
                    "--dump-dom",
                    f"{self.base_url}/tests/test_game_engine.html",
                ],
                capture_output=True,
                text=True,
                timeout=45,
                check=False,
            )
        self.assertEqual(proc.returncode, 0, f"Headless browser failed: {proc.stderr}")
        m_pass = re.search(r'data-passed="(\d+)"', proc.stdout)
        m_fail = re.search(r'data-failed="(\d+)"', proc.stdout)
        self.assertIsNotNone(m_pass, f"Missing JS test output in DOM:\n{proc.stdout}")
        self.assertIsNotNone(m_fail, f"Missing JS test failure count in DOM:\n{proc.stdout}")
        passed = int(m_pass.group(1))
        failed = int(m_fail.group(1))
        self.assertEqual(failed, 0, f"JS unit tests failed:\n{proc.stdout}")
        self.assertEqual(passed, 9, f"Unexpected JS test count:\n{proc.stdout}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
