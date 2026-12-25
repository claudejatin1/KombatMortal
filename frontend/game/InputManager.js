// Keyboard, gamepad and touch input for up to two local players, plus menu navigation events.
import { I } from './CharacterController.js';

export const ACTIONS = ['left', 'right', 'up', 'down', 'lp', 'hp', 'lk', 'hk', 'block', 'special', 'grab', 'ultimate'];
export const ACTION_NAMES = { left: 'Move left', right: 'Move right', up: 'Jump', down: 'Crouch', lp: 'Light punch', hp: 'Heavy punch', lk: 'Light kick', hk: 'Heavy kick', block: 'Block', special: 'Special', grab: 'Grab', ultimate: 'Ultimate' };
const BIT = { left: I.L, right: I.R, up: I.U, down: I.D, lp: I.LP, hp: I.HP, lk: I.LK, hk: I.HK, block: I.BL, special: I.SP, grab: I.GR, ultimate: I.UL };
export const DEFAULT_KEYS = [
  { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', lp: 'KeyU', hp: 'KeyI', lk: 'KeyJ', hk: 'KeyK', block: 'KeyL', special: 'KeyO', grab: 'KeyP', ultimate: 'Space' },
  { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', lp: 'Numpad4', hp: 'Numpad5', lk: 'Numpad1', hk: 'Numpad2', block: 'Numpad3', special: 'Numpad6', grab: 'NumpadAdd', ultimate: 'Numpad0' },
];
// standard gamepad layout: X light punch, Y heavy punch, A light kick, B heavy kick, RB special, RT block, LB grab, LT ultimate
const PAD = { 2: I.LP, 3: I.HP, 0: I.LK, 1: I.HK, 5: I.SP, 7: I.BL, 4: I.GR, 6: I.UL, 12: I.U, 13: I.D, 14: I.L, 15: I.R };
export const keyLabel = (c) => ({ Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', NumpadAdd: 'Num +', NumpadEnter: 'Num Enter' }[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num '));

export class InputManager {
  constructor(settings) {
    this.s = settings; this.down = new Set(); this.touch = null; this.players = 1; this.enabled = true; this.menu = null; this.capture = null; this.padMenu = {}; this.lastDevice = 'touch'; this.onDevice = null; this.pauseHeld = false;
    addEventListener('keydown', (e) => this.key(e, true), { passive: false }); addEventListener('keyup', (e) => this.key(e, false)); addEventListener('blur', () => this.down.clear()); addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.device('touch'); }, true);
  }
  get keys() { return this.s.get('keys') || DEFAULT_KEYS; }
  device(d) { if (d !== this.lastDevice) { this.lastDevice = d; this.onDevice?.(d); } }
  key(e, on) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || ''); if (this.capture && on) { e.preventDefault(); const f = this.capture; this.capture = null; f(e.code); return; } if (typing) { if (on && e.code === 'Escape') e.target.blur(); return; }
    if (on) this.device('keys'); if (on && !e.repeat) { if (e.code === 'Escape') { this.menu?.('back'); e.preventDefault(); return; } } if (on && this.menu) { const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok' }[e.code]; if (m && this.menu(m, e.repeat)) { e.preventDefault(); return; } }
    if (on) this.down.add(e.code); else this.down.delete(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  }
  pads() { try { return [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected); } catch { return []; } }
  padBits(p) { let v = 0; for (const k in PAD) if (p.buttons[k]?.pressed) v |= PAD[k]; const x = p.axes[0] || 0, y = p.axes[1] || 0; if (x < -.45) v |= I.L; if (x > .45) v |= I.R; if (y < -.55) v |= I.U; if (y > .55) v |= I.D; return v; }
  /** current buttons of a local player as the bitmask used by the simulation */
  read(i = 0) {
    if (!this.enabled) return 0; let v = 0; const K = this.keys; const sets = this.players === 1 ? [K[0], K[1]] : [K[i]]; for (const m of sets) for (const a in m) if (this.down.has(m[a])) v |= BIT[a];
    const P = this.pads(); if (this.players === 1) { for (const p of P) v |= this.padBits(p); } else { const p = P.length === 1 ? (i === 1 ? P[0] : null) : P[i]; if (p) v |= this.padBits(p); } if (this.touch) v |= this.touch.read(i);
    if ((v & I.L) && (v & I.R)) v &= ~(I.L | I.R); return v;
  }
  /** polled once per frame so controllers can drive menus and pause */
  poll() {
    const P = this.pads(); let st = 0; for (const p of P) { st |= this.padBits(p); if (p.buttons[9]?.pressed) st |= 1 << 20; } if (st) this.device('pad'); const M = { up: I.U, down: I.D, left: I.L, right: I.R, ok: I.LK, back: I.HK, pause: 1 << 20 }, now = performance.now();
    for (const k in M) { const on = !!(st & M[k]), h = this.padMenu[k]; if (on && !h) { this.padMenu[k] = now + 420; if (k === 'pause') this.onPause?.(); else this.menu?.(k); } else if (on && h && now > h && ['up', 'down', 'left', 'right'].includes(k)) { this.padMenu[k] = now + 130; this.menu?.(k, true); } else if (!on) this.padMenu[k] = 0; }
  }
  clear() { this.down.clear(); this.touch?.clear(); }
}
