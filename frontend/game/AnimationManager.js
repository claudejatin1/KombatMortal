// Skeletal animation. Fighters are posed with inverse kinematics from compact key poses, so hands really reach,
// feet stay planted and two-handed weapons are held with both hands on any body size.
import { S, FIELDS } from './CharacterController.js';

// ---- pose vector layout -------------------------------------------------------------------------------------
const GROUPS = { hp: 3, hr: 3, sp: 3, hd: 3, lh: 3, rh: 3, lf: 3, rf: 3, lt: 3, rt: 3, lb: 2, rb: 2, le: 1, re: 1, lk: 1, rk: 1, lc: 1, rc: 1, ls: 1, rs: 1, w: 3, v: 3, wo: 1, vo: 1, tw: 1, R: 3, X: 2, jaw: 1, angry: 1, pain: 1, blink: 1, smile: 1 };
export const IX = {}; let N = 0; for (const k in GROUPS) { IX[k] = N; N += GROUPS[k]; } export const POSE_N = N;
// lead/lag in 60ths of a second: hips start a strike, then the torso, then the arm, and the weapon trails behind
const LAG = new Float32Array(N); { const set = (k, v) => { for (let i = 0; i < GROUPS[k]; i++) LAG[IX[k] + i] = v; }; set('hr', 1.6); set('hp', 1.2); set('sp', 0.8); set('lh', 0); set('rh', 0); set('w', -0.6); set('v', -0.6); set('hd', 0.8); }

export const NEUTRAL = { hp: [0, 0, 0], hr: [0, 0, 0], sp: [0, 0, 0], hd: [0, 0, 0], lh: [.1, -.95, -.32], rh: [.1, -.95, .32], lf: [.02, 0, -.12], rf: [-.02, 0, .12], lt: [0, -8, 0], rt: [0, 8, 0], lb: [0, 90], rb: [0, 90], le: 0, re: 0, lk: 0, rk: 0, lc: .35, rc: .35, ls: 0, rs: 0, w: [0, 0, 0], v: [0, 0, 0], wo: 0, vo: 0, tw: 0, R: [0, 0, 0], X: [0, 0], jaw: 0, angry: 0, pain: 0, blink: 0, smile: 0 };
// "name" sets a channel, "name+" adds to whatever it was (normally the fighter's own stance)
export function writePose(out, o) {
  for (const key in o) { const add = key.endsWith('+'), k = add ? key.slice(0, -1) : key, i = IX[k], v = o[key]; if (i === undefined) throw new Error('unknown pose channel ' + key);
    if (typeof v === 'number') out[i] = add ? out[i] + v : v; else for (let j = 0; j < v.length; j++) if (v[j] !== null && v[j] !== undefined) out[i + j] = add ? out[i + j] + v[j] : v[j]; }
  return out;
}
export const pose = (base, o) => writePose(base ? Float32Array.from(base) : writePose(new Float32Array(N), NEUTRAL), o || {});

// ---- easing ---------------------------------------------------------------------------------------------------
const EASE = {
  l: (t) => t, s: (t) => t * t * (3 - 2 * t), i: (t) => t * t, o: (t) => 1 - (1 - t) * (1 - t), x: (t) => 1 - Math.pow(1 - t, 4), a: (t) => t * t * t, b: (t) => { const c = 1.9, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; }, h: (t) => (t < 1 ? 0 : 1),
};
/** keys: [time, overrides, ease?, 'k' to continue from the previous key instead of the stance] */
export function makeClip(base, keys, o = {}) {
  const out = []; let prev = base; keys = keys.slice().sort((a, b) => a[0] - b[0]); for (const [t, ov, e, keep] of keys) { const p = pose(keep === 'k' ? prev : base, ov); out.push({ t, p, e: EASE[e || 's'] }); prev = p; } return { keys: out, ...o };
}
const tmpA = new Float32Array(N);
export function sample(clip, t, out, unit = 0) {
  const K = clip.keys, n = K.length; if (clip.loop) { const L = K[n - 1].t; t = ((t % L) + L) % L; }
  for (let c = 0; c < N; c++) {
    let u = t + LAG[c] * unit; if (u <= K[0].t) { out[c] = K[0].p[c]; continue; } if (u >= K[n - 1].t) { out[c] = K[n - 1].p[c]; continue; }
    let i = 1; while (K[i].t < u) i++; const a = K[i - 1], b = K[i], k = b.e((u - a.t) / (b.t - a.t)); out[c] = a.p[c] + (b.p[c] - a.p[c]) * k;
  }
  return out;
}

