const MUTE_KEY = 'typinggame_muted_v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    return this.muted;
  }

  tone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playHit(combo = 0) {
    const pitchBoost = Math.min(combo, 30) * 6;
    this.tone(520 + pitchBoost, 0.055, 'triangle', 0.06);
  }

  playMiss() {
    this.tone(170, 0.11, 'sawtooth', 0.07);
  }

  playClear(perfect = false) {
    this.tone(660, 0.08, 'sine', 0.08, 0);
    this.tone(880, 0.12, 'sine', 0.09, 0.06);
    if (perfect) {
      this.tone(1100, 0.15, 'sine', 0.08, 0.12);
    }
  }

  playFinish(isNewBest = false) {
    const notes = isNewBest ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((f, idx) => {
      this.tone(f, 0.18, 'triangle', 0.09, idx * 0.09);
    });
  }
}

export const sound = new SoundEngine();
