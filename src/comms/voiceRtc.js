(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  const DEFAULT_ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  function createVoiceManager() {
    let localStream = null;
    let activeIceServers = null;
    let peers = {}; // peerId -> { pc, audioEl, pendingIce, connected }
    let lastOnlineState = null;
    let joined = false;
    let userMuted = false;
    let roleForcedMuted = false;
    let lastError = null;
    let onChangeCb = null;

    function notify() {
      if (typeof onChangeCb === 'function') onChangeCb(getStatus());
    }

    function setOnChange(cb) {
      onChangeCb = cb;
    }

    function isSupportedEnvironment() {
      return Boolean(
        root.isSecureContext &&
        root.navigator &&
        root.navigator.mediaDevices &&
        root.navigator.mediaDevices.getUserMedia &&
        root.RTCPeerConnection
      );
    }

    function applyTrackMuteState() {
      if (!localStream) return;
      const shouldEnable = !userMuted && !roleForcedMuted;
      localStream.getAudioTracks().forEach(function (track) {
        track.enabled = shouldEnable;
      });
    }

    function enforceRoleMute(onlineState) {
      if (onlineState) {
        lastOnlineState = onlineState;
      }
      if (!onlineState || !onlineState.gameState) {
        roleForcedMuted = false;
        applyTrackMuteState();
        return;
      }
      const gs = onlineState.gameState;
      const me = (gs.players || []).find(function (p) {
        return p.id === onlineState.viewerId;
      });
      const victimMuted =
        Boolean(me && me.isEliminatedThisRound) &&
        (gs.phase === 'INTERROGATION' || gs.phase === 'ACCUSATION');

      if (roleForcedMuted !== victimMuted) {
        roleForcedMuted = victimMuted;
        applyTrackMuteState();
        notify();
      }
    }

    async function refreshIceServers() {
      if (root.DEAD_RINGER_ICE_SERVERS) {
        activeIceServers = root.DEAD_RINGER_ICE_SERVERS;
        return;
      }
      if (ns.online && typeof ns.online.fetchIceServers === 'function') {
        try {
          const fetched = await ns.online.fetchIceServers();
          if (Array.isArray(fetched) && fetched.length > 0) {
            activeIceServers = fetched;
          }
        } catch (_err) {
          // Fall back to default public STUN servers if TURN endpoint is unavailable
        }
      }
    }

    async function joinVoice(onlineState) {
      lastError = null;
      if (onlineState) {
        lastOnlineState = onlineState;
      }
      if (!isSupportedEnvironment()) {
        lastError = 'Voice mic requires HTTPS or localhost. Text chat & gameplay still work over LAN HTTP.';
        notify();
        return false;
      }
      if (joined) return true;
      try {
        localStream = await root.navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        await refreshIceServers();
        joined = true;
        applyTrackMuteState();
        syncPeers(onlineState || lastOnlineState);
        announceVoiceReady(onlineState || lastOnlineState);
        notify();
        return true;
      } catch (err) {
        lastError = err.message || 'Microphone permission denied.';
        notify();
        return false;
      }
    }

    function leaveVoice() {
      const targetIds = Object.keys(peers);
      if (lastOnlineState && lastOnlineState.gameState) {
        (lastOnlineState.gameState.players || []).forEach(function (p) {
          if (p.isActive && p.id !== lastOnlineState.viewerId && targetIds.indexOf(p.id) === -1) {
            targetIds.push(p.id);
          }
        });
      }
      if (joined && ns.online) {
        targetIds.forEach(function (pid) {
          ns.online.sendSignal(pid, 'voice-leave', {}).catch(function () {});
        });
      }
      joined = false;
      activeIceServers = null;
      Object.keys(peers).forEach(closePeer);
      peers = {};
      if (localStream) {
        localStream.getTracks().forEach(function (t) { t.stop(); });
        localStream = null;
      }
      notify();
    }

    function toggleMute() {
      userMuted = !userMuted;
      applyTrackMuteState();
      notify();
      return userMuted;
    }

    function closePeer(peerId) {
      const entry = peers[peerId];
      if (!entry) return;
      try {
        entry.pc.close();
      } catch (_e) {}
      if (entry.audioEl && entry.audioEl.parentNode) {
        entry.audioEl.parentNode.removeChild(entry.audioEl);
      }
      delete peers[peerId];
    }

    function announceVoiceReady(onlineState) {
      if (!joined || !onlineState || !onlineState.gameState || !ns.online) return;
      const localId = onlineState.viewerId;
      (onlineState.gameState.players || []).forEach(function (p) {
        if (p.isActive && p.id !== localId && String(localId) > String(p.id)) {
          ns.online.sendSignal(p.id, 'voice-ready', {}).catch(function () {});
        }
      });
    }

    function ensurePeer(peerId, localId, initiateOffer) {
      if (peers[peerId]) return peers[peerId];

      const pc = new root.RTCPeerConnection({
        iceServers: root.DEAD_RINGER_ICE_SERVERS || activeIceServers || DEFAULT_ICE_SERVERS
      });
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);

      const entry = {
        pc: pc,
        audioEl: audioEl,
        pendingIce: [],
        connected: false
      };
      peers[peerId] = entry;

      if (localStream) {
        localStream.getTracks().forEach(function (track) {
          pc.addTrack(track, localStream);
        });
      }

      pc.onicecandidate = function (evt) {
        if (evt.candidate && ns.online) {
          ns.online.sendSignal(peerId, 'ice', evt.candidate).catch(function () {});
        }
      };

      pc.ontrack = function (evt) {
        if (evt.streams && evt.streams[0]) {
          audioEl.srcObject = evt.streams[0];
          if (typeof audioEl.play === 'function') {
            audioEl.play().catch(function () {});
          }
          entry.connected = true;
          notify();
        }
      };

      function updateConnectionState() {
        const state = pc.connectionState || pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          entry.connected = true;
        } else if (state === 'failed' || state === 'closed') {
          closePeer(peerId);
        } else if (state === 'disconnected') {
          entry.connected = false;
        }
        notify();
      }

      pc.onconnectionstatechange = updateConnectionState;
      pc.oniceconnectionstatechange = updateConnectionState;

      if (initiateOffer && ns.online) {
        pc.createOffer()
          .then(function (offer) {
            return pc.setLocalDescription(offer);
          })
          .then(function () {
            return ns.online.sendSignal(peerId, 'offer', pc.localDescription);
          })
          .catch(function () {});
      }

      return entry;
    }

    function syncPeers(onlineState) {
      if (onlineState) {
        lastOnlineState = onlineState;
      }
      if (!joined || !onlineState || !onlineState.gameState) return;
      const localId = onlineState.viewerId;
      const activeIds = (onlineState.gameState.players || [])
        .filter(function (p) { return p.isActive && p.id !== localId; })
        .map(function (p) { return p.id; });

      Object.keys(peers).forEach(function (pid) {
        if (activeIds.indexOf(pid) === -1) {
          closePeer(pid);
        }
      });

      activeIds.forEach(function (pid) {
        if (!peers[pid]) {
          // Deterministic initiator avoids simultaneous offer collisions
          const initiate = String(localId) < String(pid);
          ensurePeer(pid, localId, initiate);
        }
      });
    }

    async function flushPendingIce(entry) {
      if (!entry || !entry.pc || !entry.pc.remoteDescription) return;
      while (entry.pendingIce.length > 0) {
        const cand = entry.pendingIce.shift();
        try {
          await entry.pc.addIceCandidate(new root.RTCIceCandidate(cand));
        } catch (_err) {}
      }
    }

    async function handleSignal(sig, onlineState) {
      if (onlineState) {
        lastOnlineState = onlineState;
      }
      if (!joined || !sig || !onlineState) return;
      const fromId = sig.fromPlayerId;
      const localId = onlineState.viewerId;

      if (sig.kind === 'voice-leave') {
        closePeer(fromId);
        notify();
        return;
      }

      if (sig.kind === 'voice-ready') {
        if (String(localId) < String(fromId)) {
          // Remote peer just joined voice after we may have sent an earlier missed offer; renegotiate cleanly
          closePeer(fromId);
          ensurePeer(fromId, localId, true);
        }
        return;
      }

      if (sig.kind === 'offer' && peers[fromId] && peers[fromId].pc.signalingState !== 'stable') {
        closePeer(fromId);
      }

      const entry = ensurePeer(fromId, localId, false);
      const pc = entry.pc;

      try {
        if (sig.kind === 'offer') {
          await pc.setRemoteDescription(new root.RTCSessionDescription(sig.payload));
          await flushPendingIce(entry);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (ns.online) {
            await ns.online.sendSignal(fromId, 'answer', pc.localDescription);
          }
        } else if (sig.kind === 'answer') {
          await pc.setRemoteDescription(new root.RTCSessionDescription(sig.payload));
          await flushPendingIce(entry);
        } else if (sig.kind === 'ice' && sig.payload) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new root.RTCIceCandidate(sig.payload));
          } else {
            entry.pendingIce.push(sig.payload);
          }
        }
      } catch (_err) {
        // Ignore transient ICE/SDP races
      }
    }

    function getStatus() {
      const connectedCount = Object.keys(peers).filter(function (pid) {
        return peers[pid] && peers[pid].connected;
      }).length;
      return {
        supported: isSupportedEnvironment(),
        joined: joined,
        userMuted: userMuted,
        roleForcedMuted: roleForcedMuted,
        effectiveMuted: userMuted || roleForcedMuted,
        peerCount: connectedCount,
        error: lastError
      };
    }

    return {
      setOnChange: setOnChange,
      enforceRoleMute: enforceRoleMute,
      joinVoice: joinVoice,
      leaveVoice: leaveVoice,
      toggleMute: toggleMute,
      syncPeers: syncPeers,
      handleSignal: handleSignal,
      getStatus: getStatus
    };
  }

  ns.voice = createVoiceManager();
})(typeof window !== 'undefined' ? window : globalThis);
