// candidates.js — 理論候補 / 雰囲気候補の生成・順位付け・理由文。
//
// 順位付けは初期ヒューリスティックであり、音楽的な正解を断定しない。
// 数値は内部評価にだけ使い、表示は「自然 / 少し意外」のグループと理由文にする。

import {
  chord, pitch, pitchClass, degreeOf, degreeLabel, chordFunction, functionLabel,
  diatonicChords, harmonicMinorChords, secondaryDominantTarget, isBorrowed,
  chordPitchClasses, sameChord, keyFromPc, keyPc, LETTERS, scalePitch,
} from './theory.js';

export const MOOD_CATEGORIES = [
  '明るい', '切ない', '不穏', '壮大', '浮遊感', 'おしゃれ', '緊張感', '優しい',
];

const mod12 = (n) => ((n % 12) + 12) % 12;

// ---- 候補プール ----

function poolKey(c) {
  return `${pitchClass(c.root)}:${c.quality}:${c.bass ? pitchClass(c.bass) : '-'}`;
}

function addToPool(pool, entry) {
  const k = poolKey(entry.chord);
  if (!pool.has(k)) pool.set(k, entry);
}

// 理論候補の材料: ダイアトニック (三和音+四和音)、和声短音階、
// セカンダリードミナント、平行調からの借用和音。
export function theoryPool(key) {
  const pool = new Map();
  for (const e of diatonicChords(key)) addToPool(pool, e);
  for (const e of diatonicChords(key, { sevenths: true })) addToPool(pool, e);
  for (const e of harmonicMinorChords(key)) addToPool(pool, e);

  // セカンダリードミナント: ダイアトニックな対象 (Ⅰ と dim を除く) の V / V7
  for (const { chord: target, degree } of diatonicChords(key)) {
    if (degree === 1 || target.quality === 'dim') continue;
    const rootLetter = LETTERS[(LETTERS.indexOf(target.root.letter) + 4) % 7];
    const rootPc = mod12(pitchClass(target.root) + 7);
    const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[rootLetter];
    let accidental = mod12(rootPc - natural + 6) - 6;
    const root = pitch(rootLetter, accidental);
    for (const quality of ['maj', '7']) {
      const c = chord(root, quality);
      if (secondaryDominantTarget(key, c) === degree) {
        addToPool(pool, { chord: c, degree: degreeOf(key, c).degree, origin: 'secondary-dominant' });
      }
    }
  }

  // 平行調からの借用和音 (三和音)
  const parallel = keyFromPc(keyPc(key), key.mode === 'major' ? 'minor' : 'major');
  for (const e of diatonicChords(parallel)) {
    const before = pool.size;
    addToPool(pool, { chord: e.chord, degree: degreeOf(key, e.chord).degree, origin: 'borrowed' });
    if (pool.size === before) {
      // 既にダイアトニック等で入っているものは借用扱いにしない
    }
  }

  return [...pool.values()];
}

// 雰囲気候補の材料: 理論プール + 色付けバリエーション (maj7/add9/sus4/m7)
export function moodPool(key) {
  const pool = new Map();
  for (const e of theoryPool(key)) addToPool(pool, e);
  const sevenths = diatonicChords(key, { sevenths: true });
  for (const { chord: triad, degree } of diatonicChords(key)) {
    const variants = [];
    // maj7 / m7 はダイアトニック四和音と一致する場合だけ色付けとして足す
    // (C メジャーで Gmaj7 のような調外の音を含む候補を出さないため)
    if (sevenths[degree - 1].chord.quality === 'maj7') variants.push('maj7');
    if (sevenths[degree - 1].chord.quality === 'm7') variants.push('m7');
    if (triad.quality === 'maj') variants.push('add9', 'sus4');
    for (const quality of variants) {
      addToPool(pool, { chord: chord(triad.root, quality), degree, origin: 'color' });
    }
  }
  return [...pool.values()];
}

