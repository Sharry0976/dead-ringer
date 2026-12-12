# Game Design Document: Dead Ringer

> **Genre:** Pass-and-Play Social Deduction / Party Game  
> **Players:** 4 to 12+ (Minimum 4 active players required)  
> **Inspiration:** *Raja Mantri Chor Sipahi* (*Chor Police*) meets rapid-fire social deduction & interrogation  

---

## 1. Title & Identity

**Primary Title:** **Dead Ringer**

Alternative title options depending on UI theme:
- **Alibi** — Sleek, modern, easy to remember
- **Prime Suspect** — Classic noir detective feel
- **Chor Police: Reloaded** — Nostalgic; immediately communicates the rotating-role point system
- **Cold Case** — Minimalist and dramatic
- **The Lineup** — Spotlights the interrogation phase

---

## 2. Core Concept & Overview

**Dead Ringer** is a multi-round, point-based pass-and-play party game. Every round, roles are randomly dealt—**1 Killer**, **1 Detective**, and the rest **Civilians**—and players accumulate points across the match.

Nobody knows who holds which role until a crime is committed. Once the Victim is announced, the Detective steps forward to interrogate the room under a ticking clock and make a single accusation before time runs out.

---

## 3. Game Setup & Configuration

Before Round 1 begins, the host configures the match:

- **Player Roster:** Add 4 to 12+ player names (drag/reorder optional).
- **Match Length (Win Condition):**
  - **Fixed Rounds:** Play a set number of rounds (e.g., `5`, `10`, or equal to the number of players).
  - **Target Score:** First player to reach a target score (e.g., `5,000` points). When the threshold is reached at the end of a round, the highest scorer wins (ties trigger a sudden-death tiebreaker round or shared victory).
- **Scoring Preset (Customizable):**
  - **Killer ($X$):** `1,000` pts *(High risk, high reward)*
  - **Detective ($Y$):** `600` pts *(Medium reward)*
  - **Civilian ($Z$):** `200` pts *(Steady baseline)*
  - **Optional House Rule — False Accusation Penalty:** `-50` pts applied to a Civilian who gets wrongly accused by the Detective (encourages Civilians to defend themselves convincingly instead of acting suspiciously).
- **Interrogation Timer:** Toggle **ON/OFF** (`60s`, `90s`, `120s`, or Unlimited).
- **Question Limit & Prompt Deck:**
  - Toggle built-in interrogation prompts **ON/OFF**.
  - Optional question cap per round (e.g., `3`, `5`, or Unlimited within the timer).
- **Crime Phase Mode:**
  - **Pass-and-Play (Default):** Killer secretly chooses their target while viewing their role card.
  - **Audio Moderator (Optional):** Everyone closes their eyes while the device cues the Killer verbally/visually.
- **Detective Ambush Rule (see Section 5):**
  - **Survive / Close Call (Default):** If the Killer targets the Detective, the Detective survives and no one is eliminated that round.
  - **Crossfire (Alternative):** If the Killer targets the Detective, a random Civilian becomes the Victim instead.

---

## 4. The Round Loop (Step-by-Step)

### Phase 1: Secret Role Assignment (Pass-and-Play)
1. The app randomly assigns roles for the round: **1 Killer**, **1 Detective**, and **$N - 2$ Civilians**.
2. Players pass a single device around the circle.
3. Each player sees a privacy gate (`"Pass the device to [Player Name]"`), taps/holds to reveal their role privately, and taps **"Hide & Pass"** before handing it over.
4. **Combined Role + Kill Step (Pass-and-Play Mode):** When the **Killer** views their role card, they also secretly tap the name of any other active player to eliminate right then and there—avoiding a second pass around the circle.
5. **Rule:** No one (including the Detective) reveals their role during Phase 1.

### Phase 2: The Crime & Reveal
- *(Optional Audio Moderator Mode: Everyone closes their eyes; the app announces `"Killer, open your eyes and tap your victim,"` then `"Everyone, open your eyes."`)*
- The app plays a dramatic chime and announces the crime outcome:
  - **Standard Outcome:** `"[Victim Name] has been eliminated! Detective, step forward!"`
  - **Ambush Outcome (if Killer targeted the Detective):**
    - *Close Call (Default):* `"An ambush failed—everyone survived! Detective, step forward!"`
    - *Crossfire (Alt):* `"[Random Civilian Name] was caught in the crossfire! Detective, step forward!"`

### Phase 3: The Interrogation
1. The **Detective** reveals themselves to the room and takes control of the device (or places it in the center of the table).
2. The **Victim** (if one was eliminated) is out for the rest of the round and must remain silent—no speaking, gestures, or hints.
3. The Detective questions the remaining living suspects (the Killer + all living Civilians).
4. **Prompt Controls:**
   - A **"Generate Question"** / **"Next Prompt"** button draws from the shuffled deck without repeats until exhausted.
   - Displays remaining questions (if a cap is enabled) and a live countdown timer (with Pause/Resume for interruptions).

### Phase 4: The Accusation & Scoring
Before the timer hits `0:00`, the Detective taps **"Make Accusation"** and selects one living suspect.

#### Scenario A: Detective Catches the Killer
- **Killer:** `+0` pts
- **Detective:** `+Y` pts (e.g., `+600`)
- **All Civilians (including Victim):** `+Z` pts (e.g., `+200`)

#### Scenario B: Wrong Accusation or Timer Expires (`0:00`)
- **Killer:** `+X` pts (e.g., `+1,000`)
- **Detective:** `+0` pts
- **All Civilians (including Victim):** `+Z` pts (e.g., `+200`)
- *(Optional House Rule)* **Falsely Accused Civilian:** `-50` pts penalty (net `+150` pts for that round)

