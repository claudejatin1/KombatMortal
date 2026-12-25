// Fighter state machine: movement, input buffering, blocking, move selection and cancels.
// Deterministic and engine-free so the server can run it too.
import { MI } from './data/fighters.js';

export const S = { IDLE: 0, WALKF: 1, WALKB: 2, CROUCH: 3, PREJUMP: 4, AIR: 5, LAND: 6, DASHF: 7, DASHB: 8, ATTACK: 9, BLOCK: 10, BLOCKSTUN: 11, HIT: 12, AIRHIT: 13, DOWN: 14, GETUP: 15, THROW: 16, THROWN: 17, DIZZY: 18, ULT: 19, ULTV: 20, KO: 21, WIN: 22, INTRO: 23, DAZED: 24, FIN: 25, FINV: 26, STAGGER: 27, LOSE: 28 };
export const I = { L: 1, R: 2, U: 4, D: 8, LP: 16, HP: 32, LK: 64, HK: 128, BL: 256, SP: 512, GR: 1024, UL: 2048 };
export const DT = 1 / 60;
const CMD = { NONE: 0, LP: 1, HP: 2, LK: 3, HK: 4, SP: 5, TH: 6, UL: 7, GC: 8 };
const BTN = { 1: 'lp', 2: 'hp', 3: 'lk', 4: 'hk' };
const RANK = { lp: 1, dlp: 1, lp2: 2, lk: 2, dlk: 2, hp: 4, lk2: 4, lp3: 5, dhp: 5, fhp: 5, hp2: 6, hk: 6, dhk: 6 };
export const METER_MAX = 300, GRAVITY = 17.2;

// every field is a plain number so snapshots, rollback and networking stay trivial
export const FIELDS = ['x', 'y', 'vx', 'vy', 'face', 'hp', 'meter', 'st', 'f', 'mv', 'hits', 'stun', 'stop', 'cr', 'combo', 'cdmg', 'jug', 'dz', 'blk', 'buf', 'bufT', 'bufD', 'prev', 'tapT', 'tapD', 'inv', 'react', 'ghost', 'ctr', 'cd1', 'cd2', 'cd3', 'cd4', 'arm', 'maxCombo', 'dealt', 'parries', 'air', 'ls', 'hidden', 'pw'];

export class FighterState {
  constructor(c, idx, mods = {}) { this.c = c; this.i = idx; this.mods = mods; for (const k of FIELDS) this[k] = 0; this.maxHp = Math.round(c.stats.hp * (mods.hp || 1)); this.reset(true); }
  reset(first) {
    const m = this.meter, k = [this.maxCombo, this.dealt, this.parries, this.prev]; for (const f of FIELDS) this[f] = 0;
    this.x = this.i ? 1.5 : -1.5; this.face = this.i ? -1 : 1; this.hp = this.maxHp; this.mv = -1; this.blk = 99; this.meter = first ? (this.mods.startMeter || 0) : m; if (!first) [this.maxCombo, this.dealt, this.parries, this.prev] = k;
    this.ls = this.mods.lastStand ? 1 : 0;
  }
  save(o) { for (const k of FIELDS) o.push(Math.round(this[k] * 1e4) / 1e4); return o; }
  load(a, p) { for (const k of FIELDS) this[k] = a[p++]; return p; }
  get move() { return this.mv >= 0 ? this.c.moves[this.mv] : null; }
  get grounded() { return this.y <= 0; }
}

export const canAct = (p) => p.st <= S.CROUCH || p.st === S.BLOCK || p.st === S.DASHF || (p.st === S.LAND && p.f >= 3) || (p.st === S.DASHB && p.f >= 12);
export function setState(p, st, stun = 0) { p.st = st; p.f = 0; p.stun = stun; if (st !== S.ATTACK) { p.mv = -1; p.hits = 0; p.ghost = 0; p.hidden = 0; } if (st !== S.CROUCH && st !== S.BLOCK && st !== S.BLOCKSTUN && st !== S.ATTACK) p.cr = 0; }

