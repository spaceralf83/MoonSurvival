export interface AudioFrameContext {
  dtSec: number;
  inSupplyZone: boolean;
  isGrounded: boolean;
  playerSpeed: number;
  jetpackActive: boolean;
  isMining: boolean;
  inRover: boolean;
  roverSpeed: number;
  lowVitalWarning: boolean;
}

/**
 * 100% offline procedural Web Audio API sound engine for MoonSurvival.
 * Zero external MP3/OGG asset downloads (0 KB PWA overhead):
 * - In lunar vacuum: low-pass muffled suit-transmitted vibrations (regolith boot steps,
 *   subtle EVA rebreather hum, thruster hiss, mining cutter resonance, Rover electric drive)
 * - Inside pressurized Habitat/Lander supply zone: opens master low-pass filter and introduces
 *   a gentle pressurized cabin circulation hum.
 */
export class LunarAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private acousticFilter: BiquadFilterNode | null = null;
  private cabinHumGain: GainNode | null = null;
  private jetpackGain: GainNode | null = null;
  private miningGain: GainNode | null = null;
  private miningOsc: OscillatorNode | null = null;
  private roverGain: GainNode | null = null;
  private roverOsc: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private volume = 0.65;
  private initialized = false;
  private stepAccum = 0;
  private warningTimer = 0;

  constructor() {
    this.bindAutoUnlock();
  }

  private readonly onFirstGesture = () => {
    this.ensureInitialized();
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  };

  private bindAutoUnlock(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('pointerdown', this.onFirstGesture, { passive: true });
    window.addEventListener('keydown', this.onFirstGesture, { passive: true });
  }

  private ensureInitialized(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master acoustic low-pass filter: muffled (~260 Hz) in lunar vacuum, open (~2400 Hz) in pressurized Habitat
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 280;
      filter.Q.value = 0.7;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;

      filter.connect(master);
      master.connect(ctx.destination);

      this.acousticFilter = filter;
      this.masterGain = master;

      // Shared 2-second procedural white noise buffer for footsteps, thrusters, and regolith crunch
      const bufferLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      // 1. Subtle EVA suit / pressurized cabin background hum
      const cabinOsc = ctx.createOscillator();
      cabinOsc.type = 'sine';
      cabinOsc.frequency.value = 72;
      const cabinGain = ctx.createGain();
      cabinGain.gain.value = 0.015;
      cabinOsc.connect(cabinGain);
      cabinGain.connect(filter);
      cabinOsc.start();
      this.cabinHumGain = cabinGain;

      // 2. Continuous EVA Jetpack thruster noise (modulated via gain)
      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = noiseBuf;
      jetSrc.loop = true;
      const jetFilter = ctx.createBiquadFilter();
      jetFilter.type = 'bandpass';
      jetFilter.frequency.value = 320;
      jetFilter.Q.value = 1.2;
      const jetGain = ctx.createGain();
      jetGain.gain.value = 0;
      jetSrc.connect(jetFilter);
      jetFilter.connect(jetGain);
      jetGain.connect(filter);
      jetSrc.start();
      this.jetpackGain = jetGain;

      // 3. Mechanical rotary core drill motor + rock grinding rumble
      const mineOsc = ctx.createOscillator();
      mineOsc.type = 'sawtooth';
      mineOsc.frequency.value = 68;
      const mineFilter = ctx.createBiquadFilter();
      mineFilter.type = 'bandpass';
      mineFilter.frequency.value = 210;
      mineFilter.Q.value = 2.4;
      const mineGain = ctx.createGain();
      mineGain.gain.value = 0;
      mineOsc.connect(mineFilter);
      mineFilter.connect(mineGain);
      mineGain.connect(filter);
      mineOsc.start();
      this.miningOsc = mineOsc;
      this.miningGain = mineGain;

      // 4. Lunar Rover electric wheel-hub motor whine
      const roverOsc = ctx.createOscillator();
      roverOsc.type = 'triangle';
      roverOsc.frequency.value = 90;
      const roverGain = ctx.createGain();
      roverGain.gain.value = 0;
      roverOsc.connect(roverGain);
      roverGain.connect(filter);
      roverOsc.start();
      this.roverOsc = roverOsc;
      this.roverGain = roverGain;

      this.initialized = true;
    } catch {
      // Ignore audio initialization failures in headless/restricted environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Plays a short suit-transmitted regolith boot step crunch. */
  private playFootstep(): void {
    if (!this.ctx || !this.acousticFilter || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 180 + Math.random() * 80;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.acousticFilter);
    src.start(now, Math.random() * 1.2, 0.15);
  }

  /** Plays a tactile metallic lock-in thud when constructing/dismantling a base module. */
  public playBuildChime(dismantle = false): void {
    if (!this.ctx || !this.acousticFilter || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(dismantle ? 260 : 180, now);
    osc.frequency.exponentialRampToValueAtTime(dismantle ? 110 : 340, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(this.acousticFilter);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Plays a crisp telemetry chime on harvesting a lunar resource vein or crafting. */
  public playPickupChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.07);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playWarningPing(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Updates continuous acoustic environment (vacuum vs. pressurized habitat filter,
   * footsteps, jetpack, mining laser, Rover electric drive, and low-vital warning pings).
   */
  public update(frame: AudioFrameContext): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // 1. Vacuum vs Pressurized Habitat acoustic filter transition
    const targetCutoff = frame.inSupplyZone ? 2400 : frame.inRover ? 950 : 280;
    this.acousticFilter?.frequency.setTargetAtTime(targetCutoff, now, 0.25);

    const targetCabinGain = frame.inSupplyZone ? 0.045 : frame.inRover ? 0.028 : 0.014;
    this.cabinHumGain?.gain.setTargetAtTime(targetCabinGain, now, 0.25);

    // 2. EVA suit boot footsteps on regolith
    if (!frame.inRover && frame.isGrounded && frame.playerSpeed > 0.7) {
      this.stepAccum += frame.dtSec * (0.9 + frame.playerSpeed * 0.26);
      if (this.stepAccum >= 1.0) {
        this.stepAccum = 0;
        this.playFootstep();
      }
    } else {
      this.stepAccum = 0.5;
    }

    // 3. EVA Jetpack thruster hiss
    this.jetpackGain?.gain.setTargetAtTime(frame.jetpackActive ? 0.14 : 0, now, 0.06);

    // 4. Mechanical rotary core drill rumble
    if (this.miningGain && this.miningOsc) {
      this.miningGain.gain.setTargetAtTime(frame.isMining ? 0.11 : 0, now, 0.04);
      if (frame.isMining) {
        this.miningOsc.frequency.setTargetAtTime(64 + Math.sin(now * 46) * 18, now, 0.02);
      }
    }

    // 5. Rover electric hub-motor pitch scaling with speed
    if (this.roverGain && this.roverOsc) {
      const speedNorm = Math.min(1, Math.abs(frame.roverSpeed) / 14);
      const active = frame.inRover && speedNorm > 0.03;
      this.roverGain.gain.setTargetAtTime(active ? 0.03 + speedNorm * 0.07 : 0, now, 0.08);
      this.roverOsc.frequency.setTargetAtTime(75 + speedNorm * 195, now, 0.08);
    }

    // 6. Periodic subtle cockpit chime when O2 or Power is critically low
    if (frame.lowVitalWarning) {
      this.warningTimer += frame.dtSec;
      if (this.warningTimer >= 3.5) {
        this.warningTimer = 0;
        this.playWarningPing();
      }
    } else {
      this.warningTimer = 2.5;
    }
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.onFirstGesture);
      window.removeEventListener('keydown', this.onFirstGesture);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
