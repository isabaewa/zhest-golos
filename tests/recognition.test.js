import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, GestureGate, isOkayPose, isOpenPalmPose, selectCommand } from '../docs/recognition.js';

test('requires stable gesture; suppresses duplicate speech until released', () => {
  const gate = new GestureGate();
  assert.equal(gate.update('Open_Palm', .95, 0).confirmed, null);
  assert.equal(gate.update('Open_Palm', .95, 900).confirmed, null);
  assert.equal(gate.update('Open_Palm', .95, 1000).confirmed, 'Open_Palm');
  assert.equal(gate.update('Open_Palm', .95, 5000).confirmed, null);
  gate.update(null, 0, 5100); gate.update(null, 0, 5800);
  gate.update('Open_Palm', .95, 5900);
  assert.equal(gate.update('Open_Palm', .95, 6900).confirmed, 'Open_Palm');
});
test('rejects uncertain and unsupported gestures and restarts confirmation on changes', () => {
  const gate = new GestureGate();
  gate.update('Thumb_Up', .95, 0);
  gate.update('Thumb_Down', .95, 800);
  assert.equal(gate.update('Thumb_Down', .95, 1000).confirmed, null);
  assert.equal(gate.update('Thumb_Down', .95, 1800).confirmed, 'Thumb_Down');
  assert.equal(gate.update('Unsupported', .99, 3000).confirmed, null);
  assert.equal(gate.update('Open_Palm', .5, 5000).progress, 0);
});

const modelResult = (...names) => ({
  gestures: names.map(categoryName => [{ categoryName, score: .95 }]),
});

test('two-hand commands take priority; a second unknown hand cannot trigger help or wait', () => {
  assert.equal(selectCommand(modelResult('Open_Palm', 'Open_Palm')).name, 'Two_OpenPalms');
  assert.equal(selectCommand(modelResult('Closed_Fist', 'Closed_Fist')).name, 'Two_ClosedFists');
  assert.equal(selectCommand(modelResult('Open_Palm', 'None')), null);
  assert.equal(selectCommand(modelResult('Open_Palm', 'Closed_Fist')), null);
  const weak = modelResult('Open_Palm', 'Open_Palm'); weak.gestures[1][0].score = .5;
  assert.equal(selectCommand(weak), null);
  assert.equal(selectCommand({}), null);
});

function okayLandmarks() {
  const p = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  p[0] = { x: .5, y: .9, z: 0 };
  p[4] = { x: .35, y: .57, z: 0 };
  p[5] = { x: .35, y: .65, z: 0 };
  p[6] = { x: .32, y: .45, z: 0 };
  p[7] = { x: .30, y: .5, z: 0 };
  p[8] = { x: .35, y: .56, z: 0 };
  for (const [base, x] of [[9, .45], [13, .55], [17, .65]])
    for (let i = 0; i < 4; i++) p[base + i] = { x, y: .65 - .14 * i, z: 0 };
  return p;
}

function openPalmLandmarks() {
  const p = okayLandmarks();
  for (let i = 0; i < 4; i++) p[5 + i] = { x: .35, y: .65 - .14 * i, z: 0 };
  p[4] = { x: .1, y: .52, z: 0 };
  return p;
}

test('two visible open palms work despite weak or unknown canned classifications', () => {
  const p = openPalmLandmarks();
  assert.equal(isOpenPalmPose(p), true);
  assert.equal(isOpenPalmPose(okayLandmarks()), false);
  const result = { landmarks: [p, p], gestures: [[{ categoryName: 'Open_Palm', score: .5 }], [{ categoryName: 'None', score: .9 }]] };
  assert.equal(selectCommand(result).name, 'Two_OpenPalms');
  const mixed = { landmarks: [p, okayLandmarks()], gestures: [[{ categoryName: 'None', score: .9 }], [{ categoryName: 'None', score: .9 }]] };
  assert.equal(selectCommand(mixed), null);
  const oneHand = { landmarks: [p], gestures: [[{ categoryName: 'Open_Palm', score: .9 }]] };
  assert.equal(selectCommand(oneHand).name, 'Open_Palm');
});

test('brief recognition dropout pauses progress without cancelling two-palm confirmation', () => {
  const gate = new GestureGate();
  gate.update('Two_OpenPalms', 1, 0);
  gate.update('Two_OpenPalms', 1, 400);
  assert.equal(gate.update(null, 0, 500).progress, .4);
  gate.update('Two_OpenPalms', 1, 600);
  assert.equal(gate.update('Two_OpenPalms', 1, 1000).confirmed, 'Two_OpenPalms');
  gate.reset();
  gate.update('Two_OpenPalms', 1, 0);
  gate.update(null, 0, 200);
  assert.equal(gate.update('Two_OpenPalms', 1, 1000).progress, 0);
});