// ---- 理論候補の評価 ----

const FUNCTION_FLOW = {
  // from -> to の自然さ (初期ヒューリスティック)
  // X = サブトニック (自然短音階のⅦ)。主和音へ戻る流れは自然だが
  // ドミナントほど強い解決ではない、という置き方。
  T: { T: 1, S: 3, D: 3, X: 1 },
  S: { T: 3, S: 0, D: 4, X: 1 },
  D: { T: 5, S: -2, D: 0, X: -1 },
  X: { T: 3, S: 1, D: 2, X: 0 },
};

function evaluateTheory(key, progression, entry) {
  const c = entry.chord;
  const { degree } = degreeOf(key, c);
  const reasons = [];
  let score = 0;

  // 由来による基礎点と理由
  if (entry.origin === 'diatonic') {
    score += 4;
    reasons.push('ダイアトニックコード');
  } else if (entry.origin === 'harmonic-minor') {
    score += 4;
    reasons.push('和声的短音階由来');
  } else if (entry.origin === 'secondary-dominant') {
    score += 0;
    reasons.push('セカンダリードミナントで推進力');
  } else if (entry.origin === 'borrowed') {
    score -= 2;
    reasons.push('平行調からの借用和音');
  }

  const prev = progression[progression.length - 1] ?? null;
  const prevPrev = progression[progression.length - 2] ?? null;

  if (!prev) {
    // 空の進行: 始まりに置きやすいコードを上位に
    if (entry.origin === 'diatonic' || entry.origin === 'harmonic-minor') {
      const startScore = { 1: 6, 6: 4, 4: 4, 2: 2, 3: 2, 5: 1, 7: 0 };
      score += startScore[degree] ?? 0;
      if (degree === 1) reasons.push('進行の始まりに置きやすい主和音');
      else if (degree === 6 || degree === 4) reasons.push('始まりにも置けるコード');
    }
    if (c.quality === 'maj' || c.quality === 'm') score += 1;
  } else {
    const fromFn = chordFunction(key, prev);
    const toFn = chordFunction(key, c);
    score += FUNCTION_FLOW[fromFn][toFn];
    if (fromFn === 'D' && degree === 1 && entry.origin === 'diatonic') reasons.push('ドミナントから主和音へ解決');
    else if (fromFn === 'D' && toFn === 'T') reasons.push('主和音方面への解決');
    if (degreeOf(key, prev).degree === 1 && degree === 5 &&
        (c.quality === 'maj' || c.quality === '7')) {
      score += 3;
      reasons.push('主和音からドミナントへ');
    }
    if (fromFn === 'D' && degree === 1 && entry.origin !== 'diatonic') score -= 4;
    if (degreeOf(key, prev).degree === 1 && (degree === 6 || degree === 3) &&
        entry.origin === 'diatonic') {
      score += 2;
      reasons.push('主和音の代理コードへ');
    }
    else if (fromFn === 'S' && toFn === 'D') reasons.push('サブドミナントからドミナントへ');
    else if (fromFn === 'T' && toFn !== 'T') reasons.push('主和音から動き出す接続');

    // ベース進行
    const bassMove = mod12(pitchClass(c.root) - pitchClass(prev.root));
    if (bassMove === 5) { score += 3; reasons.push('ベースが5度下行'); }
    else if (bassMove === 7) { score += 1; reasons.push('ベースが5度上行'); }
    else if (bassMove === 2 || bassMove === 10) { score += 1; reasons.push('ベースが順次進行'); }
    else if (bassMove === 1 || bassMove === 11) { score += 1; reasons.push('ベースが半音で動く'); }

    // 共通音
    const prevPcs = new Set(chordPitchClasses(prev));
    const common = chordPitchClasses(c).filter((pc) => prevPcs.has(pc)).length;
    if (common >= 2) { score += common - 1; reasons.push(`共通音が${common}つ`); }

    // 導音の解決: 直前が導音を含み、候補が主和音
    const leadingPc = mod12(keyPc(key) - 1);
    if (degree === 1 && prevPcs.has(leadingPc)) {
      score += 2;
      reasons.push('導音が主音へ解決');
    }

    // 複数コードの文脈: S→D の流れが来ていたら T を強める等
    if (prevPrev) {
      const ppFn = chordFunction(key, prevPrev);
      if (ppFn === 'S' && fromFn === 'D' && toFn === 'T') {
        score += 2;
        reasons.push('終止の流れに乗る');
      }
      if (sameChord(prevPrev, c)) {
        score += 1;
        reasons.push('前のコードへ戻る形');
      }
    }

    // 進行内で何度も出たコードは少し下げる
    const used = progression.filter((p) => sameChord(p, c)).length;
    if (used >= 2) score -= used - 1;
  }

  // 四和音は三和音よりわずかに後ろ (まず三和音で骨格を作れるように)
  if (['maj7', '7', 'm7', 'm7b5', 'dim7'].includes(c.quality)) score -= 1.5;
  if (c.quality === 'dim') score -= 2;
  if (c.quality === 'dim7' || c.quality === 'm7b5') score -= 1;

  return { score, reasons };
}

