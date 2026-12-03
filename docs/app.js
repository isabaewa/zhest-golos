import { SIGNS, SOURCE, selectSign, HoldGate } from './alphabet.js?v=31';
import { translate, label } from './i18n.js?v=46';
import { withDeadline, cameraErrorKey } from './camera.js?v=46';
import { QuizSession, ReleaseGate, cameraFeedback } from './quiz.js?v=43';
import { ClipPlayer, audioPath } from './audio.js?v=31';
import { loadVision, resetVision } from './vision.js?v=46';
const $ = id => document.getElementById(id), gate = new HoldGate();
const video = $('video'), canvas = $('overlay'), context = canvas.getContext('2d');
let lang = 'kk', selected = 'A', resultId = null, statusKey = 'off', hintKey = 'ready', hintVars = {}, errorKey = null, speechKey = null, cameraKey = 'cameraTag', trackingKey = 'framing';
let active = false, busy = false, generation = 0, facing = 'user', stream, raf, vision, model, lastFrame = -1, lastTime = 0, timestamp = 0;
let cameraExplained = false, pendingCameraAction = null, noHandSince = null, lastVideoAt = 0;
try { const saved = localStorage.getItem('zhest-language'); if (['kk', 'ru', 'en'].includes(saved)) lang = saved; } catch {}
const t = (key, vars) => translate(lang, key, vars);
const clip = new ClipPlayer($('speechAudio'));
const quiz = new QuizSession(SIGNS.map(sign => sign.id)), release = new ReleaseGate();
let mode = 'learn';
function stopSpeech() { clip.stop(); if ('speechSynthesis' in window) speechSynthesis.cancel(); }

