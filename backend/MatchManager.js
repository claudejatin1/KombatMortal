// Authoritative matches. The server runs the same combat code as the browser at 60 ticks a second and decides everything;
// clients only ever send button states. Both fighters use the same stats, arena limits and timers.
import { randomInt } from 'node:crypto';
import { Match } from '../frontend/game/CombatSystem.js';
import { packConfirm, packSnap, SNAP_EVERY } from '../frontend/game/NetCore.js';

const STEP = 1000 / 60, GRACE = 20e3, START_DELAY = 900, LOAD_LIMIT = 75e3;

export class MatchManager {
  constructor(rooms) { this.rooms = rooms; this.live = new Set(); this.timer = null; this.played = 0; }
  stop() { clearTimeout(this.timer); this.timer = null; this.live.clear(); }
  begin(r) {
    r.state = 'loading'; r.votes = [null, null]; const s = r.seats; const cfg = { chars: s.map((x) => x.fighter), rounds: r.rounds, time: 99, seed: randomInt(1, 2 ** 31), intro: true, finishers: true, mods: [{}, {}] }; const skins = s.map((x) => x.skin); if (s[0].fighter === s[1].fighter && skins[0] === skins[1]) skins[1] = skins[0] === 'default' ? 'ash' : 'default'; r.match = { cfg, skins, M: null, state: 'loading', t0: 0, buf: [new Map(), new Map()], last: [0, 0], top: [0, 0], out: [], first: 1, since: Date.now(), hold: null }; s.forEach((x) => { x.loaded = false; });
    s.forEach((x, i) => x.c.json({ t: 'start', you: i, cfg, skins, arena: r.arena, names: s.map((q) => q.c.name) }));
  }
  loaded(r, i) { const m = r.match, s = r.seats[i]; if (!m || !s) return; s.loaded = true; if (r.seats.every((x) => x?.loaded)) { if (!m.M) { m.M = new Match(m.cfg); this.played++; } this.go(r); } else r.seats[i].c.json({ t: 'wait', msg: 'Waiting for your opponent to load' }); }
  /** (re)start the clock for both players from the current tick */
  go(r) { const m = r.match; r.state = 'fight'; m.state = 'run'; m.hold = null; m.t0 = performance.now() + START_DELAY; m.base = m.M.tick; m.last = [0, 0]; m.buf.forEach((b) => b.clear()); m.top = [m.base, m.base]; m.out = []; m.first = m.base + 1; if (m.base) m.M.load(m.M.save()); const snap = m.base ? m.M.save() : null; r.each((s, i) => { s.c.onInput = (k, v) => { if (k > m.M.tick && k < m.M.tick + 90) { m.buf[i].set(k, v); if (k > m.top[i]) m.top[i] = k; } else if (k <= m.M.tick) m.late = (m.late || 0) + 1; }; s.c.json({ t: 'go', tick: m.base, delay: START_DELAY, snap }); }); this.live.add(r); this.run(); }
  run() { if (this.timer) return; const loop = () => { if (!this.live.size) { this.timer = null; return; } const now = performance.now(); for (const r of [...this.live]) this.advance(r, now); this.timer = setTimeout(loop, 4); }; this.timer = setTimeout(loop, 2); }
  advance(r, now) {
    const m = r.match; if (!m || m.state !== 'run') { this.live.delete(r); return; } let n = Math.floor((now - m.t0) / STEP) - (m.M.tick - m.base); if (n <= 0) return; if (n > 30) { m.t0 += (n - 30) * STEP; n = 30; } let end = null;
    while (n-- > 0) { const k = m.M.tick + 1, v = [0, 1].map((i) => { const q = m.buf[i].get(k); if (q !== undefined) { m.buf[i].delete(k); m.last[i] = q; } return m.last[i]; }); m.M.step(v); m.out.push(v); for (const e of m.M.events) if (e.t === 'over') end = e; if (k % SNAP_EVERY === 0) m.M.load(m.M.save()); if (m.out.length >= 2 || end || k % SNAP_EVERY === 0) { r.each((s, i) => s.c.bin(packConfirm(m.first, m.out, m.top[i] - k))); m.first = k + 1; m.out = []; } if (k % SNAP_EVERY === 0) { const a = m.M.save(); r.each((s) => s.c.bin(packSnap(k, a))); } if (end) { m.endAt = k; } if (m.endAt && k > m.endAt + 170) { this.finish(r, m.M.winner); return; } }
  }
  stats(M) { return M.p.map((p) => ({ dealt: Math.round(p.dealt), combo: p.maxCombo, parries: p.parries, perfect: p.hp >= p.maxHp })); }
  finish(r, w, why) { const m = r.match; if (!m) return; this.live.delete(r); r.each((s) => { s.c.onInput = null; s.ready = false; s.loaded = false; }); r.match = null; r.state = 'over'; r.votes = [null, null]; r.touch(); r.each((s, i) => s.c.json({ t: 'end', winner: w, you: i, why: why || null, stats: m.M ? this.stats(m.M) : null, rounds: m.M ? [m.M.w0, m.M.w1] : null })); r.state = 'lobby'; this.rooms.log('match', r.code, m.cfg.chars.join(' v '), 'winner', w, why || ''); }
  forfeit(r, i, why) { if (r.match) this.finish(r, 1 - i, why === 'left' ? 'forfeit' : 'disconnect'); }
  // ---- interruptions ---------------------------------------------------------------------------------------------------------
  hold(r, i, why) { const m = r.match; if (!m) return; const s = r.seats[i]; if (s) s.loaded = false; if (m.hold && m.hold.who !== i) m.hold.both = true; if (!m.hold) { m.hold = { who: i, at: Date.now() }; } if (m.state === 'run') { m.state = 'hold'; this.live.delete(r); } r.seats[1 - i]?.c.json({ t: 'hold', who: i, why, left: GRACE }); }
  /** the missing player is back: send them everything, restart once both are ready */
  rejoin(r, i) { const m = r.match, s = r.seats[i]; if (!m) { r.sync(); return; } s.c.json({ t: 'start', you: i, cfg: m.cfg, skins: m.skins, arena: r.arena, names: r.seats.map((q) => q?.c.name || 'Warrior'), resume: 1 }); r.seats[1 - i]?.c.json({ t: 'hold', who: i, why: 'loading', left: GRACE }); }
  away(r, i, on) { const m = r.match; if (!m || !m.M) return; if (on) this.hold(r, i, 'away'); else { r.seats[i].loaded = true; if (r.seats.every((x) => x?.loaded && x.c.open)) this.go(r); } }
  watch(r, n) { const m = r.match; if (!m) return; if (m.state === 'loading' && n - m.since > LOAD_LIMIT) { const L = r.seats.findIndex((s) => !s?.loaded); this.finish(r, L < 0 ? 0 : 1 - L, 'timeout'); return; } if (m.hold && n - m.hold.at > GRACE + (r.seats[m.hold.who]?.c.open ? 15e3 : 0)) { const g = m.hold.who, s = r.seats[g]; if (s && !s.c.open) this.rooms.leave(s.c, 'disconnected'); else this.finish(r, 1 - g, 'disconnect'); } }
  vote(r, i, v) { r.votes[i] = v; r.touch(); r.seats[1 - i]?.c.json({ t: 'vote', v }); if (r.votes[0] === 'rematch' && r.votes[1] === 'rematch' && r.count === 2 && r.seats.every((s) => s.c.open)) this.begin(r); }
}
export { GRACE };
