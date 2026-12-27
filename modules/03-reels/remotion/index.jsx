import React from 'react';
import { AbsoluteFill, Composition, Easing, interpolate, OffthreadVideo, registerRoot, Sequence, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FPS, H, SAFE, W } from '../lib/beats.mjs';

const BOX = { position: 'absolute', left: SAFE.left, width: SAFE.right - SAFE.left, top: SAFE.top, height: SAFE.bottom - SAFE.top };
const SANS = '"Helvetica Neue", Inter, "Liberation Sans", Arial, sans-serif', SERIF = 'Didot, "Bodoni MT", "Playfair Display", "Liberation Serif", Georgia, serif';
const ACCENT = { 'kinetic-type': '#ffe14a', 'magazine-cutout': '#e8432e', 'words-behind-head': '#fff', 'ui-card-pop': '#2f6bff', 'dark-editorial': '#e9d7b5' };
const BACK = { 'kinetic-type': ['#1c2fd6', '#3d55ff'], 'magazine-cutout': ['#f2b134', '#f7c65c'], 'words-behind-head': ['#33302c', '#5a554e'], 'ui-card-pop': ['#cfe3dc', '#e3efe9'], 'dark-editorial': ['#0f0e0d', '#23201c'] };
/** Largest type at which the longest word and the whole line both fit. `em` is the average glyph width. */
const fit = (text, max, em, lines = 3) => { const inner = SAFE.right - SAFE.left - 120, longest = Math.max(...text.split(' ').map(w => w.length)); return Math.floor(Math.min(max, inner / (longest * em), inner * lines * 0.8 / (text.length * em))); };

