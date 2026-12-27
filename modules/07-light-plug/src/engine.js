// Pattern math. Pure, so the simulator, the tests and the firmware template agree.
// firmware.js carries the same formulas in C++; change both together.
export const PATTERNS = ['steady', 'chase', 'wave', 'fade', 'twinkle', 'strobe', 'music'];
export const BANDS = ['bass', 'mid', 'high'];
/** What the leader plug listens to. The order is the firmware's AUDIO_IN number. */
export const INPUTS = ['none', 'mic', 'line'];
export const MAX_STROBE_HZ = 3;
export const SNAP_AT = 0.5;

export const defaultPlugs = () => Array.from({ length: 8 }, (_, i) => ({
  name: ['Left roof', 'Right roof', 'Gutter', 'Windows', 'Door', 'Left bush', 'Right bush', 'Tree'][i],
  role: i === 0 ? 'leader' : 'follower',
  snap: false,
  band: i < 2 ? 0 : i < 5 ? 1 : 2,
}));

const frac = x => x - Math.floor(x);
const hash = (a, b) => { let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h >>> 24) / 255; };

/** Level 0..1 for plug i of n at t seconds. `bands` is [bass, mid, high], each 0..1. */
export function level(pattern, i, n, t, bpm, bands, band) {
  const beats = t * bpm / 60;
  switch (pattern) {
    case 'steady': return 1;
    case 'chase': { const d = frac((beats - i) / n) * n; return d < 1 ? 1 : Math.max(0, 1 - (d - 1) * 0.7); }
    case 'wave': return 0.5 + 0.5 * Math.sin(2 * Math.PI * (beats / 4 - i / n));
    case 'fade': return 0.5 - 0.5 * Math.cos(2 * Math.PI * beats / 8);
    case 'twinkle': { const s = Math.floor(beats * 2), f = frac(beats * 2); return hash(i, s) * (1 - f) + hash(i, s + 1) * f; }
    case 'strobe': { const hz = Math.min(MAX_STROBE_HZ, bpm / 60); return frac(t * hz) < 0.25 ? 1 : 0; }
    case 'music': return bands[band];
  }
  return 0;
}

export function frame(scene, plugs, t, bands) {
  return plugs.map((p, i) => {
    const v = level(scene.pattern, i, plugs.length, t, scene.bpm, bands, p.band);
    // Snap strands are only ever fully on or fully off.
    return p.snap ? (v >= SNAP_AT ? 1 : 0) : v * scene.brightness;
  });
}

// ---- audio: log-ish band energy, auto gain, fast attack and slow release
const RANGES = [[30, 160], [160, 2000], [2000, 12000]];
export function bandEnergy(bins, sampleRate) {
  const hz = sampleRate / 2 / bins.length;
  return RANGES.map(([lo, hi]) => {
    const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(bins.length, Math.ceil(hi / hz));
    let s = 0; for (let k = a; k < b; k++) s += bins[k];
    return s / (b - a) / 255;
  });
}
export class Follower {
  constructor() { this.peak = [0.15, 0.15, 0.15]; this.out = [0, 0, 0]; }
  push(e, dt) {
    for (let k = 0; k < 3; k++) {
      this.peak[k] = Math.max(e[k], 0.15, this.peak[k] * Math.exp(-dt / 6));
      const v = Math.pow(Math.min(1, e[k] / this.peak[k]), 2);
      this.out[k] = v > this.out[k] ? v : this.out[k] * Math.exp(-dt / 0.12);
    }
    return this.out;
  }
}
