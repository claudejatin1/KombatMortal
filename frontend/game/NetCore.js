// Client half of the netcode, free of any DOM so it can be tested in Node.
// The server confirms the inputs both players used on every tick. This class keeps two copies of the match:
//   C  the confirmed match, advanced only with inputs the server has accepted, and corrected by its snapshots
//   M  the predicted match on screen, which runs ahead using your real inputs and a guess for the opponent
// When a guess turns out wrong, M is rebuilt from C (rollback) and the visual difference is blended away.
import { Match } from './CombatSystem.js';
import { DT } from './CharacterController.js';

export const SNAP_EVERY = 30, INPUT_DELAY = 2, MAX_AHEAD = 32, PROTOCOL = 3;
// shown the moment they are predicted; everything else waits for the server's word
const FAST = new Set(['move', 'hit', 'block', 'parry', 'armor', 'counter', 'dash', 'jump', 'land', 'proj', 'projend', 'clash', 'tp', 'tpin', 'bounce', 'fall', 'grab', 'tech', 'comboend', 'ultstart', 'dizzy']);

export class RollbackClient {
  constructor(cfg, me, send) { this.cfg = cfg; this.me = me; this.send = send; this.M = new Match(cfg); this.C = new Match(cfg); this.reset(); }
  get match() { return this.M; }
  reset(tick = 0, snap = null) { if (snap) { this.C.load(snap); this.M.load(snap); } this.t = this.ct = tick; this.mine = new Map(); this.used = new Map(); this.opp = 0; this.acc = 0; this.alpha = 0; this.rate = 1; this.dirty = false; this.seen = new Map(); this.off = [[0, 0], [0, 0]]; this.prev = [[0, 0], [0, 0]]; this.stats = { rollbacks: 0, resim: 0, desyncs: 0, stalls: 0, maxDepth: 0 }; this.ahead = 3; this.stalled = false; this.snapPrev(); for (let k = 1; k <= INPUT_DELAY; k++) this.mine.set(tick + k, 0); }
  snapPrev() { this.M.p.forEach((p, i) => { this.prev[i][0] = p.x; this.prev[i][1] = p.y; }); }
  /** server packet: accepted inputs for steps first .. first + list.length - 1; ahead = how many of my inputs it still holds */
  onInputs(first, list, ahead) { for (let j = 0; j < list.length; j++) { const k = first + j; if (k !== this.ct + 1) continue; const v = list[j]; this.C.step(v); this.ct = k; this.confirmed(this.C); if (k % SNAP_EVERY === 0) this.C.load(this.C.save()); this.opp = v[1 - this.me]; const u = this.used.get(k); if (k <= this.t && (!u || u[0] !== v[0] || u[1] !== v[1])) this.dirty = true; this.used.delete(k); this.mine.delete(k); } if (this.ct > this.t) { this.t = this.ct; this.dirty = true; } if (ahead !== undefined) this.pace(ahead); }
  /** full state from the server, compared with ours; ours loses any disagreement */
  onSnapshot(tick, snap) { if (tick !== this.ct) { if (tick > this.ct) { this.C.load(snap); this.ct = tick; if (this.t < tick) this.t = tick; this.dirty = true; } return true; } const mine = this.C.save(); for (let i = 0; i < snap.length; i++) if (Math.abs((mine[i] ?? 1e9) - snap[i]) > 1e-6) { this.stats.desyncs++; this.C.load(snap); this.dirty = true; return false; } return true; }
  /** keep our inputs arriving just before the server needs them */
  pace(a) { this.ahead += (a - this.ahead) * .2; const e = this.ahead - 3.2; this.rate = e < -3 ? 1.12 : e < -.8 ? 1.035 : e > 8 ? .88 : e > 1.6 ? .97 : 1; }
  confirmed(X) { this.queue ||= []; for (const e of X.events) { if (FAST.has(e.t) && this.dup(e)) continue; if (FAST.has(e.t) && e.k < this.t - 14) continue; this.queue.push(e); } }
  dup(e) { const key = `${e.t}|${e.i}|${e.id ?? ''}`, l = this.seen.get(key); if (l && l.some((k) => Math.abs(k - e.k) <= 3)) return true; if (l) { l.push(e.k); if (l.length > 6) l.shift(); } else this.seen.set(key, [e.k]); if (this.seen.size > 400) this.seen.clear(); return false; }
  step(k, live) { const a = this.mine.get(k) ?? this.lastMine ?? 0, v = this.me ? [this.opp, a] : [a, this.opp]; this.used.set(k, v); this.M.step(v); if (live) for (const e of this.M.events) if (FAST.has(e.t) && !this.dup(e)) (this.queue ||= []).push(e); if (k % SNAP_EVERY === 0) this.M.load(this.M.save()); }
  rollback() { const M = this.M, old = M.p.map((p) => [p.x, p.y, p.st]), depth = this.t - this.ct; M.load(this.C.save()); for (let k = this.ct + 1; k <= this.t; k++) { this.step(k, true); } this.stats.rollbacks++; this.stats.resim += depth; this.stats.maxDepth = Math.max(this.stats.maxDepth, depth); M.p.forEach((p, i) => { for (const a of [0, 1]) { const d = old[i][a] - (a ? p.y : p.x); if (Math.abs(d) < 1.6) { this.off[i][a] += d; this.prev[i][a] -= d; } else { this.off[i][a] = 0; this.prev[i][a] = a ? p.y : p.x; } } }); this.dirty = false; }
  /** advance by real time. read() returns my current buttons */
  update(dt, read, emit) {
    if (this.dirty) this.rollback(); this.acc += Math.min(dt, .1) * this.rate; let n = 0; this.stalled = false; while (this.acc >= DT && n++ < 8) { if (this.t - this.ct >= MAX_AHEAD) { this.stalled = true; this.stats.stalls++; this.acc = 0; break; } this.acc -= DT; const k = this.t + 1, v = read() | 0; this.lastMine = v; this.mine.set(k + INPUT_DELAY, v); this.send(k + INPUT_DELAY, v); this.snapPrev(); this.t = k; this.step(k, true); } if (n >= 8) this.acc = 0; this.alpha = Math.min(1, this.acc / DT); const f = Math.exp(-dt * 13); for (const o of this.off) { o[0] *= f; o[1] *= f; } if (this.queue?.length) { const q = this.queue; this.queue = []; for (const e of q) emit(e, this.M); }
  }
  pos(i) { const p = this.M.p[i], q = this.prev[i], k = Math.abs(p.x - q[0]) > .8 ? 1 : this.alpha, o = this.off[i]; return [q[0] + (p.x - q[0]) * k + o[0], Math.max(0, q[1] + (p.y - q[1]) * k + o[1])]; }
}

