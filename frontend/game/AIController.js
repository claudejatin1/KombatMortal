// Computer opponent. It reads the same match state a player sees, but only after a human-like reaction delay,
// decides from what the opponent is doing, and (on Hard) keeps statistics about the player's habits.
import { S, I, METER_MAX } from './CharacterController.js';
import { MI, PROJ } from './data/fighters.js';
import { PROJ_TYPES } from './CombatSystem.js';

export const DIFF = {
  easy:   { react: 30, block: 0.26, low: 0.3, aggr: 0.36, combo: 0.12, special: 0.30, punish: 0.22, parry: 0,    throwT: 0.05, adapt: 0,   think: 26, ult: 0.25, antiAir: 0.15 },
  normal: { react: 18, block: 0.58, low: 0.6, aggr: 0.56, combo: 0.52, special: 0.55, punish: 0.58, parry: 0.05, throwT: 0.20, adapt: 0.4, think: 15, ult: 0.65, antiAir: 0.45 },
  hard:   { react: 11, block: 0.84, low: 0.86, aggr: 0.74, combo: 0.90, special: 0.80, punish: 0.90, parry: 0.18, throwT: 0.42, adapt: 1,   think: 8,  ult: 0.95, antiAir: 0.80 },
};
// combo routes: [buttons, extra direction, frames to wait after contact]
const ROUTES = {
  light: [[['lp'], ['lp'], ['lp']], [['lp'], ['lp'], ['hp'], ['sp', 'F']], [['lk'], ['lk'], ['hk']], [['lp'], ['lp'], ['hk']], [['lp'], ['hp'], ['hp']]],
  launch: [[['lp'], ['lp'], ['hp', 'D'], ['jump'], ['lp', 'A'], ['lk', 'A'], ['hk', 'A']], [['hp', 'D'], ['jump'], ['lp', 'A'], ['hp', 'A']], [['lp', 'D'], ['hp', 'D'], ['jump'], ['lk', 'A'], ['hk', 'A']]],
  heavy: [[['hp'], ['hp']], [['hp'], ['sp', 'F']], [['hk'], ['sp', 'N']]], low: [[['lk', 'D'], ['lk', 'D'], ['hk', 'D']], [['lk', 'D'], ['hk', 'D']]],
};
const B = { lp: I.LP, hp: I.HP, lk: I.LK, hk: I.HK, sp: I.SP };

