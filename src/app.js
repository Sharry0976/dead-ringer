(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});
  const STORAGE_KEY = 'dead_ringer_state_v1';

  /* [Previous implementation - Step 4]
  let state = loadSavedState() || ns.engine.createInitialState();
  let ui = {
    isRoleRevealed: false,
    selectedKillTargetId: null,
    selectedAccusedId: null,
    errorMessage: null,
    activeModal: null, // 'MANAGE_PLAYERS' | 'RULES' | 'COMMS' | null
    modalError: null
  };
  */
  let state = loadSavedState() || ns.engine.createInitialState();
  let onlineState = null;
  let ui = {
    appMode: 'ONLINE', // 'ONLINE' | 'LOCAL'
    serverAvailable: false,
    checkingServer: Boolean(ns.online),
    prefillRoomCode: getQueryRoomCode(),
    onlineError: null,
    onlineNotice: null,
    isRoleRevealed: false,
    selectedKillTargetId: null,
    selectedAccusedId: null,
    errorMessage: null,
    activeModal: null, // 'MANAGE_PLAYERS' | 'ONLINE_MANAGE_PLAYERS' | 'RULES' | 'COMMS' | null
    modalError: null
  };

  function getQueryRoomCode() {
    try {
      const params = new URLSearchParams(root.location.search || '');
      return (params.get('room') || '').trim().toUpperCase();
    } catch (_e) {
      return '';
    }
  }

  let timerHandle = null;

  function loadSavedState() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.settings || !parsed.gameState) return null;
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function persistState() {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  function syncTimerInterval() {
    const shouldTick =
      state.gameState.phase === ns.PHASES.INTERROGATION &&
      state.settings.useTimer &&
      !state.gameState.isTimerPaused;

    /* [Previous implementation - Step 4]
    if (shouldTick && !timerHandle) {
      timerHandle = root.setInterval(function () {
        const prevPhase = state.gameState.phase;
        state = ns.engine.tickTimer(state);
        if (state.gameState.phase === ns.PHASES.INTERROGATION && ns.sfx) {
          ns.sfx.playTick(state.gameState.remainingSeconds <= 10);
        } else if (prevPhase === ns.PHASES.INTERROGATION && state.gameState.phase === ns.PHASES.ROUND_SUMMARY) {
          if (ns.sfx) ns.sfx.playKillerEscape();
        }
        persistState();
        render();
      }, 1000);
    } else if (!shouldTick && timerHandle) {
    */
    if (shouldTick && !timerHandle) {
      timerHandle = root.setInterval(function () {
        const prevPhase = state.gameState.phase;
        state = ns.engine.tickTimer(state);
        if (state.gameState.phase === ns.PHASES.INTERROGATION) {
          if (ns.sfx) ns.sfx.playTick(state.gameState.remainingSeconds <= 10);
          persistState();
          const timerEl = document.getElementById('interrogation-timer');
          if (timerEl && ns.ui && ns.ui.formatTime) {
            timerEl.textContent = ns.ui.formatTime(state.gameState.remainingSeconds);
            timerEl.classList.toggle('urgent', state.gameState.remainingSeconds <= 15);
          } else {
            render();
          }
        } else if (prevPhase === ns.PHASES.INTERROGATION && state.gameState.phase === ns.PHASES.ROUND_SUMMARY) {
          if (ns.sfx) ns.sfx.playKillerEscape();
          ui.activeModal = null;
          persistState();
          render();
        }
      }, 1000);
    } else if (!shouldTick && timerHandle) {
      root.clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  /* [Previous implementation - Step 5]
  function render() {
    const appRoot = document.getElementById('app-root');
    const topbarActions = document.getElementById('topbar-actions');
    const modalRoot = document.getElementById('modal-root');

    ui.inOnlineRoom = Boolean(onlineState);

    if (topbarActions) {
      topbarActions.innerHTML = ns.ui.renderTopbarActions(state, ui);
    }
    if (appRoot) {
      appRoot.innerHTML = ns.ui.renderScreen(state, ui);
    }
    if (modalRoot) {
      if (ui.activeModal === 'MANAGE_PLAYERS') {
        modalRoot.innerHTML = ns.ui.renderManagePlayersModal(state, ui);
        modalRoot.classList.remove('hidden');
      } else if (ui.activeModal === 'RULES') {
        modalRoot.innerHTML = ns.ui.renderRulesModal();
        modalRoot.classList.remove('hidden');
      } else if (ui.activeModal === 'COMMS' && ns.ui.renderCommsModal) {
        modalRoot.innerHTML = ns.ui.renderCommsModal(state);
        modalRoot.classList.remove('hidden');
      } else {
        modalRoot.innerHTML = '';
        modalRoot.classList.add('hidden');
      }
    }

    syncTimerInterval();
  }
  */
  function render() {
    const appRoot = document.getElementById('app-root');
    const topbarActions = document.getElementById('topbar-actions');
    const modalRoot = document.getElementById('modal-root');

    ui.inOnlineRoom = Boolean(onlineState);

    if (topbarActions) {
      topbarActions.innerHTML = ns.ui.renderTopbarActions(state, ui);
    }
    if (appRoot) {
      if (ui.appMode === 'ONLINE' && ns.onlineUi) {
        appRoot.innerHTML = ns.onlineUi.renderOnlineScreen(onlineState, ui);
      } else {
        appRoot.innerHTML = ns.ui.renderScreen(state, ui);
      }
    }
    if (modalRoot) {
      if (ui.activeModal === 'MANAGE_PLAYERS') {
        modalRoot.innerHTML = ns.ui.renderManagePlayersModal(state, ui);
        modalRoot.classList.remove('hidden');
      } else if (ui.activeModal === 'ONLINE_MANAGE_PLAYERS' && onlineState && ns.onlineUi) {
        modalRoot.innerHTML = ns.onlineUi.renderOnlineManagePlayersModal(onlineState);
        modalRoot.classList.remove('hidden');
      } else if (ui.activeModal === 'RULES') {
        modalRoot.innerHTML = ns.ui.renderRulesModal();
        modalRoot.classList.remove('hidden');
      } else if (ui.activeModal === 'COMMS' && ns.ui.renderCommsModal) {
        modalRoot.innerHTML = ns.ui.renderCommsModal(state);
        modalRoot.classList.remove('hidden');
      } else {
        modalRoot.innerHTML = '';
        modalRoot.classList.add('hidden');
      }
    }

    syncTimerInterval();
  }

  function announceCrimeAudio() {
    if (!ns.sfx) return;
    if (state.gameState.ambushOccurred && !state.gameState.victimId) {
      ns.sfx.playAmbushChime();
    } else {
      ns.sfx.playCrimeChime();
    }
    if (state.settings.crimeMode === 'AUDIO_MODERATOR') {
      const victim = state.gameState.victimId
        ? ns.engine.findPlayer(state, state.gameState.victimId)
        : null;
      const line = victim
        ? 'Everyone open your eyes. ' + victim.name + ' has been eliminated. Detective, step forward.'
        : 'Everyone open your eyes. An ambush failed and everyone survived. Detective, step forward.';
      ns.sfx.speak(line);
    }
  }

  function handleAction(action, targetEl) {
    ui.errorMessage = null;
    ui.modalError = null;

    try {
      switch (action) {
        case 'remove-player': {
          ns.sfx.playTap();
          state = ns.engine.removePlayer(state, targetEl.dataset.playerId);
          break;
        }
        case 'start-match': {
          ns.sfx.playTap();
          state = ns.engine.startMatch(state);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          break;
        }
        case 'reveal-role': {
          ns.sfx.playRoleReveal();
          ui.isRoleRevealed = true;
          ui.selectedKillTargetId = null;
          break;
        }
        case 'select-kill-target': {
          ns.sfx.playTap();
          ui.selectedKillTargetId = targetEl.dataset.targetId;
          break;
        }
        case 'hide-and-pass': {
          ns.sfx.playTap();
          state = ns.engine.advanceReveal(state, ui.selectedKillTargetId);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          if (state.gameState.phase === ns.PHASES.CRIME_AUDIO_SELECT) {
            ns.sfx.speak('Everyone close your eyes. Killer, open your eyes and tap your victim.');
          } else if (state.gameState.phase === ns.PHASES.CRIME_ANNOUNCEMENT) {
            announceCrimeAudio();
          }
          break;
        }
        case 'replay-audio-cue': {
          ns.sfx.speak('Everyone close your eyes. Killer, open your eyes and tap your victim.');
          break;
        }
        case 'confirm-audio-kill': {
          state = ns.engine.submitAudioCrimeTarget(state, ui.selectedKillTargetId);
          ui.selectedKillTargetId = null;
          announceCrimeAudio();
          break;
        }
        case 'start-interrogation': {
          ns.sfx.playTap();
          state = ns.engine.startInterrogation(state);
          break;
        }
        case 'draw-prompt': {
          ns.sfx.playTap();
          state = ns.engine.drawNextPrompt(state);
          break;
        }
        case 'toggle-timer': {
          ns.sfx.playTap();
          state = ns.engine.toggleTimerPause(state);
          break;
        }
        case 'open-accusation': {
          ns.sfx.playTap();
          ui.selectedAccusedId = null;
          state = ns.engine.openAccusation(state);
          break;
        }
        case 'cancel-accusation': {
          ns.sfx.playTap();
          ui.selectedAccusedId = null;
          state = ns.engine.cancelAccusation(state);
          break;
        }
        case 'select-accused': {
          ns.sfx.playTap();
          ui.selectedAccusedId = targetEl.dataset.playerId;
          break;
        }
        case 'confirm-accusation': {
          state = ns.engine.makeAccusation(state, ui.selectedAccusedId);
          ui.selectedAccusedId = null;
          if (state.gameState.lastRoundResult && state.gameState.lastRoundResult.outcome === 'DETECTIVE_WIN') {
            ns.sfx.playDetectiveWin();
          } else {
            ns.sfx.playKillerEscape();
          }
          break;
        }
        case 'proceed-round': {
          ns.sfx.playTap();
          state = ns.engine.proceedAfterRoundSummary(state);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          break;
        }
        case 'open-manage-players': {
          ns.sfx.playTap();
          ui.activeModal = 'MANAGE_PLAYERS';
          break;
        }
        case 'toggle-player-active': {
          ns.sfx.playTap();
          const pid = targetEl.dataset.playerId;
          const player = ns.engine.findPlayer(state, pid);
          if (player) {
            if (
              player.isActive &&
              state.gameState.phase !== ns.PHASES.SETUP &&
              state.gameState.phase !== ns.PHASES.ROUND_SUMMARY &&
              state.gameState.phase !== ns.PHASES.GAME_OVER
            ) {
              const prevPhase = state.gameState.phase;
              state = ns.engine.leaveMatchMidGame(state, pid);
              ui.isRoleRevealed = false;
              ui.selectedKillTargetId = null;
              ui.selectedAccusedId = null;
              if (state.gameState.phase !== prevPhase) {
                ui.activeModal = null;
              }
            } else {
              state = ns.engine.setPlayerActive(state, pid, !player.isActive);
            }
          }
          break;
        }
        case 'leave-local-player': {
          ns.sfx.playTap();
          state = ns.engine.leaveMatchMidGame(state, targetEl.dataset.playerId);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          ui.activeModal = null;
          break;
        }
        case 'open-rules-modal': {
          ns.sfx.playTap();
          ui.activeModal = 'RULES';
          break;
        }
        case 'open-comms-modal': {
          ns.sfx.playTap();
          ui.activeModal = 'COMMS';
          break;
        }
        case 'toggle-comms-mic': {
          ns.sfx.playTap();
          if (ns.comms) ns.comms.toggleMicPreview();
          break;
        }
        case 'clear-comms-log': {
          ns.sfx.playTap();
          if (ns.comms) ns.comms.clearMessages();
          break;
        }
        case 'close-modal': {
          ns.sfx.playTap();
          ui.activeModal = null;
          break;
        }
        case 'toggle-mute': {
          ns.sfx.setMuted(!ns.sfx.isMuted());
          break;
        }
        case 'play-again-same': {
          ns.sfx.playTap();
          state = ns.engine.startMatch(state);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          break;
        }
        case 'back-to-setup': {
          ns.sfx.playTap();
          state = ns.engine.resetToSetup(state);
          ui.isRoleRevealed = false;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          ui.activeModal = null;
          break;
        }
        case 'switch-mode-online': {
          ns.sfx.playTap();
          ui.appMode = 'ONLINE';
          ui.onlineError = null;
          ui.onlineNotice = null;
          break;
        }
        case 'switch-mode-local': {
          ns.sfx.playTap();
          ui.appMode = 'LOCAL';
          ui.errorMessage = null;
          ui.onlineNotice = null;
          break;
        }
        case 'copy-room-link': {
          ns.sfx.playTap();
          if (onlineState) {
            const basePath = (root.location.pathname || '/');
            const shareUrl = root.location.origin + basePath + '?room=' + encodeURIComponent(onlineState.roomCode);
            const onCopied = function () {
              ui.onlineNotice = 'Invite link copied: ' + shareUrl;
              render();
            };
            const onFallback = function () {
              let copied = false;
              try {
                const ta = document.createElement('textarea');
                ta.value = shareUrl;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                copied = document.execCommand('copy');
                document.body.removeChild(ta);
              } catch (_e) {}
              ui.onlineNotice = copied
                ? 'Invite link copied: ' + shareUrl
                : 'Share this invite link: ' + shareUrl;
              render();
            };
            if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
              root.navigator.clipboard.writeText(shareUrl).then(onCopied, onFallback);
            } else {
              onFallback();
            }
            return;
          }
          break;
        }
        case 'leave-online-room': {
          ns.sfx.playTap();
          if (ns.voice) ns.voice.leaveVoice();
          if (ns.online) Promise.resolve(ns.online.leaveRoom()).catch(function () {});
          onlineState = null;
          ui.onlineError = null;
          ui.onlineNotice = null;
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          ui.activeModal = null;
          break;
        }
        case 'online-start-match': {
          ns.sfx.playTap();
          runOnlineAction('startMatch');
          return;
        }
        case 'online-secret-ready': {
          ns.sfx.playTap();
          runOnlineAction('submitSecretReady', { targetId: ui.selectedKillTargetId });
          return;
        }
        case 'online-force-crime': {
          ns.sfx.playTap();
          runOnlineAction('forceRevealCrime');
          return;
        }
        case 'online-start-interrogation': {
          ns.sfx.playTap();
          runOnlineAction('startInterrogation');
          return;
        }
        case 'online-draw-prompt': {
          ns.sfx.playTap();
          runOnlineAction('drawPrompt');
          return;
        }
        case 'online-toggle-timer': {
          ns.sfx.playTap();
          runOnlineAction('toggleTimerPause');
          return;
        }
        case 'online-open-accusation': {
          ns.sfx.playTap();
          ui.selectedAccusedId = null;
          runOnlineAction('openAccusation');
          return;
        }
        case 'online-cancel-accusation': {
          ns.sfx.playTap();
          ui.selectedAccusedId = null;
          runOnlineAction('cancelAccusation');
          return;
        }
        case 'online-confirm-accusation': {
          ns.sfx.playTap();
          runOnlineAction('makeAccusation', { accusedId: ui.selectedAccusedId });
          ui.selectedAccusedId = null;
          return;
        }
        case 'online-proceed-round': {
          ns.sfx.playTap();
          ui.selectedKillTargetId = null;
          ui.selectedAccusedId = null;
          runOnlineAction('proceedRound');
          return;
        }
        case 'online-back-to-lobby': {
          ns.sfx.playTap();
          runOnlineAction('resetToLobby');
          return;
        }
        case 'open-online-manage-players': {
          ns.sfx.playTap();
          ui.activeModal = 'ONLINE_MANAGE_PLAYERS';
          break;
        }
        case 'online-toggle-player-active': {
          ns.sfx.playTap();
          runOnlineAction('togglePlayerActive', { targetPlayerId: targetEl.dataset.playerId });
          return;
        }
        case 'voice-join': {
          ns.sfx.playTap();
          if (ns.voice && onlineState) {
            ns.voice.joinVoice(onlineState).then(function () { render(); });
          }
          return;
        }
        case 'voice-leave': {
          ns.sfx.playTap();
          if (ns.voice) ns.voice.leaveVoice();
          break;
        }
        case 'voice-toggle-mute': {
          ns.sfx.playTap();
          if (ns.voice) ns.voice.toggleMute();
          break;
        }
        case 'retry-server-check': {
          ns.sfx.playTap();
          checkOnlineServer(true);
          return;
        }
        default:
          break;
      }
    } catch (err) {
      if (ui.activeModal === 'MANAGE_PLAYERS') {
        ui.modalError = err.message || String(err);
      } else {
        ui.errorMessage = err.message || String(err);
      }
    }

    persistState();
    render();
  }

  function handleSettingChange(targetEl) {
    const key = targetEl.dataset.setting;
    const boolKey = targetEl.dataset.settingBool;

    if (boolKey) {
      const patch = {};
      patch[boolKey] = Boolean(targetEl.checked);
      state = ns.engine.updateSettings(state, patch);
      persistState();
      render();
      return;
    }

    if (!key) return;
    const patch = {};
    if (key === 'maxQuestions') {
      patch.maxQuestions = targetEl.value === 'unlimited' ? null : Number(targetEl.value);
    } else if (
      key === 'totalRounds' ||
      key === 'targetScore' ||
      key === 'killerPoints' ||
      key === 'detectivePoints' ||
      key === 'civilianPoints' ||
      key === 'falseAccusationPenalty' ||
      key === 'timerSeconds'
    ) {
      patch[key] = Number(targetEl.value);
    } else {
      patch[key] = targetEl.value;
    }

    state = ns.engine.updateSettings(state, patch);
    persistState();
    render();
  }

  function runOnlineAction(action, extra) {
    if (!ns.online) return;
    ui.onlineError = null;
    ui.onlineNotice = null;
    ns.online
      .sendAction(action, extra)
      .then(function (nextState) {
        applyIncomingOnlineState(nextState);
      })
      .catch(function (err) {
        ui.onlineError = err.message || String(err);
        render();
      });
  }

  function handleOnlineSettingChange(targetEl) {
    const key = targetEl.dataset.onlineSetting;
    const boolKey = targetEl.dataset.onlineSettingBool;
    const patch = {};
    if (boolKey) {
      patch[boolKey] = Boolean(targetEl.checked);
    } else if (key) {
      if (key === 'maxQuestions') {
        patch.maxQuestions = targetEl.value === 'unlimited' ? null : Number(targetEl.value);
      } else if (
        key === 'totalRounds' ||
        key === 'targetScore' ||
        key === 'killerPoints' ||
        key === 'detectivePoints' ||
        key === 'civilianPoints' ||
        key === 'falseAccusationPenalty' ||
        key === 'timerSeconds'
      ) {
        patch[key] = Number(targetEl.value);
      } else {
        patch[key] = targetEl.value;
      }
    }
    runOnlineAction('updateSettings', { settings: patch });
  }

  function applyIncomingOnlineState(nextState) {
    const prev = onlineState;
    onlineState = nextState;
    if (ns.voice) {
      ns.voice.enforceRoleMute(onlineState);
      ns.voice.syncPeers(onlineState);
    }

    if (prev && prev.gameState && nextState && nextState.gameState) {
      const prevPhase = prev.gameState.phase;
      const nextPhase = nextState.gameState.phase;

      if (prevPhase !== nextPhase) {
        ui.selectedKillTargetId = null;
        ui.selectedAccusedId = null;
        if (nextPhase === 'CRIME_ANNOUNCEMENT' && ns.sfx) {
          if (nextState.gameState.ambushOccurred && !nextState.gameState.victimId) {
            ns.sfx.playAmbushChime();
          } else {
            ns.sfx.playCrimeChime();
          }
        } else if (nextPhase === 'ROUND_SUMMARY' && ns.sfx && nextState.gameState.lastRoundResult) {
          if (nextState.gameState.lastRoundResult.outcome === 'DETECTIVE_WIN') {
            ns.sfx.playDetectiveWin();
          } else {
            ns.sfx.playKillerEscape();
          }
        }
      }

      // Avoid full DOM re-render on 1s timer ticks during Interrogation so chat typing is uninterrupted
      if (
        prevPhase === 'INTERROGATION' &&
        nextPhase === 'INTERROGATION' &&
        prev.gameState.questionsAsked === nextState.gameState.questionsAsked &&
        prev.gameState.isTimerPaused === nextState.gameState.isTimerPaused &&
        (prev.gameState.players || []).length === (nextState.gameState.players || []).length
      ) {
        if (ns.sfx && prev.gameState.remainingSeconds !== nextState.gameState.remainingSeconds) {
          ns.sfx.playTick(nextState.gameState.remainingSeconds <= 10);
        }
        const timerEl = document.getElementById('online-timer');
        if (timerEl && ns.ui && ns.ui.formatTime) {
          timerEl.textContent = ns.ui.formatTime(nextState.gameState.remainingSeconds);
          timerEl.classList.toggle('urgent', nextState.gameState.remainingSeconds <= 15);
          return;
        }
      }
    }

    if (ui.appMode === 'ONLINE') {
      render();
    }
  }

  document.addEventListener('click', function (evt) {
    const actionEl = evt.target.closest('[data-action]');
    if (actionEl) {
      handleAction(actionEl.dataset.action, actionEl);
      return;
    }
    const modalRoot = document.getElementById('modal-root');
    if (evt.target === modalRoot) {
      ui.activeModal = null;
      render();
    }
  });

  /* [Previous implementation - Step 4]
  document.addEventListener('change', function (evt) {
    if (evt.target.matches('[data-setting], [data-setting-bool]')) {
      handleSettingChange(evt.target);
    }
  });
  */
  document.addEventListener('change', function (evt) {
    if (evt.target.matches('[data-setting], [data-setting-bool]')) {
      handleSettingChange(evt.target);
    } else if (evt.target.matches('[data-online-setting], [data-online-setting-bool]')) {
      handleOnlineSettingChange(evt.target);
    }
  });

  document.addEventListener('submit', function (evt) {
    if (evt.target.id === 'add-player-form') {
      evt.preventDefault();
      const input = document.getElementById('new-player-name');
      try {
        state = ns.engine.addPlayer(state, input ? input.value : '');
        ui.errorMessage = null;
        if (input) input.value = '';
        ns.sfx.playTap();
      } catch (err) {
        ui.errorMessage = err.message || String(err);
      }
      persistState();
      render();
    /* [Previous implementation - Step 4]
    } else if (evt.target.id === 'modal-add-player-form') {
      evt.preventDefault();
      const input = document.getElementById('modal-new-player-name');
      try {
        state = ns.engine.addPlayer(state, input ? input.value : '');
        ui.modalError = null;
        if (input) input.value = '';
        ns.sfx.playTap();
      } catch (err) {
        ui.modalError = err.message || String(err);
      }
      persistState();
      render();
    }
    */
    } else if (evt.target.id === 'modal-add-player-form') {
      evt.preventDefault();
      const input = document.getElementById('modal-new-player-name');
      try {
        state = ns.engine.addPlayer(state, input ? input.value : '');
        ui.modalError = null;
        if (input) input.value = '';
        ns.sfx.playTap();
      } catch (err) {
        ui.modalError = err.message || String(err);
      }
      persistState();
      render();
    /* [Previous implementation - Step 5]
    } else if (evt.target.id === 'comms-note-form') {
      evt.preventDefault();
      const senderInput = document.getElementById('comms-sender');
      const textInput = document.getElementById('comms-text');
      if (ns.comms && textInput && textInput.value.trim()) {
        ns.comms.sendChatMessage(
          senderInput && senderInput.value.trim() ? senderInput.value.trim() : 'Table',
          textInput.value
        );
        textInput.value = '';
        ns.sfx.playTap();
      }
      render();
    }
  });

  render();
    */
    } else if (evt.target.id === 'comms-note-form') {
      evt.preventDefault();
      const senderInput = document.getElementById('comms-sender');
      const textInput = document.getElementById('comms-text');
      if (ns.comms && textInput && textInput.value.trim()) {
        ns.comms.sendChatMessage(
          senderInput && senderInput.value.trim() ? senderInput.value.trim() : 'Table',
          textInput.value
        );
        textInput.value = '';
        ns.sfx.playTap();
      }
      render();
    } else if (evt.target.id === 'online-create-form') {
      evt.preventDefault();
      const nameInput = document.getElementById('host-player-name');
      ui.onlineError = null;
      ui.onlineNotice = null;
      if (ns.online) {
        ns.online
          .createRoom(nameInput ? nameInput.value : '')
          .then(function (createdState) {
            ns.sfx.playTap();
            applyIncomingOnlineState(createdState);
          })
          .catch(function (err) {
            ui.onlineError = err.message || String(err);
            render();
          });
      }
    } else if (evt.target.id === 'online-join-form') {
      evt.preventDefault();
      const codeInput = document.getElementById('join-room-code');
      const nameInput = document.getElementById('join-player-name');
      ui.onlineError = null;
      ui.onlineNotice = null;
      if (ns.online) {
        ns.online
          .joinRoom(codeInput ? codeInput.value : '', nameInput ? nameInput.value : '')
          .then(function (joinedState) {
            ns.sfx.playTap();
            applyIncomingOnlineState(joinedState);
          })
          .catch(function (err) {
            ui.onlineError = err.message || String(err);
            render();
          });
      }
    } else if (evt.target.id === 'online-chat-form') {
      evt.preventDefault();
      const input = document.getElementById('online-chat-input');
      const text = input ? input.value : '';
      if (ns.online && text.trim()) {
        ns.online
          .sendChat(text)
          .then(function () {
            if (input) input.value = '';
          })
          .catch(function (err) {
            ui.onlineError = err.message || String(err);
            render();
          });
      }
    }
  });

  if (ns.online) {
    ns.online.on('state', applyIncomingOnlineState);
    ns.online.on('chat', function (msg) {
      if (!onlineState) return;
      onlineState.chat = (onlineState.chat || []).concat([msg]).slice(-40);
      const feed = document.getElementById('online-chat-feed');
      if (feed && ns.ui && ns.ui.escapeHtml) {
        const emptyHint = feed.querySelector('p.muted');
        if (emptyHint) emptyHint.remove();
        const row = document.createElement('div');
        row.className = 'chat-msg';
        row.innerHTML =
          '<span class="chat-sender">' + ns.ui.escapeHtml(msg.senderName) + ':</span> ' +
          '<span>' + ns.ui.escapeHtml(msg.text) + '</span>' +
          '<span class="muted small" style="margin-left:auto;">' + ns.ui.escapeHtml(msg.timestamp) + '</span>';
        feed.appendChild(row);
        feed.scrollTop = feed.scrollHeight;
      } else {
        render();
      }
    });
    ns.online.on('signal', function (sig) {
      if (ns.voice && onlineState) {
        ns.voice.handleSignal(sig, onlineState);
      }
    });
  }

  if (ns.voice) {
    ns.voice.setOnChange(function () {
      if (ui.appMode === 'ONLINE' && onlineState) {
        render();
      }
    });
  }

  render();

  function renderPreservingEntryInputs() {
    const joinCode = document.getElementById('join-room-code');
    const joinName = document.getElementById('join-player-name');
    const hostName = document.getElementById('host-player-name');
    const activeId = document.activeElement ? document.activeElement.id : null;
    const savedValues = {
      joinCode: joinCode ? joinCode.value : null,
      joinName: joinName ? joinName.value : null,
      hostName: hostName ? hostName.value : null
    };
    render();
    const nextJoinCode = document.getElementById('join-room-code');
    const nextJoinName = document.getElementById('join-player-name');
    const nextHostName = document.getElementById('host-player-name');
    if (nextJoinCode && savedValues.joinCode) nextJoinCode.value = savedValues.joinCode;
    if (nextJoinName && savedValues.joinName) nextJoinName.value = savedValues.joinName;
    if (nextHostName && savedValues.hostName) nextHostName.value = savedValues.hostName;
    if (activeId) {
      const el = document.getElementById(activeId);
      if (el && typeof el.focus === 'function') el.focus();
    }
  }

  function checkOnlineServer(isRetry) {
    if (!ns.online) return;
    ui.checkingServer = true;
    if (isRetry) {
      renderPreservingEntryInputs();
    }
    ns.online.checkServerAvailable().then(function (ok) {
      ui.checkingServer = false;
      ui.serverAvailable = ok;
      if (!ok && !ui.prefillRoomCode && !isRetry) {
        ui.appMode = 'LOCAL';
        renderPreservingEntryInputs();
        return;
      }
      if (ok) {
        const savedSession = ns.online.getSession ? ns.online.getSession() : null;
        const inviteForDifferentRoom = Boolean(
          ui.prefillRoomCode && savedSession && savedSession.roomCode !== ui.prefillRoomCode
        );
        const shouldReconnect = Boolean(savedSession) && (!ui.prefillRoomCode || !inviteForDifferentRoom);
        if (!shouldReconnect) {
          if (ui.appMode === 'ONLINE') {
            renderPreservingEntryInputs();
          } else {
            render();
          }
          return;
        }
        ns.online.reconnectIfSaved().then(function (reconnected) {
          if (reconnected) {
            onlineState = reconnected;
            ui.appMode = 'ONLINE';
            render();
          } else if (ui.appMode === 'ONLINE') {
            renderPreservingEntryInputs();
          } else {
            render();
          }
        });
      } else {
        if (ui.appMode === 'ONLINE') {
          renderPreservingEntryInputs();
        } else {
          render();
        }
      }
    });
  }

  checkOnlineServer(false);
})(typeof window !== 'undefined' ? window : globalThis);