function toCandidate(key, entry, score, reasons, group, { withFunction = false } = {}) {
  const uniqueReasons = [...new Set(reasons)].filter(Boolean);
  // 理論候補では機能 (トニック/サブドミナント/ドミナントと各代理) を先頭に置く
  const label = withFunction ? functionLabel(key, entry.chord, entry.origin) : null;
  const displayReasons = uniqueReasons.filter((r) =>
    r !== label && !(label && r === 'ダイアトニックコード') &&
    !(label === 'セカンダリードミナント' && r.startsWith('セカンダリードミナント')));
  return {
    chord: entry.chord,
    degreeLabel: degreeLabel(key, entry.chord),
    functionLabel: label,
    origin: entry.origin,
    group,
    score,
    reasons: uniqueReasons,
    reasonText: [label, ...displayReasons].filter(Boolean).slice(0, 2).join('・') || '候補コード',
  };
}

export function theoryCandidates(key, progression, { limit = 12 } = {}) {
  const prev = progression[progression.length - 1] ?? null;
  const evaluated = theoryPool(key)
    .filter((entry) => !(prev && sameChord(entry.chord, prev)))
    .map((entry) => {
      const { score, reasons } = evaluateTheory(key, progression, entry);
      return { entry, score, reasons };
    })
    .sort((a, b) =>
      b.score - a.score ||
      degreeOf(key, a.entry.chord).degree - degreeOf(key, b.entry.chord).degree ||
      poolKey(a.entry.chord).localeCompare(poolKey(b.entry.chord)));

  // グループ分け: 上位の自然な候補と、少し意外な候補。
  // 閾値は相対値 (最高点との差) で決め、単一の正解を固定しない。
  const top = evaluated.length ? evaluated[0].score : 0;
  return evaluated.slice(0, limit).map(({ entry, score, reasons }) =>
    toCandidate(key, entry, score, reasons, score >= top - 4 ? '自然' : '少し意外',
      { withFunction: true }));
}

// ---- 雰囲気候補 ----

