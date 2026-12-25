// Verlet simulation for capes, skirts, sashes, braids and long hair. Runs in the fighter's own (unmirrored) space and
// writes the result into the bones the cloth was skinned to, so shadows and level-of-detail come for free.
export class ClothSim {
  constructor(rig, dyn) {
    this.rig = rig; this.chains = []; this.acc = 0; this.face = 1; this.last = null; this.wind = 0; this.t = 0;
    for (const d of dyn) {
      const set = d.chains.map((c) => {
        const ix = c.b.map((n) => rig.ix[n]), n = ix.length, par = rig.b[ix[0]].p, h = ix.map((i) => rig.b[i].h.slice()); h.push(c.tip.slice());
        const L = []; for (let k = 0; k < n; k++) L.push(Math.hypot(h[k + 1][0] - h[k][0], h[k + 1][1] - h[k][1], h[k + 1][2] - h[k][2]));
        return { ix, n, par, h, L, stiff: c.stiff, rad: c.rad, col: c.col, p: h.map((x) => x.slice()), q: h.map((x) => x.slice()), r: h.map((x) => x.slice()), name: d.name };
      });
      if (d.link) for (let i = 0; i < set.length - 1; i++) { set[i].next = set[i + 1]; set[i].gap = set[i].h.map((a, k) => Math.hypot(a[0] - set[i + 1].h[k][0], a[1] - set[i + 1].h[k][1], a[2] - set[i + 1].h[k][2])); }
      this.chains.push(...set);
    }
    const s = rig.scaleL, R = (a, b, r) => ({ a: rig.ix[a], b: rig.ix[b], r: r * s });
    this.caps = [R('thigh_l', 'calf_l', .098), R('thigh_r', 'calf_r', .098), R('calf_l', 'foot_l', .075), R('calf_r', 'foot_r', .075), R('pelvis', 'spine_02', .150), R('spine_02', 'spine_03', .150), R('upperarm_l', 'lowerarm_l', .06), R('upperarm_r', 'lowerarm_r', .06)];
    this.iso = [0, 0, 0, 1];
  }
  /** x, y: root position in the world, face: +1/-1 */
  update(dt, x, y, face, o = {}) {
    if (!this.chains.length) return; const { rig } = this; this.t += dt;
    if (!this.last || o.reset) { this.last = [x, y]; this.reset = true; }
    if (face !== this.face) { for (const c of this.chains) for (let k = 0; k <= c.n; k++) { c.p[k][0] *= -1; c.q[k][0] *= -1; } this.face = face; }
    let dx = (x - this.last[0]) * face, dy = y - this.last[1]; this.last[0] = x; this.last[1] = y; if (Math.abs(dx) > 1 || Math.abs(dy) > 1) { dx = 0; dy = 0; this.reset = true; }
    // follow the body: rest shape carried rigidly by the parent bone
    const v = [0, 0, 0]; for (const c of this.chains) { const G = rig.G[c.par], P = rig.P[c.par], hp = rig.b[c.par].h; for (let k = 0; k <= c.n; k++) { rot(v, G, c.h[k][0] - hp[0], c.h[k][1] - hp[1], c.h[k][2] - hp[2]); const r = c.r[k]; r[0] = v[0] + P[0]; r[1] = v[1] + P[1]; r[2] = v[2] + P[2]; if (this.reset) { c.p[k][0] = c.q[k][0] = r[0]; c.p[k][1] = c.q[k][1] = r[1]; c.p[k][2] = c.q[k][2] = r[2]; } else { c.p[k][0] -= dx * .92; c.q[k][0] -= dx * .92; c.p[k][1] -= dy * .92; c.q[k][1] -= dy * .92; } } }
    this.reset = false; this.acc = Math.min(this.acc + dt, 0.05); const H = 1 / 60; let it = 0;
    while (this.acc >= H * .999 && it < 3) { this.acc -= H; it++; this.step(H, o); }
    this.write();
  }
  step(H, o) {
    const g = -13.5 * H * H * (o.gravity ?? 1), w = this.wind * this.face, P = this.rig.P;
    for (const c of this.chains) {
      const st = c.stiff * .22; for (let k = 0; k <= c.n; k++) {
        const p = c.p[k], q = c.q[k], r = c.r[k]; if (k === 0) { p[0] = q[0] = r[0]; p[1] = q[1] = r[1]; p[2] = q[2] = r[2]; continue; }
        const f = k / c.n, dmp = .945; const vx = (p[0] - q[0]) * dmp, vy = (p[1] - q[1]) * dmp, vz = (p[2] - q[2]) * dmp; q[0] = p[0]; q[1] = p[1]; q[2] = p[2];
        const n = Math.sin(this.t * 2.3 + c.ix[0] * 1.7 + k * .6) * .5 + Math.sin(this.t * 5.1 + k) * .25, kS = st * (1 - f * .75); p[0] += vx + (r[0] - p[0]) * kS + (w * 2.2 + n * .25) * H * H * f * 3; p[1] += vy + g + (r[1] - p[1]) * kS; p[2] += vz + (r[2] - p[2]) * kS + n * .22 * H * H * f * 3;
      }
    }
    for (let it = 0; it < 3; it++) for (const c of this.chains) {
      for (let k = 1; k <= c.n; k++) {
        const a = c.p[k - 1], b = c.p[k]; let x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; const d = Math.hypot(x, y, z) || 1e-6, e = (d - c.L[k - 1]) / d; if (k === 1) { b[0] -= x * e; b[1] -= y * e; b[2] -= z * e; } else { a[0] += x * e * .3; a[1] += y * e * .3; a[2] += z * e * .3; b[0] -= x * e * .7; b[1] -= y * e * .7; b[2] -= z * e * .7; }
      }
      if (c.next) for (let k = 1; k <= c.n; k++) { const a = c.p[k], b = c.next.p[k], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], d = Math.hypot(x, y, z) || 1e-6, e = (d - c.gap[k]) / d * .32; a[0] += x * e; a[1] += y * e; a[2] += z * e; b[0] -= x * e; b[1] -= y * e; b[2] -= z * e; }
      if (c.col && !o.fast) for (let k = 1; k <= c.n; k++) { const p = c.p[k]; for (const s of this.caps) { const A = P[s.a], B = P[s.b], ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2]; let t = ((p[0] - A[0]) * ax + (p[1] - A[1]) * ay + (p[2] - A[2]) * az) / (ax * ax + ay * ay + az * az + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const x = p[0] - A[0] - ax * t, y = p[1] - A[1] - ay * t, z = p[2] - A[2] - az * t, d = x * x + y * y + z * z, R = s.r + c.rad * .35; if (d < R * R && d > 1e-8) { const m = R / Math.sqrt(d) - 1; p[0] += x * m; p[1] += y * m; p[2] += z * m; } } if (p[1] < .015 - (o.floor || 0)) p[1] = .015 - (o.floor || 0); }
    }
  }
  write() {
    const { rig } = this, d0 = [0, 0, 0], q = [0, 0, 0, 1], inv = [0, 0, 0, 1];
    for (const c of this.chains) {
      let pg = rig.G[c.par]; const base = pg; for (let k = 0; k < c.n; k++) {
        const a = c.p[k], b = c.p[k + 1], r0 = c.h[k], r1 = c.h[k + 1], i = c.ix[k]; rot(d0, base, r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]); let x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; const l0 = Math.hypot(d0[0], d0[1], d0[2]) || 1e-6, l1 = Math.hypot(x, y, z) || 1e-6; d0[0] /= l0; d0[1] /= l0; d0[2] /= l0; x /= l1; y /= l1; z /= l1;
        const w = 1 + d0[0] * x + d0[1] * y + d0[2] * z; if (w < 1e-4) { q[0] = 0; q[1] = 0; q[2] = 1; q[3] = 0; } else { q[0] = d0[1] * z - d0[2] * y; q[1] = d0[2] * x - d0[0] * z; q[2] = d0[0] * y - d0[1] * x; q[3] = w; const m = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= m; q[1] *= m; q[2] *= m; q[3] *= m; }
        mul(rig.G[i], q, base); inv[0] = -pg[0]; inv[1] = -pg[1]; inv[2] = -pg[2]; inv[3] = pg[3]; mul(rig.L[i], inv, rig.G[i]); rig.P[i][0] = a[0]; rig.P[i][1] = a[1]; rig.P[i][2] = a[2]; pg = rig.G[i];
      }
    }
  }
  kick(x, y, z) { for (const c of this.chains) for (let k = 1; k <= c.n; k++) { const f = k / c.n; c.q[k][0] -= x * f; c.q[k][1] -= y * f; c.q[k][2] -= z * f; } }
}
function rot(o, q, x, y, z) { const qx = q[0], qy = q[1], qz = q[2], w = q[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); o[0] = x + w * tx + qy * tz - qz * ty; o[1] = y + w * ty + qz * tx - qx * tz; o[2] = z + w * tz + qx * ty - qy * tx; }
function mul(o, a, b) { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3]; o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; }
