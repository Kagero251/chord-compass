import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keyFromPc, formatKey, diatonicChords, harmonicMinorChords, formatChord,
  chordTones, formatPitch, degreeLabel, degreeOf, chordFromDegree,
  transposeProgression, transposeChordBySemitones, parseChordName,
  pitchClass, chordToMidi, isBorrowed, secondaryDominantTarget,
} from '../theory.js';

const names = (list) => list.map((e) => formatChord(e.chord));

test('12キー全部のダイアトニック綴り (メジャー)', () => {
  const expected = {
    C: 'C Dm Em F G Am Bdim',
    'D♭': 'D♭ E♭m Fm G♭ A♭ B♭m Cdim',
    D: 'D Em F♯m G A Bm C♯dim',
    'E♭': 'E♭ Fm Gm A♭ B♭ Cm Ddim',
    E: 'E F♯m G♯m A B C♯m D♯dim',
    F: 'F Gm Am B♭ C Dm Edim',
    'F♯': 'F♯ G♯m A♯m B C♯ D♯m E♯dim',
    G: 'G Am Bm C D Em F♯dim',
    'A♭': 'A♭ B♭m Cm D♭ E♭ Fm Gdim',
    A: 'A Bm C♯m D E F♯m G♯dim',
    'B♭': 'B♭ Cm Dm E♭ F Gm Adim',
    B: 'B C♯m D♯m E F♯ G♯m A♯dim',
  };
  for (let pc = 0; pc < 12; pc++) {
    const key = keyFromPc(pc, 'major');
    assert.equal(names(diatonicChords(key)).join(' '), expected[formatKey(key)],
      `${formatKey(key)} メジャー`);
  }
});

test('12キー全部のダイアトニック綴り (マイナー、自然短音階)', () => {
  const expected = {
    Cm: 'Cm Ddim E♭ Fm Gm A♭ B♭',
    'C♯m': 'C♯m D♯dim E F♯m G♯m A B',
    Dm: 'Dm Edim F Gm Am B♭ C',
    'E♭m': 'E♭m Fdim G♭ A♭m B♭m C♭ D♭',
    Em: 'Em F♯dim G Am Bm C D',
    Fm: 'Fm Gdim A♭ B♭m Cm D♭ E♭',
    'F♯m': 'F♯m G♯dim A Bm C♯m D E',
    Gm: 'Gm Adim B♭ Cm Dm E♭ F',
    'G♯m': 'G♯m A♯dim B C♯m D♯m E F♯',
    Am: 'Am Bdim C Dm Em F G',
    'B♭m': 'B♭m Cdim D♭ E♭m Fm G♭ A♭',
    Bm: 'Bm C♯dim D Em F♯m G A',
  };
  for (let pc = 0; pc < 12; pc++) {
    const key = keyFromPc(pc, 'minor');
    assert.equal(names(diatonicChords(key)).join(' '), expected[formatKey(key)],
      `${formatKey(key)} マイナー`);
  }
});

test('ダイアトニック四和音の綴り (代表キー)', () => {
  assert.equal(names(diatonicChords(keyFromPc(0, 'major'), { sevenths: true })).join(' '),
    'Cmaj7 Dm7 Em7 Fmaj7 G7 Am7 Bm7♭5');
  assert.equal(names(diatonicChords(keyFromPc(6, 'major'), { sevenths: true })).join(' '),
    'F♯maj7 G♯m7 A♯m7 Bmaj7 C♯7 D♯m7 E♯m7♭5');
  assert.equal(names(diatonicChords(keyFromPc(9, 'minor'), { sevenths: true })).join(' '),
    'Am7 Bm7♭5 Cmaj7 Dm7 Em7 Fmaj7 G7');
});

