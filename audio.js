// audio.js — MIDI ノート列を受けて鳴らすだけの簡易音源。
// Web Audio の合成音 (ピアノサンプルは後回し)。
// AudioContext はユーザー操作の中で生成・再開する (iOS 対策)。

export function createPlayer() {
  let ctx = null;
  let master = null;
  let activeNodes = [];
  let timers = [];
  let playing = false;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 4200;
      master.connect(filter).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function stop() {
    for (const t of timers) clearTimeout(t);
    timers = [];
    if (ctx) {
      const now = ctx.currentTime;
      for (const node of activeNodes) {
        try {
          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setTargetAtTime(0, now, 0.03);
          node.osc.stop(now + 0.15);
        } catch { /* すでに止まっている */ }
      }
    }
    activeNodes = [];
    playing = false;
  }

  // 1 音をピアノ風の減衰エンベロープで鳴らす
  function scheduleNote(midi, startTime, duration, velocity) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    // 基音 + 倍音を少し混ぜる
    const partials = [
      { type: 'triangle', ratio: 1, gain: 1 },
      { type: 'sine', ratio: 2, gain: 0.35 },
      { type: 'sine', ratio: 3, gain: 0.12 },
    ];
    for (const partial of partials) {
      const osc = ctx.createOscillator();
      osc.type = partial.type;
      osc.frequency.value = freq * partial.ratio;
      const gain = ctx.createGain();
      const peak = velocity * partial.gain;
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(Math.max(peak * 0.35, 0.0001), startTime + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(gain).connect(master);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
      activeNodes.push({ osc, gain });
    }
  }

  function scheduleChord(midiNotes, startTime, duration) {
    const velocity = 0.16 / Math.sqrt(midiNotes.length);
    midiNotes.forEach((midi, i) => {
      // ベースは少し強く、他はわずかにずらして塊感を和らげる
      scheduleNote(midi, startTime + (i === 0 ? 0 : 0.012 * i), duration,
        i === 0 ? velocity * 1.3 : velocity);
    });
  }

  // 単独コードの試聴
  function playChord(midiNotes, { duration = 1.6 } = {}) {
    if (!ensureContext()) return false;
    stop();
    scheduleChord(midiNotes, ctx.currentTime + 0.02, duration);
    return true;
  }

  // 進行の連続再生。onChord(index) で再生中コードを知らせる。
  function playProgression(midiChords, { chordDuration = 1.1, onChord, onEnd } = {}) {
    if (!ensureContext() || midiChords.length === 0) return false;
    stop();
    playing = true;
    const startAt = ctx.currentTime + 0.05;
    midiChords.forEach((notes, i) => {
      scheduleChord(notes, startAt + i * chordDuration, chordDuration * 1.15);
      timers.push(setTimeout(() => { if (playing) onChord?.(i); }, i * chordDuration * 1000));
    });
    timers.push(setTimeout(() => {
      playing = false;
      activeNodes = [];
      onEnd?.();
    }, midiChords.length * chordDuration * 1000));
    return true;
  }

  return {
    playChord,
    playProgression,
    stop,
    get isPlaying() { return playing; },
    get available() {
      return typeof window !== 'undefined' &&
        Boolean(window.AudioContext || window.webkitAudioContext);
    },
  };
}
