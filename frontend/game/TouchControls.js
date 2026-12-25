// On-screen joystick and buttons: multi-touch, sliding between buttons, custom layout, size, opacity and haptics.
import { I } from './CharacterController.js';

const BTN = { lp: [I.LP, 'LP', 'Light punch'], hp: [I.HP, 'HP', 'Heavy punch'], lk: [I.LK, 'LK', 'Light kick'], hk: [I.HK, 'HK', 'Heavy kick'], bl: [I.BL, 'BLOCK', 'Block'], sp: [I.SP, 'SPECIAL', 'Special'], gr: [I.GR, 'GRAB', 'Grab'], ul: [I.UL, 'ULT', 'Ultimate'] };
const ICON = {
  lp: '<path d="M7 13V8.6a1.7 1.7 0 0 1 3.4 0V8a1.7 1.7 0 0 1 3.4 0v.6a1.6 1.6 0 0 1 3.2 0v5.2c0 3-2 5.2-5 5.2h-1c-2.2 0-3.4-1-4.4-2.8L4.8 13c-.6-1.2 1-2.2 1.9-1.1z"/>', hp: '<path d="M7 14V9.6a1.7 1.7 0 0 1 3.4 0V9a1.7 1.7 0 0 1 3.4 0v.6a1.6 1.6 0 0 1 3.2 0v5.2c0 3-2 5.2-5 5.2h-1c-2.2 0-3.4-1-4.4-2.8L4.8 14c-.6-1.2 1-2.2 1.9-1.1z"/><path d="M12 1.5v3.4M5.6 3.4l1.8 2.8M18.4 3.4l-1.8 2.8"/>',
  lk: '<path d="M8 4h5.4l-.6 7.4 5.4 3.2c1 .6 1.4 1.4 1.4 2.6v1.3H7.2z"/>', hk: '<path d="M7 5h5.4l-.6 7 5.4 3c1 .6 1.4 1.4 1.4 2.6V19H6.2z"/><path d="M16 4.5l3.4-1.6M16.6 8.4l3.8.2M15 11.4l3.4 1.8"/>',
  bl: '<path d="M12 3l7.4 2.6v5.6c0 4.6-3 8-7.4 9.8-4.4-1.8-7.4-5.2-7.4-9.8V5.6z"/>', sp: '<path d="M13.4 2.5L5 13.4h5.4L9.2 21.5 19 9.8h-6z"/>', gr: '<path d="M4.5 11.5c0-4 2.4-6.8 6-7.5M19.5 11.5c0-4-2.4-6.8-6-7.5M4.5 11.5l3 3M19.5 11.5l-3 3M9 14.5a3.4 3.4 0 0 0 6 0M12 14v6"/>', ul: '<path d="M12 2.2l2.3 5.2 5.6-.4-3.7 4.3 2.5 5.1-5.5-1.3L12 20.2l-1.2-5.1-5.5 1.3 2.5-5.1L4.1 7l5.6.4z"/>',
};
// positions are fractions of the short screen side, measured from the bottom-left / bottom-right corner
export const LAYOUT = { stick: { side: 'l', x: .30, y: .30, r: .185 }, lp: { side: 'r', x: .505, y: .235, r: .088 }, hp: { side: 'r', x: .345, y: .385, r: .096 }, lk: { side: 'r', x: .335, y: .150, r: .088 }, hk: { side: 'r', x: .165, y: .265, r: .102 }, bl: { side: 'r', x: .690, y: .155, r: .092 }, sp: { side: 'r', x: .165, y: .500, r: .090 }, gr: { side: 'r', x: .535, y: .450, r: .072 }, ul: { side: 'r', x: .350, y: .590, r: .078 } };
const DUAL = [{ stick: { side: 'l', x: .20, y: .22, r: .135 }, lp: { side: 'l', x: .47, y: .28, r: .066 }, hp: { side: 'l', x: .62, y: .34, r: .066 }, lk: { side: 'l', x: .47, y: .12, r: .066 }, hk: { side: 'l', x: .62, y: .17, r: .066 }, bl: { side: 'l', x: .775, y: .12, r: .066 }, sp: { side: 'l', x: .775, y: .28, r: .066 } }];
DUAL.push(Object.fromEntries(Object.entries(DUAL[0]).map(([k, v]) => [k, { ...v, side: 'r' }])));