export function readInput(p, inp, live) {
  const pressed = inp & ~p.prev; p.prev = inp;
  p.blk = inp & I.BL ? (pressed & I.BL ? 0 : Math.min(p.blk + 1, 99)) : 99;
  if (p.bufT > 0) p.bufT--; else p.buf = 0;
  const fwd = p.face > 0 ? I.R : I.L, back = p.face > 0 ? I.L : I.R; let c = 0;
  if ((pressed & I.UL) || ((pressed & (I.SP | I.BL)) && (inp & I.SP) && (inp & I.BL))) c = CMD.UL;
  else if ((pressed & I.GR) || ((pressed & (I.LP | I.LK)) && (inp & I.LP) && (inp & I.LK))) c = CMD.TH;
  else if (pressed & I.SP) c = CMD.SP; else if (pressed & I.HP) c = CMD.HP; else if (pressed & I.HK) c = CMD.HK; else if (pressed & I.LP) c = CMD.LP; else if (pressed & I.LK) c = CMD.LK;
  if (c) { p.buf = c; p.bufT = 9; p.bufD = (inp & fwd ? 1 : 0) | (inp & back ? 2 : 0) | (inp & I.D ? 4 : 0) | (inp & I.U ? 8 : 0); }
  // double tap to dash
  if (p.tapT > 0) p.tapT--; let dash = 0;
  if (pressed & fwd) { if (p.tapD === 1 && p.tapT > 0) dash = 1; p.tapD = 1; p.tapT = 13; } else if (pressed & back) { if (p.tapD === 2 && p.tapT > 0) dash = 2; p.tapD = 2; p.tapT = 13; }
  return live ? dash : 0;
}

export function startMove(M, p, mi) {
  const m = p.c.moves[mi]; if (!m) return false;
  if (m.special) { if (p['cd' + m.special] > 0) return false; p['cd' + m.special] = Math.round((m.cd || 60) * (p.mods.cd || 1)) + m.su + m.ac; }
  if (m.cost) { if (p.meter < m.cost) return false; p.meter -= m.cost; }
  if (m.ult) { if (p.meter < METER_MAX) return false; p.meter = 0; }
  p.st = S.ATTACK; p.f = 0; p.mv = mi; p.hits = 0; p.stun = 0; p.buf = 0; p.bufT = 0; p.cr = m.low ? 1 : 0; p.ghost = 0; p.hidden = 0; p.arm = m.armor ? m.armor[2] : 0;
  if (p.grounded && m.air !== 1) p.vx *= 0.25;
  M.emit('move', p, { mv: mi });
  if (m.ult) { M.emit('ultstart', p, {}); p.stop = 8; M.p[1 - p.i].stop = Math.max(M.p[1 - p.i].stop, 26); p.stop = 26; }
  return true;
}
function resolve(p, cmd, d, air) {
  if (cmd === CMD.UL) return air ? -1 : MI.ult;
  if (cmd === CMD.TH) return air ? -1 : MI.th;
  if (cmd === CMD.SP) { const k = d & 4 ? 3 : d & 1 ? 2 : d & 2 ? 4 : 1; const m = p.c.moves[MI['sp' + k]]; return air && !m.air ? -1 : m.i; }
  const b = BTN[cmd]; if (!b) return -1;
  if (air) return MI['a' + b]; if (d & 4) return MI['d' + b]; if (cmd === CMD.HP && d & 1) return MI.fhp; return MI[b];
}
/** Decide whether the buffered command may come out right now (neutral, cancel or air). */
function tryBuffer(M, p) {
  if (!p.buf) return false; const cur = p.st === S.ATTACK ? p.move : null, air = p.y > 0.02 || p.st === S.AIR; let mi = -1;
  if (!cur) { if (!(canAct(p) || p.st === S.AIR)) return false; if (p.st === S.AIR && p.air >= 1) return false; mi = resolve(p, p.buf, p.bufD, air); if (mi === MI.ult && p.meter < METER_MAX) { mi = resolve(p, CMD.SP, p.bufD, air); } }
  else {
    const touched = p.hits !== 0; if (!touched || p.f < cur.su || p.f > cur.su + cur.ac + cur.re * 0.75) return false;
    if (p.buf === CMD.UL) { if ((cur.cx || cur.special) && p.meter >= METER_MAX && !air) mi = MI.ult; else return false; }
    else if (p.buf === CMD.SP) { if (!cur.cx || cur.special) return false; mi = resolve(p, CMD.SP, p.bufD, air); }
    else if (p.buf === CMD.TH) return false;
    else {
      const b = BTN[p.buf]; if (cur.air) { const n = cur.next && cur.next[b]; if (!n) return false; mi = MI[n]; }
      else { const want = resolve(p, p.buf, p.bufD & 4, false), id = p.c.moves[want].id; if (cur.next && cur.next[b] && !(p.bufD & 4 && !cur.low)) mi = MI[cur.next[b]]; else if (RANK[id] > (RANK[cur.id] || 9)) mi = want; else return false; }
    }
  }
  if (mi < 0) return false; const ok = startMove(M, p, mi); if (ok && air) p.air++; if (!ok) p.buf = 0; return ok;
}

