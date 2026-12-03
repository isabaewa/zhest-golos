import test from 'node:test';
import assert from 'node:assert/strict';
import { withDeadline, cameraErrorKey } from '../docs/camera.js';

test('permission, video and model errors give different recovery messages', () => {
  assert.equal(cameraErrorKey({ name: 'NotAllowedError' }, 'permission'), 'denied');
  assert.equal(cameraErrorKey({ name: 'ModelTimeout' }, 'model'), 'modelTimeout');
  assert.equal(cameraErrorKey({ name: 'PermissionTimeout' }, 'permission'), 'permissionTimeout');
  assert.equal(cameraErrorKey({ name: 'UnknownError' }, 'video'), 'videoError');
  assert.equal(cameraErrorKey({ name: 'UnknownError' }, 'model'), 'loadError');
});
test('a hung startup stage times out while successful and rejected stages keep their result', async () => {
  assert.equal(await withDeadline(Promise.resolve('ready'), 100, 'ModelTimeout'), 'ready');
  await assert.rejects(withDeadline(new Promise(() => {}), 5, 'ModelTimeout'), { name: 'ModelTimeout' });
  await assert.rejects(withDeadline(Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })), 100, 'PermissionTimeout'), { name: 'NotAllowedError' });
});
