export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public unlock(): void {
    if (this.muted) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.unlock();
    }
    return this.muted;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  public playWallHit(speedRatio = 0.5): void {
    const base = 115 + speedRatio * 35;
    this.playTone(base, base * 0.65, 0.07, 'triangle', 0.14);
  }

  public playPaddleHit(ratio: number): void {
    const base = 195 + Math.abs(ratio) * 55;
    this.playTone(base, base * 1.12, 0.08, 'sine', 0.18);
  }

  public playBrickDestroy(combo: number): void {
    const clampedCombo = Math.min(Math.max(combo, 1), 16);
    const baseFreq = 260 * Math.pow(1.06, clampedCombo - 1);
    this.playTone(baseFreq, baseFreq * 1.25, 0.09, 'square', 0.09);
    this.playTone(baseFreq * 1.5, baseFreq * 1.8, 0.07, 'triangle', 0.06, 0.02);
  }

  public playArmoredHit(hpRemaining: number): void {
    const freq = hpRemaining >= 2 ? 980 : 1240;
    this.playTone(freq, freq * 0.88, 0.09, 'sawtooth', 0.07);
    this.playTone(freq * 1.48, freq * 1.2, 0.07, 'triangle', 0.08, 0.01);
  }

  public playPowerUpCollect(): void {
    this.playTone(523.25, 659.25, 0.08, 'triangle', 0.14, 0);
    this.playTone(659.25, 987.77, 0.12, 'triangle', 0.14, 0.07);
  }

  public playLaunch(): void {
    this.playTone(220, 440, 0.09, 'sine', 0.14);
  }

  public playLifeLost(): void {
    this.playTone(280, 95, 0.34, 'sawtooth', 0.13);
  }

  public playLevelClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.02, 0.14, 'triangle', 0.14, i * 0.08);
    });
  }

  public playGameOver(): void {
    const notes = [330, 261.63, 196];
    notes.forEach((n, i) => {
      this.playTone(n, n * 0.9, 0.22, 'sawtooth', 0.11, i * 0.13);
    });
  }

  public playBombExplode(): void {
    this.playTone(135, 36, 0.28, 'sawtooth', 0.2, 0);
    this.playTone(92, 28, 0.32, 'triangle', 0.18, 0.02);
    this.playTone(420, 120, 0.12, 'square', 0.06, 0);
  }

  public playNewBest(): void {
    const notes = [659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, n * 1.03, 0.12, 'triangle', 0.13, i * 0.055);
    });
  }
}
