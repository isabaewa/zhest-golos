import { COMMANDS, GestureGate, selectCommand } from './recognition.js?v=12';

const $ = id => document.getElementById(id);
const video = $('video'), canvas = $('overlay'), ctx = canvas.getContext('2d');
const gate = new GestureGate();
let model, modelPromise, vision, stream, active = false, busy = false, facing = 'user';
let raf = 0, lastFrame = -1, lastInference = 0, lastTimestamp = 0, generation = 0;
let currentPhrase = '', messages = [];

function showError(message = '') { $('error').textContent = message; $('error').hidden = !message; }
function progress(value) { $('progressFill').style.width = `${value * 100}%`; document.querySelector('[role="progressbar"]').setAttribute('aria-valuenow', Math.round(value * 100)); }

function speak(text) {
  if (!$('sound').checked) return;
  if (!('speechSynthesis' in window)) { $('speechNotice').textContent = 'Озвучивание недоступно в этом браузере. Фраза остаётся на экране.'; return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ru-RU'; utterance.rate = 0.9;
  const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith('ru'));
  if (voice) utterance.voice = voice;
  utterance.onerror = event => { if (!['interrupted', 'canceled'].includes(event.error)) $('speechNotice').textContent = 'Не удалось озвучить. Попробуйте кнопку «Озвучить ещё раз» и проверьте громкость телефона.'; };
  utterance.onstart = () => { $('speechNotice').textContent = ''; };
  speechSynthesis.speak(utterance);
}

function emit(name, source) {
  const command = COMMANDS[name];
  if (!command) return;
  currentPhrase = command.phrase;
  $('messageIcon').textContent = command.emoji; $('message').textContent = currentPhrase;
  $('source').textContent = source; $('repeat').disabled = false;
  document.querySelectorAll('[data-gesture]').forEach(el => el.classList.toggle('active', el.dataset.gesture === name));
  messages.unshift({ ...command, time: new Date(), source }); messages = messages.slice(0, 5);
  renderHistory(); speak(currentPhrase);
}
function renderHistory() {
  $('history').replaceChildren(); $('clear').disabled = messages.length === 0;
  if (!messages.length) { const li = document.createElement('li'); li.className = 'empty-history'; li.textContent = 'Пока сообщений нет'; $('history').append(li); }
  for (const item of messages) {
    const li = document.createElement('li'), icon = document.createElement('span'), phrase = document.createElement('span'), time = document.createElement('time');
    icon.textContent = item.emoji; icon.setAttribute('aria-hidden', 'true'); phrase.textContent = item.phrase;
    time.dateTime = item.time.toISOString(); time.textContent = item.time.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    li.title = item.source; li.append(icon, phrase, time); $('history').append(li);
  }
}

async function loadModel() {
  if (model) return model;
  if (!modelPromise) modelPromise = (async () => {
    // Version pinned so JS and WASM always match. No video frames leave the browser.
    vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs');
    const fileset = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm');
    const options = { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
    try { model = await vision.GestureRecognizer.createFromOptions(fileset, options); }
    catch { options.baseOptions.delegate = 'CPU'; model = await vision.GestureRecognizer.createFromOptions(fileset, options); }
    return model;
  })().catch(error => { modelPromise = null; throw error; });
  return modelPromise;
}

function stopCamera() {
  generation++; active = false; cancelAnimationFrame(raf);
  stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height); gate.reset(); progress(0);
  $('placeholder').hidden = false; $('placeholder').style.display = '';
  $('status').textContent = 'Камера выключена'; $('status').classList.remove('live');
  $('start').textContent = 'Включить камеру'; $('flip').disabled = true;
  $('hint').textContent = 'Готовы, когда вы готовы'; $('confidence').textContent = '';
}

async function startCamera() {
  if (busy) return;
  busy = true; $('start').disabled = true; $('flip').disabled = true; showError();
  const token = ++generation;
  let pendingStream;
  try {
    if (!window.isSecureContext) throw new Error('Откройте сайт по защищённой ссылке HTTPS: браузер разрешает камеру только на защищённых страницах.');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('В этом браузере нет доступа к камере. Откройте ссылку в Chrome или Safari.');
    $('status').textContent = 'Разрешите доступ к камере';
    pendingStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    if (token !== generation) { pendingStream.getTracks().forEach(t => t.stop()); return; }
    stream = pendingStream; video.srcObject = stream;
    await video.play();
    $('status').textContent = 'Загружаем распознавание…';
    $('placeholder').hidden = true; $('placeholder').style.display = 'none';
    const actualFacing = stream.getVideoTracks()[0].getSettings().facingMode;
    $('viewfinder').classList.toggle('mirrored', actualFacing !== 'environment');
    $('cameraTag').textContent = actualFacing === 'environment' ? 'ОСНОВНАЯ КАМЕРА' : actualFacing === 'user' ? 'ПЕРЕДНЯЯ КАМЕРА' : 'ВЕБ-КАМЕРА';
    await loadModel();
    if (token !== generation) return;
    active = true; gate.reset(); lastFrame = -1; lastInference = 0;
    $('status').textContent = 'Распознавание включено'; $('status').classList.add('live');
    $('start').textContent = 'Остановить'; $('flip').disabled = false;
    raf = requestAnimationFrame(tick);
  } catch (error) {
    pendingStream?.getTracks().forEach(t => t.stop());
    if (token !== generation) return;
    stopCamera();
    const errors = { NotAllowedError: 'Доступ к камере запрещён. Разрешите его в настройках браузера для этого сайта и нажмите «Включить камеру».', NotFoundError: 'Камера не найдена. Откройте эту ссылку на телефоне с камерой.', NotReadableError: 'Камера занята другим приложением. Закройте его и попробуйте снова.', OverconstrainedError: 'Не удалось выбрать камеру. Попробуйте другой браузер.' };
    showError(errors[error.name] || (error.message?.startsWith('Откройте') || error.message?.startsWith('В этом') ? error.message : 'Не удалось загрузить распознавание. Проверьте интернет и попробуйте ещё раз. Карточки сообщений доступны без камеры.'));
  } finally { busy = false; $('start').disabled = false; }
}

