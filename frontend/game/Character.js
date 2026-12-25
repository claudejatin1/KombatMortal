// A visible fighter: model, materials, skeleton, cloth, status effects and weapon trails.
import * as THREE from '../vendor/three.module.min.js';
import { fetchModel, buildSkeleton } from './ModelLoader.js';
import * as Mat from './Materials.js';
import { Rig, Animator, IX } from './AnimationManager.js';
import { ClothSim } from './ClothSim.js';
import { clipsFor, victimClip, AIRUP, AIRDN } from './data/anims.js';
import { IDLE } from './data/stances.js';
import { ROSTER } from './data/fighters.js';

const CH = new URL('../assets/characters/', import.meta.url).href;
const texCache = new Map();
export const SKINS = { // alternate outfits: [gear tint multiplier, glow colour, name]
  default: { name: 'Original', tint: [1, 1, 1], glow: null }, ash: { name: 'Ashen', tint: [.62, .62, .66], glow: '#ff9a4a', sat: .25, hair: [.95, .92, .9, .2] }, royal: { name: 'Royal', tint: [.75, .62, 1.25], glow: '#d08aff', sat: 1.0 }, blood: { name: 'Bloodsworn', tint: [1.5, .55, .5], glow: '#ff2a2a', sat: .8 }, jade: { name: 'Jade', tint: [.6, 1.2, .82], glow: '#4affb0', sat: .9 }, void: { name: 'Void', tint: [.32, .34, .42], glow: '#7a5cff', sat: .4, hair: [.34, .32, .46, .25] }, gold: { name: 'Gilded', tint: [1.6, 1.25, .62], glow: '#ffd25a', sat: .9 },
};

export const NPC = { // story-only looks, never offered to players: hair and body are [r, g, b, saturation]
  hollow: { name: 'Hollow', tint: [.32, .34, .42], sat: .4, glow: '#7a5cff', hair: [.55, .57, .68, .05], body: [.62, .70, .86, .28] }, veil: { name: 'Veil', tint: [.52, .46, .70], sat: .35, glow: '#b07aff', hair: [.30, .28, .38, .2], body: [.92, .90, 1, .8] }, warden: { name: 'Warden', tint: [.95, .66, .46], sat: .5, glow: '#ff8a4a', hair: [.22, .20, .20, .2], body: [.74, .66, .62, .8] }, guard: { name: 'Guard', tint: [.66, .82, 1.1], sat: .3, glow: '#9adfff', hair: [2.6, 2.8, 3.2, .0], body: [.80, .92, 1.08, .5] },
};
export const lookOf = (k) => SKINS[k] || NPC[k] || SKINS.default;

