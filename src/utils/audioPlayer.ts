/**
 * Studio audio engine for Magnus Quiz:
 * - Plays streaming proxy URLs or local MP3 blob URLs via HTMLAudioElement
 * - Drives an AnalyserNode for real-time frequency bars
 * - Plays subtle Web Audio sound effects (buzzer, reveal, correct)
 * - Provides a gentle synthesized melody fallback when source === 'synth'
 */
class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private synthTimer: number | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0.85;
      this.analyser.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      this.audioEl = el;
      const ctx = this.ensureContext();
      if (ctx && this.analyser && !this.mediaSource) {
        try {
          this.mediaSource = ctx.createMediaElementSource(el);
          this.mediaSource.connect(this.analyser);
        } catch {
          // Fallback to native audio element output if Web Audio capture fails
        }
      }
    }
    return this.audioEl;
  }

  setVolume(vol: number) {
    const clamped = Math.max(0, Math.min(1, vol));
    if (this.gainNode) {
      this.gainNode.gain.value = clamped;
    }
    if (this.audioEl) {
      this.audioEl.volume = clamped;
    }
  }

  async playTrack(url?: string, startOffsetSec = 0): Promise<boolean> {
    this.stop();
    const ctx = this.ensureContext();

    if (!url) {
      this.startSynthPreview();
      return true;
    }

    const el = this.ensureAudioElement();
    if (!el) return false;

    try {
      el.src = url;
      el.currentTime = Math.max(0, startOffsetSec);
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      await el.play();
      return true;
    } catch {
      // If browser blocks autoplay or stream fails, fall back gently
      return false;
    }
  }

  pause() {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    this.stopSynthPreview();
  }

  async resume(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (this.audioEl && this.audioEl.src) {
      try {
        await this.audioEl.play();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  stop() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    this.stopSynthPreview();
  }

  getFrequencyBars(barCount = 24): number[] {
    const bars = new Array<number>(barCount).fill(0.08);
    if (!this.analyser) return bars;

    const isAudioPlaying =
      (this.audioEl && !this.audioEl.paused) || this.synthTimer !== null;
    if (!isAudioPlaying) return bars;

    this.analyser.getByteFrequencyData(this.freqData);
    const step = Math.max(1, Math.floor(this.freqData.length / barCount));
    for (let i = 0; i < barCount; i++) {
      const val = this.freqData[Math.min(this.freqData.length - 1, i * step)] / 255;
      bars[i] = Math.max(0.08, Math.min(1, val * 1.15));
    }
    return bars;
  }

  playBuzzerFx() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playSuccessFx() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    });
  }

  private startSynthPreview() {
    const ctx = this.ensureContext();
    if (!ctx || !this.analyser) return;
    const melody = [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63, 293.66];
    let step = 0;

    const triggerNote = () => {
      if (!this.ctx || !this.analyser) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(melody[step % melody.length], now);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(g);
      g.connect(this.analyser);
      osc.start(now);
      osc.stop(now + 0.44);
      step++;
    };

    triggerNote();
    this.synthTimer = window.setInterval(triggerNote, 480);
  }

  private stopSynthPreview() {
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }
}

export const studioAudio = new StudioAudioEngine();
