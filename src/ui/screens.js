(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(totalSeconds) {
    const sec = Math.max(0, Number(totalSeconds) || 0);
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return String(mins).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
  }

  function roleLabel(role) {
    if (role === ns.ROLES.KILLER) return 'Killer';
    if (role === ns.ROLES.DETECTIVE) return 'Detective';
    return 'Civilian';
  }

  function rolePillClass(role) {
    if (role === ns.ROLES.KILLER) return 'pill pill-killer';
    if (role === ns.ROLES.DETECTIVE) return 'pill pill-detective';
    return 'pill pill-civilian';
  }

  function formatDelta(val) {
    const n = Number(val) || 0;
    return (n >= 0 ? '+' : '') + n;
  }

  function renderSetup(state, ui) {
    const s = state.settings;
    const gs = state.gameState;
    const activeCount = ns.engine.getActivePlayers(state).length;
    const canStart = activeCount >= 4;

    const playerRows = gs.players
      .map(function (p, index) {
        return (
          '<div class="player-item">' +
            '<div class="row">' +
              '<span class="pill">' + (index + 1) + '</span>' +
              '<strong>' + escapeHtml(p.name) + '</strong>' +
            '</div>' +
            '<div class="row">' +
              '<button class="btn btn-sm btn-ghost" data-action="remove-player" data-player-id="' + escapeHtml(p.id) + '" aria-label="Remove ' + escapeHtml(p.name) + '">Remove</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    const errorBanner = ui.errorMessage
      ? '<div class="alert alert-danger" role="alert">' + escapeHtml(ui.errorMessage) + '</div>'
      : '';

    const modeTabs = ns.onlineUi && ns.onlineUi.renderModeTabs
      ? ns.onlineUi.renderModeTabs('LOCAL', ui.serverAvailable, ui.checkingServer)
      : '';

    /* [Previous implementation - Step 4]
    return (
      errorBanner +
      '<div class="grid-2">' +
    */
    return (
      modeTabs +
      errorBanner +
      '<div class="grid-2">' +
        '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Player Roster</h2>' +
            '<span class="pill ' + (canStart ? 'pill-civilian' : 'pill-killer') + '">' + activeCount + ' / 4+ Players</span>' +
          '</div>' +
          '<form id="add-player-form" class="row">' +
            '<input id="new-player-name" type="text" maxlength="24" placeholder="Enter player name..." autocomplete="off" style="flex:1; min-width: 150px;" />' +
            '<button type="submit" class="btn btn-amber">Add</button>' +
          '</form>' +
          '<div class="player-list">' + playerRows + '</div>' +
          (!canStart
            ? '<div class="alert alert-warning">Add at least 4 players so every round has 1 Killer, 1 Detective, 1 Victim, and at least 1 other suspect.</div>'
            : '<p class="muted small">Pass-and-play order follows this list around the table.</p>') +
        '</section>' +

        '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Match Configuration</h2>' +
            '<span class="pill pill-sky">Local Pass &amp; Play</span>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="field">' +
              '<label for="setting-win-condition">Match Length</label>' +
              '<select id="setting-win-condition" data-setting="winCondition">' +
                '<option value="ROUNDS"' + (s.winCondition === 'ROUNDS' ? ' selected' : '') + '>Fixed Rounds</option>' +
                '<option value="TARGET_SCORE"' + (s.winCondition === 'TARGET_SCORE' ? ' selected' : '') + '>Target Score</option>' +
              '</select>' +
            '</div>' +
            (s.winCondition === 'ROUNDS'
              ? '<div class="field">' +
                  '<label for="setting-total-rounds">Total Rounds</label>' +
                  '<input id="setting-total-rounds" type="number" min="1" max="30" value="' + s.totalRounds + '" data-setting="totalRounds" />' +
                '</div>'
              : '<div class="field">' +
                  '<label for="setting-target-score">Target Score</label>' +
                  '<input id="setting-target-score" type="number" min="500" step="100" value="' + s.targetScore + '" data-setting="targetScore" />' +
                '</div>') +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="field">' +
              '<label for="setting-killer-pts">Killer Pts (X)</label>' +
              '<input id="setting-killer-pts" type="number" min="100" step="50" value="' + s.killerPoints + '" data-setting="killerPoints" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="setting-detective-pts">Detective Pts (Y)</label>' +
              '<input id="setting-detective-pts" type="number" min="100" step="50" value="' + s.detectivePoints + '" data-setting="detectivePoints" />' +
            '</div>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="field">' +
              '<label for="setting-civilian-pts">Civilian Pts (Z)</label>' +
              '<input id="setting-civilian-pts" type="number" min="0" step="50" value="' + s.civilianPoints + '" data-setting="civilianPoints" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="setting-crime-mode">Crime Phase Mode</label>' +
              '<select id="setting-crime-mode" data-setting="crimeMode">' +
                '<option value="PASS_AND_PLAY"' + (s.crimeMode === 'PASS_AND_PLAY' ? ' selected' : '') + '>Pass &amp; Play (1 Pass)</option>' +
                '<option value="AUDIO_MODERATOR"' + (s.crimeMode === 'AUDIO_MODERATOR' ? ' selected' : '') + '>Audio Moderator (Eyes Closed)</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="field">' +
              '<label for="setting-timer-sec">Timer Duration</label>' +
              '<select id="setting-timer-sec" data-setting="timerSeconds"' + (!s.useTimer ? ' disabled' : '') + '>' +
                '<option value="60"' + (s.timerSeconds === 60 ? ' selected' : '') + '>60 seconds</option>' +
                '<option value="90"' + (s.timerSeconds === 90 ? ' selected' : '') + '>90 seconds</option>' +
                '<option value="120"' + (s.timerSeconds === 120 ? ' selected' : '') + '>120 seconds</option>' +
                '<option value="180"' + (s.timerSeconds === 180 ? ' selected' : '') + '>180 seconds</option>' +
              '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label for="setting-max-questions">Question Cap</label>' +
              '<select id="setting-max-questions" data-setting="maxQuestions"' + (!s.usePromptDeck ? ' disabled' : '') + '>' +
                '<option value="3"' + (s.maxQuestions === 3 ? ' selected' : '') + '>3 Questions</option>' +
                '<option value="5"' + (s.maxQuestions === 5 ? ' selected' : '') + '>5 Questions</option>' +
                '<option value="8"' + (s.maxQuestions === 8 ? ' selected' : '') + '>8 Questions</option>' +
                '<option value="unlimited"' + (s.maxQuestions === null ? ' selected' : '') + '>Unlimited</option>' +
              '</select>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label for="setting-ambush-rule">If Killer Targets Detective</label>' +
            '<select id="setting-ambush-rule" data-setting="ambushRule">' +
              '<option value="SURVIVE"' + (s.ambushRule === 'SURVIVE' ? ' selected' : '') + '>Close Call — Detective survives (no victim)</option>' +
              '<option value="CROSSFIRE"' + (s.ambushRule === 'CROSSFIRE' ? ' selected' : '') + '>Crossfire — Random Civilian becomes victim</option>' +
            '</select>' +
          '</div>' +

          '<label class="toggle-row">' +
            '<span>Interrogation Countdown Timer</span>' +
            '<input type="checkbox" data-setting-bool="useTimer"' + (s.useTimer ? ' checked' : '') + ' />' +
          '</label>' +

          '<label class="toggle-row">' +
            '<span>Built-in Interrogation Prompt Deck</span>' +
            '<input type="checkbox" data-setting-bool="usePromptDeck"' + (s.usePromptDeck ? ' checked' : '') + ' />' +
          '</label>' +

          '<label class="toggle-row">' +
            '<span>False Accusation Penalty (-' + s.falseAccusationPenalty + ' pts to wrongly accused Civilian)</span>' +
            '<input type="checkbox" data-setting-bool="useFalseAccusationPenalty"' + (s.useFalseAccusationPenalty ? ' checked' : '') + ' />' +
          '</label>' +
          (s.useFalseAccusationPenalty
            ? '<div class="field">' +
                '<label for="setting-false-penalty">False Accusation Penalty (pts)</label>' +
                '<input id="setting-false-penalty" type="number" min="0" step="25" value="' + s.falseAccusationPenalty + '" data-setting="falseAccusationPenalty" />' +
              '</div>'
            : '') +
        '</section>' +
      '</div>' +
      '<button class="btn btn-primary btn-lg" data-action="start-match"' + (canStart ? '' : ' disabled') + '>Start Match (Round 1)</button>'
    );
  }

  function renderRoleReveal(state, ui) {
    const gs = state.gameState;
    const player = ns.engine.getCurrentRevealPlayer(state);
    if (!player) return '';

    const progress = 'Player ' + (gs.revealIndex + 1) + ' of ' + gs.revealOrder.length;
    const roundBadge = state.settings.winCondition === 'ROUNDS'
      ? 'Round ' + gs.currentRound + ' / ' + state.settings.totalRounds
      : 'Round ' + gs.currentRound + ' (Target ' + state.settings.targetScore + ')';

    if (!ui.isRoleRevealed) {
      return (
        '<section class="card center-stage stack">' +
          '<div class="row-between">' +
            '<span class="pill">' + roundBadge + '</span>' +
            '<span class="pill">' + progress + '</span>' +
          '</div>' +
          '<p class="muted">Pass the device privately to</p>' +
          '<div class="hero-name">' + escapeHtml(player.name) + '</div>' +
          '<p class="muted small">Make sure nobody else can see your screen before tapping below.</p>' +
          '<button class="btn btn-amber btn-lg" data-action="reveal-role">I am ' + escapeHtml(player.name) + ' — Reveal My Role</button>' +
          '<button class="btn btn-sm btn-ghost" data-action="leave-local-player" data-player-id="' + escapeHtml(player.id) + '">' + escapeHtml(player.name) + ' Left the Game</button>' +
        '</section>'
      );
    }

    const role = player.currentRole;
    let roleDesc = 'Stay calm, answer honestly, and help the Detective spot contradictions.';
    if (role === ns.ROLES.DETECTIVE) {
      roleDesc = 'Keep your identity secret for now! Once the crime happens, step forward to interrogate and catch the Killer.';
    } else if (role === ns.ROLES.KILLER) {
      roleDesc = state.settings.crimeMode === 'PASS_AND_PLAY'
        ? 'Blend in during interrogation—but first, secretly choose who to eliminate this round!'
        : 'Keep a straight face! You will choose your victim when the Audio Moderator cues you.';
    }

    let killerTargetSection = '';
    const isKillerPassKill = role === ns.ROLES.KILLER && state.settings.crimeMode === 'PASS_AND_PLAY';
    if (isKillerPassKill) {
      const targets = ns.engine.getActivePlayers(state).filter(function (p) {
        return p.id !== player.id;
      });
      killerTargetSection =
        '<div class="stack" style="margin-top:8px;">' +
          '<div class="field-label">Choose Your Target</div>' +
          '<div class="target-grid">' +
            targets.map(function (t) {
              const selected = ui.selectedKillTargetId === t.id ? ' selected' : '';
              return (
                '<button type="button" class="target-btn' + selected + '" data-action="select-kill-target" data-target-id="' + escapeHtml(t.id) + '">' +
                  escapeHtml(t.name) +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>';
    }

    const isLast = gs.revealIndex + 1 >= gs.revealOrder.length;
    const hideDisabled = isKillerPassKill && !ui.selectedKillTargetId;

    return (
      '<section class="card center-stage stack">' +
        '<div class="row-between">' +
          '<span class="pill">' + escapeHtml(player.name) + '</span>' +
          '<span class="pill">' + progress + '</span>' +
        '</div>' +
        '<div class="role-banner ' + role + '">' +
          '<div class="' + rolePillClass(role) + '">' + roleLabel(role).toUpperCase() + '</div>' +
          '<h2 style="margin:10px 0 6px;">You are the ' + roleLabel(role) + '</h2>' +
          '<p class="muted" style="margin:0;">' + roleDesc + '</p>' +
        '</div>' +
        killerTargetSection +
        '<button class="btn btn-primary btn-lg" data-action="hide-and-pass"' + (hideDisabled ? ' disabled' : '') + '>' +
          (isLast ? 'Hide Role &amp; Continue' : 'Hide Role &amp; Pass Device') +
        '</button>' +
      '</section>'
    );
  }

  function renderAudioCrimeSelect(state, ui) {
    const killer = ns.engine.getPlayerByRole(state, ns.ROLES.KILLER);
    const targets = ns.engine.getActivePlayers(state).filter(function (p) {
      return !killer || p.id !== killer.id;
    });

    return (
      '<section class="card center-stage stack">' +
        '<div class="row-between">' +
          '<span class="pill pill-killer">Audio Moderator Phase</span>' +
          '<button class="btn btn-sm btn-ghost" data-action="replay-audio-cue">Replay Voice Cue</button>' +
        '</div>' +
        '<h2>Everyone, Close Your Eyes!</h2>' +
        '<p class="muted">Killer, silently open your eyes, tap your victim below, then close your eyes again.</p>' +
        '<div class="target-grid">' +
          targets.map(function (t) {
            const selected = ui.selectedKillTargetId === t.id ? ' selected' : '';
            return (
              '<button type="button" class="target-btn' + selected + '" data-action="select-kill-target" data-target-id="' + escapeHtml(t.id) + '">' +
                escapeHtml(t.name) +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<button class="btn btn-primary btn-lg" data-action="confirm-audio-kill"' + (ui.selectedKillTargetId ? '' : ' disabled') + '>Confirm Elimination</button>' +
      '</section>'
    );
  }

  function renderCrimeAnnouncement(state) {
    const gs = state.gameState;
    const victim = gs.victimId ? ns.engine.findPlayer(state, gs.victimId) : null;

    let headline = '';
    let subtext = '';
    let bannerClass = 'alert-danger';

    if (gs.ambushOccurred && !victim) {
      headline = 'Ambush Failed — Nobody Was Eliminated!';
      subtext = 'The Killer tried to strike the Detective, who survived the close call. All non-Detectives remain suspects!';
      bannerClass = 'alert-warning';
    } else if (gs.ambushOccurred && victim) {
      headline = 'Crossfire! ' + escapeHtml(victim.name) + ' Was Eliminated!';
      subtext = 'The Killer aimed for the Detective, but ' + escapeHtml(victim.name) + ' was caught in the crossfire and is out for this round.';
    } else if (victim) {
      headline = escapeHtml(victim.name) + ' Has Been Eliminated!';
      subtext = escapeHtml(victim.name) + ' is out for this round and must stay silent—no hints or gestures.';
    }

    return (
      '<section class="card center-stage stack">' +
        '<span class="pill pill-killer" style="align-self:center;">Crime Scene</span>' +
        '<h2 style="font-size:1.7rem; margin:6px 0;">' + headline + '</h2>' +
        '<div class="alert ' + bannerClass + '">' + subtext + '</div>' +
        '<p class="muted"><strong>Detective, step forward</strong> and take control of the device.</p>' +
        '<button class="btn btn-amber btn-lg" data-action="start-interrogation">Detective Ready — Start Interrogation</button>' +
      '</section>'
    );
  }

  function renderInterrogation(state) {
    const s = state.settings;
    const gs = state.gameState;
    const detective = ns.engine.getPlayerByRole(state, ns.ROLES.DETECTIVE);
    const suspects = ns.engine.getLivingSuspects(state);
    const victim = gs.victimId ? ns.engine.findPlayer(state, gs.victimId) : null;

    /* [Previous implementation - Step 4]
    const timerBlock = s.useTimer
      ? '<div class="row">' +
          '<span class="timer-display' + (gs.remainingSeconds <= 15 ? ' urgent' : '') + '">' + formatTime(gs.remainingSeconds) + '</span>' +
          '<button class="btn btn-sm" data-action="toggle-timer">' + (gs.isTimerPaused ? 'Resume' : 'Pause') + '</button>' +
        '</div>'
      : '<span class="pill pill-sky">Timer Off</span>';
    */
    const timerBlock = s.useTimer
      ? '<div class="row">' +
          '<span id="interrogation-timer" class="timer-display' + (gs.remainingSeconds <= 15 ? ' urgent' : '') + '">' + formatTime(gs.remainingSeconds) + '</span>' +
          '<button class="btn btn-sm" data-action="toggle-timer">' + (gs.isTimerPaused ? 'Resume' : 'Pause') + '</button>' +
        '</div>'
      : '<span class="pill pill-sky">Timer Off</span>';

    const capText = s.maxQuestions === null
      ? gs.questionsAsked + ' asked'
      : gs.questionsAsked + ' / ' + s.maxQuestions + ' questions';
    const promptDisabled = !s.usePromptDeck || (s.maxQuestions !== null && gs.questionsAsked >= s.maxQuestions);

    const promptBlock = s.usePromptDeck
      ? '<div class="stack">' +
          '<div class="row-between">' +
            '<span class="field-label">Interrogation Prompt</span>' +
            '<span class="pill">' + capText + '</span>' +
          '</div>' +
          '<div class="prompt-box">' +
            (gs.currentPrompt
              ? escapeHtml(gs.currentPrompt.text)
              : '<span class="muted">Tap "Generate Question" to draw an interrogation prompt.</span>') +
          '</div>' +
          '<button class="btn btn-amber" data-action="draw-prompt"' + (promptDisabled ? ' disabled' : '') + '>' +
            (promptDisabled ? 'Question Limit Reached' : 'Generate Question') +
          '</button>' +
        '</div>'
      : '<div class="alert alert-warning">Built-in Prompt Deck is OFF. Ask your own questions!</div>';

    const suspectList = suspects
      .map(function (p) {
        return (
          '<div class="player-item">' +
            '<strong>' + escapeHtml(p.name) + '</strong>' +
            '<span class="pill">Suspect</span>' +
          '</div>'
        );
      })
      .join('');

    const victimRow = victim
      ? '<div class="player-item eliminated">' +
          '<strong>' + escapeHtml(victim.name) + '</strong>' +
          '<span class="pill pill-victim">Victim (Muted)</span>' +
        '</div>'
      : '';

    return (
      '<section class="card stack">' +
        '<div class="row-between">' +
          '<div class="row">' +
            '<span class="pill">Round ' + gs.currentRound + '</span>' +
            (detective ? '<span class="pill pill-detective">Detective: ' + escapeHtml(detective.name) + '</span>' : '') +
          '</div>' +
          timerBlock +
        '</div>' +
        promptBlock +
      '</section>' +
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h3 class="card-title">Living Suspects (' + suspects.length + ')</h3>' +
          '<span class="muted small">Question the room before making your arrest</span>' +
        '</div>' +
        '<div class="player-list">' + suspectList + victimRow + '</div>' +
        '<button class="btn btn-primary btn-lg" data-action="open-accusation">Make Accusation</button>' +
      '</section>'
    );
  }

  function renderAccusation(state, ui) {
    const suspects = ns.engine.getLivingSuspects(state);

    return (
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h2 class="card-title">Make Your Accusation</h2>' +
          '<button class="btn btn-sm btn-ghost" data-action="cancel-accusation">Back to Interrogation</button>' +
        '</div>' +
        '<p class="muted">Select the player you believe is the <strong>Killer</strong>. You only get one shot!</p>' +
        '<div class="target-grid">' +
          suspects.map(function (p) {
            const selected = ui.selectedAccusedId === p.id ? ' selected' : '';
            return (
              '<button type="button" class="target-btn' + selected + '" data-action="select-accused" data-player-id="' + escapeHtml(p.id) + '">' +
                escapeHtml(p.name) +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<button class="btn btn-primary btn-lg" data-action="confirm-accusation"' + (ui.selectedAccusedId ? '' : ' disabled') + '>Lock In Accusation</button>' +
      '</section>'
    );
  }

  function renderRoundSummary(state) {
    const gs = state.gameState;
    const res = gs.lastRoundResult;
    if (!res) return '';

    const killer = res.killerId ? ns.engine.findPlayer(state, res.killerId) : null;
    const accused = res.accusedId ? ns.engine.findPlayer(state, res.accusedId) : null;
    const victim = res.victimId ? ns.engine.findPlayer(state, res.victimId) : null;

    let outcomeBanner = '';
    if (res.outcome === 'DETECTIVE_WIN') {
      outcomeBanner =
        '<div class="alert alert-success">' +
          '<strong>Case Closed!</strong> The Detective correctly arrested <strong>' + escapeHtml(killer ? killer.name : '') + '</strong>.' +
        '</div>';
    } else if (res.outcome === 'TIMER_EXPIRED') {
      outcomeBanner =
        '<div class="alert alert-danger">' +
          '<strong>Time Expired!</strong> The Detective ran out of time—<strong>' + escapeHtml(killer ? killer.name : '') + '</strong> escaped!' +
        '</div>';
    } else if (res.outcome === 'DETECTIVE_LEFT') {
      outcomeBanner =
        '<div class="alert alert-danger">' +
          '<strong>Detective Left!</strong> Killer <strong>' + escapeHtml(killer ? killer.name : '') + '</strong> escaped!' +
        '</div>';
    } else {
      outcomeBanner =
        '<div class="alert alert-danger">' +
          '<strong>Wrong Arrest!</strong> The Detective accused <strong>' + escapeHtml(accused ? accused.name : '') + '</strong>, letting Killer <strong>' + escapeHtml(killer ? killer.name : '') + '</strong> escape!' +
        '</div>';
    }

    const leaderboard = ns.engine.getLeaderboard(state);
    const rows = leaderboard
      .map(function (p, idx) {
        const delta = res.scoreDeltas[p.id];
        const deltaBadge = delta !== undefined
          ? '<span class="pill">' + formatDelta(delta) + ' pts</span>'
          : '<span class="pill">Inactive</span>';
        const roleBadge = p.currentRole
          ? '<span class="' + rolePillClass(p.currentRole) + '">' + roleLabel(p.currentRole) + '</span>'
          : '';
        const victimBadge = victim && victim.id === p.id
          ? '<span class="pill pill-victim">Victim</span>'
          : '';

        return (
          '<div class="podium-row' + (idx === 0 ? ' winner' : '') + '">' +
            '<div class="row">' +
              '<strong>#' + (idx + 1) + ' ' + escapeHtml(p.name) + '</strong>' +
              roleBadge +
              victimBadge +
            '</div>' +
            '<div class="row">' +
              deltaBadge +
              '<strong>' + p.score + ' pts</strong>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    const earlyReason = ns.engine.shouldEndEarly(state);
    const earlyWarning = earlyReason
      ? '<div class="alert alert-warning">Active players dropped below the safe threshold. Continuing will trigger an Early Match Conclusion.</div>'
      : '';

    const completion = ns.engine.checkMatchCompletion(state);
    const nextBtnLabel = completion ? 'View Final Podium' : 'Start Round ' + (gs.currentRound + 1);

    return (
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h2 class="card-title">Round ' + res.round + ' Summary</h2>' +
          '<button class="btn btn-sm" data-action="open-manage-players">Manage Players</button>' +
        '</div>' +
        outcomeBanner +
        earlyWarning +
        '<div class="stack">' + rows + '</div>' +
        '<button class="btn btn-primary btn-lg" data-action="proceed-round">' + nextBtnLabel + '</button>' +
      '</section>'
    );
  }

  function renderGameOver(state) {
    const gs = state.gameState;
    const leaderboard = ns.engine.getLeaderboard(state);
    const topScore = leaderboard.length ? leaderboard[0].score : 0;
    const winners = leaderboard.filter(function (p) { return p.score === topScore; });

    let reasonLabel = 'Match Complete';
    if (gs.endReason === 'EARLY_PLAYER_THRESHOLD') {
      reasonLabel = 'Early Match Conclusion (< 4 Active Players)';
    } else if (gs.endReason === 'EARLY_MAJORITY_LEFT') {
      reasonLabel = 'Early Match Conclusion (> 50% Roster Left)';
    } else if (gs.endReason === 'TARGET_SCORE_REACHED') {
      reasonLabel = 'Target Score Reached (' + state.settings.targetScore + ' pts)';
    } else if (gs.endReason === 'ROUNDS_COMPLETED') {
      reasonLabel = 'All ' + state.settings.totalRounds + ' Rounds Completed';
    }

    const winnerNames = winners.map(function (w) { return escapeHtml(w.name); }).join(' &amp; ');

    const standings = leaderboard
      .map(function (p, idx) {
        return (
          '<div class="podium-row' + (p.score === topScore ? ' winner' : '') + '">' +
            '<div class="row">' +
              '<strong>#' + (idx + 1) + ' ' + escapeHtml(p.name) + '</strong>' +
              (!p.isActive ? '<span class="pill">Left Match</span>' : '') +
            '</div>' +
            '<strong>' + p.score + ' pts</strong>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<section class="card center-stage stack">' +
        '<span class="pill pill-detective" style="align-self:center;">' + reasonLabel + '</span>' +
        '<h2 style="font-size:2rem; margin:6px 0;">Winner: ' + winnerNames + '</h2>' +
        '<p class="muted">Finished with <strong>' + topScore + ' points</strong> across ' + gs.roundHistory.length + ' round(s).</p>' +
        '<div class="stack" style="text-align:left;">' + standings + '</div>' +
        '<div class="grid-2">' +
          '<button class="btn btn-amber btn-lg" data-action="play-again-same">Play Again (Same Roster)</button>' +
          '<button class="btn btn-ghost btn-lg" data-action="back-to-setup">Back to Setup</button>' +
        '</div>' +
      '</section>'
    );
  }

  function renderManagePlayersModal(state, ui) {
    const activeCount = ns.engine.getActivePlayers(state).length;
    const rows = state.gameState.players
      .map(function (p) {
        return (
          '<div class="player-item">' +
            '<div class="row">' +
              '<strong>' + escapeHtml(p.name) + '</strong>' +
              '<span class="pill">' + p.score + ' pts</span>' +
            '</div>' +
            '<button class="btn btn-sm ' + (p.isActive ? 'btn-ghost' : 'btn-amber') + '" data-action="toggle-player-active" data-player-id="' + escapeHtml(p.id) + '">' +
              (p.isActive ? 'Mark Left' : 'Rejoin') +
            '</button>' +
          '</div>'
        );
      })
      .join('');

    const errorHtml = ui.modalError
      ? '<div class="alert alert-danger">' + escapeHtml(ui.modalError) + '</div>'
      : '';

    return (
      '<div class="modal-panel stack">' +
        '<div class="row-between">' +
          '<h3 class="card-title">Manage Players (' + activeCount + ' Active)</h3>' +
          '<button class="btn btn-sm btn-ghost" data-action="close-modal">Close</button>' +
        '</div>' +
        errorHtml +
        '<form id="modal-add-player-form" class="row">' +
          '<input id="modal-new-player-name" type="text" maxlength="24" placeholder="Add late joiner (starts at 0 pts)..." style="flex:1;" />' +
          '<button type="submit" class="btn btn-amber">Add</button>' +
        '</form>' +
        '<div class="player-list">' + rows + '</div>' +
        (activeCount < 4
          ? '<div class="alert alert-warning">Fewer than 4 active players remaining. Proceeding to the next round will end the match early.</div>'
          : '') +
      '</div>'
    );
  }

  function renderRulesModal() {
    return (
      '<div class="modal-panel stack">' +
        '<div class="row-between">' +
          '<h3 class="card-title">How to Play Dead Ringer</h3>' +
          '<button class="btn btn-sm btn-ghost" data-action="close-modal">Close</button>' +
        '</div>' +
        '<p class="small"><strong>1. Secret Roles:</strong> Each round deals 1 Killer, 1 Detective, and Civilians. Pass the device privately so each player views their role.</p>' +
        '<p class="small"><strong>2. The Crime:</strong> The Killer secretly chooses a Victim. If the Killer targets the Detective, the Detective survives (or a random Civilian takes the hit if Crossfire is enabled).</p>' +
        '<p class="small"><strong>3. Interrogation:</strong> The Detective steps forward and questions living suspects using the Prompt Deck before the timer runs out. The Victim stays silent.</p>' +
        '<p class="small"><strong>4. Scoring:</strong> Catching the Killer awards the Detective (+Y) and Civilians (+Z). If the Killer escapes or time expires, the Killer (+X) and Civilians (+Z) score.</p>' +
      '</div>'
    );
  }

  function renderTopbarActions(state, ui) {
    const muteLabel = ns.sfx && ns.sfx.isMuted() ? 'SFX: Off' : 'SFX: On';
    const inOnlineMode = ui && ui.appMode === 'ONLINE';
    const inOnlineRoom = inOnlineMode && Boolean(ui && ui.inOnlineRoom);
    const inGame = !inOnlineMode && state.gameState.phase !== ns.PHASES.SETUP;
    /* [Previous implementation - Step 4]
    const commsBtn = ns.comms
      ? '<button class="btn btn-sm btn-ghost" data-action="open-comms-modal">Voice &amp; Chat</button>'
      : '';
    */
    const commsBtn = !inOnlineMode && ns.comms
      ? '<button class="btn btn-sm btn-ghost" data-action="open-comms-modal">Voice &amp; Chat</button>'
      : '';

    return (
      commsBtn +
      '<button class="btn btn-sm btn-ghost" data-action="open-rules-modal">Rules</button>' +
      '<button class="btn btn-sm btn-ghost" data-action="toggle-mute">' + muteLabel + '</button>' +
      (inOnlineRoom ? '<button class="btn btn-sm btn-ghost" data-action="leave-online-room">Leave Game</button>' : '') +
      (inGame ? '<button class="btn btn-sm btn-ghost" data-action="open-manage-players">Players / Leave</button>' : '') +
      (inGame ? '<button class="btn btn-sm btn-ghost" data-action="back-to-setup">End Match</button>' : '')
    );
  }

  function renderScreen(state, ui) {
    switch (state.gameState.phase) {
      case ns.PHASES.SETUP:
        return renderSetup(state, ui);
      case ns.PHASES.ROLE_REVEAL:
        return renderRoleReveal(state, ui);
      case ns.PHASES.CRIME_AUDIO_SELECT:
        return renderAudioCrimeSelect(state, ui);
      case ns.PHASES.CRIME_ANNOUNCEMENT:
        return renderCrimeAnnouncement(state);
      case ns.PHASES.INTERROGATION:
        return renderInterrogation(state);
      case ns.PHASES.ACCUSATION:
        return renderAccusation(state, ui);
      case ns.PHASES.ROUND_SUMMARY:
        return renderRoundSummary(state);
      case ns.PHASES.GAME_OVER:
        return renderGameOver(state);
      default:
        return '<div class="card">Unknown game phase.</div>';
    }
  }

  function renderCommsModal(state) {
    const comms = ns.comms;
    const status = comms ? comms.getStatus() : null;
    const messages = comms ? comms.getMessages() : [];
    const activePlayers = ns.engine.getActivePlayers(state);

    const speakerPills = activePlayers
      .map(function (p) {
        const canSpeak = comms ? comms.canPlayerSpeak(state, p.id) : true;
        return (
          '<span class="pill ' + (canSpeak ? 'pill-civilian' : 'pill-victim') + '">' +
            escapeHtml(p.name) + (canSpeak ? ': Can Speak' : ': Muted (Victim)') +
          '</span>'
        );
      })
      .join('');

    const msgRows = messages.length
      ? messages
          .map(function (m) {
            return (
              '<div class="player-item">' +
                '<div><strong>' + escapeHtml(m.sender) + ':</strong> ' + escapeHtml(m.text) + '</div>' +
                '<span class="muted small">' + escapeHtml(m.timestamp) + '</span>' +
              '</div>'
            );
          })
          .join('')
      : '<p class="muted small">No alibi notes logged yet.</p>';

    return (
      '<div class="modal-panel stack">' +
        '<div class="row-between">' +
          '<h3 class="card-title">Voice &amp; Chat (Architecture Preview)</h3>' +
          '<button class="btn btn-sm btn-ghost" data-action="close-modal">Close</button>' +
        '</div>' +
        '<div class="alert alert-warning">' +
          '<strong>Local Pass &amp; Play Mode:</strong> Real-time online WebSocket Chat &amp; WebRTC Voice channels are stubbed in <code>src/comms/commsStub.js</code> for Phase 2–4. ' +
          (status ? 'Mic Preview: <strong>' + (status.micMuted ? 'Muted' : 'Ready') + '</strong>.' : '') +
        '</div>' +
        '<div class="row">' +
          '<button class="btn btn-sm" data-action="toggle-comms-mic">' + (status && !status.micMuted ? 'Mute Mic Preview' : 'Unmute Mic Preview') + '</button>' +
          '<button class="btn btn-sm btn-ghost" data-action="clear-comms-log">Clear Notes</button>' +
        '</div>' +
        '<div class="stack">' +
          '<div class="field-label">Role-Aware Voice / Chat Permissions</div>' +
          '<div class="row">' + speakerPills + '</div>' +
        '</div>' +
        '<div class="stack">' +
          '<div class="field-label">Local Table Alibi Log</div>' +
          '<form id="comms-note-form" class="row">' +
            '<input id="comms-sender" type="text" maxlength="20" placeholder="Name" style="width:120px;" />' +
            '<input id="comms-text" type="text" maxlength="120" placeholder="Log an alibi or suspicion..." style="flex:1;" />' +
            '<button type="submit" class="btn btn-amber">Send</button>' +
          '</form>' +
          '<div class="player-list">' + msgRows + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* [Previous implementation - Step 4]
  ns.ui = {
    escapeHtml: escapeHtml,
    renderTopbarActions: renderTopbarActions,
    renderScreen: renderScreen,
    renderManagePlayersModal: renderManagePlayersModal,
    renderRulesModal: renderRulesModal
  };
  */
  /* [Previous implementation - Step 5]
  ns.ui = {
    escapeHtml: escapeHtml,
    renderTopbarActions: renderTopbarActions,
    renderScreen: renderScreen,
    renderManagePlayersModal: renderManagePlayersModal,
    renderRulesModal: renderRulesModal,
    renderCommsModal: renderCommsModal
  };
  */
  ns.ui = {
    escapeHtml: escapeHtml,
    formatTime: formatTime,
    renderTopbarActions: renderTopbarActions,
    renderScreen: renderScreen,
    renderManagePlayersModal: renderManagePlayersModal,
    renderRulesModal: renderRulesModal,
    renderCommsModal: renderCommsModal
  };
})(typeof window !== 'undefined' ? window : globalThis);