// ---- tiny vector/quaternion kit (arrays, no allocation in the hot path) -----------------------------------------
const D2R = Math.PI / 180;
const qm = (o, a, b) => { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3]; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
const qa = (o, x, y, z, ang) => { const s = Math.sin(ang / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(ang / 2); return o; };
const qi = (o, a) => { o[0] = -a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3]; return o; };
const qv = (o, q, v) => { const x = v[0], y = v[1], z = v[2], qx = q[0], qy = q[1], qz = q[2], w = q[3]; const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); o[0] = x + w * tx + qy * tz - qz * ty; o[1] = y + w * ty + qz * tx - qx * tz; o[2] = z + w * tz + qx * ty - qy * tx; return o; };
const qs = (o, a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1; if (d < 0) { d = -d; s = -1; } let k0 = 1 - t, k1 = t; if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); k0 = Math.sin((1 - t) * th) / sn; k1 = Math.sin(t * th) / sn; } k1 *= s; for (let i = 0; i < 4; i++) o[i] = a[i] * k0 + b[i] * k1; const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; for (let i = 0; i < 4; i++) o[i] /= l; return o; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (o, a, b) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
const norm = (o) => { const l = Math.hypot(o[0], o[1], o[2]) || 1e-9; o[0] /= l; o[1] /= l; o[2] /= l; return o; };
const sub = (o, a, b) => { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; };
const mad = (o, a, b, k) => { o[0] = a[0] + b[0] * k; o[1] = a[1] + b[1] * k; o[2] = a[2] + b[2] * k; return o; };
const V = () => [0, 0, 0], Q = () => [0, 0, 0, 1];
/** quaternion from an orthonormal frame given as columns x, y, z */
const qf = (o, x, y, z) => { const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], t = m00 + m11 + m22; if (t > 0) { const s = Math.sqrt(t + 1) * 2; o[3] = s / 4; o[0] = (m21 - m12) / s; o[1] = (m02 - m20) / s; o[2] = (m10 - m01) / s; } else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; o[3] = (m21 - m12) / s; o[0] = s / 4; o[1] = (m01 + m10) / s; o[2] = (m02 + m20) / s; } else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; o[3] = (m02 - m20) / s; o[0] = (m01 + m10) / s; o[1] = s / 4; o[2] = (m12 + m21) / s; } else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; o[3] = (m10 - m01) / s; o[0] = (m02 + m20) / s; o[1] = (m12 + m21) / s; o[2] = s / 4; } return o; };
const _fx = V(), _fy = V(), _fz = V();
/** frame whose x axis is d and whose y axis is as close as possible to p */
const frame = (o, d, p) => { _fx[0] = d[0]; _fx[1] = d[1]; _fx[2] = d[2]; norm(_fx); mad(_fy, p, _fx, -dot(p, _fx)); norm(_fy); cross(_fz, _fx, _fy); return qf(o, _fx, _fy, _fz); };
/** body-style euler: yaw to the right, pitch forward, roll to the right (degrees) */
const _q1 = Q(), _q2 = Q(), _q3 = Q();
const eul = (o, pitch, yaw, roll) => { qa(_q1, 0, 1, 0, -yaw * D2R); qa(_q2, 0, 0, 1, -pitch * D2R); qa(_q3, 1, 0, 0, roll * D2R); qm(o, _q1, _q2); return qm(o, o, _q3); };

