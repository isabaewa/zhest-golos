import { LESSONS, SOURCE, MotionRecognizer, getBodyFrame, handFeature } from './lessons.js?v=20';
import { loadVision } from './vision.js?v=20';
const $ = id => document.getElementById(id);
const video = $('video'), canvas = $('overlay'), context = canvas.getContext('2d');
const recognizer = new MotionRecognizer();
let current = LESSONS[0], animated = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let active = false, busy = false, generation = 0, facing = 'user', stream, raf;
let vision, gestureModel, poseModel, lastFrame = -1, lastInference = 0, lastPoseTime = 0, pose;
let phrase = '';

function error(message = '') { $('error').textContent = message; $('error').hidden = !message; }
function setExample(lesson) {
  current = lesson; $('exampleTitle').textContent = lesson.title; $('exampleTip').textContent = lesson.tip;
  $('example').alt = `Образец International Sign: ${lesson.title}. ${lesson.tip}`;
  $('example').hidden = false; $('imageError').hidden = true;
  $('example').src = animated ? lesson.animation : lesson.poster;
  $('exampleSource').href = SOURCE;
  $('animate').textContent = animated ? 'Остановить образец' : 'Показать движение';
  document.querySelectorAll('[data-lesson]').forEach(button => {
    button.classList.toggle('active', button.dataset.lesson === lesson.id);
    button.setAttribute('aria-pressed', String(button.dataset.lesson === lesson.id));
  });
}

for (const lesson of LESSONS) {
  const button = document.createElement('button'); button.className = 'gesture'; button.dataset.lesson = lesson.id;
  const image = document.createElement('img'); image.src = lesson.poster; image.alt = ''; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
  const name = document.createElement('strong'); name.textContent = lesson.title;
  const label = document.createElement('small'); label.textContent = 'Посмотреть и повторить';
  button.append(image, name, label); button.addEventListener('click', () => { setExample(lesson); $('practice').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); });
  $('gestureGrid').append(button);
}
$('animate').addEventListener('click', () => { animated = !animated; setExample(current); });
$('example').addEventListener('error', () => { $('example').hidden = true; $('imageError').hidden = false; });
setExample(current);

function speak(text) {
  if (!$('sound').checked) return;
  if (!('speechSynthesis' in window)) { $('speechNotice').textContent = 'В этом браузере доступен текст без озвучивания.'; return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text); utterance.lang = 'ru-RU'; utterance.rate = .9;
  const russian = speechSynthesis.getVoices().find(voice => voice.lang.toLowerCase().startsWith('ru'));
  if (russian) utterance.voice = russian;
  utterance.onstart = () => { $('speechNotice').textContent = ''; };
  utterance.onerror = event => { if (!['canceled', 'interrupted'].includes(event.error)) $('speechNotice').textContent = 'Попробуйте «Озвучить ещё раз» и проверьте громкость.'; };
  speechSynthesis.speak(utterance);
}
function showResult(id) {
  const lesson = LESSONS.find(item => item.id === id);
  if (!lesson) return;
  phrase = lesson.title; $('message').textContent = phrase; $('resultSymbol').textContent = '✓';
  $('resultNote').textContent = 'Распознано по положению кисти и движению. Сравните с образцом.';
  $('repeat').disabled = false; setExample(lesson); speak(phrase);
}
$('repeat').addEventListener('click', () => { if ($('sound').checked && phrase) speak(phrase); else $('speechNotice').textContent = 'Включите «Голос», чтобы озвучить фразу.'; });
$('sound').addEventListener('change', () => { $('speechNotice').textContent = ''; if ($('sound').checked) speak('Голос включён'); else if ('speechSynthesis' in window) speechSynthesis.cancel(); });

async function loadModels() {
  ({ vision, gestureModel, poseModel } = await loadVision());
}

