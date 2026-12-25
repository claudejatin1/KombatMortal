"""Loads the CC0 MakeHuman/MPFB anatomy data and builds a posed-neutral human from shape parameters.

Only the CC0 *data* files are read (base mesh, shape targets, rig, weights); none of the MakeHuman
program code is used. Coordinates are converted to the game's space:
    +X = the way the fighter faces, +Y = up, +Z = the fighter's right hand side, metres.
"""
import json, os, gzip, ctypes
import numpy as np
from functools import lru_cache

MH = os.environ.get('MH_DATA', '/home/claude/makehumancommunity/makehuman/makehuman/data')
MPFB = os.environ.get('MPFB_DATA', '/home/claude/makehumancommunity/mpfb2/src/mpfb/data')
LIB = os.environ.get('BVH_SO', '/home/claude/work/bvh.so')
CACHE = os.environ.get('MH_CACHE', '/home/claude/work/cache'); os.makedirs(CACHE, exist_ok=True)

def to_game(v):
    return np.stack([v[..., 2], v[..., 1], -v[..., 0]], -1) * 0.1

@lru_cache(None)
def base():
    V, T, F, FT, G = [], [], [], [], []
    groups, g = [], None
    for line in open(f'{MH}/3dobjs/base.obj'):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): T.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            g = line.split()[1]
            if g not in groups: groups.append(g)
        elif line.startswith('f '):
            p = [q.split('/') for q in line.split()[1:]]
            a = [int(q[0]) - 1 for q in p]; b = [int(q[1]) - 1 for q in p]
            if len(a) == 3: a.append(a[2]); b.append(b[2])
            F.append(a); FT.append(b); G.append(groups.index(g))
    return dict(v=np.array(V), vt=np.array(T), f=np.array(F), ft=np.array(FT), g=np.array(G), groups=groups)

@lru_cache(None)
def target(name):
    c = f'{CACHE}/{name.replace("/", "__")}.npz'
    if os.path.exists(c):
        z = np.load(c); return z['i'], z['d']
    I, D = [], []
    for line in open(f'{MH}/targets/{name}.target'):
        if line.startswith('#') or not line.strip(): continue
        p = line.split(); I.append(int(p[0])); D.append([float(x) for x in p[1:4]])
    I = np.array(I, int); D = np.array(D, float).reshape(-1, 3); np.savez(c, i=I, d=D); return I, D

def tri(v):  # 0..1 -> (min, average, max) blend weights
    mx = max(0.0, v * 2 - 1); mn = max(0.0, 1 - v * 2); return dict(min=mn, average=1 - mx - mn, max=mx)

def shape(p):
    """p: gender, age(0 young..1 old), muscle, weight, height, prop, race{}, cup, firm, mods{target: w}. Returns vertices (MakeHuman space)."""
    v = base()['v'].copy()
    def add(name, w):
        if abs(w) < 1e-4: return
        i, d = target(name); v[i] += d * w
    gs = {'female': 1 - p['gender'], 'male': p['gender']}
    ages = {'young': 1 - p.get('age', 0), 'old': p.get('age', 0)}
    ms, ws = tri(p['muscle']), tri(p['weight']); h = p.get('height', .5); pr = p.get('prop', .5)
    race = p.get('race', {'caucasian': 1.0}); tot = sum(race.values())
    for g, gw in gs.items():
        for a, aw in ages.items():
            if gw * aw < 1e-4: continue
            for r, rw in race.items(): add(f'macrodetails/{r}-{g}-{a}', gw * aw * rw / tot)
            for m, mw in ms.items():
                for w, ww in ws.items():
                    k = gw * aw * mw * ww
                    if k < 1e-4: continue
                    add(f'macrodetails/universal-{g}-{a}-{m}muscle-{w}weight', k)
                    add(f'macrodetails/height/{g}-{a}-{m}muscle-{w}weight-maxheight', k * max(0, h * 2 - 1))
                    add(f'macrodetails/height/{g}-{a}-{m}muscle-{w}weight-minheight', k * max(0, 1 - h * 2))
                    add(f'macrodetails/proportions/{g}-{a}-{m}muscle-{w}weight-idealproportions', k * max(0, pr * 2 - 1))
                    add(f'macrodetails/proportions/{g}-{a}-{m}muscle-{w}weight-uncommonproportions', k * max(0, 1 - pr * 2))
                    if g == 'female':
                        for c, cw in tri(p.get('cup', .5)).items():
                            for f_, fw in tri(p.get('firm', .7)).items():
                                n = f'breast/female-{a}-{m}muscle-{w}weight-{c}cup-{f_}firmness'
                                if os.path.exists(f'{MH}/targets/{n}.target'): add(n, k * cw * fw)
    for n, w in p.get('mods', {}).items():
        if '/l-' in n: add(n, w); add(n.replace('/l-', '/r-'), w)
        else: add(n, w)
    return v