export class AIController {
  constructor(level = 'normal', seed = 99, style = {}) { this.k = { ...DIFF[level], ...style }; this.level = level; this.s = (seed >>> 0) || 1; this.hist = []; this.plan = null; this.t = 0; this.hold = 0; this.holdT = 0; this.stat = { high: 1, low: 1, over: 1, thr: 1, proj: 1, jump: 1, block: 1, wake: 1, n: 0 }; this.lastMv = -1; this.think = 0; this.guard = 0; this.guardLow = 0; this.goal = 'close'; this.goalT = 0; }
  r() { let x = this.s; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.s = x; return x / 4294967296; }
  /** returns an input bitmask for this tick */
  update(M, me) {
    const p = M.p[me], q = M.p[1 - me], k = this.k; this.t++;
    // the AI perceives the opponent through a delay line = reaction time
    this.hist.push({ st: q.st, f: q.f, mv: q.mv, x: q.x, y: q.y, vx: q.vx, cr: q.cr, blk: q.st === S.BLOCK }); if (this.hist.length > 60) this.hist.shift();
    const seen = this.hist[Math.max(0, this.hist.length - 1 - Math.round(k.react * (0.8 + 0.4 * this.r())))]; this.learn(q);
    const fwd = p.face > 0 ? I.R : I.L, back = p.face > 0 ? I.L : I.R, gap = Math.abs(q.x - p.x), reach = p.c.moves[MI.lp].reach + 0.35, far = p.c.moves[MI.hp].reach + 0.35; let out = 0;
    if (!M.live(p)) return 0;
    if (M.ph === 5) { return gap > 2.2 ? fwd : (this.t % 24 < 3 && this.r() < 0.9 ? I.UL : 0); }        // finisher
    // ---- defence -----------------------------------------------------------------------------------------
    const mv = seen.st === S.ATTACK && seen.mv >= 0 ? q.c.moves[seen.mv] : null, stillAtk = q.st === S.ATTACK; let danger = 0, low = 0, over = 0;
    if (mv && stillAtk) { const r = (mv.reach || 1) + 0.55 + (mv.mvx ? 1.6 : 0); if (!mv.grab && gap < r) { danger = 1; low = mv.hit === 'low'; over = mv.hit === 'over'; } if (mv.grab && gap < 1.5 && this.r() < k.throwT * 0.3) return I.U; }
    for (const pr of M.proj) if (pr.own !== me && !pr.dead) { const d = PROJ[PROJ_TYPES[pr.type]], dx = (p.x - pr.x) * Math.sign(pr.vx || 1); if (pr.f < k.react * 0.7) continue; if (d.vx ? dx > -0.3 && dx < Math.abs(pr.vx) * 0.32 + 0.6 : Math.abs(p.x - pr.x) < d.w + 0.5) { danger = 2; low = d.hit === 'low'; if (!d.vx && this.r() < 0.5 && !p.stun) { this.setHold(this.r() < 0.6 ? back : fwd, 9); } } }
    if (p.st === S.BLOCKSTUN && stillAtk) danger = 1;
    if (danger && p.st < S.ATTACK || p.st === S.BLOCK || p.st === S.BLOCKSTUN) {
      if (this.guard <= 0 && danger) { const adapt = k.adapt * 0.18 * (this.stat.n > 12 ? 1 : 0); this.guard = this.r() < k.block + adapt ? 14 + Math.floor(this.r() * 10) : -12; const gl = low ? this.r() < k.low : over ? this.r() > k.low : this.r() < 0.3 + k.adapt * 0.4 * (this.stat.low / (this.stat.low + this.stat.over + this.stat.high * 0.4)); this.guardLow = gl ? 1 : 0; if (this.r() < k.parry && danger === 1 && mv && seen.f < mv.su) { this.guard = 7; } }
      if (p.st === S.BLOCKSTUN && p.meter >= 75 && this.level === 'hard' && this.r() < 0.02) return I.BL | I.HP;
    }
    if (this.guard > 0) { this.guard--; if (danger || this.guard > 4 || p.st === S.BLOCKSTUN) { this.plan = null; return I.BL | (this.guardLow ? I.D : 0); } } else if (this.guard < 0) this.guard++;
    // ---- running combo --------------------------------------------------------------------------------------
    if (this.plan) { const o = this.follow(p, q, fwd, back); if (o !== null) return o; }
    if (this.holdT > 0) { this.holdT--; return this.hold; }
    if (p.st >= S.ATTACK && p.st !== S.BLOCK) return 0;
    if (p.st === S.AIR) { if (gap < 1.7 && p.vy < 2.4 && this.r() < 0.25) return [I.LK, I.HK, I.HP][Math.floor(this.r() * 3)]; return 0; }
    // ---- punish and anti-air ------------------------------------------------------------------------------------
    const openings = (mv && q.st === S.ATTACK && q.mv === seen.mv && q.f > mv.su + mv.ac + 2 && !q.hits) || q.st === S.STAGGER || q.st === S.DIZZY || (p.ctr > 0 && gap < 1.8);
    if (openings && this.r() < k.punish * 0.6) { if (gap < reach + 0.15) { if (p.meter >= METER_MAX && this.r() < k.ult) return this.tap(I.UL); return this.start(this.r() < k.combo ? 'launch' : 'light'); } if (gap < 3.0) { this.setHold(fwd, 3); return fwd; } }
    if (seen.st === S.AIR && gap < 2.0 && q.y > 0.4 && this.r() < k.antiAir * 0.25) { if (p.cd3 <= 0 && this.r() < 0.6) return this.tap(I.SP | I.D); return this.tap(I.HP | I.D); }
    // ---- neutral ---------------------------------------------------------------------------------------------------
    if (--this.think > 0) return this.move(gap, fwd, back, far); this.think = Math.round(k.think * (0.6 + 0.8 * this.r()));
    const adaptBlock = k.adapt && this.stat.block > this.stat.n * 0.35, x = this.r();
    if (p.meter >= METER_MAX && gap < 2.0 && x < k.ult * 0.35) return this.tap(I.UL);
    if (gap > 2.6) {
      if (x < k.special * 0.42) { const c = p.c.s, o = []; if (p.cd1 <= 0 && c[0].proj) o.push(I.SP); if (p.cd2 <= 0 && gap < 4.4) o.push(I.SP | fwd); if (p.cd3 <= 0 && c[2].proj && !['spikes', 'decree', 'nova'].includes(c[2].proj[0][1])) o.push(I.SP | I.D); if (p.cd4 <= 0 && c[3].proj && c[3].proj[0][1] !== 'nova' && gap < 5) o.push(I.SP | back); if (o.length) return this.tap(o[Math.floor(this.r() * o.length)]); }
      if (k.adapt && this.stat.proj > 6 && x > 0.80) { this.setHold(I.U | fwd, 5); return this.hold; }
      if (x > 0.93 - k.aggr * 0.1) { this.dash = 1; this.setHold(fwd, 2); return fwd; }
      this.goal = this.r() < k.aggr + 0.25 ? 'close' : 'hover';
    } else if (gap < reach) {
      if (x < k.aggr) {
        if (this.r() < k.throwT * (adaptBlock || q.st === S.BLOCK ? 1.5 : 0.45)) return this.tap(I.GR);
        if (q.st === S.BLOCK && this.r() < 0.5) return q.cr ? this.tap(I.HP | fwd) : this.start('low');
        if (p.c.s[3].grab && p.cd4 <= 0 && this.r() < 0.25) return this.tap(I.SP | back);
        return this.start(this.r() < k.combo * 0.55 ? 'launch' : this.r() < 0.34 ? 'low' : this.r() < 0.3 ? 'heavy' : 'light');
      }
      this.goal = this.r() < 0.4 ? 'back' : 'hover'; if (this.r() < 0.12 * k.special && p.c.s[3].counter && p.cd4 <= 0) return this.tap(I.SP | back);
    } else {
      if (x < k.aggr * 0.55) { const o = []; if (gap < far + 0.1) o.push(I.HP, I.HK); o.push(I.HP | fwd); if (p.cd2 <= 0 && this.r() < k.special) o.push(I.SP | fwd); if (p.cd3 <= 0 && this.r() < k.special * 0.5) o.push(I.SP | I.D); return this.tap(o[Math.floor(this.r() * o.length)]); }
      if (x > 0.94) { this.setHold(I.U | fwd, 5); return this.hold; } this.goal = this.r() < k.aggr ? 'close' : this.r() < 0.5 ? 'hover' : 'back';
    }
    return this.move(gap, fwd, back, far);
  }
  move(gap, fwd, back, far) { if (this.goal === 'close') return gap > 0.95 ? fwd : 0; if (this.goal === 'back') return gap < 3.4 ? back : 0; const w = far + 0.35 + 0.3 * Math.sin(this.t * 0.05); return gap > w + 0.2 ? fwd : gap < w - 0.2 ? back : 0; }
  setHold(b, n) { this.hold = b; this.holdT = n; }
  tap(b) { this.setHold(b, 2); this.last = b; return b; }
  start(kind) { const R = ROUTES[kind], r = R[Math.floor(this.r() * R.length)], n = this.r() < this.k.combo ? r.length : Math.min(r.length, 1 + Math.floor(this.r() * 2)); this.plan = { r: r.slice(0, n), i: 0, w: 0, t: 0 }; return 0; }
  follow(p, q, fwd, back) {
    const P = this.plan, s = P.r[P.i]; P.t++; if (P.t > 90 || (P.i > 0 && p.st < S.PREJUMP && !['jump'].includes(s?.[0]) && P.w > 10)) { this.plan = null; return null; } if (!s) { this.plan = null; return null; }
    if (P.press > 0) { P.press--; return P.b; }
    const ready = P.i === 0 ? p.st < S.PREJUMP || p.st === S.BLOCK : s[1] === 'A' ? p.y > 0.25 && (p.st === S.AIR ? p.vy < 5.2 && Math.abs(p.x - q.x) < 1.8 : p.st === S.ATTACK && p.hits) : p.st === S.ATTACK && p.hits && p.stop <= 1;
    if (!ready) { P.w++; if (p.st >= S.BLOCKSTUN && p.st <= S.DOWN) { this.plan = null; return null; } if (p.st === S.ATTACK && !p.hits && P.w > 40) this.plan = null; return 0; }
    if (P.i > 0 && p.st === S.ATTACK && q.st === S.BLOCKSTUN && this.k.adapt && P.i > 1) { this.plan = null; return I.BL; }
    P.w = 0; const d = s[1] === 'D' ? I.D : s[1] === 'F' ? fwd : s[1] === 'B' ? back : 0; P.b = s[0] === 'jump' ? I.U : B[s[0]] | d; P.press = s[0] === 'jump' ? 4 : 1; P.i++; return P.b;
  }
  learn(q) {
    const s = this.stat; if (q.st === S.ATTACK && q.f <= 1 && q.mv >= 0) { const m = q.c.moves[q.mv]; s.n++; if (m.grab) s.thr++; else if (m.proj) s.proj++; else if (m.hit === 'low') s.low++; else if (m.hit === 'over') s.over++; else s.high++; } if (q.st === S.BLOCK && q.f === 1) s.block++; if (q.st === S.PREJUMP && q.f === 1) s.jump++;
    if (s.n > 60) for (const k in s) s[k] *= 0.6;
  }
}