function stopCamera() {
  generation++; active = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
  recognizer.reset(); pose = null; context.clearRect(0, 0, canvas.width, canvas.height);
  $('placeholder').hidden = false; $('status').textContent = 'Камера выключена'; $('status').classList.remove('live');
  $('start').textContent = 'Включить камеру'; $('flip').disabled = true;
  $('hint').textContent = 'Посмотрите образец, затем включите камеру.'; $('tracking').textContent = 'Лицо, грудь и рука — в кадре';
}
async function startCamera() {
  if (busy) return;
  busy = true; $('start').disabled = true; error(); const token = ++generation;
  let pending;
  try {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Откройте HTTPS-ссылку в обычном браузере Chrome или Safari.');
    $('status').textContent = 'Разрешите камеру';
    pending = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
    if (token !== generation) { pending.getTracks().forEach(track => track.stop()); return; }
    stream = pending; video.srcObject = stream; await video.play();
    $('placeholder').hidden = true; $('status').textContent = 'Загружаем распознавание…';
    const actual = stream.getVideoTracks()[0].getSettings().facingMode;
    $('viewfinder').classList.toggle('mirrored', actual !== 'environment');
    $('cameraTag').textContent = actual === 'environment' ? 'ОСНОВНАЯ КАМЕРА' : actual === 'user' ? 'ПЕРЕДНЯЯ КАМЕРА' : 'ВЕБ-КАМЕРА';
    await loadModels(); if (token !== generation) return;
    active = true; lastFrame = -1; lastInference = 0; lastPoseTime = 0; recognizer.reset();
    $('status').textContent = 'Распознавание включено'; $('status').classList.add('live'); $('start').textContent = 'Остановить'; $('flip').disabled = false;
    raf = requestAnimationFrame(tick);
  } catch (failure) {
    pending?.getTracks().forEach(track => track.stop()); if (token !== generation) return;
    stopCamera();
    const messages = { NotAllowedError: 'Разрешите камеру в настройках сайта и попробуйте снова.', NotFoundError: 'Камера не найдена. Можно открыть эту ссылку на телефоне.', NotReadableError: 'Камера занята другим приложением. Закройте его и попробуйте снова.' };
    error(messages[failure.name] || (failure.message.startsWith('Откройте') ? failure.message : 'Распознавание не загрузилось. Проверьте интернет и попробуйте снова. Образцы доступны без камеры.'));
  } finally { busy = false; $('start').disabled = false; }
}

function tick(now) {
  if (!active) return;
  if (video.readyState >= 2 && lastFrame !== video.currentTime && now - lastInference >= 110) {
    lastFrame = video.currentTime; lastInference = now;
    try {
      if (!pose || now - lastPoseTime >= 210) { pose = poseModel.detectForVideo(video, now).landmarks?.[0]; lastPoseTime = now; }
      const hands = gestureModel.recognizeForVideo(video, now);
      draw(hands.landmarks || []);
      const body = getBodyFrame(pose), count = hands.landmarks?.length || 0;
      $('tracking').textContent = !body ? 'Нужны лицо и плечи в кадре' : count ? `Вижу рук: ${count}` : 'Покажите рабочую руку';
      let found = null, feature = null;
      for (let i = 0; i < count; i++) {
        const sample = handFeature(hands.landmarks[i], hands.gestures?.[i]?.[0], pose, now);
        const id = recognizer.update(sample, hands.handedness?.[i]?.[0]?.categoryName || String(i));
        feature ||= sample; if (id) { found = id; break; }
      }
      if (found) { showResult(found); $('hint').textContent = 'Жест распознан. Опустите руку перед следующей попыткой.'; }
      else if (now - recognizer.lastResult >= 1800) $('hint').textContent = !body ? 'Отойдите немного: в кадре должны быть лицо, плечи и грудь.' : !feature ? 'Покажите руку и повторите всё движение из образца.' : feature.nearForehead || feature.nearMouth ? 'Продолжайте движение кистью вперёд от лица.' : feature.nearChest ? 'Для «Пожалуйста» или «Извините» выполните круговое движение на груди.' : 'Начните жест у лица или груди, как в образце.';
    } catch { stopCamera(); error('Распознавание прервалось. Включите камеру снова или попробуйте другой браузер.'); return; }
  }
  raf = requestAnimationFrame(tick);
}
function draw(hands) {
  canvas.width = video.videoWidth; canvas.height = video.videoHeight; context.lineWidth = 2.5; context.strokeStyle = '#89edbc'; context.fillStyle = '#fff';
  for (const points of hands) {
    for (const { start, end } of vision.GestureRecognizer.HAND_CONNECTIONS) { context.beginPath(); context.moveTo(points[start].x * canvas.width, points[start].y * canvas.height); context.lineTo(points[end].x * canvas.width, points[end].y * canvas.height); context.stroke(); }
    for (const point of points) { context.beginPath(); context.arc(point.x * canvas.width, point.y * canvas.height, 3, 0, Math.PI * 2); context.fill(); }
  }
}
$('start').addEventListener('click', () => { if (active) stopCamera(); else { speak('Голос включён'); startCamera(); } });
$('flip').addEventListener('click', () => { if (busy || !active) return; stopCamera(); facing = facing === 'user' ? 'environment' : 'user'; startCamera(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCamera(); if ('speechSynthesis' in window) speechSynthesis.cancel(); } });
window.addEventListener('pagehide', stopCamera);

