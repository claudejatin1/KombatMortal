import test from 'node:test'; import assert from 'node:assert/strict';
import { Match, PH } from '../frontend/game/CombatSystem.js';
import { S, I, METER_MAX } from '../frontend/game/CharacterController.js';
import { IDS, ROSTER, MI } from '../frontend/game/data/fighters.js';
import { AIController } from '../frontend/game/AIController.js';

const idle = (m, n = 100) => { for (let i = 0; i < n; i++) m.step([0, 0]); return m; };
const fresh = (a = 'masaru', b = 'masaru', o = {}) => idle(new Match({ chars: [a, b], intro: false, seed: 3, ...o }));
const play = (m, n, f, g = () => 0) => { const ev = []; for (let t = 0; t < n; t++) { m.step([f(t, m), g(t, m)]); ev.push(...m.events.map((e) => ({ ...e }))); } return ev; };
const tap = (t, at, b) => (at.some((a) => t >= a && t < a + 3) ? b : 0);
const near = (m, d = 0.95) => { m.p[0].x = -d / 2; m.p[1].x = d / 2; return m; };
const rnd = (s) => () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };

test('roster: 8 fighters with complete, distinct move sets', () => {
  assert.equal(IDS.length, 8); const names = new Set();
  for (const id of IDS) { const c = ROSTER[id]; for (const s of c.s) names.add(s.name); assert.ok(c.s.length >= 3); for (const k of ['lp', 'hp', 'lk', 'hk', 'dhp', 'dhk', 'th', 'sp1', 'sp2', 'sp3', 'sp4', 'ult', 'fin']) assert.ok(c.moves[MI[k]], `${id} ${k}`); }
  assert.equal(names.size, 32);
});
test('a punch removes health, builds meter and stuns', () => { const m = near(fresh()); const ev = play(m, 20, (t) => tap(t, [0], I.LP)); assert.ok(ev.some((e) => e.t === 'hit')); assert.ok(m.p[1].hp < m.p[1].maxHp); assert.ok(m.p[0].meter > 0); });
test('strings of 2, 3, 4 and 5+ hits count as combos with damage scaling', () => {
  const m = near(fresh()); const ev = play(m, 150, (t) => tap(t, [0, 10], I.LP) | (t >= 22 && t < 30 ? I.D | (t < 25 ? I.HP : 0) : 0) | (t >= 36 && t < 46 ? I.U : 0) | tap(t, [56], I.LP) | tap(t, [66], I.LK) | tap(t, [78], I.HK));
  const hits = ev.filter((e) => e.t === 'hit'); assert.ok(hits.at(-1).n >= 5, `combo ${hits.at(-1).n}`); const jab = hits[0].dmg, late = hits.at(-1).dmg; assert.ok(late < 50 && jab > 15);
});
test('blocking stops damage from normals, lows must be blocked low, overheads high', () => {
  for (const [atk, crouch, blocked] of [[I.HP, 0, true], [I.D | I.LK, 0, false], [I.D | I.LK, 1, true], [I.R | I.HP, 1, false], [I.R | I.HP, 0, true]]) { const m = near(fresh()); play(m, 20, () => 0, () => I.BL | (crouch ? I.D : 0)); const hp = m.p[1].hp; const ev = play(m, 45, (t) => (t < 3 ? atk : atk & I.D), () => I.BL | (crouch ? I.D : 0)); assert.equal(ev.some((e) => e.t === 'block'), blocked, `${atk}/${crouch}`); assert.equal(m.p[1].hp < hp - 10, !blocked); }
});
test('well-timed block parries and opens a counter window', () => { const m = near(fresh()); const ev = play(m, 30, (t) => tap(t, [0], I.HP), (t) => (t >= 9 && t < 20 ? I.BL : 0)); assert.ok(ev.some((e) => e.t === 'parry')); assert.equal(m.p[1].hp, m.p[1].maxHp); assert.equal(m.p[0].st === S.STAGGER || m.p[0].f > 0, true); });
test('counter stance punishes the attacker', () => { const m = near(fresh('durgan', 'masaru')); const ev = play(m, 70, (t) => tap(t, [6], I.HP), (t) => (t < 3 ? I.R | I.SP : 0)); assert.ok(ev.some((e) => e.t === 'counter')); assert.ok(m.p[0].hp < m.p[0].maxHp); assert.equal(m.p[1].hp, m.p[1].maxHp); });
test('throws connect on a blocking opponent and can be teched', () => {
  let m = near(fresh(), 0.8); let ev = play(m, 90, (t) => tap(t, [0], I.GR), () => I.BL); assert.ok(ev.some((e) => e.t === 'grab')); assert.ok(m.p[1].hp < m.p[1].maxHp - 80);
  m = near(fresh(), 0.8); ev = play(m, 60, (t) => tap(t, [0], I.GR), (t) => tap(t, [8], I.GR)); assert.ok(ev.some((e) => e.t === 'tech')); assert.equal(m.p[1].hp, m.p[1].maxHp);
});
test('every special of every fighter can connect and goes on cooldown', () => {
  for (const id of IDS) for (let k = 1; k <= 4; k++) { const mv = ROSTER[id].moves[MI['sp' + k]]; if (mv.counter) continue; let ok = false; for (const d of [0.9, 1.4, 2.0, 2.8, 3.8]) { const m = near(fresh(id, 'masaru'), d); const dir = [0, 0, I.R, I.D, I.L][k]; const ev = play(m, 230, (t) => (t < 3 ? I.SP | dir : 0)); if (ev.some((e) => e.t === 'hit' && e.i === 1)) ok = true; assert.ok(ev.some((e) => e.t === 'move' && e.mv === MI['sp' + k]), `${id} sp${k} started`); } assert.ok(ok, `${id} sp${k} ${mv.name} never hit`); }
  const m = near(fresh('masaru'), 5); const ev = play(m, 60, (t) => (t % 6 < 3 ? I.SP : 0)); assert.equal(ev.filter((e) => e.t === 'move').length, 1);
});
test('ultimate needs a full meter, locks both fighters and deals its damage', () => {
  for (const id of IDS) { const m = near(fresh(id, 'durgan'), 1.2); let ev = play(m, 30, (t) => tap(t, [0], I.UL)); assert.ok(!ev.some((e) => e.t === 'ultstart')); idle(m, 60); m.p[0].x = -0.6; m.p[1].x = 0.6; m.p[0].meter = METER_MAX; const hp = m.p[1].hp; ev = play(m, 420, (t) => tap(t, [0], I.UL)); assert.ok(ev.some((e) => e.t === 'ulthit'), id); assert.ok(hp - m.p[1].hp > 180, `${id} ${hp - m.p[1].hp}`); assert.equal(m.cine, -1); }
});
test('rounds, KO, finisher and match end', () => {
  const m = near(fresh('rhakor', 'veska')); let fin = false, over = false; const ev = play(m, 4000, (t, M) => { if (M.ph === PH.FIGHT) M.p[1].hp = Math.min(M.p[1].hp, 20); if (M.ph === PH.FINISH) return M.p[1].x - M.p[0].x > 2 ? I.R : t % 10 < 3 ? I.UL : 0; return M.p[1].x - M.p[0].x > 1 ? I.R : t % 14 < 3 ? I.LP : 0; });
  for (const e of ev) { if (e.t === 'fin') fin = true; if (e.t === 'over') over = true; } assert.equal(m.w0, 2); assert.ok(fin && over); assert.ok(ev.some((e) => e.t === 'finish')); assert.equal(m.ph, PH.OVER);
});
test('time-out awards the healthier fighter', () => { const m = near(fresh('masaru', 'eira', { time: 5, rounds: 1 })); m.p[1].hp -= 100; play(m, 700, () => 0); assert.equal(m.winner, 0); assert.equal(m.ph, PH.OVER); });
test('snapshots restore exactly and the simulation is deterministic', () => {
  for (let s = 1; s < 9; s++) { const r = rnd(s * 7919), a = fresh(IDS[s % 8], IDS[(s * 3) % 8]), b = fresh(IDS[s % 8], IDS[(s * 3) % 8]); const inp = []; let x = 0, y = 0; for (let t = 0; t < 1500; t++) { if (r() < 0.2) x = Math.floor(r() * 4096); if (r() < 0.2) y = Math.floor(r() * 4096); inp.push([x, y]); } for (const i of inp) { a.step(i); b.step(i); } assert.deepEqual(a.save(), b.save()); const snap = a.save(), c = fresh(IDS[s % 8], IDS[(s * 3) % 8]).load(snap); assert.deepEqual(c.save(), snap); for (const i of inp.slice(0, 200)) { a.step(i); c.step(i); } const p = a.save(), q = c.save(); for (let i = 0; i < p.length; i++) assert.ok(Math.abs(p[i] - q[i]) < 0.02, `drift at ${i}`); }
});
test('fuzz: no NaN, no stuck states, fighters stay in bounds', () => {
  for (let s = 1; s <= 24; s++) { const r = rnd(s * 104729), m = new Match({ chars: [IDS[s % 8], IDS[(s + 3) % 8]], seed: s }); let x = 0, y = 0, stuck = 0; for (let t = 0; t < 9000 && !m.over; t++) { if (r() < 0.25) x = Math.floor(r() * 4096); if (r() < 0.25) y = Math.floor(r() * 4096); m.step([x, y]); for (const v of m.save()) assert.ok(Number.isFinite(v)); for (const p of m.p) { assert.ok(Math.abs(p.x) <= 7.21 && p.y >= 0 && p.y < 4, `${p.x} ${p.y}`); assert.ok(p.hp >= 0 && p.hp <= p.maxHp && p.meter <= METER_MAX); if (p.f > 1500 && ![S.IDLE, S.CROUCH, S.BLOCK, S.WALKF, S.WALKB, S.KO, S.WIN, S.LOSE, S.INTRO].includes(p.st)) stuck++; } } assert.equal(stuck, 0, `stuck seed ${s}`); }
});
test('no infinite combos: the longest AI combo is bounded', () => { let best = 0, dmg = 0; for (let s = 0; s < 40; s++) { const m = new Match({ chars: [IDS[s % 8], IDS[(s >> 3) % 8]], intro: false, seed: s + 1, finishers: false }), a = new AIController('hard', s + 5, { combo: 1, aggr: 1, block: 0 }); for (let t = 0; t < 6000 && !m.over; t++) { m.step([a.update(m, 0), 0]); for (const e of m.events) if (e.t === 'comboend') { best = Math.max(best, e.n); dmg = Math.max(dmg, e.dmg); } } } assert.ok(best < 22, `combo ${best}`); assert.ok(dmg < 620, `dmg ${dmg}`); });