test('OK accepts a relaxed outer finger but rejects a ring with a closed hand', () => {
  const p = okayLandmarks();
  assert.equal(isOkayPose(p), true);
  const separated = structuredClone(p); separated[4].x -= .2;
  assert.equal(isOkayPose(separated), false);
  const curled = structuredClone(p); curled[20].y = .8;
  assert.equal(isOkayPose(curled), true);
  curled[16].y = .8;
  assert.equal(isOkayPose(curled), false);
  assert.equal(isOkayPose([]), false);
  const invalid = structuredClone(p); invalid[8].x = NaN;
  assert.equal(isOkayPose(invalid), false);
  assert.equal(selectCommand({ gestures: [[{ categoryName: 'None', score: .8 }]], landmarks: [p] }).name, 'Okay');
});

test('OK geometry works mirrored, rotated and at different scales', () => {
  const p = okayLandmarks();
  for (const scale of [.1, 1, 3]) {
    for (const rotation of [0, Math.PI / 3, Math.PI / 2]) {
      const transformed = p.map(v => ({ x: scale * (v.x * Math.cos(rotation) - v.y * Math.sin(rotation)), y: scale * (v.x * Math.sin(rotation) + v.y * Math.cos(rotation)), z: v.z }));
      assert.equal(isOkayPose(transformed), true);
      assert.equal(isOkayPose(transformed.map(v => ({ ...v, x: -v.x }))), true);
    }
  }
});

test('OK tolerates noisy fingertip depth and a nearly straight index finger', () => {
  const noisy = okayLandmarks(); noisy[4].z = .3;
  assert.equal(isOkayPose(noisy), true);
  const natural = okayLandmarks();
  natural[6] = { x: .35, y: .60, z: 0 };
  natural[7] = { x: .35, y: .58, z: 0 };
  assert.equal(isOkayPose(natural), true);
  assert.equal(isOkayPose(openPalmLandmarks()), false);
  const curled = okayLandmarks();
  for (const base of [9, 13, 17]) curled[base + 3] = { ...curled[base], y: curled[base].y + .03 };
  assert.equal(isOkayPose(curled), false);
});

test('all ten commands can be selected and pass the same stable-hold gate', () => {
  const results = [
    ...['Open_Palm','Thumb_Up','Thumb_Down','Pointing_Up','Closed_Fist','Victory','ILoveYou'].map(name => modelResult(name)),
    modelResult('Closed_Fist', 'Closed_Fist'), modelResult('Open_Palm', 'Open_Palm'),
    { landmarks: [okayLandmarks()] },
  ];
  assert.equal(Object.keys(COMMANDS).length, 10);
  const selected = new Set();
  for (const result of results) {
    const pose = selectCommand(result); assert.ok(pose); selected.add(pose.name);
    const gate = new GestureGate(); gate.update(pose.name, pose.score, 0);
    assert.equal(gate.update(pose.name, pose.score, 1000).confirmed, pose.name);
    assert.equal(gate.update(pose.name, pose.score, 2000).confirmed, null);
  }
  assert.equal(selected.size, 10);
});
test('brief detection loss does not repeat an already confirmed command', () => {
  const gate = new GestureGate();
  gate.update('Thumb_Up', .9, 0); gate.update('Thumb_Up', .9, 1000);
  gate.update(null, 0, 1100);
  assert.equal(gate.update('Thumb_Up', .9, 1400).confirmed, null);
  gate.reset(); gate.update('Thumb_Up', .9, 2000);
  assert.equal(gate.update('Thumb_Up', .9, 3000).confirmed, 'Thumb_Up');
});

test('new question and pause commands need a full hold and permit switching', () => {
  const gate = new GestureGate();
  gate.update('Pointing_Up', .93, 0);
  assert.equal(gate.update('Pointing_Up', .93, 700).confirmed, null);
  assert.equal(gate.update('Pointing_Up', .93, 1000).confirmed, 'Pointing_Up');
  gate.update('Closed_Fist', .96, 1200);
  assert.equal(gate.update('Closed_Fist', .96, 2200).confirmed, 'Closed_Fist');
  assert.equal(gate.update('Closed_Fist', .96, 3300).confirmed, null);
});
