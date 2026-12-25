// Keyboard, gamepad and touch input for up to two local players, plus menu navigation events.
import { I } from './CharacterController.js';

export const ACTIONS = ['left', 'right', 'up', 'down', 'lp', 'hp', 'lk', 'hk', 'block', 'special', 'grab', 'ultimate'];
export const ACTION_NAMES = { left: 'Move left', right: 'Move right', up: 'Jump', down: 'Crouch', lp: 'Light punch', hp: 'Heavy punch', lk: 'Light kick', hk: 'Heavy kick', block: 'Block', special: 'Special', grab: 'Grab', ultimate: 'Ultimate' };
const BIT = { left: I.L, right: I.R, up: I.U, down: I.D, lp: I.LP, hp: I.HP, lk: I.LK, hk: I.HK, block: I.BL, special: I.SP, grab: I.GR, ultimate: I.UL };
// three sets: one player, then the left and right halves of a keyboard shared by two players (no number pad needed)
export const DEFAULT_KEYS = [
  { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', lp: 'KeyU', hp: 'KeyI', lk: 'KeyJ', hk: 'KeyK', block: 'KeyL', special: 'KeyO', grab: 'KeyP', ultimate: 'Space' },
  { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', lp: 'KeyG', hp: 'KeyH', lk: 'KeyB', hk: 'KeyN', block: 'KeyV', special: 'KeyY', grab: 'KeyT', ultimate: 'Space' },
  { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', lp: 'KeyK', hp: 'KeyL', lk: 'Comma', hk: 'Period', block: 'KeyM', special: 'KeyO', grab: 'KeyI', ultimate: 'Enter' },
];
// always work as well, unless the same key is already bound above. Mouse0 is the left button, Mouse2 the right one.
export const EXTRA_KEYS = [
  { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], lp: ['Mouse0', 'Numpad4'], hp: ['Mouse2', 'Numpad5'], lk: ['KeyQ', 'Numpad1'], hk: ['KeyE', 'Numpad2'], block: ['KeyC', 'Numpad3'], special: ['KeyF', 'Mouse1', 'Numpad6'], grab: ['KeyG', 'NumpadAdd'], ultimate: ['KeyR', 'Numpad0'] },
  {}, { lp: ['Numpad4'], hp: ['Numpad5'], lk: ['Numpad1'], hk: ['Numpad2'], block: ['Numpad3'], special: ['Numpad6'], grab: ['NumpadAdd'], ultimate: ['Numpad0'] },
];
export const PAD_LABEL = { left: 'Stick', right: 'Stick', up: 'Stick', down: 'Stick', lp: 'X', hp: 'Y', lk: 'A', hk: 'B', special: 'RB', block: 'RT', grab: 'LB', ultimate: 'LT' }, TOUCH_LABEL = { lp: 'LP', hp: 'HP', lk: 'LK', hk: 'HK', special: 'SPECIAL', block: 'BLOCK', grab: 'GRAB', ultimate: 'ULT' };
// standard gamepad layout: X light punch, Y heavy punch, A light kick, B heavy kick, RB special, RT block, LB grab, LT ultimate
const PAD = { 2: I.LP, 3: I.HP, 0: I.LK, 1: I.HK, 5: I.SP, 7: I.BL, 4: I.GR, 6: I.UL, 12: I.U, 13: I.D, 14: I.L, 15: I.R };
export const keyLabel = (c) => ({ Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', NumpadAdd: 'Num +', NumpadEnter: 'Num Enter', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: '’', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\', ShiftLeft: 'Shift', ShiftRight: 'R Shift', Mouse0: 'Left click', Mouse1: 'Wheel click', Mouse2: 'Right click' }[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num '));

export class InputManager {
  constructor(settings) {
    this.s = settings; this.down = new Set(); this.tapped = new Set(); /* presses shorter than a frame still count once */ this.touch = null; this.players = 1; this.enabled = true; this.menu = null; this.capture = null; this.padMenu = {}; this.lastDevice = 'touch'; this.onDevice = null; this.pauseHeld = false;
    addEventListener('keydown', (e) => this.key(e, true), { passive: false }); addEventListener('keyup', (e) => this.key(e, false)); addEventListener('blur', () => { this.down.clear(); this.tapped.clear(); }); addEventListener('pointerdown', (e) => { this.ptr = e.pointerType; if (e.pointerType === 'touch') this.device('touch'); else if (e.pointerType === 'mouse') this.device('keys'); }, true); /* phones also send made-up mouse events after a tap, so only a real mouse counts */ addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); if (this.ptr === 'mouse') this.mouse(e, true); }, { capture: true, passive: false }); addEventListener('mouseup', (e) => this.mouse(e, false), true);
  }
  get keys() { const k = this.s.get('keys'); return Array.isArray(k) && k.length === 3 ? k : DEFAULT_KEYS; }
  /** mouse buttons punch while a fight is on screen; menus keep their normal clicks */
  mouse(e, on) { if (!on) { this.down.delete('Mouse' + e.button); return; } if (this.menu || this.players > 1 || e.target?.closest?.('button, input, a')) return; this.down.add('Mouse' + e.button); this.tapped.add('Mouse' + e.button); }
  /** what to call an action on whatever the player is holding right now */
  label(a, set = 0) { return this.lastDevice === 'touch' ? TOUCH_LABEL[a] || a : this.lastDevice === 'pad' ? PAD_LABEL[a] : keyLabel(this.keys[set][a]) || 'unbound'; }
  held(a, set = 0, from = this.down) { if (!from.size) return false; const K = this.keys[set]; if (from.has(K[a])) return true; const x = EXTRA_KEYS[set][a]; if (x) for (const c of x) if (from.has(c) && !Object.values(K).includes(c)) return true; return false; }
  device(d) { if (d !== this.lastDevice) { this.lastDevice = d; this.onDevice?.(d); } }
  key(e, on) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || ''); if (this.capture && on) { e.preventDefault(); const f = this.capture; this.capture = null; f(e.code); return; } if (typing) { if (on && e.code === 'Escape') e.target.blur(); return; }
    if (on) this.device('keys'); if (on && !e.repeat) { if (e.code === 'Escape') { if (this.menu) this.menu('back'); else this.onPause?.(); e.preventDefault(); return; } } if (on && this.menu) { const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok' }[e.code]; if (m && this.menu(m, e.repeat)) { e.preventDefault(); return; } }
    if (on) { this.down.add(e.code); if (!e.repeat) this.tapped.add(e.code); } else this.down.delete(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash', 'Quote'].includes(e.code)) e.preventDefault(); if (on && !e.repeat && !this.menu) this.onKey?.(e.code);
  }
  pads() { try { return [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected); } catch { return []; } }
  padBits(p) { let v = 0; for (const k in PAD) if (p.buttons[k]?.pressed) v |= PAD[k]; const x = p.axes[0] || 0, y = p.axes[1] || 0; if (x < -.45) v |= I.L; if (x > .45) v |= I.R; if (y < -.55) v |= I.U; if (y > .55) v |= I.D; return v; }
  /** current buttons of a local player as the bitmask used by the simulation */
  read(i = 0) {
    if (!this.enabled) return 0; let v = 0; const set = this.players === 1 ? 0 : 1 + i; for (const a of ACTIONS) if (this.held(a, set) || this.held(a, set, this.tapped)) v |= BIT[a]; if (i === this.players - 1 || this.players === 1) this.tapped.clear();
    const P = this.pads(); if (this.players === 1) { for (const p of P) v |= this.padBits(p); } else { const p = P.length === 1 ? (i === 1 ? P[0] : null) : P[i]; if (p) v |= this.padBits(p); } if (this.touch) v |= this.touch.read(i);
    if ((v & I.L) && (v & I.R)) v &= ~(I.L | I.R); return v;
  }
  /** polled once per frame so controllers can drive menus and pause */
  poll() {
    const P = this.pads(); let st = 0; for (const p of P) { st |= this.padBits(p); if (p.buttons[9]?.pressed) st |= 1 << 20; } if (st) this.device('pad'); const M = { up: I.U, down: I.D, left: I.L, right: I.R, ok: I.LK, back: I.HK, pause: 1 << 20 }, now = performance.now();
    for (const k in M) { const on = !!(st & M[k]), h = this.padMenu[k]; if (on && !h) { this.padMenu[k] = now + 420; if (k === 'pause') this.onPause?.(); else this.menu?.(k); } else if (on && h && now > h && ['up', 'down', 'left', 'right'].includes(k)) { this.padMenu[k] = now + 130; this.menu?.(k, true); } else if (!on) this.padMenu[k] = 0; }
  }
  clear() { this.down.clear(); this.tapped.clear(); this.touch?.clear(); }
}
