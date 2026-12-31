// theory.js — 音・キー・コード・度数・移調・パーサ。
// 画面・音・保存を知らない純粋な計算モジュール。ブラウザと Node の両方から import できる。
//
// 基本方針:
// - 音は「綴り」(letter + accidental) と「ピッチクラス」を分離して持つ。
//   F# メジャーの VII が E#dim になるような綴りを正しく扱うため。
// - 度数は保存せず、キーとコードから毎回計算する。
// - 度数表記はポップス式で統一する (大文字ローマ数字 + 接尾辞。例 Am / Ⅵm)。
//   度数の変化記号は、その調の音階 (メジャー / 自然短音階) の音に対する
//   ルートのずれで決める。例: A マイナーの E7 は Ⅴ7 (ルートは音階上)、
//   G#dim は ♯Ⅶdim (ルートが自然短音階の VII より半音高い)。
//   和声短音階などの「由来」は度数表記とは分けて、候補の理由文で示す。

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'];

const mod12 = (n) => ((n % 12) + 12) % 12;
// -6..+5 の範囲に正規化した半音差
const signedDiff = (n) => mod12(n + 6) - 6;

export function pitch(letter, accidental = 0) {
  if (!LETTERS.includes(letter)) throw new Error(`不正な音名: ${letter}`);
  if (!Number.isInteger(accidental) || accidental < -2 || accidental > 2) {
    throw new Error(`不正な変化記号: ${accidental}`);
  }
  return { letter, accidental };
}

export function pitchClass(p) {
  return mod12(NATURAL_PC[p.letter] + p.accidental);
}

export function formatPitch(p) {
  if (p.accidental > 0) return p.letter + '♯'.repeat(p.accidental);
  if (p.accidental < 0) return p.letter + '♭'.repeat(-p.accidental);
  return p.letter;
}

// ピッチクラスから綴りを作る。preference は 'sharp' | 'flat'。
const PC_SPELLING = {
  sharp: [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
          ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]],
  flat: [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
         ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]],
};
export function pitchFromPc(pc, preference = 'sharp') {
  const [letter, accidental] = PC_SPELLING[preference][mod12(pc)];
  return pitch(letter, accidental);
}

// ---- キー ----
// 12 キーそれぞれの標準の主音の綴り。異名同音の選択はこの表で固定する。
// メジャー: Db (5♭) を C# (7♯) より、F# (6♯) を Gb (6♭) より優先。
// マイナー: Eb マイナー (6♭) を D# マイナー (6♯) より、G# マイナー (5♯) を
//           Ab マイナー (7♭) より優先。
const MAJOR_TONICS = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];
const MINOR_TONICS = [
  ['C', 0], ['C', 1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
  ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['B', -1], ['B', 0],
];

export function keyFromPc(pc, mode) {
  if (mode !== 'major' && mode !== 'minor') throw new Error(`不正な調性: ${mode}`);
  const table = mode === 'major' ? MAJOR_TONICS : MINOR_TONICS;
  const [letter, accidental] = table[mod12(pc)];
  return { tonic: pitch(letter, accidental), mode };
}

export function keyPc(key) {
  return pitchClass(key.tonic);
}

export function formatKey(key) {
  return formatPitch(key.tonic) + (key.mode === 'minor' ? 'm' : '');
}

const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // 自然短音階
};

// 調の音階上の音。degree は 1..7、alteration は音階音に対する半音のずれ。
export function scalePitch(key, degree, alteration = 0) {
  if (!Number.isInteger(degree) || degree < 1 || degree > 7) {
    throw new Error(`不正な度数: ${degree}`);
  }
  const tonicLetterIdx = LETTERS.indexOf(key.tonic.letter);
  const letter = LETTERS[(tonicLetterIdx + degree - 1) % 7];
  const targetPc = mod12(keyPc(key) + SCALE_INTERVALS[key.mode][degree - 1] + alteration);
  const accidental = signedDiff(targetPc - NATURAL_PC[letter]);
  return pitch(letter, accidental);
}

