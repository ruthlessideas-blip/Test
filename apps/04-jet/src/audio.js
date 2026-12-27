// Pass 9: engine and wind made from noise and oscillators, no sound files.
export class Engine {
  start() {
    if (this.ctx) return this.ctx.resume(); const c = this.ctx = new AudioContext(), out = this.out = c.createGain(); out.gain.value = 0.35; out.connect(c.destination);
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q, g) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gn.gain.value = g; s.connect(fl).connect(gn).connect(out); s.start(); return [fl, gn]; };
    this.roar = noise('lowpass', 260, 0.8, 0.7); this.wind = noise('bandpass', 1400, 0.6, 0.05);
    this.whine = c.createOscillator(); this.wg = c.createGain(); this.whine.type = 'sawtooth'; this.wg.gain.value = 0.012; this.whine.connect(this.wg).connect(out); this.whine.start();
  }
  set(speed, boost) { if (!this.ctx) return; const t = this.ctx.currentTime, k = speed / 330, p = (a, v) => a.setTargetAtTime(v, t, 0.15); p(this.roar[0].frequency, 180 + k * 420 + (boost ? 350 : 0)); p(this.roar[1].gain, 0.4 + k * 0.6); p(this.wind[0].frequency, 700 + k * 2200); p(this.wind[1].gain, k * k * 0.22); p(this.whine.frequency, 500 + k * 900); }
  mute(m) { if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx.currentTime, 0.05); }
}
