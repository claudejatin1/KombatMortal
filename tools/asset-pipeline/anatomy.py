"""Turns shape parameters into game-space body geometry: skin mesh, eyes, joints, landmarks and helpers for fitting outfits."""
import numpy as np
from scipy.spatial import cKDTree
import mh
from export import Mesh

EXPR = 'expression/units/caucasian/'
MORPHS = {
    'jaw':   {EXPR + 'mouth-open': .75},
    'blink': {EXPR + 'eye-left-closure': 1., EXPR + 'eye-right-closure': 1.},
    'angry': {EXPR + 'eyebrows-left-down': .9, EXPR + 'eyebrows-right-down': .9, EXPR + 'nose-compression': .5, EXPR + 'eye-left-slit': .35, EXPR + 'eye-right-slit': .35, EXPR + 'mouth-depression': .4},
    'pain':  {EXPR + 'mouth-retraction': .8, EXPR + 'mouth-open': .35, EXPR + 'eye-left-slit': .8, EXPR + 'eye-right-slit': .8, EXPR + 'eyebrows-left-inner-up': .7, EXPR + 'eyebrows-right-inner-up': .7, EXPR + 'nose-compression': .6},
    'smile': {EXPR + 'mouth-corner-puller': .8, EXPR + 'mouth-part-later': .2},
}

def top4(W):
    j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w = np.where(w < .02, 0, w); return j, w / (w.sum(1, keepdims=True) + 1e-9)

