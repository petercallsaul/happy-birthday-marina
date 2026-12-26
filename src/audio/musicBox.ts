/**
 * Pure Web Audio API music-box & interaction synthesizer.
 * Muted by default until explicitly enabled by the visitor.
 */
interface MelodyNote {
  freq: number;
  beats: number;
}

// Traditional birthday melody in warm F major (music-box register)
const MELODY: ReadonlyArray<MelodyNote> = [
  { freq: 392.0, beats: 0.75 },
  { freq: 392.0, beats: 0.25 },
  { freq: 440.0, beats: 1.0 },
  { freq: 392.0, beats: 1.0 },
  { freq: 523.25, beats: 1.0 },
  { freq: 493.88, beats: 2.0 },

  { freq: 392.0, beats: 0.75 },
  { freq: 392.0, beats: 0.25 },
  { freq: 440.0, beats: 1.0 },
  { freq: 392.0, beats: 1.0 },
  { freq: 587.33, beats: 1.0 },
  { freq: 523.25, beats: 2.0 },

  { freq: 392.0, beats: 0.75 },
  { freq: 392.0, beats: 0.25 },
  { freq: 783.99, beats: 1.0 },
  { freq: 659.25, beats: 1.0 },
  { freq: 523.25, beats: 1.0 },
  { freq: 493.88, beats: 1.0 },
  { freq: 440.0, beats: 1.6 },

  { freq: 698.46, beats: 0.75 },
  { freq: 698.46, beats: 0.25 },
  { freq: 659.25, beats: 1.0 },
  { freq: 523.25, beats: 1.0 },
  { freq: 587.33, beats: 1.0 },
  { freq: 523.25, beats: 2.5 },
];

export class MusicBoxAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = false;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private noteIndex = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.22;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public async toggle(): Promise<boolean> {
    if (this.enabled) {
      this.enabled = false;
      this.stopLoop();
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    try {
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
    } catch {
      return false;
    }

    this.enabled = true;
    this.masterGain.gain.setTargetAtTime(0.22, ctx.currentTime, 0.08);
    this.scheduleNext();
    return true;
  }

  private playBellTone(freq: number, durationSec: number, gainPeak = 0.25): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = "triangle";
    overtone.frequency.setValueAtTime(freq * 2.0, now);
    overGain.gain.setValueAtTime(0.18, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gainPeak, now + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(env);
    overtone.connect(overGain);
    overGain.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + durationSec + 0.05);
    overtone.stop(now + durationSec + 0.05);
  }

  private scheduleNext(): void {
    if (!this.enabled) return;
    const note = MELODY[this.noteIndex];
    const beatMs = 540;
    const holdSec = Math.max(0.9, (note.beats * beatMs) / 1000 * 1.65);

    this.playBellTone(note.freq, holdSec, 0.2);

    this.noteIndex = (this.noteIndex + 1) % MELODY.length;
    const extraPause = this.noteIndex === 0 ? 1800 : 0;

    this.timerId = setTimeout(() => {
      this.scheduleNext();
    }, note.beats * beatMs + extraPause);
  }

  private stopLoop(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  public playGlassChime(ascending = true): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    const notes = ascending ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 659.25, 523.25];
    notes.forEach((freq, i) => {
      setTimeout(() => {
        if (this.enabled) this.playBellTone(freq, 1.35, 0.14);
      }, i * 55);
    });
  }

  public playCandleWish(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== "running") return;

    // Whisper-soft filtered breath burst
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.45);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = Math.sin((i / length) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, this.ctx.currentTime);
    filter.Q.setValueAtTime(1.2, this.ctx.currentTime);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.44);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noise.start();

    // Warm ascending harmonic sparkle
    const chord = [523.25, 659.25, 783.99, 987.77, 1174.66];
    chord.forEach((freq, idx) => {
      setTimeout(() => {
        if (this.enabled) this.playBellTone(freq, 1.9, 0.16);
      }, 120 + idx * 70);
    });
  }

  public dispose(): void {
    this.enabled = false;
    this.stopLoop();
    if (this.ctx) {
      this.ctx.close().catch(() => {
        // Ignore close errors during unload
      });
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