export class Character {
  /** @param q quality object: { lod, texSize, cloth, morphs, detail } */
  static async load(id, lib, hair, q, o = {}) {
    const d = await fetchModel(`${CH}${id}.bin`), sz = q.texSize || 2048; const key = `${id}@${sz}`;
    if (!texCache.has(key)) texCache.set(key, Promise.all([Mat.loadTexture(`${CH}${id}_skin.webp`, { srgb: true, anisotropy: q.aniso || 4, maxSize: sz }), Mat.loadTexture(`${CH}${id}_normal.jpg`, { anisotropy: 2, maxSize: Math.min(1024, sz) }), Mat.loadTexture(`${CH}${id}_eye.webp`, { srgb: true })]).catch((e) => { texCache.delete(key); throw e; }));
    const [skin, normal, eye] = await texCache.get(key); return new Character(id, d, { lib, hair, skin, normal, eye }, q, o);
  }
  static dropTextures(keep = []) { for (const [k, p] of texCache) if (!keep.some((id) => k.startsWith(id + '@'))) { texCache.delete(k); p.then((a) => a.forEach((t) => t.dispose())).catch(() => {}); } }
  constructor(id, d, tex, q, o) {
    this.id = id; this.def = ROSTER[id]; this.data = d; this.meta = d.meta; this.group = new THREE.Group(); this.skinId = o.skin || 'default'; const sk = lookOf(this.skinId); this.glow = new THREE.Color(sk.glow || this.def.glow); this.u = Mat.fighterUniforms(this.glow); this.uGearTint = { value: new THREE.Vector4(...sk.tint, sk.sat ?? 1) }; if (sk.hair) this.u.uHair.value.set(...sk.hair); if (sk.body) this.u.uBody.value.set(...sk.body);
    const { root, skeleton, byName } = buildSkeleton(d.bones); this.skeleton = skeleton; this.bones = skeleton.bones; this.byName = byName; this.group.add(root); this.root = root;
    const dyn = new Set(d.meta.dyn.flatMap((x) => x.chains.flatMap((c) => c.b))); this.rig = new Rig(d.bones.map((b) => ({ ...b, d: dyn.has(b.n) })), d.meta); this.cloth = new ClothSim(this.rig, d.meta.dyn);
    const full = q.detail !== 0; this.mats = { skin: Mat.skinMaterial({ map: tex.skin, normalMap: q.detail ? tex.normal : null }, this.u, { full }), eye: Mat.eyeMaterial(tex.eye, this.u), gear: Mat.gearMaterial(tex.lib, this.u, { full, tint: this.uGearTint }), hair: Mat.hairMaterial(tex.hair, this.u, { a2c: q.a2c }) }; this.meshes = [];
    for (const m of d.meshes) { const g = m.geometry.clone(); g.setIndex(m.geometry.index); const s = new THREE.SkinnedMesh(g, this.mats[m.mat]); s.bind(skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = m.mat !== 'eye' && (m.mat !== 'hair' || q.lod < 2); s.receiveShadow = true; s.layers.enable(1); s.userData = { lods: m.lods, morphs: m.morphs, mat: m.mat }; if (m.morphs.length) s.morphTargetInfluences = m.morphs.map(() => 0); this.group.add(s); this.meshes.push(s); }
    this.anim = new Animator(id, clipsFor(id), IDLE[id], { victimClip, AIRUP, AIRDN }); this.setQuality(q); this.pos = new THREE.Vector3(); this.face = 1; this.yaw = 0; this.flash = 0; this.fx = { dissolve: 0, freeze: 0, burn: 0, shadow: 0 }; this.shake = 0; this.size = o.size || 1; this.v = new THREE.Vector3(); this.visible = true; this.wet = 0; this.sink = 0;
  }
  setQuality(q) { this.q = q; for (const s of this.meshes) { const L = s.userData.lods, i = Math.min(L.length - 1, s.userData.mat === 'skin' ? Math.max(0, q.lod - 1) + (q.lod > 1 ? 1 : 0) : q.lod); s.geometry.setIndex(L[Math.max(0, Math.min(L.length - 1, i))]); } }
  /** p, foe: simulation states (or null in cutscenes). x,y already interpolated for rendering */
  update(p, foe, alpha, dt, x, y, face, o = {}) {
    const out = this.anim.update(p, foe, alpha, dt), rig = this.rig.solve(out); this.face = face; const sc = this.size; this.x = x; this.y = y;
    if (this.q.cloth !== 0) this.cloth.update(dt, x, y, face, { fast: this.q.cloth < 2, floor: y }); else this.cloth.write();
    const L = rig.L, B = this.bones; for (let i = 0; i < B.length; i++) { const q = L[i]; B[i].quaternion.set(q[0], q[1], q[2], q[3]); } this.byName.pelvis.position.set(rig.pelvisPos[0], rig.pelvisPos[1], rig.pelvisPos[2]); this.root.position.set(rig.P[0][0], rig.P[0][1], rig.P[0][2]);
    let sx = 0; if (p && p.stop > 0 && (p.st === 12 || p.st === 13 || p.st === 11)) sx = Math.sin(performance.now() * .09) * .022; const g = this.group; g.position.set(x + sx, y - this.sink, this.pos.z); g.rotation.y = this.yaw; g.scale.set(face * sc, sc, sc); g.visible = this.visible && !(p && p.hidden && p.f % 2 === 0 && false);
    for (const s of this.meshes) if (s.morphTargetInfluences) s.userData.morphs.forEach((k, i) => { s.morphTargetInfluences[i] = Math.max(0, Math.min(1, out[IX[k]] || 0)); });
    // status uniforms
    this.flash = Math.max(0, this.flash - dt * 9); const f = this.flash * this.flash * .34; this.u.uFlash.value.setRGB(f * (this.fc?.[0] ?? .9), f * (this.fc?.[1] ?? .85), f * (this.fc?.[2] ?? .8)); this.u.uTime.value += dt; const hid = p?.hidden ? 1 : 0, fx = this.fx; fx.shadow += ((hid ? 1 : 0) - fx.shadow) * Math.min(1, dt * 26); const frz = p && p.st === 12 && p.react === 8 ? 1 : 0; fx.freeze += (Math.max(frz, fx.fz || 0) - fx.freeze) * Math.min(1, dt * (frz ? 30 : 8)); fx.burn = Math.max(0, fx.burn - dt * .9); this.u.uFx.value.set(Math.max(fx.dissolve, hid ? .55 : 0), fx.freeze, Math.min(1, fx.burn), Math.max(fx.shadow, fx.sh || 0)); this.u.uGlowPow.value += ((o.glow ?? 1) - this.u.uGlowPow.value) * Math.min(1, dt * 8);
  }
  hit(color) { this.flash = 1; this.fc = color; }
  /** world position of a bone-relative point (weapon tip, fist, foot ...) */
  world(name, off, out = new THREE.Vector3()) { const a = this.rig.point(name, off, [0, 0, 0]); out.set(a[0], a[1], a[2]); const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = this.size, X = out.x * this.face * k, Z = out.z * k; return out.set(this.x + X * c + Z * s, this.y - this.sink + out.y * k, this.pos.z - X * s + Z * c); }
  weapon(side = 'r') { const w = this.meta.weapons['weapon_' + side]; return w ? { tip: this.world('weapon_' + side, w.tip, new THREE.Vector3()), base: this.world('weapon_' + side, w.base, new THREE.Vector3()) } : null; }
  setTint(c, pow) { this.u.uRim.value.set(c); this.u.uRimPow.value = pow; }
  dispose() { this.group.removeFromParent(); for (const s of this.meshes) s.geometry.dispose(); for (const k in this.mats) this.mats[k].dispose(); this.skeleton.dispose(); }
}