export function updateFighter(M, p, foe, inp) {
  const live = M.live(p); if (!live) inp &= 0;
  const dash = readInput(p, inp, live && p.st <= S.CROUCH), fwd = p.face > 0 ? I.R : I.L, back = p.face > 0 ? I.L : I.R, spd = p.c.stats.spd * (p.mods.spd || 1);
  for (let k = 1; k <= 4; k++) if (p['cd' + k] > 0) p['cd' + k]--;
  if (p.stop > 0) { p.stop--; return; }
  if (p.inv > 0) p.inv--; if (p.ctr > 0) p.ctr--; if (p.dz > 0 && p.st !== S.HIT && p.st !== S.AIRHIT) p.dz = Math.max(0, p.dz - 0.9);
  p.f++;
  const facing = foe.x === p.x ? p.face : foe.x > p.x ? 1 : -1;
  if (p.combo && p.st !== S.HIT && p.st !== S.AIRHIT && p.st !== S.DOWN && p.st !== S.THROWN && p.st !== S.ULTV && p.st !== S.DIZZY && p.st !== S.STAGGER) { M.emit('comboend', p, { n: p.combo, dmg: Math.round(p.cdmg) }); p.combo = 0; p.cdmg = 0; p.jug = 0; }

  switch (p.st) {
    case S.IDLE: case S.WALKF: case S.WALKB: case S.CROUCH: case S.BLOCK: case S.DASHF: case S.DASHB: case S.LAND: {
      if (p.st !== S.DASHF && p.st !== S.DASHB) p.face = facing;
      if (live && tryBuffer(M, p)) return;
      if (p.st === S.DASHF) { p.vx = p.face * 5.0 * spd * Math.max(0, 1 - p.f / 19); if (p.f >= 17 || (inp & I.BL && p.f > 7)) setState(p, S.IDLE); else break; }
      if (p.st === S.DASHB) { p.vx = -p.face * 5.6 * spd * Math.max(0, 1 - p.f / 18); if (p.f >= 18) setState(p, S.IDLE); else break; }
      if (p.st === S.LAND && p.f < 4) { p.vx = 0; break; }
      if (inp & I.BL) { if (p.st !== S.BLOCK) setState(p, S.BLOCK); p.cr = inp & I.D ? 1 : 0; p.vx = 0; break; }
      if (dash) { setState(p, dash === 1 ? S.DASHF : S.DASHB); if (dash === 2) p.inv = 7; M.emit('dash', p, { b: dash === 2 }); break; }
      if (inp & I.U && !(inp & I.D)) { setState(p, S.PREJUMP); p.pw = inp & fwd ? 1 : inp & back ? -1 : 0; p.vx = 0; break; }
      if (inp & I.D) { if (p.st !== S.CROUCH) setState(p, S.CROUCH); p.cr = 1; p.vx = 0; break; }
      const w = inp & fwd ? 1 : inp & back ? -1 : 0, want = w > 0 ? S.WALKF : w < 0 ? S.WALKB : S.IDLE;
      if (p.st !== want) { const f = p.st === S.WALKF || p.st === S.WALKB ? 0 : 0; setState(p, want); p.f = f; }
      p.vx = w > 0 ? p.face * 2.35 * spd : w < 0 ? -p.face * 1.9 * spd : 0; break;
    }
    case S.PREJUMP: p.vx = 0; if (p.f >= 4) { setState(p, S.AIR); p.vy = 6.75; p.vx = p.pw * p.face * 3.1 * spd; p.y = 0.03; p.air = 0; M.emit('jump', p, {}); } break;
    case S.AIR: if (live) tryBuffer(M, p); break;
    case S.ATTACK: attack(M, p, foe, facing, live, inp); break;
    case S.BLOCKSTUN: p.vx *= 0.86; if (live && p.buf === CMD.HP && p.meter >= p.c.moves[MI.gc].cost && inp & I.BL) { p.buf = 0; startMove(M, p, MI.gc); p.inv = 10; break; } if (--p.stun <= 0) { setState(p, inp & I.BL ? S.BLOCK : S.IDLE); if (p.st === S.BLOCK) p.blk = 50; } break;
    case S.HIT: p.vx *= 0.88; if (--p.stun <= 0) { setState(p, S.IDLE); p.react = 0; } break;
    case S.STAGGER: p.vx *= 0.86; if (--p.stun <= 0) setState(p, S.IDLE); break;
    case S.DIZZY: p.vx = 0; if (inp & ~p.prev) p.stun -= 2; if (--p.stun <= 0) { setState(p, S.IDLE); p.dz = 0; } break;
    case S.DOWN: p.vx *= 0.82; if (p.f >= (p.pw ? 14 : 34)) { setState(p, S.GETUP); } break;
    case S.GETUP: p.vx = 0; p.face = facing; if (p.f >= 25) { setState(p, S.IDLE); p.inv = 6; } break;
    case S.DAZED: p.vx *= 0.8; break;
    case S.THROWN: p.vx = 0; if (foe.st !== S.THROW) setState(p, S.IDLE); break;
    default: p.vx *= 0.8; break;
  }
}

