// Hit, hurt and push boxes. No rendering, no DOM: runs identically in the browser and on the server.
import { S } from './CharacterController.js';

export const STAGE = 7.2;            // half width of the fighting plane
export const MAX_GAP = 6.4;          // fighters can never be further apart than the camera can show

/** World-space hurt boxes of a fighter: [x0, x1, y0, y1] */
export function hurtBoxes(p, out) {
  const w = p.c.bulk, h = 1 + (w - 1) * 0.55, st = p.st; let n = 0;
  const put = (x0, x1, y0, y1) => { const b = out[n] || (out[n] = [0, 0, 0, 0]); const a = p.x + p.face * x0, c = p.x + p.face * x1; b[0] = Math.min(a, c); b[1] = Math.max(a, c); b[2] = p.y + y0 * h; b[3] = p.y + y1 * h; n++; };
  if (st === S.DOWN || st === S.GETUP || st === S.THROWN || st === S.ULTV || st === S.FINV || st === S.KO) { out.n = 0; return out; }
  if (st === S.AIRHIT) put(-0.42 * w, 0.42 * w, 0.15, 1.25);
  else if (p.y > 0.05) put(-0.30 * w, 0.34 * w, 0.30, 1.68);
  else if (p.cr) put(-0.34 * w, 0.40 * w, 0, 1.03);
  else put(-0.30 * w, 0.36 * w, 0, 1.76);
  // a limb thrown forward can itself be struck
  if (st === S.ATTACK && p.mv >= 0) { const m = p.c.moves[p.mv]; if (m && m.box && p.f >= m.su - 1 && p.f < m.su + m.ac + 5) put(0.2, m.box[1] * 0.62, m.box[2] + 0.12, m.box[3] - 0.10); }
  out.n = n; return out;
}
/** Active attack box of a fighter in world space, or null. Also reports which hit of a multi-hit move is live. */
export function hitBox(p, out) {
  if (p.st !== S.ATTACK || p.mv < 0) return null;
  const m = p.c.moves[p.mv]; if (!m || !m.box || m.grab) return null;
  const t = p.f - m.su; if (t < 0 || t >= m.ac) return null;
  let i = 0; if (m.multi) { i = -1; for (let k = 0; k < m.multi.length; k++) if (t >= m.multi[k] && t < m.multi[k] + 4) i = k; if (i < 0) return null; }
  if (p.hits & (1 << i)) return null;
  const a = p.x + p.face * m.box[0], b = p.x + p.face * m.box[1]; out[0] = Math.min(a, b); out[1] = Math.max(a, b); out[2] = p.y + m.box[2]; out[3] = p.y + m.box[3]; out.i = i; return out;
}
export const overlap = (a, b) => a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2];
export function hitsAny(box, boxes) { for (let i = 0; i < boxes.n; i++) if (overlap(box, boxes[i])) return boxes[i]; return null; }

/** Keep bodies apart, inside the arena and inside the camera. */
export function separate(a, b) {
  const lim = STAGE; const solid = (p) => p.st !== S.DOWN && p.st !== S.KO && p.st !== S.AIRHIT && p.st !== S.THROWN && !p.ghost;
  if (solid(a) && solid(b) && Math.abs(a.y - b.y) < 1.15) {
    const min = 0.31 * (a.c.bulk + b.c.bulk), d = b.x - a.x, g = min - Math.abs(d);
    if (g > 0) { const s = d === 0 ? (a.face >= 0 ? 1 : -1) : Math.sign(d), k = Math.min(g, 0.12) * 0.5; a.x -= s * k; b.x += s * k; if (Math.abs(a.x) >= lim) b.x += s * k; if (Math.abs(b.x) >= lim) a.x -= s * k; }
  }
  const clamp = (p) => { if (p.x > lim) p.x = lim; if (p.x < -lim) p.x = -lim; };
  clamp(a); clamp(b);
  const gap = b.x - a.x; if (Math.abs(gap) > MAX_GAP) { const e = (Math.abs(gap) - MAX_GAP) / 2 * Math.sign(gap); a.x += e; b.x -= e; clamp(a); clamp(b); }
}
export const cornered = (p) => Math.abs(p.x) > STAGE - 0.12;
