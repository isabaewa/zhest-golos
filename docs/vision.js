let promise;
export function loadVision() {
  if (!promise) promise = (async () => {
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
    const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
    const create = async (type, options) => {
      try { return await type.createFromOptions(files, options); }
      catch { options.baseOptions.delegate = 'CPU'; return await type.createFromOptions(files, options); }
    };
    const gestureModel = await create(vision.GestureRecognizer, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 });
    try {
      const poseModel = await create(vision.PoseLandmarker, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5, minTrackingConfidence: .5 });
      return { vision, gestureModel, poseModel };
    } catch (failure) { gestureModel.close(); throw failure; }
  })().catch(failure => { promise = null; throw failure; });
  return promise;
}