function attack(M, p, foe, facing, live, inp) {
  const m = p.move, f = p.f; if (!m) { setState(p, S.IDLE); return; }
  const ground = p.y <= 0;
  if (live) {
    if (p.hits && m.jc && inp & I.U && f >= m.su && f < m.su + m.ac + 14) { setState(p, S.AIR); p.vy = 7.3; p.y = 0.03; p.vx = p.face * 1.9; p.air = 0; M.emit('jump', p, { sj: 1 }); return; }
    if (tryBuffer(M, p)) return;
  }
  // movement written into the move
  let v = null; if (m.mvx) for (const s of m.mvx) if (f >= s[0] && f < s[1]) v = s[2];
  if (v !== null) p.vx = v * p.face; else if (ground) p.vx *= 0.80;
  p.ghost = (m.pass && f >= m.su - 1 && f < m.su + m.ac) || (m.ghost && f >= m.ghost[0] && f < m.ghost[1]) ? 1 : 0;
  if (m.inv && f >= m.inv[0] && f < m.inv[1]) p.inv = Math.max(p.inv, 1);
  if (m.hop && f === m.hop[0]) { p.vy = m.hop[1]; p.y = 0.03; p.vx = p.face * m.hop[2]; }
  if (m.fly) { if (f >= m.fly[0] && f < m.fly[1]) { p.y += (m.fly[2] - p.y) * 0.22; p.vy = 0; } }
  if (m.tp) { p.hidden = f >= m.tp[0] - 4 && f < m.tp[0] + 5 ? 1 : 0; if (f === m.tp[0]) { const side = facing; M.emit('tp', p, { x: p.x }); let nx = foe.x + side * m.tp[2]; if (Math.abs(nx) > 7.1) nx = foe.x - side * m.tp[2]; p.x = nx; p.y = 0; p.vy = 0; p.vx = 0; p.face = foe.x > p.x ? 1 : -1; M.emit('tpin', p, { x: p.x }); } }
  if (m.proj) for (const q of m.proj) if (f === q[0]) M.spawn(p, foe, q[1], q[2] || {});
  if (m.air === 1) { if (ground && f > 1) { setState(p, S.LAND); M.emit('land', p, {}); } return; }
  if (f >= m.total && p.y <= 0) { setState(p, S.IDLE); if (inp & I.D) { p.st = S.CROUCH; p.cr = 1; p.f = 10; } else if (inp & I.BL) p.st = S.BLOCK; }
}

export function integrate(M, p) {
  if (p.stop > 0) return; const m = p.move, flying = p.st === S.ATTACK && m && m.fly && p.f >= m.fly[0] && p.f < m.fly[1];
  p.x += p.vx * DT;
  if (p.y > 0 || p.vy > 0) {
    if (!flying) { p.vy -= GRAVITY * (p.st === S.AIRHIT ? 1 + 0.08 * p.jug : 1) * DT; p.y += p.vy * DT; }
    if (p.y <= 0) {
      p.y = 0; const v = p.vy; p.vy = 0;
      if (p.st === S.AIR) { setState(p, S.LAND); p.vx = 0; M.emit('land', p, {}); }
      else if (p.st === S.AIRHIT) { if (p.stun > 0 && v < -7.5 && !(p.air & 2)) { p.air |= 2; p.vy = 3.1; p.y = 0.02; p.vx *= 0.5; M.emit('bounce', p, { x: p.x }); } else { const dead = p.hp <= 0; setState(p, dead ? S.KO : S.DOWN); p.vx *= 0.35; p.pw = !dead && (p.prev & I.BL) ? 1 : 0; M.emit('fall', p, { x: p.x, hard: v < -6 }); } }
      else if (p.st === S.ATTACK && m && !m.air) { p.vx = 0; M.emit('land', p, {}); }
    }
  }
}
