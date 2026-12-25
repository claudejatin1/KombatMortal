// The match itself: rounds, hit resolution, damage, combos, meter, projectiles, throws, ultimates and finishers.
// One instance runs in the browser for local play and prediction; another runs on the server and has the final say.
import { ROSTER, PROJ, MI, REACT, compile } from './data/fighters.js';
import { FighterState, S, I, DT, METER_MAX, FIELDS, updateFighter, integrate, setState, startMove, canAct } from './CharacterController.js';
import { hurtBoxes, hitBox, hitsAny, overlap, separate, cornered, STAGE } from './CollisionSystem.js';

export const PH = { INTRO: 0, READY: 1, FIGHT: 2, KO: 3, ROUNDEND: 4, FINISH: 5, FINCINE: 6, OVER: 7 };
const SCALE = [1, 1, 0.92, 0.82, 0.72, 0.62, 0.54, 0.46, 0.40, 0.34, 0.30, 0.26, 0.22];
const MF = ['tick', 'ph', 'pf', 'round', 'timer', 'w0', 'w1', 'winner', 'cine', 'cineT', 'rng', 'last', 'draws'];
const PF = ['own', 'type', 'x', 'y', 'vx', 'f', 'life', 'dead', 'id'];
const PT = Object.keys(PROJ);
export const rating = (n) => (n >= 12 ? 'GODLIKE' : n >= 9 ? 'MERCILESS' : n >= 7 ? 'BRUTAL' : n >= 5 ? 'SAVAGE' : n >= 4 ? 'FIERCE' : n >= 3 ? 'SOLID' : 'NICE');

export class Match {
  constructor(o) {
    this.o = { rounds: 2, time: 99, finishers: true, intro: true, ...o };
    this.p = o.chars.map((id, i) => new FighterState(compile(id), i, (o.mods && o.mods[i]) || {}));
    for (const k of MF) this[k] = 0;
    this.rng = (o.seed || 12345) >>> 0; this.round = 1; this.timer = this.o.time * 60; this.winner = -1; this.cine = -1; this.ph = this.o.intro ? PH.INTRO : PH.READY; this.proj = []; this.pid = 0; this.events = []; this.hb = [[], []]; this.ab = [0, 0, 0, 0]; this.pb = [0, 0, 0, 0];
    if (this.ph === PH.INTRO) this.p.forEach((p) => setState(p, S.INTRO));
  }
  rand() { let x = this.rng || 1; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rng = x; return x / 4294967296; }
  emit(t, p, d) { this.events.push({ t, k: this.tick, i: p ? p.i : -1, ...d }); }
  live(p) { return (this.ph === PH.FIGHT || (this.ph === PH.FINISH && p.i === this.winner)) && this.cine < 0; }
  get over() { return this.ph === PH.OVER && this.pf > 30; }
  wins(i) { return i ? this.w1 : this.w0; }

  // ---- snapshots ------------------------------------------------------------------------------------------
  save() { const a = []; for (const k of MF) a.push(this[k]); a.push(this.pid); for (const p of this.p) p.save(a); a.push(this.proj.length); for (const q of this.proj) for (const k of PF) a.push(Math.round(q[k] * 1e4) / 1e4); return a; }
  load(a) { let i = 0; for (const k of MF) this[k] = a[i++]; this.pid = a[i++]; for (const p of this.p) i = p.load(a, i); const n = a[i++]; this.proj.length = 0; for (let j = 0; j < n; j++) { const q = {}; for (const k of PF) q[k] = a[i++]; this.proj.push(q); } this.events.length = 0; return this; }