export class TouchControls {
  constructor(settings, root) { this.s = settings; this.el = document.createElement('div'); this.el.className = 'touch'; this.el.setAttribute('aria-hidden', 'true'); root.append(this.el); this.sets = []; this.ptr = new Map(); this.mode = 'solo'; this.v = [0, 0]; this.q = [[], []]; this.edit = null; this.full = [false, false]; for (const [t, f] of [['pointerdown', 'start'], ['pointermove', 'move'], ['pointerup', 'end'], ['pointercancel', 'end']]) this.el.addEventListener(t, (e) => this[f](e), { passive: false }); this.el.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('resize', () => this.layout()); this.build(); }
  show(on) { this.el.classList.toggle('on', on); this.visible = on; if (!on) this.clear(); else this.layout(); }
  setMode(m) { if (m !== this.mode) { this.mode = m; this.build(); } }
  get map() { return this.mode === 'dual' ? DUAL : [{ ...LAYOUT, ...(this.s.get('touch').layout || {}) }]; }
  build() {
    this.el.replaceChildren(); this.sets = this.map.map((M, i) => { const S = { b: {}, i }; for (const k in M) { const d = document.createElement('div'); d.className = k === 'stick' ? 'stick' : 'tb tb-' + k; d.dataset.k = k; if (k === 'stick') { d.innerHTML = '<i class="ring"></i><i class="nub"></i><u class="u"></u><u class="d"></u><u class="l"></u><u class="r"></u>'; S.nub = d.querySelector('.nub'); } else d.innerHTML = `<svg viewBox="0 0 24 24">${ICON[k]}</svg><b>${BTN[k][1]}</b>`; this.el.append(d); S.b[k] = { el: d, ...M[k], k }; } return S; }); this.layout();
  }
  layout() {
    const T = this.s.get('touch'), W = this.el.clientWidth || innerWidth, H = this.el.clientHeight || innerHeight, u = Math.min(H, W * .56, 620), cs = getComputedStyle(document.documentElement), sl = parseFloat(cs.getPropertyValue('--sl')) || 0, sr = parseFloat(cs.getPropertyValue('--sr')) || 0, sb = parseFloat(cs.getPropertyValue('--sb')) || 0; this.u = u; this.el.style.setProperty('--op', T.opacity);
    this.sets.forEach((S) => { for (const k in S.b) { const b = S.b[k], sc = this.mode === 'dual' ? 1 : (T.size || 1) * (b.s || 1), r = b.r * u * sc, k2 = this.mode === 'dual' ? 1 : .35 + .65 * (T.size || 1); b.R = r; b.cx = b.side === 'l' ? sl + b.x * u * k2 : W - sr - b.x * u * k2; b.cy = H - sb - b.y * u * k2; b.ox = b.cx; b.oy = b.cy; b.el.style.cssText = `width:${2 * r}px;height:${2 * r}px;transform:translate(${b.cx - r}px,${b.cy - r}px)`; } });
  }
  buzz(ms) { if (this.s.get('haptics')) try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }
  hit(x, y, slack = 1.28) { let best = null, bd = 1e9; for (const S of this.sets) for (const k in S.b) { const b = S.b[k]; if (k === 'stick' || (k === 'ul' && !this.full[S.i] && !this.edit)) continue; const d = Math.hypot(x - b.cx, y - b.cy) / b.R; if (d < slack && d < bd) { bd = d; best = [S, b]; } } return best; }
  start(e) {
    e.preventDefault(); const x = e.clientX, y = e.clientY; if (this.edit) return this.editStart(e); try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } const h = this.hit(x, y); if (this.tapAny && !h) this.q[0].push(I.LP, 0); if (h) { this.ptr.set(e.pointerId, { S: h[0], b: h[1] }); this.press(h[1], true); this.sync(); return; }
    for (const S of this.sets) { const b = S.b.stick, W = this.el.clientWidth, H = this.el.clientHeight, float = this.s.get('touch').stick !== 'fixed' && this.mode !== 'dual', near = Math.hypot(x - b.ox, y - b.oy) < b.R * 1.7, zone = b.side === 'l' ? x < W * .45 && y > H * .30 : false; if (near || (float && zone)) { if ([...this.ptr.values()].some((p) => p.S === S && p.stick)) continue; if (float) { b.cx = near ? b.ox * .4 + x * .6 : x; b.cy = near ? b.oy * .4 + y * .6 : Math.min(H - b.R * .7, y); b.el.style.transform = `translate(${b.cx - b.R}px,${b.cy - b.R}px)`; } b.el.classList.add('held'); this.ptr.set(e.pointerId, { S, b, stick: true, t: performance.now(), dir: 0 }); this.steer(this.ptr.get(e.pointerId), x, y); this.buzz(6); return; } }
  }
  move(e) { if (this.edit) return this.editMove(e); const p = this.ptr.get(e.pointerId); if (!p) return; e.preventDefault(); const L = e.getCoalescedEvents?.() || [], q = L.length ? L[L.length - 1] : e; if (p.stick) { this.steer(p, q.clientX, q.clientY); return; } const h = this.hit(q.clientX, q.clientY, 1.05); if (h && h[1] !== p.b) { this.press(p.b, false); p.b = h[1]; p.S = h[0]; this.press(p.b, true); this.sync(); } }
  end(e) { if (this.edit) return this.editEnd(e); const p = this.ptr.get(e.pointerId); if (!p) return; this.ptr.delete(e.pointerId); if (p.stick) { p.b.el.classList.remove('held'); p.b.el.dataset.dir = ''; p.S.nub.style.transform = ''; p.b.cx = p.b.ox; p.b.cy = p.b.oy; p.b.el.style.transform = `translate(${p.b.ox - p.b.R}px,${p.b.oy - p.b.R}px)`; } else this.press(p.b, false); this.sync(); }
  press(b, on) { b.el.classList.toggle('held', on); if (on) this.buzz(b.k === 'ul' ? 30 : 10); }
  steer(p, x, y) {
    const b = p.b, dx = x - b.cx, dy = y - b.cy, l = Math.hypot(dx, dy) || 1, m = Math.min(1, l / b.R), k = Math.min(l, b.R * .82) / l; p.S.nub.style.transform = `translate(${dx * k}px,${dy * k}px)`; let v = 0; if (m > .26) { const a = Math.atan2(-dy, dx) * 180 / Math.PI; if (a > -62 && a < 62) v |= I.R; if (a > 118 || a < -118) v |= I.L; if (a > 34 && a < 146 && m > .52) v |= I.U; if (a < -30 && a > -150 && m > .40) v |= I.D; }
    if (v !== p.dir) { const now = performance.now(), h = v & (I.L | I.R); if (v & I.U && !(p.dir & I.U)) this.buzz(6); /* a sharp flick to the side reads as a double tap, so dashing works with a thumb */ if (h && !(p.dir & h) && m > .72 && now - p.t < 95) this.q[p.S.i].push(h, 0); p.dir = v; } if (m < .3) p.t = performance.now(); b.el.dataset.dir = (v & I.U ? 'u' : '') + (v & I.D ? 'd' : '') + (v & I.L ? 'l' : '') + (v & I.R ? 'r' : ''); this.sync();
  }
  sync() { this.v = [0, 0]; for (const p of this.ptr.values()) this.v[p.S.i] |= p.stick ? p.dir : BTN[p.b.k][0]; }
  read(i) { const q = this.q[i]; if (q.length) { const v = q.shift(); return (this.v[i] & ~(I.L | I.R)) | v; } return this.v[i] || 0; }
  /** fade the controls while a cinematic plays */
  dim(on, tapAny = false) { this.tapAny = tapAny; if (this.dimmed !== on) { this.dimmed = on; this.el.classList.toggle('dimmed', on); } }
  ready(i, on) { if (this.full[i] !== on) { this.full[i] = on; this.sets[i]?.b.ul?.el.classList.toggle('ready', on); } }
  clear() { for (const p of this.ptr.values()) p.b.el.classList.remove('held'); this.ptr.clear(); this.v = [0, 0]; this.q = [[], []]; this.sets.forEach((S) => { if (S.nub) S.nub.style.transform = ''; }); }
  // ---- layout editor: drag to move, pinch or use the slider to resize one control ---------------------------------------
  startEdit(onSelect) { this.setMode('solo'); this.edit = { sel: null, onSelect, p: new Map() }; this.el.classList.add('editing'); this.show(true); }
  stopEdit(save) { if (save) { const M = {}; for (const k in this.sets[0].b) { const b = this.sets[0].b[k]; M[k] = { side: b.side, x: b.x, y: b.y, r: b.r, s: b.s || 1 }; } const T = { ...this.s.get('touch'), layout: M }; this.s.set('touch', T); } this.edit = null; this.el.classList.remove('editing'); this.build(); }
  resetLayout() { this.s.set('touch', { ...this.s.get('touch'), layout: null, size: 1, opacity: .55 }); this.build(); if (this.edit) this.el.classList.add('editing'); }
  sizeSel(v) { const b = this.edit?.sel; if (b) { b.s = v; this.layout(); b.el.classList.add('sel'); } }
  editStart(e) { const x = e.clientX, y = e.clientY; let b = this.hit(x, y, 1.3)?.[1]; const st = this.sets[0].b.stick; if (!b && Math.hypot(x - st.cx, y - st.cy) < st.R * 1.2) b = st; if (!b) return; this.edit.sel?.el.classList.remove('sel'); this.edit.sel = b; b.el.classList.add('sel'); this.edit.p.set(e.pointerId, { b, dx: x - b.cx, dy: y - b.cy }); this.edit.onSelect?.(b); }
  editMove(e) { const p = this.edit.p.get(e.pointerId); if (!p) return; const W = this.el.clientWidth, H = this.el.clientHeight, b = p.b, x = Math.max(b.R, Math.min(W - b.R, e.clientX - p.dx)), y = Math.max(b.R, Math.min(H - b.R, e.clientY - p.dy)), k2 = .35 + .65 * (this.s.get('touch').size || 1), cs = getComputedStyle(document.documentElement), sl = parseFloat(cs.getPropertyValue('--sl')) || 0, sr = parseFloat(cs.getPropertyValue('--sr')) || 0, sb = parseFloat(cs.getPropertyValue('--sb')) || 0; b.side = x < W / 2 ? 'l' : 'r'; b.x = (b.side === 'l' ? x - sl : W - sr - x) / (this.u * k2); b.y = (H - sb - y) / (this.u * k2); this.layout(); b.el.classList.add('sel'); }
  editEnd(e) { this.edit.p.delete(e.pointerId); }
}
export { BTN };
