"""Outfit toolkit: garments cut from the body surface, taut straps, sculpted plates, trims, cloth panels with
physics bones, hair cards and hard-surface primitives. Everything ends up in one skinned "gear" mesh."""
import numpy as np
import mh
from anatomy import Human, top4
from export import Mesh, lin
from matlib import LAYERS
TAU = 2 * np.pi
LI = {n: i for i, n in enumerate(LAYERS)}
def nrm(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def ss(a, b, x): t = np.clip((x - a) / (b - a + 1e-12), 0, 1); return t * t * (3 - 2 * t)
def lerp(a, b, t): return a + (b - a) * t
def rot(axis, deg):
    a = nrm(np.asarray(axis, float)); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K

def cut(tri, f, eps=1e-6):
    """Clip triangles by f>0. Returns (new vertex list as (i, j, alpha) lerps, triangles, boundary edges on the cut)."""
    n = len(f); V = [(i, i, 0.) for i in range(n)]; cache = {}; T = []; E = []
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in cache: fa, fb = f[k[0]], f[k[1]]; cache[k] = len(V); V.append((k[0], k[1], float(np.clip(fa / (fa - fb), .001, .999))))
        return cache[k]
    ins = f > 0; cnt = ins[tri].sum(1); T += tri[cnt == 3].tolist()
    for t in tri[(cnt > 0) & (cnt < 3)]:
        k = [i for i in range(3) if ins[t[i]]]
        if len(k) == 1: a, b, c = t[k[0]], t[(k[0] + 1) % 3], t[(k[0] + 2) % 3]; p, q = mid(a, b), mid(a, c); T.append([a, p, q]); E.append((p, q))
        else: o = [i for i in range(3) if not ins[t[i]]][0]; a, b, c = t[o], t[(o + 1) % 3], t[(o + 2) % 3]; p, q = mid(a, b), mid(a, c); T.append([p, b, c]); T.append([p, c, q]); E.append((q, p))
    V = np.array(V); T = np.array(T, int).reshape(-1, 3); used = np.unique(T); r = np.full(len(V), -1); r[used] = np.arange(len(used))
    E = np.array([(r[a], r[b]) for a, b in E if r[a] >= 0 and r[b] >= 0], int).reshape(-1, 2); return V[used, 0].astype(int), V[used, 1].astype(int), V[used, 2], r[T], E
def boundary(tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); k = np.sort(e, 1); u, inv, c = np.unique(k, axis=0, return_inverse=True, return_counts=True); return e[c[inv.ravel()] == 1]
def loops(E):
    nx = {}; 
    for a, b in E: nx.setdefault(a, []).append(b)
    out = []; seen = set()
    starts = [a for a in nx if a not in {b for _, b in E}] + list(nx)
    for s in starts:
        if s in seen: continue
        L = [s]; seen.add(s); c = s
        while True:
            n = [x for x in nx.get(c, []) if x not in seen or x == s]
            if not n: out.append((L, False)); break
            c = n[0]
            if c == s: out.append((L, True)); break
            L.append(c); seen.add(c)
    return [(np.array(l), c) for l, c in out if len(l) > 3]
def smooth_path(P, closed, it=6):
    P = P.copy()
    for _ in range(it):
        if closed: P = .5 * P + .25 * (np.roll(P, 1, 0) + np.roll(P, -1, 0))
        else: Q = P.copy(); Q[1:-1] = .5 * P[1:-1] + .25 * (P[:-2] + P[2:]); P = Q
    return P
def resample(P, n, closed=False):
    Q = np.vstack([P, P[:1]]) if closed else P; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; t = np.linspace(0, d[-1], n + 1 if closed else n); R = np.stack([np.interp(t, d, Q[:, k]) for k in range(Q.shape[1])], 1); return R[:-1] if closed else R

class Kit:
    def __init__(s, H, glow='#ffffff'):
        s.H = H; s.parts = []; s.hide = np.zeros(13380, bool); s.sv = [H.v[:13380]]; s.st = [H.tris]; s.sl = [s.label(H.v[:13380], H.tris)]; s._b = {}; s._g = None; s.bones = []; s.dyn = []; s.hair = []; s.weapons = {}
        s.rng = np.random.default_rng(7); s.u = H.height / 1.85      # scale unit so details keep their size on giants
    # ---- surface queries ------------------------------------------------------------------------------
    def label(s, P, T):
        """body part per triangle: 0 torso 1 head 2/3 arm l/r 4/5 leg l/r"""
        if not hasattr(s, '_part'): s._part = s.H.part()[0]
        p = s._part[s.H.tree.query(P)[1]]; q = p[T]; return np.where(q[:, 1] == q[:, 2], q[:, 1], q[:, 0])
    def bvh(s, parts=None, first=0):
        k = (None if parts is None else tuple(sorted(parts)), first)
        if k not in s._b:
            o = 0; T = []; V = []
            for v, t, l in list(zip(s.sv, s.st, s.sl))[first:]:
                T.append((t if parts is None else t[np.isin(l, list(parts))]) + o); V.append(v); o += len(v)
            s._b[k] = mh.BVH(np.concatenate(V), np.concatenate(T))
        return s._b[k]
    def grow(s, m, tri=None): P, T = (m.pos, m.tri) if tri is None else (m, tri); s.sv.append(P); s.st.append(T); s.sl.append(s.label(P, T)); s._b = {}
    def radius(s, o, d, body=False, parts=None):
        b = s.bvh(parts) if not body else (s.H.bvh if parts is None else s._bodyb(parts)); t, h, _ = b.ray(o, d, 1.2, far=False if body == 'near' else True); return np.where(h >= 0, t, np.nan)
    def _bodyb(s, parts):
        k = ('body', tuple(sorted(parts)))
        if k not in s._b: s._b[k] = mh.BVH(s.H.v[:13380], s.H.tris[np.isin(s.sl[0], list(parts))])
        return s._b[k]
    @staticmethod
    def parts_of(bone):
        b = bone.split('_')[0]; l = bone.endswith('_l'); return ({2} if l else {3}) if b in ('upperarm', 'lowerarm', 'hand') else ({4} if l else {5}) if b in ('thigh', 'calf', 'foot') else {0, 1, 4, 5}
    def J(s, n): return s.H.J[n][0]
    # ---- core add -------------------------------------------------------------------------------------
    def add(s, P, T, layer, tint, uv, N=None, bind=None, only=None, glow=0., rough=1., surf=False, tint2=None, mix=None, k=4):
        P = np.asarray(P, float); T = np.asarray(T, int).reshape(-1, 3)
        if not len(T): return None
        N = mh.normals(P, T) if N is None else N
        if isinstance(bind, str): j, w = s.H.rigid(len(P), bind) if bind in s.H.bi else s._ext(len(P), bind)
        elif isinstance(bind, tuple): j, w = bind
        else: j, w = s.H.weights_at(P, k, only)
        c = np.ones((len(P), 4)); c[:, :3] = lin(tint) if isinstance(tint, str) else tint
        if tint2 is not None: c[:, :3] = lerp(c[:, :3], lin(tint2), np.asarray(mix)[:, None])
        p = np.zeros((len(P), 4)); p[:, 0] = LI[layer]; p[:, 1] = glow; p[:, 2] = rough * .8
        m = Mesh(P, T, N, uv, j, w, c, p); s.parts.append(m)
        if surf: s.grow(m)
        return m
    def _ext(s, n, name):
        i = len(s.H.names) + [b['n'] for b in s.bones].index(name); j = np.zeros((n, 4), int); j[:, 0] = i; w = np.zeros((n, 4)); w[:, 0] = 1; return j, w
    def bone(s, name, parent, pos): s.bones.append(dict(n=name, p=parent, h=[float(x) for x in pos])); return name
    # ---- UV helpers ------------------------------------------------------------------------------------
    def cyl_uv(s, P, T, ang, h, rep, tile):
        """angle (radians) + height -> tiled uv with the wrap-around seam split. returns remap index, tris, uv"""
        a = ang[T]; a[:, 1] = a[:, 0] + (a[:, 1] - a[:, 0] + np.pi) % TAU - np.pi; a[:, 2] = a[:, 0] + (a[:, 2] - a[:, 0] + np.pi) % TAU - np.pi
        u = a / TAU * rep; key = np.stack([T.ravel(), np.round(u.ravel() * 256).astype(int)], 1); q, inv = np.unique(key, axis=0, return_inverse=True); vi = q[:, 0]; uv = np.stack([q[:, 1] / 256., h[vi] / tile], 1); return vi, inv.reshape(-1, 3), uv
    def region_uv(s, P, T, tile):
        """automatic cylindrical mapping per limb / torso"""
        H = s.H; d, i = H.tree.query(P); part, _ = H.part(i); ang = np.zeros(len(P)); h = np.zeros(len(P)); tp = np.array([np.bincount(part[t], minlength=6).argmax() for t in T]) if len(T) else np.zeros(0, int); VI, TT, UV = [], [], []; o = 0
        for g in range(6):
            t = T[tp == g]
            if not len(t): continue
            if g < 2: c = np.array([.0, 0, 0]); ang = np.arctan2(P[:, 2], P[:, 0] - H.head('spine_02')[0]); h = -P[:, 1]; r = .16 * s.u
            else:
                side = 'l' if g in (2, 4) else 'r'; kind = 'arm' if g < 4 else 'leg'; b = ['upperarm', 'lowerarm', 'hand'] if kind == 'arm' else ['thigh', 'calf', 'foot']; A = H.head(f'{b[0]}_{side}'); B = H.head(f'{b[2]}_{side}'); ax = nrm(B - A); ref = nrm(np.cross(ax, [1., 0, 0] if kind == 'arm' else [0, 0, 1.])); r2 = np.cross(ax, ref); q = P - A; ang = np.arctan2(q @ r2, q @ ref); h = q @ ax; r = (.055 if kind == 'arm' else .085) * s.u
            rep = max(1, round(TAU * r / tile)); vi, tt, uv = s.cyl_uv(P, t, ang, h, rep, tile); VI.append(vi); TT.append(tt + o); UV.append(uv); o += len(vi)
        return np.concatenate(VI), np.concatenate(TT), np.concatenate(UV)
    # ---- garments -------------------------------------------------------------------------------------
    def garment(s, field, layer='cloth', tint='#222222', off=.006, tile=.22, smooth=4, thick=.006, hide=True, trim=None, glow=0., rough=1., only=None, surf=True, tint2=None, mix=None, margin=.012):
        """field(P, k) -> signed distance-ish value per body vertex (k: helper coords). Positive = covered."""
        H = s.H; V = H.v[:13380]; Vs = H.relax(V, smooth) if smooth else V.copy(); f = field(V) if callable(field) else np.asarray(field, float); o = off(V) if callable(off) else np.full(len(V), off); N = H.N[:13380]; Ns = H.relax(N, 2); P = Vs + nrm(Ns) * (o * s.u)[:, None]
        # never let the smoothed garment dip under the real skin
        dip = ((P - V) * N).sum(1); P += N * np.clip(.0035 * s.u - dip, 0, None)[:, None]
        if len(s.sv) > 1:
            tt, hh, _ = s.bvh(None, 1).ray(V + N * 1e-4, N, .055 * s.u, far=True); up = np.where(hh >= 0, tt, 0) + .0035 * s.u * (hh >= 0); up = np.where(H.relax(up, 1) > up, H.relax(up, 1), up); have = ((P - V) * N).sum(1); P += N * np.clip(up - have, 0, None)[:, None]
        a, b, t, T, E = cut(H.tris, f); Q = lerp(P[a], P[b], t[:, None]); W = lerp(H.W[a], H.W[b], t[:, None]); Nq = nrm(lerp(Ns[a], Ns[b], t[:, None]))
        if only is not None: W = W * np.isin(H.names, only)[None] + 1e-6
        n0 = len(Q); 
        if thick and len(E):      # folded lip
            u = np.unique(E); r = {v: n0 + i for i, v in enumerate(u)}; L = Q[u] - Nq[u] * (thick + .004) * s.u; Q = np.vstack([Q, L]); W = np.vstack([W, W[u]]); lip = [[x, y, r[y]] for x, y in E] + [[x, r[y], r[x]] for x, y in E]; Nb = mh.normals(Q[:n0], T); T2 = np.vstack([T, np.array(lip)[:, ::-1]]); Nb = np.vstack([Nb, -Nb[u] * .2 + nrm(np.array([Q[v] - Q[:n0].mean(0) for v in u])) * .0 - Nb[u] * .5])
        else: T2 = T; Nb = mh.normals(Q, T)
        vi, TT, uv = s.region_uv(Q, T2, tile * s.u); mx = None
        if tint2 is not None: mx = mix(Q)[vi]
        m = s.add(Q[vi], TT, layer, tint, uv, Nb[vi], top4(W[vi]), glow=glow, rough=rough, tint2=tint2, mix=mx)
        if surf: s.grow(Q, T)
        if hide is True: s.hide |= f > margin
        if trim:
            for l, c in loops(E):
                if len(l) > 8: s.piping(Q[l], Nq[l], c, **trim)
        return m
    def piping(s, P, N, closed, r=.005, layer='gold', tint='#c9a24a', tile=.12, sides=5, n=None, flat=1., bind=None, only=None, glow=0., lift=.0, it=5):
        P = smooth_path(P, closed, it); N = nrm(smooth_path(N, closed, it)); L = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); k = n or int(np.clip(L / (.026 * s.u), 8, 80)); Q = resample(np.hstack([P, N]), k, closed); return s.sweep(Q[:, :3] + nrm(Q[:, 3:]) * lift * s.u, Q[:, 3:], r * s.u, layer, tint, tile, sides, closed, flat=flat, bind=bind, only=only, glow=glow)
    def sweep(s, P, N, r, layer, tint, tile=.12, sides=8, closed=False, flat=1., bind=None, only=None, glow=0., caps=True, profile=None, rough=1., surf=False, tint2=None, mix=None):
        """tube along a path. r scalar/array; flat squashes the profile along the normal; profile: list of (binormal, normal) offsets"""
        P = np.asarray(P, float); n = len(P); T = nrm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else nrm(np.gradient(P, axis=0)); N = np.broadcast_to(np.asarray(N, float), P.shape); N = nrm(N - (N * T).sum(1, keepdims=True) * T); B = np.cross(T, N); r = np.broadcast_to(np.asarray(r, float), (n,))
        prof = np.array([[np.cos(a), np.sin(a) * flat] for a in np.arange(sides) / sides * TAU]) if profile is None else np.asarray(profile, float); k = len(prof); per = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([prof, prof[:1]]), axis=0), axis=1))]; hard = profile is not None
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([P, P[:1]]) if closed else P, axis=0), axis=1))]; m = n + 1 if closed else n; ii = np.arange(m) % n; rep = max(1, round(per[-1] * r.mean() / tile)) if tile else 1; V, UV, F = [], [], []
        L = d[-1]; vl = L / tile if not closed else max(1, round(L / tile))
        cols = [(j, 0) for j in range(k + 1)] if not hard else [(j, q) for j in range(k) for q in (0, 1)]
        X = []
        for (j, q) in cols: jj = (j + q) % k; X.append(P[ii] + B[ii] * (prof[jj, 0] * r[ii])[:, None] + N[ii] * (prof[jj, 1] * r[ii])[:, None]); UV.append(np.stack([d[:m] / max(L, 1e-6) * vl, np.full(m, per[(j + q)] / per[-1] * rep)], 1))
        c = len(cols); V = np.stack(X, 1).reshape(-1, 3); UV = np.stack(UV, 1).reshape(-1, 2)
        for i in range(m - 1):
            for j in (range(c - 1) if not hard else range(0, c, 2)): a = i * c + j; F += [[a, a + 1, a + c + 1], [a, a + c + 1, a + c]]
        F = np.array(F); Nn = mh.normals(V, F)
        if closed: e = Nn[:c] + Nn[-c:]; Nn[:c] = e; Nn[-c:] = e
        if not hard: e = Nn.reshape(m, c, 3); q = e[:, 0] + e[:, -1]; e[:, 0] = q; e[:, -1] = q; Nn = e.reshape(-1, 3)
        ctr = np.repeat(P[ii], c, 0); 
        if ((V - ctr) * Nn).sum() < 0: F = F[:, ::-1]; Nn = -Nn
        if caps and not closed:
            for e, sg in ((0, -1), (m - 1, 1)):
                if r[e] < 1e-4: continue
                o = len(V); ring = V[e * c:(e + 1) * c]; V = np.vstack([V, ring, P[e][None]]); UV = np.vstack([UV, UV[e * c:(e + 1) * c], UV[e * c][None]]); Nn = np.vstack([Nn, np.tile(T[e] * sg, (c + 1, 1))]); f = [[o + j, o + (j + 1) % c, o + c] for j in range(c)]; f = np.array(f); q = np.cross(V[f[0, 1]] - V[f[0, 0]], V[f[0, 2]] - V[f[0, 0]]) @ (T[e] * sg); F = np.vstack([F, f if q > 0 else f[:, ::-1]])
        mx = None if mix is None else np.r_[np.repeat(np.asarray(mix)[ii], c), np.zeros(len(V) - m * c)]
        return s.add(V, F, layer, tint, UV, Nn, bind, only, glow, rough, surf, tint2, mx)
    # ---- taut straps and belts --------------------------------------------------------------------------
    def section(s, c, e1, e2, n=72, hull=True, pad=0., body=False, parts=None):
        """outline of the current outfit in the plane through c spanned by e1,e2 (convex = taut)"""
        a = np.arange(n) / n * TAU; D = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2; r = s.radius(np.tile(c, (n, 1)), D, body, parts); 
        if np.isnan(r).any(): g = np.isnan(r); r[g] = np.interp(np.where(g)[0], np.where(~g)[0], r[~g], period=n) if (~g).any() else .1
        r = r + pad
        if hull:
            from scipy.spatial import ConvexHull
            q = np.stack([np.cos(a) * r, np.sin(a) * r], 1); h = q[ConvexHull(q).vertices]; R = np.zeros(n)
            for i in range(n):
                dx, dy = np.cos(a[i]), np.sin(a[i]); p, v = h, np.roll(h, -1, 0) - h; den = dx * v[:, 1] - dy * v[:, 0]; t = (p[:, 0] * v[:, 1] - p[:, 1] * v[:, 0]) / np.where(abs(den) < 1e-12, 1e-12, den); w = (p[:, 0] * dy - p[:, 1] * dx) / np.where(abs(den) < 1e-12, 1e-12, den); k = (t > 0) & (w >= -1e-6) & (w <= 1 + 1e-6); R[i] = t[k].max() if k.any() else r[i]
            r = R
        return a, r, D
    def belt(s, c, n, w=.05, thick=.006, layer='worn', tint='#3a2a1c', tile=.16, seg=64, hull=True, bind=None, only=None, glow=0., rough=1., surf=True, arc=None, pad=.0015, edge=None, wave=None, bulge=.0, parts=(0, 1, 4, 5), body=False, rmax=None):
        """strap in the plane through c with normal n; w = width. edge = piping kwargs along both rims"""
        c = np.asarray(c, float); n = nrm(np.asarray(n, float)); e1 = nrm(np.cross(n, [0, 0, 1.] if abs(n[2]) < .9 else [1., 0, 0])); e1 = nrm(np.array([1., 0, 0]) - n[0] * n) if abs(n[0]) < .9 else e1; e2 = np.cross(n, e1); U = s.u; rows = 5; R = []
        for k in range(rows): a, r, D = s.section(c + n * w * U * (k / (rows - 1) - .5), e1, e2, seg, hull, pad * U, body, parts); R.append(r if rmax is None else np.minimum(r, rmax * U))
        R = np.array(R); R = .5 * R + .25 * (np.roll(R, 1, 1) + np.roll(R, -1, 1)); R[:] = R * .5 + R.max(0) * .5; Z = np.linspace(-.5, .5, rows) * w * U; prof = np.array([0, thick, thick + bulge, thick, 0]) * U
        X = c + D[None] * (R + prof[:, None])[..., None] + n * Z[:, None, None] * np.array([1, .96, 1, .96, 1])[:, None, None]
        if wave is not None: X = X + n * wave(a)[None, :, None] * U
        closed = arc is None; ii = np.arange(seg + 1) % seg if closed else np.where((a >= arc[0] % TAU) & (a <= arc[1] % TAU) if arc[0] % TAU < arc[1] % TAU else (a >= arc[0] % TAU) | (a <= arc[1] % TAU))[0]
        if not closed and arc[0] % TAU > arc[1] % TAU: ii = np.r_[ii[a[ii] >= arc[0] % TAU], ii[a[ii] <= arc[1] % TAU]]
        X = X[:, ii]; m = len(ii); inner = c + D[ii][None] * (R[:, ii] - .012 * U)[..., None] + n * Z[:, None, None]; X = np.concatenate([inner[:1], X, inner[-1:]]); rr = R.mean(); L = TAU * rr / (tile * U); L = max(1, round(L)) if closed else L * m / seg; V = X.reshape(-1, 3); K = len(X); uv = np.stack(np.broadcast_arrays(np.linspace(0, L, m)[None], (np.r_[-.1, np.linspace(0, 1, rows), 1.1] * w / tile)[:, None]), -1).reshape(-1, 2); F = []
        for i in range(K - 1):
            for j in range(m - 1): q = i * m + j; F += [[q, q + 1, q + m + 1], [q, q + m + 1, q + m]]
        F = np.array(F); N = mh.normals(V, F); d = V - c; d = d - (d @ n)[:, None] * n
        if (N * d).sum() < 0: F = F[:, ::-1]; N = -N
        if closed: g = N.reshape(K, m, 3); q = g[:, 0] + g[:, -1]; g[:, 0] = q; g[:, -1] = q; N = g.reshape(-1, 3)
        o = s.add(V, F, layer, tint, uv, N, bind, only, glow, rough, surf)
        if edge:
            for row in (1, K - 2): s.piping(X[row][:-1] if closed else X[row], (D[ii][:-1] if closed else D[ii]), closed, bind=bind, only=only, it=1, **edge)
        s.last = dict(X=X, D=D[ii], n=n, c=c); return o
    # ---- plates --------------------------------------------------------------------------------------------
    def shell(s, X, layer, tint, outline=None, thick=.008, tile=.2, bind=None, only=None, trim=None, glow=0., rough=1., surf=False, flip=None, tint2=None, mix=None, uvs=None):
        """X: (nv, nu, 3) grid of points. outline(u, v) > 0 keeps. Adds a thick rolled edge and optional trim."""
        nv, nu = X.shape[:2]; u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); P = X.reshape(-1, 3); T = []
        i = np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]; i = i.ravel(); T = np.concatenate([np.stack([i, i + 1, i + nu + 1], 1), np.stack([i, i + nu + 1, i + nu], 1)]); N = mh.normals(P, T); c = P.mean(0) if flip is None else np.asarray(flip)
        if ((P - c) * N).sum() < 0: T = T[:, ::-1]; N = -N
        su = np.linalg.norm(np.diff(X, axis=1), axis=2).sum(1).mean(); sv = np.linalg.norm(np.diff(X, axis=0), axis=2).sum(0).mean(); t_ = tile * s.u; UV = np.stack([u.ravel() * su / t_, v.ravel() * sv / t_], 1) if uvs is None else uvs
        if outline is not None: f = outline(u, v).ravel(); a, b, t, T, _ = cut(T, f); t = t[:, None]; P = lerp(P[a], P[b], t); N = nrm(lerp(N[a], N[b], t)); UV = lerp(UV[a], UV[b], t)
        E = boundary(T); n0 = len(P); th = thick * s.u; ub = np.unique(E); r = {x: i for i, x in enumerate(ub)}; Lp = loops(E)
        # bevel: outer edge -> dropped lip; duplicated for a crisp edge
        P1 = P[ub]; P2 = P[ub] - N[ub] * th; o = len(P); V = np.vstack([P, P1, P2]); Tl = []
        for x, y in E: a, b = o + r[x], o + r[y]; Tl += [[b, a, a + len(ub)], [b, a + len(ub), b + len(ub)]]
        Tl = np.array(Tl); Nl = mh.normals(V, Tl); Nall = np.vstack([N, nrm(Nl[o:o + len(ub)] + .4 * N[ub]), Nl[o + len(ub):]]); UVa = np.vstack([UV, UV[ub], UV[ub] + .03]); mx = None if mix is None else np.r_[mix(P), mix(P)[ub], mix(P)[ub]]
        m = s.add(V, np.vstack([T, Tl]), layer, tint, UVa, Nall, bind, only, glow, rough, surf, tint2, mx)
        if trim:
            for l, cl in Lp:
                if len(l) > 5: s.piping(P[l], N[l], cl, bind=bind, only=only, **trim)
        s.lastshell = (P, N, T); return m
    def wrapgrid(s, A, B, ref, a0, a1, nu=24, nv=16, off=.012, v0=0., v1=1., sm=1.5, relief=None, hull=False, body=False, parts=None, rmax=None):
        """Grid of points wrapped around the axis A->B on top of the current outfit. angles measured from ref (deg)."""
        A = np.asarray(A, float); B = np.asarray(B, float); ax = nrm(B - A); ref = np.asarray(ref, float); r1 = nrm(ref - (ref @ ax) * ax); r2 = np.cross(ax, r1); u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); f = lambda q: (q(v) if callable(q) else np.full_like(v, q)); th = np.radians(lerp(f(a0), f(a1), u)); vv = lerp(v0, v1, v); O = A + (B - A) * vv[..., None]; D = np.cos(th)[..., None] * r1 + np.sin(th)[..., None] * r2; R = s.radius(O.reshape(-1, 3), D.reshape(-1, 3), body, parts).reshape(nv, nu)
        if np.isnan(R).any(): R = np.where(np.isnan(R), np.nanmedian(R), R)
        if rmax is not None: R = np.minimum(R, (rmax(v) if callable(rmax) else rmax) * s.u)
        from scipy.ndimage import gaussian_filter, maximum_filter
        if hull: R = maximum_filter(R, hull if isinstance(hull, int) and hull > 1 else 3, mode='nearest')
        if sm: R = np.maximum(gaussian_filter(R, sm, mode='nearest'), R - .004)
        o = off(u, v) if callable(off) else off; R = R + o * s.u
        if relief is not None: R = R + relief(u, v) * s.u
        return O + D * R[..., None]
    def ellipsoid(s, c, F, rad, th0, th1, ph0, ph1, nu=24, nv=12, relief=None, power=1.):
        """Patch of an ellipsoid; F = 3 row vectors (pole, x, y); th from the pole (deg), ph around it (deg)."""
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); th = np.radians(lerp(th0, th1, v ** power)); ph = np.radians(lerp(ph0, ph1, u)); k = 1 + (relief(u, v) if relief else 0); rx = np.asarray(rad, float) * s.u; p = np.stack([np.cos(th) * rx[0], np.sin(th) * np.cos(ph) * rx[1], np.sin(th) * np.sin(ph) * rx[2]], -1) * np.asarray(k)[..., None] if np.ndim(k) else np.stack([np.cos(th) * rx[0], np.sin(th) * np.cos(ph) * rx[1], np.sin(th) * np.sin(ph) * rx[2]], -1) * k; return np.asarray(c, float) + p @ np.asarray(F, float)
    # ---- primitives -----------------------------------------------------------------------------------------
    def ball(s, c, r, layer='gold', tint='#c9a24a', bind=None, seg=10, rings=7, sc=(1, 1, 1), F=np.eye(3), glow=0., tile=.08, only=None, half=False):
        th = np.linspace(0, np.pi * (.5 if half else 1), rings); ph = np.linspace(0, TAU, seg + 1); n = np.stack([np.outer(np.cos(th), np.ones(seg + 1)), np.outer(np.sin(th), np.cos(ph)), np.outer(np.sin(th), np.sin(ph))], -1); P = np.asarray(c, float) + (n * r * np.asarray(sc)) .reshape(-1, 3) @ np.asarray(F, float); N = nrm((n / np.asarray(sc)).reshape(-1, 3) @ np.asarray(F, float)); T = []
        for i in range(rings - 1):
            for j in range(seg): a = i * (seg + 1) + j; T += [[a, a + 1, a + seg + 2], [a, a + seg + 2, a + seg + 1]]
        T = np.array(T); q = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); T = T if (q * N[T].sum(1)).sum() > 0 else T[:, ::-1]; uv = np.stack([np.tile(np.linspace(0, 1, seg + 1), rings) * TAU * r / tile, np.repeat(np.linspace(0, 1, rings), seg + 1) * np.pi * r / tile], 1); return s.add(P, T, layer, tint, uv, N, bind, only, glow)
    def rivets(s, P, N, r=.005, layer='gold', tint='#c9a24a', bind=None, only=None):
        for p, n in zip(P, N): e = nrm(np.cross(n, [.3, .5, .81])); s.ball(p, r * s.u, layer, tint, bind, 6, 4, (.75, 1, 1), np.array([n, e, np.cross(n, e)]), half=True, only=only)
    def box(s, c, F, size, layer='worn', tint='#4a3424', bind=None, only=None, r=.25, tile=.12, glow=0., pw=5.):
        """rounded box (superellipsoid-ish): F rows = right, up, out"""
        g = 7; P, T = [], []; ax = np.eye(3)
        for a in range(3):
            for sg in (-1, 1):
                u, v = np.meshgrid(np.linspace(-1, 1, g), np.linspace(-1, 1, g)); q = np.zeros((g, g, 3)); q[..., a] = sg; q[..., (a + 1) % 3] = u; q[..., (a + 2) % 3] = v; q = q.reshape(-1, 3); k = (np.abs(q) ** pw).sum(1) ** (1 / pw); q = q / k[:, None]; o = len(P) * g * g; i = (np.arange(g - 1)[:, None] * g + np.arange(g - 1)[None]).ravel() + o; f = np.concatenate([np.stack([i, i + 1, i + g + 1], 1), np.stack([i, i + g + 1, i + g], 1)]); T.append(f if sg > 0 else f[:, ::-1]); P.append(q)
        q = np.concatenate(P); T = np.concatenate(T); V = np.asarray(c, float) + (q * np.asarray(size) / 2 * s.u) @ np.asarray(F, float); N = mh.normals(V, T); d, inv = np.unique(np.round(q, 4), axis=0, return_inverse=True); A = np.zeros((len(d), 3)); np.add.at(A, inv.ravel(), N); N = nrm(A[inv.ravel()]); a = np.repeat(np.arange(6) // 2, g * g); uv = np.stack([np.take_along_axis(q * np.asarray(size) / 2, ((a + 1) % 3)[:, None], 1)[:, 0], np.take_along_axis(q * np.asarray(size) / 2, ((a + 2) % 3)[:, None], 1)[:, 0]], 1) / tile
        if ((V - V.mean(0)) * N).sum() < 0: T = T[:, ::-1]; N = -N
        return s.add(V, T, layer, tint, uv, N, bind, only, glow)
    def frame(s, c, F, w, h, r=.006, layer='gold', tint='#c9a24a', bind=None, only=None, corner=.3, glow=0.):
        """rectangular buckle ring"""
        a = np.arange(24) / 24 * TAU; k = 5; x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / k) * w / 2; y = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / k) * h / 2; F = np.asarray(F, float); P = np.asarray(c, float) + (x[:, None] * F[0] + y[:, None] * F[1]) * s.u; return s.sweep(P, np.tile(F[2], (24, 1)), r * s.u, layer, tint, .1, 6, True, flat=.7, bind=bind, only=only, glow=glow)
    def spike(s, P, r0, layer='bone', tint='#d8cbb0', bind=None, sides=8, pw=.8, flat=1., N=(0, 0, 1.), tile=.12, glow=0., only=None, r1=.0005, tint2=None, twist=0):
        P = np.asarray(P, float); t = np.linspace(0, 1, len(P)); r = (r0 * (1 - t) ** pw + r1) * s.u
        if twist: r = r * (1 + .10 * np.sin(t * twist * TAU))
        return s.sweep(P, np.tile(np.asarray(N, float), (len(P), 1)), r, layer, tint, tile, sides, False, flat, bind, only, glow, tint2=tint2, mix=t if tint2 else None)
    # ---- cloth with physics bones ---------------------------------------------------------------------------
    def panel(s, name, top, down, length, parent, segs=5, chains=3, width=None, layer='cloth', tint='#331111', tile=.22, out=None, nu=10, nv=16, trim=None, tint2=None, mix=None, thick=.0, stiff=.35, tail=None, glow=0., rough=1., flare=0., sag=0., rad=.03, ragged=0., collide=True):
        """top: (n,3) attachment curve, down: direction it hangs. Physics chains are created underneath and drive the skin weights."""
        top = resample(np.asarray(top, float), nu); mid = top.mean(0); down = nrm(np.asarray(down, float)); L = length * s.u; u = np.linspace(0, 1, nu); v = np.linspace(0, 1, nv); side = nrm(top[-1] - top[0]); outd = nrm(np.asarray(out, float)) if out is not None else nrm(np.cross(side, down)); w = np.ones(nv) if width is None else width(v)
        X = np.zeros((nv, nu, 3))
        for i in range(nv):
            q = mid + (top - mid) * w[i] ; X[i] = q + down * L * v[i] + side * ((u - .5) * flare * v[i])[:, None] * s.u + outd * (sag * np.sin(np.pi * v[i] * .5)) * s.u
        if tail is not None: X += down[None, None] * (tail(u) * v[:, None] ** 2)[..., None] * L
        if ragged: X[-1] += down * (s.rng.random(nu)[:, None] - .5) * ragged * L; X[-2] += down * (s.rng.random(nu)[:, None] - .5) * ragged * .4 * L
        nb = segs; cs = []; idx = []
        for c in range(chains):
            cu = (c + .5) / chains if chains > 1 else .5; col = np.array([[np.interp(cu, u, X[i, :, k]) for k in range(3)] for i in range(nv)]); pts = resample(col, nb + 1); ch = []; par = parent
            for k in range(nb): bn = f'{name}_{c}_{k}'; s.bone(bn, par, pts[k]); par = bn; ch.append(bn)
            cs.append(dict(b=ch, tip=[float(x) for x in pts[-1]], stiff=stiff, rad=rad, col=collide)); idx.append([len(s.H.names) + [b['n'] for b in s.bones].index(x) for x in ch])
        s.dyn.append(dict(name=name, chains=cs, link=chains > 1)); P = X.reshape(-1, 3); uu, vv = np.meshgrid(u, v); uu = uu.ravel(); vv = vv.ravel(); cx = np.clip(uu * chains - .5, 0, chains - 1); c0 = np.floor(cx).astype(int); c1 = np.minimum(c0 + 1, chains - 1); fc = cx - c0; kx = np.clip(vv * nb, 0, nb - 1e-4); k0 = np.floor(kx - .5).astype(int); fk = kx - .5 - k0; ka = np.clip(k0, 0, nb - 1); kb = np.clip(k0 + 1, 0, nb - 1); idx = np.array(idx)
        j = np.stack([idx[c0, ka], idx[c0, kb], idx[c1, ka], idx[c1, kb]], 1); wt = np.stack([(1 - fc) * (1 - fk), (1 - fc) * fk, fc * (1 - fk), fc * fk], 1); i = (np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]).ravel(); T = np.concatenate([np.stack([i, i + 1, i + nu + 1], 1), np.stack([i, i + nu + 1, i + nu], 1)]); N = mh.normals(P, T)
        if (N @ outd).sum() < 0: T = T[:, ::-1]; N = -N
        W = np.linalg.norm(top[-1] - top[0]) or .1; uv = np.stack([uu * W / (tile * s.u), vv * L / (tile * s.u)], 1); mx = None if mix is None else mix(uu, vv); m = s.add(P, T, layer, tint, uv, N, (j, wt), glow=glow, rough=rough, tint2=tint2, mix=mx)
        if trim:
            for path, jj, ww in ((np.arange(nv) * nu, j[::nu], wt[::nu]), (np.arange(nv) * nu + nu - 1, j[nu - 1::nu], wt[nu - 1::nu]), ((nv - 1) * nu + np.arange(nu), j[(nv - 1) * nu:], wt[(nv - 1) * nu:])):
                Q = P[path]; n0 = len(s.parts); k = {**dict(r=.004, layer='gold', tint='#c9a24a', sides=5), **trim}; a = s.sweep(Q, N[path], k['r'] * s.u, k['layer'], k['tint'], .1, k['sides'], bind=(np.zeros((1, 4), int), np.ones((1, 4))), caps=False, flat=.6); c = len(a.pos) // len(Q); a.joi = np.repeat(jj, c, 0); a.wei = np.repeat(ww, c, 0)
        return m
    def strand(s, name, pts, parent, r, segs=6, layer='fur', tint='#111111', sides=7, tile=.1, stiff=.3, tint2=None, flat=1., glow=0., rad=.03, bands=None, collide=True):
        """rope / braid / ponytail core driven by one physics chain. r: callable(t)"""
        pts = np.asarray(pts, float); n = max(segs * 3, 12); P = resample(pts, n); B = resample(pts, segs + 1); par = parent; ch = []
        for k in range(segs): bn = f'{name}_{k}'; s.bone(bn, par, B[k]); par = bn; ch.append(bn)
        s.dyn.append(dict(name=name, chains=[dict(b=ch, tip=[float(x) for x in B[-1]], stiff=stiff, rad=rad, col=collide)], link=False)); t = np.linspace(0, 1, n); ix = np.array([len(s.H.names) + [b['n'] for b in s.bones].index(x) for x in ch]); kx = np.clip(t * segs, 0, segs - 1e-4); k0 = np.floor(kx - .5).astype(int); f = kx - .5 - k0; ka = np.clip(k0, 0, segs - 1); kb = np.clip(k0 + 1, 0, segs - 1)
        N = np.array([1., .2, .3]); m = s.sweep(P, N, np.array([r(x) for x in t]) * s.u, layer, tint, tile, sides, flat=flat, bind=(np.zeros((1, 4), int), np.ones((1, 4))), glow=glow, tint2=tint2, mix=t if tint2 else None, caps=False); c = len(m.pos) // n; m.joi = np.repeat(np.stack([ix[ka], ix[kb], ix[ka] * 0, ix[ka] * 0], 1), c, 0); m.wei = np.repeat(np.stack([1 - f, f, f * 0, f * 0], 1), c, 0)
        if bands:
            for tt, rr, ly, tn in bands: i = int(tt * (n - 1)); q = s.ball(P[i], rr * s.u, ly, tn, (np.zeros((1, 4), int), np.ones((1, 4))), 8, 5, (.6, 1, 1), np.array([nrm(P[min(i + 1, n - 1)] - P[i - 1]), *_perp(nrm(P[min(i + 1, n - 1)] - P[i - 1]))])); q.joi = np.tile([ix[ka[i]], ix[kb[i]], 0, 0], (len(q.pos), 1)); q.wei = np.tile([1 - f[i], f[i], 0, 0], (len(q.pos), 1))
        return dict(P=P, ix=ix, ka=ka, kb=kb, f=f)
def _perp(n): a = nrm(np.cross(n, [.3, .9, .2])); return a, np.cross(n, a)