  // ---- main tick --------------------------------------------------------------------------------------------
  step(inp) {
    this.events.length = 0; this.tick++; this.pf++; const [a, b] = this.p;
    switch (this.ph) {
      case PH.INTRO: { const any = (inp[0] & ~a.prev) | (inp[1] & ~b.prev); a.prev = inp[0]; b.prev = inp[1]; a.f++; b.f++; if (this.pf > 340 || (this.pf > 40 && any & 0xff0)) { this.setPhase(PH.READY); this.p.forEach((p) => setState(p, S.IDLE)); } return; }
      case PH.READY: if (this.pf === 1) this.emit('round', null, { n: this.round, final: this.w0 === this.o.rounds - 1 && this.w1 === this.o.rounds - 1 && this.o.rounds > 1 }); if (this.pf === 78) this.emit('fight', null, {}); this.sim(inp); if (this.pf >= 92) this.setPhase(PH.FIGHT); return;
      case PH.FIGHT: this.sim(inp); if (this.ph === PH.FIGHT && this.cine < 0 && this.o.time && --this.timer <= 0) this.timeUp(); return;
      case PH.KO: if (this.pf > 46 || this.pf % 3 === 0) this.sim(inp); if (this.pf >= 170 && this.settled()) { const w = this.p[this.winner]; if (w) setState(w, S.WIN); this.setPhase(PH.ROUNDEND); } return;
      case PH.ROUNDEND: this.sim(inp); if (this.pf >= 170) this.nextRound(); return;
      case PH.FINISH: this.sim(inp); if (this.ph === PH.FINISH && this.pf >= 420) { const l = this.p[1 - this.winner]; this.fallKO(l, 0); } return;
      case PH.FINCINE: this.sim(inp); return;
      case PH.OVER: this.sim(inp); return;
    }
  }
  setPhase(p) { this.ph = p; this.pf = 0; this.emit('phase', null, { p }); }
  settled() { return this.p.every((p) => p.y <= 0 && p.st !== S.AIRHIT); }
  nextRound() {
    if (this.w0 >= this.o.rounds || this.w1 >= this.o.rounds) { this.setPhase(PH.OVER); this.emit('over', null, { w: this.winner }); return; }
    this.round++; this.timer = this.o.time * 60; this.proj.length = 0; this.cine = -1; this.p.forEach((p) => p.reset(false)); this.p.forEach((p) => { if (p.mods.regen && p.i === this.last) p.hp = p.maxHp; }); this.setPhase(PH.READY); this.emit('reset', null, {});
  }
  timeUp() { const [a, b] = this.p, x = a.hp / a.maxHp, y = b.hp / b.maxHp; this.timer = 0; this.emit('time', null, {}); if (Math.abs(x - y) < 1e-4) { this.draws++; this.winner = -1; if (this.draws >= 2) { this.w0++; this.w1++; this.winner = x >= y ? 0 : 1; if (this.w0 >= this.o.rounds && this.w1 >= this.o.rounds) this.w1--; } } else { this.winner = x > y ? 0 : 1; this.award(); setState(this.p[1 - this.winner], S.LOSE); } this.setPhase(PH.ROUNDEND); const w = this.p[this.winner]; if (w) setState(w, S.WIN); this.p.forEach((p) => { p.vx = 0; }); }
  award() { if (this.winner === 0) this.w0++; else this.w1++; this.last = this.winner; }

  sim(inp) {
    const [a, b] = this.p;
    if (this.cine >= 0) { this.runCine(); this.moveProj(true); return; }
    updateFighter(this, a, b, inp[0]); updateFighter(this, b, a, inp[1]);
    integrate(this, a); integrate(this, b); separate(a, b);
    if (this.ph === PH.FIGHT || this.ph === PH.FINISH) { this.grabs(a, b); this.grabs(b, a); hurtBoxes(a, this.hb[0]); hurtBoxes(b, this.hb[1]); const h0 = this.probe(a, b), h1 = this.probe(b, a); if (h0) this.strike(a, b, h0); if (h1) this.strike(b, a, h1); }
    this.holdThrows(); this.moveProj(false);
    if (this.o.training) this.training();
  }
  training() { for (const p of this.p) { if (this.o.training.meter) p.meter = METER_MAX; if (this.o.training.health && !p.combo && p.hp < p.maxHp && p.st < S.HIT) p.hp = Math.min(p.maxHp, p.hp + 12); } this.timer = this.o.time * 60; }

