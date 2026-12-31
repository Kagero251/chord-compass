// app.js — スマホ優先 UI。状態遷移は state.js、候補は candidates.js、
// 音は audio.js に任せ、ここは表示と操作の配線だけを行う。

import {
  keyFromPc, formatKey, formatChord, degreeLabel, chordToMidi, sameChord,
} from './theory.js';
import { theoryCandidates, moodCandidates, MOOD_CATEGORIES } from './candidates.js';
import {
  createState, stateKey, selectCandidate, confirmProvisional, undo, clearAll,
  changeKey, serializeState, deserializeState,
} from './state.js';
import { createPlayer } from './audio.js';

const STORAGE_KEY = 'chord-compass-state-v1';
const player = createPlayer();

let state = createState();
let tab = 'theory'; // 'theory' | 'mood'
let moodCategory = MOOD_CATEGORIES[0];
let playingIndex = -1;
let storageBroken = false; // 壊れた保存データを上書きしないためのフラグ
let saveFailed = false;

const $ = (id) => document.getElementById(id);
const els = {
  version: $('version'),
  keySelect: $('key-select'),
  keyDown: $('key-down'),
  keyUp: $('key-up'),
  modeMajor: $('mode-major'),
  modeMinor: $('mode-minor'),
  progression: $('progression'),
  banner: $('banner'),
  tabTheory: $('tab-theory'),
  tabMood: $('tab-mood'),
  moodCategories: $('mood-categories'),
  candidates: $('candidates'),
  play: $('play'),
  confirm: $('confirm'),
  undo: $('undo'),
  clear: $('clear'),
};

els.version.textContent = `v${window.APP_VERSION}`;

// ---- 保存 ----
function loadState() {
  let text = null;
  try {
    text = localStorage.getItem(STORAGE_KEY);
  } catch {
    return; // 保存領域が使えない環境では初期状態で続ける
  }
  if (!text) return;
  try {
    state = deserializeState(text);
  } catch {
    // 壊れたデータを上書きしない。自動保存を止めて知らせる。
    storageBroken = true;
  }
}

function saveState() {
  if (storageBroken) return;
  try {
    localStorage.setItem(STORAGE_KEY, serializeState(state));
    if (saveFailed) { saveFailed = false; renderBanner(); }
  } catch {
    saveFailed = true;
    renderBanner();
  }
}

function renderBanner() {
  if (storageBroken) {
    els.banner.hidden = false;
    els.banner.innerHTML = '';
    const p = document.createElement('div');
    p.textContent = '保存データを読み取れませんでした。上書きしないよう自動保存を止めています。';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '保存データを破棄して初期化';
    btn.addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* 無視 */ }
      storageBroken = false;
      state = createState();
      saveState();
      render();
    });
    els.banner.append(p, btn);
  } else if (saveFailed) {
    els.banner.hidden = false;
    els.banner.textContent = '保存に失敗しました。このまま使うと再読込で進行が消えます。';
  } else {
    els.banner.hidden = true;
    els.banner.innerHTML = '';
  }
}

// ---- 描画 ----
function renderKeyControls() {
  // キー選択肢は現在の調性での標準綴りで出す
  const current = els.keySelect.value;
  els.keySelect.innerHTML = '';
  for (let pc = 0; pc < 12; pc++) {
    const opt = document.createElement('option');
    opt.value = String(pc);
    opt.textContent = formatKey(keyFromPc(pc, state.mode)).replace(/m$/, '');
    els.keySelect.append(opt);
  }
  els.keySelect.value = String(state.keyPc);
  if (els.keySelect.value !== String(state.keyPc)) els.keySelect.value = current;
  els.modeMajor.setAttribute('aria-pressed', String(state.mode === 'major'));
  els.modeMinor.setAttribute('aria-pressed', String(state.mode === 'minor'));
}

function renderProgression() {
  const key = stateKey(state);
  els.progression.innerHTML = '';
  const chips = state.progression.map((c) => ({ chord: c, provisional: false }));
  if (state.provisional) chips.push({ chord: state.provisional, provisional: true });

  if (chips.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'progression-empty';
    empty.textContent = '候補を選んで進行を作ろう';
    els.progression.append(empty);
    return;
  }
  chips.forEach(({ chord: c, provisional }, i) => {
    const chip = document.createElement('div');
    chip.className = 'chip' + (provisional ? ' provisional' : '') +
      (i === playingIndex ? ' playing' : '');
    const name = document.createElement('span');
    name.className = 'chip-chord';
    name.textContent = formatChord(c);
    const degree = document.createElement('span');
    degree.className = 'chip-degree';
    degree.textContent = degreeLabel(key, c);
    chip.append(name, degree);
    els.progression.append(chip);
  });
  // 末尾が見えるようスクロール
  els.progression.scrollLeft = els.progression.scrollWidth;
}

function currentCandidates() {
  const key = stateKey(state);
  return tab === 'theory'
    ? theoryCandidates(key, state.progression)
    : moodCandidates(key, state.progression, moodCategory);
}

