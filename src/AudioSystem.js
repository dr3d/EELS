export class AudioSystem {
  constructor() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);
    this.masterGain.gain.value = 0; // fade in later
    
    // Low frequency oscillator for unnerving hum
    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'sine';
    this.droneOsc.frequency.value = 45; // Sub-bass, feeling unease
    
    // Add distortion for texture
    this.distortion = this.ctx.createWaveShaper();
    this.distortion.curve = this.makeDistortionCurve(50);
    this.distortion.oversample = '4x';
    
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.8;
    
    this.droneOsc.connect(this.distortion);
    this.distortion.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);
    
    // High-pitched faint ringing
    this.ringOsc = this.ctx.createOscillator();
    this.ringOsc.type = 'triangle';
    this.ringOsc.frequency.value = 4000;
    
    this.ringGain = this.ctx.createGain();
    this.ringGain.gain.value = 0.02; // very subtle
    
    this.ringOsc.connect(this.ringGain);
    this.ringGain.connect(this.masterGain);

    this.droneOsc.start();
    this.ringOsc.start();
  }

  triggerDingle() {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner();
    
    osc.frequency.value = 800 + Math.random() * 2000;
    osc.type = 'triangle';
    panner.pan.value = (Math.random() - 0.5) * 2; // spatial spread

    gain.gain.setValueAtTime(0, this.ctx.currentTime);
    gain.gain.setTargetAtTime(0.02, this.ctx.currentTime, 0.01);
    gain.gain.setTargetAtTime(0, this.ctx.currentTime + 0.1, 0.5);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);
    
    osc.start();
    osc.stop(this.ctx.currentTime + 2);
  }

  triggerSplash() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1; // pure white noise
    }
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300 + Math.random() * 300; // muffled splash

    const gain = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = (Math.random() - 0.5) * 1.5;

    gain.gain.setValueAtTime(0, this.ctx.currentTime);
    gain.gain.setTargetAtTime(0.05, this.ctx.currentTime, 0.02);
    gain.gain.setTargetAtTime(0, this.ctx.currentTime + 0.2, 0.3);

    noiseSource.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);

    noiseSource.start();
  }

  // Create mild distortion to make hum crunchier
  makeDistortionCurve(amount) {
    let k = typeof amount === 'number' ? amount : 50,
      n_samples = 44100,
      curve = new Float32Array(n_samples),
      deg = Math.PI / 180,
      i = 0,
      x;
    for ( ; i < n_samples; ++i ) {
      x = i * 2 / n_samples - 1;
      curve[i] = ( 3 + k ) * x * 20 * deg / ( Math.PI + k * Math.abs(x) );
    }
    return curve;
  }

  start() {
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 2.0);
  }

  stop() {
    this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.5);
  }

  update(time, corruption = 0) {
    if (!this.ctx) return;
    
    // Slow LFO for drone modulation
    const mod = Math.sin(time * 0.1) * 2;
    
    // Pitch natively drops into a guttural growl when crossing into a corrupted coordinate
    const pitchDrop = corruption * 15; // Drops up to 15 Hz in max corruption
    this.droneOsc.frequency.setTargetAtTime(45 + mod - pitchDrop, this.ctx.currentTime, 0.1);
    
    // Ring modulator whines aggressively higher in hostility
    this.ringOsc.frequency.setTargetAtTime(100 + (corruption * 150), this.ctx.currentTime, 1.0);
    this.ringGain.gain.setTargetAtTime(Math.min(0.3, corruption * 0.25) + (Math.sin(time * 0.5) * 0.5 + 0.5) * 0.05, this.ctx.currentTime, 1.0);

    // Distortion violently clamps the waveform based on coordinate hostility
    const distortionAmount = Math.max(0.001, corruption * 400); 
    this.distortion.curve = this.makeDistortionCurve(distortionAmount);
  }
}
