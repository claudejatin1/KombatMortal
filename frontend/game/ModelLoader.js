// Loads the compact "DAM1" fighter models produced by tools/asset-pipeline.
import * as THREE from '../vendor/three.module.min.js';

const cache = new Map();

export async function fetchModel(url) {
  if (!cache.has(url)) {
    cache.set(url, (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Model ${url} failed to load (${res.status})`);
      return parseModel(await res.arrayBuffer());
    })().catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}

export function forgetModel(url) {
  const p = cache.get(url);
  cache.delete(url);
  p?.then((m) => m.meshes.forEach((x) => x.geometry.dispose())).catch(() => {});
}

export function parseModel(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x44414d31) throw new Error('Not a DAM1 model');
  const jl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl)));
  const base = 8 + jl;
  const meshes = head.meshes.map((e) => {
    const n = e.n, g = new THREE.BufferGeometry();
    const q = new Uint16Array(buf, base + e.pos, n * 4), pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = e.lo[k] + (q[i * 4 + k] / 65535) * e.sc[k];
    const uq = new Uint16Array(buf, base + e.uv, n * 2), uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = e.ulo[0] + (uq[i * 2] / 65535) * e.us[0]; uv[i * 2 + 1] = e.ulo[1] + (uq[i * 2 + 1] / 65535) * e.us[1]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf.slice(base + e.nor, base + e.nor + n * 4)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf.slice(base + e.joi, base + e.joi + n * 4)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf.slice(base + e.wei, base + e.wei + n * 4)), 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(buf.slice(base + e.col, base + e.col + n * 4)), 4, true));
    g.setAttribute('gear', new THREE.BufferAttribute(new Uint8Array(buf.slice(base + e.prp, base + e.prp + n * 4)), 4, false));
    const lods = e.lods.map(([o, c, b]) => new THREE.BufferAttribute(b === 4 ? new Uint32Array(buf.slice(base + o, base + o + c * 4)) : new Uint16Array(buf.slice(base + o, base + o + c * 2)), 1));
    g.setIndex(lods[0]);
    const names = Object.keys(e.morphs || {});
    if (names.length) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = names.map((k) => {
        const [oi, od, c, s] = e.morphs[k], ix = new Uint16Array(buf, base + oi, c), d = new Int16Array(buf, base + od, c * 3), a = new Float32Array(n * 3);
        for (let i = 0; i < c; i++) for (let j = 0; j < 3; j++) a[ix[i] * 3 + j] = (d[i * 3 + j] / 32767) * s;
        const at = new THREE.BufferAttribute(a, 3); at.name = k; return at;
      });
    }
    g.computeBoundingSphere();
    return { name: e.name, mat: e.mat, geometry: g, lods, morphs: names };
  });
  return { bones: head.bones, meshes, meta: head.meta };
}

// Bones are exported with identity rest rotation, so a bone's rotation *is* its rotation away from the bind pose.
export function buildSkeleton(bones) {
  const list = bones.map((b) => { const x = new THREE.Bone(); x.name = b.n; return x; });
  bones.forEach((b, i) => {
    const p = b.p < 0 ? [0, 0, 0] : bones[b.p].h;
    list[i].position.set(b.h[0] - p[0], b.h[1] - p[1], b.h[2] - p[2]);
    if (b.p >= 0) list[b.p].add(list[i]);
  });
  const inv = bones.map((b) => new THREE.Matrix4().makeTranslation(-b.h[0], -b.h[1], -b.h[2]));
  return { root: list[0], skeleton: new THREE.Skeleton(list, inv), byName: Object.fromEntries(list.map((x) => [x.name, x])) };
}
