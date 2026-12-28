import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './harness.js';

test('the page is one file with nothing fetched from elsewhere', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replaceAll('http://www.w3.org/2000/svg', '');
  assert.doesNotMatch(page, /https?:\/\/|<script src/);
});
test('horde: sparks fade and a fast screen is not easier', () => {
  const lasts = hz => { const h = load(), g = h.open('horde'); const t = h.play(200, () => { g.look('choosing = false'); return !g.look('dead'); }, hz); assert.ok(h.sparks().length < 300, `${h.sparks().length} sparks`); return t; };
  const a = lasts(60), b = lasts(120); assert.ok(a < 200 && Math.abs(a - b) < a * 0.25, `${a} s and ${b} s`);
});
test('ricochet: every hole has a way in, on any screen', () => {
  for (const [W, H] of [[390, 700], [320, 480], [800, 320], [1280, 740]]) { const g = load({ W, H }).open('rico'); for (let n = 1; n <= 100; n++) { g.look(`buildHole(${n})`); assert.ok(g.look('playable()'), `hole ${n} at ${W}x${H}`); } }
});
test('horde: the crowd stays at a size a phone can draw, and outrunning it does not work', () => {
  const h = load({ seed: 5 }), g = h.open('horde'); g.look('hp = maxHp = 1e9'); h.keys.ArrowRight = true; let most = 0;
  h.play(180, () => { g.look('choosing = false'); most = Math.max(most, g.look('enemies.length')); }); assert.ok(most <= 265, `${most}`); assert.ok(g.look('enemies.every(e => dist(px, py, e.x, e.y) < 1000)'));
});
test('leaving mid-game pauses it until you tap', () => {
  const h = load(), g = h.open('hill'); h.keys.ArrowRight = true; h.play(1); h.doc.hidden = true; h.on.visibilitychange(); h.doc.hidden = false; h.on.visibilitychange();
  const at = g.look('car.x'); h.play(1); assert.equal(g.look('car.x'), at); h.els.resume.onclick(); h.keys.ArrowRight = true; h.play(1); assert.ok(g.look('car.x') > at);
});
test('ricochet: turning the phone keeps the strokes and the ball on the table', () => {
  const h = load(), g = h.open('rico'); g.look('strokes = 4; ball.x = 300; ball.y = 600'); Object.assign(h.size, { W: 800, H: 320 }); h.on.resize();
  assert.equal(g.look('strokes'), 4); assert.ok(g.look('ball.x > field.x && ball.x < field.x + field.w && ball.y > field.y && ball.y < field.y + field.h'));
});
test('ricochet: the aim line shows where the ball goes', () => {
  const h = load(), g = h.open('rico'); const shown = g.look('preview(-0.2, -0.98, 700)'); g.look('ball.vx = -140; ball.vy = -686; moving = true');
  let near = Infinity; const end = shown[20]; h.play(0.6, () => { near = Math.min(near, Math.hypot(g.look('ball.x') - end.x, g.look('ball.y') - end.y)); }); assert.ok(near < 14, `${near} px off`);
});
const drive = (h, g, sec, plan) => h.play(sec, () => { const c = g.look('car'); [h.keys.ArrowRight, h.keys.ArrowLeft] = plan(c); return !g.look('crashed'); });
test('hill: a careful driver keeps going past the first 39 pickups', () => {
  const h = load(), g = h.open('hill'); assert.equal(drive(h, g, 90, c => [c.grounded && c.vx < 260, !c.grounded && c.a > 0.5]), 90); assert.ok(g.look('distM') > 1900);
});
test('hill: flips can be landed', () => {
  const h = load(), g = h.open('hill'); g.look('car.y -= 900; car.vx = 60');
  drive(h, g, 6, c => { const turn = g.look('airRot'); return [!c.grounded && turn < 4.6 && c.va < 6, !c.grounded && turn >= 4.6 && c.va > 0.6]; });
  assert.ok(g.look('flipScore') >= 500, `turned ${g.look('airRot')}, crashed ${g.look('crashed')}`);
});
test('hill: an empty tank ends the ride and says so', () => {
  const h = load(), g = h.open('hill'); g.look('car.x = 400; fuel = 0; pickups.length = 0; dropped = 999'); h.play(60, () => !g.look('crashed')); assert.match(h.els.overlay.innerHTML, /Out of fuel/);
});
test('jet: a ring you are lined up with is drawn around the ship', () => {
  for (const [x, y] of [[0, 0], [1.5, 0.8], [-2, -0.6]]) { const g = load().open('jet'); g.look(`px = ${x}; py = ${y}; roll = 0.1`); const p = g.look(`project(${x}, ${y}, AT)`); assert.ok(Math.hypot(p.x - 195, p.y - 700 * 0.74) < 1); }
});
test('jet: flying through a ring scores, hitting a rock ends the run', () => {
  for (const [kind, want] of [['ring', false], ['rock', true]]) { const h = load(), g = h.open('jet'); g.look(`objs = [{ kind: '${kind}', x: 0, y: 0, z: 20, r: 0.5, h: 1 }]`); h.play(0.7); assert.equal(g.look('dead'), want); assert.equal(g.look('rings'), want ? 0 : 1); }
});
test('duel: hockey reaches a winner, quick-draw punishes a false start', () => {
  const h = load(), g = h.open('duel'); g.look('startHockey()'); h.play(400, () => { g.look('if (serveT <= 0 && !winner) { puck.x = W / 2; puck.vx = 0; puck.vy = -700; m2.x = 40; m1.x = 40 }'); return !g.look('winner'); }); assert.equal(g.look('p1'), 7); assert.equal(h.saved.rta_hockey_level, '2'); assert.equal(h.saved.rta_hockey_won, '1');
  g.look('startDraw()'); g.pointerDown({ id: 1, x: 100, y: 650 }); assert.equal(g.look('draws2'), 1); assert.equal(g.look('draws1'), 0);
});

