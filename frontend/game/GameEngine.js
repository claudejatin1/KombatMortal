// Owns the 3D stage: loads arenas and fighters, drives the simulation clock and draws every frame.
import * as THREE from '../vendor/three.module.min.js';
import { Renderer } from './Renderer.js';
import { ArenaManager, haloTex } from './ArenaManager.js';
import { CameraController } from './CameraController.js';
import { ParticleSystem } from './ParticleSystem.js';
import { Effects, projTypesOf } from './Effects.js';
import { Character } from './Character.js';
import { forgetModel } from './ModelLoader.js';
import { detectHardware, PerformanceGovernor } from './SettingsManager.js';
import { loadGearLibrary, loadTexture } from './Materials.js';
import { Match, PH } from './CombatSystem.js';
import { DT } from './CharacterController.js';

const TEX = new URL('../assets/textures/', import.meta.url).href, CHARS = new URL('../assets/characters/', import.meta.url).href;
const HEAVY = ['textures', 'shadows', 'particles', 'lighting', 'cloth'];     // these rebuild the stage; the rest only resize buffers

/** Runs a match on this device: story, arcade, local versus, training, survival and AI bouts. */
export class LocalDriver {
  constructor(match, sources) { this.match = match; this.src = sources; this.acc = 0; this.alpha = 0; this.prev = [{ x: 0, y: 0 }, { x: 0, y: 0 }]; this.scale = 1; this.paused = false; this.snap(); }
  snap() { this.match.p.forEach((p, i) => { this.prev[i].x = p.x; this.prev[i].y = p.y; }); }
  update(dt, emit) { if (this.paused) return; this.acc += Math.min(dt, .1) * this.scale; let n = 0; while (this.acc >= DT && n++ < 6) { this.acc -= DT; this.snap(); const M = this.match, a = this.src[0]?.(M, 0) | 0, b = this.src[1]?.(M, 1) | 0; M.step([a, b]); for (const e of M.events) emit(e, M); this.onTick?.(M); } if (n >= 6) this.acc = 0; this.alpha = this.acc / DT; }
  pos(i) { const p = this.match.p[i], q = this.prev[i], k = Math.abs(p.x - q.x) > .8 ? 1 : this.alpha; return [q.x + (p.x - q.x) * k, q.y + (p.y - q.y) * k]; }
}