// 接続パターン (直前 → 候補) とコードの色から雰囲気タグを付ける初期ルール。
// 戻り値: Map<カテゴリ, {strength, reason}>
export function moodTags(key, prev, c) {
  const tags = new Map();
  const add = (category, strength, reason) => {
    const cur = tags.get(category);
    if (!cur || strength > cur.strength) tags.set(category, { strength, reason });
  };
  const { degree, alteration } = degreeOf(key, c);
  const borrowed = isBorrowed(key, c);
  const secondary = secondaryDominantTarget(key, c) !== null;

  if (c.quality === 'maj7' || c.quality === 'add9') {
    add('浮遊感', 3, `${c.quality}の響きで浮遊感`);
    add('おしゃれ', 3, `${c.quality}の色付け`);
    add('優しい', 2, '柔らかい響き');
  }
  if (c.quality === 'sus4') {
    add('浮遊感', 3, 'sus4の未解決感');
    add('優しい', 2, '角のない響き');
  }
  if (c.quality === 'm7') {
    add('おしゃれ', 2, 'm7の落ち着いた色');
    add('優しい', 2, '柔らかい響き');
  }
  if (c.quality === 'dim' || c.quality === 'dim7' || c.quality === 'm7b5') {
    add('不穏', 3, 'dim系の不安定な響き');
    add('緊張感', 3, '解決を求める響き');
  }
  if (c.quality === 'aug') {
    add('不穏', 2, 'augの浮いた響き');
    add('浮遊感', 2, 'augの浮いた響き');
  }
  if (c.quality === '7') {
    add('緊張感', 3, 'ドミナント7thの推進力');
  }
  if (secondary) {
    add('緊張感', 2, 'セカンダリードミナントの推進力');
  }
  if (borrowed && alteration < 0) {
    add('壮大', 3, '借用和音の広がり');
    add('切ない', 2, '借用和音の陰り');
  }
  if (borrowed && c.quality === 'm') {
    add('切ない', 3, '借用のマイナーコードの陰り');
  }
  if ((degree === 6 || degree === 3) && (c.quality === 'm' || c.quality === 'm7')) {
    add('切ない', 2, 'マイナーコードの陰り');
    add('優しい', 1, '穏やかな響き');
  }
  if (key.mode === 'minor' && degree === 6 && c.quality === 'maj') {
    add('壮大', 2, 'マイナーキーのⅥの広がり');
    add('切ない', 1, 'マイナーの中の明るさ');
  }
  if ((degree === 1 || degree === 4 || degree === 5) && c.quality === 'maj' && alteration === 0) {
    add('明るい', 2, '明るいメジャーコード');
  }
  if (degree === 1 && c.quality === 'maj' && key.mode === 'major') {
    add('壮大', 1, '主和音の安定感');
  }

  // 接続パターン由来
  if (prev) {
    const prevDegree = degreeOf(key, prev);
    if (prev.quality === 'maj' && (c.quality === 'm' || c.quality === 'm7')) {
      add('切ない', 2, 'メジャーからマイナーへの移ろい');
    }
    const bassMove = mod12(pitchClass(c.root) - pitchClass(prev.root));
    if (bassMove === 11 || bassMove === 10) {
      add('切ない', 1, 'ベースが下行する接続');
    }
    if (prevDegree.degree === 5 && degree === 1) {
      add('明るい', 2, '主和音へ解決する明るさ');
      add('壮大', 2, '終止の到達感');
    }
  }

  return tags;
}

export function moodCandidates(key, progression, category, { limit = 12 } = {}) {
  if (!MOOD_CATEGORIES.includes(category)) throw new Error(`不正な雰囲気カテゴリ: ${category}`);
  const prev = progression[progression.length - 1] ?? null;
  const evaluated = [];
  for (const entry of moodPool(key)) {
    if (prev && sameChord(entry.chord, prev)) continue;
    const tag = moodTags(key, prev, entry.chord).get(category);
    if (!tag) continue;
    // 理論的な自然さも少し加味して並べる
    const { score: theoryScore } = evaluateTheory(key, progression, entry);
    evaluated.push({
      entry,
      score: tag.strength * 10 + theoryScore,
      reasons: [tag.reason],
    });
  }
  evaluated.sort((a, b) =>
    b.score - a.score ||
    degreeOf(key, a.entry.chord).degree - degreeOf(key, b.entry.chord).degree ||
    poolKey(a.entry.chord).localeCompare(poolKey(b.entry.chord)));
  return evaluated.slice(0, limit).map(({ entry, score, reasons }) =>
    toCandidate(key, entry, score, reasons, category));
}