export function scalePitches(key) {
  return [1, 2, 3, 4, 5, 6, 7].map((d) => scalePitch(key, d));
}

// ---- コード ----
// intervals: ルートからの半音、steps: ルート文字名からの文字ステップ (綴り用)
export const QUALITIES = {
  maj:   { intervals: [0, 4, 7],     steps: [0, 2, 4],    suffix: '' },
  m:     { intervals: [0, 3, 7],     steps: [0, 2, 4],    suffix: 'm' },
  dim:   { intervals: [0, 3, 6],     steps: [0, 2, 4],    suffix: 'dim' },
  aug:   { intervals: [0, 4, 8],     steps: [0, 2, 4],    suffix: 'aug' },
  maj7:  { intervals: [0, 4, 7, 11], steps: [0, 2, 4, 6], suffix: 'maj7' },
  '7':   { intervals: [0, 4, 7, 10], steps: [0, 2, 4, 6], suffix: '7' },
  m7:    { intervals: [0, 3, 7, 10], steps: [0, 2, 4, 6], suffix: 'm7' },
  m7b5:  { intervals: [0, 3, 6, 10], steps: [0, 2, 4, 6], suffix: 'm7♭5' },
  dim7:  { intervals: [0, 3, 6, 9],  steps: [0, 2, 4, 6], suffix: 'dim7' },
  sus4:  { intervals: [0, 5, 7],     steps: [0, 3, 4],    suffix: 'sus4' },
  add9:  { intervals: [0, 4, 7, 14], steps: [0, 2, 4, 8], suffix: 'add9' },
};

export function chord(root, quality, bass = null) {
  if (!QUALITIES[quality]) throw new Error(`不正なコード種類: ${quality}`);
  // ルートと同じ音のベースは正規化して消す (C/C → C)
  const normalizedBass =
    bass && pitchClass(bass) === pitchClass(root) && bass.letter === root.letter ? null : bass;
  return { root, quality, bass: normalizedBass };
}

export function formatChord(c) {
  const base = formatPitch(c.root) + QUALITIES[c.quality].suffix;
  return c.bass ? `${base}/${formatPitch(c.bass)}` : base;
}

// 構成音を綴り付きで返す。例 Bbm7 → [Bb, Db, F, Ab]
export function chordTones(c) {
  const q = QUALITIES[c.quality];
  const rootIdx = LETTERS.indexOf(c.root.letter);
  const rootPc = pitchClass(c.root);
  return q.intervals.map((interval, i) => {
    const letter = LETTERS[(rootIdx + q.steps[i]) % 7];
    const targetPc = mod12(rootPc + interval);
    const accidental = signedDiff(targetPc - NATURAL_PC[letter]);
    return pitch(letter, accidental);
  });
}

export function chordPitchClasses(c) {
  return chordTones(c).map(pitchClass);
}

// 試聴用の MIDI ノート列。ルートを A3(57)..G#4(68) の範囲に置き、
// ベース (無ければルート) をその 1 オクターブ下に置く基本ボイシング。
export function chordToMidi(c) {
  const rootPc = pitchClass(c.root);
  const rootMidi = 57 + mod12(rootPc - 9); // 57..68
  const tones = QUALITIES[c.quality].intervals.map((i) => rootMidi + i);
  const bassPc = c.bass ? pitchClass(c.bass) : rootPc;
  let bassMidi = rootMidi - 12 + signedDiff(bassPc - rootPc);
  if (bassMidi >= rootMidi) bassMidi -= 12;
  return [bassMidi, ...tones];
}

// ---- ダイアトニック / 和声短音階 ----
function qualityFromIntervals(intervals) {
  for (const [name, q] of Object.entries(QUALITIES)) {
    if (q.intervals.length === intervals.length &&
        q.intervals.every((v, i) => v === intervals[i])) return name;
  }
  return null;
}

