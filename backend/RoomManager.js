// Rooms: codes, seats, lobby state, expiry, quick match queue and reconnection seats.
import { randomInt } from 'node:crypto';
import { IDS } from '../frontend/game/data/fighters.js';
import { MatchManager } from './MatchManager.js';

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', ARENAS = ['temple', 'crucible', 'volcano', 'fortress', 'darkkingdom', 'undercity'], SKINS = ['default', 'ash', 'royal', 'blood', 'jade', 'void', 'gold'];
const LOBBY_TTL = 10 * 60e3, HARD_TTL = 60 * 60e3, SEAT_GRACE = 25e3;

class Room {
  constructor(code, kind, mgr) { this.code = code; this.kind = kind; this.mgr = mgr; this.seats = [null, null]; this.arena = 'temple'; this.rounds = 2; this.state = 'lobby'; this.born = this.touched = Date.now(); this.match = null; this.votes = [null, null]; }
  get count() { return this.seats.filter(Boolean).length; }
  each(f) { this.seats.forEach((s, i) => s && f(s, i)); }
  send(o) { this.each((s) => s.c.json(o)); }
  view() { return { t: 'room', code: this.code, kind: this.kind, arena: this.arena, rounds: this.rounds, state: this.state, seats: this.seats.map((s) => s && { name: s.c.name, fighter: s.fighter, skin: s.skin, ready: s.ready, on: s.c.open && !s.c.away, ping: Math.round(s.c.ping) }) }; }
  sync() { const v = this.view(); this.each((s, i) => s.c.json({ ...v, you: i })); }
  touch() { this.touched = Date.now(); }
}

export class RoomManager {
  constructor(o = {}) { this.o = o; this.rooms = new Map(); this.queue = []; this.log = o.log || (() => {}); this.matches = new MatchManager(this); this.iv = setInterval(() => this.sweep(), 1000); this.iv.unref?.(); this.max = o.maxRooms || 2000; }
  stop() { clearInterval(this.iv); this.matches.stop(); }
  code() { let c; do { c = Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(''); } while (this.rooms.has(c)); return c; }
  create(c, kind = 'private') { if (this.rooms.size >= this.max) { c.json({ t: 'err', code: 'busy', msg: 'The server is full right now. Try again in a minute.' }); return null; } this.leave(c); const r = new Room(this.code(), kind, this); this.rooms.set(r.code, r); this.sit(r, c); this.log('room', r.code, kind); return r; }
  sit(r, c) { const i = r.seats[0] ? 1 : 0; r.seats[i] = { c, fighter: IDS[i ? 1 : 0], skin: 'default', ready: false, loaded: false, gone: 0 }; c.room = r; c.seat = i; r.touch(); r.sync(); }
  join(c, code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); const r = this.rooms.get(code); if (!r) { c.json({ t: 'err', code: 'missing', msg: 'No room with that code. It may have expired.' }); return; } if (r.seats.some((s) => s?.c === c)) { r.sync(); return; } if (r.count >= 2) { c.json({ t: 'err', code: 'full', msg: 'That room already has two fighters.' }); return; } this.leave(c); this.sit(r, c); r.seats[1 - c.seat]?.c.json({ t: 'note', msg: `${c.name} joined` });
  }
  list() { const L = []; for (const r of this.rooms.values()) if (r.kind === 'public' && r.state === 'lobby' && r.count === 1) { const s = r.seats.find(Boolean); L.push({ code: r.code, name: s.c.name, ping: Math.round(s.c.ping), arena: r.arena }); if (L.length >= 20) break; } return L; }
  quick(c) { this.leave(c); for (const r of this.rooms.values()) if (r.kind === 'public' && r.state === 'lobby' && r.count === 1 && r.seats.find(Boolean).c.open) { this.sit(r, c); r.send({ t: 'note', msg: 'Opponent found' }); return; } while (this.queue.length) { const o = this.queue.shift(); if (o.open && o !== c && !o.room) { const r = this.create(o, 'quick'); if (r) { this.sit(r, c); r.send({ t: 'note', msg: 'Opponent found' }); } return; } } this.queue.push(c); c.json({ t: 'queued', n: this.queue.length }); }
  unqueue(c) { const i = this.queue.indexOf(c); if (i >= 0) this.queue.splice(i, 1); }
  /** lobby edits; anything after both are ready is ignored */
  edit(c, m) {
    const r = c.room, s = r?.seats[c.seat]; if (!s || r.state !== 'lobby') return; r.touch(); if (m.fighter !== undefined && IDS.includes(m.fighter)) { s.fighter = m.fighter; s.ready = false; } if (m.skin !== undefined && SKINS.includes(m.skin)) s.skin = m.skin; if (c.seat === 0 || !r.seats[0]) { if (ARENAS.includes(m.arena)) { r.arena = m.arena; } if ([1, 2, 3].includes(m.rounds)) r.rounds = m.rounds; } if (m.ready !== undefined) s.ready = !!m.ready; r.sync(); if (r.count === 2 && r.seats.every((x) => x.ready && x.c.open)) this.matches.begin(r);
  }
  leave(c, why = 'left') {
    this.unqueue(c); const r = c.room; if (!r) return; const i = c.seat; c.room = null; c.seat = -1; if (r.match) this.matches.forfeit(r, i, why); r.seats[i] = null; const o = r.seats[1 - i]; if (!o) { this.rooms.delete(r.code); return; } if (i === 0) { r.seats[0] = o; r.seats[1] = null; o.c.seat = 0; } o.ready = false; r.votes = [null, null]; if (r.state !== 'over') r.state = 'lobby'; r.touch(); o.c.json({ t: 'note', msg: `${c.name} ${why}`, left: 1 }); r.sync();
  }
  /** socket dropped: hold the seat for a while so the player can come back */
  dropped(c) { this.unqueue(c); const r = c.room; if (!r) return; const s = r.seats[c.seat]; if (!s) return; s.gone = Date.now(); s.ready = false; if (r.match) this.matches.hold(r, c.seat, 'dropped'); else r.sync(); }
  returned(c) { const r = c.room; if (!r) return; const s = r.seats[c.seat]; if (!s) return; s.gone = 0; r.touch(); if (r.match) this.matches.rejoin(r, c.seat); else r.sync(); }
  sweep() {
    const n = Date.now(); for (const r of [...this.rooms.values()]) { if (r.match) this.matches.watch(r, n); else r.each((s) => { if (s.gone && n - s.gone > SEAT_GRACE) this.leave(s.c, 'disconnected'); }); if (!r.match && r.count && (n - r.touched > LOBBY_TTL || n - r.born > HARD_TTL)) { r.send({ t: 'expired', msg: 'This room was closed after ten quiet minutes.' }); r.each((s) => { s.c.room = null; s.c.seat = -1; }); this.rooms.delete(r.code); } } this.queue = this.queue.filter((c) => c.open);
  }
}
export { SEAT_GRACE };