export class GameEngine {
  constructor(canvas, settings) { this.canvas = canvas; this.settings = settings; this.chars = []; this.actors = []; this.driver = null; this.mode = 'idle'; this.listeners = new Set(); this.audio = null; this.localIdx = [0]; this.pausedRender = false; this.busy = 0; this.time = 0; this.idleT = 0; this.stageKey = ''; }
  get match() { return this.driver?.match || null; }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  async init(progress = () => {}) {
    this.renderer = new Renderer(this.canvas, this.settings); const hw = detectHardware(this.renderer.gl); this.settings.init(hw); this.hw = hw; this.camera = new CameraController(this.settings); this.resize(); this.arenas = new ArenaManager(this.renderer); this.gov = new PerformanceGovernor(this.settings, (d) => this.renderer.setDynamic(d));
    const q = this.quality(); progress(.1, 'Forging armour'); [this.lib, this.hair] = await Promise.all([loadGearLibrary(TEX, q.gear, q.aniso), loadTexture(TEX + 'hair.webp', { anisotropy: q.aniso })]); progress(.5, 'Lighting the braziers');
    this.ps = new ParticleSystem(this.settings.get('particles')); this.fx = new Effects(this, this.ps); await this.fx.init(); this.buildVeil(); this.settings.on((k) => this.changed(k)); addEventListener('resize', () => this.resize()); new ResizeObserver(() => this.resize()).observe(this.canvas); /* phones can drop the graphics context while the page is in the background; lighting baked on the GPU has to be made again */ this.canvas.addEventListener('webglcontextrestored', () => setTimeout(() => this.rebuild(), 150)); progress(1, '');
  }
  quality() { const v = this.settings.v; return { lod: [2, 1, 0, 0][v.lighting], texSize: [512, 1024, 2048, 2048][v.textures], gear: [128, 256, 512, 512][v.textures], arenaTex: [512, 512, 1024, 1024][v.textures], cloth: v.cloth, detail: v.lighting > 0 ? 1 : 0, aniso: [1, 2, 4, 8][v.textures], particles: v.particles, lighting: v.lighting, shadowSize: [0, 1024, 1536, 2048][v.shadows], a2c: v.aa.startsWith('msaa') && v.post > 0 }; }
  resize() { if (!this.renderer) return; const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; if (w < 2 || h < 2) return; this.renderer.apply(); this.camera.cam.aspect = w / h; this.camera.cam.updateProjectionMatrix(); }
  async changed(k) {
    if (['resolution', 'scale', 'aa', 'post', 'reflections', 'preset', 'dynamic', 'shadows'].includes(k)) { if (k === 'dynamic' || k === 'preset' || k === 'resolution' || k === 'scale') { this.gov.dyn = this.renderer.dyn = 1; } this.resize(); }
    if (HEAVY.includes(k) || k === 'preset') { clearTimeout(this.rt); this.rt = setTimeout(() => this.rebuild(), 260); }
  }
  /** graphics settings that touch assets rebuild the stage in place; the running match is untouched */
  async rebuild() {
    if (this.busy) { this.rt = setTimeout(() => this.rebuild(), 300); return; } const q = this.quality(); if (this.lib.size !== q.gear) { const old = this.lib; this.lib = await loadGearLibrary(TEX, q.gear, q.aniso); setTimeout(() => old.dispose(), 2000); }
    if (this.ps.level !== q.particles) { const old = this.ps; this.ps = new ParticleSystem(q.particles); this.fx.ps = this.ps; old.group.removeFromParent(); old.dispose(); }
    if (this.stage) { const s = this.stage; this.stage = null; this.emit({ t: 'rebuild', on: true }); await this.loadStage(s.arena, s.cast, { force: true }); this.emit({ t: 'rebuild', on: false }); }
  }
  buildVeil() { const m = this.veilMat = new THREE.MeshBasicMaterial({ color: '#010104', transparent: true, opacity: 0, depthWrite: false, fog: false }), g = this.veil = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 60, 40, 1, true, Math.PI * .5, Math.PI).scale(14, 1, 7), m), b = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(14, 1, 7), m); m.side = THREE.DoubleSide; a.position.set(0, 25, 5.1); b.position.set(0, .006, 5.1); a.renderOrder = b.renderOrder = 1; g.add(a, b); g.visible = false; this.blobTex = haloTex(); }
  blob() { const m = new THREE.Mesh(this.blobGeo ||= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ alphaMap: this.blobTex, color: '#000', transparent: true, opacity: .8, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.renderOrder = 1; return m; }
  emit(e, M) { for (const f of this.listeners) f(e, M || this.match); }
  haptic(ms, vic, src) { if (!this.settings.get('haptics') || !navigator.vibrate) return; if (vic === undefined || this.localIdx.includes(vic) || this.localIdx.includes(src)) try { navigator.vibrate(Math.round(ms)); } catch { /* unsupported */ } }

  /** cast: [{ id, skin, size }]. The first two entries become the fighters. */
  async loadStage(arena, cast, o = {}) {
    const key = arena + '|' + cast.map((c) => `${c.id}:${c.skin || 'default'}:${c.size || 1}`).join(','); if (!o.force && this.stage?.key === key) { this.resetActors(); return; } this.busy++; const pr = o.progress || (() => {}), token = (this.loadToken = Symbol(key));
    try {
      const q = this.quality(), keep = new Set(cast.map((c) => c.id)); pr(.05); const old = this.actors, load = []; let done = 0; const tick = () => pr(.08 + .72 * ++done / (cast.length + 1));
      const same = !o.force && this.arenas.cur?.id === arena; const A = same ? Promise.resolve(this.arenas.cur).then((a) => (tick(), a)) : this.arenas.load(arena, { texSize: q.arenaTex, aniso: q.aniso, particles: q.particles, lighting: q.lighting, shadowSize: q.shadowSize }).then((a) => (tick(), a)); for (const c of cast) load.push(Character.load(c.id, this.lib, this.hair, q, { skin: c.skin, size: c.size }).then((x) => (tick(), x)));
      const [stage, ...actors] = await Promise.all([A, ...load]); if (token !== this.loadToken) { actors.forEach((a) => a.dispose()); return; }
      this.fx.clear(); this.ps.ghosts.release(); old.forEach((c) => { c.blob?.removeFromParent(); c.blob?.material.dispose(); c.dispose(); }); Character.dropTextures([...keep]); for (const c of old) if (!keep.has(c.id)) forgetModel(`${CHARS}${c.id}.bin`);
      const S = stage.scene; this.actors = actors; this.chars = actors.slice(0, 2); this.stage = { key, arena, cast }; const rt = stage.def.rimTint || ['#8aa4c8', 1]; for (const c of actors) { c.group.traverse((x) => x.layers.enable(1)); c.setTint(rt[0], rt[1]); c.blob = this.blob(); c.h = c.meta.height ? c.meta.height * c.size / 1.80 : c.size; S.add(c.group, c.blob); if (this.settings.get('particles') > 0) S.add(...this.ps.ghosts.bind(c, this.settings.get('particles') > 1 ? 3 : 2)); }
      S.add(this.ps.group, this.fx.g, this.veil); this.renderer.grade(stage.def.grade); this.resetActors(); pr(.84);
      const types = [...new Set(actors.slice(0, 2).flatMap((c) => projTypesOf(c.id)))], undo = this.fx.prewarm(types); this.placeIdle(1 / 60); this.camera.update(.016, null, [], 0); await this.compile(S); undo(); pr(1);
    } finally { this.busy--; }
  }
  async compile(S) { const vis = []; S.traverse((o) => { if (!o.visible && (o.isMesh || o.isPoints)) { vis.push(o); o.visible = true; } }); const cam = this.camera.cam; if (!cam.position.lengthSq()) { cam.position.set(0, 1.1, 6); cam.lookAt(0, 1.1, 0); cam.updateMatrixWorld(); } try { await Promise.race([this.renderer.r.compileAsync(S, cam), new Promise((r) => setTimeout(r, 9000))]); } catch { /* compile lazily */ } for (const o of vis) o.visible = false; if (this.renderer.mirror || true) { try { this.renderer.render(S, cam, 0, { mirror: true }); } catch (e) { console.error(e); } } }
  resetActors() { this.actors.forEach((c, i) => { c.anim.stop(); c.anim.key = ''; c.visible = true; c.sink = 0; c.yaw = 0; c.pos.z = 0; c.x = i === 0 ? -1.5 : i === 1 ? 1.5 : (i % 2 ? 3.2 : -3.2); c.y = 0; c.face = i % 2 ? -1 : 1; c.lookZ = 0; Object.assign(c.fx, { dissolve: 0, freeze: 0, burn: 0, shadow: 0, fz: 0, sh: 0 }); c.u.uFlash.value.setRGB(0, 0, 0); c.flash = 0; c.cloth.ready = false; }); }
  placeIdle(dt) { for (const c of this.actors) c.update(null, null, 1, dt, c.x, c.y || 0, c.face, {}); }

  // ---- matches -----------------------------------------------------------------------------------------------------------
  startMatch(o, sources) { const m = new Match(o); this.driver = new LocalDriver(m, sources); this.mode = 'fight'; this.camera.set(null); this.camera.lastKey = ''; this.fx.clear(); this.resetActors(); return m; }
  attach(driver) { this.driver = driver; this.mode = 'fight'; this.camera.set(null); this.camera.lastKey = ''; this.fx.clear(); this.resetActors(); }
  endMatch() { this.driver = null; this.mode = 'idle'; this.fx.clear(); this.ps.clear(); this.resetActors(); }
  dispatch = (e, M) => { this.fx.on(e, M); this.audio?.event(e, M, this); this.emit(e, M); };

  // ---- frame ---------------------------------------------------------------------------------------------------------------
  frame(dt, now) {
    this.time += dt; const a = this.arenas?.cur; if (this.pre) this.pre(dt); if (!a || !this.stage || this.busy) { if (a && this.stage && this.busy) this.gov.frame(dt, false); return; } const D = this.driver, M = D?.match || null; let vis = this.freeze ? 0 : dt; if (D) { D.update(dt, this.dispatch); if (D.paused) vis = 0; else if (M.ph === PH.KO && M.pf < 46) vis = dt * .4; }
    if (M) this.chars.forEach((c, i) => { const p = M.p[i], [x, y] = D.pos(i); c.update(p, M.p[1 - i], p.stop > 0 ? 0 : D.alpha, vis, x, y, p.face, { glow: M.ph === PH.FIGHT ? 1 + (p.meter >= 300 ? .8 : 0) + (p.st === 9 && p.move?.special ? .6 : 0) : 1 }); }); else this.chars.forEach((c) => c.update(null, null, 1, vis, c.x, c.y || 0, c.face, {}));
    for (let i = 2; i < this.actors.length; i++) { const c = this.actors[i]; c.update(null, null, 1, vis, c.x, c.y || 0, c.face, {}); }
    for (const c of this.actors) { const pel = c.rig.P[1] || c.rig.P[0], h = Math.max(0, (c.y || 0) - c.sink), k = Math.max(0, 1 - h * .45); c.blob.visible = c.visible && c.sink < .5 && c.fx.dissolve < .6; c.blob.position.set(c.x + pel[0] * c.face * c.size * .6, .008, c.pos.z); c.blob.scale.set(1.75 * c.size * (1.1 - k * .1), 1, 1.0 * c.size); c.blob.material.opacity = .78 * k; }
    this.fx.update(M, vis, D?.alpha || 0); this.camera.update(vis, M, this.chars, D?.alpha || 0); if (M && this.camera.hide && M.cine >= 0) this.chars[1 - M.cine].group.visible = this.chars[1 - M.cine].blob.visible = false; const r = this.renderer.fx; this.veilMat.opacity = Math.min(.86, this.fx.dark); this.veil.visible = this.fx.dark > .01; r.dof = this.camera.dof; r.focus = this.camera.foc; r.range = this.camera.over || M?.cine >= 0 ? .5 : 1.6; r.soft = this.camera.over || M?.cine >= 0 ? 5 : 11; r.desat = M && M.ph === PH.KO && M.pf < 60 ? .55 * Math.min(1, (60 - M.pf) / 30) : Math.max(0, r.desat - dt * 2);
    this.arenas.update(vis, this.camera.x, this.renderer.size.y); if (this.onFrame) this.onFrame(dt, M); if (!this.pausedRender) this.renderer.render(a.scene, this.camera.cam, vis, { mirror: a.def.mirror !== false }); this.gov.frame(dt, this.mode === 'fight' && !D?.paused && !this.busy); void now;
  }
}
