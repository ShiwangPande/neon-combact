
class AudioService {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private volume: number = 0.4;
  
  // Cache buffers to prevent GC stutter
  private shootBuffer: AudioBuffer | null = null;
  private shotgunBuffer: AudioBuffer | null = null;
  private explosionBuffer: AudioBuffer | null = null;
  private footstepBuffer: AudioBuffer | null = null;
  private slideBuffer: AudioBuffer | null = null;
  private meleeSwingBuffer: AudioBuffer | null = null;
  private meleeHitBuffer: AudioBuffer | null = null;

  constructor() {
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      
      this.setupReverb();
      this.pregenerateBuffers();
      
      this.masterGain.connect(this.ctx.destination);
    } catch (e) {
      console.warn("Audio Context not supported");
    }
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx?.currentTime || 0);
    }
  }

  private setupReverb() {
    if (!this.ctx || !this.masterGain) return;
    
    const duration = 1.5;
    const decay = 2.0;
    const rate = this.ctx.sampleRate;
    const length = rate * duration;
    const impulse = this.ctx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    for (let i = 0; i < length; i++) {
      const n = i / length;
      left[i] = (Math.random() * 2 - 1) * Math.pow(1 - n, decay);
      right[i] = (Math.random() * 2 - 1) * Math.pow(1 - n, decay);
    }

    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = impulse;
    
    const reverbGain = this.ctx.createGain();
    reverbGain.gain.value = 0.3; 
    
    this.reverbNode.connect(reverbGain);
    reverbGain.connect(this.masterGain);
  }

  private pregenerateBuffers() {
      if (!this.ctx) return;
      const rate = this.ctx.sampleRate;

      // 1. BAKED SHOOT SOUND (Tone + Noise mixed)
      const shootLen = rate * 0.2;
      this.shootBuffer = this.ctx.createBuffer(1, shootLen, rate);
      const sData = this.shootBuffer.getChannelData(0);
      for(let i=0; i<shootLen; i++) {
          const t = i / rate;
          // Decaying Noise
          const noise = (Math.random() * 2 - 1) * Math.pow(1 - t/0.2, 3);
          // Decaying Tone (Laser-ish)
          const freq = 150 * Math.exp(-t * 20);
          const tone = Math.sin(2 * Math.PI * freq * t) * Math.pow(1 - t/0.2, 2);
          
          sData[i] = (noise * 0.5 + tone * 0.5) * 0.8;
      }

      // 2. BAKED SHOTGUN SOUND
      const shotLen = rate * 0.4;
      this.shotgunBuffer = this.ctx.createBuffer(1, shotLen, rate);
      const shData = this.shotgunBuffer.getChannelData(0);
      for(let i=0; i<shotLen; i++) {
          const t = i / rate;
          const noise = (Math.random() * 2 - 1) * Math.pow(1 - t/0.4, 4);
          const boom = Math.sin(2 * Math.PI * 60 * t) * Math.pow(1 - t/0.4, 2); // Low thud
          shData[i] = (noise * 0.7 + boom * 0.5);
      }

      // 3. EXPLOSION
      const exSize = rate * 1.5;
      this.explosionBuffer = this.ctx.createBuffer(1, exSize, rate);
      const exData = this.explosionBuffer.getChannelData(0);
      for(let i=0; i<exSize; i++) {
           const t = i / rate;
           exData[i] = (Math.random() * 2 - 1) * Math.pow(1 - t/1.5, 3);
      }

      // 4. FOOTSTEP
      this.footstepBuffer = this.ctx.createBuffer(1, rate * 0.05, rate);
      const fData = this.footstepBuffer.getChannelData(0);
      for(let i=0; i<fData.length; i++) fData[i] = (Math.random() * 2 - 1) * 0.5;

      // 5. SLIDE
      const slSize = rate * 0.6;
      this.slideBuffer = this.ctx.createBuffer(1, slSize, rate);
      const slData = this.slideBuffer.getChannelData(0);
      for(let i=0; i<slSize; i++) slData[i] = (Math.random() * 2 - 1) * 0.5;

      // 6. MELEE SWING (White noise sweep)
      const mSize = rate * 0.2;
      this.meleeSwingBuffer = this.ctx.createBuffer(1, mSize, rate);
      const mData = this.meleeSwingBuffer.getChannelData(0);
      for(let i=0; i<mSize; i++) {
          const t = i/rate;
          mData[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI * 10) * Math.pow(1 - t/0.2, 2);
      }

      // 7. MELEE HIT (Low thud)
      const hSize = rate * 0.2;
      this.meleeHitBuffer = this.ctx.createBuffer(1, hSize, rate);
      const hData = this.meleeHitBuffer.getChannelData(0);
      for(let i=0; i<hSize; i++) {
          const t = i/rate;
          hData[i] = (Math.random() * 2 - 1) * 0.5 * Math.pow(1 - t/0.2, 4) + Math.sin(2 * Math.PI * 80 * t) * Math.pow(1 - t/0.2, 2);
      }
  }

  public resume = () => {
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume();
    }
  };

  private playBuffer(buffer: AudioBuffer | null, volume: number = 1.0, rate: number = 1.0, reverb: number = 0) {
      if (!this.ctx || !this.masterGain || !buffer) return;
      
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;

      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      
      source.connect(gain);
      gain.connect(this.masterGain);
      
      if (this.reverbNode && reverb > 0) {
          const send = this.ctx.createGain();
          send.gain.value = reverb;
          gain.connect(send);
          send.connect(this.reverbNode);
      }

      source.start();
  }

  public playShoot = () => {
      // Optimized: Just play the baked buffer. No node graph creation.
      this.playBuffer(this.shootBuffer, 0.6, 1.0 + (Math.random() - 0.5) * 0.1, 0.2);
  };

  public playShotgun = () => {
      this.playBuffer(this.shotgunBuffer, 0.8, 0.9 + (Math.random() - 0.5) * 0.1, 0.4);
  };

  public playExplosion = () => {
      this.playBuffer(this.explosionBuffer, 1.0, 1.0, 0.6);
  };

  public playMeleeSwing = () => {
      this.playBuffer(this.meleeSwingBuffer, 0.5, 1.0 + Math.random()*0.2);
  };

  public playMeleeHit = () => {
      this.playBuffer(this.meleeHitBuffer, 0.8, 0.8 + Math.random()*0.2);
  };

  public playThrow = () => {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.3);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.3);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.3);
  };

  public playPickup = () => {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(800, t);
    osc.frequency.linearRampToValueAtTime(1200, t + 0.1);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.1);
  };

  public playReload = () => {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(600, t);
    osc.frequency.exponentialRampToValueAtTime(200, t + 0.2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.1, t);
    // Fix: Exponential ramp cannot go to 0. Use 0.01.
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.2);
  };

  public playFootstep = (isRunning: boolean) => {
      this.playBuffer(this.footstepBuffer, isRunning ? 0.3 : 0.15, 1.0 + (Math.random()-0.5)*0.2);
  };

  public playEnemyHit = (isCritical: boolean = false) => {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const pitchVariance = (Math.random() - 0.5) * 100;
    const osc = this.ctx.createOscillator();
    osc.type = isCritical ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime((isCritical ? 800 : 200) + pitchVariance, t);
    osc.frequency.linearRampToValueAtTime((isCritical ? 400 : 100) + pitchVariance, t + 0.1);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.1);
  };

  public playSlide = () => {
      this.playBuffer(this.slideBuffer, 0.4);
  };

  public playJump = (isWallJump: boolean = false) => {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isWallJump ? 400 : 200, t);
    osc.frequency.linearRampToValueAtTime(isWallJump ? 600 : 400, t + 0.2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.2);
  };

  public playAmbience = () => {
    if (!this.ctx) return;
    const osc1 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc1.frequency.value = 60;
    gain.gain.value = 0.05;
    osc1.connect(gain);
    gain.connect(this.masterGain!);
    osc1.start();
  }
}

export const audioService = new AudioService();
