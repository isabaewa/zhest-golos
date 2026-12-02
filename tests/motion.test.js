import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionRecognizer, isCircle, getBodyFrame, handFeature, LESSONS } from '../docs/lessons.js';

const sample = (time, overrides = {}) => ({ time, shape: 'open', point: { x: 0, y: 0 }, tips: { x: 0, y: -.6 }, size: .2, depth: 0, nearForehead: false, nearMouth: false, nearChest: false, ...overrides });
const circle = (shape = 'open', y = .35) => Array.from({ length: 20 }, (_, i) => sample(i * 80, { shape, nearChest: true, point: { x: .2 * Math.cos(i / 19 * Math.PI * 2), y: y + .2 * Math.sin(i / 19 * Math.PI * 2) } }));

test('circle requires duration, size and a coherent turn; rejects static and straight motion', () => {
  assert.equal(isCircle(circle()), true);
  assert.equal(isCircle(circle().map(s => ({ ...s, point: { x: 0, y: 0 } }))), false);
  assert.equal(isCircle(circle().map((s, i) => ({ ...s, point: { x: i * .02, y: .1 } }))), false);
  assert.equal(isCircle(circle().map(s => ({ ...s, time: s.time / 10 }))), false);
});
test('open-palm chest circle means please; closed-fist circle means sorry', () => {
  for (const [shape, expected] of [['open', 'please'], ['fist', 'sorry']]) {
    const recognizer = new MotionRecognizer(), results = circle(shape).map(s => recognizer.update(s)).filter(Boolean);
    assert.deepEqual(results, [expected]);
  }
});
test('a circle away from the chest or a static chest pose is not a sign', () => {
  const recognizer = new MotionRecognizer();
  assert.equal(circle().some(s => recognizer.update({ ...s, nearChest: false })), false);
  recognizer.reset();
  assert.equal(circle().some(s => recognizer.update({ ...s, point: { x: 0, y: .3 } })), false);
});
test('hello and thanks require correct starting area AND subsequent movement', () => {
  for (const [field, expected] of [['nearForehead', 'hello'], ['nearMouth', 'thanks']]) {
    const recognizer = new MotionRecognizer();
    assert.equal(recognizer.update(sample(0, { [field]: true })), null);
    assert.equal(recognizer.update(sample(100, { [field]: true })), null);
    assert.equal(recognizer.update(sample(300, { tips: { x: .4, y: -.2 } })), expected);
    assert.equal(recognizer.update(sample(400, { [field]: true })), null);
  }
});
test('forward depth movement can confirm a sign even with little sideways motion', () => {
  const recognizer = new MotionRecognizer();
  recognizer.update(sample(0, { nearMouth: true }));
  assert.equal(recognizer.update(sample(300, { depth: -.4 })), 'thanks');
});
test('hand shape changes, long gaps, and different hands do not complete another hand sign', () => {
  const recognizer = new MotionRecognizer();
  recognizer.update(sample(0, { nearForehead: true }), 'left');
  assert.equal(recognizer.update(sample(300, { tips: { x: .5, y: 0 } }), 'right'), null);
  assert.equal(recognizer.update(sample(1900, { tips: { x: .5, y: 0 } }), 'left'), null);
  recognizer.reset(); recognizer.update(sample(0, { nearMouth: true }));
  assert.equal(recognizer.update(sample(600, { tips: { x: .5, y: 0 } })), null);
  recognizer.reset(); recognizer.update(sample(0, { nearMouth: true }));
  assert.equal(recognizer.update(sample(300, { shape: 'fist', tips: { x: .5, y: 0 } })), null);
});
test('body frame needs visible face and shoulders; feature remains relative to torso', () => {
  assert.equal(getBodyFrame(null), null);
  const pose = Array.from({ length: 33 }, () => ({ x: .5, y: .3, z: 0, visibility: .9 }));
  pose[11] = { x: .3, y: .5 }; pose[12] = { x: .7, y: .5 };
  assert.ok(getBodyFrame(pose));
  const hand = Array.from({ length: 21 }, () => ({ x: .5, y: .55, z: 0 }));
  const feature = handFeature(hand, { categoryName: 'Closed_Fist', score: .9 }, pose, 10);
  assert.equal(feature.shape, 'fist'); assert.ok(feature.nearChest);
  pose[0].visibility = .1; assert.equal(getBodyFrame(pose), null);
});
test('all four lessons point to distinct official International Sign examples', () => {
  assert.equal(LESSONS.length, 4); assert.equal(new Set(LESSONS.map(s => s.id)).size, 4);
  for (const lesson of LESSONS) { assert.match(lesson.animation, /sports-tokyo-info\.metro\.tokyo\.lg\.jp\/.*-2in\.gif$/); }
});