  // ---- strikes ---------------------------------------------------------------------------------------------
  probe(p, foe) { const h = hitBox(p, this.ab); if (!h) return null; const t = hitsAny(h, this.hb[foe.i]); if (!t) return null; const m = p.move; return { m, i: h.i, x: p.face > 0 ? Math.min(h[1], (t[0] + t[1]) / 2 + 0.15) : Math.max(h[0], (t[0] + t[1]) / 2 - 0.15), y: Math.max(Math.min((h[2] + h[3]) / 2, t[3] - 0.05), t[2] + 0.1) }; }
  strike(p, foe, h) {
    let m = h.m; if (p.st !== S.ATTACK && p.st !== S.AIR) return; p.hits |= 1 << h.i;
    if (m.last && m.multi && h.i === m.multi.length - 1) m = { ...m, ...m.last };
    if (m.ult) { this.ultHit(p, foe, m, h); return; }
    const r = this.land(p, foe, m, h.x, h.y, false); if (r === 'miss') p.hits &= ~(1 << h.i);
  }
  /** Resolves one blow. src: attacker, m: move or projectile data. Returns hit | block | parry | armor | counter | miss */
  land(src, p, m, x, y, isProj) {
    if (p.inv > 0 || p.hidden || p.jug >= 8 || p.st === S.THROW || p.st === S.DOWN || p.st === S.GETUP) return 'miss';
    const dir = isProj && !m.own ? Math.sign(isProj.vx) || src.face : src.x <= p.x ? 1 : -1, pm = p.st === S.ATTACK ? p.move : null, weight = 1 / Math.sqrt(p.c.bulk);
    if (this.ph === PH.FINISH) { this.fallKO(p, dir); this.emit('hit', p, { x, y, power: 3, react: REACT.BLOW, dmg: 0, n: 1, src: src.i, mv: m.i ?? -1 }); return 'hit'; }
    // counter stances
    if (pm && pm.counter && p.f >= pm.su && p.f < pm.su + pm.ac && (!isProj || pm.absorb)) {
      this.emit('counter', p, { x, y }); p.meter = Math.min(METER_MAX, p.meter + 24);
      if (!isProj) { setState(src, S.STAGGER, 40); src.stop = 16; p.stop = 10; p.face = src.x >= p.x ? 1 : -1; const mi = MI[pm.counter]; startMove(this, p, mi); p.inv = 14; p.ctr = 30; } else { p.meter = Math.min(METER_MAX, p.meter + 40); p.stop = 6; } return 'counter';
    }
    // blocking
    const guarding = (p.st === S.BLOCK || p.st === S.BLOCKSTUN) && p.y <= 0, okH = m.hit === 'low' ? p.cr : m.hit === 'over' ? !p.cr : true;
    if (guarding && okH) {
      const power = (m.stop || 6) >= 10 ? 2 : 1; p.face = -dir;
      if (p.blk <= 6 + (p.mods.parry || 0) && p.st === S.BLOCK) {
        p.parries++; p.ctr = 34; p.meter = Math.min(METER_MAX, p.meter + 22); p.stop = 8; this.emit('parry', p, { x, y }); if (!isProj) { setState(src, S.STAGGER, 24); src.stop = 16; src.vx = -src.face * 2.2; } setState(p, S.IDLE); p.inv = 5; return 'parry';
      }
      setState(p, S.BLOCKSTUN, m.bs || 12); p.stop = Math.min(m.stop || 6, 9); if (!isProj) src.stop = p.stop; p.vx = dir * (m.kb || 2) * 0.85 * weight; if (cornered(p) && !isProj) src.vx = -dir * (m.kb || 2) * 0.9;
      const chip = isProj || m.special ? m.dmg * 0.12 : m.dmg * 0.03; p.hp = Math.max(1, p.hp - chip * (src.mods.dmg || 1) / (p.mods.def || 1)); p.meter = Math.min(METER_MAX, p.meter + 5); src.meter = Math.min(METER_MAX, src.meter + 3 * (src.mods.meter || 1)); this.emit('block', p, { x, y, power, src: src.i }); return 'block';
    }
    // super armour
    const chs = pm && p.f < pm.su + pm.ac, punish = pm && !chs;
    if (pm && pm.armor && p.arm > 0 && p.f >= pm.armor[0] && p.f < pm.armor[1]) { p.arm--; const d = m.dmg * 0.55; p.hp = Math.max(1, p.hp - d); p.stop = 5; if (!isProj) src.stop = m.stop; this.emit('armor', p, { x, y }); return 'armor'; }
    // clean hit
    const n = p.combo, scale = SCALE[Math.min(n, SCALE.length - 1)], ctr = src.ctr > 0 && n === 0; let dmg = m.dmg * src.c.stats.str / p.c.stats.def * scale * (chs ? 1.2 : punish ? 1.1 : 1) * (ctr ? 1.25 : 1) * (src.mods.dmg || 1) / (p.mods.def || 1); if (ctr) src.ctr = 0;
    dmg = Math.max(1, Math.round(dmg)); this.damage(src, p, dmg); p.combo++; p.cdmg += dmg; src.maxCombo = Math.max(src.maxCombo, p.combo); src.meter = Math.min(METER_MAX, src.meter + (dmg * 0.27 + 3) * (src.mods.meter || 1)); p.meter = Math.min(METER_MAX, p.meter + dmg * 0.16);
    const stop = (m.stop ?? 6) + (chs ? 3 : 0); p.stop = stop; if (!isProj) src.stop = stop; p.face = -dir; p.react = m.react || 1; p.dz += dmg * (n ? 0.75 : 1);
    const air = p.y > 0.02 || p.st === S.AIRHIT, lift = m.lift || 0; let hs = Math.max(11, (m.hs || 16) - Math.max(0, n - 4) * 2) + (chs ? 5 : 0);
    if (air || lift > 0) { let k = 1; for (let j = 0; j < p.jug; j++) k *= 0.92; /* no Math.pow: every browser must agree to the last bit */ setState(p, S.AIRHIT, 1); p.react = m.react || 5; p.jug++; p.air = m.spike && air ? 0 : p.air & 2; p.vy = m.spike && air ? -9 : Math.max(lift * k, air ? 3.3 * k : 0) * (0.6 + 0.4 * weight); p.vx = dir * (m.kb || 1.5) * (air && !lift ? 0.8 : 1) * weight; if (p.y <= 0) p.y = 0.03; }
    else {
      setState(p, S.HIT, hs); p.react = m.react || 1; p.vx = dir * (m.kb || 1.5) * weight; if (cornered(p) && !isProj) src.vx = -dir * (m.kb || 2) * 0.8;
      if (p.dz >= 330 && this.ph === PH.FIGHT) { setState(p, S.DIZZY, 96); p.dz = 0; this.emit('dizzy', p, {}); }
    }
    this.emit('hit', p, { x, y, power: stop >= 11 ? 3 : stop >= 8 ? 2 : 1, react: p.react, dmg, n: p.combo, ch: chs ? 1 : 0, ctr: ctr ? 1 : 0, src: src.i, mv: m.i ?? -1, pj: isProj ? isProj.type : -1, total: Math.round(p.cdmg) });
    this.checkKO(p, dir); return 'hit';
  }
  damage(src, p, d) { let h = p.hp - d; if (h <= 0 && p.ls) { p.ls = 0; h = 1; p.inv = 30; this.emit('laststand', p, {}); } if (this.o.training?.health) h = Math.max(1, h); src.dealt += Math.min(d, p.hp); p.hp = Math.max(0, h); }
  checkKO(p, dir) {
    if (p.hp > 0 || this.ph !== PH.FIGHT) return; const w = 1 - p.i; if (this.p[w].hp <= 0) this.p[w].hp = 1; this.winner = w; this.award(); this.proj.length = 0;
    const final = this.wins(w) >= this.o.rounds, src = this.p[w];
    if (final && this.o.finishers && this.cine < 0) { setState(p, S.DAZED); p.y = 0; p.vy = 0; p.vx = dir * 1.2; p.hp = 0; src.meter = METER_MAX; this.setPhase(PH.FINISH); this.emit('finish', p, {}); return; }
    this.fallKO(p, dir);
  }
  fallKO(p, dir) { p.hp = 0; const d = dir || -p.face; setState(p, S.AIRHIT, 1); p.react = REACT.BLOW; p.jug = 0; p.y = Math.max(p.y, 0.04); p.vy = 4.6; p.vx = d * 4.2; p.stop = 14; this.setPhase(PH.KO); this.emit('ko', p, { w: this.winner, perfect: this.p[1 - p.i].hp >= this.p[1 - p.i].maxHp ? 1 : 0 }); }

