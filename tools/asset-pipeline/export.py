"""Writes the compact binary model format ("DAM1") that frontend/game/ModelLoader.js reads.

Layout: 'DAM1' | uint32 json length | json (padded to 4) | binary blob (gzip-friendly, quantised).
"""
import json, struct
import numpy as np

class Mesh:
    """A skinned triangle soup with everything the game shaders need."""
    KEYS = ('pos', 'nor', 'uv', 'joi', 'wei', 'col', 'prp')
    def __init__(s, pos, tri, nor=None, uv=None, joi=None, wei=None, col=None, prp=None):
        n = len(pos); s.pos = np.asarray(pos, float); s.tri = np.asarray(tri, int).reshape(-1, 3)
        s.nor = np.zeros((n, 3)) if nor is None else np.asarray(nor, float)
        s.uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float)
        s.joi = np.zeros((n, 4), int) if joi is None else np.asarray(joi, int)
        s.wei = np.tile([1., 0, 0, 0], (n, 1)) if wei is None else np.asarray(wei, float)
        s.col = np.ones((n, 4)) if col is None else np.asarray(col, float)      # rgb tint (linear), a = baked occlusion
        s.prp = np.tile([0., 0, 1, 0], (n, 1)) if prp is None else np.asarray(prp, float)  # layer, glow, roughness scale, spare
        s.morphs = {}
    def copy(s):
        m = Mesh(s.pos.copy(), s.tri.copy(), s.nor.copy(), s.uv.copy(), s.joi.copy(), s.wei.copy(), s.col.copy(), s.prp.copy()); return m
    def __len__(s): return len(s.pos)
    @staticmethod
    def merge(ms):
        ms = [m for m in ms if m is not None and len(m.tri)]; o = 0; T = []
        for m in ms: T.append(m.tri + o); o += len(m.pos)
        r = Mesh(np.concatenate([m.pos for m in ms]), np.concatenate(T), *[np.concatenate([getattr(m, k) for m in ms]) for k in Mesh.KEYS[1:]])
        return r

def lin(h):
    """#rrggbb -> linear rgb"""
    h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def write(path, meshes, bones, meta):
    """meshes: [(name, material, Mesh, [lod index arrays])]"""
    blob = bytearray(); out = []
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    for name, mat, m, lods in meshes:
        lo, hi = m.pos.min(0), m.pos.max(0); sc = np.maximum(hi - lo, 1e-6)
        q = np.round((m.pos - lo) / sc * 65535).astype('<u2'); e = dict(name=name, mat=mat, n=len(m.pos), lo=[float(x) for x in lo], sc=[float(x) for x in sc])
        e['pos'] = put(np.concatenate([q, np.zeros((len(q), 1), '<u2')], 1))
        nn = m.nor / (np.linalg.norm(m.nor, axis=1, keepdims=True) + 1e-20); e['nor'] = put(np.concatenate([np.round(nn * 127).astype('i1'), np.zeros((len(q), 1), 'i1')], 1))
        ulo, uhi = m.uv.min(0), m.uv.max(0); us = np.maximum(uhi - ulo, 1e-6); e['ulo'] = [float(x) for x in ulo]; e['us'] = [float(x) for x in us]
        e['uv'] = put(np.round((m.uv - ulo) / us * 65535).astype('<u2'))
        w = m.wei / (m.wei.sum(1, keepdims=True) + 1e-12); wq = np.floor(w * 255 + .5).astype(int); wq[np.arange(len(wq)), wq.argmax(1)] += 255 - wq.sum(1)
        e['joi'] = put(m.joi.astype('u1')); e['wei'] = put(np.clip(wq, 0, 255).astype('u1'))
        c = np.clip(m.col, 0, 1).copy(); c[:, :3] = np.sqrt(c[:, :3]); e['col'] = put(np.round(c * 255).astype('u1'))     # tint stored as sqrt for precision in darks
        p = m.prp * [1, 255, 255, 255]; e['prp'] = put(np.clip(np.round(p), 0, 255).astype('u1'))
        e['lods'] = []
        for t in [m.tri] + list(lods):
            t = np.asarray(t).reshape(-1); big = len(m.pos) > 65535; e['lods'].append([put(t.astype('<u4' if big else '<u2')), len(t), 4 if big else 2])
        e['morphs'] = {}
        for k, (i, d) in m.morphs.items():
            s_ = float(np.abs(d).max()) or 1.; e['morphs'][k] = [put(np.asarray(i).astype('<u2')), put(np.round(d / s_ * 32767).astype('<i2')), len(i), s_]
        out.append(e)
    js = json.dumps(dict(bones=bones, meshes=out, meta=meta), separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    open(path, 'wb').write(b'DAM1' + struct.pack('<I', len(js)) + js + bytes(blob)); return 8 + len(js) + len(blob)
