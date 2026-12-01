import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureGate } from '../docs/recognition.js';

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
  assert.equal(gate.update('Victory', .99, 3000).confirmed, null);
  assert.equal(gate.update('Open_Palm', .5, 5000).progress, 0);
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
