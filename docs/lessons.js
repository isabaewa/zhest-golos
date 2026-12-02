export const SOURCE = 'https://www.sports-tokyo-info.metro.tokyo.lg.jp/tokyoforward2025-legacy/deaflympics/manabou_deaflympics/sign_e/';
const assets = 'https://www.sports-tokyo-info.metro.tokyo.lg.jp/tokyoforward2025-legacy/wp-content/themes/anothemes/manabou_deaflympics/img/';
export const LESSONS = [
  { id: 'hello', title: 'Здравствуйте', english: 'Hello', poster: 'konnichiwa_k.png', animation: '02-2in.gif', tip: 'Открытая кисть у лба, затем движение вперёд от головы.', shape: 'open', position: 'forehead' },
  { id: 'thanks', title: 'Спасибо', english: 'Thank you', poster: 'arigatou_k.png', animation: '04-2in.gif', tip: 'Пальцы открытой кисти у рта, затем движение вперёд от лица.', shape: 'open', position: 'mouth' },
  { id: 'please', title: 'Пожалуйста', english: 'Please', poster: 'kudasai_k.png', animation: '05-2in.gif', tip: 'Открытая ладонь делает круговое движение на груди.', shape: 'open', position: 'chest' },
  { id: 'sorry', title: 'Извините', english: "I'm sorry", poster: 'gomennasai_k.png', animation: '06-2in.gif', tip: 'Сжатая кисть делает круговое движение перед грудью.', shape: 'fist', position: 'chest' },
].map(lesson => Object.freeze({ ...lesson, poster: assets + lesson.poster, animation: assets + lesson.animation }));

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const average = points => ({ x: points.reduce((n, p) => n + p.x, 0) / points.length, y: points.reduce((n, p) => n + p.y, 0) / points.length });
const visible = point => point && Number.isFinite(point.x) && Number.isFinite(point.y) && (point.visibility === undefined || point.visibility >= .45);

// Body-relative coordinates keep camera framing and small body shifts from
// being interpreted as the hand's movement. This is a heuristic practice aid.
export function getBodyFrame(pose) {
  if (!pose || ![0, 2, 5, 9, 10, 11, 12].every(i => visible(pose[i]))) return null;
  const shoulders = average([pose[11], pose[12]]), scale = distance(pose[11], pose[12]);
  if (scale < .08) return null;
  const eyes = average([pose[2], pose[5]]), mouth = average([pose[9], pose[10]]);
  const faceHeight = Math.max(Math.abs(mouth.y - eyes.y) * 2, scale * .3);
  return { ...shoulders, scale, nose: pose[0], mouth, forehead: { x: eyes.x, y: eyes.y - faceHeight * .4 }, chest: { x: shoulders.x, y: shoulders.y + scale * .36 } };
}

export function handFeature(hand, guess, pose, now) {
  const body = getBodyFrame(pose);
  if (!body || !Array.isArray(hand) || hand.length !== 21 || hand.some(p => !visible(p))) return null;
  let shape = guess?.score >= .4 && guess.categoryName === 'Open_Palm' ? 'open' : guess?.score >= .5 && guess.categoryName === 'Closed_Fist' ? 'fist' : null;
  if (!shape) {
    const reach = [5, 9, 13, 17].filter(i => distance(hand[i + 3], hand[i]) > distance(hand[i + 1], hand[i]) * 1.6 && distance(hand[i + 3], hand[0]) > distance(hand[i], hand[0]) * 1.1).length;
    if (reach >= 3) shape = 'open';
  }
  if (!shape) return null;
  const tips = average([hand[8], hand[12], hand[16], hand[20]]), palm = average([hand[0], hand[9]]);
  const unit = p => ({ x: (p.x - body.x) / body.scale, y: (p.y - body.y) / body.scale });
  const wrist = [pose[15], pose[16]].filter(visible).sort((a, b) => distance(a, hand[0]) - distance(b, hand[0]))[0];
  return { time: now, shape, point: unit(palm), tips: unit(tips), size: distance(hand[5], hand[17]) / body.scale,
    depth: wrist && Number.isFinite(wrist.z) ? wrist.z / body.scale : null,
    nearForehead: distance(tips, body.forehead) / body.scale < .34 && tips.y < body.nose.y - body.scale * .06,
    nearMouth: distance(tips, body.mouth) / body.scale < .3 && tips.y > body.nose.y - body.scale * .05,
    nearChest: distance(palm, body.chest) / body.scale < .75 && palm.y > body.nose.y + body.scale * .25 };
}

export function isCircle(samples) {
  if (samples.length < 7 || samples.at(-1).time - samples[0].time < 650) return false;
  const points = samples.map(s => s.point), xs = points.map(p => p.x), ys = points.map(p => p.y);
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  if (width < .12 || height < .12 || width > 1 || height > 1) return false;
  const center = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 };
  let turn = 0, totalTurn = 0, path = 0;
  for (let i = 1; i < points.length; i++) {
    const a = Math.atan2(points[i - 1].y - center.y, points[i - 1].x - center.x), b = Math.atan2(points[i].y - center.y, points[i].x - center.x);
    const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    turn += delta; totalTurn += Math.abs(delta); path += distance(points[i], points[i - 1]);
  }
  return Math.abs(turn) > 4.4 && Math.abs(turn) / Math.max(totalTurn, .001) > .68 && path > .7 && distance(points[0], points.at(-1)) < Math.max(width, height) * .75;
}

export class MotionRecognizer {
  constructor() { this.reset(); }
  reset() { this.buffers = new Map(); this.starts = new Map(); this.lastResult = -Infinity; }
  update(feature, handId = 'one') {
    if (!feature) return null;
    const now = feature.time;
    if (now - this.lastResult < 1800) return null;
    let samples = this.buffers.get(handId) || [];
    if (samples.length && (now - samples.at(-1).time > 350 || samples.at(-1).shape !== feature.shape)) { samples = []; this.starts.delete(handId); }
    samples.push(feature); samples = samples.filter(s => now - s.time <= 2600); this.buffers.set(handId, samples);
    const start = this.starts.get(handId);
    if (start && (now - start.time > 1800 || feature.shape !== 'open' || (samples.length > 1 && now - samples.at(-2).time > 350))) this.starts.delete(handId);
    const currentStart = this.starts.get(handId);
    if (currentStart && now - currentStart.time >= 220) {
      const moved = distance(feature.tips, currentStart.tips) > .24;
      const grew = feature.size > currentStart.size * 1.23;
      const forward = Number.isFinite(feature.depth) && Number.isFinite(currentStart.depth) && currentStart.depth - feature.depth > .22;
      const leftAnchor = currentStart.id === 'hello' ? !feature.nearForehead : !feature.nearMouth;
      if (leftAnchor && (moved || grew || forward)) return this.finish(currentStart.id, now);
    }
    if (!this.starts.has(handId) && feature.shape === 'open') {
      if (feature.nearForehead) this.starts.set(handId, { ...feature, id: 'hello' });
      else if (feature.nearMouth) this.starts.set(handId, { ...feature, id: 'thanks' });
    }
    const chest = samples.filter(s => s.nearChest && s.shape === feature.shape);
    if (feature.nearChest && chest.length >= 7 && chest.length / samples.length > .8 && isCircle(chest)) return this.finish(feature.shape === 'fist' ? 'sorry' : 'please', now);
    return null;
  }
  finish(id, now) { this.buffers.clear(); this.starts.clear(); this.lastResult = now; return id; }
}