// 音階を三度堆積して得られるコード。sevenths=true で四和音。
export function diatonicChords(key, { sevenths = false } = {}) {
  const scale = scalePitches(key);
  const size = sevenths ? 4 : 3;
  return [1, 2, 3, 4, 5, 6, 7].map((degree) => {
    const tonePitches = [];
    for (let i = 0; i < size; i++) {
      tonePitches.push(scale[(degree - 1 + i * 2) % 7]);
    }
    const rootPc = pitchClass(tonePitches[0]);
    const intervals = tonePitches.map((p, i) => {
      let d = mod12(pitchClass(p) - rootPc);
      if (i > 0 && d === 0) d = 12;
      // 三度堆積なので音程は単調増加に寄せる
      return d;
    });
    // オクターブをまたぐ分を補正 (例: Ⅶ の三度堆積)
    for (let i = 1; i < intervals.length; i++) {
      while (intervals[i] <= intervals[i - 1]) intervals[i] += 12;
    }
    const quality = qualityFromIntervals(intervals);
    if (!quality) throw new Error(`ダイアトニックコードの種類が判定できません: ${formatKey(key)} ${degree}`);
    return { chord: chord(tonePitches[0], quality), degree, origin: 'diatonic' };
  });
}

// マイナーキーの和声短音階由来コード: Ⅴ / Ⅴ7 / ♯Ⅶdim / ♯Ⅶdim7。
// 度数表記は自然短音階基準 (Ⅴ7、♯Ⅶdim)、由来は origin で分けて持つ。
export function harmonicMinorChords(key) {
  if (key.mode !== 'minor') return [];
  const vRoot = scalePitch(key, 5);
  const viiRoot = scalePitch(key, 7, +1);
  return [
    { chord: chord(vRoot, 'maj'), degree: 5, origin: 'harmonic-minor' },
    { chord: chord(vRoot, '7'), degree: 5, origin: 'harmonic-minor' },
    { chord: chord(viiRoot, 'dim'), degree: 7, origin: 'harmonic-minor' },
    { chord: chord(viiRoot, 'dim7'), degree: 7, origin: 'harmonic-minor' },
  ];
}

// ---- 度数 ----
export function degreeOf(key, c) {
  const tonicIdx = LETTERS.indexOf(key.tonic.letter);
  const rootIdx = LETTERS.indexOf(c.root.letter);
  const degree = ((rootIdx - tonicIdx) % 7 + 7) % 7 + 1;
  const scalePc = mod12(keyPc(key) + SCALE_INTERVALS[key.mode][degree - 1]);
  const alteration = signedDiff(pitchClass(c.root) - scalePc);
  return { degree, alteration };
}

export function chordFromDegree(key, degree, alteration, quality) {
  return chord(scalePitch(key, degree, alteration), quality);
}

// セカンダリードミナント判定。対象度数 (1..7) を返す。該当しなければ null。
// 主ドミナント (対象 = Ⅰ) は除く。対象が dim の場合は除く。
export function secondaryDominantTarget(key, c) {
  if (c.quality !== 'maj' && c.quality !== '7') return null;
  const diatonic = diatonicChords(key);
  for (const { chord: target, degree } of diatonic) {
    if (degree === 1) continue;
    if (target.quality === 'dim') continue;
    // 候補ルートが対象ルートの完全五度上か
    if (mod12(pitchClass(c.root) - pitchClass(target.root)) !== 7) continue;
    // 綴りも五度関係か (文字ステップ +4)
    const letterStep = ((LETTERS.indexOf(c.root.letter) - LETTERS.indexOf(target.root.letter)) % 7 + 7) % 7;
    if (letterStep !== 4) continue;
    // ダイアトニックなメジャーコードそのものは除く (例 C メジャーの G は Ⅴ)
    const isDiatonic = diatonic.some(
      (d) => pitchClass(d.chord.root) === pitchClass(c.root) && d.chord.quality === c.quality);
    if (isDiatonic) return null;
    return degree;
  }
  return null;
}

