(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});
  const SESSION_KEY = 'dead_ringer_online_session_v1';

  const DEFAULT_GITHUB_PAGES_API = 'https://dead-ringer.onrender.com';

  function resolveApiBase() {
    if (root.DEAD_RINGER_API_BASE) {
      return String(root.DEAD_RINGER_API_BASE).replace(/\/+$/, '');
    }
    try {
      const params = new URLSearchParams((root.location && root.location.search) || '');
      const paramApi = (params.get('api') || '').trim();
      if (paramApi) {
        return paramApi.replace(/\/+$/, '');
      }
    } catch (_e) {}
    if (
      root.location &&
      root.location.hostname &&
      root.location.hostname.toLowerCase().endsWith('.github.io')
    ) {
      return DEFAULT_GITHUB_PAGES_API;
    }
    return '';
  }

  function createOnlineClient() {
    const apiBase = resolveApiBase();
    let session = loadSession();
    let eventSource = null;
    let listeners = {
      state: [],
      chat: [],
      signal: [],
      status: []
    };

    function loadSession() {
      try {
        const raw = root.sessionStorage.getItem(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_e) {
        return null;
      }
    }

    function saveSession(next) {
      session = next;
      try {
        if (next) {
          root.sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
        } else {
          root.sessionStorage.removeItem(SESSION_KEY);
        }
      } catch (_e) {}
    }

    function on(eventName, fn) {
      if (listeners[eventName]) {
        listeners[eventName].push(fn);
      }
    }

    function emit(eventName, payload) {
      (listeners[eventName] || []).forEach(function (fn) {
        try {
          fn(payload);
        } catch (err) {
          console.error('OnlineClient listener error:', err);
        }
      });
    }

    function apiUrl(path) {
      return apiBase + path;
    }

    async function postJson(url, body) {
      const res = await fetch(apiUrl(url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      const data = await res.json().catch(function () {
        return { error: 'Invalid server response.' };
      });
      if (!res.ok) {
        throw new Error(data.error || 'Request failed (' + res.status + ')');
      }
      return data;
    }

    async function checkServerAvailable() {
      if (root.location && root.location.protocol === 'file:' && !apiBase) {
        return false;
      }
      try {
        const res = await fetch(apiUrl('/api/health'), { cache: 'no-store' });
        if (!res.ok) return false;
        const data = await res.json();
        return Boolean(data && data.ok);
      } catch (_err) {
        return false;
      }
    }

    function connectEvents() {
      disconnectEvents();
      if (!session) return;
      const url = apiUrl(
        '/api/rooms/events?room=' +
        encodeURIComponent(session.roomCode) +
        '&playerId=' +
        encodeURIComponent(session.playerId) +
        '&token=' +
        encodeURIComponent(session.token)
      );

      eventSource = new root.EventSource(url);
      emit('status', 'CONNECTING');

      eventSource.addEventListener('open', function () {
        emit('status', 'CONNECTED');
      });

      eventSource.addEventListener('state', function (evt) {
        const state = JSON.parse(evt.data);
        emit('state', state);
      });

      eventSource.addEventListener('chat', function (evt) {
        const msg = JSON.parse(evt.data);
        emit('chat', msg);
      });

      eventSource.addEventListener('signal', function (evt) {
        const sig = JSON.parse(evt.data);
        emit('signal', sig);
      });

      eventSource.onerror = function () {
        emit('status', 'RECONNECTING');
      };
    }

    function disconnectEvents() {
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
      emit('status', 'DISCONNECTED');
    }

    async function createRoom(name, settings) {
      const data = await postJson('/api/rooms', { name: name, settings: settings });
      saveSession({
        roomCode: data.roomCode,
        playerId: data.playerId,
        token: data.token
      });
      connectEvents();
      return data.state;
    }

    async function joinRoom(roomCode, name, existingToken) {
      const data = await postJson('/api/rooms/join', {
        roomCode: String(roomCode || '').trim().toUpperCase(),
        name: name,
        token: existingToken || undefined
      });
      saveSession({
        roomCode: data.roomCode,
        playerId: data.playerId,
        token: data.token
      });
      connectEvents();
      return data.state;
    }

    async function reconnectIfSaved() {
      if (!session) return null;
      try {
        const data = await postJson('/api/rooms/join', {
          roomCode: session.roomCode,
          name: '',
          token: session.token
        });
        connectEvents();
        return data.state;
      } catch (_err) {
        saveSession(null);
        return null;
      }
    }

    async function leaveRoom() {
      const current = session;
      disconnectEvents();
      saveSession(null);
      if (current) {
        try {
          await postJson('/api/rooms/action', {
            roomCode: current.roomCode,
            playerId: current.playerId,
            token: current.token,
            action: 'leaveRoom'
          });
        } catch (_err) {
          // Local disconnect already completed; ignore transient network failure on exit
        }
      }
    }

    async function sendAction(action, extra) {
      if (!session) throw new Error('Not connected to a room.');
      const payload = Object.assign(
        {
          roomCode: session.roomCode,
          playerId: session.playerId,
          token: session.token,
          action: action
        },
        extra || {}
      );
      const data = await postJson('/api/rooms/action', payload);
      return data.state;
    }

    async function sendChat(text) {
      if (!session) throw new Error('Not connected to a room.');
      return postJson('/api/rooms/chat', {
        roomCode: session.roomCode,
        playerId: session.playerId,
        token: session.token,
        text: text
      });
    }

    async function fetchIceServers() {
      if (!session) return null;
      const url = apiUrl(
        '/api/ice-servers?room=' +
        encodeURIComponent(session.roomCode) +
        '&playerId=' +
        encodeURIComponent(session.playerId) +
        '&token=' +
        encodeURIComponent(session.token)
      );
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json().catch(function () {
        return {};
      });
      if (!res.ok || !Array.isArray(data.iceServers)) {
        throw new Error(data.error || 'Failed to fetch ICE servers.');
      }
      return data.iceServers;
    }

    async function sendSignal(targetPlayerId, kind, payload) {
      if (!session) return;
      return postJson('/api/rooms/signal', {
        roomCode: session.roomCode,
        playerId: session.playerId,
        token: session.token,
        targetPlayerId: targetPlayerId,
        kind: kind,
        payload: payload
      });
    }

    function getSession() {
      return session;
    }

    return {
      on: on,
      getApiBase: function () { return apiBase; },
      checkServerAvailable: checkServerAvailable,
      createRoom: createRoom,
      joinRoom: joinRoom,
      reconnectIfSaved: reconnectIfSaved,
      leaveRoom: leaveRoom,
      sendAction: sendAction,
      sendChat: sendChat,
      fetchIceServers: fetchIceServers,
      sendSignal: sendSignal,
      getSession: getSession
    };
  }

  ns.online = createOnlineClient();
})(typeof window !== 'undefined' ? window : globalThis);