// ---- wire format -------------------------------------------------------------------------------------------------------------
// small binary frames for the traffic that flows every tick; everything else is JSON
export const B = { INPUT: 1, CONFIRM: 2, SNAP: 3 };
export function packInput(k, v) { const d = new DataView(new ArrayBuffer(7)); d.setUint8(0, B.INPUT); d.setUint32(1, k); d.setUint16(5, v); return d.buffer; }
export function packConfirm(first, list, ahead) { const d = new DataView(new ArrayBuffer(7 + list.length * 4)); d.setUint8(0, B.CONFIRM); d.setUint32(1, first); d.setInt8(5, Math.max(-120, Math.min(120, ahead))); d.setUint8(6, list.length); list.forEach((v, i) => { d.setUint16(7 + i * 4, v[0]); d.setUint16(9 + i * 4, v[1]); }); return d.buffer; }
export function packSnap(tick, a) { const d = new DataView(new ArrayBuffer(7 + a.length * 8)); d.setUint8(0, B.SNAP); d.setUint32(1, tick); d.setUint16(5, a.length); a.forEach((v, i) => d.setFloat64(7 + i * 8, v)); return d.buffer; }
export function unpack(buf) { const d = buf instanceof ArrayBuffer ? new DataView(buf) : new DataView(buf.buffer, buf.byteOffset, buf.byteLength), t = d.getUint8(0); if (t === B.INPUT) return { t, k: d.getUint32(1), v: d.getUint16(5) }; if (t === B.CONFIRM) { const n = d.getUint8(6), list = []; for (let i = 0; i < n; i++) list.push([d.getUint16(7 + i * 4), d.getUint16(9 + i * 4)]); return { t, first: d.getUint32(1), ahead: d.getInt8(5), list }; } if (t === B.SNAP) { const n = d.getUint16(5), a = new Array(n); for (let i = 0; i < n; i++) a[i] = d.getFloat64(7 + i * 8); return { t, tick: d.getUint32(1), a }; } return null; }