export function isBorrowed(key, c) {
  const { degree, alteration } = degreeOf(key, c);
  if (alteration !== 0) {
    // 和声短音階の ♯Ⅶ は借用ではなく由来として扱う
    if (key.mode === 'minor' && degree === 7 && alteration === 1 &&
        (c.quality === 'dim' || c.quality === 'dim7')) return false;
    return true;
  }
  const diatonicTriad = diatonicChords(key)[degree - 1].chord;
  const diatonicSeventh = diatonicChords(key, { sevenths: true })[degree - 1].chord;
  if (c.quality === diatonicTriad.quality || c.quality === diatonicSeventh.quality) return false;
  // 和声短音階の Ⅴ / Ⅴ7 は借用ではない
  if (key.mode === 'minor' && degree === 5 && (c.quality === 'maj' || c.quality === '7')) return false;
  // 色付け系 (sus4 / add9) は借用とは呼ばない
  if (c.quality === 'sus4' || c.quality === 'add9') return false;
  // セカンダリードミナントは借用と分ける
  if (secondaryDominantTarget(key, c) !== null) return false;
  return true;
}

// 度数ラベル。例: Ⅵm / Ⅴ7 / ♭Ⅵ / ♯Ⅶdim / Ⅱ7（V/Ⅴ）
export function degreeLabel(key, c) {
  const { degree, alteration } = degreeOf(key, c);
  let prefix = '';
  if (alteration > 0) prefix = '♯'.repeat(alteration);
  if (alteration < 0) prefix = '♭'.repeat(-alteration);
  let label = prefix + ROMAN[degree] + QUALITIES[c.quality].suffix;
  const target = secondaryDominantTarget(key, c);
  if (target !== null) {
    const targetChord = diatonicChords(key)[target - 1].chord;
    label += `（V/${ROMAN[target]}${QUALITIES[targetChord.quality].suffix}）`;
  }
  return label;
}

// 機能和声上の役割 (初期ヒューリスティック)
const FUNCTIONS = {
  major: { 1: 'T', 2: 'S', 3: 'T', 4: 'S', 5: 'D', 6: 'T', 7: 'D' },
  minor: { 1: 'T', 2: 'S', 3: 'T', 4: 'S', 5: 'D', 6: 'S', 7: 'D' },
};
export function chordFunction(key, c) {
  const { degree, alteration } = degreeOf(key, c);
  // 自然短音階のⅦは導音ではなくサブトニック。常にドミナント扱いにしない
  // (GPTレビュー 2026-12-31)。内部評価では 'X' として区別する。
  if (key.mode === 'minor' && degree === 7 && alteration === 0) return 'X';
  // 借用和音は度数番号の機能をそのまま当てはめない。
  // プレドミナント寄りに働くことが多いため内部評価では S 寄りに置く。
  if (isBorrowed(key, c)) return 'S';
  return FUNCTIONS[key.mode][degree];
}

// 機能の表示名 (2026-12-30 マスター希望: 理論候補の説明に明記する)。
// 主な三和音はそのまま、代理は「代理」付きで示す。
// セカンダリードミナントは度数上の機能とずれるため、呼び出し側で
// origin を渡して「セカンダリードミナント」と表示する。
const FUNCTION_LABELS = {
  major: {
    1: 'トニック', 2: 'サブドミナント代理', 3: 'トニック代理',
    4: 'サブドミナント', 5: 'ドミナント', 6: 'トニック代理',
    7: 'ドミナント代理',
  },
  minor: {
    1: 'トニック', 2: 'サブドミナント代理', 3: 'トニック代理',
    4: 'サブドミナント', 5: 'ドミナント', 6: 'サブドミナント代理',
    7: 'ドミナント代理',
  },
};
export function functionLabel(key, c, origin) {
  if (origin === 'secondary-dominant') return 'セカンダリードミナント';
  // 借用和音にダイアトニックの機能名を流用しない (GPTレビュー 2026-12-31)
  if (origin === 'borrowed' || isBorrowed(key, c)) return '借用和音';
  const { degree, alteration } = degreeOf(key, c);
  // 自然短音階のⅦはサブトニック。♯Ⅶdim (和声短音階) はドミナント代理
  if (key.mode === 'minor' && degree === 7 && alteration === 0) return 'サブトニック';
  return FUNCTION_LABELS[key.mode][degree];
}