function picture(sign) {
  if (sign.image) { const image = document.createElement('img'); image.src = sign.image; image.alt = ''; return image; }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', sign.rect.join(' ')); svg.setAttribute('aria-hidden', 'true'); svg.style.aspectRatio = `${sign.rect[2]} / ${sign.rect[3]}`;
  const image = document.createElementNS(ns, 'image'); image.setAttribute('href', 'assets/asl-chart.jpg'); image.setAttribute('width', '1280'); image.setAttribute('height', '1024'); svg.append(image);
  // Hide a fragment of the neighbouring U caption; the Y hand itself is unchanged.
  if (sign.id === 'Y') { const cover = document.createElementNS(ns, 'rect'); cover.setAttribute('x', '559'); cover.setAttribute('y', '798'); cover.setAttribute('width', '24'); cover.setAttribute('height', '35'); cover.setAttribute('fill', 'white'); svg.append(cover); }
  return svg;
}
function renderExample() {
  const sign = SIGNS.find(s => s.id === selected);
  $('exampleStage').replaceChildren(picture(sign)); $('exampleTitle').textContent = label(lang, sign.id); $('exampleToken').textContent = sign.id;
  $('exampleTip').textContent = sign[lang]; $('exampleSource').href = SOURCE;
  document.querySelectorAll('[data-sign]').forEach(button => { const chosen = button.dataset.sign === selected; button.classList.toggle('active', chosen); button.setAttribute('aria-pressed', String(chosen)); });
}
function renderCards() {
  $('gestureGrid').replaceChildren();
  for (const sign of SIGNS) {
    const button = document.createElement('button'); button.className = 'gesture'; button.dataset.sign = sign.id;
    const stage = document.createElement('span'); stage.className = 'card-stage'; stage.append(picture(sign));
    const title = document.createElement('strong'); title.textContent = label(lang, sign.id);
    const badge = document.createElement('small'); badge.textContent = t(sign.id === 'ILY' ? 'loveBadge' : 'letterBadge');
    const action = document.createElement('span'); action.className = 'card-action'; action.textContent = t('select');
    button.append(stage, title, badge, action);
    button.addEventListener('click', () => { selected = sign.id; renderExample(); $('practice').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); });
    $('gestureGrid').append(button);
  }
}
function renderState() {
  $('status').textContent = t(statusKey); $('status').classList.toggle('live', active);
  const hidePrediction = mode === 'quiz' && quiz.phase === 'question' && ['hold', 'held'].includes(hintKey);
  $('hint').textContent = hidePrediction ? t('step3') : t(hintKey, hintKey === 'hold' ? { label: label(lang, hintVars.id) } : hintVars);
  $('start').textContent = t(active ? 'stop' : busy ? 'starting' : errorKey ? 'retryCamera' : 'start'); $('start').disabled = busy; $('cancelStart').hidden = !busy;
  $('flip').textContent = '↻ ' + t('flip'); $('flip').setAttribute('aria-label', t('flipLabel'));
  $('cameraTag').textContent = t(cameraKey); $('tracking').textContent = t(trackingKey);
  $('error').textContent = errorKey ? t(errorKey) : ''; $('error').hidden = !errorKey;
  $('speechNotice').textContent = speechKey ? t(speechKey) : '';
  $('message').textContent = resultId ? label(lang, resultId) : t('empty'); $('resultNote').textContent = t(resultId ? 'recognized' : 'resultHelp');
  renderCameraFeedback();
}
function renderCameraFeedback() {
  const feedback = cameraFeedback(mode, quiz.phase, resultId, quiz.results.at(-1));
  const put = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  $('cameraResult').hidden = !feedback;
  $('viewfinder').classList.toggle('has-result', Boolean(feedback));
  $('cameraTag').hidden = Boolean(feedback);
  $('cameraAnswerActions').hidden = !feedback;
  $('quizNext').hidden = mode !== 'quiz' || quiz.phase !== 'feedback';
  $('cameraRepeat').hidden = !feedback?.actual;
  $('cameraRepeat').disabled = !feedback?.actual;
  if (!feedback) return;
  $('cameraResult').dataset.kind = feedback.kind;
  const correct = feedback.kind === 'correct', wrong = feedback.kind === 'wrong', skipped = feedback.kind === 'skipped';
  put('cameraResultIcon', correct || feedback.kind === 'recognized' ? '✓' : skipped ? '–' : '↻');
  put('cameraResultTitle', t(correct ? 'overlayCorrect' : wrong ? 'overlayWrong' : skipped ? 'overlaySkipped' : 'recognized'));
  put('cameraResultValue', label(lang, feedback.target || feedback.actual));
  put('cameraResultDetail', wrong ? t('overlayActual', { label: label(lang, feedback.actual) }) : '');
}
function renderQuiz() {
  const testing = mode === 'quiz', question = quiz.phase === 'question', feedback = quiz.phase === 'feedback', done = quiz.phase === 'done';
  $('modeGroup').setAttribute('aria-label', t('modeLabel'));
  $('learnMode').setAttribute('aria-pressed', String(!testing)); $('quizMode').setAttribute('aria-pressed', String(testing));
  $('quizPanel').hidden = !testing; $('gestures').hidden = testing; $('learnInstructions').hidden = testing;
  document.querySelector('.workspace').hidden = testing && done;
  $('quizCameraPrompt').hidden = !(testing && question);
  $('quizCameraPrompt').textContent = question ? t('quizPrompt', { label: label(lang, quiz.target) }) : '';
  $('exampleCard').hidden = testing && !(feedback || (question && quiz.hinted));
  $('quizIntro').hidden = question || feedback || done;
  $('quizQuestion').hidden = !(question || feedback); $('quizSummary').hidden = !done;
  $('quizEndActions').hidden = question || feedback;
  $('quizBegin').textContent = t(done ? 'quizAgain' : 'quizBegin');
  if (question || feedback) {
    $('quizCounter').textContent = t('quizCounter', { current: quiz.index + 1, total: quiz.tasks.length });
    $('quizPrompt').textContent = t('quizPrompt', { label: label(lang, quiz.target) });
    $('quizHint').textContent = t(quiz.hinted ? 'quizHintShown' : 'quizHint'); $('quizHint').disabled = !question || quiz.hinted;
    $('quizSkip').disabled = !question; $('quizNext').hidden = !feedback;
    $('quizHint').parentElement.hidden = feedback;
    $('quizQuestion').querySelector('.quiz-rule').hidden = feedback;
    $('quizNext').textContent = t(quiz.index === quiz.tasks.length - 1 ? 'quizFinish' : 'quizNext');
    const result = feedback ? quiz.results.at(-1) : null;
    $('quizFeedback').textContent = !result ? '' : t(result.actual === null ? 'quizSkipped' : result.correct ? 'quizCorrect' : 'quizWrong', { actual: label(lang, result.actual), target: label(lang, quiz.target) });
    $('quizFeedback').classList.toggle('correct', Boolean(result?.correct)); $('quizFeedback').classList.toggle('wrong', Boolean(result && !result.correct));
  }
  if (done) {
    $('quizScore').textContent = t('quizScore', { score: quiz.score, total: quiz.tasks.length });
    $('quizStats').textContent = t('quizStats', { hints: quiz.hints, skipped: quiz.skipped });
    $('quizReview').replaceChildren(...quiz.results.map(result => {
      const row = document.createElement('li'), sign = document.createElement('span'), outcome = document.createElement('span');
      row.dataset.correct = String(result.correct); sign.textContent = `${result.correct ? '✓' : result.actual === null ? '–' : '×'} ${label(lang, result.target)}`;
      outcome.textContent = t(result.actual === null ? 'quizReviewSkipped' : result.correct ? 'quizReviewCorrect' : 'quizReviewWrong', { actual: label(lang, result.actual) });
      row.append(sign, outcome); return row;
    }));
  }
  renderCameraFeedback();
}
function clearResult() {
  resultId = null; $('resultSymbol').textContent = '…'; $('repeat').disabled = true;
  gate.reset(); release.reset(); progress(0); stopSpeech(); speechKey = null;
}
function setMode(next) {
  if (next === mode) return;
  mode = next; quiz.reset(); clearResult(); hintKey = mode === 'quiz' ? 'quizBeginHint' : active ? 'noHand' : 'ready';
  renderQuiz(); renderState(); renderExample();
}
function beginQuiz() {
  if (!active && !busy) { requestCamera(() => { startQuizRound(); speak('voiceOn'); startCamera(); }); return; }
  startQuizRound();
}
function startQuizRound() {
  quiz.start(); clearResult(); selected = quiz.target; hintKey = 'quizRelease';
  renderQuiz(); renderExample(); renderState(); $('quizPrompt').focus({ preventScroll: true });
}
function requestCamera(action) {
  if (cameraExplained) { action(); return; }
  pendingCameraAction = action;
  const dialog = $('cameraIntro');
  if (!dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); }
}
function closeCameraIntro() {
  const dialog = $('cameraIntro');
  if (dialog.close) dialog.close(); else dialog.removeAttribute('open');
}
function pulseHeart() {
  const heart = document.querySelector('.brand-heart');
  if (!heart?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  heart.getAnimations().forEach(animation => animation.cancel());
  heart.animate([
    { transform: 'scale(1)', offset: 0 },
    { transform: 'scale(1.2)', offset: .16 },
    { transform: 'scale(1)', offset: .32 },
    { transform: 'scale(1.13)', offset: .48 },
    { transform: 'scale(1)', offset: .7 },
    { transform: 'scale(1)', offset: 1 },
  ], { duration: 1100, easing: 'ease-in-out' });
}
function setLanguage(next) {
  lang = next; document.documentElement.lang = lang; document.title = t('title');
  document.querySelector('meta[name="description"]').setAttribute('content', t('lead'));
  document.querySelectorAll('[data-t]').forEach(element => { element.textContent = t(element.dataset.t); });
  document.querySelectorAll('[data-lang]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lang === lang)));
  $('langGroup').setAttribute('aria-label', t('langLabel')); $('holdTrack').setAttribute('aria-label', t('step3')); video.setAttribute('aria-label', t('device'));
  document.querySelector('nav').setAttribute('aria-label', t('navPractice'));
  speechKey = null; renderCards(); renderExample(); renderState(); renderQuiz();
  try { localStorage.setItem('zhest-language', lang); } catch {}
  stopSpeech(); pulseHeart();
}
document.querySelectorAll('[data-lang]').forEach(button => button.addEventListener('click', () => setLanguage(button.dataset.lang)));
setLanguage(lang);

async function speak(id) {
  if (!$('sound').checked) return;
  stopSpeech(); speechKey = null; renderState();
  const path = audioPath(lang, id);
  if (path) {
    const error = await clip.play(path);
    if (error && error !== 'canceled') { speechKey = error; renderState(); }
    return;
  }
  if (!('speechSynthesis' in window)) { speechKey = 'noVoice'; renderState(); return; }
  const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang));
  if (!voice) { speechKey = 'noVoice'; renderState(); return; }
  const utterance = new SpeechSynthesisUtterance(id === 'voiceOn' ? t(id) : label(lang, id)); utterance.lang = 'ru-RU'; utterance.voice = voice; utterance.rate = .9;
  utterance.onstart = () => { speechKey = null; $('speechNotice').textContent = ''; };
  utterance.onerror = e => { if (!['interrupted', 'canceled'].includes(e.error)) { speechKey = 'voiceError'; renderState(); } };
  speechSynthesis.speak(utterance);
}
function emit(id) {
  if (mode === 'quiz') {
    if (!quiz.answer(id)) return;
    hintKey = 'quizContinue'; hintVars = {};
    renderQuiz();
  }
  resultId = id; $('resultSymbol').textContent = id === 'ILY' ? '🤟' : id; $('repeat').disabled = false; renderState(); speak(id);
}
function progress(value) { $('holdFill').style.width = `${Math.round(value * 100)}%`; $('holdTrack').setAttribute('aria-valuenow', Math.round(value * 100)); }
function stopCamera() {
  generation++; active = false; busy = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
  gate.reset(); release.reset(); progress(0); context.clearRect(0, 0, canvas.width, canvas.height); $('placeholder').hidden = false; $('flip').disabled = true;
  statusKey = 'off'; hintKey = 'ready'; hintVars = {}; trackingKey = 'framing'; renderState();
}
async function startCamera() {
  if (busy) return;
  busy = true; errorKey = null; statusKey = 'allow'; hintKey = 'permissionHint'; renderState(); const token = ++generation; let pending, stage = 'permission';
  try {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'InsecureContext' });
    const request = navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    request.then(candidate => { if (token !== generation) candidate.getTracks().forEach(track => track.stop()); }, () => {});
    pending = await withDeadline(request, 45000, 'PermissionTimeout');
    if (token !== generation) { pending.getTracks().forEach(track => track.stop()); return; }
    stream = pending; video.srcObject = stream; stage = 'video'; statusKey = 'videoStarting'; hintKey = 'videoStartingHint'; renderState();
    await withDeadline(video.play(), 12000, 'VideoTimeout');
    if (token !== generation) return;
    $('placeholder').hidden = true;
    const actual = stream.getVideoTracks()[0].getSettings().facingMode; $('viewfinder').classList.toggle('mirrored', actual !== 'environment');
    cameraKey = actual === 'environment' ? 'back' : actual === 'user' ? 'front' : 'webcam'; stage = 'model'; statusKey = 'loading'; hintKey = 'loadingHint'; renderState();
    const loaded = await withDeadline(loadVision(), 45000, 'ModelTimeout'); if (token !== generation) return;
    ({ vision, model } = loaded);
    stream.getVideoTracks()[0].addEventListener('ended', () => { if (token === generation) { stopCamera(); errorKey = 'cameraEnded'; renderState(); } }, { once: true });
    active = true; busy = false; lastFrame = -1; lastTime = 0; noHandSince = null; lastVideoAt = performance.now(); gate.reset(); statusKey = 'on'; hintKey = 'noHand'; renderState(); $('flip').disabled = false;
    raf = requestAnimationFrame(tick);
  } catch (failure) {
    pending?.getTracks().forEach(track => track.stop()); if (token !== generation) return;
    if (stage === 'model') { resetVision(); model = null; vision = null; }
    if (failure.name === 'NotAllowedError' || failure.name === 'SecurityError') cameraExplained = false;
    stopCamera(); errorKey = cameraErrorKey(failure, stage); renderState();
  } finally { if (token === generation) { busy = false; renderState(); } }
}
function tick(now) {
  if (!active) return;
  if (video.readyState >= 2 && video.currentTime !== lastFrame) lastVideoAt = now;
  else if (now - lastVideoAt > 12000) { stopCamera(); errorKey = 'videoError'; renderState(); return; }
  if (video.readyState >= 2 && video.currentTime !== lastFrame && now - lastTime >= 90) {
    lastFrame = video.currentTime; lastTime = now;
    try {
      timestamp = Math.max(now, timestamp + 1); const result = model.recognizeForVideo(video, timestamp); draw(result.landmarks || []);
      const id = selectSign(result), count = result.landmarks?.length || 0;
      if (count) noHandSince = null; else if (noHandSince === null) noHandSince = now;
      trackingKey = count ? 'seen' : 'framing';
      if (mode === 'quiz' && (quiz.phase !== 'question' || !release.update(count, now))) {
        gate.reset(); progress(0); hintKey = quiz.phase === 'question' ? 'quizRelease' : quiz.phase === 'idle' ? 'quizBeginHint' : 'quizContinue'; hintVars = {}; renderState();
      } else {
        const state = gate.update(id, now); progress(state.progress);
        hintKey = state.held ? 'held' : id ? 'hold' : count > 1 ? 'twoHands' : count ? 'unknown' : noHandSince !== null && now - noHandSince > 4000 ? 'noHandGuide' : 'noHand'; hintVars = { id };
        renderState(); if (state.confirmed) emit(state.confirmed);
      }
    } catch { stopCamera(); resetVision(true); model = null; vision = null; errorKey = 'interrupted'; renderState(); return; }
  }
  raf = requestAnimationFrame(tick);
}
function draw(hands) {
  canvas.width = video.videoWidth; canvas.height = video.videoHeight; context.lineWidth = 2.5; context.strokeStyle = '#c9a4ff'; context.fillStyle = '#fff';
  for (const points of hands) {
    for (const { start, end } of vision.GestureRecognizer.HAND_CONNECTIONS) { context.beginPath(); context.moveTo(points[start].x * canvas.width, points[start].y * canvas.height); context.lineTo(points[end].x * canvas.width, points[end].y * canvas.height); context.stroke(); }
    for (const p of points) { context.beginPath(); context.arc(p.x * canvas.width, p.y * canvas.height, 3.3, 0, Math.PI * 2); context.fill(); }
  }
}
$('start').addEventListener('click', () => { if (active) { stopCamera(); stopSpeech(); } else requestCamera(() => { speak('voiceOn'); startCamera(); }); });
$('cancelStart').addEventListener('click', () => { stopCamera(); stopSpeech(); });
$('cameraContinue').addEventListener('click', () => { const action = pendingCameraAction; pendingCameraAction = null; cameraExplained = true; closeCameraIntro(); action?.(); });
$('cameraWithout').addEventListener('click', () => { pendingCameraAction = null; closeCameraIntro(); });
$('cameraIntro').addEventListener('cancel', () => { pendingCameraAction = null; });
$('flip').addEventListener('click', () => { if (busy || !active) return; stopCamera(); facing = facing === 'user' ? 'environment' : 'user'; startCamera(); });
$('repeat').addEventListener('click', () => { if (!$('sound').checked) { speechKey = 'enableVoice'; renderState(); } else if (resultId) speak(resultId); });
$('cameraRepeat').addEventListener('click', () => { if (!$('sound').checked) { speechKey = 'enableVoice'; renderState(); } else if (resultId) speak(resultId); });
$('listen').addEventListener('click', () => { if (!$('sound').checked) { speechKey = 'enableVoice'; renderState(); } else speak(selected); });
$('sound').addEventListener('change', () => { speechKey = null; renderState(); if ($('sound').checked) speak('voiceOn'); else stopSpeech(); });
$('learnMode').addEventListener('click', () => setMode('learn'));
$('quizMode').addEventListener('click', () => setMode('quiz'));
$('quizLearn').addEventListener('click', () => setMode('learn'));
$('quizBegin').addEventListener('click', beginQuiz);
$('quizHint').addEventListener('click', () => { quiz.hint(); renderQuiz(); });
$('quizSkip').addEventListener('click', () => { if (quiz.answer(null)) { stopSpeech(); gate.reset(); progress(0); hintKey = 'quizContinue'; hintVars = {}; renderQuiz(); renderState(); } });
$('quizNext').addEventListener('click', () => {
  if (!quiz.next()) return;
  clearResult();
  if (quiz.phase === 'done') stopCamera();
  else { selected = quiz.target; hintKey = 'quizRelease'; renderExample(); }
  renderQuiz(); renderState();
  if (quiz.phase === 'question') $('quizPrompt').focus({ preventScroll: true });
  else if (quiz.phase === 'done') { $('quizSummaryHeading').focus({ preventScroll: true }); $('quizSummary').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); }
});
document.querySelectorAll('a[href="#gestures"]').forEach(link => link.addEventListener('click', () => setMode('learn')));
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCamera(); stopSpeech(); } });
window.addEventListener('pagehide', () => { stopCamera(); stopSpeech(); });
