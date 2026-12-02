const IDS = ['A', 'B', 'I', 'L', 'Y', 'ILY', 'voiceOn'];
export function audioPath(lang, id) {
  return ['kk', 'en'].includes(lang) && IDS.includes(id) ? `assets/audio/${lang}/${id}.mp3` : null;
}

// Keep one media element: the camera-start click also enables later result audio.
export class ClipPlayer {
  constructor(audio) { this.audio = audio; this.token = 0; }
  stop() {
    this.token++;
    this.audio.pause();
    this.audio.currentTime = 0;
  }
  async play(path) {
    this.stop();
    const token = this.token;
    this.audio.src = path;
    try { await this.audio.play(); return token === this.token ? null : 'canceled'; }
    catch (error) {
      if (token !== this.token || error.name === 'AbortError') return 'canceled';
      return error.name === 'NotAllowedError' ? 'audioBlocked' : 'voiceError';
    }
  }
}
