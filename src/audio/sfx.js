(function (root) {
  'use strict';

  const ns = (root.DeadRinger = root.DeadRinger || {});

  let ctx = null;
  let muted = false;

  function getContext() {
    if (muted) return null;
    const AudioCtx = root.AudioContext || root.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function tone(freq, duration, type, gainVal, delay) {
    const audio = getContext();
    if (!audio) return;
    const start = audio.currentTime + (delay || 0);
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal || 0.12, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function playTap() {
    tone(520, 0.06, 'triangle', 0.07, 0);
  }

  function playRoleReveal() {
    tone(220, 0.25, 'sine', 0.08, 0);
    tone(330, 0.3, 'triangle', 0.07, 0.07);
  }

  function playCrimeChime() {
    tone(196, 0.65, 'sawtooth', 0.08, 0);
    tone(185, 0.85, 'sine', 0.14, 0.14);
    tone(130.81, 1.0, 'triangle', 0.12, 0.3);
  }

  function playAmbushChime() {
    tone(392, 0.22, 'triangle', 0.1, 0);
    tone(523.25, 0.35, 'sine', 0.11, 0.12);
  }

  function playTick(urgent) {
    tone(urgent ? 920 : 660, 0.045, 'square', urgent ? 0.06 : 0.025, 0);
  }

  function playDetectiveWin() {
    tone(440, 0.2, 'triangle', 0.1, 0);
    tone(554.37, 0.2, 'triangle', 0.1, 0.11);
    tone(659.25, 0.4, 'sine', 0.12, 0.22);
  }

  function playKillerEscape() {
    tone(293.66, 0.24, 'sawtooth', 0.08, 0);
    tone(246.94, 0.28, 'sawtooth', 0.08, 0.16);
    tone(196.0, 0.55, 'sine', 0.12, 0.32);
  }

  function speak(text) {
    if (muted || !root.speechSynthesis || !root.SpeechSynthesisUtterance) return;
    try {
      root.speechSynthesis.cancel();
      const utter = new root.SpeechSynthesisUtterance(text);
      utter.rate = 0.95;
      utter.pitch = 0.92;
      root.speechSynthesis.speak(utter);
    } catch (_err) {
      // Ignore TTS failures on unsupported platforms
    }
  }

  function isMuted() {
    return muted;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (muted && root.speechSynthesis) {
      try {
        root.speechSynthesis.cancel();
      } catch (_err) {}
    }
    return muted;
  }

  ns.sfx = {
    playTap: playTap,
    playRoleReveal: playRoleReveal,
    playCrimeChime: playCrimeChime,
    playAmbushChime: playAmbushChime,
    playTick: playTick,
    playDetectiveWin: playDetectiveWin,
    playKillerEscape: playKillerEscape,
    speak: speak,
    isMuted: isMuted,
    setMuted: setMuted
  };
})(typeof window !== 'undefined' ? window : globalThis);
