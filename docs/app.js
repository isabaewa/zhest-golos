import { SIGNS, SOURCE, selectSign, HoldGate } from './alphabet.js?v=31';
import { translate, label } from './i18n.js?v=32';
import { ClipPlayer, audioPath } from './audio.js?v=31';
import { loadVision } from './vision.js?v=30';
const $ = id => document.getElementById(id), gate = new HoldGate();
const video = $('video'), canvas = $('overlay'), context = canvas.getContext('2d');
let lang = 'kk', selected = 'A', resultId = null, statusKey = 'off', hintKey = 'ready', hintVars = {}, errorKey = null, speechKey = null, cameraKey = 'cameraTag', trackingKey = 'framing';
let active = false, busy = false, generation = 0, facing = 'user', stream, raf, vision, model, lastFrame = -1, lastTime = 0, timestamp = 0;
try { const saved = localStorage.getItem('zhest-language'); if (['kk', 'ru', 'en'].includes(saved)) lang = saved; } catch {}
const t = (key, vars) => translate(lang, key, vars);
const clip = new ClipPlayer($('speechAudio'));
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
  $('hint').textContent = t(hintKey, hintKey === 'hold' ? { label: label(lang, hintVars.id) } : hintVars);
  $('start').textContent = t(active ? 'stop' : 'start'); $('flip').textContent = '↻ ' + t('flip'); $('flip').setAttribute('aria-label', t('flipLabel'));
  $('cameraTag').textContent = t(cameraKey); $('tracking').textContent = t(trackingKey);
  $('error').textContent = errorKey ? t(errorKey) : ''; $('error').hidden = !errorKey;
  $('speechNotice').textContent = speechKey ? t(speechKey) : '';
  $('message').textContent = resultId ? label(lang, resultId) : t('empty'); $('resultNote').textContent = t(resultId ? 'recognized' : 'resultHelp');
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
  speechKey = null; renderCards(); renderExample(); renderState();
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
function emit(id) { resultId = id; $('resultSymbol').textContent = id === 'ILY' ? '🤟' : id; $('repeat').disabled = false; renderState(); speak(id); }
function progress(value) { $('holdFill').style.width = `${Math.round(value * 100)}%`; $('holdTrack').setAttribute('aria-valuenow', Math.round(value * 100)); }
function stopCamera() {
  generation++; active = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
  gate.reset(); progress(0); context.clearRect(0, 0, canvas.width, canvas.height); $('placeholder').hidden = false; $('flip').disabled = true;
  statusKey = 'off'; hintKey = 'ready'; hintVars = {}; trackingKey = 'framing'; renderState();
}
async function startCamera() {
  if (busy) return;
  busy = true; $('start').disabled = true; errorKey = null; statusKey = 'allow'; renderState(); const token = ++generation; let pending;
  try {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'InsecureContext' });
    pending = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    if (token !== generation) { pending.getTracks().forEach(track => track.stop()); return; }
    stream = pending; video.srcObject = stream; await video.play(); $('placeholder').hidden = true;
    const actual = stream.getVideoTracks()[0].getSettings().facingMode; $('viewfinder').classList.toggle('mirrored', actual !== 'environment');
    cameraKey = actual === 'environment' ? 'back' : actual === 'user' ? 'front' : 'webcam'; statusKey = 'loading'; renderState();
    ({ vision, model } = await loadVision()); if (token !== generation) return;
    active = true; lastFrame = -1; lastTime = 0; gate.reset(); statusKey = 'on'; hintKey = 'noHand'; renderState(); $('flip').disabled = false;
    raf = requestAnimationFrame(tick);
  } catch (failure) {
    pending?.getTracks().forEach(track => track.stop()); if (token !== generation) return;
    stopCamera(); errorKey = ({ NotAllowedError: 'denied', NotFoundError: 'missing', NotReadableError: 'occupied', InsecureContext: 'secure' })[failure.name] || 'loadError'; renderState();
  } finally { busy = false; $('start').disabled = false; }
}
function tick(now) {
  if (!active) return;
  if (video.readyState >= 2 && video.currentTime !== lastFrame && now - lastTime >= 90) {
    lastFrame = video.currentTime; lastTime = now;
    try {
      timestamp = Math.max(now, timestamp + 1); const result = model.recognizeForVideo(video, timestamp); draw(result.landmarks || []);
      const id = selectSign(result), count = result.landmarks?.length || 0, state = gate.update(id, now); progress(state.progress);
      trackingKey = count ? 'seen' : 'framing';
      hintKey = state.held ? 'held' : id ? 'hold' : count > 1 ? 'twoHands' : count ? 'unknown' : 'noHand'; hintVars = { id };
      renderState(); if (state.confirmed) emit(state.confirmed);
    } catch { stopCamera(); errorKey = 'interrupted'; renderState(); return; }
  }
  raf = requestAnimationFrame(tick);
}
function draw(hands) {
  canvas.width = video.videoWidth; canvas.height = video.videoHeight; context.lineWidth = 2.5; context.strokeStyle = '#8befc1'; context.fillStyle = '#fff';
  for (const points of hands) {
    for (const { start, end } of vision.GestureRecognizer.HAND_CONNECTIONS) { context.beginPath(); context.moveTo(points[start].x * canvas.width, points[start].y * canvas.height); context.lineTo(points[end].x * canvas.width, points[end].y * canvas.height); context.stroke(); }
    for (const p of points) { context.beginPath(); context.arc(p.x * canvas.width, p.y * canvas.height, 3.3, 0, Math.PI * 2); context.fill(); }
  }
}
$('start').addEventListener('click', () => { if (active) { stopCamera(); stopSpeech(); } else { speak('voiceOn'); startCamera(); } });
$('flip').addEventListener('click', () => { if (busy || !active) return; stopCamera(); facing = facing === 'user' ? 'environment' : 'user'; startCamera(); });
$('repeat').addEventListener('click', () => { if (!$('sound').checked) { speechKey = 'enableVoice'; renderState(); } else if (resultId) speak(resultId); });
$('listen').addEventListener('click', () => { if (!$('sound').checked) { speechKey = 'enableVoice'; renderState(); } else speak(selected); });
$('sound').addEventListener('change', () => { speechKey = null; renderState(); if ($('sound').checked) speak('voiceOn'); else stopSpeech(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopCamera(); stopSpeech(); } });
window.addEventListener('pagehide', () => { stopCamera(); stopSpeech(); });