test('マイナーの和声短音階由来コードと度数表記規則', () => {
  const Am = keyFromPc(9, 'minor');
  const harmonic = harmonicMinorChords(Am);
  assert.deepEqual(names(harmonic), ['E', 'E7', 'G♯dim', 'G♯dim7']);
  assert.ok(harmonic.every((e) => e.origin === 'harmonic-minor'));
  // 度数表記は自然短音階基準、由来は origin で分ける (GPT確認点)
  assert.equal(degreeLabel(Am, parseChordName('E7')), 'Ⅴ7');
  assert.equal(degreeLabel(Am, parseChordName('G#dim')), '♯Ⅶdim');
  assert.equal(degreeLabel(Am, parseChordName('Em')), 'Ⅴm');
  assert.equal(degreeLabel(Am, parseChordName('G')), 'Ⅶ');

  const Dm = keyFromPc(2, 'minor');
  assert.deepEqual(names(harmonicMinorChords(Dm)), ['A', 'A7', 'C♯dim', 'C♯dim7']);
  assert.equal(degreeLabel(Dm, parseChordName('A7')), 'Ⅴ7');
  assert.equal(degreeLabel(Dm, parseChordName('C#dim')), '♯Ⅶdim');

  // メジャーキーでは和声短音階コードは無い
  assert.deepEqual(harmonicMinorChords(keyFromPc(0, 'major')), []);
});

test('コード構成音の綴り', () => {
  const tones = (s) => chordTones(parseChordName(s)).map(formatPitch);
  assert.deepEqual(tones('Bbm7'), ['B♭', 'D♭', 'F', 'A♭']);
  assert.deepEqual(tones('F#m7b5'), ['F♯', 'A', 'C', 'E']);
  assert.deepEqual(tones('Cmaj7'), ['C', 'E', 'G', 'B']);
  assert.deepEqual(tones('E#dim'), ['E♯', 'G♯', 'B']);
  assert.deepEqual(tones('Gsus4'), ['G', 'C', 'D']);
  assert.deepEqual(tones('Cadd9'), ['C', 'E', 'G', 'D']);
  assert.deepEqual(tones('Ab'), ['A♭', 'C', 'E♭']);
});

test('度数表記はポップス式で統一', () => {
  const C = keyFromPc(0, 'major');
  assert.equal(degreeLabel(C, parseChordName('C')), 'Ⅰ');
  assert.equal(degreeLabel(C, parseChordName('Am')), 'Ⅵm');
  assert.equal(degreeLabel(C, parseChordName('G7')), 'Ⅴ7');
  assert.equal(degreeLabel(C, parseChordName('Bdim')), 'Ⅶdim');
  assert.equal(degreeLabel(C, parseChordName('Dm7')), 'Ⅱm7');
});

test('借用和音とセカンダリードミナントの表示', () => {
  const C = keyFromPc(0, 'major');
  assert.equal(degreeLabel(C, parseChordName('Ab')), '♭Ⅵ');
  assert.equal(degreeLabel(C, parseChordName('Bb')), '♭Ⅶ');
  assert.equal(degreeLabel(C, parseChordName('Eb')), '♭Ⅲ');
  assert.equal(degreeLabel(C, parseChordName('Fm')), 'Ⅳm');
  assert.ok(isBorrowed(C, parseChordName('Ab')));
  assert.ok(isBorrowed(C, parseChordName('Fm')));
  assert.ok(!isBorrowed(C, parseChordName('F')));

  assert.equal(degreeLabel(C, parseChordName('D7')), 'Ⅱ7（V/Ⅴ）');
  assert.equal(degreeLabel(C, parseChordName('E7')), 'Ⅲ7（V/Ⅵm）');
  assert.equal(degreeLabel(C, parseChordName('A7')), 'Ⅵ7（V/Ⅱm）');
  assert.equal(secondaryDominantTarget(C, parseChordName('G7')), null); // 主ドミナント
  assert.ok(!isBorrowed(C, parseChordName('D7')));
});

test('度数変換の往復 (全キー・全度数・変化あり)', () => {
  for (const mode of ['major', 'minor']) {
    for (let pc = 0; pc < 12; pc++) {
      const key = keyFromPc(pc, mode);
      for (let degree = 1; degree <= 7; degree++) {
        for (const alteration of [-1, 0, 1]) {
          for (const quality of ['maj', 'm', 'dim', '7']) {
            const c = chordFromDegree(key, degree, alteration, quality);
            const back = degreeOf(key, c);
            assert.equal(back.degree, degree,
              `${formatKey(key)} ${formatChord(c)} の度数`);
            assert.equal(back.alteration, alteration,
              `${formatKey(key)} ${formatChord(c)} の変化`);
            assert.equal(c.quality, quality);
          }
        }
      }
    }
  }
});

