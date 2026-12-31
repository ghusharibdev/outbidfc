// Lightweight Web Audio API sound effects (zero external audio files needed)
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, durSec: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  }

  bid() {
    this.tone(520, 0.08, 'triangle', 0.07);
    this.tone(680, 0.09, 'triangle', 0.06, 0.045);
  }

  tick() {
    this.tone(860, 0.05, 'sine', 0.045);
  }

  sold() {
    this.tone(240, 0.14, 'sawtooth', 0.07, 0);
    this.tone(360, 0.18, 'triangle', 0.08, 0.08);
    this.tone(540, 0.25, 'triangle', 0.07, 0.15);
  }

  steal() {
    this.tone(720, 0.12, 'sawtooth', 0.08, 0);
    this.tone(940, 0.16, 'sawtooth', 0.08, 0.09);
    this.tone(1120, 0.2, 'triangle', 0.08, 0.18);
  }

  chaos() {
    this.tone(190, 0.22, 'sawtooth', 0.09, 0);
    this.tone(150, 0.26, 'sawtooth', 0.08, 0.12);
    this.tone(420, 0.28, 'triangle', 0.07, 0.24);
  }
}

export const sounds = new SoundEngine();
