// WebSocket endpoint: sessions, reconnection tokens and message routing.
import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { NetworkManager, cleanName } from './NetworkManager.js';
import { RoomManager } from './RoomManager.js';
import { PROTOCOL } from '../frontend/game/NetCore.js';

export class MultiplayerServer {
  constructor(http, o = {}) {
    this.o = o; this.rooms = new RoomManager(o); this.sessions = new Map(); this.wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false }); const allow = (o.origins || []).filter(Boolean);
    http.on('upgrade', (req, sock, head) => { const u = new URL(req.url, 'http://x'); if (u.pathname !== '/ws') { sock.destroy(); return; } const og = req.headers.origin; if (allow.length && og && !allow.includes(og) && new URL(og).host !== req.headers.host) { sock.write('HTTP/1.1 403 Forbidden\r\n\r\n'); sock.destroy(); return; } if (this.wss.clients.size > (o.maxClients || 4000)) { sock.write('HTTP/1.1 503 Busy\r\n\r\n'); sock.destroy(); return; } sock.setNoDelay?.(true); this.wss.handleUpgrade(req, sock, head, (ws) => this.connect(ws)); });
    this.beat = setInterval(() => { for (const ws of this.wss.clients) { if (ws.dead) { ws.terminate(); continue; } ws.dead = true; ws.ping(); } const n = Date.now(); for (const [k, c] of this.sessions) if (!c.open && n - (c.lost || n) > 60e3) { this.rooms.leave(c, 'disconnected'); this.sessions.delete(k); } }, 8000); this.beat.unref?.();
  }
  connect(ws) {
    ws.on('pong', () => { ws.dead = false; }); ws.on('message', () => { ws.dead = false; }); const t = setTimeout(() => ws.close(1002, 'No hello'), 8000); ws.once('message', (d) => { clearTimeout(t); let m; try { m = JSON.parse(d.toString()); } catch { m = null; } if (!m || m.t !== 'hello') { ws.close(1002, 'Bad hello'); return; } if (m.v !== PROTOCOL) { ws.send(JSON.stringify({ t: 'err', code: 'version', msg: 'Your game is out of date. Reload the page and try again.' })); ws.close(1000); return; }
      let c = m.token && this.sessions.get(m.token); if (c) { const old = c.ws; c.bind(ws); if (old !== ws) try { old.terminate(); } catch { /* gone */ } } else { c = new NetworkManager(ws, randomUUID(), randomBytes(18).toString('base64url')); this.sessions.set(c.token, c); c.onJson = (x) => this.route(c, x); c.onClose = () => { c.lost = Date.now(); this.rooms.dropped(c); }; } if (m.name) c.name = cleanName(m.name); c.json({ t: 'welcome', token: c.token, name: c.name, online: this.online, room: c.room?.code || null }); if (c.room) this.rooms.returned(c); });
  }
  get online() { let n = 0; for (const c of this.sessions.values()) if (c.open) n++; return n; }
  route(c, m) {
    const R = this.rooms; switch (m.t) {
      case 'name': c.name = cleanName(m.name); c.room?.sync(); break; case 'create': R.create(c, m.kind === 'public' ? 'public' : 'private'); break; case 'join': R.join(c, m.code); break; case 'quick': R.quick(c); break; case 'cancel': R.unqueue(c); break; case 'list': c.json({ t: 'rooms', rooms: R.list(), online: this.online }); break; case 'edit': R.edit(c, m); break; case 'leave': R.leave(c); c.json({ t: 'left' }); break;
      case 'loaded': if (c.room?.match) R.matches.loaded(c.room, c.seat); break; case 'away': c.away = !!m.on; if (c.room?.match) R.matches.away(c.room, c.seat, c.away); break; case 'forfeit': if (c.room?.match) R.matches.forfeit(c.room, c.seat, 'left'); break; case 'vote': if (c.room && !c.room.match && ['rematch', 'lobby'].includes(m.v)) R.matches.vote(c.room, c.seat, m.v); break; default:
    }
  }
  stats() { return { online: this.online, rooms: this.rooms.rooms.size, fights: this.rooms.matches.live.size, played: this.rooms.matches.played }; }
  close() { clearInterval(this.beat); this.rooms.stop(); for (const w of this.wss.clients) w.terminate(); this.wss.close(); }
}
