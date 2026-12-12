(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  const ROLES = Object.freeze({
    KILLER: 'KILLER',
    DETECTIVE: 'DETECTIVE',
    CIVILIAN: 'CIVILIAN'
  });

  const PHASES = Object.freeze({
    SETUP: 'SETUP',
    ROLE_REVEAL: 'ROLE_REVEAL',
    CRIME_AUDIO_SELECT: 'CRIME_AUDIO_SELECT',
    CRIME_ANNOUNCEMENT: 'CRIME_ANNOUNCEMENT',
    INTERROGATION: 'INTERROGATION',
    ACCUSATION: 'ACCUSATION',
    ROUND_SUMMARY: 'ROUND_SUMMARY',
    GAME_OVER: 'GAME_OVER'
  });

  const DEFAULT_SETTINGS = Object.freeze({
    winCondition: 'ROUNDS', // 'ROUNDS' | 'TARGET_SCORE'
    totalRounds: 5,
    targetScore: 5000,
    killerPoints: 1000,
    detectivePoints: 600,
    civilianPoints: 200,
    useFalseAccusationPenalty: false,
    falseAccusationPenalty: 50,
    useTimer: true,
    timerSeconds: 90,
    usePromptDeck: true,
    maxQuestions: 5, // null for unlimited
    crimeMode: 'PASS_AND_PLAY', // 'PASS_AND_PLAY' | 'AUDIO_MODERATOR'
    ambushRule: 'SURVIVE' // 'SURVIVE' | 'CROSSFIRE'
  });

  /**
   * Fisher-Yates shuffle returning a new array.
   */
  function shuffle(items, rng) {
    const rand = rng || Math.random;
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function createPlayer(id, name) {
    return {
      id: id,
      name: name.trim(),
      score: 0,
      currentRole: null,
      isEliminatedThisRound: false,
      isActive: true
    };
  }

  function createInitialState(customSettings) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, customSettings || {});
    const defaultNames = ['Aarav', 'Diya', 'Kabir', 'Meera'];
    const players = defaultNames.map(function (name, idx) {
      return createPlayer('p' + (idx + 1), name);
    });

    return {
      settings: settings,
      gameState: {
        currentRound: 0,
        phase: PHASES.SETUP,
        startingPlayerCount: players.length,
        nextPlayerSeq: players.length + 1,
        players: players,
        revealOrder: [],
        revealIndex: 0,
        killerTargetId: null,
        victimId: null,
        ambushOccurred: false,
        accusedId: null,
        questionsAsked: 0,
        currentPrompt: null,
        usedPromptIds: [],
        remainingSeconds: settings.timerSeconds,
        isTimerPaused: false,
        lastRoundResult: null,
        endReason: null,
        roundHistory: []
      }
    };
  }

  function getActivePlayers(state) {
    return state.gameState.players.filter(function (p) {
      return p.isActive;
    });
  }

  function findPlayer(state, playerId) {
    return state.gameState.players.find(function (p) {
      return p.id === playerId;
    }) || null;
  }

  function getLivingSuspects(state) {
    return state.gameState.players.filter(function (p) {
      return p.isActive && !p.isEliminatedThisRound && p.currentRole !== ROLES.DETECTIVE;
    });
  }

  function getCurrentRevealPlayer(state) {
    const gs = state.gameState;
    if (gs.phase !== PHASES.ROLE_REVEAL) return null;
    const id = gs.revealOrder[gs.revealIndex];
    return id ? findPlayer(state, id) : null;
  }

  function getPlayerByRole(state, role) {
    return state.gameState.players.find(function (p) {
      return p.isActive && p.currentRole === role;
    }) || null;
  }

  function getLeaderboard(state) {
    return state.gameState.players
      .slice()
      .sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }

  function clampInt(value, minVal, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(minVal, Math.floor(n));
  }

  function updateSettings(state, patch) {
    const next = clone(state);
    const p = patch || {};
    Object.assign(next.settings, p);

    if (next.settings.winCondition !== 'ROUNDS' && next.settings.winCondition !== 'TARGET_SCORE') {
      next.settings.winCondition = DEFAULT_SETTINGS.winCondition;
    }
    if (next.settings.crimeMode !== 'PASS_AND_PLAY' && next.settings.crimeMode !== 'AUDIO_MODERATOR') {
      next.settings.crimeMode = DEFAULT_SETTINGS.crimeMode;
    }
    if (next.settings.ambushRule !== 'SURVIVE' && next.settings.ambushRule !== 'CROSSFIRE') {
      next.settings.ambushRule = DEFAULT_SETTINGS.ambushRule;
    }

    next.settings.totalRounds = clampInt(next.settings.totalRounds, 1, DEFAULT_SETTINGS.totalRounds);
    next.settings.targetScore = clampInt(next.settings.targetScore, 100, DEFAULT_SETTINGS.targetScore);
    next.settings.timerSeconds = clampInt(next.settings.timerSeconds, 15, DEFAULT_SETTINGS.timerSeconds);
    next.settings.killerPoints = clampInt(next.settings.killerPoints, 0, DEFAULT_SETTINGS.killerPoints);
    next.settings.detectivePoints = clampInt(next.settings.detectivePoints, 0, DEFAULT_SETTINGS.detectivePoints);
    next.settings.civilianPoints = clampInt(next.settings.civilianPoints, 0, DEFAULT_SETTINGS.civilianPoints);
    next.settings.falseAccusationPenalty = clampInt(
      next.settings.falseAccusationPenalty,
      0,
      DEFAULT_SETTINGS.falseAccusationPenalty
    );
    if (next.settings.maxQuestions !== null && next.settings.maxQuestions !== undefined) {
      next.settings.maxQuestions = clampInt(next.settings.maxQuestions, 1, DEFAULT_SETTINGS.maxQuestions);
    } else {
      next.settings.maxQuestions = null;
    }
    next.settings.useTimer = Boolean(next.settings.useTimer);
    next.settings.usePromptDeck = Boolean(next.settings.usePromptDeck);
    next.settings.useFalseAccusationPenalty = Boolean(next.settings.useFalseAccusationPenalty);

    if (next.gameState.phase === PHASES.SETUP) {
      next.gameState.remainingSeconds = next.settings.timerSeconds;
    }
    return next;
  }

  function addPlayer(state, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
      throw new Error('Player name cannot be empty.');
    }
    const next = clone(state);
    const duplicate = next.gameState.players.some(function (p) {
      return p.name.toLowerCase() === trimmed.toLowerCase();
    });
    if (duplicate) {
      throw new Error('A player with that name already exists.');
    }
    const id = 'p' + next.gameState.nextPlayerSeq;
    next.gameState.nextPlayerSeq += 1;
    next.gameState.players.push(createPlayer(id, trimmed));
    return next;
  }

  function removePlayer(state, playerId) {
    if (state.gameState.phase !== PHASES.SETUP) {
      throw new Error('Players can only be permanently removed during Setup. Deactivate them between rounds instead.');
    }
    const next = clone(state);
    next.gameState.players = next.gameState.players.filter(function (p) {
      return p.id !== playerId;
    });
    return next;
  }

  function renamePlayer(state, playerId, newName) {
    const trimmed = String(newName || '').trim();
    if (!trimmed) throw new Error('Player name cannot be empty.');
    const next = clone(state);
    const duplicate = next.gameState.players.some(function (p) {
      return p.id !== playerId && p.name.toLowerCase() === trimmed.toLowerCase();
    });
    if (duplicate) throw new Error('Another player already has that name.');
    const target = findPlayer(next, playerId);
    if (!target) throw new Error('Player not found.');
    target.name = trimmed;
    return next;
  }

  function setPlayerActive(state, playerId, isActive) {
    const next = clone(state);
    const target = findPlayer(next, playerId);
    if (!target) throw new Error('Player not found.');
    target.isActive = Boolean(isActive);
    return next;
  }

  function leaveMatchMidGame(state, playerId, rng) {
    if (state.gameState.phase === PHASES.SETUP) {
      return removePlayer(state, playerId);
    }
    let next = clone(state);
    const gs = next.gameState;
    const target = findPlayer(next, playerId);
    if (!target) throw new Error('Player not found.');
    if (!target.isActive) return next;

    target.isActive = false;
    if (gs.phase === PHASES.GAME_OVER) {
      return next;
    }

    const early = shouldEndEarly(next);
    if (early) {
      gs.phase = PHASES.GAME_OVER;
      gs.endReason = early;
      return next;
    }

    const role = target.currentRole;
    if (gs.phase === PHASES.ROLE_REVEAL) {
      if (role === ROLES.KILLER || role === ROLES.DETECTIVE || gs.killerTargetId === playerId) {
        return dealRound(next, rng);
      }
      const idx = gs.revealOrder.indexOf(playerId);
      if (idx !== -1) {
        gs.revealOrder.splice(idx, 1);
        if (idx < gs.revealIndex) {
          gs.revealIndex = Math.max(0, gs.revealIndex - 1);
        }
      }
      if (gs.revealIndex >= gs.revealOrder.length) {
        if (next.settings.crimeMode === 'PASS_AND_PLAY') {
          next = resolveCrimeTarget(next, gs.killerTargetId, rng);
        } else {
          gs.phase = PHASES.CRIME_AUDIO_SELECT;
        }
      }
      return next;
    }

    if (gs.phase === PHASES.CRIME_AUDIO_SELECT) {
      if (role === ROLES.KILLER || role === ROLES.DETECTIVE) {
        return dealRound(next, rng);
      }
      return next;
    }

    if (
      gs.phase === PHASES.CRIME_ANNOUNCEMENT ||
      gs.phase === PHASES.INTERROGATION ||
      gs.phase === PHASES.ACCUSATION
    ) {
      if (role === ROLES.KILLER) {
        return resolveRoundOutcome(next, playerId, 'DETECTIVE_WIN');
      }
      if (role === ROLES.DETECTIVE) {
        return resolveRoundOutcome(next, null, 'DETECTIVE_LEFT');
      }
    }

    return next;
  }

  function startMatch(state, rng) {
    const active = getActivePlayers(state);
    if (active.length < 4) {
      throw new Error('At least 4 active players are required to start a match.');
    }
    const next = clone(state);
    next.gameState.players.forEach(function (p) {
      p.score = 0;
      p.currentRole = null;
      p.isEliminatedThisRound = false;
    });
    next.gameState.currentRound = 1;
    next.gameState.startingPlayerCount = active.length;
    next.gameState.roundHistory = [];
    next.gameState.usedPromptIds = [];
    next.gameState.lastRoundResult = null;
    next.gameState.endReason = null;
    return dealRound(next, rng);
  }

  function dealRound(state, rng) {
    const next = clone(state);
    const gs = next.gameState;
    const active = getActivePlayers(next);

    if (active.length < 4) {
      gs.phase = PHASES.GAME_OVER;
      gs.endReason = 'EARLY_PLAYER_THRESHOLD';
      return next;
    }

    // Reset round fields for all players
    gs.players.forEach(function (p) {
      p.currentRole = null;
      p.isEliminatedThisRound = false;
    });

    const rolePool = [ROLES.KILLER, ROLES.DETECTIVE];
    for (let i = 2; i < active.length; i += 1) {
      rolePool.push(ROLES.CIVILIAN);
    }
    const shuffledRoles = shuffle(rolePool, rng);

    active.forEach(function (player, index) {
      player.currentRole = shuffledRoles[index];
    });

    // Randomize or keep pass order; keeping roster order makes physical circle passing intuitive
    gs.revealOrder = active.map(function (p) { return p.id; });
    gs.revealIndex = 0;
    gs.killerTargetId = null;
    gs.victimId = null;
    gs.ambushOccurred = false;
    gs.accusedId = null;
    gs.questionsAsked = 0;
    gs.currentPrompt = null;
    gs.remainingSeconds = next.settings.timerSeconds;
    gs.isTimerPaused = false;
    gs.lastRoundResult = null;
    gs.phase = PHASES.ROLE_REVEAL;

    return next;
  }

  function resolveCrimeTarget(state, targetId, rng) {
    const next = clone(state);
    const gs = next.gameState;
    const killer = getPlayerByRole(next, ROLES.KILLER);
    const target = findPlayer(next, targetId);

    if (!killer) throw new Error('No active Killer assigned for this round.');
    if (!target || !target.isActive || target.id === killer.id) {
      throw new Error('Invalid target selected.');
    }

    gs.killerTargetId = target.id;

    if (target.currentRole === ROLES.DETECTIVE) {
      gs.ambushOccurred = true;
      if (next.settings.ambushRule === 'CROSSFIRE') {
        const civilians = getActivePlayers(next).filter(function (p) {
          return p.currentRole === ROLES.CIVILIAN;
        });
        const chosen = shuffle(civilians, rng)[0];
        if (chosen) {
          chosen.isEliminatedThisRound = true;
          gs.victimId = chosen.id;
        } else {
          gs.victimId = null;
        }
      } else {
        // Default 'SURVIVE': Detective survives the ambush; nobody is eliminated this round
        gs.victimId = null;
      }
    } else {
      gs.ambushOccurred = false;
      target.isEliminatedThisRound = true;
      gs.victimId = target.id;
    }

    gs.phase = PHASES.CRIME_ANNOUNCEMENT;
    return next;
  }

  function advanceReveal(state, killerTargetId, rng) {
    if (state.gameState.phase !== PHASES.ROLE_REVEAL) {
      throw new Error('Not currently in Role Reveal phase.');
    }
    let next = clone(state);
    const gs = next.gameState;
    const currentPlayer = getCurrentRevealPlayer(next);
    if (!currentPlayer) {
      throw new Error('Invalid reveal state.');
    }

    if (
      currentPlayer.currentRole === ROLES.KILLER &&
      next.settings.crimeMode === 'PASS_AND_PLAY'
    ) {
      if (!killerTargetId) {
        throw new Error('The Killer must secretly choose a target before passing.');
      }
      const target = findPlayer(next, killerTargetId);
      if (!target || !target.isActive || target.id === currentPlayer.id) {
        throw new Error('Killer must choose another active player.');
      }
      gs.killerTargetId = killerTargetId;
    }

    gs.revealIndex += 1;

    if (gs.revealIndex >= gs.revealOrder.length) {
      if (next.settings.crimeMode === 'PASS_AND_PLAY') {
        next = resolveCrimeTarget(next, gs.killerTargetId, rng);
      } else {
        gs.phase = PHASES.CRIME_AUDIO_SELECT;
      }
    }

    return next;
  }

  function submitAudioCrimeTarget(state, targetId, rng) {
    if (state.gameState.phase !== PHASES.CRIME_AUDIO_SELECT) {
      throw new Error('Not in Audio Moderator crime selection phase.');
    }
    return resolveCrimeTarget(state, targetId, rng);
  }

  function startInterrogation(state) {
    if (state.gameState.phase !== PHASES.CRIME_ANNOUNCEMENT) {
      throw new Error('Cannot start interrogation before crime announcement.');
    }
    const next = clone(state);
    next.gameState.phase = PHASES.INTERROGATION;
    next.gameState.remainingSeconds = next.settings.timerSeconds;
    next.gameState.isTimerPaused = false;
    return next;
  }

  function drawNextPrompt(state, rng) {
    if (state.gameState.phase !== PHASES.INTERROGATION) {
      throw new Error('Prompts can only be drawn during Interrogation.');
    }
    const next = clone(state);
    const gs = next.gameState;
    const settings = next.settings;

    if (!settings.usePromptDeck) {
      throw new Error('Prompt deck is disabled for this match.');
    }
    if (settings.maxQuestions !== null && gs.questionsAsked >= settings.maxQuestions) {
      throw new Error('Question limit reached for this round.');
    }

    const deck = ns.PROMPTS || [];
    if (deck.length === 0) {
      throw new Error('No prompts available.');
    }

    let available = deck.filter(function (q) {
      return gs.usedPromptIds.indexOf(q.id) === -1;
    });

    if (available.length === 0) {
      // Deck exhausted: keep current prompt excluded if possible, reset cycle
      const currentId = gs.currentPrompt ? gs.currentPrompt.id : null;
      gs.usedPromptIds = currentId ? [currentId] : [];
      available = deck.filter(function (q) {
        return q.id !== currentId;
      });
      if (available.length === 0) available = deck.slice();
    }

    const chosen = shuffle(available, rng)[0];
    gs.currentPrompt = chosen;
    gs.usedPromptIds.push(chosen.id);
    gs.questionsAsked += 1;
    return next;
  }

  function toggleTimerPause(state) {
    if (state.gameState.phase !== PHASES.INTERROGATION) return state;
    const next = clone(state);
    next.gameState.isTimerPaused = !next.gameState.isTimerPaused;
    return next;
  }

  function tickTimer(state) {
    const gs = state.gameState;
    if (
      gs.phase !== PHASES.INTERROGATION ||
      !state.settings.useTimer ||
      gs.isTimerPaused
    ) {
      return state;
    }
    const next = clone(state);
    next.gameState.remainingSeconds = Math.max(0, next.gameState.remainingSeconds - 1);
    if (next.gameState.remainingSeconds === 0) {
      return resolveRoundOutcome(next, null, 'TIMER_EXPIRED');
    }
    return next;
  }

  function openAccusation(state) {
    if (state.gameState.phase !== PHASES.INTERROGATION) {
      throw new Error('Accusation can only be opened during Interrogation.');
    }
    const next = clone(state);
    next.gameState.phase = PHASES.ACCUSATION;
    return next;
  }

  function cancelAccusation(state) {
    if (state.gameState.phase !== PHASES.ACCUSATION) {
      return state;
    }
    const next = clone(state);
    next.gameState.phase = PHASES.INTERROGATION;
    return next;
  }

  function makeAccusation(state, accusedId) {
    if (
      state.gameState.phase !== PHASES.ACCUSATION &&
      state.gameState.phase !== PHASES.INTERROGATION
    ) {
      throw new Error('Cannot make an accusation in the current phase.');
    }
    const suspects = getLivingSuspects(state);
    const valid = suspects.some(function (p) { return p.id === accusedId; });
    if (!valid) {
      throw new Error('Accused player must be an active, living suspect.');
    }
    const accused = findPlayer(state, accusedId);
    const outcome = accused.currentRole === ROLES.KILLER ? 'DETECTIVE_WIN' : 'KILLER_ESCAPED';
    return resolveRoundOutcome(state, accusedId, outcome);
  }

  function resolveRoundOutcome(state, accusedId, outcome) {
    const next = clone(state);
    const gs = next.gameState;
    const s = next.settings;
    const active = getActivePlayers(next);
    const killer = next.gameState.players.find(function (p) { return p.currentRole === ROLES.KILLER; }) || null;
    const detective = next.gameState.players.find(function (p) { return p.currentRole === ROLES.DETECTIVE; }) || null;

    gs.accusedId = accusedId;
    const scoreDeltas = {};

    active.forEach(function (player) {
      let delta = 0;
      if (player.currentRole === ROLES.KILLER) {
        delta = outcome === 'DETECTIVE_WIN' ? 0 : s.killerPoints;
      } else if (player.currentRole === ROLES.DETECTIVE) {
        delta = outcome === 'DETECTIVE_WIN' ? s.detectivePoints : 0;
      } else {
        // Civilians (including Victim) receive baseline civilian points
        delta = s.civilianPoints;
        if (
          s.useFalseAccusationPenalty &&
          outcome === 'KILLER_ESCAPED' &&
          player.id === accusedId
        ) {
          delta -= s.falseAccusationPenalty;
        }
      }
      player.score += delta;
      scoreDeltas[player.id] = delta;
    });

    const summary = {
      round: gs.currentRound,
      killerId: killer ? killer.id : null,
      detectiveId: detective ? detective.id : null,
      victimId: gs.victimId,
      ambushOccurred: gs.ambushOccurred,
      accusedId: accusedId,
      outcome: outcome,
      scoreDeltas: scoreDeltas
    };

    gs.lastRoundResult = summary;
    gs.roundHistory.push(summary);
    gs.phase = PHASES.ROUND_SUMMARY;
    return next;
  }

  function shouldEndEarly(state) {
    const activeCount = getActivePlayers(state).length;
    const starting = state.gameState.startingPlayerCount || activeCount;
    if (activeCount < 4) return 'EARLY_PLAYER_THRESHOLD';
    if (activeCount < starting * 0.5) return 'EARLY_MAJORITY_LEFT';
    return null;
  }

  function checkMatchCompletion(state) {
    const early = shouldEndEarly(state);
    if (early) return early;

    const s = state.settings;
    const gs = state.gameState;
    const leaderboard = getLeaderboard(state);
    const topScore = leaderboard.length > 0 ? leaderboard[0].score : 0;
    const tiedTop = leaderboard.filter(function (p) { return p.score === topScore; }).length > 1;

    if (s.winCondition === 'TARGET_SCORE') {
      if (topScore >= s.targetScore && !tiedTop) {
        return 'TARGET_SCORE_REACHED';
      }
      if (topScore >= s.targetScore && tiedTop) {
        // Continue to sudden-death tiebreaker round
        return null;
      }
      return null;
    }

    if (gs.currentRound >= s.totalRounds) {
      return 'ROUNDS_COMPLETED';
    }
    return null;
  }

  function proceedAfterRoundSummary(state, rng) {
    if (state.gameState.phase !== PHASES.ROUND_SUMMARY) {
      throw new Error('Can only proceed from Round Summary.');
    }
    const next = clone(state);
    const reason = checkMatchCompletion(next);
    if (reason) {
      next.gameState.phase = PHASES.GAME_OVER;
      next.gameState.endReason = reason;
      return next;
    }
    next.gameState.currentRound += 1;
    return dealRound(next, rng);
  }

  function resetToSetup(state) {
    const next = clone(state);
    next.gameState.phase = PHASES.SETUP;
    next.gameState.currentRound = 0;
    next.gameState.lastRoundResult = null;
    next.gameState.endReason = null;
    next.gameState.players.forEach(function (p) {
      p.score = 0;
      p.currentRole = null;
      p.isEliminatedThisRound = false;
    });
    return next;
  }

  ns.ROLES = ROLES;
  ns.PHASES = PHASES;
  ns.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  ns.engine = {
    createInitialState: createInitialState,
    getActivePlayers: getActivePlayers,
    findPlayer: findPlayer,
    getLivingSuspects: getLivingSuspects,
    getCurrentRevealPlayer: getCurrentRevealPlayer,
    getPlayerByRole: getPlayerByRole,
    getLeaderboard: getLeaderboard,
    updateSettings: updateSettings,
    addPlayer: addPlayer,
    removePlayer: removePlayer,
    renamePlayer: renamePlayer,
    setPlayerActive: setPlayerActive,
    leaveMatchMidGame: leaveMatchMidGame,
    startMatch: startMatch,
    dealRound: dealRound,
    advanceReveal: advanceReveal,
    submitAudioCrimeTarget: submitAudioCrimeTarget,
    startInterrogation: startInterrogation,
    drawNextPrompt: drawNextPrompt,
    toggleTimerPause: toggleTimerPause,
    tickTimer: tickTimer,
    openAccusation: openAccusation,
    cancelAccusation: cancelAccusation,
    makeAccusation: makeAccusation,
    shouldEndEarly: shouldEndEarly,
    checkMatchCompletion: checkMatchCompletion,
    proceedAfterRoundSummary: proceedAfterRoundSummary,
    resetToSetup: resetToSetup
  };
})(typeof window !== 'undefined' ? window : globalThis);