// ---- 移調 ----
// 度数 (文字ステップと音階からのずれ) を保って別のキーへ移す。
// 度数は不変で、綴りは移調先の音階に従う。
export function transposeChordToKey(c, fromKey, toKey) {
  const { degree, alteration } = degreeOf(fromKey, c);
  const root = scalePitch(toKey, degree, alteration);
  let bass = null;
  if (c.bass) {
    const bassDegree = degreeOf(fromKey, chord(c.bass, 'maj'));
    bass = scalePitch(toKey, bassDegree.degree, bassDegree.alteration);
  }
  return chord(root, c.quality, bass);
}

export function transposeProgression(chords, fromKey, toKey) {
  return chords.map((c) => transposeChordToKey(c, fromKey, toKey));
}

// 半音単位の移調。綴りは preference で決めるため、
// 音高が戻っても綴りが戻るとは限らない (Db → +12 → Db だが、
// sharp 綴りで書き直せば C# になる)。テストで分けて検証する。
export function transposeChordBySemitones(c, semitones, preference = 'sharp') {
  const root = pitchFromPc(pitchClass(c.root) + semitones, preference);
  const bass = c.bass ? pitchFromPc(pitchClass(c.bass) + semitones, preference) : null;
  return chord(root, c.quality, bass);
}

// ---- コード名パーサ ----
const QUALITY_ALIASES = [
  ['m7b5', 'm7b5'], ['m7♭5', 'm7b5'], ['ø7', 'm7b5'],
  ['maj7', 'maj7'], ['M7', 'maj7'], ['△7', 'maj7'],
  ['dim7', 'dim7'], ['°7', 'dim7'],
  ['sus4', 'sus4'], ['sus', 'sus4'],
  ['add9', 'add9'],
  ['dim', 'dim'], ['°', 'dim'],
  ['aug', 'aug'], ['+', 'aug'],
  ['min7', 'm7'], ['m7', 'm7'],
  ['min', 'm'], ['m', 'm'], ['-', 'm'],
  ['maj', 'maj'], ['M', 'maj'],
  ['7', '7'],
  ['', 'maj'],
];

function parsePitchToken(text) {
  const m = /^([A-G])(#{1,2}|b{1,2}|♯{1,2}|♭{1,2})?/.exec(text);
  if (!m) return null;
  let accidental = 0;
  if (m[2]) {
    const sign = (m[2][0] === '#' || m[2][0] === '♯') ? 1 : -1;
    accidental = sign * m[2].length;
  }
  return { pitch: pitch(m[1], accidental), length: m[0].length };
}

// 例: C / Am / Fmaj7 / Bb / F#m7b5 / C/E。不正入力は Error を投げる。
export function parseChordName(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('コード名が空です');
  }
  const s = text.trim();
  const rootToken = parsePitchToken(s);
  if (!rootToken) throw new Error(`コード名を解釈できません: ${text}`);
  let rest = s.slice(rootToken.length);

  let bass = null;
  const slash = rest.indexOf('/');
  if (slash >= 0) {
    const bassText = rest.slice(slash + 1);
    rest = rest.slice(0, slash);
    const bassToken = parsePitchToken(bassText);
    if (!bassToken || bassToken.length !== bassText.length) {
      throw new Error(`ベース音を解釈できません: ${text}`);
    }
    bass = bassToken.pitch;
  }

  for (const [alias, quality] of QUALITY_ALIASES) {
    if (rest === alias) {
      return chord(rootToken.pitch, quality, bass);
    }
  }
  throw new Error(`コード名を解釈できません: ${text}`);
}

// 同一コード判定 (異名同音は同一とみなす)
export function sameChord(a, b) {
  return pitchClass(a.root) === pitchClass(b.root) &&
    a.quality === b.quality &&
    (a.bass ? pitchClass(a.bass) : null) === (b.bass ? pitchClass(b.bass) : null);
}
