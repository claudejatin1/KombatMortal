// requestAnimationFrame loop with optional frame cap, pausing when the page is hidden.
export class GameLoop {
  constructor(step, settings) { this.step = step; this.s = settings; this.run = false; this.last = 0; this.debt = 0; this.tick = this.tick.bind(this); document.addEventListener('visibilitychange', () => { this.last = 0; this.onHidden?.(document.hidden); }); }
  start() { if (this.run) return; this.run = true; this.last = 0; requestAnimationFrame(this.tick); }
  stop() { this.run = false; }
  tick(now) {
    if (!this.run) return; if (this.s.get('vsync') === false && this.ch) this.ch.port2.postMessage(0); else requestAnimationFrame(this.tick);
    if (!this.last) { this.last = now; return; } const cap = this.s.get('fpsCap') || 0, el = now - this.last; if (cap && cap < 240 && el < 1000 / cap - 1.6) return; this.last = now; if (document.hidden) return; this.step(Math.min(.1, el / 1000), now);
  }
  /** V-Sync off: browsers do not expose tearing, but frames can be produced without waiting for the display */
  allowUncapped() { if (this.ch) return; this.ch = new MessageChannel(); this.ch.port1.onmessage = () => this.tick(performance.now()); }
}
