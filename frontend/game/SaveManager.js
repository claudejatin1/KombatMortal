// Local save data (localStorage with an in-memory fallback for private browsing).
const PRE = 'dreadoath.'; const mem = new Map();
const VERSION = 2;
export const NEW_GAME = () => ({ v: VERSION, chapter: 0, step: 0, done: [], fighters: ['masaru', 'bodhan', 'veska', 'rhakor', 'durgan', 'oyara'], arenas: ['temple', 'crucible', 'volcano', 'fortress', 'undercity'], abilities: [], ending: null, endings: [], difficulty: 'normal', skins: ['default'], xp: {}, stats: { wins: 0, losses: 0, bestCombo: 0, perfects: 0, finishers: 0, onlineWins: 0, onlineLosses: 0, playMs: 0 }, arcade: {}, survival: { best: 0 }, seen: {} });
export class SaveManager {
  static read(k) { try { const s = localStorage.getItem(PRE + k); return s ? JSON.parse(s) : mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } }
  static write(k, v) { mem.set(k, v); try { localStorage.setItem(PRE + k, JSON.stringify(v)); return true; } catch { return false; } }
  static remove(k) { mem.delete(k); try { localStorage.removeItem(PRE + k); } catch { /* ignore */ } }
  constructor() { const d = SaveManager.read('profile'), n = NEW_GAME(); this.d = d ? { ...n, ...d, stats: { ...n.stats, ...d.stats }, survival: { ...n.survival, ...d.survival } } : n; for (const k of ['fighters', 'arenas', 'skins']) this.d[k] = [...new Set([...n[k], ...this.d[k]])]; }
  save() { return SaveManager.write('profile', this.d); }
  unlock(kind, id) { const a = this.d[kind]; if (!a || a.includes(id)) return false; a.push(id); this.save(); return true; }
  has(kind, id) { return this.d[kind]?.includes(id); }
  // mastery: every fight earns experience for the fighter you used
  addXp(id, n) { const x = (this.d.xp[id] || 0) + Math.round(n), before = SaveManager.level(this.d.xp[id] || 0), after = SaveManager.level(x); this.d.xp[id] = x; const got = []; for (let l = before + 1; l <= after; l++) { const r = SaveManager.reward(l); if (r) { this.unlock('skins', `${id}:${r}`); got.push({ level: l, skin: r }); } } this.save(); return { before, after, x, got }; }
  static level(x) { let l = 1; while (x >= SaveManager.need(l + 1) && l < 30) l++; return l; }
  static need(l) { return Math.round(180 * (l - 1) * (1 + (l - 1) * 0.18)); }
  static reward(l) { return { 2: 'ash', 4: 'blood', 6: 'jade', 9: 'royal', 12: 'void', 16: 'gold' }[l] || null; }
  skinsFor(id) { return ['default', ...this.d.skins.filter((s) => s.startsWith(id + ':')).map((s) => s.split(':')[1])]; }
  resetStory() { const n = NEW_GAME(); Object.assign(this.d, { chapter: 0, step: 0, done: [], abilities: [], ending: null }); this.d.difficulty = this.d.difficulty || n.difficulty; this.save(); }
  wipe() { this.d = NEW_GAME(); this.save(); }
}