const best = (h, k) => JSON.parse(h.saved[k] ?? '0');
const STEER = { horde: ['time', 'rta_horde_time', 'dead'], hill: ['distM', 'rta_hill_dist', 'crashed'], jet: ['score', 'rta_jet_best', 'dead'] };
const cruise = (h, g, id, sec) => { h.keys.ArrowRight = id === 'hill'; h.play(sec, () => { if (id === 'jet') g.look('objs.length = 0'); }); };
for (const [id, [score, key, over]] of Object.entries(STEER)) {
  test(`${id}: the best climbs during the run, survives closing the app, and the run carries on`, () => {
    const h = load({ saved: { [key]: '1' } }), g = h.open(id); cruise(h, g, id, 5); assert.ok(!g.look(over));
    const live = g.look(score); assert.ok(live > 1 && best(h, key) > 1 && best(h, key) <= live, `${best(h, key)} of ${live}`);
    h.on.pagehide(); assert.equal(best(h, key), live);
    const again = load({ saved: { ...h.saved } }), r = again.open(id); assert.equal(r.look(score), live); again.play(1); assert.equal(r.look(score), live, 'waits for a tap');
    again.els.resume.onclick(); cruise(again, r, id, 1); assert.ok(r.look(score) > live);
  });
  test(`${id}: dying keeps the higher score and clears the run`, () => {
    const die = g => g.look(id === 'horde' ? 'gameOver()' : 'crash()');
    for (const was of [1, 1e6]) { const h = load({ saved: { [key]: String(was) } }), g = h.open(id); cruise(h, g, id, 3); const got = g.look(score); die(g); h.play(0.1); assert.equal(best(h, key), Math.max(was, got)); assert.equal(h.saved[`rta_run_${id}`], undefined); assert.equal(/New best/.test(h.els.overlay.innerHTML), was === 1); }
  });
}
test('ricochet: the hole, strokes and streak come back', () => {
  const h = load(), g = h.open('rico'); g.look('holeNum = 4; streak = 3; buildHole(4); strokes = 2; ball.x = 100'); h.hub(); assert.equal(best(h, 'rta_rico_streak'), 3);
  const r = h.open('rico'); assert.deepEqual([r.look('holeNum'), r.look('streak'), r.look('strokes'), Math.round(r.look('ball.x'))], [4, 3, 2, 100]);
});
test('a damaged saved run starts a fresh one', () => {
  for (const id of ['horde', 'hill', 'jet', 'rico']) { const h = load({ saved: { [`rta_run_${id}`]: '{"a":1}' } }), g = h.open(id); h.play(1); assert.ok(g, id); assert.ok(!/null|NaN/.test(h.els.hudScore.textContent), `${id} ${h.els.hudScore.textContent}`); }
});
test('jet: the ship follows your finger, stops with it, and does not drift', () => {
  const h = load(), g = h.open('jet'), clear = () => g.look('objs.length = 0'); g.pointerDown({ id: 1, x: 200, y: 500 }); g.pointerMove({ id: 1, x: 260, y: 470 }); h.play(0.3, clear);
  const [x, y, tx, ty] = g.look('[px, py, tx, ty]'); assert.ok(x > 0.8 && y > 0.4 && tx - x < 0.02 && ty - y < 0.02, `${x} ${y}`);
  h.play(1, clear); assert.ok(Math.abs(g.look('px') - tx) < 0.001); g.pointerMove({ id: 1, x: 200, y: 500 }); h.play(0.4, clear); assert.ok(Math.abs(g.look('px')) < 0.02, 'comes straight back');
});
test('jet: each ring or rock is within reach of the one before', () => {
  const h = load(), g = h.open('jet'); g.look('for (let i = 0; i < 400; i++) spawnAhead(500 + i * 50)'); const o = g.look('objs'); for (let i = 1; i < o.length; i++) assert.ok(Math.abs(o[i].x - o[i - 1].x) <= 1.5 && Math.abs(o[i].y - o[i - 1].y) <= 0.8);
});
test('hockey: the computer plays its side and your finger only moves yours', () => {
  const h = load(), g = h.open('duel'); g.look('startHockey()'); g.pointerDown({ id: 1, x: 100, y: 100 }); const y = g.look('m2.y'); assert.ok(g.look('m1.y') > 350); assert.equal(g.look('m2.y'), y);
  h.play(60, () => { assert.ok(g.look('m2.y') <= 318); return !g.look('winner'); }); assert.ok(g.look('p2') > 0, 'it scores on someone who stands still');
});

test('leaving says the run is saved, and closing the app mid-run reopens it', () => {
  const h = load(), g = h.open('horde'); h.play(5.2); h.hub(); assert.equal(h.els.hubNote.textContent, 'Horde Survivor saved at 0:05.'); assert.match(h.els.cards.innerHTML, /Saved at 0:05/); assert.equal(load({ saved: { ...h.saved } }).current(), null, 'left on purpose: starts at the menu');
  h.open('horde'); h.els.resume.onclick(); h.play(3); h.doc.hidden = true; h.on.visibilitychange(); assert.match(h.els.overlay.innerHTML, /Your run is saved/);
  const again = load({ saved: { ...h.saved } }); assert.equal(again.current(), 'horde'); assert.match(again.els.overlay.innerHTML, /Your run is saved/);
});
test('a browser that cannot save says so', () => {
  const h = load({ saved: new Proxy({}, { set() { throw new Error('blocked'); } }) }); assert.match(h.els.hubNote.textContent, /will not save/);
});