> **Design Note on Civilians:** Awarding Civilians `+Z` points regardless of round outcome prevents players from feeling penalized by random role RNG, while the optional `-50` false-accusation penalty motivates Civilians to give clear, believable alibis.

### Phase 5: Round Summary & Leaderboard
- Reveals who the **Killer**, **Detective**, and **Victim** were.
- Displays round score deltas (`+1,000`, `+600`, `+200`, `-50`, etc.) and updated cumulative standings.
- Host can either proceed to the next round or open **Manage Players** before roles are dealt again.

---

## 5. Edge Cases & Rules Safeguards

1. **Killer Targets the Detective (Blind Kill Edge Case):**
   - Because the Killer does not know who the Detective is during Phase 1, all other active players must appear in the Killer's target list (hiding the Detective would leak their identity in small lobbies).
   - **Resolution (`SURVIVE` default):** If the Killer selects the Detective, the Detective survives the ambush and **no player is eliminated** that round. Everyone except the Detective remains a valid suspect in Phase 3, keeping the round balanced and playable.
   - **Alternative (`CROSSFIRE`):** A random Civilian is chosen as the Victim instead so 1 player is always eliminated.
2. **4-Player Minimum Floor:**
   - The game requires at least **4 active players** (1 Killer, 1 Detective, 1 Victim, and at least 1 other innocent suspect so the Detective cannot win with a 100% forced guess).
3. **Mid-Game Leavers & Late Joiners (`Manage Players`):**
   - Accessible between rounds from the Round Summary screen.
   - Players who leave are marked `isActive: false` (preserving their score on the record/podium or filtering as configured).
   - Late joiners can be added between rounds starting at `0` points.
4. **Early Match Conclusion:**
   - If active players drop below `4` (or if more than `50%` of the starting roster leaves), the app automatically triggers **Early Match Conclusion**, crowns the current highest scorer, and shows the final podium.
5. **Accidental Peek Protection:**
   - Pass-and-play role cards require an explicit confirmation step (`"I am [Player Name]"` -> reveal) and hide cleanly before the next player's name is shown.

---

## 6. Technical Data Architecture

Clean client-side state object (suitable for a single-file HTML/JS prototype or React app with `localStorage` persistence):

```json
{
  "settings": {
    "winCondition": "ROUNDS", // "ROUNDS" | "TARGET_SCORE"
    "totalRounds": 5,
    "targetScore": 5000,
    "killerPoints": 1000,
    "detectivePoints": 600,
    "civilianPoints": 200,
    "falseAccusationPenalty": 50,
    "useFalseAccusationPenalty": false,
    "useTimer": true,
    "timerSeconds": 90,
    "usePromptDeck": true,
    "maxQuestions": 5, // null for unlimited
    "crimeMode": "PASS_AND_PLAY", // "PASS_AND_PLAY" | "AUDIO_MODERATOR"
    "ambushRule": "SURVIVE" // "SURVIVE" | "CROSSFIRE"
  },
  "gameState": {
    "currentRound": 1,
    "phase": "ROLE_REVEAL", // "SETUP" | "ROLE_REVEAL" | "CRIME_ANNOUNCEMENT" | "INTERROGATION" | "ACCUSATION" | "ROUND_SUMMARY" | "GAME_OVER"
    "startingPlayerCount": 6,
    "players": [
      {
        "id": "p1",
        "name": "Aarav",
        "score": 0,
        "currentRole": "KILLER", // "KILLER" | "DETECTIVE" | "CIVILIAN"
        "isEliminatedThisRound": false,
        "isActive": true
      }
    ],
    "revealIndex": 0,
    "killerTargetId": null,
    "victimId": null,
    "ambushOccurred": false,
    "accusedId": null,
    "questionsAsked": 0,
    "remainingSeconds": 90,
    "usedPromptIds": [],
    "roundHistory": [
      {
        "round": 1,
        "killerId": "p1",
        "detectiveId": "p2",
        "victimId": "p3",
        "accusedId": "p4",
        "outcome": "KILLER_ESCAPED", // "DETECTIVE_WIN" | "KILLER_ESCAPED" | "TIMER_EXPIRED"
        "scoreDeltas": {
          "p1": 1000,
          "p2": 0,
          "p3": 200,
          "p4": 150
        }
      }
    ]
  }
}
```

---

## 7. Built-in Question Deck (Starter Pack)

A shuffleable deck of rapid-fire prompts to help the Detective break the ice immediately:

1. *"What is your alibi for the last 10 minutes?"*
2. *"If you didn't do it, who in this room looks the most suspicious right now and why?"*
3. *"What was the last thing you said to the victim?"*
4. *"Give me a one-word defense of your innocence."*
5. *"Look me in the eyes and tell me why I shouldn't arrest you right now."*
6. *"Where were you when the lights went out?"*
7. *"What is the victim's worst habit?"*
8. *"Describe the Killer in one word."*
9. *"Who here has been unusually quiet—or way too talkative—this round?"*
10. *"If you were the Killer, how would you try to frame someone else in this room?"*
11. *"Who was sitting closest to the victim's vibe right before the crime?"*
12. *"Pick one person in this room you'd trust with your life right now, and explain why."*
13. *"What were your hands doing right before the phone was passed?"*
14. *"Without naming names, what's the biggest red flag you've noticed in someone's answer so far?"*
15. *"In 5 seconds or less: why are you definitely NOT the Killer?"*