function tick(now) {
  if (!active) return;
  if (video.readyState >= 2 && video.currentTime !== lastFrame && now - lastInference >= 100) {
    lastFrame = video.currentTime; lastInference = now;
    try {
      lastTimestamp = Math.max(now, lastTimestamp + 1);
      const result = model.recognizeForVideo(video, lastTimestamp);
      drawHands(result.landmarks || []);
      const detected = selectCommand(result), name = detected?.name, score = detected?.score || 0;
      const state = gate.update(name, score, now); progress(state.progress);
      const handCount = result.landmarks?.length || 0;
      $('confidence').textContent = detected ? detected.kind === 'geometry' ? 'Контур пальцев' : detected.kind === 'pair' ? 'Две руки' : `${Math.round(score * 100)}% · 1 рука` : handCount ? `Вижу рук: ${handCount}` : '';
      $('hint').textContent = state.holding ? 'Распознано. Уберите руку для повтора' : detected ? `Удерживайте: «${COMMANDS[name].phrase}»` : result.landmarks?.length === 2 ? 'Покажите две ладони или два кулака' : result.landmarks?.length ? 'Покажите один из десяти жестов ниже' : 'Покажите руку целиком в кадре';
      if (state.confirmed) emit(state.confirmed, 'Распознано камерой');
    } catch { stopCamera(); showError('Распознавание прервалось. Включите камеру снова. Если ошибка повторяется, попробуйте другой браузер.'); return; }
  }
  raf = requestAnimationFrame(tick);
}

function drawHands(hands) {
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#85f3c5'; ctx.fillStyle = '#fff';
  for (const points of hands) {
    for (const edge of vision.GestureRecognizer.HAND_CONNECTIONS) {
      const a = points[edge.start], b = points[edge.end];
      ctx.beginPath(); ctx.moveTo(a.x * canvas.width, a.y * canvas.height); ctx.lineTo(b.x * canvas.width, b.y * canvas.height); ctx.stroke();
    }
    for (const point of points) { ctx.beginPath(); ctx.arc(point.x * canvas.width, point.y * canvas.height, 3.5, 0, Math.PI * 2); ctx.fill(); }
  }
}

$('start').addEventListener('click', () => {
  if (active) stopCamera();
  else { speak('Голос включён'); startCamera(); }
});
$('flip').addEventListener('click', async () => { if (busy || !active) return; stopCamera(); facing = facing === 'user' ? 'environment' : 'user'; await startCamera(); });
$('repeat').addEventListener('click', () => {
  if (!$('sound').checked) { $('speechNotice').textContent = 'Включите переключатель «Голос» для озвучивания.'; return; }
  if (currentPhrase) speak(currentPhrase);
});
$('sound').addEventListener('change', () => {
  if (!$('sound').checked && 'speechSynthesis' in window) speechSynthesis.cancel();
  else if ($('sound').checked) speak('Голос включён');
  $('speechNotice').textContent = '';
});
$('clear').addEventListener('click', () => { messages = []; renderHistory(); });
for (const [name, command] of Object.entries(COMMANDS)) {
  const button = document.createElement('button'); button.className = 'gesture'; button.dataset.gesture = name;
  const icon = document.createElement('span'); icon.className = 'gesture-emoji'; icon.textContent = command.emoji; icon.setAttribute('aria-hidden', 'true');
  const content = document.createElement('span'), title = document.createElement('strong'), pose = document.createElement('small');
  title.textContent = command.phrase; pose.textContent = command.pose; content.append(title, pose);
  const badge = document.createElement('span'); badge.className = 'hand-badge'; badge.textContent = command.hands === 2 ? '2 руки' : '1 рука';
  button.append(icon, content, badge); button.addEventListener('click', () => emit(name, 'Выбрано вручную'));
  $('gestureGrid').append(button);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCamera(); if ('speechSynthesis' in window) speechSynthesis.cancel(); } });
window.addEventListener('pagehide', stopCamera);


