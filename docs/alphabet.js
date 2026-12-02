export const SOURCE = 'https://www.lifeprint.com/asl101/fingerspelling/abc-fingerspelling-charts.htm';
export const SIGNS = [
  { id: 'A', rect: [102, 65, 118, 177], kk: 'Жұдырық түйіңіз. Бас бармақты сұқ саусақтың жанына тік қойыңыз.', ru: 'Сожмите кулак. Прямой большой палец находится сбоку, рядом с указательным.', en: 'Make a fist. Keep your thumb straight beside your index finger.' },
  { id: 'B', rect: [344, 5, 113, 238], kk: 'Төрт саусақты түзу әрі бірге ұстаңыз. Бас бармақты алақанға бүгіңіз.', ru: 'Четыре пальца выпрямлены и собраны вместе. Большой палец согнут на ладони.', en: 'Hold four fingers straight and together. Fold your thumb across your palm.' },
  { id: 'I', rect: [946, 132, 114, 203], kk: 'Тек шынашақты көтеріңіз. Бас бармақ пен қалған саусақтар бүгулі.', ru: 'Поднимите только мизинец. Большой и остальные пальцы согнуты.', en: 'Raise only your little finger. Fold your thumb and the other fingers.' },
  { id: 'L', rect: [551, 292, 157, 239], kk: 'Бас бармақ пен сұқ саусақты L әрпі сияқты ашыңыз. Қалғандары бүгулі.', ru: 'Раскройте большой и указательный пальцы буквой L. Остальные согнуты.', en: 'Extend your thumb and index finger to form an L. Fold the other fingers.' },
  { id: 'Y', rect: [426, 798, 157, 195], kk: 'Бас бармақ пен шынашақты ашыңыз. Ортадағы үш саусақты бүгіңіз.', ru: 'Раскройте большой палец и мизинец. Три пальца посередине согнуты.', en: 'Extend your thumb and little finger. Fold the three fingers in between.' },
  { id: 'ILY', image: 'assets/ily.gif', kk: 'Бас бармақты, сұқ саусақты және шынашақты ашыңыз. Ортаңғы және аты жоқ саусақтар бүгулі.', ru: 'Раскройте большой, указательный пальцы и мизинец. Средний и безымянный согнуты.', en: 'Extend your thumb, index finger and little finger. Fold your middle and ring fingers.' },
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
export function fingerState(p) {
  if (!Array.isArray(p) || p.length !== 21 || p.some(v => !v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || (v.z !== undefined && !Number.isFinite(v.z)))) return null;
  const scale = Math.max(dist(p[5], p[17]), dist(p[0], p[9]) * .65);
  if (scale < 1e-5) return null;
  const fingers = [5, 9, 13, 17].map(base => dist(p[base + 3], p[base]) > dist(p[base + 1], p[base]) * 1.45 && dist(p[base + 3], p[0]) > dist(p[base + 1], p[0]) * 1.06);
  const thumb = dist(p[4], p[17]) > scale * 1.25 && dist(p[4], p[5]) > scale * .55;
  const sideThumb = dist(p[4], p[5]) < dist(p[4], p[13]) * .98;
  return { fingers, thumb, sideThumb, scale };
}

export function classifyHand(points, guess) {
  const state = fingerState(points);
  if (!state) return null;
  const pattern = state.fingers.map(Boolean).map(Number).join('');
  if (guess?.categoryName === 'ILoveYou' && guess.score >= .65) return 'ILY';
  if (pattern === '1001' && state.thumb) return 'ILY';
  if (pattern === '1000' && state.thumb) return 'L';
  if (pattern === '0001') return state.thumb ? 'Y' : 'I';
  if (pattern === '1111' && !state.thumb) return 'B';
  if (pattern === '0000' && !state.thumb && state.sideThumb) return 'A';
  return null;
}

export function selectSign(result) {
  const count = result.landmarks?.length || 0;
  if (count !== 1) return null;
  return classifyHand(result.worldLandmarks?.[0] || result.landmarks[0], result.gestures?.[0]?.[0]);
}

export class HoldGate {
  constructor() { this.reset(); }
  reset() { this.candidate = null; this.since = 0; this.lastSeen = null; this.last = null; this.absentSince = null; }
  update(id, now) {
    if (!SIGNS.some(s => s.id === id)) {
      if (this.absentSince === null) this.absentSince = now;
      if (now - this.absentSince >= 600) this.last = null;
      if (this.candidate && this.lastSeen !== null && now - this.lastSeen <= 200) return { progress: Math.min(1, (this.lastSeen - this.since) / 900), confirmed: null };
      this.candidate = null;
      return { progress: 0, confirmed: null };
    }
    if (this.absentSince !== null && this.lastSeen !== null && now - this.lastSeen > 200) this.candidate = null;
    this.absentSince = null; this.lastSeen = now;
    if (id === this.last) return { progress: 1, confirmed: null, held: true };
    if (id !== this.candidate) { this.candidate = id; this.since = now; }
    const progress = Math.min(1, (now - this.since) / 900);
    if (progress >= 1) { this.last = id; return { progress, confirmed: id, held: true }; }
    return { progress, confirmed: null };
  }
}

