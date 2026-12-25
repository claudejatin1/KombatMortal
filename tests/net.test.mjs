// End-to-end multiplayer tests: a real server, two real WebSocket clients and a simulated bad network between them.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { start } from '../backend/server.js';
import { RollbackClient, PROTOCOL, packInput, unpack, B } from '../frontend/game/NetCore.js';
import { AIController } from '../frontend/game/AIController.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** stands in for a browser. lag/jitter are one-way milliseconds. The bot only presses buttons for this test. */
class Client {
  constructor(port, name, { lag = 0, jitter = 0, seed = 1, level = 'hard' } = {}) { Object.assign(this, { port, name, lag, jitter, log: [], room: null, token: null, core: null, ended: null, outT: 0, inT: 0, holds: 0, starts: 0 }); this.ai = new AIController(level, seed); this.events = []; }
  delay(dir, f) { const now = performance.now(), at = Math.max(now + this.lag + Math.random() * this.jitter, this[dir]); this[dir] = at; setTimeout(f, Math.max(0, at - now)); }
  connect() { return new Promise((ok, no) => { const ws = this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`); ws.binaryType = 'arraybuffer'; ws.on('open', () => this.send({ t: 'hello', v: PROTOCOL, name: this.name, token: this.token })); ws.on('error', no); ws.on('message', (d, bin) => this.delay('inT', () => { if (ws !== this.ws) return; bin ? this.binary(d) : this.json(JSON.parse(typeof d === 'string' ? d : Buffer.from(d).toString()), ok); })); }); }
  send(o) { this.delay('outT', () => { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }); }
  sendBin(b) { this.delay('outT', () => { if (this.ws.readyState === 1) this.ws.send(b); }); }
  json(m, ok) { this.log.push(m); if (m.t === 'welcome') { this.token = m.token; ok?.(m); } if (m.t === 'room') this.room = m; if (m.t === 'start') { this.starts++; this.you = m.you; if (!this.core || !m.resume) this.core = new RollbackClient(m.cfg, m.you, (k, v) => this.sendBin(packInput(k, v))); this.send({ t: 'loaded' }); } if (m.t === 'go') { this.core.reset(m.tick, m.snap); const lead = m.delay - this.lag * 2 - this.jitter - 60; clearInterval(this.iv); setTimeout(() => { let last = performance.now(); clearInterval(this.iv); this.iv = setInterval(() => { const n = performance.now(); this.core.update((n - last) / 1000, () => this.ai.update(this.core.M, this.you), (e) => this.events.push(e)); last = n; }, 15); }, Math.max(0, lead)); } if (m.t === 'hold') { this.holds++; clearInterval(this.iv); } if (m.t === 'end') { this.ended = m; clearInterval(this.iv); } }
  binary(d) { const m = unpack(d); if (!this.core) return; if (m.t === B.CONFIRM) this.core.onInputs(m.first, m.list, m.ahead); else if (m.t === B.SNAP) this.core.onSnapshot(m.tick, m.a); }
  async until(f, ms = 5000, what = 'condition') { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`${this.name}: timed out waiting for ${what}`); await wait(10); } }
  last(t) { return this.log.filter((m) => m.t === t).pop(); }
  close() { clearInterval(this.iv); this.ws?.terminate(); }
}
async function pair(opts = [{}, {}], rounds = 1) { const S = await start({ port: 0, quiet: true, host: '127.0.0.1' }); const a = new Client(S.port, 'Asha', { seed: 11, ...opts[0] }), b = new Client(S.port, 'Kai', { seed: 22, ...opts[1] }); await Promise.all([a.connect(), b.connect()]); a.send({ t: 'create', kind: 'private' }); await a.until(() => a.room, 4000, 'room'); b.send({ t: 'join', code: a.room.code }); await b.until(() => b.room?.seats[1], 4000, 'seat'); a.send({ t: 'edit', fighter: 'masaru', rounds, arena: 'volcano' }); b.send({ t: 'edit', fighter: 'oyara' }); await wait(400); return { S, a, b, end: () => { a.close(); b.close(); S.close(); } }; }
const ready = (a, b) => { a.send({ t: 'edit', ready: true }); b.send({ t: 'edit', ready: true }); };

test('lobby: codes, names, full room, wrong code, quick match, public list', async () => {
  const { S, a, b, end } = await pair(); try {
    assert.match(a.room.code, /^[A-Z2-9]{5}$/); assert.deepEqual(a.room.seats.map((s) => s.name), ['Asha', 'Kai']); assert.equal(b.room.you, 1); assert.equal(b.room.arena, 'volcano'); b.send({ t: 'edit', arena: 'temple' }); await wait(80); assert.equal(b.room.arena, 'volcano', 'only the host picks the arena');
    const c = new Client(S.port, 'Third'); await c.connect(); c.send({ t: 'join', code: a.room.code }); await c.until(() => c.last('err')); assert.equal(c.last('err').code, 'full'); c.send({ t: 'join', code: 'ZZZZZ' }); await c.until(() => c.last('err').code === 'missing');
    const d = new Client(S.port, 'Fourth'); await d.connect(); c.send({ t: 'quick' }); await c.until(() => c.last('queued')); d.send({ t: 'quick' }); await d.until(() => d.room?.seats[1] && d.room.seats[0]); assert.equal(d.room.kind, 'quick'); d.send({ t: 'leave' }); await c.until(() => !c.room.seats[1], 3000, 'opponent leaving'); c.send({ t: 'create', kind: 'public' }); await wait(80); d.send({ t: 'list' }); await d.until(() => d.last('rooms')?.rooms.length === 1); assert.equal(d.last('rooms').rooms[0].name, 'Third'); c.close(); d.close();
  } finally { end(); }
});

test('a full fight over a laggy network stays in agreement on both sides', { timeout: 200000 }, async () => {
  const { a, b, end } = await pair([{ lag: 35, jitter: 20 }, { lag: 80, jitter: 45 }]); try {
    ready(a, b); await a.until(() => a.last('go'), 8000, 'start'); await Promise.all([a.until(() => a.ended, 170000, 'the end'), b.until(() => b.ended, 170000, 'the end')]);
    assert.equal(a.ended.winner, b.ended.winner); assert.ok([0, 1].includes(a.ended.winner)); assert.deepEqual(a.ended.stats, b.ended.stats); assert.equal(a.core.stats.desyncs, 0, 'client A never disagreed with the server'); assert.equal(b.core.stats.desyncs, 0, 'client B never disagreed with the server');
    for (const c of [a, b]) { assert.equal(c.core.C.winner, c.ended.winner); assert.ok(c.core.stats.maxDepth < 32); assert.ok(c.events.some((e) => e.t === 'hit')); assert.equal(c.events.filter((e) => e.t === 'over').length, 1, 'the result is announced exactly once'); assert.equal(c.events.filter((e) => e.t === 'fight').length, 1); }
    console.log('   lag 35-55 / 80-125 ms one way:', JSON.stringify({ a: a.core.stats, b: b.core.stats }));
    a.send({ t: 'vote', v: 'rematch' }); b.send({ t: 'vote', v: 'rematch' }); await a.until(() => a.starts === 2, 5000, 'rematch');
  } finally { end(); }
});

test('a dropped player can come back and the fight continues from the same moment', { timeout: 60000 }, async () => {
  const { a, b, end } = await pair([{ lag: 20 }, { lag: 30 }]); try {
    ready(a, b); await a.until(() => a.core?.ct > 420, 20000, 'some fighting'); const hp = b.core.C.p.map((p) => p.hp); b.ws.terminate(); clearInterval(b.iv); await a.until(() => a.holds === 1, 4000, 'the hold notice'); assert.equal(a.last('hold').who, 1); await wait(900); const at = a.core.ct; await b.connect(); await b.until(() => b.log.filter((m) => m.t === 'go').length === 2, 6000, 'resume'); const go = b.last('go'); assert.ok(go.snap && go.tick >= at - 2, 'resumes from the server’s saved state'); await a.until(() => a.core.ct > go.tick + 120, 8000, 'the fight to go on'); assert.equal(a.core.stats.desyncs + b.core.stats.desyncs, 0); assert.ok(hp.length === 2);
    b.send({ t: 'forfeit' }); await a.until(() => a.ended, 4000, 'forfeit'); assert.equal(a.ended.winner, 0); assert.equal(a.ended.why, 'forfeit');
  } finally { end(); }
});

test('switching apps pauses the fight for both, returning resumes it', { timeout: 40000 }, async () => {
  const { a, b, end } = await pair(); try { ready(a, b); await a.until(() => a.core?.ct > 60, 9000, 'start'); a.send({ t: 'away', on: true }); await b.until(() => b.holds === 1, 3000, 'hold'); assert.equal(b.last('hold').why, 'away'); a.send({ t: 'away', on: false }); await b.until(() => b.log.filter((m) => m.t === 'go').length === 2, 3000, 'resume'); } finally { end(); }
});

test('rooms expire, abandoned fights are awarded, bad input is ignored', { timeout: 40000 }, async () => {
  const { S, a, b, end } = await pair(); try {
    ready(a, b); await a.until(() => a.core?.ct > 30, 9000, 'start'); a.ws.send('not json'); a.ws.send(Buffer.from([1, 2])); a.ws.send(JSON.stringify({ t: 'edit', fighter: 'nobody', ready: 1 })); a.ws.send(packInput(4e9, 65535)); await wait(100); assert.equal(a.ws.readyState, 1); const r = [...S.mp.rooms.rooms.values()][0]; b.ws.terminate(); await a.until(() => a.holds === 1); r.match.hold.at -= 60e3; await a.until(() => a.ended, 4000, 'award'); assert.equal(a.ended.winner, 0); await wait(200); r.touched -= 11 * 60e3; await a.until(() => a.last('expired'), 4000, 'expiry'); assert.equal(S.mp.rooms.rooms.size, 0);
    const old = new WebSocket(`ws://127.0.0.1:${S.port}/ws`); const msg = await new Promise((ok) => { old.on('open', () => old.send(JSON.stringify({ t: 'hello', v: 0 }))); old.on('message', (d) => ok(JSON.parse(d.toString()))); }); assert.equal(msg.code, 'version');
  } finally { end(); }
});

test('the server delivers the game files, compressed and cached, and nothing outside them', async () => {
  const S = await start({ port: 0, quiet: true, host: '127.0.0.1' }); try { const u = `http://127.0.0.1:${S.port}`; const r = await fetch(u + '/'); assert.equal(r.status, 200); assert.match(await r.text(), /DREADOATH/); const j = await fetch(u + '/main.js', { headers: { 'accept-encoding': 'gzip' } }); assert.equal(j.headers.get('content-encoding'), 'gzip'); assert.match(j.headers.get('content-type'), /javascript/); const n = await fetch(u + '/main.js', { headers: { 'if-none-match': j.headers.get('etag') } }); assert.equal(n.status, 304); assert.equal((await fetch(u + '/..%2fpackage.json')).status >= 400, true); assert.equal((await fetch(u + '/healthz').then((x) => x.json())).ok, true); } finally { S.close(); }
});