// ---- solver ------------------------------------------------------------------------------------------------------
export class Rig {
  /** bones: exported bone list (identity rest rotations), meta: model metadata */
  constructor(bones, meta) {
    this.b = bones; this.ix = Object.fromEntries(bones.map((b, i) => [b.n, i])); this.n = bones.length; this.G = bones.map(Q); this.P = bones.map(V); this.L = bones.map(Q); this.off = bones.map((b) => { const p = b.p < 0 ? [0, 0, 0] : bones[b.p].h; return [b.h[0] - p[0], b.h[1] - p[1], b.h[2] - p[2]]; }); this.meta = meta;
    const h = (n) => bones[this.ix[n]].h, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); this.h = h; this.pelvisPos = V();
    this.scaleL = h('pelvis')[1] / 1.0; this.arm = {}; this.leg = {}; this.hand = {};
    for (const s of ['l', 'r']) {
      const A = h('upperarm_' + s), B = h('lowerarm_' + s), C = h('hand_' + s), T = h('thigh_' + s), K = h('calf_' + s), F = h('foot_' + s), O = h('ball_' + s), sg = s === 'r' ? 1 : -1;
      const pole = (a, b, c) => { const ax = norm(sub(V(), c, a)), d = sub(V(), b, a); return norm(mad(V(), d, ax, -dot(d, ax))); };
      const du = norm(sub(V(), B, A)), dl = norm(sub(V(), C, B)), ap = pole(A, B, C); const iu = Q(), il = Q(); qi(iu, frame(Q(), du, ap)); qi(il, frame(Q(), dl, ap));
      this.arm[s] = { a: len(A, B), b: len(B, C), iu, il, du, dl, sg, i: ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'].map((n) => this.ix[n + s]) };
      const lu = norm(sub(V(), K, T)), ll = norm(sub(V(), F, K)), kp = [1, 0, 0]; const ku = Q(), kl = Q(); qi(ku, frame(Q(), lu, kp)); qi(kl, frame(Q(), ll, kp));
      this.leg[s] = { a: len(T, K), b: len(K, F), iu: ku, il: kl, sg, ball: sub(V(), O, F), ankleY: F[1], ballY: O[1], yaw0: Math.atan2(O[2] - F[2], O[0] - F[0]), i: ['thigh_', 'calf_', 'foot_', 'ball_'].map((n) => this.ix[n + s]) };
      const g = meta.grip[s], gx = norm([...g.x]), gy = norm([...g.y]), gz = cross(V(), gx, gy), inv = Q(); qi(inv, qf(Q(), gx, gy, gz)); const m1 = h('middle_01_' + s), fd = norm(sub(V(), m1, C)), m3 = h('middle_03_' + s), pn = norm(mad(V(), sub(V(), m3, m1), fd, -dot(sub(V(), m3, m1), fd))); const ih = Q(); qi(ih, frame(Q(), fd, pn));
      // finger curl axis: rotating about it closes the hand towards the palm
      const ax = norm(cross(V(), fd, pn)), thumb = norm(sub(V(), h('thumb_02_' + s), h('thumb_01_' + s))), tax = norm(cross(V(), thumb, norm(mad(V(), pn, fd, 0.35))));
      this.hand[s] = { grip: sub(V(), g.o, C), inv, ih, fd, pn, ax, tax, f: ['index', 'middle', 'ring', 'pinky'].map((n) => [1, 2, 3].map((k) => this.ix[`${n}_0${k}_${s}`])), t: [1, 2, 3].map((k) => this.ix[`thumb_0${k}_${s}`]) };
    }
    this.reach = this.arm.r.a + this.arm.r.b; this.wep = {}; for (const k in meta.weapons) { const s = k.endsWith('_l') ? 'l' : 'r', i = this.ix[k]; this.wep[s] = { i, grip2: meta.weapons[k].grip2, inv: this.hand[s].inv, tip: meta.weapons[k].tip, base: meta.weapons[k].base }; }
    this.chest = V(); this.spine = ['spine_01', 'spine_02', 'spine_03'].map((n) => this.ix[n]); this.ic = { root: this.ix.Root, pelvis: this.ix.pelvis, neck: this.ix.neck_01, head: this.ix.head }; this.t = { v: Array.from({ length: 16 }, V), q: Array.from({ length: 12 }, Q) };
  }
  place(i) { const p = this.b[i].p; qv(this.P[i], this.G[p], this.off[i]); const a = this.P[i], b = this.P[p]; a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; }
  /** solve a pose vector into this.L (local rotations), this.pelvisPos and world matrices of the driven bones (character space) */
  solve(q) {
    const { G, P, L, t } = this, [v0, v1, v2, v3, v4, v5, v6, v7] = t.v, sL = this.scaleL, { root, pelvis, neck, head } = this.ic, at = (k, j = 0) => q[IX[k] + j];
    // root (whole-body turns and flips pivot around the hips)
    const hy = this.h('pelvis')[1]; eul(G[root], at('R', 1), at('R', 0), at('R', 2)); v0[0] = 0; v0[1] = hy; v0[2] = 0; qv(v1, G[root], v0); P[root][0] = at('X', 0) - v1[0]; P[root][1] = at('X', 1) + hy - v1[1]; P[root][2] = -v1[2];
    const toRoot = (o, x, y, z) => { v7[0] = x; v7[1] = y; v7[2] = z; qv(o, G[root], v7); o[0] += P[root][0]; o[1] += P[root][1]; o[2] += P[root][2]; return o; };
    // pelvis + spine
    eul(t.q[0], at('hr', 0), at('hr', 1), at('hr', 2)); qm(G[pelvis], G[root], t.q[0]); const h = this.h('pelvis'); toRoot(P[pelvis], h[0] + at('hp', 0) * sL, h[1] + at('hp', 1) * sL, h[2] + at('hp', 2) * sL); this.pelvisPos[0] = this.off[pelvis][0] + at('hp', 0) * sL; this.pelvisPos[1] = this.off[pelvis][1] + at('hp', 1) * sL; this.pelvisPos[2] = this.off[pelvis][2] + at('hp', 2) * sL;
    let par = pelvis; eul(t.q[1], at('sp', 0) / 3, at('sp', 1) / 3, at('sp', 2) / 3); for (const i of this.spine) { this.place(i); qm(G[i], G[par], t.q[1]); par = i; } const chest = par;
    // head looks at the opponent unless told otherwise; the neck shares the turn
    this.place(neck); eul(t.q[2], at('hd', 0), at('hd', 1), at('hd', 2)); qm(t.q[3], G[root], t.q[2]); qi(t.q[4], G[chest]); qm(t.q[5], t.q[4], t.q[3]); { const r = t.q[5], w = Math.min(1, Math.abs(r[3])), ang = 2 * Math.acos(w), lim = 1.35; if (ang > lim) qs(r, [0, 0, 0, 1], r, lim / ang); } qs(t.q[6], [0, 0, 0, 1], t.q[5], 0.5); qm(G[neck], G[chest], t.q[6]); this.place(head); qm(G[head], G[chest], t.q[5]);
    // reference point between the shoulders for hand targets
    qv(v0, G[chest], sub(v1, this.h('upperarm_r'), this.b[chest].h)); qv(v2, G[chest], sub(v1, this.h('upperarm_l'), this.b[chest].h)); for (let k = 0; k < 3; k++) this.chest[k] = P[chest][k] + (v0[k] + v2[k]) / 2;
    const org = (o, s) => { const g = at(s + 's'); toRoot(v6, 0, 0, 0); for (let k = 0; k < 3; k++) o[k] = this.chest[k] + (v6[k] - this.chest[k]) * g; return o; };
    const handTarget = (o, s) => { v5[0] = at(s + 'h', 0) * this.reach; v5[1] = at(s + 'h', 1) * this.reach; v5[2] = at(s + 'h', 2) * this.reach; qv(v4, G[root], v5); org(o, s); o[0] += v4[0]; o[1] += v4[1]; o[2] += v4[2]; return o; };
    // weapon orientation from azimuth / elevation / roll
    const wdir = (k, qo, s) => { const a = at(k, 0) * D2R, e = at(k, 1) * D2R, r = at(k, 2) * D2R, ce = Math.cos(e), se = Math.sin(e), D = [ce * Math.cos(a), se, ce * Math.sin(a)], E0 = [se * Math.cos(a), -ce, se * Math.sin(a)], Z = cross(V(), E0, D), E = [E0[0] * Math.cos(r) + Z[0] * Math.sin(r), E0[1] * Math.cos(r) + Z[1] * Math.sin(r), E0[2] * Math.cos(r) + Z[2] * Math.sin(r)]; qf(t.q[7], E, D, cross(V(), E, D)); qm(t.q[8], G[root], t.q[7]); return qm(qo, t.q[8], this.hand[s].inv); };
    const Tr = handTarget(v2, 'r').slice(), wo = at('wo'); let Gw = null;
    if (this.wep.r && wo > 0.01) { Gw = wdir('w', Q(), 'r'); }
    const rest = this.armIK('r', Tr, at('re'), at('rb', 0), at('rb', 1), Gw, wo, at('rc')); if (this.wep.r) { const w = this.wep.r; if (Gw) { if (wo < 0.999) qs(G[w.i], G[this.arm.r.i[3]], Gw, wo); else for (let k = 0; k < 4; k++) G[w.i][k] = Gw[k]; } else for (let k = 0; k < 4; k++) G[w.i][k] = G[this.arm.r.i[3]][k]; this.place(w.i); }
    const Tl = handTarget(v3, 'l').slice(), tw = at('tw'), vo = at('vo'); let Gv = null, gv = vo;
    if (this.wep.l && vo > 0.01) Gv = wdir('v', Q(), 'l');
    if (this.wep.r && tw > 0.01 && this.wep.r.grip2) { const w = this.wep.r, g = w.grip2; qv(v4, G[w.i], g); for (let k = 0; k < 3; k++) Tl[k] += (P[w.i][k] + v4[k] - Tl[k]) * tw; Gv = wdir('w', Q(), 'l'); if (Gw) { /* both thumbs point along the blade */ } gv = tw; }
    this.armIK('l', Tl, at('le'), at('lb', 0), at('lb', 1), Gv, gv, at('lc')); if (this.wep.l) { const w = this.wep.l; if (Gv && vo > 0.01) for (let k = 0; k < 4; k++) G[w.i][k] = Gv[k]; else for (let k = 0; k < 4; k++) G[w.i][k] = G[this.arm.l.i[3]][k]; this.place(w.i); }
    this.legIK('l', q, toRoot); this.legIK('r', q, toRoot);
    // local rotations
    for (let i = 0; i < this.n; i++) { const p = this.b[i].p; if (this.b[i].d) continue; if (p < 0) { for (let k = 0; k < 4; k++) L[i][k] = G[i][k]; continue; } qi(t.q[9], G[p]); qm(L[i], t.q[9], G[i]); }
    return this;
  }
  armIK(s, T, elbow, bend, twist, Gwep, wo, curl) {
    const { G, P, t } = this, A = this.arm[s], H = this.hand[s], [ic, iu, il, ih] = A.i, sg = A.sg, chest = this.b[ic].p; this.place(ic);
    // the collar bone gives a little when the arm reaches or lifts
    qm(G[ic], G[chest], [0, 0, 0, 1]); const S0 = qv(V(), G[ic], this.off[iu]); for (let k = 0; k < 3; k++) S0[k] += P[ic][k]; const want = norm(sub(V(), T, S0)), rd = qv(V(), G[chest], A.du), ax = cross(V(), rd, want), an = Math.acos(Math.max(-1, Math.min(1, dot(rd, want)))); if (Math.hypot(...ax) > 1e-4) { norm(ax); qa(t.q[10], ax[0], ax[1], ax[2], Math.min(0.42, an * 0.17)); qm(G[ic], t.q[10], G[chest]); }
    this.place(iu); const Sh = P[iu]; let W = T.slice(), Ghand = Q();
    for (let it = 0; it < 2; it++) {
      const grip = qv(V(), Ghand, H.grip); if (it === 0) { const d = norm(sub(V(), T, Sh)); for (let k = 0; k < 3; k++) W[k] = T[k] - d[k] * 0.07; } else for (let k = 0; k < 3; k++) W[k] = T[k] - grip[k];
      const d = sub(V(), W, Sh); let L = Math.hypot(...d); const mx = (A.a + A.b) * 0.997, mn = Math.abs(A.a - A.b) + 0.05; norm(d); if (L > mx) L = mx; if (L < mn) L = mn; for (let k = 0; k < 3; k++) W[k] = Sh[k] + d[k] * L;
      // elbow direction: down and slightly out, swung around the arm by the elbow angle
      const rootQ = G[this.ic.root], p0 = qv(V(), rootQ, [-0.35, -1, 0.30 * sg]); mad(p0, p0, d, -dot(p0, d)); if (Math.hypot(...p0) < 0.05) { p0[0] = -1; p0[1] = 0; p0[2] = 0.2 * sg; mad(p0, p0, d, -dot(p0, d)); } norm(p0); const e = (elbow * D2R) * -sg, side = cross(V(), d, p0), pole = [p0[0] * Math.cos(e) + side[0] * Math.sin(e), p0[1] * Math.cos(e) + side[1] * Math.sin(e), p0[2] * Math.cos(e) + side[2] * Math.sin(e)];
      const ca = Math.max(-1, Math.min(1, (A.a * A.a + L * L - A.b * A.b) / (2 * A.a * L))), sa = Math.sqrt(1 - ca * ca), E = [0, 1, 2].map((k) => Sh[k] + d[k] * A.a * ca + pole[k] * A.a * sa), u = norm(sub(V(), E, Sh)), l = norm(sub(V(), W, E));
      qm(G[iu], frame(t.q[10], u, pole), A.iu); qm(G[il], frame(t.q[10], l, pole), A.il);
      // hand: either follows the forearm with a chosen palm direction or is driven by the weapon it holds
      const down = qv(V(), rootQ, [-0.25, -1, 0]); mad(down, down, l, -dot(down, l)); norm(down); const th = twist * D2R * sg, sd = cross(V(), l, down), pd = [0, 1, 2].map((k) => down[k] * Math.cos(th) + sd[k] * Math.sin(th)), hd = [0, 1, 2].map((k) => l[k] * Math.cos(bend * D2R) - pd[k] * Math.sin(bend * D2R)); qm(Ghand, frame(t.q[10], hd, [pd[0] * Math.cos(bend * D2R) + l[0] * Math.sin(bend * D2R), pd[1] * Math.cos(bend * D2R) + l[1] * Math.sin(bend * D2R), pd[2] * Math.cos(bend * D2R) + l[2] * Math.sin(bend * D2R)]), H.ih);
      if (Gwep && wo > 0.01) { const g = Gwep.slice(), f = qv(V(), g, H.fd), c = Math.acos(Math.max(-1, Math.min(1, dot(f, l)))), lim = 1.05; if (c > lim) { const x = norm(cross(V(), f, l)); qa(t.q[10], x[0], x[1], x[2], c - lim); qm(g, t.q[10], g.slice()); } if (wo > 0.999) Ghand = g; else qs(Ghand, Ghand.slice(), g, wo); }
      // forearm shares the twist of the hand
      const hp = qv(V(), Ghand, H.pn), fp = qv(V(), G[il], H.pn); mad(hp, hp, l, -dot(hp, l)); mad(fp, fp, l, -dot(fp, l)); norm(hp); norm(fp); let a = Math.acos(Math.max(-1, Math.min(1, dot(hp, fp)))); if (dot(cross(V(), fp, hp), l) < 0) a = -a; qa(t.q[10], l[0], l[1], l[2], a * 0.5); qm(G[il], t.q[10], G[il].slice());
    }
    for (let k = 0; k < 4; k++) G[ih][k] = Ghand[k]; this.place(il); this.place(ih);
    const c = Math.max(0, curl), ang = [72, 96, 62]; for (const f of H.f) { let p = ih; for (let k = 0; k < 3; k++) { qa(t.q[10], H.ax[0], H.ax[1], H.ax[2], (ang[k] * c + 6) * D2R); qm(G[f[k]], G[p], t.q[10]); this.place(f[k]); p = f[k]; } }
    let p = ih; const ta = [24, 34, 40]; for (let k = 0; k < 3; k++) { qa(t.q[10], H.tax[0], H.tax[1], H.tax[2], ta[k] * c * D2R); qm(G[H.t[k]], G[p], t.q[10]); this.place(H.t[k]); p = H.t[k]; }
  }
  legIK(s, q, toRoot) {
    const { G, P, t } = this, A = this.leg[s], [it, ic, iff, ib] = A.i, sg = A.sg, sL = this.scaleL, o = IX[s + 'f'], o2 = IX[s + 't'], pitch = q[o2], yaw = q[o2 + 1], free = q[o2 + 2], rq = G[this.ic.root]; this.place(it); const Hp = P[it];
    // planted foot: orientation is absolute and the target is the ball of the foot; free foot: follows the shin and the target is the ankle
    const Gf = Q(); eul(t.q[10], pitch, yaw + A.yaw0 / D2R * -1, 0); qm(Gf, rq, t.q[10]); const ball = qv(V(), Gf, A.ball), T = toRoot(V(), q[o] * sL, q[o + 1] * sL + A.ballY, q[o + 2] * sL), Tf = toRoot(V(), q[o] * sL, q[o + 1] * sL + A.ankleY * free * 0.5, q[o + 2] * sL), W = [0, 1, 2].map((k) => (T[k] - ball[k]) * (1 - free) + Tf[k] * free);
    const d = sub(V(), W, Hp); let L = Math.hypot(...d); const mx = (A.a + A.b) * 0.9985, mn = 0.22; norm(d); if (L > mx) L = mx; if (L < mn) L = mn; for (let k = 0; k < 3; k++) W[k] = Hp[k] + d[k] * L;
    const y = yaw * D2R, kp = qv(V(), rq, [Math.cos(y), 0.75, Math.sin(y)]); mad(kp, kp, d, -dot(kp, d)); if (Math.hypot(...kp) < 0.05) { kp[0] = 1; mad(kp, kp, d, -dot(kp, d)); } norm(kp); const e = q[IX[s + 'k']] * D2R * -sg, sd = cross(V(), d, kp), pole = [0, 1, 2].map((k) => kp[k] * Math.cos(e) + sd[k] * Math.sin(e));
    const ca = Math.max(-1, Math.min(1, (A.a * A.a + L * L - A.b * A.b) / (2 * A.a * L))), sa = Math.sqrt(1 - ca * ca), K = [0, 1, 2].map((k) => Hp[k] + d[k] * A.a * ca + pole[k] * A.a * sa), u = norm(sub(V(), K, Hp)), l = norm(sub(V(), W, K));
    qm(G[it], frame(t.q[10], u, pole), A.iu); qm(G[ic], frame(t.q[10], l, pole), A.il);
    if (free > 0.001) { qa(t.q[10], 0, 0, 1, -pitch * D2R); qm(t.q[11], G[ic], t.q[10]); qs(G[iff], Gf, t.q[11], free); } else for (let k = 0; k < 4; k++) G[iff][k] = Gf[k];
    this.place(ic); this.place(iff); const toe = Math.max(0, pitch) * 0.85 * (1 - free); qa(t.q[10], 0, 0, 1, toe * D2R); qm(G[ib], G[iff], t.q[10]); this.place(ib);
  }
  /** character-space position of a point attached to a bone (offset given in the rest pose, relative to the bone head) */
  point(name, off = [0, 0, 0], o = V()) { const i = typeof name === 'number' ? name : this.ix[name]; qv(o, this.G[i], off); const p = this.P[i]; o[0] += p[0]; o[1] += p[1]; o[2] += p[2]; return o; }
}
export { FIELDS };

