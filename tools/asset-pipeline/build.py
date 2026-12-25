"""Builds every fighter: python3 build.py [name ...]   (writes frontend/assets/characters/<id>.*)"""
import sys, os, json, struct, subprocess, time, importlib
import numpy as np
import mh
from export import Mesh, write
from kit import Kit, nrm
OUT = os.environ.get('CHAR_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/assets/characters'))
def lods(m, ratios=(.5, .24)):
    a = '/tmp/lod_in.bin'; b = '/tmp/lod_out.bin'; t = m.tri.astype('<u4').ravel(); open(a, 'wb').write(struct.pack('<II', len(m.pos), len(t)) + m.pos.astype('<f4').tobytes() + t.tobytes()); subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lod.mjs'), a, b, *map(str, ratios)], check=True); d = open(b, 'rb').read(); n = struct.unpack_from('<I', d)[0]; L = struct.unpack_from(f'<{n}I', d, 4); o = 4 + 4 * n; r = []
    for l in L: r.append(np.frombuffer(d, '<u4', l, o).reshape(-1, 3)); o += 4 * l
    return r
def finalize(K, hair, name, meta, sk):
    H = K.H; gear = Mesh.merge(K.parts); hm = hair.merged() if hair else None; occ = [(m.pos, m.tri) for m in list(sk.values()) + [gear]]; o = 0; T = []
    for v, t in occ: T.append(t + o); o += len(v)
    b = mh.BVH(np.concatenate([v for v, _ in occ]), np.concatenate(T)); s = H.height / 1.85
    for m in sk.values(): m.col[:, 3] = b.ao(m.pos, m.nor, 72, .32 * s, .0025 * s)
    gear.col[:, 3] = np.clip(b.ao(gear.pos, gear.nor, 56, .26 * s, .004 * s) * 1.06, .12, 1)
    if hm is not None: a = b.ao(hm.pos, hm.nor, 40, .2 * s, .006 * s); hm.col[:, 3] = np.clip(.35 + .75 * a, 0, 1)
    return gear, hm
def export(K, sk, gear, hm, name, meta, hair=None):
    H = K.H; r = mh.rig()[1]; bones = [dict(n=n, p=-1 if n == 'Root' else H.names.index(r[n]['parent']), h=[round(float(x), 5) for x in H.J[n][0]]) for n in H.names]; idx = {b['n']: i for i, b in enumerate(bones)}
    for x in K.bones: idx[x['n']] = len(bones); bones.append(dict(n=x['n'], p=idx[x['p']], h=[round(v, 5) for v in x['h']]))
    ms = [('head', 'skin', sk['head'], lods(sk['head'], (.55, .3)))]
    if 'body' in sk: ms.append(('body', 'skin', sk['body'], lods(sk['body'], (.55, .3))))
    ms += [('eyes', 'eye', H.eyes(), []), ('gear', 'gear', gear, lods(gear, (.5, .26)))]
    if hm is not None: ms.append(('hair', 'hair', hm, hair.lods() if hair else []))
    for n, _, m, _ in ms:
        if n == 'eyes': m.col[:, 3] = .82
    pal = {sd: hand_frame(H, sd) for sd in 'lr'}; meta = dict(name=name, height=round(float(H.height), 4), dyn=K.dyn, weapons=K.weapons, grip={k: dict(o=v[0].round(5).tolist(), y=v[1].round(5).tolist(), x=v[2].round(5).tolist()) for k, v in pal.items()}, **meta)
    n = write(f'{OUT}/{name}.bin', ms, bones, meta); return dict(bytes=n, tris={a: len(m.tri) for a, _, m, _ in ms}, verts=sum(len(m.pos) for _, _, m, _ in ms), bones=len(bones), lod=[len(x) for x in ms[-2 if hm is not None else -1][3]])
def hand_frame(H, sd):
    """grip origin, handle axis (towards the thumb) and knuckle direction in the rest pose"""
    a, b = H.head(f'index_01_{sd}'), H.head(f'pinky_01_{sd}'); w = H.head(f'hand_{sd}'); m = H.head(f'middle_01_{sd}'); y = nrm(a - b); f = nrm(m - w); f = nrm(f - (f @ y) * y); palm = np.cross(y, f) * (1 if sd == 'l' else -1); t = H.head(f'middle_02_{sd}') - m; palm = palm if (H.head(f'middle_03_{sd}') - m) @ palm > 0 else -palm; o = w + (m - w) * .86 + palm * .026 * H.height / 1.85; return o, y, f, palm
if __name__ == '__main__':
    import fighters; os.makedirs(OUT, exist_ok=True); names = sys.argv[1:] or list(fighters.ALL)
    for n in names: t = time.time(); r = fighters.ALL[n](); print(n, r, round(time.time() - t, 1), 's', flush=True)