test('移調: 度数不変と綴り (C-Am-F-G → Eb-Cm-Ab-Bb)', () => {
  const C = keyFromPc(0, 'major');
  const Eb = keyFromPc(3, 'major');
  const progression = ['C', 'Am', 'F', 'G'].map(parseChordName);
  const moved = transposeProgression(progression, C, Eb);
  assert.deepEqual(moved.map(formatChord), ['E♭', 'Cm', 'A♭', 'B♭']);
  assert.deepEqual(
    moved.map((c) => degreeLabel(Eb, c)),
    progression.map((c) => degreeLabel(C, c)));

  // 借用和音・セカンダリードミナントも度数を保つ
  const withColor = ['C', 'Ab', 'D7', 'G7'].map(parseChordName);
  const movedColor = transposeProgression(withColor, C, keyFromPc(2, 'major'));
  assert.deepEqual(movedColor.map(formatChord), ['D', 'B♭', 'E7', 'A7']);
});

test('移調: 音高が戻ることと綴りが戻ることを分けて検証 (GPT確認点)', () => {
  const db = parseChordName('Db');
  // 12半音移調では音高は必ず戻る
  const up12 = transposeChordBySemitones(db, 12, 'flat');
  assert.equal(pitchClass(up12.root), pitchClass(db.root));
  // flat 綴りで書き直せば綴りも戻る
  assert.equal(formatChord(up12), 'D♭');
  // sharp 綴りで書き直すと音高は同じでも綴りは変わる
  const respelled = transposeChordBySemitones(db, 12, 'sharp');
  assert.equal(pitchClass(respelled.root), pitchClass(db.root));
  assert.equal(formatChord(respelled), 'C♯');

  // キー間移調の往復では綴りまで戻る
  const C = keyFromPc(0, 'major');
  const Fs = keyFromPc(6, 'major');
  const progression = ['C', 'Am', 'F', 'G7'].map(parseChordName);
  const roundTrip = transposeProgression(
    transposeProgression(progression, C, Fs), Fs, C);
  assert.deepEqual(roundTrip.map(formatChord), progression.map(formatChord));
});

test('パーサ正常系', () => {
  const cases = {
    C: 'C', Am: 'Am', Fmaj7: 'Fmaj7', Bb: 'B♭', 'F#m7b5': 'F♯m7♭5',
    'C/E': 'C/E', G7: 'G7', Bdim: 'Bdim', 'E#dim': 'E♯dim',
    'Dbm7': 'D♭m7', Csus4: 'Csus4', Cadd9: 'Cadd9', 'A7': 'A7',
    'C/C': 'C', // ルートと同じベースは正規化
  };
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(formatChord(parseChordName(input)), expected, input);
  }
  const slash = parseChordName('C/E');
  assert.equal(formatPitch(slash.bass), 'E');
});

test('パーサ異常系は拒否する', () => {
  for (const bad of ['', ' ', 'H', 'c', 'Cmaj9', 'Cxyz', '7C', 'C/', 'C/H', 'Am7x', '♯C']) {
    assert.throws(() => parseChordName(bad), Error, JSON.stringify(bad));
  }
});

test('MIDIボイシング', () => {
  assert.deepEqual(chordToMidi(parseChordName('C')), [48, 60, 64, 67]);
  assert.deepEqual(chordToMidi(parseChordName('Am')), [45, 57, 60, 64]);
  const slash = chordToMidi(parseChordName('C/E'));
  assert.equal(slash[0] % 12, 4); // ベースは E
  for (let pc = 0; pc < 12; pc++) {
    for (const e of diatonicChords(keyFromPc(pc, 'major'), { sevenths: true })) {
      const midi = chordToMidi(e.chord);
      assert.ok(midi.every((n) => n >= 40 && n <= 84), formatChord(e.chord));
      assert.equal(new Set(midi).size, midi.length, '重複なし');
    }
  }
});
