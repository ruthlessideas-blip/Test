import { strToU8, zipSync } from 'fflate';
import { BANDS, bandEnergy, defaultPlugs, Follower, frame, PATTERNS } from './engine.js';
import { CONTROL, files, SERVICE } from './firmware.js';
import { drawHouse } from './house.js';

const $ = id => document.getElementById(id);
const KEY = 'light-plug';
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const scene = { pattern: 'chase', bpm: 110, brightness: 0.9, input: 'mic', artnet: false, ...saved.scene };
const plugs = saved.plugs?.length === 8 ? saved.plugs : defaultPlugs();
const save = () => localStorage.setItem(KEY, JSON.stringify({ scene, plugs }));

// ---- hardware
let control = null, sending = false;
async function send(...bytes) {
  if (!control || sending) return;
  sending = true;
  try { await control.writeValueWithoutResponse(new Uint8Array(bytes)); } catch { /* the disconnect event reports it */ }
  sending = false;
}
async function sendSure(...bytes) { while (sending) await new Promise(r => setTimeout(r, 5)); await send(...bytes); }
const sendScene = () => sendSure(1, PATTERNS.indexOf(scene.pattern), scene.bpm, Math.round(scene.brightness * 255));
const sendPlug = i => sendSure(3, i, plugs[i].snap ? 1 : 0, plugs[i].band);

$('ble').onclick = async () => {
  if (!navigator.bluetooth) return say('This browser has no Web Bluetooth. Use Chrome on Android, Windows or Mac.');
  try {
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
    dev.addEventListener('gattserverdisconnected', () => { control = null; say('Leader plug disconnected. Simulator still running.'); });
    const svc = await (await dev.gatt.connect()).getPrimaryService(SERVICE);
    control = await svc.getCharacteristic(CONTROL);
    await sendScene();
    for (let i = 0; i < plugs.length; i++) await sendPlug(i);
    say('Leader plug connected.');
  } catch (e) { if (e.name !== 'NotFoundError') say('Could not connect: ' + e.message); }
};
const say = t => { $('status').textContent = t; };

// ---- audio
let ctx, analyser, bins, source = null, stopSource = null;
const follow = new Follower();
let bands = [0, 0, 0];
function audio() {
  if (!ctx) { ctx = new AudioContext(); analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0; bins = new Uint8Array(analyser.frequencyBinCount); }
  return ctx.resume();
}
function stop() { stopSource?.(); stopSource = source = null; $('mic').textContent = 'Use microphone'; $('demo').textContent = 'Play test beat'; }
function started(name, stopper) { source = name; stopSource = stopper; $(name).textContent = 'Stop'; scene.pattern = 'music'; controls(); sendScene(); save(); }

$('mic').onclick = async () => {
  if (source === 'mic') return stop();
  stop();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    await audio();
    const node = ctx.createMediaStreamSource(stream); node.connect(analyser);
    started('mic', () => { node.disconnect(); stream.getTracks().forEach(t => t.stop()); });
  } catch (e) { say('Microphone unavailable: ' + e.message); }
};
$('demo').onclick = async () => {
  if (source === 'demo') return stop();
  stop(); await audio();
  const out = ctx.createGain(); out.gain.value = 0.35; out.connect(analyser); out.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  let beat = 0, at = ctx.currentTime + 0.05;
  const hit = (freq, end, len, type, vol, t) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(end, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len); };
  const timer = setInterval(() => {
    while (at < ctx.currentTime + 0.2) {
      if (beat % 2 === 0) hit(110, 45, 0.22, 'sine', 1, at);
      if (beat % 4 === 2) hit(520, 380, 0.16, 'triangle', 0.8, at);
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noise; f.type = 'highpass'; f.frequency.value = 6000; g.gain.setValueAtTime(beat % 2 ? 0.5 : 0.15, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.07); n.connect(f).connect(g).connect(out); n.start(at);
      beat++; at += 30 / scene.bpm;
    }
  }, 50);
  started('demo', () => { clearInterval(timer); out.disconnect(); });
};

// ---- controls
function controls() {
  $('patterns').replaceChildren(...PATTERNS.map(p => { const b = document.createElement('button'); b.textContent = p[0].toUpperCase() + p.slice(1); b.setAttribute('aria-pressed', p === scene.pattern); b.onclick = () => { scene.pattern = p; changed(); }; return b; }));
  $('bpm').value = scene.bpm; $('bpmOut').textContent = scene.bpm + ' BPM';
  $('bright').value = scene.brightness * 100; $('brightOut').textContent = Math.round(scene.brightness * 100) + '%';
}
function changed() { controls(); save(); sendScene(); }
$('bpm').oninput = e => { scene.bpm = +e.target.value; changed(); };
$('bright').oninput = e => { scene.brightness = e.target.value / 100; changed(); };

plugs.forEach((p, i) => {
  const row = document.createElement('div'); row.className = 'plug';
  const name = Object.assign(document.createElement('input'), { value: p.name, maxLength: 24 }); name.setAttribute('aria-label', `Plug ${i + 1} name`);
  name.oninput = () => { p.name = name.value.replace(/[^\x20-\x7e]/g, ''); save(); };
  const band = document.createElement('select'); band.setAttribute('aria-label', `Plug ${i + 1} music band`);
  BANDS.forEach((b, k) => band.add(new Option(b[0].toUpperCase() + b.slice(1), k, false, k === p.band)));
  band.onchange = () => { p.band = +band.value; save(); sendPlug(i); };
  const snap = Object.assign(document.createElement('input'), { type: 'checkbox', checked: p.snap });
  snap.onchange = () => { p.snap = snap.checked; save(); sendPlug(i); };
  const lab = document.createElement('label'); lab.append(snap, ' Snap only');
  const num = document.createElement('b'); num.textContent = i + 1; num.title = p.role;
  const lamp = document.createElement('i'); lamp.className = 'lamp';
  row.append(num, lamp, name, band, lab); $('plugs').append(row);
});

$('input').value = scene.input; $('input').onchange = e => { scene.input = e.target.value; save(); }; $('artnet').checked = scene.artnet; $('artnet').onchange = e => { scene.artnet = e.target.checked; save(); };
$('export').onclick = () => {
  const zip = zipSync(Object.fromEntries(Object.entries(files(scene, plugs)).map(([k, v]) => [k, strToU8(v)])));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' })); a.download = 'light-plug-firmware.zip'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---- loop
let last = performance.now(), sent = 0;
const lamps = document.querySelectorAll('.lamp'), meters = [$('mBass'), $('mMid'), $('mHigh')];
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (source) { analyser.getByteFrequencyData(bins); bands = [...follow.push(bandEnergy(bins, ctx.sampleRate), dt)]; }
  else bands = bands.map(b => b * Math.exp(-dt / 0.12));
  if (source && control && now - sent > 33) { sent = now; send(2, ...bands.map(b => Math.round(b * 255))); }
  const levels = frame(scene, plugs, now / 1000, bands);
  meters.forEach((m, k) => { m.style.transform = `scaleY(${bands[k]})`; });
  lamps.forEach((l, i) => { l.style.opacity = 0.12 + 0.88 * levels[i]; });
  drawHouse($('house'), levels);
  window.__levels = levels;
  requestAnimationFrame(tick);
}
controls(); requestAnimationFrame(tick);
