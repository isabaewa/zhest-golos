let promise;
export function loadVision() {
  if (!promise) promise = (async () => {
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
    const options = { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 };
    let model;
    try { model = await vision.GestureRecognizer.createFromOptions(files, options); }
    catch { options.baseOptions.delegate = 'CPU'; model = await vision.GestureRecognizer.createFromOptions(files, options); }
    return { vision, model };
  })().catch(error => { promise = null; throw error; });
  return promise;
}
