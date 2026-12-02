// Synthesised sound: no audio files, everything is built with WebAudio when
// the player first interacts. Engine hum follows speed, plus skid, beeps,
// checkpoint chimes and a finish fanfare. All of it can be muted.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf;
      skidSrc.loop = true;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 800;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSrc.start();
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, dur, type, vol, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    /** Call from the first user gesture; browsers need one before audio. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') void ctx.resume();
    },
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    /** Continuous engine + skid levels, called every frame while racing. */
    drive(speedRatio, skidding, racing) {
      if (!ctx || muted || !racing) {
        if (engineGain) engineGain.gain.value = 0;
        if (skidGain) skidGain.gain.value = 0;
        return;
      }
      const f = 55 + speedRatio * 165;
      engineOsc.frequency.value = f;
      engineOsc2.frequency.value = f * 1.5 + 3;
      engineGain.gain.value = 0.045 + speedRatio * 0.05;
      skidGain.gain.value = skidding ? 0.05 : 0;
    },
    beep(final) {
      blip(final ? 880 : 440, 0.16, 'sine', 0.22);
    },
    go() {
      blip(880, 0.35, 'sine', 0.25);
    },
    checkpoint() {
      blip(660, 0.1, 'triangle', 0.16);
      blip(990, 0.14, 'triangle', 0.16, 0.08);
    },
    lap() {
      blip(523, 0.12, 'triangle', 0.2);
      blip(659, 0.12, 'triangle', 0.2, 0.1);
      blip(784, 0.22, 'triangle', 0.2, 0.2);
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.28, 'triangle', 0.2, i * 0.13));
    },
    thud() {
      blip(90, 0.12, 'sine', 0.25);
    },
  };
}
