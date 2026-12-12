(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  /**
   * Comms transport stub for local pass-and-play with an API shape
   * matching the planned Phase 2/3/4 Online WebSocket + WebRTC layer.
   */
  function createLocalComms() {
    const messages = [];
    let micMuted = true;
    let voiceConnected = false;

    function canPlayerSpeak(state, playerId) {
      if (!state || !state.gameState) return true;
      const gs = state.gameState;
      const player = ns.engine ? ns.engine.findPlayer(state, playerId) : null;
      if (!player || !player.isActive) return false;
      if (
        (gs.phase === ns.PHASES.INTERROGATION || gs.phase === ns.PHASES.ACCUSATION) &&
        player.isEliminatedThisRound
      ) {
        return false; // Victim is muted during interrogation & accusation
      }
      return true;
    }

    function sendChatMessage(senderName, text) {
      const clean = String(text || '').trim();
      if (!clean) return null;
      const entry = {
        id: 'm' + (messages.length + 1),
        sender: String(senderName || 'Table'),
        text: clean,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      messages.push(entry);
      return entry;
    }

    function getMessages() {
      return messages.slice();
    }

    function clearMessages() {
      messages.length = 0;
    }

    function getStatus() {
      return {
        mode: 'LOCAL_PASS_AND_PLAY',
        onlineRoomCode: null,
        voiceConnected: voiceConnected,
        micMuted: micMuted,
        capabilities: {
          textChat: 'LOCAL_LOG_ONLY',
          voiceChannel: 'PLANNED_WEBRTC'
        }
      };
    }

    function toggleMicPreview() {
      micMuted = !micMuted;
      return micMuted;
    }

    return {
      canPlayerSpeak: canPlayerSpeak,
      sendChatMessage: sendChatMessage,
      getMessages: getMessages,
      clearMessages: clearMessages,
      getStatus: getStatus,
      toggleMicPreview: toggleMicPreview
    };
  }

  ns.comms = createLocalComms();
})(typeof window !== 'undefined' ? window : globalThis);