@lru_cache(None)
def rig():
    r = json.load(open(f'{MPFB}/rigs/standard/rig.game_engine.json'))
    w = json.load(open(f'{MPFB}/rigs/standard/weights.game_engine.json'))['weights']
    names = []
    def visit(n):
        names.append(n)
        for c in sorted(k for k in r if r[k]['parent'] == n): visit(c)
    visit('Root')
    N = len(base()['v']); W = np.zeros((N, len(names)), np.float32)
    for j, n in enumerate(names):
        for i, x in w.get(n, []): W[int(i), j] = x
    return names, r, W

def joints(v):
    """Head/tail position of every bone for a morphed mesh (MakeHuman space)."""
    b = base(); names, r, _ = rig(); cubes = {}
    for gi, g in enumerate(b['groups']):
        if g.startswith('joint-'): cubes[g] = np.unique(b['f'][b['g'] == gi])
    def pos(s):
        if s['strategy'] == 'CUBE': return v[cubes[s['cube_name']]].mean(0)
        if s['strategy'] == 'MEAN': return v[s['vertex_indices']].mean(0)
        if s['strategy'] == 'VERTEX': return v[s['vertex_index']]
        raise ValueError(s)
    return {n: (pos(r[n]['head']), pos(r[n]['tail'])) for n in names}

def normals(v, f):
    n = np.zeros_like(v); a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; fn = np.cross(b - a, c - a)
    for k in range(3): np.add.at(n, f[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20)

def quads_to_tris(f):
    t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); order = np.argsort(np.tile(np.arange(len(f)), 2), kind='stable'); t = t[order]
    return t

class BVH:
    def __init__(s, v, f):
        L = s.L = ctypes.CDLL(LIB); L.bvh_build.restype = ctypes.c_void_p
        s.v = np.ascontiguousarray(v, np.float32); s.f = np.ascontiguousarray(f, np.int32)
        P = ctypes.c_void_p; s.p = L.bvh_build(s.v.ctypes.data_as(P), s.f.ctypes.data_as(P), len(f))
    def ray(s, o, d, tmax=10., far=False):
        o = np.ascontiguousarray(np.broadcast_to(o, np.shape(d)), np.float32); d = np.ascontiguousarray(d, np.float32); n = len(d)
        t = np.zeros(n, np.float32); h = np.zeros(n, np.int32); uv = np.zeros((n, 2), np.float32); P = ctypes.c_void_p
        s.L.bvh_raycast(P(s.p), o.ctypes.data_as(P), d.ctypes.data_as(P), n, ctypes.c_float(tmax), int(far), t.ctypes.data_as(P), h.ctypes.data_as(P), uv.ctypes.data_as(P))
        return t, h, uv
    def ao(s, p, n, rays=64, maxd=.35, bias=.002):
        p = np.ascontiguousarray(p, np.float32); n = np.ascontiguousarray(n, np.float32); o = np.zeros(len(p), np.float32); P = ctypes.c_void_p
        s.L.bvh_ao(P(s.p), p.ctypes.data_as(P), n.ctypes.data_as(P), len(p), rays, ctypes.c_float(maxd), ctypes.c_float(bias), o.ctypes.data_as(P)); return o
