export function withDeadline(task, milliseconds, name) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(name), { name })), milliseconds);
  });
  return Promise.race([task, expired]).finally(() => clearTimeout(timer));
}

export function cameraErrorKey(error, stage) {
  const known = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing', NotReadableError: 'occupied', InsecureContext: 'secure', PermissionTimeout: 'permissionTimeout', VideoTimeout: 'videoError', ModelTimeout: 'modelTimeout' };
  return known[error.name] || (stage === 'video' ? 'videoError' : stage === 'model' ? 'loadError' : 'cameraError');
}
