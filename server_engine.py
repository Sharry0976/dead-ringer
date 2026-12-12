"""Authoritative multiplayer room engine for Dead Ringer (Python 3 stdlib)."""

from __future__ import annotations

import copy
import random
import secrets
import time
from typing import Any, Dict, List, Optional

ROLES = ("KILLER", "DETECTIVE", "CIVILIAN")

PROMPTS = [
    {"id": "q01", "text": "What is your alibi for the last 10 minutes?"},
    {"id": "q02", "text": "If you didn’t do it, who in this room looks the most suspicious right now and why?"},
    {"id": "q03", "text": "What was the last thing you said to the victim?"},
    {"id": "q04", "text": "Give me a one-word defense of your innocence."},
    {"id": "q05", "text": "Look me in the eyes and tell me why I shouldn’t arrest you right now."},
    {"id": "q06", "text": "Where were you when the lights went out?"},
    {"id": "q07", "text": "What is the victim’s worst habit?"},
    {"id": "q08", "text": "Describe the Killer in one word."},
    {"id": "q09", "text": "Who here has been unusually quiet—or way too talkative—this round?"},
    {"id": "q10", "text": "If you were the Killer, how would you try to frame someone else in this room?"},
    {"id": "q11", "text": "Who was acting the most nervous right before roles were dealt?"},
    {"id": "q12", "text": "Pick one person in this room you’d trust with your life right now, and explain why."},
    {"id": "q13", "text": "What were your hands doing right before the crime happened?"},
    {"id": "q14", "text": "Without naming names, what is the biggest red flag in someone’s answer so far?"},
    {"id": "q15", "text": "In 5 seconds or less: why are you definitely NOT the Killer?"},
    {"id": "q16", "text": "Who in this circle would make the most convincing liar, and why?"},
    {"id": "q17", "text": "If the victim could speak for 3 seconds right now, whose name would they say?"},
    {"id": "q18", "text": "Did you hear or notice anything strange while roles were going around?"},
]

DEFAULT_SETTINGS: Dict[str, Any] = {
    "winCondition": "ROUNDS",
    "totalRounds": 5,
    "targetScore": 5000,
    "killerPoints": 1000,
    "detectivePoints": 600,
    "civilianPoints": 200,
    "useFalseAccusationPenalty": False,
    "falseAccusationPenalty": 50,
    "useTimer": True,
    "timerSeconds": 90,
    "usePromptDeck": True,
    "maxQuestions": 5,
    "ambushRule": "SURVIVE",
}


