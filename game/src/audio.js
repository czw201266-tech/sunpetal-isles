// audio.js — every sound is synthesised with WebAudio: wind, birdsong,
// footsteps, chimes, splashes and a slow pad progression. No audio files.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let chordTimer = 0;
  let birdTimer = 2;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startWind();
    return true;
  }

  function startWind() {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.07;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    lfo.start();
  }

  function tone(freq, duration, { type = 'sine', volume = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noiseBurst(duration, volume, filterFreq) {
    if (!ctx) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }

  const CHORDS = [
    [261.6, 329.6, 392.0],   // C
    [220.0, 261.6, 329.6],   // Am
    [174.6, 220.0, 261.6],   // F
    [196.0, 246.9, 293.7],   // G
  ];
  let chordIndex = 0;

  return {
    unlock() { ensureStarted(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    footstep(running) { noiseBurst(0.09, running ? 0.11 : 0.07, 320); },
    splash() { noiseBurst(0.35, 0.16, 900); },
    jump() { tone(300, 0.18, { type: 'triangle', volume: 0.08, slideTo: 520 }); },
    collect(step = 0) {
      const scale = [523.3, 587.3, 659.3, 784.0, 880.0, 1046.5];
      tone(scale[Math.min(step, scale.length - 1)], 0.5, { type: 'triangle', volume: 0.18 });
      tone(scale[Math.min(step, scale.length - 1)] * 2, 0.35, { volume: 0.06, delay: 0.05 });
    },
    shard() {
      tone(1318.5, 0.6, { type: 'triangle', volume: 0.14 });
      tone(1760, 0.8, { volume: 0.08, delay: 0.09 });
    },
    brazierLit() {
      noiseBurst(0.7, 0.2, 600);
      tone(392, 0.9, { type: 'triangle', volume: 0.14, slideTo: 587.3 });
    },
    questComplete() {
      [523.3, 659.3, 784.0, 1046.5].forEach((freq, i) =>
        tone(freq, 0.85, { type: 'triangle', volume: 0.16, delay: i * 0.13 }));
    },
    finale() {
      [261.6, 329.6, 392.0, 523.3, 659.3, 784.0, 1046.5].forEach((freq, i) =>
        tone(freq, 1.6, { type: 'triangle', volume: 0.17, delay: i * 0.16 }));
      noiseBurst(1.4, 0.1, 1400);
    },
    talk() { tone(440 + Math.random() * 120, 0.12, { type: 'triangle', volume: 0.07 }); },
    update(dt, daylight) {
      if (!ctx || muted) return;
      chordTimer -= dt;
      if (chordTimer <= 0) {
        chordTimer = 7;
        const chord = CHORDS[chordIndex % CHORDS.length];
        chordIndex++;
        for (const freq of chord) tone(freq, 7.5, { type: 'triangle', volume: 0.028 });
        tone(chord[0] / 2, 7.5, { volume: 0.035 });
      }
      birdTimer -= dt;
      if (birdTimer <= 0) {
        birdTimer = 2.5 + Math.random() * 5;
        if (daylight > 0.45) {
          const base = 2400 + Math.random() * 1400;
          tone(base, 0.16, { volume: 0.035, slideTo: base * 1.25 });
          tone(base * 1.1, 0.14, { volume: 0.03, delay: 0.2, slideTo: base * 0.9 });
        }
      }
    },
  };
}
