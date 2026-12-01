export const COMMANDS = Object.freeze({
  Open_Palm: { emoji: '✋', phrase: 'Мне нужна помощь' },
  Thumb_Up: { emoji: '👍', phrase: 'Да' },
  Thumb_Down: { emoji: '👎', phrase: 'Нет' },
  Pointing_Up: { emoji: '☝️', phrase: 'У меня вопрос' },
  Closed_Fist: { emoji: '✊', phrase: 'Подождите' },
});

// Confirm only a stable gesture. Require a release before repeating the same one.
export class GestureGate {
  constructor(holdMs = 1000, releaseMs = 600) {
    this.holdMs = holdMs; this.releaseMs = releaseMs; this.reset();
  }
  reset() { this.candidate = null; this.since = 0; this.last = null; this.absentSince = null; }
  update(name, score, now) {
    if (!Object.hasOwn(COMMANDS, name) || score < 0.7) {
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
