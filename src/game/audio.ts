/** Audio manager for MRT Rush Hour: procedural Web Audio SFX + extracted MP3 music and clips. */
const BG_MUSIC_URL = '/assets/aistudio/bg_music.mp3';
const LOSE_CLIP_URL = '/assets/aistudio/lose_clip.mp3';
const WIN_CLIP_URL = '/assets/aistudio/win_clip.mp3';

const BG_NORMAL_VOL = 0.36;
const BG_DUCKED_VOL = 0.06;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private bgAudio: HTMLAudioElement | null = null;
  private loseAudio: HTMLAudioElement | null = null;
  private winAudio: HTMLAudioElement | null = null;

  private ensureMedia(): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    if (!this.bgAudio) {
      const bg = new Audio(BG_MUSIC_URL);
      bg.loop = true;
      bg.preload = 'auto';
      bg.volume = BG_NORMAL_VOL;
      bg.muted = this.muted;
      this.bgAudio = bg;
    }
    if (!this.loseAudio) {
      const lose = new Audio(LOSE_CLIP_URL);
      lose.loop = false;
      lose.preload = 'auto';
      lose.volume = 0.85;
      lose.muted = this.muted;
      lose.addEventListener('ended', () => this.restoreBgVolume());
      this.loseAudio = lose;
    }
    if (!this.winAudio) {
      const win = new Audio(WIN_CLIP_URL);
      win.loop = false;
      win.preload = 'auto';
      win.volume = 0.88;
      win.muted = this.muted;
      win.addEventListener('ended', () => this.restoreBgVolume());
      this.winAudio = win;
    }
  }

  private restoreBgVolume(): void {
    const losePlaying = this.loseAudio ? !this.loseAudio.paused && !this.loseAudio.ended : false;
    const winPlaying = this.winAudio ? !this.winAudio.paused && !this.winAudio.ended : false;
    if (this.bgAudio && !losePlaying && !winPlaying) {
      this.bgAudio.volume = BG_NORMAL_VOL;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isBgPlaying(): boolean {
    return Boolean(this.bgAudio && !this.bgAudio.paused && !this.bgAudio.ended);
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.bgAudio) this.bgAudio.muted = m;
    if (this.loseAudio) this.loseAudio.muted = m;
    if (this.winAudio) this.winAudio.muted = m;
    if (m) {
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore speech synthesis errors
      }
    } else {
      this.startBgMusic();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public startBgMusic(): void {
    this.ensureMedia();
    if (!this.bgAudio) return;
    this.bgAudio.muted = this.muted;
    this.restoreBgVolume();
    if (!this.muted && this.bgAudio.paused) {
      this.bgAudio.play().catch(() => {
        // Browser blocked autoplay until first user interaction
      });
    }
  }

  public restartBgMusic(): void {
    this.ensureMedia();
    this.stopEndClips();
    if (!this.bgAudio) return;
    this.bgAudio.currentTime = 0;
    this.bgAudio.muted = this.muted;
    this.bgAudio.volume = BG_NORMAL_VOL;
    if (!this.muted) {
      this.bgAudio.play().catch(() => {
        // Browser blocked autoplay until first user interaction
      });
    }
  }

  public stopEndClips(): void {
    if (this.loseAudio) {
      this.loseAudio.pause();
      this.loseAudio.currentTime = 0;
    }
    if (this.winAudio) {
      this.winAudio.pause();
      this.winAudio.currentTime = 0;
    }
    if (this.bgAudio) {
      this.bgAudio.volume = BG_NORMAL_VOL;
    }
  }

  public playLoseClip(): void {
    this.ensureMedia();
    if (this.muted || !this.loseAudio) return;
    if (this.winAudio) {
      this.winAudio.pause();
      this.winAudio.currentTime = 0;
    }
    if (this.bgAudio) {
      this.bgAudio.volume = BG_DUCKED_VOL;
    }
    this.loseAudio.muted = false;
    this.loseAudio.currentTime = 0;
    this.loseAudio.play().catch(() => {
      this.restoreBgVolume();
    });
  }

  public playWinClip(): void {
    this.ensureMedia();
    if (this.muted || !this.winAudio) return;
    if (this.loseAudio) {
      this.loseAudio.pause();
      this.loseAudio.currentTime = 0;
    }
    if (this.bgAudio) {
      this.bgAudio.volume = BG_DUCKED_VOL;
    }
    this.winAudio.muted = false;
    this.winAudio.currentTime = 0;
    this.winAudio.play().catch(() => {
      this.restoreBgVolume();
    });
  }

  public dispose(): void {
    const clean = (audio: HTMLAudioElement | null) => {
      if (!audio) return;
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    };
    clean(this.bgAudio);
    clean(this.loseAudio);
    clean(this.winAudio);
    this.bgAudio = null;
    this.loseAudio = null;
    this.winAudio = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.12,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, gainPeak = 0.08, delay = 0, filterFreq = 1400): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime + delay);
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    const now = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playSelect(): void {
    this.tone(520, 0.06, 'square', 0.045, 0, 620);
  }

  public playRotate(): void {
    this.tone(420, 0.055, 'triangle', 0.08, 0, 580);
  }

  public playUndo(): void {
    this.tone(460, 0.09, 'triangle', 0.08, 0, 290);
  }

  public playInvalid(): void {
    this.tone(180, 0.12, 'sawtooth', 0.07, 0, 140);
  }

  public playBoboShout(skipSpeech = false): void {
    if (this.muted) return;
    // Punchy comedic horn drop behind the shout
    this.tone(260, 0.16, 'sawtooth', 0.09, 0, 120);
    this.tone(195, 0.2, 'square', 0.06, 0.09, 98);
    if (skipSpeech) return;
    // Spoken/shouted "BOBO!" via browser SpeechSynthesis (zero external audio files)
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance('BOBO!');
        utter.rate = 1.25;
        utter.pitch = 0.85;
        utter.volume = 0.95;
        // Prefer Filipino / English voice if present for punchier delivery
        const voices = window.speechSynthesis.getVoices();
        const pick = voices.find((v) => /fil|tl|en-ph/i.test(v.lang)) ?? voices.find((v) => /en/i.test(v.lang));
        if (pick) utter.voice = pick;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // ignore if speech synthesis is blocked
    }
  }

  public playTimeBonus(): void {
    this.tone(740, 0.1, 'triangle', 0.09, 0, 988);
    this.tone(1174.66, 0.18, 'triangle', 0.1, 0.08);
  }

  public playBoard(comboIndex: number): void {
    // Tactile block thud + climbing chime
    this.tone(145, 0.1, 'triangle', 0.16, 0, 72);
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const base = pentatonic[comboIndex % pentatonic.length];
    this.tone(base, 0.14, 'triangle', 0.09, 0.03);
  }

  public playPriorityBonus(): void {
    this.tone(659.25, 0.14, 'triangle', 0.1, 0);
    this.tone(880, 0.16, 'triangle', 0.1, 0.07);
    this.tone(1174.66, 0.24, 'triangle', 0.12, 0.14);
  }

  public playRowComplete(): void {
    this.tone(523.25, 0.12, 'square', 0.045, 0);
    this.tone(659.25, 0.12, 'square', 0.045, 0.06);
    this.tone(783.99, 0.16, 'square', 0.05, 0.12);
    this.tone(1046.5, 0.26, 'triangle', 0.1, 0.18);
  }

  public playSqueeze(): void {
    // Comedic MRT push + brief horn cheer
    this.tone(240, 0.18, 'sawtooth', 0.06, 0, 460);
    this.tone(523.25, 0.14, 'triangle', 0.09, 0.12);
    this.tone(659.25, 0.22, 'triangle', 0.1, 0.2);
  }

  public playArrivalChime(): void {
    // Classic MRT two-tone chime
    this.tone(587.33, 0.35, 'sine', 0.11, 0);
    this.tone(440, 0.52, 'sine', 0.11, 0.26);
  }

  public playDoorWarningBeep(): void {
    this.tone(880, 0.09, 'square', 0.055, 0);
  }

  public playDoorsClosing(): void {
    this.tone(880, 0.08, 'square', 0.055, 0);
    this.tone(880, 0.08, 'square', 0.055, 0.18);
    this.noiseBurst(0.45, 0.09, 0.26, 1800); // pneumatic hiss
    this.tone(120, 0.2, 'triangle', 0.12, 0.62, 65); // door latch thump
  }

  public playTrainDepart(): void {
    // Electric traction motor rising hum
    this.tone(95, 2.2, 'sawtooth', 0.05, 0, 340);
    this.tone(190, 2.2, 'triangle', 0.055, 0.1, 620);
    this.noiseBurst(1.6, 0.04, 0.2, 700);
  }

  public playVictoryFanfare(): void {
    this.tone(523.25, 0.15, 'triangle', 0.1, 0);
    this.tone(659.25, 0.15, 'triangle', 0.1, 0.11);
    this.tone(783.99, 0.18, 'triangle', 0.11, 0.22);
    this.tone(1046.5, 0.42, 'triangle', 0.13, 0.34);
  }
}