function Kinetic({ beat, t, frame }) {
  const size = fit(beat.words.map(w => w.w).join(' '), 190, 0.66);
  return <div style={{ ...BOX, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: `0 ${size * 0.24}px`, padding: '0 40px', fontFamily: SANS, fontWeight: 900, fontSize: size, lineHeight: 1.02, letterSpacing: '-0.04em', textTransform: 'uppercase' }}>{beat.words.map((w, i) => { const k = spring({ frame: frame - w.s * FPS, fps: FPS, config: { damping: 13, stiffness: 210 } }), on = t >= w.s && t < w.e + 0.08; return <span key={i} style={{ opacity: t >= w.s - 0.02 ? 1 : 0, transform: `translateY(${(1 - k) * 46}px) scale(${0.7 + 0.3 * k})`, color: on ? ACCENT['kinetic-type'] : '#fff', textShadow: '0 5px 22px rgba(0,0,0,.55)' }}>{w.w}</span>; })}</div>;
}
const PAPER = [['#fff', '#111', SERIF, 700], ['#111', '#fff', SANS, 900], ['#e8432e', '#fff', SANS, 900], ['#f6e7c1', '#111', SERIF, 700], ['#2a5a8a', '#fff', SERIF, 700]];
function Cutout({ beat, index, t, frame }) {
  const size = fit(beat.words.map(w => w.w).join(' '), 150, 0.74);
  return <div style={{ ...BOX, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: 16, padding: '0 40px' }}>{beat.words.map((w, i) => { const [bg, fg, font, weight] = PAPER[(index * 2 + i) % PAPER.length], a = ((index * 7 + i * 5) % 9 - 4) * 1.1, k = spring({ frame: frame - w.s * FPS, fps: FPS, config: { damping: 11, stiffness: 260 } }); return <span key={i} style={{ background: bg, color: fg, fontFamily: font, fontWeight: weight, fontSize: size, lineHeight: 1, padding: '14px 22px', opacity: t >= w.s - 0.02 ? 1 : 0, transform: `rotate(${a + (1 - k) * 14}deg) scale(${1.35 - 0.35 * k})`, clipPath: `polygon(1% 4%, 34% 0, 67% 3%, 99% 1%, 100% 52%, 98% 97%, 58% 100%, 22% 97%, 0 99%, 2% 46%)` }}>{w.w}</span>; })}</div>;
}
function Card({ beat, t, frame }) {
  const text = beat.words.map(w => w.w).join(' '), size = fit(text, 104, 0.6), k = spring({ frame: frame - beat.s * FPS, fps: FPS, config: { damping: 15, stiffness: 190 } });
  return <div style={{ ...BOX, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 90 }}><div style={{ background: '#fff', color: '#15181d', borderRadius: 44, padding: '44px 52px', maxWidth: '100%', fontFamily: SANS, fontWeight: 700, fontSize: size, lineHeight: 1.12, letterSpacing: '-0.03em', transform: `translateY(${(1 - k) * 90}px) scale(${0.88 + 0.12 * k})`, opacity: Math.min(1, k * 2) }}>{beat.words.map((w, i) => <span key={i} style={{ color: t >= w.s && t < w.e + 0.08 ? ACCENT['ui-card-pop'] : t < w.s ? '#a9b0ba' : undefined }}>{w.w}{i < beat.words.length - 1 ? ' ' : ''}</span>)}</div></div>;
}
function Editorial({ beat, t }) {
  const text = beat.words.map(w => w.w).join(' '), size = fit(text, 150, 0.54), rise = interpolate(t, [beat.s, beat.s + 0.35], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return <div style={{ ...BOX, display: 'flex', alignItems: 'flex-end', padding: '0 40px 70px' }}><div style={{ fontFamily: SERIF, fontSize: size, lineHeight: 1.04, letterSpacing: '-0.02em', color: ACCENT['dark-editorial'], opacity: rise, transform: `translateY(${(1 - rise) * 24}px)`, textShadow: '0 2px 24px rgba(0,0,0,.8)' }}>{text}</div></div>;
}
/** Drawn under the cut-out person. Sits so the head only covers the bottom of the last line and it stays readable. */
function Behind({ beat, t, frame, head }) {
  const text = beat.words.map(w => w.w).join(' '), size = fit(text, 250, 0.62, 2), bottom = Math.max(SAFE.top + 250 + size, Math.min(head + size * 0.24, SAFE.bottom));
  return <div style={{ ...BOX, height: bottom - SAFE.top, display: 'flex', flexWrap: 'wrap', alignContent: 'flex-end', justifyContent: 'center', gap: `0 ${size * 0.22}px`, fontFamily: SANS, fontWeight: 900, fontSize: size, lineHeight: 0.95, letterSpacing: '-0.05em', textTransform: 'uppercase', color: '#fff' }}>{beat.words.map((w, i) => { const k = spring({ frame: frame - w.s * FPS, fps: FPS, config: { damping: 18, stiffness: 260 } }); return <span key={i} style={{ opacity: t >= w.s - 0.02 ? k : 0, transform: `translateY(${(1 - k) * 36}px)`, textShadow: '0 4px 40px rgba(0,0,0,.35)' }}>{w.w}</span>; })}</div>;
}
const LOOK = { 'words-behind-head': Behind, 'kinetic-type': Kinetic, 'magazine-cutout': Cutout, 'ui-card-pop': Card, 'dark-editorial': Editorial };

function Reel({ style, hook, beats, dur, src, bare, base, stock = [], person }) {
  const frame = useCurrentFrame(), { durationInFrames } = useVideoConfig(), t = frame / FPS, index = beats.findIndex(b => t >= b.s - 0.02 && t < b.e), beat = beats[index], Caption = LOOK[style], shot = beats.filter(b => b.cut && b.s <= t).length, start = beats.filter(b => b.cut && b.s <= t).at(-1)?.s ?? 0;
  // Each sentence gets a slightly different framing, so one take reads as several shots.
  const zoom = (shot % 2 ? 1.02 : 1.14) + Math.min(0.05, (t - start) * 0.012), [a, b] = BACK[style], showHook = hook && t < Math.min(2.2, dur * 0.4), out = interpolate(t, [Math.min(2.2, dur * 0.4) - 0.2, Math.min(2.2, dur * 0.4)], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const grade = style === 'dark-editorial' ? 'grayscale(.75) contrast(1.15) brightness(.6)' : style === 'words-behind-head' ? 'brightness(.72) saturate(.9)' : 'none', cutaway = stock.some(c => t >= c.s && t < c.e), head = person?.top == null ? SAFE.top + 700 : 960 + (person.top * H - 960) * zoom;
  const serif = style === 'dark-editorial' || style === 'magazine-cutout', hs = fit(hook || 'x', 84, 0.6, 2);
  return <AbsoluteFill>{!bare && (src ? <AbsoluteFill style={{ transform: `scale(${zoom})`, filter: grade }}><OffthreadVideo src={src} muted /></AbsoluteFill> : <AbsoluteFill style={{ background: `linear-gradient(${150 + t * 6}deg, ${a}, ${b})` }}>{[0, 1, 2].map(i => <div key={i} style={{ position: 'absolute', width: 900, height: 900, borderRadius: i === 1 ? 0 : '50%', left: 540 - 450 + Math.sin(t * 0.5 + i * 2.1) * 460, top: 960 - 450 + Math.cos(t * 0.4 + i * 2.1) * 720, transform: `rotate(${t * 12 + i * 40}deg) scale(${zoom * 0.7})`, background: ACCENT[style], opacity: 0.09 }} />)}</AbsoluteFill>)}
    {!bare && stock.map(c => <Sequence key={c.file} from={Math.round(c.s * FPS)} durationInFrames={Math.max(1, Math.round(c.e * FPS) - Math.round(c.s * FPS))}><AbsoluteFill style={{ transform: `scale(${1.02 + Math.min(0.06, (t - c.s) * 0.012)})`, filter: grade }}><OffthreadVideo src={base + c.file} muted /></AbsoluteFill></Sequence>)}
    {!bare && (src || stock.length > 0) && style !== 'ui-card-pop' && <AbsoluteFill style={{ background: 'linear-gradient(rgba(0,0,0,.25), rgba(0,0,0,.05) 40%, rgba(0,0,0,.45))' }} />}
    {beat && <Caption beat={beat} index={index} t={t} frame={frame} head={head} />}
    {!bare && person && style === 'words-behind-head' && !cutaway && <AbsoluteFill style={{ transform: `scale(${zoom})` }}><OffthreadVideo src={base + person.file} transparent muted /></AbsoluteFill>}
    {showHook && <div style={{ ...BOX, height: 230, display: 'flex', alignItems: 'flex-start', opacity: out }}><div style={{ margin: '24px 24px 0', background: style === 'ui-card-pop' ? '#15181d' : ACCENT[style], color: style === 'ui-card-pop' || style === 'magazine-cutout' ? '#fff' : '#111', fontFamily: serif ? SERIF : SANS, fontWeight: serif ? 700 : 800, fontSize: hs, lineHeight: 1.08, letterSpacing: '-0.03em', padding: '18px 28px' }}>{hook}</div></div>}
    {!bare && <div style={{ position: 'absolute', left: 0, bottom: 0, height: 8, width: `${(frame + 1) / durationInFrames * 100}%`, background: ACCENT[style] }} />}
  </AbsoluteFill>;
}
registerRoot(() => <Composition id="Reel" component={Reel} width={W} height={H} fps={FPS} durationInFrames={30} defaultProps={{ style: 'kinetic-type', hook: '', beats: [], dur: 1, src: null, bare: false }} calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.ceil(props.dur * FPS)) })} />);
