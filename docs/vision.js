let promise, preferCPU = false;
export function resetVision(useCPU = false) {
  preferCPU ||= useCPU;
  const obsolete = promise; promise = null;
  obsolete?.then(({ model }) => { try { model.close(); } catch {} }, () => {});
}
export function loadVision() {
  if (!promise) {
    const pending = (async () => {
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
    const options = { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: preferCPU ? 'CPU' : 'GPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 };
    let model;
    try { model = await vision.GestureRecognizer.createFromOptions(files, options); }
    catch { options.baseOptions.delegate = 'CPU'; model = await vision.GestureRecognizer.createFromOptions(files, options); }
    return { vision, model };
    })();
    promise = pending;
    pending.catch(() => { if (promise === pending) promise = null; });
  }
  return promise;
}
