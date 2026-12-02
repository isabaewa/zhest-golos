import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { audioPath, ClipPlayer } from '../docs/audio.js';

test('all six results and voice confirmation have actual Kazakh and English files', () => {
  for (const lang of ['kk', 'en']) for (const id of ['A', 'B', 'I', 'L', 'Y', 'ILY', 'voiceOn']) {
    assert.ok(existsSync(new URL('../docs/' + audioPath(lang, id), import.meta.url)));
  }
  assert.equal(audioPath('ru', 'A'), null);
  assert.equal(audioPath('kk', '../unknown'), null);
});

test('language changes and mute cancel pending playback errors', async () => {
  let reject;
  const media = { pause() {}, currentTime: 2, play() { return new Promise((_, r) => { reject = r; }); } };
  const player = new ClipPlayer(media);
  const pending = player.play('old-language.mp3');
  player.stop(); reject({ name: 'NotAllowedError' });
  assert.equal(await pending, 'canceled');
  assert.equal(media.currentTime, 0);
});

test('autoplay blocks and missing files produce actionable errors', async () => {
  const media = { pause() {}, currentTime: 0, async play() { throw { name: 'NotAllowedError' }; } };
  const player = new ClipPlayer(media);
  assert.equal(await player.play('kk.mp3'), 'audioBlocked');
  media.play = async () => { throw { name: 'NotSupportedError' }; };
  assert.equal(await player.play('missing.mp3'), 'voiceError');
});
