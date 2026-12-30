import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChordName, formatChord, degreeLabel, degreeOf } from '../theory.js';
import {
  createState, stateKey, selectCandidate, confirmProvisional, undo,
  clearAll, changeKey, serializeState, deserializeState,
} from '../state.js';

const names = (state) => state.progression.map(formatChord);

test('仮置きの差し替えと確定', () => {
  let s = createState();
  s = selectCandidate(s, parseChordName('C'));
  assert.equal(formatChord(s.provisional), 'C');
  // 別候補タップで仮置きが差し替わる (確定済みには入らない)
  s = selectCandidate(s, parseChordName('Am'));
  assert.equal(formatChord(s.provisional), 'Am');
  assert.deepEqual(names(s), []);
  // 追加ボタンで確定
  s = confirmProvisional(s);
  assert.deepEqual(names(s), ['Am']);
  assert.equal(s.provisional, null);
  // 仮置きが無いときの確定は何もしない
  s = confirmProvisional(s);
  assert.deepEqual(names(s), ['Am']);
});

test('Undo は確定分のみ。仮置きは対象外で残る', () => {
  let s = createState();
  s = confirmProvisional(selectCandidate(s, parseChordName('C')));
  s = confirmProvisional(selectCandidate(s, parseChordName('Am')));
  s = selectCandidate(s, parseChordName('F')); // 仮置き中
  s = undo(s);
  assert.deepEqual(names(s), ['C']); // 確定済みの最後 (Am) だけ消える
  assert.equal(formatChord(s.provisional), 'F'); // 仮置きは残る
  s = undo(s);
  assert.deepEqual(names(s), []);
  s = undo(s); // 空でも壊れない
  assert.deepEqual(names(s), []);
  assert.equal(formatChord(s.provisional), 'F');
});

test('全消去', () => {
  let s = createState();
  s = confirmProvisional(selectCandidate(s, parseChordName('C')));
  s = selectCandidate(s, parseChordName('G'));
  s = clearAll(s);
  assert.deepEqual(names(s), []);
  assert.equal(s.provisional, null);
});

test('キー変更で進行と仮置きが移調し、度数は不変', () => {
  let s = createState({ keyPc: 0, mode: 'major' });
  for (const name of ['C', 'Am', 'F', 'G']) {
    s = confirmProvisional(selectCandidate(s, parseChordName(name)));
  }
  s = selectCandidate(s, parseChordName('Em'));
  const degreesBefore = s.progression.map((c) => degreeLabel(stateKey(s), c));

  s = changeKey(s, 3, 'major'); // C → Eb
  assert.deepEqual(names(s), ['E♭', 'Cm', 'A♭', 'B♭']);
  assert.equal(formatChord(s.provisional), 'Gm');
  assert.deepEqual(
    s.progression.map((c) => degreeLabel(stateKey(s), c)), degreesBefore);

  // 調性切替でも度数 (番号・変化・種類) は保つ。
  // ただしセカンダリードミナント等の機能注記は調の文脈で変わりうる。
  const degreeShapes = s.progression.map((c) => ({ ...degreeOf(stateKey(s), c), quality: c.quality }));
  s = changeKey(s, 3, 'minor');
  assert.deepEqual(
    s.progression.map((c) => ({ ...degreeOf(stateKey(s), c), quality: c.quality })),
    degreeShapes);
});

test('保存データの往復', () => {
  let s = createState({ keyPc: 9, mode: 'minor' });
  s = confirmProvisional(selectCandidate(s, parseChordName('Am')));
  s = selectCandidate(s, parseChordName('E7'));
  const restored = deserializeState(serializeState(s));
  assert.equal(restored.keyPc, 9);
  assert.equal(restored.mode, 'minor');
  assert.deepEqual(names(restored), ['Am']);
  assert.equal(formatChord(restored.provisional), 'E7');
});

test('壊れた保存データは例外を投げる (上書きしないための前提)', () => {
  for (const bad of [
    'not json',
    '{"schema":999}',
    '{"schema":1,"keyPc":99,"mode":"major","progression":[],"provisional":null}',
    '{"schema":1,"keyPc":0,"mode":"dorian","progression":[],"provisional":null}',
    '{"schema":1,"keyPc":0,"mode":"major","progression":[{"root":{"letter":"H","accidental":0},"quality":"maj","bass":null}],"provisional":null}',
    '{"schema":1,"keyPc":0,"mode":"major","progression":[{"root":{"letter":"C","accidental":0},"quality":"maj9","bass":null}],"provisional":null}',
  ]) {
    assert.throws(() => deserializeState(bad), Error, bad);
  }
});