  // ---- throws ------------------------------------------------------------------------------------------------
  grabs(p, foe) {
    const m = p.move; if (p.st !== S.ATTACK || !m || !m.grab || p.stop) return; const t = p.f - m.su; if (t < 0 || t >= m.ac || p.hits) return;
    if (foe.y > 0.02 || foe.inv > 0 || foe.st === S.HIT || foe.st === S.BLOCKSTUN || foe.st === S.DOWN || foe.st === S.GETUP || foe.st === S.AIRHIT || foe.st >= S.THROW && foe.st !== S.STAGGER && foe.st !== S.DIZZY && foe.st !== S.DAZED) return;
    const d = (foe.x - p.x) * p.face; if (d < -0.1 || d > m.reach * (0.6 + 0.4 * p.c.bulk) + 0.1) return;
    if (this.ph === PH.FINISH) { this.fallKO(foe, p.face); return; }
    const mi = p.mv; setState(p, S.THROW, m.dur); p.mv = mi; p.hits = 1; setState(foe, S.THROWN, m.dur); foe.mv = -1; foe.face = -p.face; foe.vx = 0; p.vx = 0; this.emit('grab', p, { mv: mi, x: (p.x + foe.x) / 2 });
  }
  holdThrows() {
    for (const p of this.p) {
      if (p.st !== S.THROW) continue; const foe = this.p[1 - p.i], m = p.c.moves[p.mv]; if (!m) { setState(p, S.IDLE); continue; }
      if (foe.st === S.THROWN) {
        if (!m.special && p.f <= 9 && foe.buf === 6) { foe.buf = 0; for (const q of this.p) { setState(q, S.STAGGER, 12); q.vx = -q.face * 4.2; } this.emit('tech', foe, { x: (p.x + foe.x) / 2 }); continue; }
        const gx = p.x + p.face * 0.62 * (0.5 + 0.5 * p.c.bulk); foe.x += (gx - foe.x) * 0.35; foe.x = Math.max(-STAGE, Math.min(STAGE, foe.x)); if (Math.abs(gx) > STAGE) p.x -= p.face * 0.05;
        if (p.f >= m.at) { const d = Math.round(m.dmg * p.c.stats.str / foe.c.stats.def * (p.mods.dmg || 1) / (foe.mods.def || 1)); this.damage(p, foe, d); foe.combo++; foe.cdmg += d; p.meter = Math.min(METER_MAX, p.meter + 26); setState(foe, S.AIRHIT, 1); foe.react = REACT.BLOW; foe.jug = 4; foe.y = 0.35; foe.vy = m.tvy; foe.vx = p.face * m.tvx; foe.stop = 7; p.stop = 7; this.emit('hit', foe, { x: foe.x, y: 1.0, power: 3, react: REACT.BLOW, dmg: d, n: 1, src: p.i, mv: p.mv, th: 1, total: d }); this.checkKO(foe, p.face); if (this.ph !== PH.FIGHT) { setState(p, S.IDLE); } }
      }
      if (p.st === S.THROW && p.f >= m.dur) setState(p, S.IDLE);
    }
  }

