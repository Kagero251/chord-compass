// audio.js — MIDI ノート列を受けて鳴らすだけの簡易音源。
// Web Audio の合成音 (ピアノサンプルは後回し)。
// AudioContext はユーザー操作の中で生成・再開する (iOS 対策)。
// 消音モード中でも鳴らす (2026-12-30 マスター希望):
//   1. navigator.audioSession.type = 'playback' (対応 Safari)
//   2. 未対応環境では無音WAVを <audio> でループ再生し、
//      オーディオセッションを再生用に寄せる (旧来の回避策)

// 0.5秒の無音WAV (8kHz/8bit/mono) を data URI で組み立てる
function silentWavDataUri() {
  const sampleRate = 8000;
  const samples = sampleRate / 2;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const writeAscii = (offset, text) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i);
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  writeAscii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // fmt チャンク長
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 8bit PCM の無音は 128
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return 'data:audio/wav;base64,' + btoa(binary);
}

export function createPlayer() {
  let ctx = null;
  let master = null;
  let activeNodes = [];
  let timers = [];
  let playing = false;
  let silentAudio = null;

  // 消音モードでも鳴るよう、再生用セッションへ寄せる
  function claimPlaybackSession() {
    try {
      if (navigator.audioSession) {
        navigator.audioSession.type = 'playback';
        return;
      }
    } catch { /* 未対応なら下の回避策へ */ }
    if (!silentAudio) {
      silentAudio = new Audio(silentWavDataUri());
      silentAudio.loop = true;
      silentAudio.setAttribute('playsinline', '');
    }
    if (silentAudio.paused) silentAudio.play().catch(() => { /* 次の操作で再試行 */ });
  }

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    claimPlaybackSession();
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
    // 終了は最後のコードの発音終了に合わせる (GPTレビュー 2026-12-31)。
    // 最後のコードは (コード数-1) 回分の間隔の後に鳴り始め、
    // chordDuration × 1.15 の長さで鳴る。
    const totalDuration =
      (midiChords.length - 1) * chordDuration + chordDuration * 1.15;
    timers.push(setTimeout(() => {
      playing = false;
      activeNodes = [];
      onEnd?.();
    }, totalDuration * 1000));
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