function renderCandidates() {
  els.tabTheory.setAttribute('aria-selected', String(tab === 'theory'));
  els.tabMood.setAttribute('aria-selected', String(tab === 'mood'));
  els.moodCategories.hidden = tab !== 'mood';

  if (tab === 'mood') {
    els.moodCategories.innerHTML = '';
    for (const category of MOOD_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = category;
      btn.setAttribute('aria-pressed', String(category === moodCategory));
      btn.addEventListener('click', () => {
        moodCategory = category;
        renderCandidates();
      });
      els.moodCategories.append(btn);
    }
  }

  els.candidates.innerHTML = '';
  const candidates = currentCandidates();
  if (candidates.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'cand-empty';
    empty.textContent = 'この進行では候補が見つからなかったよ。別の雰囲気を試してね';
    els.candidates.append(empty);
  }
  for (const candidate of candidates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'candidate' +
      (state.provisional && sameChord(state.provisional, candidate.chord) ? ' selected' : '');

    const top = document.createElement('span');
    top.className = 'cand-top';
    const name = document.createElement('span');
    name.className = 'cand-chord';
    name.textContent = formatChord(candidate.chord);
    const degree = document.createElement('span');
    degree.className = 'cand-degree';
    degree.textContent = candidate.degreeLabel;
    const group = document.createElement('span');
    group.className = 'cand-group';
    group.textContent = candidate.group;
    top.append(name, degree, group);

    const reason = document.createElement('span');
    reason.className = 'cand-reason';
    reason.textContent = candidate.reasonText;

    btn.append(top, reason);
    btn.addEventListener('click', () => {
      stopPlayback();
      state = selectCandidate(state, candidate.chord);
      player.playChord(chordToMidi(candidate.chord));
      saveState();
      render();
    });
    els.candidates.append(btn);
  }
}

function renderActions() {
  els.confirm.disabled = !state.provisional;
  els.undo.disabled = state.progression.length === 0;
  els.clear.disabled = state.progression.length === 0 && !state.provisional;
  els.play.disabled =
    state.progression.length === 0 && !state.provisional && playingIndex < 0;
  els.play.textContent = playingIndex >= 0 ? '■ 停止' : '▶ 再生';
}

function render() {
  renderBanner();
  renderKeyControls();
  renderProgression();
  renderCandidates();
  renderActions();
}

// ---- 再生 ----
function stopPlayback() {
  player.stop();
  if (playingIndex >= 0) {
    playingIndex = -1;
    renderProgression();
    renderActions();
  }
}

els.play.addEventListener('click', () => {
  if (playingIndex >= 0) {
    stopPlayback();
    return;
  }
  // 仮置きがあれば含めて再生する
  const chords = state.provisional
    ? [...state.progression, state.provisional]
    : state.progression;
  if (chords.length === 0) return;
  const ok = player.playProgression(chords.map(chordToMidi), {
    chordDuration: 1.1,
    onChord: (i) => {
      playingIndex = i;
      renderProgression();
      renderActions();
    },
    onEnd: () => {
      playingIndex = -1;
      renderProgression();
      renderActions();
    },
  });
  if (ok) {
    playingIndex = 0;
    renderProgression();
    renderActions();
  }
});

// ---- 操作 ----
els.confirm.addEventListener('click', () => {
  stopPlayback();
  state = confirmProvisional(state);
  saveState();
  render();
});

els.undo.addEventListener('click', () => {
  stopPlayback();
  state = undo(state);
  saveState();
  render();
});

els.clear.addEventListener('click', () => {
  stopPlayback();
  state = clearAll(state);
  saveState();
  render();
});

els.keySelect.addEventListener('change', () => {
  stopPlayback();
  state = changeKey(state, Number(els.keySelect.value), state.mode);
  saveState();
  render();
});

els.keyDown.addEventListener('click', () => {
  stopPlayback();
  state = changeKey(state, (state.keyPc + 11) % 12, state.mode);
  saveState();
  render();
});

els.keyUp.addEventListener('click', () => {
  stopPlayback();
  state = changeKey(state, (state.keyPc + 1) % 12, state.mode);
  saveState();
  render();
});

els.modeMajor.addEventListener('click', () => {
  if (state.mode === 'major') return;
  stopPlayback();
  state = changeKey(state, state.keyPc, 'major');
  saveState();
  render();
});

els.modeMinor.addEventListener('click', () => {
  if (state.mode === 'minor') return;
  stopPlayback();
  state = changeKey(state, state.keyPc, 'minor');
  saveState();
  render();
});

els.tabTheory.addEventListener('click', () => {
  tab = 'theory';
  renderCandidates();
});

els.tabMood.addEventListener('click', () => {
  tab = 'mood';
  renderCandidates();
});

// ページを離れるときにも保存する
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveState();
});

// ---- 起動 ----
loadState();
render();

if ('serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost' ||
     location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // オフライン対応に失敗してもアプリ自体は使える
  });
}
