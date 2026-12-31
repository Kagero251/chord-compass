import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keyFromPc, parseChordName, formatChord, pitchClass,
} from '../theory.js';
import {
  theoryCandidates, moodCandidates, MOOD_CATEGORIES,
} from '../candidates.js';

const C = keyFromPc(0, 'major');
const Am = keyFromPc(9, 'minor');
const prog = (...names) => names.map(parseChordName);
const chordNames = (list) => list.map((c) => formatChord(c.chord));

test('候補テストは単一の正解を固定せず、グループと理由の成立を検証する (GPT確認点)', () => {
  // G7 の次は主和音方面が「自然」グループに入る
  const afterG7 = theoryCandidates(C, prog('G7'));
  const natural = afterG7.filter((c) => c.group === '自然');
  assert.ok(natural.some((c) => formatChord(c.chord) === 'C'),
    'G7 の次に C が自然グループにある');
  assert.ok(natural[0].degreeLabel.startsWith('Ⅰ'),
    '最上位は主和音方面');

  // C の次は複数の候補が成立する (単一正解にしない)
  const afterC = theoryCandidates(C, prog('C'));
  const afterCNatural = afterC.filter((c) => c.group === '自然');
  assert.ok(afterCNatural.length >= 3, 'C の次に自然な候補が複数ある');

  // 空の進行では主和音が上位グループ
  const empty = theoryCandidates(C, []);
  assert.ok(empty.filter((c) => c.group === '自然')
    .some((c) => formatChord(c.chord) === 'C'));
});

test('全候補に理由文と度数があり、重複がない', () => {
  const contexts = [
    [C, []], [C, prog('C')], [C, prog('C', 'Am', 'F')],
    [Am, []], [Am, prog('Am')], [Am, prog('Am', 'F', 'E7')],
    [keyFromPc(6, 'major'), prog('F#')],
    [keyFromPc(3, 'minor'), prog('Ebm')],
  ];
  for (const [key, progression] of contexts) {
    for (const list of [
      theoryCandidates(key, progression),
      ...MOOD_CATEGORIES.map((cat) => moodCandidates(key, progression, cat)),
    ]) {
      const seen = new Set();
      for (const candidate of list) {
        assert.ok(candidate.reasonText.length > 0, '理由文が空でない');
        assert.ok(candidate.degreeLabel.length > 0, '度数がある');
        const k = `${pitchClass(candidate.chord.root)}:${candidate.chord.quality}`;
        assert.ok(!seen.has(k), `異名同音の重複がない: ${formatChord(candidate.chord)}`);
        seen.add(k);
      }
    }
  }
});

test('理論候補と雰囲気候補は分離している', () => {
  const theory = theoryCandidates(C, prog('C'));
  assert.ok(theory.every((c) => c.group === '自然' || c.group === '少し意外'));
  for (const category of MOOD_CATEGORIES) {
    const mood = moodCandidates(C, prog('C'), category);
    assert.ok(mood.length > 0, `${category} の候補がある`);
    assert.ok(mood.every((c) => c.group === category));
  }
});

test('文脈で候補が変わる (空 / 単独 / 複数)', () => {
  const empty = chordNames(theoryCandidates(C, []));
  const afterC = chordNames(theoryCandidates(C, prog('C')));
  const afterFG = chordNames(theoryCandidates(C, prog('F', 'G')));
  assert.notDeepEqual(empty, afterC);
  assert.notDeepEqual(afterC, afterFG);
  // 直前と同じコードは候補に出ない
  assert.ok(!afterC.includes('C'));
  assert.ok(!chordNames(theoryCandidates(C, prog('G7'))).includes('G7'));
});

test('マイナーでは和声短音階由来が理由に明記される', () => {
  const afterAm = theoryCandidates(Am, prog('Am'), { limit: 20 });
  const e7 = afterAm.find((c) => formatChord(c.chord) === 'E7');
  assert.ok(e7, 'Am の次に E7 が候補にある');
  assert.ok(e7.reasons.some((r) => r.includes('和声的短音階由来')));
  assert.equal(e7.degreeLabel, 'Ⅴ7');

  const afterE7 = theoryCandidates(Am, prog('E7'));
  assert.ok(afterE7.filter((c) => c.group === '自然')
    .some((c) => formatChord(c.chord) === 'Am'),
    'E7 の次に Am が自然グループにある');
});

