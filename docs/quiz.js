export class QuizSession {
  constructor(ids, random = Math.random) {
    this.ids = [...new Set(ids)]; this.random = random; this.reset();
  }
  reset() { this.phase = 'idle'; this.tasks = []; this.results = []; this.index = 0; this.hinted = false; }
  start() {
    if (this.ids.length < 5) throw new Error('At least five signs are required');
    const pool = [...this.ids];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.tasks = pool.slice(0, 5); this.results = []; this.index = 0; this.hinted = false; this.phase = 'question';
  }
  get target() { return this.tasks[this.index] || null; }
  get score() { return this.results.filter(r => r.correct).length; }
  get hints() { return this.results.filter(r => r.hinted).length; }
  get skipped() { return this.results.filter(r => r.actual === null).length; }
  hint() { if (this.phase === 'question') this.hinted = true; }
  answer(id) {
    if (this.phase !== 'question' || (id !== null && !this.ids.includes(id))) return false;
    this.results.push({ target: this.target, actual: id, correct: id === this.target, hinted: this.hinted });
    this.phase = 'feedback'; return true;
  }
  next() {
    if (this.phase !== 'feedback') return false;
    if (this.index === this.tasks.length - 1) { this.phase = 'done'; return true; }
    this.index++; this.hinted = false; this.phase = 'question'; return true;
  }
}

// Require a real gap with no hand between questions, avoiding accidental answers
// from the sign the visitor is still holding after the previous question.
export class ReleaseGate {
  constructor() { this.reset(); }
  reset() { this.waiting = true; this.since = null; }
  update(count, now) {
    if (!this.waiting) return true;
    if (count) this.since = null;
    else if (this.since === null) this.since = now;
    else if (now - this.since >= 400) this.waiting = false;
    return !this.waiting;
  }
}

export function cameraFeedback(mode, phase, resultId, answer) {
  if (mode === 'quiz') {
    if (phase !== 'feedback' || !answer) return null;
    return { kind: answer.actual === null ? 'skipped' : answer.correct ? 'correct' : 'wrong', actual: answer.actual, target: answer.target };
  }
  return resultId ? { kind: 'recognized', actual: resultId, target: null } : null;
}
