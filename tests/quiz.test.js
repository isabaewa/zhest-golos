import test from 'node:test';
import assert from 'node:assert/strict';
import { QuizSession, ReleaseGate } from '../docs/quiz.js';
const ids = ['A', 'B', 'I', 'L', 'Y', 'ILY'];

test('a round has five distinct supported signs without changing the source pool', () => {
  const q = new QuizSession(ids, () => .3); q.start();
  assert.equal(q.tasks.length, 5); assert.equal(new Set(q.tasks).size, 5);
  assert.ok(q.tasks.every(id => ids.includes(id)));
  assert.deepEqual(ids, ['A', 'B', 'I', 'L', 'Y', 'ILY']);
  assert.equal(q.phase, 'question');
});
test('only the first confirmed sign counts, with explicit next between tasks', () => {
  const q = new QuizSession(ids); q.start();
  assert.equal(q.next(), false); assert.equal(q.answer('unsupported'), false);
  assert.equal(q.answer(q.target), true); assert.equal(q.score, 1);
  assert.equal(q.answer(q.target), false); assert.equal(q.results.length, 1);
  assert.equal(q.phase, 'feedback'); q.next(); assert.equal(q.phase, 'question');
});
test('mixed answers, hints and skips yield an honest five-question result', () => {
  const q = new QuizSession(ids); q.start();
  q.answer(q.target); q.next();
  q.hint(); q.answer(q.target); q.next();
  q.answer(ids.find(id => id !== q.target)); q.next();
  q.answer(null); q.next();
  q.answer(q.target); q.next();
  assert.equal(q.phase, 'done'); assert.equal(q.score, 3);
  assert.equal(q.hints, 1); assert.equal(q.skipped, 1);
  assert.equal(q.results.length, 5); assert.equal(q.answer(q.target), false);
  assert.equal(q.next(), false);
  q.start(); assert.equal(q.score, 0); assert.equal(q.hints, 0); assert.equal(q.index, 0);
});
test('a new question cannot consume a hand still held from the previous task', () => {
  const release = new ReleaseGate();
  assert.equal(release.update(1, 0), false);
  assert.equal(release.update(0, 100), false);
  assert.equal(release.update(1, 450), false);
  assert.equal(release.update(0, 500), false);
  assert.equal(release.update(0, 899), false);
  assert.equal(release.update(0, 900), true);
  assert.equal(release.update(1, 1000), true);
  release.reset(); assert.equal(release.update(1, 1100), false);
});