  // ---- ultimates and finishers: both fighters are locked into a shared timeline ----------------------------------
  ultHit(p, foe, m, h) {
    if (foe.inv > 0 || foe.hidden) { p.hits = 0; return; }
    if ((foe.st === S.BLOCK || foe.st === S.BLOCKSTUN) && foe.y <= 0) { foe.hp = Math.max(1, foe.hp - 42); setState(foe, S.BLOCKSTUN, 26); foe.vx = p.face * 6.5; foe.stop = p.stop = 12; this.emit('block', foe, { x: h.x, y: h.y, power: 2, src: p.i }); return; }
    this.beginCine(p, foe, S.ULT, S.ULTV, MI.ult); this.emit('ulthit', p, {});
  }
  beginCine(p, foe, sa, sv, mi) { this.cine = p.i; this.cineT = 0; this.proj.length = 0; setState(p, sa); p.mv = mi; setState(foe, sv); p.y = foe.y = 0; p.vx = p.vy = foe.vx = foe.vy = 0; p.stop = foe.stop = 0; foe.face = -p.face; const g = (p.c.moves[mi].gap || 1.4) * p.face; let mid = (p.x + foe.x) / 2; const lim = STAGE - 1.2; mid = Math.max(-lim, Math.min(lim, mid)); p.x = mid - g / 2; foe.x = mid + g / 2; }
  runCine() {
    const p = this.p[this.cine], foe = this.p[1 - this.cine], fin = p.st === S.FIN, m = p.c.moves[fin ? MI.fin : MI.ult]; this.cineT++; p.f = foe.f = this.cineT; p.prev = foe.prev = 0;
    if (!fin) for (let i = 0; i < m.hits.length; i++) if (m.hits[i][0] === this.cineT) { const sum = m.hits.reduce((a, b) => a + b[1], 0), sc = Math.max(0.5, SCALE[Math.min(foe.combo, SCALE.length - 1)]), d = Math.max(1, Math.round(m.dmg * m.hits[i][1] / sum * sc * p.c.stats.str / foe.c.stats.def * (p.mods.dmg || 1) / (foe.mods.def || 1))); this.damage(p, foe, d); foe.cdmg += d; this.emit('ultblow', foe, { n: i, last: i === m.hits.length - 1 ? 1 : 0, dmg: d, x: foe.x, y: 1.2, src: p.i, total: Math.round(foe.cdmg) }); }
    if (this.cineT < m.dur) return;
    this.cine = -1;
    if (fin) { setState(foe, S.KO); foe.hp = 0; foe.pw = 9; setState(p, S.WIN); this.setPhase(PH.OVER); this.emit('findone', p, {}); this.emit('over', null, { w: this.winner }); return; }
    setState(p, S.IDLE); foe.combo++; p.maxCombo = Math.max(p.maxCombo, foe.combo);
    if (foe.hp <= 0) { this.winner = p.i; this.award(); this.fallKO(foe, p.face); this.emit('ultko', p, {}); }
    else { setState(foe, S.AIRHIT, 1); foe.react = REACT.BLOW; foe.jug = 6; foe.y = 0.3; foe.vy = 3.4; foe.vx = p.face * 4.4; }
  }

