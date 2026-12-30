// state.js — 進行と仮置きの状態遷移。UI から分離した純粋モジュール。
//
// 状態: { keyPc, mode, progression: Chord[], provisional: Chord | null }
// - 候補タップ = 仮置き (provisional) の差し替え
// - 追加ボタン = 仮置きを確定して progression へ
// - ひとつ戻す = 確定済みの最後を消す。仮置きは Undo の対象外で、そのまま残る
// - キー変更 = 度数を保って進行と仮置きを移調する (度数は不変)

import {
  keyFromPc, transposeProgression, transposeChordToKey, QUALITIES, LETTERS,
} from './theory.js';

export function createState({ keyPc = 0, mode = 'major' } = {}) {
  keyFromPc(keyPc, mode); // 検証
  return { keyPc, mode, progression: [], provisional: null };
}

export function stateKey(state) {
  return keyFromPc(state.keyPc, state.mode);
}

export function selectCandidate(state, chord) {
  return { ...state, provisional: chord };
}

export function confirmProvisional(state) {
  if (!state.provisional) return state;
  return {
    ...state,
    progression: [...state.progression, state.provisional],
    provisional: null,
  };
}

export function undo(state) {
  if (state.progression.length === 0) return state;
  return { ...state, progression: state.progression.slice(0, -1) };
}

export function clearAll(state) {
  return { ...state, progression: [], provisional: null };
}

// キー変更 (主音・調性のどちらでも) は度数を保って移調する。
export function changeKey(state, keyPc, mode) {
  const fromKey = stateKey(state);
  const toKey = keyFromPc(keyPc, mode);
  return {
    keyPc,
    mode,
    progression: transposeProgression(state.progression, fromKey, toKey),
    provisional: state.provisional
      ? transposeChordToKey(state.provisional, fromKey, toKey)
      : null,
  };
}

// ---- 保存用シリアライズ ----
export const STORAGE_SCHEMA = 1;

export function serializeState(state) {
  return JSON.stringify({
    schema: STORAGE_SCHEMA,
    keyPc: state.keyPc,
    mode: state.mode,
    progression: state.progression,
    provisional: state.provisional,
  });
}

function validatePitch(p) {
  return p && LETTERS.includes(p.letter) &&
    Number.isInteger(p.accidental) && p.accidental >= -2 && p.accidental <= 2;
}

function validateChord(c) {
  return c && validatePitch(c.root) && Boolean(QUALITIES[c.quality]) &&
    (c.bass === null || c.bass === undefined || validatePitch(c.bass));
}

// 壊れた保存データは例外を投げる。呼び出し側は上書きせずに知らせること。
export function deserializeState(text) {
  const data = JSON.parse(text);
  if (!data || data.schema !== STORAGE_SCHEMA) throw new Error('保存データの形式が違います');
  if (!Number.isInteger(data.keyPc) || data.keyPc < 0 || data.keyPc > 11) {
    throw new Error('保存データのキーが不正です');
  }
  if (data.mode !== 'major' && data.mode !== 'minor') throw new Error('保存データの調性が不正です');
  if (!Array.isArray(data.progression) || !data.progression.every(validateChord)) {
    throw new Error('保存データの進行が不正です');
  }
  if (data.provisional !== null && data.provisional !== undefined &&
      !validateChord(data.provisional)) {
    throw new Error('保存データの仮置きが不正です');
  }
  const normalize = (c) => ({
    root: { letter: c.root.letter, accidental: c.root.accidental },
    quality: c.quality,
    bass: c.bass ? { letter: c.bass.letter, accidental: c.bass.accidental } : null,
  });
  return {
    keyPc: data.keyPc,
    mode: data.mode,
    progression: data.progression.map(normalize),
    provisional: data.provisional ? normalize(data.provisional) : null,
  };
}