// ---- animator: turns simulation state into a pose, every rendered frame -------------------------------------------------
const lerpP = (o, a, b, t) => { for (let i = 0; i < N; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; };
const add = (q, k, j, v) => { q[IX[k] + j] += v; };
const HURT = { 1: 'r1', 2: 'r2', 3: 'r3', 4: 'r4', 5: 'r1', 6: 'r4', 7: 'r7', 9: 'r9', 10: 'r10', 11: 'r2', 12: 'r7', 13: 'r2' };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), sm = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export class Animator {
  constructor(id, clips, idle, data) { this.id = id; this.C = clips; this.idle = idle; this.D = data; this.out = Float32Array.from(clips.stance); this.from = Float32Array.from(clips.stance); this.cur = new Float32Array(N); this.key = ''; this.bt = 1; this.bd = 1; this.time = Math.random() * 10; this.walk = 0; this.lastX = 0; this.w = 0; this.blinkT = 2; this.hold = null; this.flipper = ['veska', 'bodhan', 'oyara'].includes(id); this.talk = 0; this.act = null; this.emo = null; this.ec = { angry: 0, smile: 0, pain: 0, blink: 0, jaw: 0 }; this.gaze = null; this.gz = [0, 0]; }
  /** play a named clip outside the simulation (cutscenes, menus). t0 allows starting part way in */
  play(name, o = {}) { this.act = { name, t: o.t || 0, speed: o.speed ?? 1, once: o.once, blend: o.blend ?? .25, k: (this.act?.k || 0) + 1 }; }
  stop() { this.act = null; }
  go(key, blend) { if (key !== this.key) { this.from.set(this.out); this.key = key; this.bt = 0; this.bd = Math.max(blend, .0001); } }
  phase(m, f) { return f < m.su ? f / Math.max(1, m.su) : f < m.su + m.ac ? 1 + (f - m.su) / Math.max(1, m.ac) : 2 + (f - m.su - m.ac) / Math.max(1, m.re); }
  update(p, foe, alpha, dt) {
    const C = this.C, q = this.cur, f = p ? p.f + (p.stop > 0 ? 0 : alpha) : 0; this.time += dt; let bl = .10;
    if (this.act) { const a = this.act, c = C[a.name] || C.talk; a.t += dt * 60 * a.speed; const end = c.keys[c.keys.length - 1].t; this.go('act' + a.name + a.k, a.blend); sample(c, c.loop ? a.t : Math.min(a.t, end), q, 0); this.breathe(q, .8); }
    else if (!p) { this.go('idle', .2); q.set(C.stance); this.breathe(q, 1); }
    else switch (p.st) {
      case S.IDLE: this.go('idle', .14); q.set(C.stance); this.breathe(q, 1); break;
      case S.WALKF: case S.WALKB: this.go('walk' + p.st, .12); q.set(C.stance); this.breathe(q, .5); this.steps(q, p, dt); break;
      case S.CROUCH: this.go('crouch', .07); sample(C.crouch, f, q, 0); this.breathe(q, .6); break;
      case S.PREJUMP: this.go('pj', .04); sample(C.prejump, f, q, 0); break;
      case S.AIR: { const fl = this.flipper && p.pw !== 0 && p.air === 0; this.go(fl ? 'flip' : 'jump', fl ? .05 : .08); sample(fl ? C.flip : C.jump, f, q, 0); if (fl && p.pw < 0) q[IX.R + 1] *= -1; break; }
      case S.LAND: this.go('land', .04); sample(C.land, f, q, 0); break;
      case S.DASHF: this.go('df' + (p.f < 2), .05); sample(C.dashf, f, q, 0); break;
      case S.DASHB: this.go('db' + (p.f < 2), .05); sample(C.dashb, f, q, 0); break;
      case S.BLOCK: this.go(p.cr ? 'cb' : 'b', .05); sample(p.cr ? C.cblock : C.block, Math.max(2, f), q, 0); break;
      case S.BLOCKSTUN: { this.go((p.cr ? 'cb' : 'b') + 's', .03); sample(p.cr ? C.cblock : C.block, 5, q, 0); const k = p.stun / (p.f + p.stun + 1); add(q, 'hr', 0, -9 * k); add(q, 'hp', 0, -.09 * k); add(q, 'sp', 0, -6 * k); q[IX.pain] = .4 * k; break; }
      case S.ATTACK: {
        const m = p.move; if (!m) break; const c = C[m.id]; bl = m.su <= 7 ? .035 : .06;
        if (m.id === 'th' || m.id === 'ult' || m.grab) { this.go('at' + m.id + (p.f < 2 ? p.f : ''), .05); const a = m.id === 'ult' ? 20 : 7, src = m.id === 'th' ? C.th : m.id === 'ult' ? C.ult : null, t = f / (m.su + m.ac); if (src) { sample(src, Math.min(1, t) * a, q, 0); if (t > 1) lerpP(q, q, C.stance, sm((f - m.su - m.ac) / m.re)); } else sample(c, this.phase(m, f), q, 1 / m.su); break; }
        if (!c) { q.set(C.stance); break; } this.go('at' + m.id + (this.atk !== p.hits && p.f < 2 ? '' : ''), bl); if (p.f <= 1 && this.lastF > p.f) { this.from.set(this.out); this.bt = 0; this.bd = bl; } sample(c, this.phase(m, f), q, f < m.su ? 1 / m.su : 1 / Math.max(8, m.re)); break;
      }
      case S.HIT: { if (p.react === 8) { this.go('frz', .001); if (!this.hold) this.hold = Float32Array.from(this.out); q.set(this.hold); add(q, 'hp', 2, Math.sin(this.time * 70) * .004 * (p.stun < 16 ? 2.5 : .4)); break; } const k = HURT[p.react] || 'r1', t = f / Math.max(1, p.f + p.stun); if (p.f <= 1 && this.lastF > p.f) this.key = ''; this.go('h' + k, .025); sample(C[k], t, q, 0); if (p.react === 9) { add(q, 'sp', 1, Math.sin(this.time * 80) * 5); add(q, 'lh', 1, Math.sin(this.time * 67) * .06); add(q, 'rh', 1, Math.cos(this.time * 73) * .06); } break; }
      case S.AIRHIT: { if (p.f <= 1 && this.lastF > p.f) this.key = ''; this.go('air', .05); const d = clamp01((1.5 - p.vy) / 5), ground = p.vy < 0 ? sm(1 - p.y / 1.0) : 0; if (!C._up) { C._up = pose(C.stance, this.D.AIRUP); C._dn = pose(C.stance, this.D.AIRDN); } lerpP(q, C._up, C._dn, sm(d)); q[IX.X + 1] = -.86 * ground; q[IX.R] += Math.sin(p.jug * 2.4) * 16; break; }
      case S.DOWN: this.go('down', .06); sample(C.down, f, q, 0); break;
      case S.GETUP: this.go('getup', .05); sample(C.getup, f / 25, q, 0); break;
      case S.KO: this.go('ko', .08); sample(C.ko, f, q, 0); if (p.pw === 9 && foe) { sample(this.D.victimClip(this.id, foe.c.id, true), 999, q, 0); } break;
      case S.THROW: { const g = p.move?.special ? 'grip' : 'th'; this.go(g, .03); sample(C[g] || C.th, f, q, 0); break; }
      case S.THROWN: { this.go('thrown', .05); sample(C.thrown, Math.min(f, 40), q, 0); const h = foe && (foe.c.id === 'durgan' || foe.c.id === 'malvorn') ? (foe.move?.special ? 62 : 38) : 0; if (h) q[IX.X + 1] += .46 * sm((f - 9) / (h * .5)) * (foe.move?.special && f > 50 ? 1 - sm((f - 50) / 12) * .9 : 1); break; }
      case S.DIZZY: case S.DAZED: this.go('dz', .2); sample(C.dizzy, f, q, 0); break;
      case S.STAGGER: this.go('stg', .03); sample(C.stagger, f / Math.max(1, p.f + p.stun), q, 0); break;
      case S.ULT: this.go('ult', .05); sample(C.ult, f, q, .5); break; case S.FIN: this.go('fin', .25); sample(C.fin, f, q, .5); break;
      case S.ULTV: case S.FINV: this.go('vic', .05); sample(this.D.victimClip(this.id, foe.c.id, p.st === S.FINV), f, q, 0); break;
      case S.INTRO: { const t = f - (p.i ? 172 : 4); this.go('intro', .001); sample(C.intro, Math.max(0, t), q, .3); if (t < 0 || t > 150) this.breathe(q, .6); break; }
      case S.WIN: this.go('win', .22); sample(C.win, f, q, .3); this.breathe(q, .5); break;
      case S.LOSE: this.go('lose', .2); sample(C.lose, f, q, 0); break;
      default: this.go('idle', .14); q.set(C.stance);
    }
    if (p) { if (!(p.st === S.HIT && p.react === 8)) this.hold = null; this.lastF = p.f; }
    if (this.bt < 1) { this.bt = Math.min(1, this.bt + dt / this.bd); lerpP(this.out, this.from, q, sm(this.bt)); } else this.out.set(q);
    // involuntary blinking and speech
    this.blinkT -= dt; if (this.blinkT < 0) { if (this.blinkT < -.13) this.blinkT = 1.6 + Math.random() * 3.4; this.out[IX.blink] = Math.max(this.out[IX.blink], Math.sin(Math.min(1, -this.blinkT / .13) * Math.PI)); }
    // cutscene acting: held expressions and where the head is looking
    if (this.act || !p) { const k = Math.min(1, dt * 5); for (const e in this.ec) { this.ec[e] += ((this.emo?.[e] || 0) - this.ec[e]) * k; if (this.ec[e] > .01) this.out[IX[e]] = Math.max(this.out[IX[e]], this.ec[e]); } const g = this.gaze || [0, 0]; this.gz[0] += (g[0] - this.gz[0]) * k; this.gz[1] += (g[1] - this.gz[1]) * k; this.out[IX.hd] += this.gz[0]; this.out[IX.hd + 1] += this.gz[1]; }
    if (this.talk > 0) { this.talk -= dt; const t = this.time * 13; this.out[IX.jaw] = Math.max(this.out[IX.jaw], clamp01(.24 + .30 * Math.sin(t) + .22 * Math.sin(t * 1.73 + 1) + .14 * Math.sin(t * 2.9))); }
    return this.out;
  }
  breathe(q, k) { const i = this.idle, t = this.time * i.rate * Math.PI * 2, s = Math.sin(t), c = Math.cos(t * .5 + 1); add(q, 'hp', 1, (s * i.amp - Math.abs(Math.sin(t * .5)) * 0 + (i.bounce ? Math.abs(Math.sin(t * .5)) * i.bounce - i.bounce : 0)) * k); add(q, 'sp', 0, -s * 1.7 * k); add(q, 'hp', 2, c * i.amp * .8 * k); add(q, 'lh', 1, (s * .6 + c * .4) * i.sway * k); add(q, 'rh', 1, (Math.sin(t + .7) * .7) * i.sway * k); add(q, 'lh', 0, c * i.sway * .7 * k); add(q, 'hd', 1, Math.sin(t * .23) * 2 * k); }
  // shuffling fighting steps: planted feet travel backwards exactly as fast as the body moves forwards
  steps(q, p, dt) {
    const v = p.vx * p.face; this.walk = (this.walk + (v * dt) / 1.02) % 1; if (this.walk < 0) this.walk += 1; const A = .255; const foot = (ph) => { ph = ((ph % 1) + 1) % 1; if (ph < .5) return [A - 4 * A * ph, 0, ph / .5]; const u = (ph - .5) / .5; return [-A + 2 * A * sm(u), Math.sin(u * Math.PI) * .10, u]; };
    const a = foot(this.walk), b = foot(this.walk + .5); add(q, 'lf', 0, a[0] - .04); add(q, 'lf', 1, a[1]); add(q, 'rf', 0, b[0] + .04); add(q, 'rf', 1, b[1]); if (a[1] > .01) { q[IX.lt] = 14 * Math.sin(a[2] * Math.PI) - 12 * a[2]; q[IX.lt + 2] = .5; } if (b[1] > .01) { q[IX.rt] = 26 * (1 - b[2]) - 6 * b[2]; q[IX.rt + 2] = .4; } add(q, 'hp', 1, -.020 + .020 * Math.cos(this.walk * Math.PI * 4)); add(q, 'hr', 1, Math.sin(this.walk * Math.PI * 2) * 5); add(q, 'sp', 1, -Math.sin(this.walk * Math.PI * 2) * 6); add(q, 'hr', 0, v > 0 ? 3 : -4);
  }
}