  // ---- projectiles -----------------------------------------------------------------------------------------------
  spawn(p, foe, type, o) {
    const d = PROJ[type], x = d.at === 'foe' ? foe.x + foe.vx * 0.12 : d.own ? p.x : p.x + p.face * (o.dx ?? 0.75);
    this.proj.push({ own: p.i, type: PT.indexOf(type), x: Math.max(-STAGE - 0.5, Math.min(STAGE + 0.5, x)), y: o.y ?? d.y, vx: d.vx * p.face, f: 0, life: d.life, dead: 0, id: ++this.pid }); this.emit('proj', p, { type: PT.indexOf(type), x, id: this.pid });
  }
  projBox(q, d, out) { out[0] = q.x - d.w; out[1] = q.x + d.w; out[2] = Math.max(0, q.y - d.h); out[3] = q.y + d.h; return out; }
  moveProj(frozen) {
    const P = this.proj; for (const q of P) {
      const d = PROJ[PT[q.type]], src = this.p[q.own], foe = this.p[1 - q.own]; q.f++; if (frozen) { q.dead = 1; continue; } if (q.dead) { continue; }
      if (d.follow) { const want = Math.sign(foe.x - q.x) * Math.abs(d.vx); q.vx += (want - q.vx) * 0.012 * d.follow; const ty = foe.y + 1.15; q.y += (ty - q.y) * 0.02 * d.follow; }
      q.x += q.vx * DT; if (q.f >= q.life || Math.abs(q.x) > STAGE + 1.4) { q.dead = 1; this.emit('projend', src, { type: q.type, x: q.x, y: q.y, id: q.id, fade: 1 }); continue; }
      if (q.f <= (d.delay || 0) || this.ph !== PH.FIGHT && this.ph !== PH.FINISH) continue;
      const box = this.projBox(q, d, this.pb); hurtBoxes(foe, this.hb[foe.i]);
      if (hitsAny(box, this.hb[foe.i])) { const r = this.land(src, foe, d, q.vx ? q.x : foe.x, Math.min(Math.max(q.y, 0.3), 1.4), { vx: q.vx, type: q.type }); if (r !== 'miss') { if (r === 'parry' && q.vx) { q.own = foe.i; q.vx *= -1.15; q.f = 0; continue; } q.dead = d.vx || d.wall ? 1 : 2; this.emit('projend', src, { type: q.type, x: q.x, y: q.y, id: q.id, hit: 1 }); if (this.ph !== PH.FIGHT) return; } }
    }
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; if (a.own === b.own || a.dead || b.dead) continue; const da = PROJ[PT[a.type]], db = PROJ[PT[b.type]]; if (da.solid === 0 || db.solid === 0 || da.own || db.own) continue; const A = [0, 0, 0, 0], B = [0, 0, 0, 0]; if (overlap(this.projBox(a, da, A), this.projBox(b, db, B))) { if (!da.wall) a.dead = 1; if (!db.wall) b.dead = 1; this.emit('clash', null, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); this.emit('projend', this.p[a.own], { type: a.type, x: a.x, y: a.y, id: a.id }); this.emit('projend', this.p[b.own], { type: b.type, x: b.x, y: b.y, id: b.id }); } }
    for (let i = P.length - 1; i >= 0; i--) if (P[i].dead === 1 || (P[i].dead === 2 && P[i].f >= P[i].life)) P.splice(i, 1);
  }
  /** finisher trigger is checked here so it works for local, AI and online play alike */
  tryFinisher(p, foe) { if (this.ph !== PH.FINISH || p.i !== this.winner || !canAct(p) || Math.abs(p.x - foe.x) > 2.7) return false; this.setPhase(PH.FINCINE); this.beginCine(p, foe, S.FIN, S.FINV, MI.fin); this.emit('fin', p, {}); return true; }
}
export const PROJ_TYPES = PT;

// During the finish window the ultimate input (or special) performs the finisher; holding it while walking in also works.
const base = Match.prototype.sim;
Match.prototype.sim = function (inp) {
  if (this.ph === PH.FINISH && this.cine < 0) {
    const w = this.winner, p = this.p[w], v = inp[w];
    if (v & (I.UL | I.SP) && this.tryFinisher(p, this.p[1 - w])) { p.prev = v; return; }
    inp = inp.slice(); inp[w] = v & ~(I.UL | I.SP);
  }
  base.call(this, inp);
};
