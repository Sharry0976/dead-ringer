(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  function esc(str) {
    return ns.ui && ns.ui.escapeHtml ? ns.ui.escapeHtml(str) : String(str || '');
  }

  function fmtTime(sec) {
    return ns.ui && ns.ui.formatTime ? ns.ui.formatTime(sec) : String(sec || 0);
  }

  function roleLabel(role) {
    if (role === 'KILLER') return 'Killer';
    if (role === 'DETECTIVE') return 'Detective';
    return 'Civilian';
  }

  function rolePillClass(role) {
    if (role === 'KILLER') return 'pill pill-killer';
    if (role === 'DETECTIVE') return 'pill pill-detective';
    return 'pill pill-civilian';
  }

  function findPlayer(onlineState, pid) {
    return (onlineState.gameState.players || []).find(function (p) {
      return p.id === pid;
    }) || null;
  }

  function getActivePlayers(onlineState) {
    return (onlineState.gameState.players || []).filter(function (p) {
      return p.isActive;
    });
  }

  function renderModeTabs(mode, serverAvailable, checkingServer) {
    let statusPill = '<span class="pill pill-civilian" style="margin-left:auto;">Server Live</span>';
    if (checkingServer) {
      statusPill = '<span class="pill pill-detective" style="margin-left:auto;">Waking Server…</span>';
    } else if (!serverAvailable) {
      statusPill = '<span class="pill pill-victim" style="margin-left:auto;">Offline Mode</span>';
    }
    return (
      '<div class="mode-tabs">' +
        '<button class="mode-tab' + (mode === 'ONLINE' ? ' active' : '') + '" data-action="switch-mode-online">' +
          'Online Room (Join with Code)' +
        '</button>' +
        '<button class="mode-tab' + (mode === 'LOCAL' ? ' active' : '') + '" data-action="switch-mode-local">' +
          'Local Pass &amp; Play' +
        '</button>' +
        statusPill +
      '</div>'
    );
  }

  function renderOnlineEntry(ui) {
    const prefillCode = esc(ui.prefillRoomCode || '');
    const errHtml = ui.onlineError
      ? '<div class="alert alert-danger" role="alert">' + esc(ui.onlineError) + '</div>'
      : '';
    let offlineBanner = '';
    if (ui.checkingServer) {
      offlineBanner = '<div class="alert alert-warning">Connecting to online server (Render free tier may take up to 30–50s to wake up)…</div>';
    } else if (!ui.serverAvailable) {
      offlineBanner =
        '<div class="alert alert-warning row-between">' +
          '<span>Online server is currently unreachable. Start <code>python server.py</code>, retry waking the server, or switch to <strong>Local Pass &amp; Play</strong>.</span>' +
          '<button type="button" class="btn btn-sm btn-amber" data-action="retry-server-check">Retry Server</button>' +
        '</div>';
    }

    return (
      renderModeTabs('ONLINE', ui.serverAvailable, ui.checkingServer) +
      errHtml +
      offlineBanner +
      '<div class="grid-2">' +
        '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Join with Room Code</h2>' +
            '<span class="pill pill-sky">Player</span>' +
          '</div>' +
          '<form id="online-join-form" class="stack">' +
            '<div class="field">' +
              '<label for="join-room-code">Room Code</label>' +
              '<input id="join-room-code" type="text" maxlength="8" placeholder="e.g. AB3KQ" value="' + prefillCode + '" style="text-transform:uppercase; font-weight:700; letter-spacing:0.12em;" autocomplete="off" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="join-player-name">Your Name</label>' +
              '<input id="join-player-name" type="text" maxlength="24" placeholder="Enter your name..." autocomplete="off" />' +
            '</div>' +
            '<button type="submit" class="btn btn-amber btn-lg"' + (ui.serverAvailable ? '' : ' disabled') + '>Join Room</button>' +
          '</form>' +
        '</section>' +

        '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Host New Room</h2>' +
            '<span class="pill pill-detective">Host</span>' +
          '</div>' +
          '<form id="online-create-form" class="stack">' +
            '<div class="field">' +
              '<label for="host-player-name">Host Name</label>' +
              '<input id="host-player-name" type="text" maxlength="24" placeholder="Enter your name..." autocomplete="off" />' +
            '</div>' +
            '<p class="muted small">Create a cross-platform room and share the 5-character code or link with friends on phones, tablets, or laptops.</p>' +
            '<button type="submit" class="btn btn-primary btn-lg"' + (ui.serverAvailable ? '' : ' disabled') + '>Create Room</button>' +
          '</form>' +
        '</section>' +
      '</div>'
    );
  }

  function renderLobby(onlineState, ui) {
    const s = onlineState.settings;
    const gs = onlineState.gameState;
    const isHost = onlineState.viewerId === onlineState.hostId;
    const activePlayers = getActivePlayers(onlineState);
    const canStart = activePlayers.length >= 4;
    const hostPlayer = findPlayer(onlineState, onlineState.hostId);

    const playerRows = (gs.players || [])
      .map(function (p) {
        const isMe = p.id === onlineState.viewerId;
        const isP_Host = p.id === onlineState.hostId;
        return (
          '<div class="player-item">' +
            '<div class="row">' +
              '<strong>' + esc(p.name) + (isMe ? ' (You)' : '') + '</strong>' +
              (isP_Host ? '<span class="pill pill-detective">Host</span>' : '') +
            '</div>' +
            '<span class="pill ' + (p.isActive ? 'pill-civilian' : 'pill-victim') + '">' +
              (p.isActive ? 'Joined' : 'Waiting') +
            '</span>' +
          '</div>'
        );
      })
      .join('');

    const settingsSection = isHost
      ? '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Room Settings</h2>' +
            '<span class="pill pill-detective">Host Controls</span>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field">' +
              '<label>Match Length</label>' +
              '<select data-online-setting="winCondition">' +
                '<option value="ROUNDS"' + (s.winCondition === 'ROUNDS' ? ' selected' : '') + '>Fixed Rounds</option>' +
                '<option value="TARGET_SCORE"' + (s.winCondition === 'TARGET_SCORE' ? ' selected' : '') + '>Target Score</option>' +
              '</select>' +
            '</div>' +
            (s.winCondition === 'ROUNDS'
              ? '<div class="field"><label>Total Rounds</label><input type="number" min="1" max="30" value="' + s.totalRounds + '" data-online-setting="totalRounds" /></div>'
              : '<div class="field"><label>Target Score</label><input type="number" min="500" step="100" value="' + s.targetScore + '" data-online-setting="targetScore" /></div>') +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Killer Pts (X)</label><input type="number" min="100" step="50" value="' + s.killerPoints + '" data-online-setting="killerPoints" /></div>' +
            '<div class="field"><label>Detective Pts (Y)</label><input type="number" min="100" step="50" value="' + s.detectivePoints + '" data-online-setting="detectivePoints" /></div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field">' +
              '<label>Civilian Pts (Z)</label>' +
              '<input type="number" min="0" step="50" value="' + s.civilianPoints + '" data-online-setting="civilianPoints" />' +
            '</div>' +
            '<div class="field">' +
              '<label>Timer Duration</label>' +
              '<select data-online-setting="timerSeconds"' + (!s.useTimer ? ' disabled' : '') + '>' +
                '<option value="60"' + (s.timerSeconds === 60 ? ' selected' : '') + '>60 seconds</option>' +
                '<option value="90"' + (s.timerSeconds === 90 ? ' selected' : '') + '>90 seconds</option>' +
                '<option value="120"' + (s.timerSeconds === 120 ? ' selected' : '') + '>120 seconds</option>' +
                '<option value="180"' + (s.timerSeconds === 180 ? ' selected' : '') + '>180 seconds</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            '<div class="field">' +
              '<label>Question Cap</label>' +
              '<select data-online-setting="maxQuestions"' + (!s.usePromptDeck ? ' disabled' : '') + '>' +
                '<option value="3"' + (s.maxQuestions === 3 ? ' selected' : '') + '>3 Questions</option>' +
                '<option value="5"' + (s.maxQuestions === 5 ? ' selected' : '') + '>5 Questions</option>' +
                '<option value="8"' + (s.maxQuestions === 8 ? ' selected' : '') + '>8 Questions</option>' +
                '<option value="unlimited"' + (s.maxQuestions === null ? ' selected' : '') + '>Unlimited</option>' +
              '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label>If Killer Targets Detective</label>' +
              '<select data-online-setting="ambushRule">' +
                '<option value="SURVIVE"' + (s.ambushRule === 'SURVIVE' ? ' selected' : '') + '>Close Call — Detective survives (no victim)</option>' +
                '<option value="CROSSFIRE"' + (s.ambushRule === 'CROSSFIRE' ? ' selected' : '') + '>Crossfire — Random Civilian becomes victim</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<label class="toggle-row"><span>Countdown Timer</span><input type="checkbox" data-online-setting-bool="useTimer"' + (s.useTimer ? ' checked' : '') + ' /></label>' +
          '<label class="toggle-row"><span>Interrogation Prompt Deck</span><input type="checkbox" data-online-setting-bool="usePromptDeck"' + (s.usePromptDeck ? ' checked' : '') + ' /></label>' +
          '<label class="toggle-row"><span>False Accusation Penalty (-' + s.falseAccusationPenalty + ' pts)</span><input type="checkbox" data-online-setting-bool="useFalseAccusationPenalty"' + (s.useFalseAccusationPenalty ? ' checked' : '') + ' /></label>' +
          (s.useFalseAccusationPenalty
            ? '<div class="field"><label>False Accusation Penalty (pts)</label><input type="number" min="0" step="25" value="' + s.falseAccusationPenalty + '" data-online-setting="falseAccusationPenalty" /></div>'
            : '') +
        '</section>'
      : '<section class="card stack">' +
          '<h2 class="card-title">Match Rules</h2>' +
          '<p class="muted small">Host <strong>' + esc(hostPlayer ? hostPlayer.name : 'Host') + '</strong> is configuring the room.</p>' +
          '<div class="row">' +
            '<span class="pill">' + (s.winCondition === 'ROUNDS' ? s.totalRounds + ' Rounds' : 'First to ' + s.targetScore + ' pts') + '</span>' +
            '<span class="pill">Killer +' + s.killerPoints + '</span>' +
            '<span class="pill">Detective +' + s.detectivePoints + '</span>' +
            '<span class="pill">Civilian +' + s.civilianPoints + '</span>' +
            '<span class="pill">' + (s.useTimer ? s.timerSeconds + 's Timer' : 'No Timer') + '</span>' +
            '<span class="pill">' + (!s.usePromptDeck ? 'Prompts Off' : s.maxQuestions === null ? 'Unlimited Prompts' : s.maxQuestions + ' Prompts') + '</span>' +
            (s.useFalseAccusationPenalty ? '<span class="pill">False Accusation -' + s.falseAccusationPenalty + '</span>' : '') +
          '</div>' +
        '</section>';

    return (
      '<section class="card room-banner">' +
        '<div>' +
          '<div class="field-label">Room Code</div>' +
          '<div class="room-code-display">' + esc(onlineState.roomCode) + '</div>' +
        '</div>' +
        '<div class="row">' +
          '<button class="btn btn-amber btn-sm" data-action="copy-room-link">Copy Invite Link</button>' +
          '<button class="btn btn-ghost btn-sm" data-action="leave-online-room">Leave Room</button>' +
        '</div>' +
      '</section>' +
      (ui.onlineNotice ? '<div class="alert alert-success">' + esc(ui.onlineNotice) + '</div>' : '') +
      '<div class="grid-2">' +
        '<section class="card stack">' +
          '<div class="card-header">' +
            '<h2 class="card-title">Players</h2>' +
            '<span class="pill ' + (canStart ? 'pill-civilian' : 'pill-killer') + '">' + activePlayers.length + ' / 4+</span>' +
          '</div>' +
          '<div class="player-list">' + playerRows + '</div>' +
          (!canStart ? '<div class="alert alert-warning">Waiting for at least 4 players to join with code <strong>' + esc(onlineState.roomCode) + '</strong>.</div>' : '') +
        '</section>' +
        settingsSection +
      '</div>' +
      (isHost
        ? '<button class="btn btn-primary btn-lg" data-action="online-start-match"' + (canStart ? '' : ' disabled') + '>Start Match (Round 1)</button>'
        : '<div class="card center-stage"><strong>Waiting for host to start the match...</strong></div>')
    );
  }

  function renderSecretPhase(onlineState, ui) {
    const gs = onlineState.gameState;
    const me = findPlayer(onlineState, onlineState.viewerId);
    const myRole = onlineState.viewerRole;
    const isHost = onlineState.viewerId === onlineState.hostId;
    const active = getActivePlayers(onlineState);
    const readyCount = active.filter(function (p) { return p.readyThisPhase; }).length;
    const alreadyReady = Boolean(me && me.readyThisPhase);

    let roleDesc = 'Keep your role secret! Confirm ready, then prepare to defend your alibi.';
    if (myRole === 'DETECTIVE') {
      roleDesc = 'Keep your identity hidden for now! Once the crime happens, step forward to interrogate the room.';
    } else if (myRole === 'KILLER') {
      roleDesc = 'Select who you want to eliminate this round on your screen, then lock in your strike!';
    }

    let killerTargetsHtml = '';
    if (myRole === 'KILLER') {
      const targets = active.filter(function (p) { return p.id !== onlineState.viewerId; });
      const chosenId = gs.killerTargetId || ui.selectedKillTargetId;
      killerTargetsHtml =
        '<div class="stack" style="margin-top:8px;">' +
          '<div class="field-label">Choose Who to Eliminate</div>' +
          '<div class="target-grid">' +
            targets.map(function (t) {
              const selected = chosenId === t.id ? ' selected' : '';
              return (
                '<button type="button" class="target-btn' + selected + '"' + (alreadyReady ? ' disabled' : '') + ' data-action="select-kill-target" data-target-id="' + esc(t.id) + '">' +
                  esc(t.name) +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>';
    }

    const readyDisabled = alreadyReady || (myRole === 'KILLER' && !ui.selectedKillTargetId);
    const playerStatusPills = active
      .map(function (p) {
        return '<span class="pill ' + (p.readyThisPhase ? 'pill-civilian' : '') + '">' + esc(p.name) + (p.readyThisPhase ? ' ✓' : ' …') + '</span>';
      })
      .join('');

    return (
      '<section class="card center-stage stack">' +
        '<div class="row-between">' +
          '<span class="pill">Round ' + gs.currentRound + '</span>' +
          '<span class="pill">Ready: ' + readyCount + ' / ' + active.length + '</span>' +
        '</div>' +
        '<div class="role-banner ' + esc(myRole) + '">' +
          '<div class="' + rolePillClass(myRole) + '">' + roleLabel(myRole).toUpperCase() + '</div>' +
          '<h2 style="margin:10px 0 6px;">You are the ' + roleLabel(myRole) + '</h2>' +
          '<p class="muted" style="margin:0;">' + roleDesc + '</p>' +
        '</div>' +
        killerTargetsHtml +
        '<button class="btn btn-primary btn-lg" data-action="online-secret-ready"' + (readyDisabled ? ' disabled' : '') + '>' +
          (alreadyReady
            ? 'Locked In — Waiting for Other Players...'
            : myRole === 'KILLER'
              ? 'Eliminate Target &amp; Lock In'
              : 'Confirm Role Ready') +
        '</button>' +
        '<div class="row" style="justify-content:center;">' + playerStatusPills + '</div>' +
        (isHost && gs.killerTargetChosen && readyCount < active.length
          ? '<button class="btn btn-sm btn-ghost" data-action="online-force-crime">Host: Force Reveal Crime Now</button>'
          : '') +
      '</section>'
    );
  }

  function renderCrimeAnnouncement(onlineState) {
    const gs = onlineState.gameState;
    const victim = gs.victimId ? findPlayer(onlineState, gs.victimId) : null;
    const detective = (gs.players || []).find(function (p) { return p.currentRole === 'DETECTIVE'; });
    const isDetective = detective && detective.id === onlineState.viewerId;
    const isHost = onlineState.viewerId === onlineState.hostId;

    let headline = '';
    let subtext = '';
    let bannerClass = 'alert-danger';

    if (gs.ambushOccurred && !victim) {
      headline = 'Ambush Failed — Nobody Was Eliminated!';
      subtext = 'The Killer struck the Detective, who survived! All non-Detectives remain suspects.';
      bannerClass = 'alert-warning';
    } else if (gs.ambushOccurred && victim) {
      headline = 'Crossfire! ' + esc(victim.name) + ' Was Eliminated!';
      subtext = 'The Killer targeted the Detective, but ' + esc(victim.name) + ' was caught in the crossfire and is muted this round.';
    } else if (victim) {
      headline = esc(victim.name) + ' Has Been Eliminated!';
      subtext = esc(victim.name) + ' is out for this round (chat &amp; mic muted during interrogation).';
    }

    return (
      '<section class="card center-stage stack">' +
        '<span class="pill pill-killer" style="align-self:center;">Crime Scene</span>' +
        '<h2 style="font-size:1.7rem; margin:6px 0;">' + headline + '</h2>' +
        '<div class="alert ' + bannerClass + '">' + subtext + '</div>' +
        '<p class="muted"><strong>Detective ' + esc(detective ? detective.name : '') + '</strong>, step forward to lead the interrogation!</p>' +
        (isDetective || isHost
          ? '<button class="btn btn-amber btn-lg" data-action="online-start-interrogation">Start Interrogation</button>'
          : '<p class="muted small">Waiting for the Detective or Host to begin interrogation...</p>') +
      '</section>'
    );
  }

  function renderInterrogation(onlineState) {
    const s = onlineState.settings;
    const gs = onlineState.gameState;
    const detective = (gs.players || []).find(function (p) { return p.currentRole === 'DETECTIVE'; });
    const isDetective = detective && detective.id === onlineState.viewerId;
    const isHost = onlineState.viewerId === onlineState.hostId;
    const victim = gs.victimId ? findPlayer(onlineState, gs.victimId) : null;
    const suspects = getActivePlayers(onlineState).filter(function (p) {
      return !p.isEliminatedThisRound && (!detective || p.id !== detective.id);
    });

    const timerBlock = s.useTimer
      ? '<div class="row">' +
          '<span id="online-timer" class="timer-display' + (gs.remainingSeconds <= 15 ? ' urgent' : '') + '">' + fmtTime(gs.remainingSeconds) + '</span>' +
          ((isDetective || isHost)
            ? '<button class="btn btn-sm" data-action="online-toggle-timer">' + (gs.isTimerPaused ? 'Resume' : 'Pause') + '</button>'
            : '') +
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
              ? esc(gs.currentPrompt.text)
              : '<span class="muted">' + (isDetective ? 'Tap "Generate Question" to draw a prompt.' : 'Waiting for Detective to draw a prompt...') + '</span>') +
          '</div>' +
          (isDetective
            ? '<button class="btn btn-amber" data-action="online-draw-prompt"' + (promptDisabled ? ' disabled' : '') + '>' +
                (promptDisabled ? 'Question Limit Reached' : 'Generate Question') +
              '</button>'
            : '') +
        '</div>'
      : '';

    const suspectRows = suspects
      .map(function (p) {
        return (
          '<div class="player-item">' +
            '<strong>' + esc(p.name) + (p.id === onlineState.viewerId ? ' (You)' : '') + '</strong>' +
            '<span class="pill">Suspect</span>' +
          '</div>'
        );
      })
      .join('');

    const victimRow = victim
      ? '<div class="player-item eliminated">' +
          '<strong>' + esc(victim.name) + (victim.id === onlineState.viewerId ? ' (You)' : '') + '</strong>' +
          '<span class="pill pill-victim">Victim (Muted)</span>' +
        '</div>'
      : '';

    return (
      '<section class="card stack">' +
        '<div class="row-between">' +
          '<div class="row">' +
            '<span class="pill">Round ' + gs.currentRound + '</span>' +
            (detective ? '<span class="pill pill-detective">Detective: ' + esc(detective.name) + '</span>' : '') +
          '</div>' +
          timerBlock +
        '</div>' +
        promptBlock +
      '</section>' +
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h3 class="card-title">Living Suspects (' + suspects.length + ')</h3>' +
        '</div>' +
        '<div class="player-list">' + suspectRows + victimRow + '</div>' +
        (isDetective
          ? '<button class="btn btn-primary btn-lg" data-action="online-open-accusation">Make Accusation</button>'
          : '<p class="muted small">Defend your alibi in voice or chat while Detective ' + esc(detective ? detective.name : '') + ' decides.</p>') +
      '</section>'
    );
  }

  function renderAccusation(onlineState, ui) {
    const gs = onlineState.gameState;
    const detective = (gs.players || []).find(function (p) { return p.currentRole === 'DETECTIVE'; });
    const isDetective = detective && detective.id === onlineState.viewerId;

    if (!isDetective) {
      return (
        '<section class="card center-stage stack">' +
          '<span class="pill pill-detective" style="align-self:center;">Accusation Underway</span>' +
          '<h2>Detective ' + esc(detective ? detective.name : '') + ' is making the final arrest!</h2>' +
          '<p class="muted">Hold your breath...</p>' +
        '</section>'
      );
    }

    const suspects = getActivePlayers(onlineState).filter(function (p) {
      return !p.isEliminatedThisRound && p.id !== detective.id;
    });

    return (
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h2 class="card-title">Make Your Accusation</h2>' +
          '<button class="btn btn-sm btn-ghost" data-action="online-cancel-accusation">Back</button>' +
        '</div>' +
        '<p class="muted">Select the player you believe is the <strong>Killer</strong>:</p>' +
        '<div class="target-grid">' +
          suspects.map(function (p) {
            const selected = ui.selectedAccusedId === p.id ? ' selected' : '';
            return (
              '<button type="button" class="target-btn' + selected + '" data-action="select-accused" data-player-id="' + esc(p.id) + '">' +
                esc(p.name) +
              '</button>'
            );
          }).join('') +
        '</div>' +
        '<button class="btn btn-primary btn-lg" data-action="online-confirm-accusation"' + (ui.selectedAccusedId ? '' : ' disabled') + '>Lock In Accusation</button>' +
      '</section>'
    );
  }

  function renderRoundSummary(onlineState) {
    const gs = onlineState.gameState;
    const res = gs.lastRoundResult;
    if (!res) return '';
    const isHost = onlineState.viewerId === onlineState.hostId;
    const killer = res.killerId ? findPlayer(onlineState, res.killerId) : null;
    const accused = res.accusedId ? findPlayer(onlineState, res.accusedId) : null;
    const victim = res.victimId ? findPlayer(onlineState, res.victimId) : null;

    let outcomeBanner = '';
    if (res.outcome === 'DETECTIVE_WIN') {
      outcomeBanner = '<div class="alert alert-success"><strong>Case Closed!</strong> Detective arrested <strong>' + esc(killer ? killer.name : '') + '</strong>.</div>';
    } else if (res.outcome === 'TIMER_EXPIRED') {
      outcomeBanner = '<div class="alert alert-danger"><strong>Time Expired!</strong> Killer <strong>' + esc(killer ? killer.name : '') + '</strong> escaped!</div>';
    } else if (res.outcome === 'DETECTIVE_LEFT') {
      outcomeBanner = '<div class="alert alert-danger"><strong>Detective Left!</strong> Killer <strong>' + esc(killer ? killer.name : '') + '</strong> escaped!</div>';
    } else {
      outcomeBanner = '<div class="alert alert-danger"><strong>Wrong Arrest!</strong> Detective accused <strong>' + esc(accused ? accused.name : '') + '</strong>, letting Killer <strong>' + esc(killer ? killer.name : '') + '</strong> escape!</div>';
    }

    const sorted = (gs.players || []).slice().sort(function (a, b) {
      return b.score - a.score;
    });

    const rows = sorted
      .map(function (p, idx) {
        const delta = res.scoreDeltas[p.id];
        const deltaText = delta !== undefined ? ((delta >= 0 ? '+' : '') + delta + ' pts') : 'Inactive';
        return (
          '<div class="podium-row' + (idx === 0 ? ' winner' : '') + '">' +
            '<div class="row">' +
              '<strong>#' + (idx + 1) + ' ' + esc(p.name) + '</strong>' +
              (p.currentRole ? '<span class="' + rolePillClass(p.currentRole) + '">' + roleLabel(p.currentRole) + '</span>' : '') +
              (victim && victim.id === p.id ? '<span class="pill pill-victim">Victim</span>' : '') +
            '</div>' +
            '<div class="row">' +
              '<span class="pill">' + deltaText + '</span>' +
              '<strong>' + p.score + ' pts</strong>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    const nextLabel = gs.completionReason ? 'View Final Podium' : 'Start Round ' + (gs.currentRound + 1);

    return (
      '<section class="card stack">' +
        '<div class="card-header">' +
          '<h2 class="card-title">Round ' + res.round + ' Summary</h2>' +
          (isHost ? '<button class="btn btn-sm" data-action="open-online-manage-players">Manage Players</button>' : '') +
        '</div>' +
        outcomeBanner +
        (gs.earlyEndReason ? '<div class="alert alert-warning">Active players below threshold — continuing triggers Early Match Conclusion.</div>' : '') +
        '<div class="stack">' + rows + '</div>' +
        (isHost
          ? '<button class="btn btn-primary btn-lg" data-action="online-proceed-round">' + nextLabel + '</button>'
          : '<p class="muted small" style="text-align:center;">Waiting for host to start next round...</p>') +
      '</section>'
    );
  }

  function renderGameOver(onlineState) {
    const gs = onlineState.gameState;
    const isHost = onlineState.viewerId === onlineState.hostId;
    const sorted = (gs.players || []).slice().sort(function (a, b) {
      return b.score - a.score;
    });
    const topScore = sorted.length ? sorted[0].score : 0;
    const winners = sorted.filter(function (p) { return p.score === topScore; });

    let reasonLabel = 'Match Complete';
    if (gs.endReason === 'EARLY_PLAYER_THRESHOLD') reasonLabel = 'Early Match Conclusion (< 4 Active Players)';
    else if (gs.endReason === 'EARLY_MAJORITY_LEFT') reasonLabel = 'Early Match Conclusion (> 50% Left)';
    else if (gs.endReason === 'TARGET_SCORE_REACHED') reasonLabel = 'Target Score Reached (' + onlineState.settings.targetScore + ' pts)';
    else if (gs.endReason === 'ROUNDS_COMPLETED') reasonLabel = 'All ' + onlineState.settings.totalRounds + ' Rounds Completed';

    const rows = sorted
      .map(function (p, idx) {
        return (
          '<div class="podium-row' + (p.score === topScore ? ' winner' : '') + '">' +
            '<strong>#' + (idx + 1) + ' ' + esc(p.name) + '</strong>' +
            '<strong>' + p.score + ' pts</strong>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<section class="card center-stage stack">' +
        '<span class="pill pill-detective" style="align-self:center;">' + reasonLabel + '</span>' +
        '<h2 style="font-size:2rem; margin:6px 0;">Winner: ' + winners.map(function (w) { return esc(w.name); }).join(' &amp; ') + '</h2>' +
        '<div class="stack" style="text-align:left;">' + rows + '</div>' +
        (isHost
          ? '<div class="grid-2">' +
              '<button class="btn btn-amber btn-lg" data-action="online-start-match">Play Again</button>' +
              '<button class="btn btn-ghost btn-lg" data-action="online-back-to-lobby">Back to Lobby</button>' +
            '</div>' +
            '<button class="btn btn-ghost btn-lg" data-action="leave-online-room">Leave Room</button>'
          : '<button class="btn btn-ghost btn-lg" data-action="leave-online-room">Leave Room</button>') +
      '</section>'
    );
  }

  function renderCommsDock(onlineState) {
    const gs = onlineState.gameState;
    const me = findPlayer(onlineState, onlineState.viewerId);
    const victimMuted = Boolean(me && me.isEliminatedThisRound) && (gs.phase === 'INTERROGATION' || gs.phase === 'ACCUSATION');
    const voiceStatus = ns.voice ? ns.voice.getStatus() : { supported: false, joined: false };

    const chatRows = (onlineState.chat || [])
      .map(function (m) {
        return (
          '<div class="chat-msg">' +
            '<span class="chat-sender">' + esc(m.senderName) + ':</span> ' +
            '<span>' + esc(m.text) + '</span>' +
            '<span class="muted small" style="margin-left:auto;">' + esc(m.timestamp) + '</span>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<section class="card stack" id="online-comms-dock">' +
        '<div class="row-between">' +
          '<div class="row">' +
            '<h3 class="card-title">Room Voice &amp; Chat</h3>' +
            '<span class="pill">Code: ' + esc(onlineState.roomCode) + '</span>' +
          '</div>' +
          '<div class="row">' +
            (!voiceStatus.joined
              ? '<button class="btn btn-sm btn-amber" data-action="voice-join">Join Voice</button>'
              : '<button class="btn btn-sm ' + (voiceStatus.effectiveMuted ? 'btn-primary' : 'btn-amber') + '" data-action="voice-toggle-mute"' + (voiceStatus.roleForcedMuted ? ' disabled' : '') + '>' +
                  (voiceStatus.roleForcedMuted ? 'Muted (Victim)' : voiceStatus.userMuted ? 'Unmute Mic' : 'Mic Live (' + voiceStatus.peerCount + ')') +
                '</button>' +
                '<button class="btn btn-sm btn-ghost" data-action="voice-leave">Leave Voice</button>') +
            '<button class="btn btn-sm btn-ghost" data-action="leave-online-room">Leave Game</button>' +
          '</div>' +
        '</div>' +
        (voiceStatus.error ? '<div class="alert alert-warning small">' + esc(voiceStatus.error) + '</div>' : '') +
        '<div id="online-chat-feed" class="chat-feed">' +
          (chatRows || '<p class="muted small" style="margin:0;">No messages yet. Say hello or share your alibi!</p>') +
        '</div>' +
        '<form id="online-chat-form" class="row">' +
          '<input id="online-chat-input" type="text" maxlength="240" placeholder="' + (victimMuted ? 'Victim is muted during interrogation...' : 'Send a message to the room...') + '"' + (victimMuted ? ' disabled' : '') + ' style="flex:1;" autocomplete="off" />' +
          '<button type="submit" class="btn btn-amber"' + (victimMuted ? ' disabled' : '') + '>Send</button>' +
        '</form>' +
      '</section>'
    );
  }

  function renderOnlineManagePlayersModal(onlineState) {
    const activeCount = getActivePlayers(onlineState).length;
    const rows = (onlineState.gameState.players || [])
      .map(function (p) {
        const isHostPlayer = p.id === onlineState.hostId;
        return (
          '<div class="player-item">' +
            '<div class="row">' +
              '<strong>' + esc(p.name) + '</strong>' +
              (isHostPlayer ? '<span class="pill pill-detective">Host</span>' : '') +
              '<span class="pill">' + p.score + ' pts</span>' +
            '</div>' +
            '<button class="btn btn-sm ' + (p.isActive ? 'btn-ghost' : 'btn-amber') + '" data-action="online-toggle-player-active" data-player-id="' + esc(p.id) + '"' + (isHostPlayer && p.isActive ? ' disabled' : '') + '>' +
              (p.isActive ? 'Mark Left' : 'Activate') +
            '</button>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="modal-panel stack">' +
        '<div class="row-between">' +
          '<h3 class="card-title">Manage Room Players (' + activeCount + ' Active)</h3>' +
          '<button class="btn btn-sm btn-ghost" data-action="close-modal">Close</button>' +
        '</div>' +
        '<div class="player-list">' + rows + '</div>' +
      '</div>'
    );
  }

  function renderOnlineScreen(onlineState, ui) {
    if (!onlineState) {
      return renderOnlineEntry(ui);
    }

    const errHtml = ui.onlineError
      ? '<div class="alert alert-danger" role="alert">' + esc(ui.onlineError) + '</div>'
      : '';

    let mainHtml = '';
    switch (onlineState.gameState.phase) {
      case 'LOBBY':
        mainHtml = renderLobby(onlineState, ui);
        break;
      case 'SECRET_PHASE':
        mainHtml = renderSecretPhase(onlineState, ui);
        break;
      case 'CRIME_ANNOUNCEMENT':
        mainHtml = renderCrimeAnnouncement(onlineState);
        break;
      case 'INTERROGATION':
        mainHtml = renderInterrogation(onlineState);
        break;
      case 'ACCUSATION':
        mainHtml = renderAccusation(onlineState, ui);
        break;
      case 'ROUND_SUMMARY':
        mainHtml = renderRoundSummary(onlineState);
        break;
      case 'GAME_OVER':
        mainHtml = renderGameOver(onlineState);
        break;
      default:
        mainHtml = '<div class="card">Unknown room phase.</div>';
    }

    return errHtml + mainHtml + renderCommsDock(onlineState);
  }

  ns.onlineUi = {
    renderModeTabs: renderModeTabs,
    renderOnlineScreen: renderOnlineScreen,
    renderOnlineManagePlayersModal: renderOnlineManagePlayersModal
  };
})(typeof window !== 'undefined' ? window : globalThis);
