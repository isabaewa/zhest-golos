import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGNS, HoldGate, classifyHand, selectSign } from '../docs/alphabet.js';
import { TEXT, translate, label } from '../docs/i18n.js';

function hand(id) {
  const p = Array.from({ length: 21 }, () => ({ x: .5, y: .9, z: 0 }));
  const patterns = { A: '0000', B: '1111', I: '0001', L: '1000', Y: '0001', ILY: '1001', palm: '1111', V: '1100', S: '0000' };
  const extended = patterns[id];
  for (const [i, base] of [5, 9, 13, 17].entries()) {
    const x = .35 + i * .1; p[base] = { x, y: .65, z: 0 };
    p[base + 1] = { x, y: extended[i] === '1' ? .51 : .55, z: 0 };
    p[base + 2] = { x, y: extended[i] === '1' ? .37 : .62, z: 0 };
    p[base + 3] = { x, y: extended[i] === '1' ? .23 : .7, z: 0 };
  }
  p[1] = { x: .3, y: .8, z: 0 }; p[2] = { x: .22, y: .7, z: 0 }; p[3] = { x: .2, y: .62, z: 0 };
  p[4] = ['L', 'Y', 'ILY', 'palm'].includes(id) ? { x: .04, y: .58, z: 0 } : id === 'A' ? { x: .30, y: .55, z: 0 } : { x: .53, y: .68, z: 0 };
  return p;
}

test('all six signs have distinct shapes; I/Y and L/ILY are separated by thumb or index', () => {
  for (const id of ['A','B','I','L','Y','ILY']) assert.equal(classifyHand(hand(id)), id);
  assert.equal(SIGNS.length, 6);
});
test('open palm, V and S fist are not taught as another letter', () => {
  for (const id of ['palm','V','S']) assert.equal(classifyHand(hand(id)), null);
  assert.equal(classifyHand([]), null);
  const invalid = hand('B'); invalid[8].x = NaN; assert.equal(classifyHand(invalid), null);
});
test('classification survives left/right reflection and distance changes', () => {
  for (const id of ['A','B','I','L','Y','ILY']) {
    for (const scale of [.2, 1, 2]) assert.equal(classifyHand(hand(id).map(p => ({ x: -p.x * scale, y: p.y * scale, z: p.z }))), id);
  }
});
test('one hand is required and the model ILY result is accepted', () => {
  assert.equal(selectSign({ landmarks: [hand('A'), hand('B')] }), null);
  assert.equal(selectSign({ landmarks: [] }), null);
  assert.equal(selectSign({ landmarks: [hand('ILY')], gestures: [[{ categoryName: 'ILoveYou', score: .9 }]] }), 'ILY');
});
test('hold confirmation needs time, suppresses duplicate speech and allows re-entry', () => {
  const gate = new HoldGate();
  assert.equal(gate.update('A', 0).confirmed, null);
  assert.equal(gate.update('A', 500).confirmed, null);
  assert.equal(gate.update('A', 900).confirmed, 'A');
  assert.equal(gate.update('A', 1200).confirmed, null);
  gate.update(null, 1300); gate.update(null, 2000);
  gate.update('A', 2100); assert.equal(gate.update('A', 3000).confirmed, 'A');
});
test('brief missing detection is tolerated but changing letters restarts the hold', () => {
  const gate = new HoldGate(); gate.update('I', 0); gate.update('I', 400);
  assert.ok(gate.update(null, 500).progress > 0);
  gate.update('I', 550); assert.equal(gate.update('I', 900).confirmed, 'I');
  gate.reset(); gate.update('I', 0); gate.update('Y', 700);
  assert.equal(gate.update('Y', 900).confirmed, null);
  assert.equal(gate.update('Y', 1600).confirmed, 'Y');
});
test('all three languages have every UI key and localize results and hints without placeholders', () => {
  assert.deepEqual(Object.keys(TEXT.kk).sort(), Object.keys(TEXT.ru).sort());
  assert.deepEqual(Object.keys(TEXT.kk).sort(), Object.keys(TEXT.en).sort());
  for (const lang of ['kk','ru','en']) {
    for (const [key, value] of Object.entries(TEXT[lang])) assert.ok(value.length > 0, key);
    for (const sign of SIGNS) { assert.ok(label(lang, sign.id)); assert.ok(sign[lang]); }
    assert.equal(translate(lang, 'hold', { label: 'L' }).includes('{'), false);
  }
  assert.equal(label('kk', 'ILY'), 'Мен сені жақсы көремін');
  assert.equal(label('ru', 'ILY'), 'Я тебя люблю');
  assert.equal(label('kk', 'L'), 'L әрпі');
});