def generate_room_code(existing_codes: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(100):
        code = "".join(secrets.choice(alphabet) for _ in range(5))
        if code not in existing_codes:
            return code
    raise RuntimeError("Failed to allocate unique room code.")


def create_room(room_code: str, host_name: str, custom_settings: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    clean_name = (host_name or "").strip()[:24]
    if not clean_name:
        raise ValueError("Host name cannot be empty.")

    settings = copy.deepcopy(DEFAULT_SETTINGS)
    if custom_settings:
        apply_settings_patch(settings, custom_settings)

    host_id = "p1"
    host_token = secrets.token_urlsafe(16)
    now = time.time()
    return {
        "roomCode": room_code,
        "hostId": host_id,
        "createdAt": now,
        "lastActivity": now,
        "settings": settings,
        "gameState": {
            "currentRound": 0,
            "phase": "LOBBY",  # LOBBY | SECRET_PHASE | CRIME_ANNOUNCEMENT | INTERROGATION | ACCUSATION | ROUND_SUMMARY | GAME_OVER
            "startingPlayerCount": 1,
            "nextPlayerSeq": 2,
            "players": [
                {
                    "id": host_id,
                    "name": clean_name,
                    "token": host_token,
                    "score": 0,
                    "currentRole": None,
                    "isEliminatedThisRound": False,
                    "isActive": True,
                    "readyThisPhase": False,
                }
            ],
            "killerTargetId": None,
            "victimId": None,
            "ambushOccurred": False,
            "accusedId": None,
            "questionsAsked": 0,
            "currentPrompt": None,
            "usedPromptIds": [],
            "remainingSeconds": settings["timerSeconds"],
            "isTimerPaused": False,
            "lastRoundResult": None,
            "endReason": None,
            "roundHistory": [],
        },
        "chat": [],
    }


def apply_settings_patch(settings: Dict[str, Any], patch: Dict[str, Any]) -> None:
    allowed = set(DEFAULT_SETTINGS.keys())
    for k, v in patch.items():
        if k not in allowed:
            continue
        settings[k] = v

    if settings.get("winCondition") not in ("ROUNDS", "TARGET_SCORE"):
        settings["winCondition"] = DEFAULT_SETTINGS["winCondition"]
    if settings.get("ambushRule") not in ("SURVIVE", "CROSSFIRE"):
        settings["ambushRule"] = DEFAULT_SETTINGS["ambushRule"]

    settings["useTimer"] = bool(settings.get("useTimer", True))
    settings["usePromptDeck"] = bool(settings.get("usePromptDeck", True))
    settings["useFalseAccusationPenalty"] = bool(settings.get("useFalseAccusationPenalty", False))

    settings["totalRounds"] = max(1, int(settings.get("totalRounds", 5)))
    settings["targetScore"] = max(100, int(settings.get("targetScore", 5000)))
    settings["timerSeconds"] = max(15, int(settings.get("timerSeconds", 90)))
    settings["killerPoints"] = max(0, int(settings.get("killerPoints", 1000)))
    settings["detectivePoints"] = max(0, int(settings.get("detectivePoints", 600)))
    settings["civilianPoints"] = max(0, int(settings.get("civilianPoints", 200)))
    settings["falseAccusationPenalty"] = max(0, int(settings.get("falseAccusationPenalty", 50)))
    if settings.get("maxQuestions") is not None:
        settings["maxQuestions"] = max(1, int(settings["maxQuestions"]))


def find_player(room: Dict[str, Any], player_id: str) -> Optional[Dict[str, Any]]:
    for p in room["gameState"]["players"]:
        if p["id"] == player_id:
            return p
    return None


def get_active_players(room: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [p for p in room["gameState"]["players"] if p["isActive"]]


def get_player_by_role(room: Dict[str, Any], role: str) -> Optional[Dict[str, Any]]:
    for p in room["gameState"]["players"]:
        if p["isActive"] and p["currentRole"] == role:
            return p
    return None


def get_living_suspects(room: Dict[str, Any]) -> List[Dict[str, Any]]:
    return [
        p
        for p in room["gameState"]["players"]
        if p["isActive"] and not p["isEliminatedThisRound"] and p["currentRole"] != "DETECTIVE"
    ]


def join_room(room: Dict[str, Any], name: str, existing_token: Optional[str] = None) -> Dict[str, Any]:
    gs = room["gameState"]
    if existing_token:
        for p in gs["players"]:
            if p["token"] == existing_token:
                p["isActive"] = True
                return p

    clean_name = (name or "").strip()[:24]
    if not clean_name:
        raise ValueError("Player name cannot be empty.")

    for p in gs["players"]:
        if p["name"].lower() == clean_name.lower():
            raise ValueError("That player name is already taken in this room.")

    pid = f"p{gs['nextPlayerSeq']}"
    gs["nextPlayerSeq"] += 1
    token = secrets.token_urlsafe(16)
    # Players joining mid-match wait as inactive until host marks them active between rounds,
    # or join immediately active if still in LOBBY.
    is_lobby = gs["phase"] == "LOBBY"
    player = {
        "id": pid,
        "name": clean_name,
        "token": token,
        "score": 0,
        "currentRole": None,
        "isEliminatedThisRound": False,
        "isActive": is_lobby,
        "readyThisPhase": False,
    }
    gs["players"].append(player)
    return player


def start_match(room: Dict[str, Any], actor_id: str) -> None:
    if actor_id != room["hostId"]:
        raise PermissionError("Only the host can start the match.")
    active = get_active_players(room)
    if len(active) < 4:
        raise ValueError("At least 4 active players are required to start.")
    gs = room["gameState"]
    for p in gs["players"]:
        p["score"] = 0
        p["currentRole"] = None
        p["isEliminatedThisRound"] = False
        p["readyThisPhase"] = False
    gs["currentRound"] = 1
    gs["startingPlayerCount"] = len(active)
    gs["usedPromptIds"] = []
    gs["roundHistory"] = []
    gs["lastRoundResult"] = None
    gs["endReason"] = None
    deal_round(room)


def deal_round(room: Dict[str, Any]) -> None:
    gs = room["gameState"]
    active = get_active_players(room)
    if len(active) < 4:
        gs["phase"] = "GAME_OVER"
        gs["endReason"] = "EARLY_PLAYER_THRESHOLD"
        return

    for p in gs["players"]:
        p["currentRole"] = None
        p["isEliminatedThisRound"] = False
        p["readyThisPhase"] = False

    roles = ["KILLER", "DETECTIVE"] + ["CIVILIAN"] * (len(active) - 2)
    random.shuffle(roles)
    for player, role in zip(active, roles):
        player["currentRole"] = role

    gs["killerTargetId"] = None
    gs["victimId"] = None
    gs["ambushOccurred"] = False
    gs["accusedId"] = None
    gs["questionsAsked"] = 0
    gs["currentPrompt"] = None
    gs["remainingSeconds"] = room["settings"]["timerSeconds"]
    gs["isTimerPaused"] = False
    gs["lastRoundResult"] = None
    gs["phase"] = "SECRET_PHASE"


def submit_secret_ready(room: Dict[str, Any], actor_id: str, target_id: Optional[str] = None) -> None:
    gs = room["gameState"]
    if gs["phase"] != "SECRET_PHASE":
        raise ValueError("Not in Secret Role phase.")
    player = find_player(room, actor_id)
    if not player or not player["isActive"]:
        raise ValueError("Inactive player cannot act.")

    if player["currentRole"] == "KILLER":
        if not target_id:
            raise ValueError("Killer must choose a target to eliminate.")
        target = find_player(room, target_id)
        if not target or not target["isActive"] or target["id"] == player["id"]:
            raise ValueError("Invalid target selected.")
        gs["killerTargetId"] = target["id"]

    player["readyThisPhase"] = True

    active = get_active_players(room)
    if gs["killerTargetId"] and all(p["readyThisPhase"] for p in active):
        resolve_crime(room)


def force_reveal_crime(room: Dict[str, Any], actor_id: str) -> None:
    if actor_id != room["hostId"]:
        raise PermissionError("Only the host can force continue.")
    gs = room["gameState"]
    if gs["phase"] != "SECRET_PHASE":
        raise ValueError("Not in Secret Role phase.")
    if not gs["killerTargetId"]:
        raise ValueError("Waiting for the Killer to pick a target first.")
    resolve_crime(room)


def resolve_crime(room: Dict[str, Any]) -> None:
    gs = room["gameState"]
    target = find_player(room, gs["killerTargetId"])
    if not target:
        raise ValueError("Killer target missing.")

    if target["currentRole"] == "DETECTIVE":
        gs["ambushOccurred"] = True
        if room["settings"]["ambushRule"] == "CROSSFIRE":
            civilians = [p for p in get_active_players(room) if p["currentRole"] == "CIVILIAN"]
            chosen = random.choice(civilians) if civilians else None
            if chosen:
                chosen["isEliminatedThisRound"] = True
                gs["victimId"] = chosen["id"]
            else:
                gs["victimId"] = None
        else:
            gs["victimId"] = None
    else:
        gs["ambushOccurred"] = False
        target["isEliminatedThisRound"] = True
        gs["victimId"] = target["id"]

    gs["phase"] = "CRIME_ANNOUNCEMENT"


def start_interrogation(room: Dict[str, Any], actor_id: str) -> None:
    gs = room["gameState"]
    if gs["phase"] != "CRIME_ANNOUNCEMENT":
        raise ValueError("Cannot start interrogation before Crime Announcement.")
    detective = get_player_by_role(room, "DETECTIVE")
    if actor_id != room["hostId"] and (not detective or actor_id != detective["id"]):
        raise PermissionError("Only the Detective or Host can start the interrogation.")
    gs["phase"] = "INTERROGATION"
    gs["remainingSeconds"] = room["settings"]["timerSeconds"]
    gs["isTimerPaused"] = False


def draw_next_prompt(room: Dict[str, Any], actor_id: str) -> None:
    gs = room["gameState"]
    s = room["settings"]
    if gs["phase"] != "INTERROGATION":
        raise ValueError("Can only draw prompts during Interrogation.")
    detective = get_player_by_role(room, "DETECTIVE")
    if not detective or actor_id != detective["id"]:
        raise PermissionError("Only the Detective can draw prompts.")
    if not s["usePromptDeck"]:
        raise ValueError("Prompt deck is disabled.")
    if s["maxQuestions"] is not None and gs["questionsAsked"] >= s["maxQuestions"]:
        raise ValueError("Question limit reached for this round.")

    available = [q for q in PROMPTS if q["id"] not in gs["usedPromptIds"]]
    if not available:
        current_id = gs["currentPrompt"]["id"] if gs["currentPrompt"] else None
        gs["usedPromptIds"] = [current_id] if current_id else []
        available = [q for q in PROMPTS if q["id"] != current_id] or list(PROMPTS)

    chosen = random.choice(available)
    gs["currentPrompt"] = chosen
    gs["usedPromptIds"].append(chosen["id"])
    gs["questionsAsked"] += 1


def toggle_timer_pause(room: Dict[str, Any], actor_id: str) -> None:
    gs = room["gameState"]
    if gs["phase"] != "INTERROGATION":
        return
    detective = get_player_by_role(room, "DETECTIVE")
    if actor_id != room["hostId"] and (not detective or actor_id != detective["id"]):
        raise PermissionError("Only the Detective or Host can pause the timer.")
    gs["isTimerPaused"] = not gs["isTimerPaused"]


def tick_room_timer(room: Dict[str, Any]) -> bool:
    gs = room["gameState"]
    if gs["phase"] != "INTERROGATION" or not room["settings"]["useTimer"] or gs["isTimerPaused"]:
        return False
    gs["remainingSeconds"] = max(0, gs["remainingSeconds"] - 1)
    if gs["remainingSeconds"] == 0:
        resolve_round_outcome(room, None, "TIMER_EXPIRED")
    return True


def open_accusation(room: Dict[str, Any], actor_id: str) -> None:
    gs = room["gameState"]
    if gs["phase"] != "INTERROGATION":
        raise ValueError("Not in Interrogation.")
    detective = get_player_by_role(room, "DETECTIVE")
    if not detective or actor_id != detective["id"]:
        raise PermissionError("Only the Detective can make an accusation.")
    gs["phase"] = "ACCUSATION"


def cancel_accusation(room: Dict[str, Any], actor_id: str) -> None:
    gs = room["gameState"]
    if gs["phase"] != "ACCUSATION":
        return
    detective = get_player_by_role(room, "DETECTIVE")
    if not detective or actor_id != detective["id"]:
        raise PermissionError("Only the Detective can cancel accusation.")
    gs["phase"] = "INTERROGATION"


def make_accusation(room: Dict[str, Any], actor_id: str, accused_id: str) -> None:
    gs = room["gameState"]
    if gs["phase"] not in ("INTERROGATION", "ACCUSATION"):
        raise ValueError("Cannot accuse in the current phase.")
    detective = get_player_by_role(room, "DETECTIVE")
    if not detective or actor_id != detective["id"]:
        raise PermissionError("Only the Detective can accuse a suspect.")
    suspects = get_living_suspects(room)
    target = next((p for p in suspects if p["id"] == accused_id), None)
    if not target:
        raise ValueError("Invalid suspect selected.")
    outcome = "DETECTIVE_WIN" if target["currentRole"] == "KILLER" else "KILLER_ESCAPED"
    resolve_round_outcome(room, accused_id, outcome)


def add_system_chat(room: Dict[str, Any], text: str) -> Dict[str, Any]:
    entry = {
        "id": f"c{len(room['chat']) + 1}",
        "senderId": "system",
        "senderName": "System",
        "text": text,
        "timestamp": time.strftime("%H:%M"),
    }
    room["chat"].append(entry)
    if len(room["chat"]) > 100:
        room["chat"] = room["chat"][-100:]
    return entry


def leave_room(room: Dict[str, Any], actor_id: str) -> Dict[str, Any]:
    player = find_player(room, actor_id)
    if not player:
        raise ValueError("Player not found.")

    gs = room["gameState"]
    phase = gs["phase"]

    if phase == "LOBBY":
        gs["players"] = [p for p in gs["players"] if p["id"] != actor_id]
        if not gs["players"]:
            return {"roomEmpty": True, "chatEntry": None}
        if room["hostId"] == actor_id:
            room["hostId"] = gs["players"][0]["id"]
        entry = add_system_chat(room, f"{player['name']} left the lobby.")
        return {"roomEmpty": False, "chatEntry": entry}

    if not player["isActive"]:
        return {"roomEmpty": False, "chatEntry": None}

    player["isActive"] = False
    player["readyThisPhase"] = False
    entry = add_system_chat(room, f"{player['name']} left the game.")

    if room["hostId"] == actor_id:
        next_host = next((p for p in gs["players"] if p["isActive"]), None) or gs["players"][0]
        room["hostId"] = next_host["id"]

    if all(not p["isActive"] for p in gs["players"]):
        return {"roomEmpty": True, "chatEntry": None}

    if phase == "GAME_OVER":
        return {"roomEmpty": False, "chatEntry": entry}

    early = should_end_early(room)
    if early:
        gs["phase"] = "GAME_OVER"
        gs["endReason"] = early
        return {"roomEmpty": False, "chatEntry": entry}

    role = player["currentRole"]
    if phase == "SECRET_PHASE":
        if role in ("KILLER", "DETECTIVE"):
            deal_round(room)
            add_system_chat(room, f"{role.title()} left — dealing fresh roles for Round {gs['currentRound']}.")
        else:
            if gs["killerTargetId"] == actor_id:
                gs["killerTargetId"] = None
                killer = get_player_by_role(room, "KILLER")
                if killer:
                    killer["readyThisPhase"] = False
            elif gs["killerTargetId"] and all(p["readyThisPhase"] for p in get_active_players(room)):
                resolve_crime(room)
    elif phase in ("CRIME_ANNOUNCEMENT", "INTERROGATION", "ACCUSATION"):
        if role == "KILLER":
            resolve_round_outcome(room, actor_id, "DETECTIVE_WIN")
        elif role == "DETECTIVE":
            resolve_round_outcome(room, None, "DETECTIVE_LEFT")

    return {"roomEmpty": False, "chatEntry": entry}


def resolve_round_outcome(room: Dict[str, Any], accused_id: Optional[str], outcome: str) -> None:
    gs = room["gameState"]
    s = room["settings"]
    active = get_active_players(room)
    killer = next((p for p in gs["players"] if p["currentRole"] == "KILLER"), None)
    detective = next((p for p in gs["players"] if p["currentRole"] == "DETECTIVE"), None)

    gs["accusedId"] = accused_id
    deltas: Dict[str, int] = {}

    for p in active:
        if p["currentRole"] == "KILLER":
            delta = 0 if outcome == "DETECTIVE_WIN" else s["killerPoints"]
        elif p["currentRole"] == "DETECTIVE":
            delta = s["detectivePoints"] if outcome == "DETECTIVE_WIN" else 0
        else:
            delta = s["civilianPoints"]
            if s["useFalseAccusationPenalty"] and outcome == "KILLER_ESCAPED" and p["id"] == accused_id:
                delta -= s["falseAccusationPenalty"]
        p["score"] += delta
        deltas[p["id"]] = delta

    summary = {
        "round": gs["currentRound"],
        "killerId": killer["id"] if killer else None,
        "detectiveId": detective["id"] if detective else None,
        "victimId": gs["victimId"],
        "ambushOccurred": gs["ambushOccurred"],
        "accusedId": accused_id,
        "outcome": outcome,
        "scoreDeltas": deltas,
    }
    gs["lastRoundResult"] = summary
    gs["roundHistory"].append(summary)
    gs["phase"] = "ROUND_SUMMARY"


def should_end_early(room: Dict[str, Any]) -> Optional[str]:
    active_count = len(get_active_players(room))
    starting = room["gameState"].get("startingPlayerCount") or active_count
    if active_count < 4:
        return "EARLY_PLAYER_THRESHOLD"
    if active_count < starting * 0.5:
        return "EARLY_MAJORITY_LEFT"
    return None


def check_match_completion(room: Dict[str, Any]) -> Optional[str]:
    early = should_end_early(room)
    if early:
        return early
    s = room["settings"]
    gs = room["gameState"]
    scores = sorted((p["score"] for p in gs["players"]), reverse=True)
    top_score = scores[0] if scores else 0
    tied_top = sum(1 for sc in scores if sc == top_score) > 1

    if s["winCondition"] == "TARGET_SCORE":
        if top_score >= s["targetScore"] and not tied_top:
            return "TARGET_SCORE_REACHED"
        return None
    if gs["currentRound"] >= s["totalRounds"]:
        return "ROUNDS_COMPLETED"
    return None


def proceed_round(room: Dict[str, Any], actor_id: str) -> None:
    if actor_id != room["hostId"]:
        raise PermissionError("Only the host can advance to the next round.")
    gs = room["gameState"]
    if gs["phase"] != "ROUND_SUMMARY":
        raise ValueError("Can only proceed from Round Summary.")
    reason = check_match_completion(room)
    if reason:
        gs["phase"] = "GAME_OVER"
        gs["endReason"] = reason
        return
    gs["currentRound"] += 1
    deal_round(room)


def toggle_player_active(room: Dict[str, Any], actor_id: str, target_id: str) -> None:
    if actor_id != room["hostId"]:
        raise PermissionError("Only the host can manage players.")
    if room["gameState"]["phase"] not in ("LOBBY", "ROUND_SUMMARY"):
        raise ValueError("Players can only be toggled in Lobby or between rounds.")
    target = find_player(room, target_id)
    if not target:
        raise ValueError("Player not found.")
    if target_id == room["hostId"] and target["isActive"]:
        raise ValueError("The room host cannot mark themselves inactive.")
    target["isActive"] = not target["isActive"]


def touch_room(room: Dict[str, Any]) -> None:
    room["lastActivity"] = time.time()


def cleanup_stale_rooms(rooms: Dict[str, Dict[str, Any]], max_age_seconds: float = 14400.0) -> List[str]:
    cutoff = time.time() - max_age_seconds
    stale = [
        code
        for code, room in rooms.items()
        if room.get("lastActivity", room.get("createdAt", 0)) < cutoff
    ]
    for code in stale:
        rooms.pop(code, None)
    return stale


def reset_to_lobby(room: Dict[str, Any], actor_id: str) -> None:
    if actor_id != room["hostId"]:
        raise PermissionError("Only the host can return to the lobby.")
    gs = room["gameState"]
    gs["phase"] = "LOBBY"
    gs["currentRound"] = 0
    gs["lastRoundResult"] = None
    gs["endReason"] = None
    for p in gs["players"]:
        p["score"] = 0
        p["currentRole"] = None
        p["isEliminatedThisRound"] = False
        p["readyThisPhase"] = False


def add_chat_message(room: Dict[str, Any], actor_id: str, text: str) -> Dict[str, Any]:
    player = find_player(room, actor_id)
    if not player:
        raise ValueError("Player not found.")
    gs = room["gameState"]
    if gs["phase"] in ("INTERROGATION", "ACCUSATION") and player["isEliminatedThisRound"]:
        raise PermissionError("The Victim cannot speak or send chat messages during interrogation!")

    clean = (text or "").strip()[:240]
    if not clean:
        raise ValueError("Message cannot be empty.")

    entry = {
        "id": f"c{len(room['chat']) + 1}",
        "senderId": player["id"],
        "senderName": player["name"],
        "text": clean,
        "timestamp": time.strftime("%H:%M"),
    }
    room["chat"].append(entry)
    if len(room["chat"]) > 100:
        room["chat"] = room["chat"][-100:]
    return entry


def sanitize_state_for_player(room: Dict[str, Any], viewer_id: str) -> Dict[str, Any]:
    """Return a player-safe view of the room so secret roles never leak over the wire."""
    gs = room["gameState"]
    phase = gs["phase"]
    reveal_all_roles = phase in ("ROUND_SUMMARY", "GAME_OVER")
    reveal_detective = phase in ("CRIME_ANNOUNCEMENT", "INTERROGATION", "ACCUSATION", "ROUND_SUMMARY", "GAME_OVER")

    safe_players = []
    for p in gs["players"]:
        visible_role = None
        if reveal_all_roles or p["id"] == viewer_id:
            visible_role = p["currentRole"]
        elif reveal_detective and p["currentRole"] == "DETECTIVE":
            visible_role = "DETECTIVE"

        safe_players.append(
            {
                "id": p["id"],
                "name": p["name"],
                "score": p["score"],
                "currentRole": visible_role,
                "isEliminatedThisRound": p["isEliminatedThisRound"],
                "isActive": p["isActive"],
                "readyThisPhase": p["readyThisPhase"],
            }
        )

    viewer = find_player(room, viewer_id)
    return {
        "roomCode": room["roomCode"],
        "hostId": room["hostId"],
        "viewerId": viewer_id,
        "viewerRole": viewer["currentRole"] if viewer else None,
        "settings": copy.deepcopy(room["settings"]),
        "gameState": {
            "currentRound": gs["currentRound"],
            "phase": phase,
            "startingPlayerCount": gs["startingPlayerCount"],
            "players": safe_players,
            "killerTargetChosen": bool(gs["killerTargetId"]),
            "killerTargetId": gs["killerTargetId"] if (reveal_all_roles or (viewer and viewer["currentRole"] == "KILLER")) else None,
            "victimId": gs["victimId"],
            "ambushOccurred": gs["ambushOccurred"],
            "accusedId": gs["accusedId"],
            "questionsAsked": gs["questionsAsked"],
            "currentPrompt": gs["currentPrompt"],
            "remainingSeconds": gs["remainingSeconds"],
            "isTimerPaused": gs["isTimerPaused"],
            "lastRoundResult": gs["lastRoundResult"] if reveal_all_roles else None,
            "endReason": gs["endReason"],
            "roundHistory": gs["roundHistory"],
            "earlyEndReason": should_end_early(room),
            "completionReason": check_match_completion(room) if phase == "ROUND_SUMMARY" else None,
        },
        "chat": list(room["chat"][-40:]),
    }
