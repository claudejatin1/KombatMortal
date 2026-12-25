// Generates level-of-detail index buffers with meshoptimizer (bundled with three.js, MIT). usage: node lod.mjs in.bin out.bin ratio...
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const { MeshoptSimplifier: M } = await import(pathToFileURL(process.env.MESHOPT || '/home/claude/mrdoob/three.js/examples/jsm/libs/meshopt_simplifier.module.js'));
await M.ready; const b = fs.readFileSync(process.argv[2]), nv = b.readUInt32LE(0), ni = b.readUInt32LE(4), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), pos = new Float32Array(ab, 8, nv * 3), idx = new Uint32Array(ab, 8 + nv * 12, ni), out = [];
for (const r of process.argv.slice(4).map(Number)) { const [t] = M.simplify(idx, pos, 3, Math.floor((ni * r) / 3) * 3, 0.05, []); out.push(t); }
const h = Buffer.alloc(4 + out.length * 4); h.writeUInt32LE(out.length, 0); out.forEach((t, i) => h.writeUInt32LE(t.length, 4 + i * 4)); fs.writeFileSync(process.argv[3], Buffer.concat([h, ...out.map((t) => Buffer.from(new Uint32Array(t).buffer))]));
