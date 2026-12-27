import { execFile, spawn } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { FPS, fromScript, H, hookFrom, SAFE, STYLES, toBeats, toShots, W } from './beats.mjs';
import { download, find, hasFootage } from './footage.mjs';
const run = promisify(execFile), root = join(dirname(fileURLToPath(import.meta.url)), '..'), big = { maxBuffer: 1e8 };
export class Oops extends Error {}
const ff = a => run('ffmpeg', ['-v', 'error', '-y', ...a], big).catch(e => { throw e.code === 'ENOENT' ? new Oops('FFmpeg is not installed. Install it and try again.') : new Oops('FFmpeg could not process that clip. Try exporting it as an MP4.'); });

/** Stages 1 to 3: read the clip or script, find the words, split them into captions. */
export async function prepare(dir, { clip, script, style = 'kinetic-type', hook = '', stock = false, footage = [] }, tell = () => {}) {
  if (!STYLES[style]) throw new Oops('Pick one of the styles.'); if (style === 'words-behind-head' && !clip) throw new Oops(NEEDS); if (stock && !hasFootage()) throw new Oops('Add PEXELS_API_KEY to .env to use stock footage.'); await mkdir(dir, { recursive: true }); let words, dur, video = null, audio = false;
  if (clip) {
    tell('Reading the clip'); let info; try { info = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', clip], big)).stdout); } catch (e) { throw new Oops(e.code === 'ENOENT' ? 'FFmpeg is not installed. Install it and try again.' : 'That file is not a video this can read.'); }
    if (!info.streams.some(s => s.codec_type === 'video')) throw new Oops('That file has no video in it.'); dur = +info.format.duration; if (!(dur > 0.5)) throw new Oops('That clip is too short.'); if (dur > 180) throw new Oops('Use a clip of three minutes or less.');
    await ff(['-i', clip, '-map', '0:v:0', '-an', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-g', '30', join(dir, 'clip.mp4')]); video = 'clip.mp4'; words = [];
    if (info.streams.some(s => s.codec_type === 'audio')) { audio = true; await ff(['-i', clip, '-map', '0:a:0', '-vn', '-ac', '2', '-ar', '48000', join(dir, 'voice.wav')]); tell('Listening for every word'); try { words = JSON.parse((await run(process.env.PYTHON || 'python3', [join(root, 'lib/transcribe.py'), join(dir, 'voice.wav'), process.env.WHISPER_MODEL || 'base'], big)).stdout); } catch (e) { console.error(e.stderr || e.message); throw new Oops(/No module named/.test(e.stderr) || e.code === 'ENOENT' ? 'Speech recognition is not installed. Run: pip install -r requirements.txt' : 'Speech recognition failed. The first run needs internet to fetch the model. Details are in the terminal.'); } }
    if (script?.trim() && !words.length) words = fromScript(script); if (!words.length) throw new Oops('No speech found in that clip. Add a script and it will be used for the captions.');
  } else { if (!script?.trim()) throw new Oops('Add a clip or a script first.'); words = fromScript(script); dur = words.at(-1).e + 1; if (dur > 180) throw new Oops('That script runs past three minutes.'); }
  const p = { style, hook: hook.trim().slice(0, 80) || hookFrom(words), dur, video, audio, beats: toBeats(words.filter(w => w.s < dur)) }; if (stock) p.stock = await footageFor(dir, p, footage, tell); await save(dir, p); return p;
}
const NEEDS = 'Behind the head needs a clip with a person in it.';
/** Stock clips: behind every sentence of a text reel, or as cutaways on every other sentence of a real clip. */
async function footageFor(dir, p, wanted, tell) {
  const used = new Set(), out = [], shots = toShots(p.beats, p.dur, wanted).filter((s, i, all) => p.video ? i % 2 === 1 && i < all.length - 1 && s.e - s.s > 1 : true);
  for (const [i, s] of shots.entries()) { tell(`Finding footage, ${i + 1} of ${shots.length}`); const v = s.find && await find(s.find, s.e - s.s, used); if (!v) continue; const raw = join(dir, `stock-${i}.raw`), file = `stock-${i}.mp4`; await download(v.file, raw); await ff(['-stream_loop', '-1', '-i', raw, '-t', String(s.e - s.s + 0.2), '-map', '0:v:0', '-an', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '30', join(dir, file)]); await rm(raw); out.push({ s: s.s, e: s.e, file, by: v.by, url: v.url }); }
  return out;
}
/** Cuts the person out once, the first time the style needs it. */
async function person(dir, p, tell) {
  if (p.style !== 'words-behind-head') return p; if (!p.video) throw new Oops(NEEDS); if (p.person) return p; tell('Cutting out the person. This is the slow part');
  let m; try { m = JSON.parse((await run(process.env.PYTHON || 'python3', [join(root, 'lib/matte.py'), join(dir, p.video), join(dir, 'person.webm'), process.env.MATTE_MODEL || join(root, 'models/modnet.onnx')], big)).stdout); } catch (e) { console.error(e.stderr || e.message); throw new Oops(/No module named/.test(e.stderr) || e.code === 'ENOENT' ? 'The cutout tool is not installed. Run: pip install -r requirements.txt' : 'The person could not be cut out. The first run needs internet to fetch a small model. Details are in the terminal.'); }
  const q = { ...await load(dir), person: { file: 'person.webm', ...m } }; await save(dir, q); return q;
}
export const save = (dir, p) => writeFile(join(dir, 'project.json'), JSON.stringify(p, null, 1)), load = async dir => JSON.parse(await readFile(join(dir, 'project.json'), 'utf8'));

// ---- Remotion
let bundled; const site = () => bundled ??= import('@remotion/bundler').then(b => b.bundle({ entryPoint: join(root, 'remotion/index.jsx') })).catch(e => { bundled = null; throw e; });
const chrome = process.env.CHROME ? { browserExecutable: process.env.CHROME, chromeMode: 'chrome-for-testing' } : {};
async function served(dir, fn) { // the renderer reads the clip over HTTP, with ranges
  const s = createServer((q, r) => { const f = join(dir, basename(q.url)); const kind = { '.mp4': 'video/mp4', '.webm': 'video/webm' }[extname(f)]; if (!kind || !existsSync(f)) { r.writeHead(404); return r.end(); } const size = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m?.[2] ? Math.min(+m[2], size - 1) : size - 1; r.writeHead(m ? 206 : 200, { 'content-type': kind, 'accept-ranges': 'bytes', 'content-length': b - a + 1, 'access-control-allow-origin': '*', ...(m && { 'content-range': `bytes ${a}-${b}/${size}` }) }); q.method === 'HEAD' ? r.end() : createReadStream(f, { start: a, end: b }).pipe(r); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); try { return await fn(`http://127.0.0.1:${s.address().port}/`); } finally { s.closeAllConnections(); s.close(); }
}
async function comp(p, base, bare) { const { selectComposition } = await import('@remotion/renderer'), inputProps = { ...p, src: p.video && !bare ? base + p.video : null, base, bare }, serveUrl = await site(); return { serveUrl, inputProps, composition: await selectComposition({ serveUrl, id: 'Reel', inputProps, logLevel: 'error', ...chrome }) }; }
const frameOf = (b, n) => Math.min(n - 1, Math.round(((b.words.at(-1).s + b.e) / 2) * FPS));

/** Stage 6, run before the full export: three previews, plus a pixel check that no text sits under Instagram's buttons. */
export async function preview(dir, tell = () => {}) {
  const p = await person(dir, await load(dir), tell), { renderStill } = await import('@remotion/renderer'); return served(dir, async base => {
    tell('Drawing previews'); const c = await comp(p, base, false), n = c.composition.durationInFrames, at = [p.beats[0], p.beats[p.beats.length >> 1], p.beats.at(-1)].map(b => frameOf(b, n)), stills = [];
    for (const [i, frame] of at.entries()) { const f = `preview-${i + 1}.jpg`; await renderStill({ ...c, frame, output: join(dir, f), imageFormat: 'jpeg', logLevel: 'error', ...chrome }); stills.push(f); }
    tell('Checking the safe zones'); const bare = await comp(p, base, true), len = b => b.words.map(w => w.w).join(' ').length, word = b => Math.max(...b.words.map(w => w.w.length)), tight = [...new Set([...p.beats].sort((a, b) => len(b) - len(a)).slice(0, 3).concat([...p.beats].sort((a, b) => word(b) - word(a)).slice(0, 2)))], problems = [];
    for (const [frame, name] of [[Math.min(24, n - 1), p.hook], ...tight.map(b => [frameOf(b, n), b.words.map(w => w.w).join(' ')])]) { const f = join(dir, 'lint.png'); await renderStill({ ...bare, frame, output: f, imageFormat: 'png', logLevel: 'error', ...chrome }); const side = await outside(f); if (side.length) problems.push(`“${name}” runs into the ${side.join(' and ')} edge.`); }
    if (p.style === 'words-behind-head' && (p.person.top == null || p.person.fill < 0.03)) problems.push('No person was found in this clip, so the words have nothing to sit behind. Pick another style.'); const slow = p.beats.filter(b => b.words.length > 1 && b.e - b.s < 0.25).length; if (slow > p.beats.length * 0.2) problems.push('Many captions flash by too fast to read.'); const r = { stills, problems, at: Date.now() }; await save(dir, { ...await load(dir), check: r }); return r;
  });
}
/** Which safe-zone edges have any drawn pixel beyond them. */
export async function outside(png) { const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', png, '-vf', 'format=rgba,alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { encoding: 'buffer', maxBuffer: 1e8 }), hit = new Set(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (stdout[y * W + x] > 40) { if (y < SAFE.top) hit.add('top'); if (y >= SAFE.bottom) hit.add('bottom'); if (x < SAFE.left) hit.add('left'); if (x >= SAFE.right) hit.add('right'); } return [...hit]; }

/** Stages 4 and 5: render the picture, then mix voice and cut sounds to -14 LUFS. */
export async function render(dir, tell = () => {}) {
  const p = await person(dir, await load(dir), tell), { renderMedia } = await import('@remotion/renderer');
  await served(dir, async base => { const c = await comp(p, base, false); await renderMedia({ ...c, codec: 'h264', crf: 18, muted: true, outputLocation: join(dir, 'silent.mp4'), logLevel: 'error', onProgress: ({ progress }) => tell(`Rendering, ${Math.round(progress * 100)}%`), ...chrome }); });
  tell('Mixing the sound'); await sfx(dir, p); const n = Math.ceil(p.dur * FPS) / FPS, mixed = join(dir, 'mix.wav');
  await ff([...(p.audio ? ['-i', join(dir, 'voice.wav')] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']), '-i', join(dir, 'sfx.wav'), '-filter_complex', `[0]apad[v];[1]volume=${p.audio ? 0.35 : 0.8},apad[s];[v][s]amix=inputs=2:normalize=0,atrim=0:${n}[a]`, '-map', '[a]', '-ar', '48000', '-c:a', 'pcm_f32le', mixed]);
  // Gain, then a true-peak limiter, corrected once from a second measurement. loudnorm itself misses the target on very short clips.
  const leveled = join(dir, 'level.wav'), level = db => ff(['-i', mixed, '-af', `volume=${db.toFixed(2)}dB,aresample=192000,alimiter=limit=0.82:level=false:attack=2:release=60,aresample=48000`, '-c:a', 'pcm_s16le', leveled]);
  const m = await loud(mixed); let gain = m.i > -60 ? -14 - m.i : 0; await level(gain); if (gain) { const miss = -14 - (await loud(leveled)).i; if (Math.abs(miss) > 0.2) await level(gain += Math.max(-6, Math.min(6, miss))); }
  await ff(['-i', join(dir, 'silent.mp4'), '-i', leveled, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(n), join(dir, 'reel.mp4')]);
  const out = { file: 'reel.mp4', lufs: (await loud(join(dir, 'reel.mp4'))).i }; await save(dir, { ...await load(dir), out }); return out;
}
export async function loud(f) { const { stderr } = await run('ffmpeg', ['-hide_banner', '-i', f, '-map', '0:a', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], big), j = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1)); return { i: +j.input_i, tp: +j.input_tp }; }
/** Whooshes and ticks are synthesized here, so there is nothing to license. */
async function sfx(dir, p) {
  const R = 48000, n = Math.ceil(p.dur * R), a = new Float32Array(n), add = (t, len, fn) => { const s = Math.floor(t * R); for (let i = 0; i < len * R; i++) if (s + i >= 0 && s + i < n) a[s + i] += fn(i / R, i / R / len); }; let low = 0, seed = 1; const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1;
  p.beats.forEach((b, i) => { if (b.cut && i) add(b.s - 0.16, 0.3, (t, k) => { low += (noise() - low) * (0.04 + 0.3 * Math.sin(Math.PI * k)); return low * Math.sin(Math.PI * k) ** 2 * 0.9; }); else add(b.s, 0.03, (t, k) => Math.sin(6.283 * 1500 * t) * (1 - k) ** 3 * 0.12); }); add(0, 0.5, (t, k) => Math.sin(6.283 * (45 * t + 16 * (1 - Math.exp(-t * 14)))) * (1 - k) ** 2 * 0.7);
  await new Promise((ok, no) => { const c = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(R), '-ac', '1', '-i', '-', '-ac', '2', join(dir, 'sfx.wav')], { stdio: ['pipe', 'ignore', 'inherit'] }); c.on('close', x => x ? no(new Oops('Could not make the sound effects.')) : ok()); c.on('error', no); c.stdin.end(Buffer.from(a.buffer)); });
}
