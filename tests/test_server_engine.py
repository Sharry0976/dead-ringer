"""Unit tests for Dead Ringer server_engine.py edge cases and rules."""

from __future__ import annotations

import os
import sys
import time
import unittest

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import server_engine as engine  # noqa: E402


def make_four_player_room(settings: dict | None = None) -> dict:
    room = engine.create_room("ABCDE", "Aarav", settings)
    for name in ("Diya", "Kabir", "Meera"):
        engine.join_room(room, name)
    return room


class ServerEngineUnitTests(unittest.TestCase):
    def test_prompts_have_18_unique_entries(self) -> None:
        self.assertEqual(len(engine.PROMPTS), 18)
        ids = {p["id"] for p in engine.PROMPTS}
        self.assertEqual(len(ids), 18)

    def test_settings_patch_validates_enums_and_clamps_numbers(self) -> None:
        room = engine.create_room("ABCDE", "Host")
        engine.apply_settings_patch(
            room["settings"],
            {
                "winCondition": "BOGUS",
                "ambushRule": "BOGUS",
                "totalRounds": -3,
                "targetScore": 10,
                "timerSeconds": 5,
                "killerPoints": -100,
                "detectivePoints": -1,
                "civilianPoints": -5,
                "falseAccusationPenalty": -50,
                "maxQuestions": 0,
            },
        )
        s = room["settings"]
        self.assertEqual(s["winCondition"], "ROUNDS")
        self.assertEqual(s["ambushRule"], "SURVIVE")
        self.assertEqual(s["totalRounds"], 1)
        self.assertEqual(s["targetScore"], 100)
        self.assertEqual(s["timerSeconds"], 15)
        self.assertEqual(s["killerPoints"], 0)
        self.assertEqual(s["detectivePoints"], 0)
        self.assertEqual(s["civilianPoints"], 0)
        self.assertEqual(s["falseAccusationPenalty"], 0)
        self.assertEqual(s["maxQuestions"], 1)

        engine.apply_settings_patch(room["settings"], {"maxQuestions": None})
        self.assertIsNone(room["settings"]["maxQuestions"])

    def test_crossfire_ambush_eliminates_civilian(self) -> None:
        room = make_four_player_room({"ambushRule": "CROSSFIRE"})
        engine.start_match(room, "p1")
        killer = engine.get_player_by_role(room, "KILLER")
        detective = engine.get_player_by_role(room, "DETECTIVE")
        assert killer and detective

        for p in engine.get_active_players(room):
            target = detective["id"] if p["id"] == killer["id"] else None
            engine.submit_secret_ready(room, p["id"], target)

        gs = room["gameState"]
        self.assertEqual(gs["phase"], "CRIME_ANNOUNCEMENT")
        self.assertTrue(gs["ambushOccurred"])
        self.assertIsNotNone(gs["victimId"])
        self.assertNotEqual(gs["victimId"], detective["id"])
        victim = engine.find_player(room, gs["victimId"])
        assert victim is not None
        self.assertEqual(victim["currentRole"], "CIVILIAN")
        self.assertTrue(victim["isEliminatedThisRound"])

    def test_false_accusation_penalty_and_timer_expiration(self) -> None:
        room = make_four_player_room(
            {
                "useFalseAccusationPenalty": True,
                "falseAccusationPenalty": 75,
                "timerSeconds": 15,
            }
        )
        engine.start_match(room, "p1")
        killer = engine.get_player_by_role(room, "KILLER")
        detective = engine.get_player_by_role(room, "DETECTIVE")
        civs = [p for p in engine.get_active_players(room) if p["currentRole"] == "CIVILIAN"]
        assert killer and detective and len(civs) == 2

        for p in engine.get_active_players(room):
            engine.submit_secret_ready(room, p["id"], civs[0]["id"] if p["id"] == killer["id"] else None)

        engine.start_interrogation(room, detective["id"])
        engine.open_accusation(room, detective["id"])
        engine.make_accusation(room, detective["id"], civs[1]["id"])

        res = room["gameState"]["lastRoundResult"]
        self.assertEqual(res["outcome"], "KILLER_ESCAPED")
        self.assertEqual(res["scoreDeltas"][killer["id"]], 1000)
        self.assertEqual(res["scoreDeltas"][detective["id"]], 0)
        self.assertEqual(res["scoreDeltas"][civs[0]["id"]], 200)
        self.assertEqual(res["scoreDeltas"][civs[1]["id"]], 125)

        # Round 2: timer expires -> TIMER_EXPIRED
        engine.proceed_round(room, "p1")
        k2 = engine.get_player_by_role(room, "KILLER")
        d2 = engine.get_player_by_role(room, "DETECTIVE")
        c2 = next(p for p in engine.get_active_players(room) if p["currentRole"] == "CIVILIAN")
        for p in engine.get_active_players(room):
            engine.submit_secret_ready(room, p["id"], c2["id"] if p["id"] == k2["id"] else None)
        engine.start_interrogation(room, d2["id"])
        for _ in range(15):
            engine.tick_room_timer(room)

        self.assertEqual(room["gameState"]["phase"], "ROUND_SUMMARY")
        self.assertEqual(room["gameState"]["lastRoundResult"]["outcome"], "TIMER_EXPIRED")

    def test_prompt_cap_and_full_deck_reshuffle(self) -> None:
        room = make_four_player_room({"maxQuestions": 2})
        engine.start_match(room, "p1")
        killer = engine.get_player_by_role(room, "KILLER")
        detective = engine.get_player_by_role(room, "DETECTIVE")
        civ = next(p for p in engine.get_active_players(room) if p["currentRole"] == "CIVILIAN")
        for p in engine.get_active_players(room):
            engine.submit_secret_ready(room, p["id"], civ["id"] if p["id"] == killer["id"] else None)
        engine.start_interrogation(room, detective["id"])

        engine.draw_next_prompt(room, detective["id"])
        engine.draw_next_prompt(room, detective["id"])
        with self.assertRaises(ValueError):
            engine.draw_next_prompt(room, detective["id"])

        # Unlimited questions: draw all 18 without repeating, then reshuffle without immediate repeat
        room["settings"]["maxQuestions"] = None
        room["gameState"]["questionsAsked"] = 0
        room["gameState"]["usedPromptIds"] = []
        room["gameState"]["currentPrompt"] = None
        seen = set()
        for _ in range(18):
            engine.draw_next_prompt(room, detective["id"])
            seen.add(room["gameState"]["currentPrompt"]["id"])
        self.assertEqual(len(seen), 18)
        last_id = room["gameState"]["currentPrompt"]["id"]
        engine.draw_next_prompt(room, detective["id"])
        self.assertNotEqual(room["gameState"]["currentPrompt"]["id"], last_id)

    def test_target_score_tiebreaker_and_early_end_and_host_guard(self) -> None:
        room = make_four_player_room({"winCondition": "TARGET_SCORE", "targetScore": 1000})
        engine.start_match(room, "p1")
        room["gameState"]["phase"] = "ROUND_SUMMARY"
        room["gameState"]["players"][0]["score"] = 1000
        room["gameState"]["players"][1]["score"] = 1000
        self.assertIsNone(engine.check_match_completion(room))

        room["gameState"]["players"][0]["score"] = 1200
        self.assertEqual(engine.check_match_completion(room), "TARGET_SCORE_REACHED")

        # Host cannot deactivate self
        with self.assertRaises(ValueError):
            engine.toggle_player_active(room, "p1", "p1")

        # Deactivating p4 drops active players below 4
        engine.toggle_player_active(room, "p1", "p4")
        self.assertEqual(engine.should_end_early(room), "EARLY_PLAYER_THRESHOLD")
        engine.proceed_round(room, "p1")
        self.assertEqual(room["gameState"]["phase"], "GAME_OVER")
        self.assertEqual(room["gameState"]["endReason"], "EARLY_PLAYER_THRESHOLD")

        engine.reset_to_lobby(room, "p1")
        self.assertEqual(room["gameState"]["phase"], "LOBBY")
        self.assertEqual(room["gameState"]["currentRound"], 0)

    def test_late_joiner_is_inactive_and_stale_rooms_cleanup(self) -> None:
        room = make_four_player_room()
        engine.start_match(room, "p1")
        late = engine.join_room(room, "Zoya")
        self.assertFalse(late["isActive"])

        rooms = {"OLD1": room}
        room["lastActivity"] = time.time() - 50000
        removed = engine.cleanup_stale_rooms(rooms, max_age_seconds=100)
        self.assertEqual(removed, ["OLD1"])
        self.assertNotIn("OLD1", rooms)

    def test_leave_room_in_lobby_transfers_host_and_cleans_empty_room(self) -> None:
        room = engine.create_room("ABCDE", "Host")
        p2 = engine.join_room(room, "Diya")
        res = engine.leave_room(room, "p1")
        self.assertFalse(res["roomEmpty"])
        self.assertEqual(room["hostId"], p2["id"])
        self.assertEqual(len(room["gameState"]["players"]), 1)

        res2 = engine.leave_room(room, p2["id"])
        self.assertTrue(res2["roomEmpty"])

    def test_leave_room_mid_round_handles_secret_interrogation_and_early_end(self) -> None:
        # 5-player match: Detective (also host) leaves during INTERROGATION -> DETECTIVE_LEFT + host transfer
        room = make_four_player_room()
        engine.join_room(room, "Rohan")
        engine.start_match(room, "p1")
        killer = engine.get_player_by_role(room, "KILLER")
        detective = engine.get_player_by_role(room, "DETECTIVE")
        civs = [p for p in engine.get_active_players(room) if p["currentRole"] == "CIVILIAN"]
        assert killer and detective and len(civs) == 3

        # Simulate killer's chosen civilian target leaving during SECRET_PHASE
        engine.submit_secret_ready(room, killer["id"], civs[0]["id"])
        engine.leave_room(room, civs[0]["id"])
        self.assertIsNone(room["gameState"]["killerTargetId"])
        self.assertFalse(killer["readyThisPhase"])

        # Now 4 active players remain; Killer picks civs[1], everyone readies
        for p in engine.get_active_players(room):
            engine.submit_secret_ready(room, p["id"], civs[1]["id"] if p["id"] == killer["id"] else None)
        self.assertEqual(room["gameState"]["phase"], "CRIME_ANNOUNCEMENT")

        engine.start_interrogation(room, detective["id"])
        # Detective leaves mid-interrogation -> DETECTIVE_LEFT + host transfers if detective was host
        engine.leave_room(room, detective["id"])
        self.assertEqual(room["gameState"]["phase"], "GAME_OVER")
        self.assertEqual(room["gameState"]["endReason"], "EARLY_PLAYER_THRESHOLD")

        # 5-player match where 5th player leaves during INTERROGATION -> Killer leaves -> DETECTIVE_WIN
        room2 = make_four_player_room()
        engine.join_room(room2, "Rohan")
        engine.start_match(room2, "p1")
        k2 = engine.get_player_by_role(room2, "KILLER")
        d2 = engine.get_player_by_role(room2, "DETECTIVE")
        c2 = next(p for p in engine.get_active_players(room2) if p["currentRole"] == "CIVILIAN")
        assert k2 and d2
        for p in engine.get_active_players(room2):
            engine.submit_secret_ready(room2, p["id"], c2["id"] if p["id"] == k2["id"] else None)
        engine.start_interrogation(room2, d2["id"])
        engine.leave_room(room2, k2["id"])
        self.assertEqual(room2["gameState"]["phase"], "ROUND_SUMMARY")
        self.assertEqual(room2["gameState"]["lastRoundResult"]["outcome"], "DETECTIVE_WIN")
        self.assertEqual(room2["gameState"]["lastRoundResult"]["killerId"], k2["id"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