test('雰囲気カテゴリの初期ルールが効いている', () => {
  const afterC = prog('C');
  const floating = chordNames(moodCandidates(C, afterC, '浮遊感'));
  assert.ok(floating.some((n) => n.includes('maj7') || n.includes('sus4') || n.includes('add9')));
  const uneasy = chordNames(moodCandidates(C, afterC, '不穏'));
  assert.ok(uneasy.some((n) => n.includes('dim')));
  const grand = chordNames(moodCandidates(C, afterC, '壮大'));
  assert.ok(grand.some((n) => n.startsWith('A♭') || n.startsWith('B♭') || n.startsWith('E♭')));
  // 調外の音を含む色付け (C メジャーの Gmaj7) は出さない
  for (const category of MOOD_CATEGORIES) {
    assert.ok(!chordNames(moodCandidates(C, afterC, category)).includes('Gmaj7'));
  }
  assert.throws(() => moodCandidates(C, afterC, '存在しないカテゴリ'), Error);
});

test('候補生成は決定的 (同じ入力で同じ並び)', () => {
  const a = chordNames(theoryCandidates(C, prog('C', 'Am')));
  const b = chordNames(theoryCandidates(C, prog('C', 'Am')));
  assert.deepEqual(a, b);
});

test('理論候補の説明に機能 (トニック/サブドミナント/ドミナントと代理) が入る', () => {
  const list = theoryCandidates(C, prog('C'), { limit: 30 });
  const byName = new Map(list.map((c) => [formatChord(c.chord), c]));
  assert.equal(byName.get('Am').functionLabel, 'トニック代理');
  assert.equal(byName.get('F').functionLabel, 'サブドミナント');
  assert.equal(byName.get('G').functionLabel, 'ドミナント');
  assert.equal(byName.get('Dm').functionLabel, 'サブドミナント代理');
  assert.equal(byName.get('Bdim').functionLabel, 'ドミナント代理');
  assert.equal(byName.get('D7').functionLabel, 'セカンダリードミナント');
  assert.ok(list.every((c) => c.reasonText.startsWith(c.functionLabel)),
    '理由文の先頭が機能表示');
  // 雰囲気候補には付けない
  assert.ok(moodCandidates(C, prog('C'), '明るい')
    .every((c) => c.functionLabel === null));

  const minor = theoryCandidates(Am, prog('Am'), { limit: 30 });
  const minorByName = new Map(minor.map((c) => [formatChord(c.chord), c]));
  assert.equal(minorByName.get('E7').functionLabel, 'ドミナント');
  assert.equal(minorByName.get('G♯dim').functionLabel, 'ドミナント代理');
  assert.equal(minorByName.get('F').functionLabel, 'サブドミナント代理');
  assert.equal(minorByName.get('Dm').functionLabel, 'サブドミナント');
});

test('借用和音と自然短音階Ⅶの機能表示 (GPTレビュー 2026-12-31)', () => {
  const list = theoryCandidates(C, prog('C'), { limit: 40 });
  const byName = new Map(list.map((c) => [formatChord(c.chord), c]));
  // ♭Ⅵ・♭Ⅶにダイアトニックの機能名を流用しない
  assert.equal(byName.get('A♭').functionLabel, '借用和音');
  assert.equal(byName.get('B♭').functionLabel, '借用和音');
  assert.ok(byName.get('A♭').reasonText.includes('平行調からの借用和音'));

  const minor = theoryCandidates(Am, prog('Am'), { limit: 40 });
  const minorByName = new Map(minor.map((c) => [formatChord(c.chord), c]));
  // 自然短音階のⅦはサブトニック、和声短音階の♯Ⅶdimはドミナント代理
  assert.equal(minorByName.get('G').functionLabel, 'サブトニック');
  assert.equal(minorByName.get('G♯dim').functionLabel, 'ドミナント代理');
});
