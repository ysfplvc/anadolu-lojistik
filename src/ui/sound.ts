/**
 * Harici ses dosyası gerektirmeyen hafif Web Audio API ses sentezleyici (çevrimdışı PWA uyumlu).
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  constructor() {
    const saved = localStorage.getItem('al_sound');
    this.enabled = saved !== 'off';
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    localStorage.setItem('al_sound', this.enabled ? 'on' : 'off');
    if (this.enabled) this.playClick();
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick(): void {
    this.tone(520, 0.055, 'triangle', 0.045);
  }

  public playDispatch(): void {
    this.tone(180, 0.12, 'sawtooth', 0.04, 0);
    this.tone(240, 0.16, 'triangle', 0.05, 0.08);
  }

  public playCoin(): void {
    this.tone(660, 0.12, 'sine', 0.06, 0);
    this.tone(880, 0.18, 'sine', 0.06, 0.09);
  }

  public playAchievement(): void {
    this.tone(523.25, 0.14, 'triangle', 0.07, 0);
    this.tone(659.25, 0.14, 'triangle', 0.07, 0.1);
    this.tone(783.99, 0.16, 'triangle', 0.07, 0.2);
    this.tone(1046.5, 0.32, 'sine', 0.08, 0.3);
  }

  public playAlert(): void {
    this.tone(440, 0.14, 'square', 0.045, 0);
    this.tone(330, 0.22, 'square', 0.045, 0.14);
  }
}

export const sound = new SoundEngine();
