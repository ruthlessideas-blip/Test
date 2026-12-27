// A house at night with one strand per plug, in a 1000 x 460 space.
const line = (pts, n) => {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), total = seg.reduce((a, b) => a + b);
  return Array.from({ length: n }, (_, k) => { let d = total * k / (n - 1), i = 0; while (i < seg.length - 1 && d > seg[i]) d -= seg[i++]; const f = d / seg[i], a = pts[i], b = pts[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + Math.sin(k * 1.7) * 2.5]; });
};
const bush = (cx, cy, rx, ry, n) => Array.from({ length: n }, (_, k) => { const a = k * 2.39996, r = Math.sqrt((k + 0.5) / n); return [cx + Math.cos(a) * r * rx, cy - Math.abs(Math.sin(a) * r * ry)]; });
const tree = Array.from({ length: 60 }, (_, k) => { const f = k / 59, w = 12 + f * 72; return [872 + Math.sin(f * 34) * w, 130 + f * 236]; });
const STRANDS = [
  line([[215, 220], [420, 90]], 26), line([[420, 90], [625, 220]], 26), line([[625, 226], [770, 226]], 18),
  [...line([[270, 262], [350, 262], [350, 332], [270, 332], [270, 262]], 24), ...line([[665, 268], [735, 268], [735, 330], [665, 330], [665, 268]], 20)],
  line([[440, 392], [440, 286], [520, 286], [520, 392]], 26),
  bush(290, 394, 62, 44, 34), bush(620, 394, 62, 44, 34), tree,
];
const COLORS = ['#ffd27a', '#ff5a4d', '#59c36a', '#5aa2ff'];

export function drawHouse(cv, levels) {
  const dpr = Math.min(2, devicePixelRatio), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'), s = Math.min(w / 1000, h / 460) * dpr;
  g.setTransform(1, 0, 0, 1, 0, 0);
  const sky = g.createLinearGradient(0, 0, 0, cv.height); sky.addColorStop(0, '#0b1424'); sky.addColorStop(1, '#1d2b40'); g.fillStyle = sky; g.fillRect(0, 0, cv.width, cv.height);
  g.setTransform(s, 0, 0, s, (cv.width - 1000 * s) / 2, cv.height - 460 * s);
  g.fillStyle = '#c9d6e6'; g.fillRect(-3000, 392, 7000, 80);
  g.fillStyle = '#26303f'; g.fillRect(235, 214, 535, 178);
  g.fillStyle = '#151c28'; g.beginPath(); g.moveTo(205, 222); g.lineTo(420, 84); g.lineTo(635, 222); g.fill(); g.fillRect(600, 206, 182, 18);
  g.fillStyle = '#0f151f'; g.fillRect(274, 266, 72, 62); g.fillRect(669, 272, 62, 54); g.fillStyle = '#4a2a24'; g.fillRect(446, 292, 68, 100);
  g.fillStyle = '#16301f'; for (const x of [290, 620]) { g.beginPath(); g.ellipse(x, 394, 68, 50, 0, Math.PI, 0); g.fill(); }
  g.beginPath(); g.moveTo(872, 108); g.lineTo(966, 374); g.lineTo(778, 374); g.fill(); g.fillStyle = '#3b2a20'; g.fillRect(863, 374, 18, 20);
  STRANDS.forEach((pts, i) => {
    const v = levels[i];
    pts.forEach(([x, y], k) => {
      const c = i < 3 ? COLORS[0] : COLORS[k % 4];
      g.fillStyle = '#4b5768'; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill();
      if (v < 0.02) return;
      g.globalCompositeOperation = 'lighter'; g.fillStyle = c;
      g.globalAlpha = v * 0.13; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill();
      g.globalAlpha = v * 0.25; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = v; g.beginPath(); g.arc(x, y, 2.8, 0, 7); g.fill(); g.globalAlpha = 1;
    });
  });
}
