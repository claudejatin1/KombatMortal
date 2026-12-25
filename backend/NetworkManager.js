// One connected player: safe sending, message validation, rate limiting and ping measurement.
import { unpack, B } from '../frontend/game/NetCore.js';

const NAME = /[^\p{L}\p{N} _.'-]/gu;
export const cleanName = (s) => String(s ?? '').replace(NAME, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Warrior';

export class NetworkManager {
  constructor(ws, id, token) { this.ws = ws; this.id = id; this.token = token; this.name = 'Warrior'; this.room = null; this.seat = -1; this.ping = 0; this.jitter = 0; this.alive = true; this.budget = 200; this.last = Date.now(); this.away = false; this.onJson = null; this.onInput = null; this.onClose = null; this.bind(ws); }
  /** also used when a player reconnects: the same session continues on a new socket */
  bind(ws) {
    this.ws = ws; this.open = true; this.away = false; ws.binaryType = 'nodebuffer'; ws.on('message', (data, bin) => { if (ws !== this.ws || !this.allow(bin ? 1 : 6)) return; if (bin) { if (data.length > 16) return; let m; try { m = unpack(data); } catch { return; } if (m?.t === B.INPUT) this.onInput?.(m.k, m.v & 0xfff); return; } if (data.length > 2048) return; let m; try { m = JSON.parse(data.toString()); } catch { return; } if (!m || typeof m !== 'object' || typeof m.t !== 'string') return; if (m.t === 'ping') { this.json({ t: 'pong', c: +m.c || 0 }); if (Number.isFinite(m.rtt)) { const r = Math.max(0, Math.min(2000, m.rtt)); this.jitter += (Math.abs(r - this.ping) - this.jitter) * .2; this.ping = r; } return; } this.onJson?.(m); });
    ws.on('close', () => { if (ws === this.ws) { this.open = false; this.onClose?.(); } }); ws.on('error', () => {}); ws.on('pong', () => { this.alive = true; });
  }
  /** token bucket: 60 inputs a second plus headroom; floods are dropped, repeat offenders disconnected */
  allow(cost) { const n = Date.now(); this.budget = Math.min(260, this.budget + (n - this.last) * .14); this.last = n; if (this.budget < cost) { this.strikes = (this.strikes || 0) + 1; if (this.strikes > 400) this.ws.close(1008, 'Too many messages'); return false; } this.budget -= cost; return true; }
  json(o) { if (this.open && this.ws.readyState === 1) try { this.ws.send(JSON.stringify(o)); } catch { /* closing */ } }
  bin(b) { if (this.open && this.ws.readyState === 1 && this.ws.bufferedAmount < 262144) try { this.ws.send(b); } catch { /* closing */ } }
  close(code = 1000, why = '') { try { this.ws.close(code, why); } catch { /* already closed */ } }
}