class Human:
    def __init__(s, params, scale=1.0):
        s.params = params; b = mh.base(); s.mhv = mh.shape(params); g = mh.to_game(s.mhv) * scale; s.scale = scale
        J = {k: (mh.to_game(a) * scale, mh.to_game(c) * scale) for k, (a, c) in mh.joints(s.mhv).items()}
        body = b['g'] == b['groups'].index('body'); s.bodyV = np.arange(13380)
        dy = g[:13380, 1].min(); g[:, 1] -= dy; s.v = g
        s.J = {k: (a - [0, dy, 0], c - [0, dy, 0]) for k, (a, c) in J.items()}
        s.names, _, s.W = mh.rig(); s.bi = {n: i for i, n in enumerate(s.names)}
        s.quads = b['f'][body]; s.tris = mh.quads_to_tris(s.quads); s.N = np.zeros_like(g); s.N[:13380] = mh.normals(g[:13380], s.tris)
        s.bvh = mh.BVH(g[:13380], s.tris); s.tree = cKDTree(g[:13380])
        # smoothed copy of the body (used for armour so plates do not inherit nipples, navel, tendons ...)
        s.adj = s._adj(s.tris, 13380); s.smooth = s.relax(g[:13380], 12)
        s.height = g[:13380, 1].max()
    def _adj(s, t, n):
        from scipy.sparse import coo_matrix
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
        A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A.data[:] = 1; d = np.asarray(A.sum(1)).ravel(); d[d == 0] = 1
        from scipy.sparse import diags
        return diags(1 / d) @ A
    def relax(s, v, it, lam=.5):
        v = v.copy()
        for _ in range(it): v = v + lam * (s.adj @ v - v)
        return v
    def group(s, name):
        b = mh.base(); m = b['g'] == b['groups'].index(name); return b['f'][m], b['ft'][m]
    def head(s, n): return s.J[n][0]
    def tail(s, n): return s.J[n][1]
    # ---- parametric coordinates used to cut garments -------------------------------------------------
    def limb(s, p, side, kind):
        """0 at shoulder/hip, 1 at elbow/knee, 2 at wrist/ankle (3 = finger/toe). Returns (t, distance from bone axis)."""
        a = dict(arm=['upperarm', 'lowerarm', 'hand', 'middle_02'], leg=['thigh', 'calf', 'foot', 'ball'])[kind]
        P = [s.J[f'{x}_{side}'][0] for x in a[:3]] + [s.J[f'{a[3]}_{side}'][1]]
        best = np.full(len(p), 1e9); T = np.zeros(len(p))
        for i in range(3):
            d = P[i + 1] - P[i]; L = d @ d; u = (p - P[i]) @ d / L; uc = np.clip(u, 0 if i else -.6, 1 if i < 2 else 1.6); q = P[i] + uc[:, None] * d; r = np.linalg.norm(p - q, axis=1); m = r < best
            best[m] = r[m]; T[m] = i + uc[m]
        return T, best
    def part(s, idx=None):
        """Dominant body part per vertex: 0 torso 1 head/neck 2/3 arm l/r 4/5 leg l/r"""
        W = s.W if idx is None else s.W[idx]; g = np.zeros(len(s.names), int)
        for i, n in enumerate(s.names):
            if n in ('neck_01', 'head'): g[i] = 1
            elif n.endswith('_l') and n.split('_')[0] in ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'): g[i] = 2
            elif n.endswith('_r') and n.split('_')[0] in ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'): g[i] = 3
            elif n.split('_')[0] in ('thigh', 'calf', 'foot', 'ball'): g[i] = 4 if n.endswith('_l') else 5
        S = np.stack([W[:, g == k].sum(1) for k in range(6)], 1); return S.argmax(1), S
    def weights_at(s, p, k=4, only=None):
        """Skin weights for arbitrary points, blended from the nearest body vertices."""
        d, i = s.tree.query(p, k); w = 1 / (d + 1e-4); w /= w.sum(1, keepdims=True); W = np.einsum('ij,ijk->ik', w, s.W[i])
        if only is not None:
            m = np.zeros(len(s.names)); m[[s.bi[n] for n in only]] = 1; W = W * m + 1e-7 * m
        return top4(W)
    def rigid(s, n, bone):
        j = np.zeros((n, 4), int); j[:, 0] = s.bi[bone]; w = np.zeros((n, 4)); w[:, 0] = 1; return j, w
    # ---- skin ------------------------------------------------------------------------------------------
    def expression(s, name):
        v = np.zeros_like(s.v)
        for t, w in MORPHS[name].items():
            i, d = mh.target(t); v[i] += mh.to_game(d) * w * s.scale
        return v
    def skin(s, hide=None):
        """Skin mesh split into head (with facial morphs) and body. hide: bool per body vertex -> faces fully hidden are dropped."""
        b = mh.base(); gs = ['body', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue']; out = {}
        part, S = s.part(); headish = S[:, 1] > .5
        F, FT = [], []
        for g in gs:
            f, ft = s.group(g)
            if g == 'body' and hide is not None: k = ~hide[f].all(1); f, ft = f[k], ft[k]
            F.append(f); FT.append(ft)
        N = s.N.copy()
        for g in gs[1:]:
            f, _ = s.group(g); u = np.unique(f); r = np.full(len(s.v), -1); r[u] = np.arange(len(u)); N[u] = mh.normals(s.v[u], mh.quads_to_tris(r[f]))
        F = np.concatenate(F); FT = np.concatenate(FT)
        isH = headish[F].sum(1) >= 2
        for nm, sel in (('head', isH), ('body', ~isH)):
            f, ft = F[sel], FT[sel]
            if not len(f): continue
            t = np.concatenate([np.stack([f[:, a], ft[:, a], f[:, b_], ft[:, b_], f[:, c], ft[:, c]], 1) for a, b_, c in ((0, 1, 2), (0, 2, 3))]); t = t.reshape(-1, 3, 2); t = t[(t[:, 1, 0] != t[:, 2, 0])]
            key = t[..., 0].astype(np.int64) * 40000 + t[..., 1]; uq, inv = np.unique(key, return_inverse=True); vi = (uq // 40000).astype(int); ti = (uq % 40000).astype(int)
            uv = b['vt'][ti].copy(); uv[:, 1] = 1 - uv[:, 1]
            j, w = top4(s.W[vi]); m = Mesh(s.v[vi], inv.reshape(-1, 3), N[vi], uv, j, w)
            if nm == 'head':
                for k in MORPHS:
                    d = s.expression(k)[vi]; i = np.where(np.linalg.norm(d, axis=1) > 2e-5)[0]; m.morphs[k] = (i, d[i])
            m.src = vi; out[nm] = m
        return out
    def eye(s, side):
        f, _ = s.group(f'helper-{side}-eye'); u = np.unique(f); p = s.v[u]
        A = np.c_[2 * p, np.ones(len(p))]; c, *_ = np.linalg.lstsq(A, (p ** 2).sum(1), rcond=None); ctr = c[:3]; r = np.sqrt(max(c[3] + ctr @ ctr, 1e-8)); return ctr, r
    def eyes(s, seg=20, rings=14):
        ms = []
        for side in 'lr':
            c, r = s.eye(side); P, N, UV, T = [], [], [], []
            for i in range(rings + 1):
                th = np.pi * .62 * i / rings     # polar angle from the gaze direction (+X); only the visible front of the ball
                for k in range(seg + 1):
                    ph = 2 * np.pi * k / seg; n = np.array([np.cos(th), np.sin(th) * np.sin(ph), np.sin(th) * np.cos(ph)])
                    bulge = 1 + .055 * np.exp(-(th / .42) ** 4); P.append(c + n * r * bulge); N.append(n); rr = th / (np.pi * .62) * .5; UV.append([.5 + rr * np.cos(ph), .5 - rr * np.sin(ph)])
            for i in range(rings):
                for k in range(seg):
                    a = i * (seg + 1) + k; b_ = a + seg + 1; T += [[a, a + 1, b_ + 1], [a, b_ + 1, b_]]
            P = np.array(P); T = np.array(T); N = np.array(N); a, b_, c_ = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
            if (np.cross(b_ - a, c_ - a) * N[T[:, 0]]).sum() < 0: T = T[:, ::-1]
            j, w = s.rigid(len(P), 'head'); m = Mesh(P, T, N, UV, j, w); ms.append(m)
        return Mesh.merge(ms)
