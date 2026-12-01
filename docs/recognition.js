export const COMMANDS = Object.freeze({
  Open_Palm: { emoji: '✋', phrase: 'Мне нужна помощь', pose: 'Раскрытая ладонь к камере' },
  Thumb_Up: { emoji: '👍', phrase: 'Да', pose: 'Большой палец вверх' },
  Thumb_Down: { emoji: '👎', phrase: 'Нет', pose: 'Большой палец вниз' },
  Pointing_Up: { emoji: '☝️', phrase: 'У меня вопрос', pose: 'Указательный палец вверх, остальные согнуты' },
  Closed_Fist: { emoji: '✊', phrase: 'Подождите', pose: 'Сжатый кулак к камере' },
  Victory: { emoji: '✌️', phrase: 'Спасибо', pose: 'Указательный и средний пальцы буквой V' },
  Okay: { emoji: '👌', phrase: 'Всё понятно', pose: 'Большой и указательный пальцы в кольцо, остальные три выпрямлены' },
  Two_ClosedFists: { emoji: '✊ ✊', phrase: 'Повторите, пожалуйста', pose: 'Два сжатых кулака рядом, раздельно в кадре', hands: 2 },
  Two_OpenPalms: { emoji: '✋ ✋', phrase: 'Напишите, пожалуйста', pose: 'Две раскрытые ладони рядом, раздельно в кадре', hands: 2 },
  ILoveYou: { emoji: '🤟', phrase: 'Я вас люблю', pose: 'Большой, указательный и мизинец раскрыты; средний и безымянный согнуты' },
});

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
function angle(a, b, c) {
  const ab = distance(a, b), bc = distance(b, c), ac = distance(a, c);
  if (ab * bc < 1e-10) return 0;
  return Math.acos(Math.max(-1, Math.min(1, (ab * ab + bc * bc - ac * ac) / (2 * ab * bc)))) * 180 / Math.PI;
}

// The supplied model has seven poses. OK uses hand geometry; two-hand commands
// combine model results. These are application commands, not sign-language translation.
export function isOkayPose(points) {
  if (!Array.isArray(points) || points.length !== 21 || points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.z !== undefined && !Number.isFinite(p.z)))) return false;
  const width = distance(points[5], points[17]);
  if (width < 1e-5 || distance(points[4], points[8]) > width * 0.35) return false;
  if (angle(points[5], points[6], points[8]) >= 155) return false;
  return [9, 13, 17].every(base =>
    angle(points[base], points[base + 1], points[base + 2]) > 150 &&
    angle(points[base + 1], points[base + 2], points[base + 3]) > 145 &&
    distance(points[base + 3], points[0]) > distance(points[base + 1], points[0]) * 1.08
  );
}

export function selectCommand(result = {}) {
  const hands = Math.max(result.landmarks?.length || 0, result.gestures?.length || 0);
  if (hands === 0 || hands > 2) return null;
  const votes = Array.from({ length: hands }, (_, i) => {
    const pose = result.gestures?.[i]?.[0];
    if (!Number.isFinite(pose?.score) || pose.score < 0.7) return null;
    return pose;
  });
  if (hands === 2) {
    // Never fall back to a single-hand command while a second hand is detected.
    if (votes.every(v => v?.categoryName === 'Closed_Fist')) return { name: 'Two_ClosedFists', score: Math.min(...votes.map(v => v.score)), kind: 'pair' };
    if (votes.every(v => v?.categoryName === 'Open_Palm')) return { name: 'Two_OpenPalms', score: Math.min(...votes.map(v => v.score)), kind: 'pair' };
    return null;
  }
  const points = result.worldLandmarks?.[0] || result.landmarks?.[0];
  // Score 1 here is a gate flag, not a model confidence/probability.
  if (isOkayPose(points)) return { name: 'Okay', score: 1, kind: 'geometry' };
  const vote = votes[0];
  if (!vote || !Object.hasOwn(COMMANDS, vote.categoryName)) return null;
  return { name: vote.categoryName, score: vote.score, kind: 'model' };
}

// Confirm only a stable gesture. Require a release before repeating the same one.
export class GestureGate {
  constructor(holdMs = 1000, releaseMs = 600) {
    this.holdMs = holdMs; this.releaseMs = releaseMs; this.reset();
  }
  reset() { this.candidate = null; this.since = 0; this.last = null; this.absentSince = null; }
  update(name, score, now) {
    if (!Object.hasOwn(COMMANDS, name) || !Number.isFinite(score) || score < 0.7) {
      this.candidate = null;
      if (this.absentSince === null) this.absentSince = now;
      if (now - this.absentSince >= this.releaseMs) this.last = null;
      return { progress: 0, confirmed: null, holding: false };
    }
    this.absentSince = null;
    if (name === this.last) return { progress: 1, confirmed: null, holding: true };
    if (name !== this.candidate) { this.candidate = name; this.since = now; }
    const progress = Math.min(1, (now - this.since) / this.holdMs);
    if (progress >= 1) { this.last = name; return { progress, confirmed: name, holding: true }; }
    return { progress, confirmed: null, holding: false };
  }
}
