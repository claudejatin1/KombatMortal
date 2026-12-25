// Developer tool: renders fighters in neutral lighting. Also used headlessly to produce contact sheets.
import * as THREE from '../../frontend/vendor/three.module.min.js';
import { parseModel, buildSkeleton } from '../../frontend/game/ModelLoader.js';
import * as M from '../../frontend/game/Materials.js';
import { Rig, pose, sample } from '../../frontend/game/AnimationManager.js';
const canvas = document.getElementById('c');
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x14161a);
export const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
function env() {
  const s = new THREE.Scene(), g = new THREE.BoxGeometry(), add = (c, i, p, sc) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(...p); m.scale.set(...sc); s.add(m); };
  const room = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x0b0d11, side: THREE.BackSide })); room.scale.set(20, 12, 20); s.add(room);
  add('#ffffff', 9, [0, 5.8, 2], [6, .1, 4]); add('#bcd2ff', 6, [-9.5, 2, -3], [.1, 5, 6]); add('#ffd9b0', 4, [9.5, 1, 4], [.1, 5, 5]); add('#9fb4d8', 3, [0, 1, -9.8], [10, 4, .1]); add('#443a30', 1, [0, -5.9, 0], [20, .1, 20]);
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture; return t;
}
scene.environment = env(); scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight('#fff1e0', 2.6); key.position.set(3, 5, 4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.6, bottom: -1.2, near: 1, far: 12 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 2.5; scene.add(key, key.target); key.target.position.set(0, 1, 0);
const rim = new THREE.DirectionalLight('#8fb4ff', 2.6); rim.position.set(-3, 3, -5); scene.add(rim); const rim2 = new THREE.DirectionalLight('#ff9a5a', 1.2); rim2.position.set(4, 1.5, -4); scene.add(rim2);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: .55 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const S = window.S = { THREE, scene, cam, r, M, models: [] };
S.clear = () => { S.models.forEach((g) => scene.remove(g.group)); S.models = []; };
const texL = new THREE.TextureLoader(); const tex = async (u, srgb) => (u ? M.loadTexture(u, { srgb, anisotropy: 8 }) : null);
S.raw = async (url, o = {}) => {
  const d = parseModel(await (await fetch(url)).arrayBuffer()); const g = new THREE.Group(); const u = M.fighterUniforms(o.glow || '#66aaff'); const { root, skeleton, byName } = buildSkeleton(d.bones); g.add(root);
  const mats = { skin: M.skinMaterial({ map: await tex(o.skin, true), normalMap: await tex(o.normal) }, u), eye: M.eyeMaterial(await tex(o.eye, true) || new THREE.DataTexture(new Uint8Array([240, 240, 240, 255]), 1, 1), u) };
  if (S.lib) mats.gear = M.gearMaterial(S.lib, u); if (S.hairMap) mats.hair = M.hairMaterial(S.hairMap, u);
  for (const m of d.meshes) { const s = new THREE.SkinnedMesh(m.geometry, mats[m.mat] || mats.skin); s.bind(skeleton, new THREE.Matrix4()); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; if (m.morphs.length) { s.morphTargetInfluences = m.morphs.map(() => 0); s.userData.morphs = m.morphs; } g.add(s); }
  scene.add(g); const e = { group: g, bones: byName, u, data: d, mats }; S.models.push(e); return e;
};
const C = '../../frontend/assets/characters/', TX = '../../frontend/assets/textures/';
S.init = async (size = 512) => { S.lib = await M.loadGearLibrary(TX, size, 8); S.hairMap = await M.loadTexture(TX + 'hair.webp', { srgb: false, anisotropy: 8 }); };
S.fighter = async (id, o = {}) => { if (!S.lib) await S.init(); return S.raw(C + id + '.bin', { skin: C + id + '_skin.webp', normal: C + id + '_normal.jpg', eye: C + id + '_eye.webp', ...o }); };
S.view = (o) => { const { az = 60, el = 5, dist = 5, at = [0, 1, 0], fov = 28 } = o, a = az * Math.PI / 180, e = el * Math.PI / 180; cam.fov = fov; cam.position.set(at[0] + dist * Math.cos(e) * Math.cos(a), at[1] + dist * Math.sin(e), at[2] + dist * Math.cos(e) * Math.sin(a)); cam.lookAt(...at); cam.updateProjectionMatrix(); };
S.sheet = async (shots, w, h, cols) => { r.setPixelRatio(1); r.setSize(w, h); cam.aspect = w / h; const o = document.createElement('canvas'); o.width = w * cols; o.height = h * Math.ceil(shots.length / cols); const x = o.getContext('2d'); let i = 0; for (const s of shots) { if (s.fn) await s.fn(S); S.view(s); r.render(scene, cam); x.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h); i++; } return o.toDataURL('image/jpeg', .9); };
S.rig = (e) => { if (!e.rig) { const dyn = new Set(e.data.meta.dyn.flatMap((d) => d.chains.flatMap((c) => c.b))); e.rig = new Rig(e.data.bones.map((b) => ({ ...b, d: dyn.has(b.n) })), e.data.meta); } return e.rig; };
S.apply = (e, q) => { const r = S.rig(e).solve(q); e.data.bones.forEach((b, i) => { if (!r.b[i].d) e.bones[b.n].quaternion.fromArray(r.L[i]); }); e.bones.pelvis.position.fromArray(r.pelvisPos); e.bones.Root.position.fromArray(r.P[0]); };
S.pose = pose; S.sample = sample; S.ready = true;
