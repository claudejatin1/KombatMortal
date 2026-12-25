"""The eight original fighters: body, face, outfit, hair, weapon."""
import os, numpy as np
import mh, weapons as W
from anatomy import Human
from kit import Kit, nrm, ss, lerp, rot, resample, smooth_path, TAU, lin
from hair import Hair
from skin import Paint, eye_texture
from noise import worley, perlin, fbm
from build import finalize, export, OUT, hand_frame
TEX = lambda n: os.path.join(OUT, n)
def muscle(k, legs=.8): return {'torso/torso-muscle-pectoral-incr': k, 'torso/torso-muscle-dorsi-incr': k, 'armslegs/l-upperarm-muscle-incr': k, 'armslegs/l-upperarm-shoulder-muscle-incr': k, 'armslegs/l-lowerarm-muscle-incr': k, 'armslegs/l-upperleg-muscle-incr': k * legs, 'armslegs/l-lowerleg-muscle-incr': k * legs, 'stomach/stomach-tone-incr': min(1, k * 1.3), 'torso/torso-vshape-incr': k * .7}
class Body(Kit):
    """Kit plus per-vertex coordinates that make garment fields short to write"""
    def __init__(s, p, ripped=.7, head=1.05, hands=1.06, glow='#ffffff'):
        H = Human(p); v = H.v; n = 13380
        # exaggerate muscle relief, enlarge head and hands slightly so expressions and fists read at game distance
        part, S = H.part(); det = v[:n] - H.relax(v[:n], 10); body = np.clip(1 - S[:n, 1] * 1.6, 0, 1); hf = np.isin(H.names, [x for x in H.names if x.split('_')[0] in ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb', 'foot', 'ball')]); body *= np.clip(1 - H.W[:n][:, hf].sum(1) * 1.4, 0, 1); q = (det * H.N[:n]).sum(1); v[:n] += H.N[:n] * (np.clip(q, -.02, .02) * ripped * body)[:, None]
        hw = H.W[:, H.bi['head']] + .35 * H.W[:, H.bi['neck_01']]; c = H.head('head').copy(); v += (v - c) * (hw * (head - 1))[:, None]; J = H.J; J['head'] = (c, c + (J['head'][1] - c) * head)
        for sd in 'lr':
            i = [H.bi[x] for x in H.names if x.endswith('_' + sd) and x.split('_')[0] in ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')]; w = H.W[:, i].sum(1); c = H.head(f'hand_{sd}').copy(); v += (v - c) * (w * (hands - 1))[:, None]
            for k in i: nme = H.names[k]; J[nme] = tuple(c + (x - c) * hands for x in J[nme])
        H.N[:n] = mh.normals(v[:n], H.tris); H.bvh = mh.BVH(v[:n], H.tris); from scipy.spatial import cKDTree; H.tree = cKDTree(v[:n]); H.smooth = H.relax(v[:n], 12); H.height = v[:n, 1].max(); super().__init__(H, glow)
        s.bp, s.S = part[:n], S[:n]; V = v[:n]; s.P = V; s.arm = np.where(V[:, 2] < 0, H.limb(V, 'l', 'arm')[0], H.limb(V, 'r', 'arm')[0]); s.leg = np.where(V[:, 2] < 0, H.limb(V, 'l', 'leg')[0], H.limb(V, 'r', 'leg')[0]); s.y0, s.y1 = H.head('pelvis')[1], H.head('neck_01')[1]; s.ty = (V[:, 1] - s.y0) / (s.y1 - s.y0); s.isarm = (s.S[:, 2] + s.S[:, 3]) > .5; s.isleg = (s.S[:, 4] + s.S[:, 5]) > .3; s.ishead = s.S[:, 1] > .5; s.cx = H.head('spine_02')[0]; s.x = (V[:, 0] - s.cx) / s.u; s.z = V[:, 2] / s.u; s.az = np.abs(s.z); s.tl = (s.y1 - s.y0)
    def Y(s, t): return s.y0 + s.tl * t
    def pants(s, top, bottom): return np.where(s.isarm | s.ishead, -1, np.minimum((top - s.ty) * s.tl, np.where(s.leg > .05, (bottom - s.leg) * .45, 1)))
    def top(s, bottom, sleeve, neck=.93, open_=None, back=None, drop=.10):
        f = (s.ty - bottom) * s.tl; f = np.where(s.isleg & (s.ty < .15), np.minimum(f, -.01), f); r = np.hypot(s.x - .0, s.z); aw = ss(.22, .60, s.S[:, 2] + s.S[:, 3]); f = np.minimum(f, lerp(np.full_like(f, .2), (sleeve - s.arm) * .3, aw)); nk = (r - drop) + (neck - s.ty) * .55; f = np.minimum(f, nk)
        if open_ is not None: f = np.minimum(f, np.where(s.x > -.02, s.az - open_(s.ty), 1))
        if back is not None: f = np.minimum(f, np.where(s.x < .0, back(s.ty, s.az), 1))
        return np.where(s.ishead & (s.ty > 1.02), -1, f)
    def limb_f(s, kind, a, b, side=None):
        t = s.arm if kind == 'arm' else s.leg; on = s.isarm if kind == 'arm' else ((s.S[:, 4] + s.S[:, 5]) > .5); f = np.minimum((t - a), (b - t)) * (.28 if kind == 'arm' else .45); f = np.where(on, f, -1); return f if side is None else np.where((s.z > 0) == (side == 'r'), f, -1)
    def foot(s, a=1.7): return np.where((s.S[:, 4] + s.S[:, 5]) > .5, (s.leg - a) * .45, -1)
    def seg(s, bone, a=0., b=1.): A, B = s.H.J[bone][0], None; c = {'upperarm': 'lowerarm', 'lowerarm': 'hand', 'thigh': 'calf', 'calf': 'foot'}[bone[:-2]] + bone[-2:]; B = s.H.J[c][0]; return A + (B - A) * a, A + (B - A) * b
    def limbring(s, bone, t, w, **k): A, B = s.seg(bone); return s.belt(A + (B - A) * t, nrm(B - A), w, bind=k.pop('bind', None), seg=k.pop('seg', 28), parts=s.parts_of(bone), **k)
    def boots(s, top=1.35, layer='leather', tint='#15110f', sole='#0c0a09', off=.007, trim=None, toe=1.0, heel=.012, claw=None, **k):
        """leg part cut from the calf plus a proper shoe built from convex slices of the foot (no visible toes)"""
        f = np.minimum(s.foot(top), (2.12 - s.leg) * .45); s.garment(f, layer, tint, off, tile=k.get('tile', .2), smooth=8, trim=None, thick=.006, **{q: v for q, v in k.items() if q != 'tile'}); s.hide |= (s.leg > 1.9) & ((s.S[:, 4] + s.S[:, 5]) > .5)
        if trim: 
            for sd in 'lr': A, B = s.seg(f'calf_{sd}'); s.limbring(f'calf_{sd}', top - 1 + .01, .016, thick=.007, layer=trim['layer'], tint=trim['tint'], only=[f'calf_{sd}'])
        for sd in 'lr':
            m = (s.S[:, 4 if sd == 'l' else 5] > .5) & (s.leg > 1.72); q = s.P[m]; an, ba = s.H.head(f'foot_{sd}'), s.H.head(f'ball_{sd}'); d = ba - an; d[1] = 0; d = nrm(d); r = np.array([-d[2], 0, d[0]]); L = q @ d; lo, hi = L.min(), L.max(); from scipy.spatial import ConvexHull; n = 22; G = []; ctr = []; ts = np.linspace(0, 1, 15)
            for t in ts:
                x = lerp(lo - .004 * s.u, hi + .006 * s.u, t); w = .013 * s.u; g = q[np.abs(L - x) < w]
                while len(g) < 12: w *= 1.4; g = q[np.abs(L - x) < w]
                topy = lerp(an[1] + .055 * s.u, 9, ss(.42, .5, t)); g = g[g[:, 1] < topy]; p2 = np.stack([g @ r, g[:, 1]], 1); h = p2[ConvexHull(p2).vertices]; c = h.mean(0); a = np.arctan2(h[:, 1] - c[1], h[:, 0] - c[0]); h = h[np.argsort(a)]; h = resample(np.c_[h, h[:, :1] * 0], n, True)[:, :2]; c = h.mean(0); a = np.arctan2(h[:, 1] - c[1], h[:, 0] - c[0]); h = np.roll(h, -np.argmin(np.abs(a + np.pi / 2)), 0); h = smooth_path(h, True, 2); e = 1. if .06 < t < .95 else .86 if t < .5 else .80 * toe; h = c + (h - c) * e + nrm(h - c) * (off + .003) * s.u * e; h[:, 1] = np.maximum(h[:, 1], .012 * s.u); G.append(d * x + r * h[:, :1] + np.array([0, 1., 0]) * h[:, 1:2] + (an - d * (an @ d) - r * (an @ r) - np.array([0, an[1], 0])) * 0); ctr.append(c)
            G = np.array(G); G[1:-1] = .5 * G[1:-1] + .25 * (G[:-2] + G[2:]); V = np.concatenate([G.reshape(-1, 3), [G[0].mean(0), G[-1].mean(0) + d * .006 * s.u]]); T = []
            for i in range(len(ts) - 1):
                for j in range(n): a = i * n + j; b = i * n + (j + 1) % n; T += [[a, b, b + n], [a, b + n, a + n]]
            e = (len(ts) - 1) * n; T += [[(j + 1) % n, j, len(V) - 2] for j in range(n)] + [[e + j, e + (j + 1) % n, len(V) - 1] for j in range(n)]; T = np.array(T); N = mh.normals(V, T)
            if ((V - V.mean(0)) * N).sum() < 0: T = T[:, ::-1]; N = -N
            hp = s.P[m]; s.add(V, T, layer, tint, np.stack([V @ d, V[:, 1] + V @ r], 1) / (k.get('tile', .2) * s.u), N, surf=True)
            o = G[:, :, :]; Lp = np.concatenate([o[:, np.argmax(o @ r, 1)[0]] * 0 + np.array([g[np.argmax(g @ r)] for g in o]), np.array([g[np.argmin(g @ r)] for g in o])[::-1]]); Lp[:, 1] = 0; c = Lp.mean(0); Lp = smooth_path(resample(Lp, 30, True), True, 2); Lp = c + (Lp - c) * 1.03 + nrm(Lp - c) * .003 * s.u; nn = len(Lp); hx = Lp @ d; hy = np.where(hx < lo + .30 * (hi - lo), heel, 0.) * s.u; V = []
            for sc, y in ((.97, .026), (1., .020), (1., .002), (.95, 0.)): W_ = c + (Lp - c) * sc; W_[:, 1] = y * s.u + (hy if y > .01 else 0); V.append(W_)
            V = np.vstack(V + [[[c[0], .0005, c[2]]]]); T = []
            for i in range(3):
                for j in range(nn): a = i * nn + j; b = i * nn + (j + 1) % nn; T += [[a, b, b + nn], [a, b + nn, a + nn]]
            T += [[3 * nn + j, 3 * nn + (j + 1) % nn, 4 * nn] for j in range(nn)]; T = np.array(T); N = mh.normals(V, T); q_ = V - V.mean(0)
            if (q_ * N)[:3 * nn].sum() < 0: T = T[:, ::-1]; N = -N
            s.add(V, T, 'worn', sole, V[:, [0, 2]] / .15, N)
    def pl(s, sd, arm=True): return {(2 if sd == 'l' else 3) if arm else (4 if sd == 'l' else 5)}
    def pauldron(s, sd, layer, tint, size=1., rad=(.082, .118, .104), th=80, lift=.012, tilt=0., relief=None, trim=None, lames=0, lamelayer=None, lametint=None, ph=(0, 360), fw=0., nu=26, nv=8, glow=0., tile=.16, outline=None):
        A, B = s.seg(f'upperarm_{sd}'); ax = nrm(B - A); out = nrm(s.outer(sd)); out = rot(np.cross(out, ax), -tilt if sd == 'r' else -tilt) @ out; ax = nrm(ax - (ax @ out) * out); F = np.array([out, ax, np.cross(out, ax)]); c = A + ax * .012 * s.u + out * lift * s.u + np.array([fw, 0, 0]) * s.u; on = [f'upperarm_{sd}', f'clavicle_{sd}']; r = np.array(rad) * size
        for i in range(lames, 0, -1):
            k = 1 - .05 * i; X = s.ellipsoid(c + ax * .047 * i * size * s.u - out * .010 * i * s.u, F, r * [1, k, k], 34, 82, -112, 112, 20, 5); s.shell(X, lamelayer or layer, lametint or tint, None, .006, tile, only=on, trim=trim, flip=c - out * .2)
        X = s.ellipsoid(c, F, r, 1.5, th, ph[0], ph[1], nu, nv, relief); s.shell(X, layer, tint, outline, .008, tile, only=on, trim=trim, flip=c - out * .2, glow=glow, surf=True); return dict(c=c, F=F, r=r * s.u, on=on)
    def on_pauldron(s, p, th, ph, k=1.): t, q = np.radians(th), np.radians(ph); d = np.array([np.cos(t) * p['r'][0], np.sin(t) * np.cos(q) * p['r'][1], np.sin(t) * np.sin(q) * p['r'][2]]) @ p['F']; return p['c'] + d * k, nrm(d)
    def torso_grid(s, a0, a1, t0, t1, off=.012, nu=30, nv=22, **k): return s.wrapgrid([s.cx, s.Y(0), 0], [s.cx, s.Y(1), 0], [1., 0, 0], a0, a1, nu, nv, off, t0, t1, parts=k.pop('parts', {0}), **k)
    def bracer(s, sd, layer, tint, a=.14, b=.90, off=.010, span=180, trim=None, relief=None, outline=None, nu=20, nv=9, tile=.14, glow=0., flare=0.): A, B = s.seg(f'lowerarm_{sd}'); g = s.wrapgrid(A, B, s.outer(sd), -span + (.5 if span > 170 else 0), span - (.5 if span > 170 else 0), nu, nv, lambda p, q: off + flare * (1 - q) ** 2, a, b, 1.4, relief, 3, parts=s.pl(sd)); s.shell(g, layer, tint, outline, .006, tile, only=[f'lowerarm_{sd}'], trim=trim, glow=glow, surf=True, flip=(A + B) / 2)
    def greave(s, sd, layer, tint, a=.08, b=.90, off=.012, span=115, trim=None, relief=None, outline=None, nu=20, nv=12, tile=.18, glow=0.): A, B = s.seg(f'calf_{sd}'); g = s.wrapgrid(A, B, [1, 0, .15 if sd == 'r' else -.15], -span, span, nu, nv, off, a, b, 1.6, relief, 3, parts=s.pl(sd, False)); s.shell(g, layer, tint, outline, .006, tile, only=[f'calf_{sd}'], trim=trim, glow=glow, surf=True, flip=(A + B) / 2)
    def kneecop(s, sd, layer, tint, size=1., trim=None, spike=0., tile=.12): k = s.H.head(f'calf_{sd}'); g = s.ellipsoid(k + [.020 * s.u, .012 * s.u, 0], [[1, .10, 0], [0, 0, 1.], [-.10, 1, 0]], np.array([.064, .062, .076]) * size, 2, 76, 0, 360, 23, 7); s.shell(g, layer, tint, None, .006, tile, only=[f'calf_{sd}', f'thigh_{sd}'], trim=trim, surf=True); (s.spike(np.array([[.078 * size, .012, 0], [.11 * size, .03, 0], [.12 * size, .07 + spike * .5, 0]]) * s.u + k, .016, 'bone' if spike > 1 else layer, tint, f'calf_{sd}') if spike else None)
    def thighplate(s, sd, layer, tint, a=.12, b=.72, span=62, off=.014, trim=None, outline=None, tile=.18): A, B = s.seg(f'thigh_{sd}'); g = s.wrapgrid(A, B, [.75, 0, .66 if sd == 'r' else -.66], -span, span, 16, 12, off, a, b, 2., None, 3, parts=s.pl(sd, False)); s.shell(g, layer, tint, outline, .006, tile, only=[f'thigh_{sd}'], trim=trim, surf=True, flip=(A + B) / 2)
    def beltpoint(s, deg):
        L = s.last; a = np.degrees(np.arctan2(L['D'][:, 2], L['D'][:, 0])); i = np.argmin(np.abs((a - deg + 180) % 360 - 180)); k = len(L['X']) // 2; return L['X'][k, i], L['D'][i]
    def pouch(s, deg, size=(.06, .07, .035), tint='#3a2817', dy=-.03, layer='worn', flap='#4a3420'):
        p, d = s.beltpoint(deg); r = nrm(np.cross([0, 1, 0], d)); F = np.array([r, [0, 1., 0], d]); c = p + d * size[2] * .45 * s.u + np.array([0, dy * s.u, 0]); s.box(c, F, size, layer, tint, 'pelvis'); s.box(c + np.array([0, size[1] * .28 * s.u, 0]) + d * .005 * s.u, F, (size[0] * 1.06, size[1] * .5, size[2] * 1.02), 'leather', flap, 'pelvis'); s.ball(c + d * size[2] * .56 * s.u + [0, size[1] * .10 * s.u, 0], .006 * s.u, 'gold', '#a8843e', 'pelvis', 8, 5)
    def buckle(s, layer='filigree', tint=None, r=.045, gem=None, glow=1., shape=1., spikes=0):
        p, d = s.beltpoint(0); F = np.array([d, [0, 1., 0], np.cross(d, [0, 1., 0])]); g = s.ellipsoid(p - d * .010 * s.u, F, (r * .55, r * shape, r * 1.2), 2, 78, 0, 360, 25, 7); s.shell(g, layer, tint or GOLD, None, .006, .09, bind='pelvis', trim=dict(r=.004, layer='gold', tint=tint or GOLD, it=0)); c = p + d * r * .42 * s.u
        if gem: s.ball(c, r * .42 * s.u, 'gem', gem, 'pelvis', 14, 8, (.55, 1, 1), F, glow=glow); s.sweep(c + np.stack([np.zeros(20), np.cos(np.arange(20) / 20 * TAU), np.sin(np.arange(20) / 20 * TAU)], 1) @ F * r * .46 * s.u, np.tile(d, (20, 1)), .004 * s.u, 'gold', tint or GOLD, .05, 6, True, bind='pelvis')
        for i in range(spikes): a = (i + .5) / spikes * TAU; q = np.array([.3, np.cos(a), np.sin(a)]) @ F; s.spike([p + q * r * .9 * s.u, p + q * r * 1.35 * s.u, p + q * r * 1.75 * s.u], .011, 'gold', tint or GOLD, 'pelvis', 6)
        return p, d
    def beads(s, c, n, count, r, layer='wood', tint='#5a2f1a', drop=.06, only=('spine_03', 'neck_01'), parts=(0, 1), alt=None):
        """necklace of beads lying on the chest"""
        n = nrm(np.asarray(n, float)); e1 = nrm(np.array([1., 0, 0]) - n[0] * n); e2 = np.cross(n, e1); a, R, D = s.section(np.asarray(c, float), e1, e2, 90, True, r * .8 * s.u, False, parts); P = c + D * R[:, None]; P = P + np.array([0, -1, 0]) * (drop * s.u * np.clip(np.cos(a), 0, 1)[:, None] ** 2); Q = resample(P, count, True)
        for i, q in enumerate(Q): j = i == np.argmin(np.linalg.norm(Q - Q[np.argmax(Q[:, 0])], axis=1)); s.ball(q, r * (1.5 if j else 1) * s.u, (alt[0] if alt and i % alt[2] == 0 else layer), (alt[1] if alt and i % alt[2] == 0 else tint), None, 10, 7, only=list(only))
        return Q
    def cape(s, name, tint, tint2=None, layer='cloth', width=.36, length=1.18, y=1.0, segs=7, chains=4, trim=None, flare=.30, ragged=0., parent='spine_03', clasp=None, tile=.3, mix=None, glow=0.):
        zs = np.linspace(-1, 1, 13); top = []
        for z in zs: p = np.array([s.cx - .02 * s.u, s.Y(y) - .045 * s.u * z * z, z * width * .5 * s.u]); t = s.radius(p[None], np.array([[-1., .0, 0]]), parts={0, 2, 3} if abs(z) > .8 else {0}); d = t[0] if np.isfinite(t[0]) else .07 * s.u; top.append(p + [-d - .012 * s.u, 0, 0])
        top = smooth_path(np.array(top), False, 3); s.panel(name, top, [-.10, -1, 0], length, parent, segs, chains, layer=layer, tint=tint, tint2=tint2, mix=mix or ((lambda u, v: ss(.35, 1, v)) if tint2 else None), out=[-1, 0, 0], nu=15, nv=20, flare=flare, trim=trim, ragged=ragged, tile=tile, stiff=.10, rad=.06, glow=glow)
        if clasp: 
            for i in (0, -1): s.ball(top[i], .026 * s.u, 'filigree', clasp, parent, 12, 8, (.6, 1, 1)); 
        return top
    def skirtpanel(s, name, a0, a1, length, layer, tint, **k):
        L = s.last; a = np.degrees(np.arctan2(L['D'][:, 2], L['D'][:, 0])); o = np.argsort(a); X = L['X'][1][o]; A = a[o]; A = np.r_[A - 360, A, A + 360]; X = np.vstack([X, X, X]); m = np.stack([np.interp(np.linspace(a0, a1, 9), A, X[:, q]) for q in range(3)], 1); d = m.mean(0) - [s.cx, m[:, 1].mean(), 0]; d = nrm(d * [1, 0, 1]); m = m + d * k.pop('push', .010) * s.u + [0, k.pop('up', .012) * s.u, 0]; fl = k.pop('slope', .10); return s.panel(name, m, [d[0] * fl, -1, d[2] * fl], length, 'pelvis', k.pop('segs', 4), k.pop('chains', 2), layer=layer, tint=tint, out=d, **k)
    def outer(s, sd): return np.array([.05, .70, .70 if sd == 'r' else -.70])      # outward direction on the A-posed arm
def hairline(r, lift=0., peak=.05):
    """natural hairline: height above which hair grows, as a function of front/back position on the skull (skull units, see Hair.scalp)"""
    return r[:, 1] - np.interp(r[:, 0], [-1.1, -.75, -.42, -.15, .08, .30, .50, .72, .92, 1.2], [-1.05, -1.0, -.86, -.44, -.36, -.16, .03, .13, .16, .18]) - lift + peak * np.exp(-(r[:, 2] / .10) ** 2) * (r[:, 0] > .5) - .03 * np.sin(r[:, 2] * 14) * (r[:, 0] > .4)
GOLD = '#b8903f'; DGOLD = '#7d5c26'; STEEL = '#aeb6c2'; IRON = '#5a5f69'

def masaru():
    K = Body(dict(gender=1, muscle=1, weight=.38, height=.58, prop=.85, race={'asian': 1.}, mods={**muscle(.55), 'head/head-scale-vert-decr': .15, 'chin/chin-width-incr': .25, 'chin/chin-bones-incr': .4, 'cheek/l-cheek-bones-incr': .5, 'nose/nose-scale-depth-incr': .35, 'nose/nose-hump-incr': .35, 'nose/nose-width2-decr': .3, 'eyebrows/eyebrows-angle-down': .5, 'eyebrows/eyebrows-trans-down': .3, 'eyes/l-eye-height2-decr': .3, 'mouth/mouth-scale-horiz-decr': .1, 'head/head-fat-decr': .4, 'head/head-rectangular': .25}), ripped=.8)
    H = K.H; u = K.u; BLK = '#17151a'; RED = '#5e0f16'; CRIM = '#8a141c'; BONE = '#b9ab90'
    def pleat(P): a = np.arctan2(P[:, 2] - np.sign(P[:, 2]) * .11 * u, P[:, 0]); return .010 + .050 * ss(.05, .75, K.leg) * ss(1.42, 1.15, K.leg) * (1 + .32 * np.sin(a * 9)) * ss(.0, .3, K.leg)
    K.garment(K.pants(.13, 1.38), 'cloth', '#1b1920', pleat, tile=.16, smooth=8, tint2='#3a0d12', mix=lambda Q: ss(.62, .42, Q[:, 1] / u) * .8, trim=dict(r=.004, layer='leather', tint='#0d0b0d'))
    K.garment(np.minimum(K.top(.10, -.9, .9), (.52 - K.ty) * K.tl), 'wrap', BONE, .005, tile=.24, smooth=3, trim=None)
    K.garment(K.top(.06, .12, .98, open_=lambda t: .018 + .115 * ss(.10, .95, t), drop=.085), 'silk', RED, .013, tile=.26, smooth=9, thick=.008, margin=.03, trim=dict(r=.0085, layer='leather', tint='#0f0c0f', flat=.55, lift=.003))
    # obi, cord and armoured skirt
    y = K.Y(.115); K.belt([K.cx, y, 0], [.10, 1, 0], .105, .010, 'silk', '#0e0d11', .2, bulge=.004, edge=dict(r=.004, layer='gold', tint=DGOLD)); K.belt([K.cx, y + .004, 0], [.10, 1, 0], .022, .012, 'cord', CRIM, .05, bulge=.004)
    fr = K.last; f = np.array([np.nanmax(fr['X'][..., 0]), y - .006, 0]); K.ball(f + [.002, 0, 0], .021 * u, 'filigree', GOLD, None, 14, 8, (.55, 1, 1), tile=.07); K.ball(f + [.012 * u, 0, 0], .010 * u, 'gem', '#ff3344', None, 12, 7, (.6, 1, 1), glow=1.)
    for i, (z, dy) in enumerate(((.014, .15), (-.012, .19))): a = f + [.004, -.012, z * u]; K.strand(f'cord{i}', [a, a + [.03 * u, -dy * u * .5, z * .3], a + [.03 * u, -dy * u, z * .5]], 'pelvis', lambda t: .0055 + .005 * (t > .82), 3, 'cord', CRIM, 6, .04, stiff=.12)
    xs = fr['X'][0]; ang = np.degrees(np.arctan2(fr['D'][:, 2], fr['D'][:, 0]))
    for i, (a0, a1, L) in enumerate(((14, 44, .20), (50, 86, .24), (92, 128, .24), (134, 170, .22), (-44, -14, .20), (-86, -50, .24), (-128, -92, .24), (-170, -134, .22))):
        m = np.array([[np.interp(q, ang[np.argsort(ang)], xs[np.argsort(ang), k]) for k in range(3)] for q in np.linspace(a0, a1, 7)]); d = nrm(m.mean(0) - [K.cx, m[:, 1].mean(), 0]); m = m + d * .012 * u + [0, .02 * u, 0]; K.panel(f'tasset{i}', m, [d[0] * .22, -1, d[2] * .22], L, 'pelvis', 2, 1, layer='scale', tint='#3b0d12' if i % 2 else '#1a171c', tile=.17, out=d, nu=7, nv=9, width=lambda v: 1.0 + .22 * v, trim=dict(r=.005, layer='gold', tint=DGOLD), stiff=.6, rad=.05)
    # shoulder guards: five overlapping lames per side
    for sd in 'lr':
        A, B = K.seg(f'upperarm_{sd}'); rf = K.outer(sd)
        for i in range(5):
            v0 = -.20 + i * .155; g = K.wrapgrid(A, B, rf, -74 + i * 2, 74 - i * 2, 16, 5, off=lambda a, b, i=i: .022 + .0035 * i + .010 * b + .006 * np.cos((a - .5) * np.pi), v0=v0, v1=v0 + .21, sm=2.5, hull=3, parts={0, 2 if sd == 'l' else 3}); K.shell(g, 'scale' if i else 'filigree', ('#3b0d12', '#1c191f')[i % 2] if i else '#2a2226', thick=.006, tile=.15, bind=None, only=[f'upperarm_{sd}', f'clavicle_{sd}'], trim=dict(r=.0036, layer='gold', tint=DGOLD, it=0))
        # armoured sleeves
        K.garment(K.limb_f('arm', .62, 1.93, sd), 'cloth', '#131116', .006, tile=.13, smooth=5, trim=dict(r=.004, layer='leather', tint='#2a0a0d'))
        A, B = K.seg(f'lowerarm_{sd}')
        for i, a in enumerate((-52, -18, 16, 50)): g = K.wrapgrid(A, B, rf, a - 13, a + 13, 7, 12, off=lambda p, q: .008 + .005 * np.cos((p - .5) * np.pi), v0=.16, v1=.88, sm=1.2, parts=K.parts_of(f'hand_{sd}')); K.shell(g, 'steel', '#4c4650', lambda p, q: .5 - np.abs(p - .5) - .22 * ss(.8, 1, q) - .22 * ss(.2, 0, q), .004, .14, only=[f'lowerarm_{sd}'], trim=dict(r=.0022, layer='gold', tint=DGOLD, sides=4, it=1))
        for t in (.12, .52, .92): K.limbring(f'lowerarm_{sd}', t, .020, thick=.007, layer='worn', tint='#3a1114', only=[f'lowerarm_{sd}'])
        g = K.wrapgrid(H.head(f'hand_{sd}'), H.head(f'middle_01_{sd}'), rf, -58, 58, 10, 8, off=.007, v0=.05, v1=1.02, sm=1.4, body=True, parts=K.parts_of(f'hand_{sd}')); K.shell(g, 'filigree', '#4a3a26', lambda p, q: .48 - np.abs(p - .5) * (1 + .3 * q), .004, .09, only=[f'hand_{sd}'], trim=dict(r=.0022, layer='gold', tint=DGOLD, sides=4, it=1))
        # greaves
        K.boots(1.30, 'cloth', '#17141a', tile=.12, trim=dict(layer='worn', tint='#2a0a0d')) if sd == 'l' else None
        A, B = K.seg(f'calf_{sd}'); 
        for i, a in enumerate((-40, 0, 40)): g = K.wrapgrid(A, B, [1, 0, .12 if sd == 'r' else -.12], a - 19, a + 19, 9, 14, off=lambda p, q: .010 + .008 * np.cos((p - .5) * np.pi), v0=.13, v1=.86, sm=1.6, parts=K.parts_of(f'calf_{sd}')); K.shell(g, 'steel', '#3d3740', lambda p, q: .5 - np.abs(p - .5) - .3 * ss(.86, 1, q) - .3 * ss(.14, 0, q), .005, .16, only=[f'calf_{sd}'], trim=dict(r=.0028, layer='gold', tint=DGOLD, sides=4, it=1))
        for t in (.28, .74): K.limbring(f'calf_{sd}', t, .022, thick=.008, layer='worn', tint='#3a1114', only=[f'calf_{sd}'])
        k = H.head(f'calf_{sd}'); g = K.ellipsoid(k + [.022 * u, .01 * u, 0], [[1, .12, 0], [0, 0, 1.], [-.12, 1, 0]], (.060, .062, .074), 4, 74, 0, 360, 25, 7); K.shell(g, 'filigree', '#5b4420', None, .006, .12, only=[f'calf_{sd}', f'thigh_{sd}'], trim=dict(r=.004, layer='gold', tint=DGOLD, it=0))
    # neck cord with a crimson magatama
    c = H.head('neck_01') + [0, -.005 * u, 0]; 
    K.belt(c + [.02 * u, -.03 * u, 0], [-.55, 1, 0], .010, .007, 'cord', '#1a1216', .03, seg=48, only=['spine_03', 'neck_01'], surf=False, parts=(0, 1)); q = K.last['X'][2][np.argmax(K.last['X'][2][:, 0])]; K.ball(q + [.006, -.022 * u, 0], .015 * u, 'gem', '#ff2a3c', None, 12, 8, (.5, 1.2, .9), glow=.9, only=['spine_03'])
    # scabbard at the left hip
    s0 = np.array([K.cx + .10 * u, y + .02 * u, -.205 * u]); d = nrm(np.array([-.78, -.30, -.16])); P = np.array([s0 + d * t * .80 * u + np.array([0, 1, 0]) * .055 * u * (2 * t - 1) ** 2 for t in np.linspace(-.12, 1, 22)]); K.sweep(P, [0, 0, 1.], .0185 * u, 'leather', '#1a0608', .14, 10, flat=.62, bind='pelvis', rough=.35)
    for t in (0, 5, 21): K.sweep(P[max(0, t - 1):t + 2] if t < 21 else P[-3:], [0, 0, 1.], .0215 * u, 'filigree', GOLD, .06, 10, flat=.66, bind='pelvis')
    W.katana(K)
    # ---- face and hair ----
    R = Hair(K, '#17120f', '#2a1c17'); line = lambda r: np.minimum(hairline(r, .02), .74 - np.abs(r[:, 2]) - .25 * np.clip(-r[:, 1], 0, 1))
    tie = R.ctr + np.array([-.088, .080, 0]) * R.u; fl = lambda p, r, t: nrm(tie - p) + np.array([0, .25, 0]) * (1 - t)
    p, n, r = R.scalp(900, line); R.grow(p, n, fl, .16 * R.u, 8, .0032, .0115, lens=np.linalg.norm(tie - p, axis=1) * 1.06)
    st = K.strand('pony', [tie + [.004, -.004, 0], tie + np.array([-.060, .045, 0]) * R.u, tie + np.array([-.115, -.02, 0]) * R.u, tie + np.array([-.130, -.20, 0]) * R.u, tie + np.array([-.11, -.38, 0]) * R.u], 'head', lambda t: .006 * (1 - t) + .001, 5, 'fur', '#0d0a09', 5, stiff=.18, rad=.05); R.tail(st, 130, .012, .030, wide=.0125, fluff=.8); K.sweep(np.array([tie + np.array([.012, -.010, 0]) * R.u, tie + np.array([-.022, .016, 0]) * R.u]), [0, 0, 1.], .022 * R.u, 'cord', CRIM, .05, 10, bind='head')
    fr = lambda r: np.where((r[:, 0] > .45) & (np.abs(r[:, 2]) > .22) & (np.abs(r[:, 2]) < .62), np.minimum(line(r), .13 - line(r)), -1); p, n, r = R.scalp(34, fr); sg = np.where(p[:, 2] >= 0, 1., -1.); R.grow(p, n, lambda q, r, t: np.stack([.55 - .75 * t + 0 * q[:, 0], .55 - 2.6 * t + 0 * q[:, 0], sg * (.85 - .75 * t)], 1), .1, 10, .005, .0055, vr=(1, 2), lens=(.06 + .07 * R.rng.random(len(p))) * R.u); R.lashes()
    sk = H.skin(K.hide); gear, hm = finalize(K, R, 'masaru', {}, sk); F = Paint(H, sk); F.base('#c08a63', '#a23c2a', '#8c5a3e', veins=.5); F.torso(); F.stubble('#241a15', .52, .5); F.mouth('#94574b', .45); F.brows('#120c0a', 1.1, -.35, .15); F.scalp(hairline, '#17110e', .80); ex, ey, ez = F.ex, F.ey, F.ez; h = F.hu
    F.scar([[ex + .02, ey + .040 * h, ez - .010 * h], [ex + .01, ey + .012 * h, ez + .001 * h], [ex + .01, ey - .020 * h, ez + .006 * h], [ex, ey - .048 * h, ez + .016 * h]], .0032); F.scar([[.12 * u, K.Y(.80), -.03 * u], [.13 * u, K.Y(.72), .05 * u], [.11 * u, K.Y(.66), .12 * u]], .005); F.dirt(.22); F.finish(TEX('masaru_skin.webp'), npath=TEX('masaru_normal.jpg')); eye_texture(TEX('masaru_eye.webp'), '#7a1518', '#1a0405', .35)
    return export(K, sk, gear, hm, 'masaru', dict(glow='#ff2233'), R)

def done(K, R, name, glow, paint, eye, **meta):
    sk = K.H.skin(K.hide); gear, hm = finalize(K, R, name, {}, sk); F = Paint(K.H, sk); paint(F); F.finish(TEX(name + '_skin.webp'), npath=TEX(name + '_normal.jpg')); eye_texture(TEX(name + '_eye.webp'), *eye); return export(K, sk, gear, hm, name, dict(glow=glow, **meta), R)
def folds(K, amp=.030, a=.05, b=1.35, base=.008, n=8): return lambda P: base + amp * ss(a, a + .6, K.leg) * ss(b, b - .3, K.leg) * (1 + .34 * np.sin(np.arctan2(P[:, 2] - np.sign(P[:, 2]) * .11 * K.u, P[:, 0]) * n + 5 * K.leg))
FEM = {'stomach/stomach-tone-incr': .7, 'armslegs/l-upperarm-shoulder-muscle-incr': .3, 'armslegs/l-upperleg-muscle-incr': .3}

def veska():
    K = Body(dict(gender=0, muscle=.82, weight=.34, height=.60, prop=.9, cup=.42, firm=.95, race={'caucasian': .6, 'asian': .4}, mods={**FEM, 'eyes/l-eye-corner2-up': .7, 'cheek/l-cheek-bones-incr': .5, 'chin/chin-width-decr': .3, 'eyebrows/eyebrows-angle-down': .35, 'nose/nose-scale-horiz-decr': .3}), ripped=.35, head=1.07)
    H = K.H; u = K.u; V1 = '#2a1840'; BL = '#15131b'; ST = '#565468'; tr = dict(r=.0035, layer='steel', tint='#4a4658', it=1)
    K.garment(np.where(K.isarm | K.ishead, -1, np.minimum(.30 * K.tl + 9 * 0 + (1.02 - K.ty) * K.tl, np.where(K.leg > .05, (1.5 - K.leg) * .45, 1))), 'hide', '#241f31', .004, tile=.17, smooth=3, trim=None)
    K.garment(K.top(.02, .16, 1.0, drop=.060), 'hide', '#201a2e', .0055, tile=.15, smooth=4, trim=dict(r=.004, layer='leather', tint=BL))
    for sg in (-1, 1): g = K.torso_grid(sg * 8, sg * 74, .16, .60, .009, 12, 16, sm=1.6); K.shell(g, 'quilt', '#31234a', lambda a, b: .5 - np.abs(a - .5) - .16 * ss(.7, 1, b) * a, .004, .10, only=['spine_01', 'spine_02', 'spine_03'], trim=tr, surf=True)
    y = K.Y(.10); K.belt([K.cx, y + .045 * u, 0], [.06, 1, 0], .12, .009, 'emboss', '#1c1722', .16, bulge=.003, edge=dict(r=.0035, layer='steel', tint=ST)); K.belt([K.cx, y - .012, 0], [.05, 1, .10], .038, .009, 'worn', '#3a2b36', .12); K.buckle('filigree', '#6a6480', .034, '#a24bff', .9)
    for d, s_ in ((58, (.055, .065, .032)), (92, (.05, .075, .03)), (-62, (.06, .06, .034)), (150, (.07, .055, .034))): K.pouch(d, s_, '#251d28', -.028, flap='#33283a')
    for sg in (-1, 1): K.skirtpanel(f'side{sg}', sg * 100 - 30, sg * 100 + 30, .42, 'cloth', V1, tint2='#0e0b14', mix=lambda a, b: ss(.3, 1, b), ragged=.10, tile=.16, trim=None, segs=3, slope=.18)
    for i, (a, L) in enumerate(((168, .86), (196, .98))): K.skirtpanel(f'tail{i}', a - 9, a + 9, L, 'silk', '#4a2478', tint2='#150a26', mix=lambda a, b: ss(.2, 1, b), width=lambda v: 1 + .5 * v, tile=.2, segs=6, chains=1, stiff=.08, ragged=.06, slope=.2)
    K.belt([K.cx, K.Y(.62), 0], [0, .62, .78], .036, .007, 'worn', '#2b2230', .12, parts={0}); K.belt([K.cx, K.Y(.60), 0], [0, .80, -.60], .026, .007, 'leather', '#1a1620', .12, parts={0}, surf=False)
    # cowl, hood and mask
    nk = H.head('neck_01'); hc = lerp(H.head('head'), H.tail('head'), .55); r1 = np.array([1., 0, 0])
    for i, (r, t0, t1, tn) in enumerate(((.012, .80, 1.10, '#1b1626'), (.022, .90, 1.20, '#251c38'))): g = K.wrapgrid([K.cx - .005 * u, K.Y(t0), 0], [K.cx + .018 * u, K.Y(t1), 0], r1, -179.5, 179.5, 34, 11, lambda a, b, r=r: r + .010 * np.sin(a * TAU * 5 + b * 6) * (1 - b) + .007 * np.cos(b * 13 + 3 * a), 0, 1, 2., parts={0, 1}, hull=3); K.shell(g, 'cloth', tn, lambda a, b: b - .10 - .12 * (1 - np.cos(a * TAU)) * (i == 0) - .06 * np.sin(a * TAU * 3) * .4, .006, .13, only=['spine_03', 'neck_01'], surf=True)
    F_ = np.array([nrm([-1, .18, 0]), nrm([.18, 1, 0]), [0, 0, 1.]]); hr = .1 * 1.07 * u
    X = K.ellipsoid(hc + np.array([.004, -.022, 0]) * u, F_, np.array([.135, .152, .112]) * 1.05, 2, 112, 0, 360, 40, 20, lambda a, b: .035 * np.exp(-((b - 1) / .18) ** 2) + .045 * np.maximum(0, np.cos(a * TAU)) ** 6 * b + .012 * np.sin(a * TAU * 5) * np.sin(b * 6)); K.shell(X, 'cloth', '#1a1526', lambda a, b: .985 - b - .20 * ss(.55, 1, np.abs(np.cos(a * np.pi - np.pi / 2)) * 0 + np.maximum(0, -np.cos(a * TAU))), .010, .14, only=['head'], bind='head', trim=dict(r=.0045, layer='steel', tint='#5c5478', it=2), surf=True)
    e = H.eye('r')[0]; g = K.wrapgrid([hc[0] - .012 * u, e[1] - .012 * u, 0], [hc[0] + .004 * u, e[1] - .165 * u, 0], r1, -98, 98, 30, 14, lambda a, b: .0055 + .010 * np.exp(-((a - .5) / .07) ** 2) * ss(.75, .35, b), 0, 1, .9, hull=3, body=True, parts={1}); K.shell(g, 'quilt', '#1f1930', lambda a, b: b - .20 * np.exp(-((np.abs(a - .5) - .17) / .10) ** 2) - .02 + .1 * np.abs(a - .5), .004, .075, bind='head', trim=dict(r=.003, layer='steel', tint='#6a6288', it=2), surf=True, flip=hc - [.05 * u, .08 * u, 0]); K.hide |= (K.S[:, 1] > .4) & (K.P[:, 1] < e[1] - .062 * u) & (K.P[:, 0] > hc[0] + .025 * u) & (K.P[:, 1] > e[1] - .15 * u)
    # asymmetric shoulder of layered blades, bracers with fins
    p = K.pauldron('l', 'feather', ST, 1.05, lames=3, lametint='#3f3d50', trim=tr, tile=.13)
    for t in (22, 44, 66): c, d = K.on_pauldron(p, t, 200); K.spike([c, c + d * .05 * u + [0, .012 * u, 0], c + d * .085 * u + [-.01 * u, .035 * u, 0]], .012, 'steel', '#6b6884', None, 5, only=p['on'], flat=.4)
    K.pauldron('r', 'hide', '#2b2440', .78, trim=tr, th=70)
    for sd in 'lr':
        K.garment(K.limb_f('arm', .60, 1.95, sd), 'wrap', '#2c2738', .004, tile=.13, smooth=3); K.bracer(sd, 'steel', '#3c3a4c', .16, .86, .009, 78, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .20 * ss(.6, 1, b)); K.garment(K.limb_f('arm', 1.93, 2.62, sd), 'leather', '#14111a', .0025, tile=.08, smooth=1, trim=None); A, B = K.seg(f'lowerarm_{sd}'); o_ = nrm(K.outer(sd))
        for t in (.30, .48, .66): c = A + (B - A) * t + o_ * .052 * u; K.spike([c, c + o_ * .026 * u - (B - A) * .06, c + o_ * .038 * u - (B - A) * .16], .011, 'blade', '#a9a6c0', f'lowerarm_{sd}', 5, flat=.35)
        K.limbring(f'thigh_{sd}', .30, .030, thick=.007, layer='worn', tint='#2b2230', only=[f'thigh_{sd}']); K.limbring(f'thigh_{sd}', .44, .022, thick=.007, layer='leather', tint='#1b1722', only=[f'thigh_{sd}'])
        A, B = K.seg(f'thigh_{sd}'); s2 = nrm(np.array([.35, 0, 1. if sd == 'r' else -1.]))
        for i in range(3): c = A + (B - A) * .30 + rot([0, 1, 0], (i - 1) * 17) @ s2 * .098 * u; K.spike([c + [0, .035 * u, 0], c + [0, -.03 * u, 0], c + [0, -.075 * u, 0]], .0085, 'blade', '#b8b4cc', f'thigh_{sd}', 4, flat=.4); K.ball(c + [0, .045 * u, 0], .009 * u, 'steel', ST, f'thigh_{sd}', 8, 5)
        K.greave(sd, 'steel', '#35334a', -.02, .84, .010, 64, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .30 * ss(.75, 1, b) - .25 * ss(.2, 0, b)); K.kneecop(sd, 'filigree', '#5a5672', .82, tr)
        for t in (.30, .62): K.limbring(f'calf_{sd}', t, .020, thick=.008, layer='worn', tint='#2e2434', only=[f'calf_{sd}'])
    K.boots(1.12, 'leather', '#1a161f', off=.006, trim=dict(layer='steel', tint=ST), toe=.7)
    for sd in 'lr': W.dagger(K, sd)
    R = Hair(K, '#130f18', '#5a2f8a'); fr = lambda r: np.where((r[:, 0] > .4) & (np.abs(r[:, 2]) < .62), np.minimum(hairline(r), .30 - hairline(r)), -1); p, n, r = R.scalp(60, fr); sg = np.where(p[:, 2] >= .0, 1., -1.); R.grow(p, n, lambda q, r, t: np.stack([.5 - .85 * t + 0 * q[:, 0], .4 - 2.2 * t + 0 * q[:, 0], sg * (1.1 - .6 * t)], 1), .1, 9, .004, .0075, vr=(1, 2), lens=(.07 + .06 * R.rng.random(len(p))) * R.u, glow=.05); R.lashes(amount=1.4)
    def paint(F):
        F.base('#d6a98c', '#b04a40', '#a87458', contrast=.8); F.mouth('#a04a50'); F.brows('#17101a', .85, -.45, .5); F.scalp(hairline, '#15101a', .9); m = F.isface * np.exp(-(((F.fz - F.dez) / .030) ** 2 + ((F.fy + .002) / .013) ** 2) ** 1.6); F.mix('#120c18', np.clip(m * 1.15, 0, .92)); ex, ey, ez = F.ex, F.ey, F.ez; h = F.hu
        for sg in (-1, 1): a, t = F.line([[ex, ey - .014 * h, sg * (ez + .002 * h)], [ex - .002, ey - .034 * h, sg * (ez + .004 * h)]], .0035); F.mix('#1a0f26', a * .9)
        F.glow = np.where((F.isface) & (np.abs(F.fy - .055) < .0016 * (1 - F.az / .05)) & (F.az < .045), .8, 0); F.dirt(.10)
    return done(K, R, 'veska', '#a24bff', paint, ('#9a5cff', '#1a0a30', .55))

def rhakor():
    K = Body(dict(gender=1, muscle=1, weight=.58, height=.66, prop=.8, race={'caucasian': .45, 'african': .55}, mods={**muscle(.95), 'neck/neck-scale-horiz-incr': .5, 'head/head-square': .4, 'chin/chin-width-incr': .5, 'chin/chin-prominent-incr': .4, 'chin/chin-jaw-drop-incr': .2, 'eyebrows/eyebrows-trans-down': .5, 'eyebrows/eyebrows-angle-down': .7, 'forehead/forehead-trans-forward': .3, 'nose/nose-hump-incr': .4, 'nose/nose-width1-incr': .4, 'cheek/l-cheek-bones-incr': .6, 'eyes/l-eye-height2-decr': .4}), ripped=1.0, hands=1.12)
    H = K.H; u = K.u; BR = '#8a5a2a'; DB = '#4d2f16'; LE = '#2c190f'; RD = '#5c130d'; tr = dict(r=.005, layer='gold', tint='#6e451d', it=1)
    K.garment(K.pants(.07, 1.30), 'worn', '#2a1a13', folds(K, .026), tile=.22, smooth=6); y = K.Y(.075); K.belt([K.cx, y + .02 * u, 0], [.08, 1, 0], .115, .013, 'emboss', '#3d2213', .19, bulge=.005, edge=dict(r=.005, layer='gold', tint=BR)); K.belt([K.cx, y - .036 * u, 0], [.08, 1, .06], .035, .012, 'worn', '#24140c', .12)
    K.belt([K.cx, y + .012 * u, 0], [.08, 1, 0], .05, .016, 'worn', '#2a170d', .14); K.buckle('gold', BR, .074, '#ff7a22', 1., 1.05, 8)
    for i, d in enumerate((58, 84, 110, -58, -84, -110)): K.skirtpanel(f'strip{i}', d - 11, d + 11, .36, 'emboss', '#3a2012', tile=.15, segs=3, chains=1, trim=dict(r=.004, layer='gold', tint=BR), slope=.24, stiff=.22)
    K.skirtpanel('front', -27, 27, .62, 'cloth', RD, tint2='#170605', mix=lambda a, b: ss(.35, 1, b), ragged=.13, segs=4, slope=.16, width=lambda v: 1 + .1 * v, push=.014); K.skirtpanel('back', 145, 215, .70, 'cloth', RD, tint2='#170605', mix=lambda a, b: ss(.35, 1, b), ragged=.13, segs=5, chains=3, slope=.14)
    for sg in (-1, 1): K.belt([K.cx, K.Y(.66), 0], [0, .64, .77 * sg], .058, .009, 'emboss', '#38200f', .15, parts={0}, bulge=.002, edge=dict(r=.0032, layer='worn', tint='#1c0f08'), only=['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r'])
    c = np.array([K.cx, K.Y(.665), 0]); t = K.radius(c[None], np.array([[1., 0, 0]]), parts={0})[0]; c = c + [t - .004, 0, 0]; F_ = np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.]]); sp = ['spine_03']
    K.shell(K.ellipsoid(c - [.02 * u, 0, 0], F_, (.045, .072, .072), 3, 80, 0, 360, 33, 7), 'filigree', BR, None, .008, .12, only=sp, trim=tr, surf=True); K.ball(c + [.017 * u, 0, 0], .030 * u, 'magma', '#ff9a50', None, 18, 10, (.6, 1, 1), F_, glow=1., tile=.05, only=sp)
    for i in range(6): a = i / 6 * TAU + .52; d = np.array([.12, np.cos(a), np.sin(a)]); K.spike([c + d * .066 * u, c + d * .088 * u, c + d * .108 * u], .010, 'gold', BR, None, 6, only=sp)
    p = K.pauldron('r', 'gold', BR, 1.22, lames=3, trim=tr, lamelayer='emboss', lametint='#3a2012', relief=lambda a, b: .05 * np.abs(np.sin(a * TAU * 4)) * b, lift=.016, tile=.2)
    for ph, th, L in ((178, 48, .19), (150, 40, .15), (206, 40, .15), (120, 58, .10), (236, 58, .10)): c, d = K.on_pauldron(p, th, ph, .97); K.spike([c, c + d * L * .45 * u + [0, L * .10 * u, 0], c + d * L * .8 * u + [0, L * .45 * u, 0], c + d * L * .95 * u + [0, L * .85 * u, 0]], .024, 'bone', '#3b2a20', None, 8, only=p['on'], tint2='#d8b890', twist=6)
    K.pauldron('l', 'emboss', '#38200f', .92, trim=dict(r=.004, layer='gold', tint=BR), th=72)
    for sd in 'lr':
        K.garment(K.limb_f('arm', 1.02, 2.02, sd), 'magma', '#3a241c', .010, tile=.17, smooth=6, glow=1., trim=None); K.bracer(sd, 'gold', BR, .10, .46, .012, 180, tr, relief=lambda a, b: .006 * np.abs(np.sin(a * TAU * 3))); K.bracer(sd, 'gold', DB, .66, .96, .012, 180, tr, flare=.006)
        A, B = K.seg(f'lowerarm_{sd}'); o_ = nrm(K.outer(sd))
        for a in (-40, 0, 40): q = rot(B - A, a) @ o_; c = A + (B - A) * .12 + q * .068 * u; K.spike([c, c + q * .03 * u - (B - A) * .10, c + q * .035 * u - (B - A) * .26], .014, 'bone', '#4a3426', f'lowerarm_{sd}', 6, tint2='#e0c49c')
        K.garment(K.limb_f('arm', 1.96, 2.70, sd), 'worn', '#21130c', .004, tile=.10, smooth=1); g = K.wrapgrid(H.head(f'hand_{sd}'), H.head(f'middle_01_{sd}'), K.outer(sd), -72, 72, 12, 9, lambda a, b: .012 + .006 * b, .08, 1.12, 1.4, parts=K.pl(sd)); K.shell(g, 'gold', BR, lambda a, b: .5 - np.abs(a - .5), .007, .12, only=[f'hand_{sd}'], trim=tr, surf=True)
        for fg in ('index', 'middle', 'ring', 'pinky'): k = H.head(f'{fg}_01_{sd}'); b_ = K.radius(k[None], o_[None], parts=K.pl(sd))[0]; b_ = .02 if not np.isfinite(b_) else b_; K.spike([k + o_ * b_ * .8, k + o_ * (b_ + .016 * u), k + o_ * (b_ + .032 * u)], .012, 'gold', '#a06a30', f'hand_{sd}', 6)
        K.limbring(f'upperarm_{sd}', .52, .030, thick=.007, layer='worn', tint='#2a170d', only=[f'upperarm_{sd}'])
        K.greave(sd, 'gold', BR, .02, .88, .014, 110, tr, relief=lambda a, b: .010 * np.exp(-((a - .5) / .06) ** 2) + .003 * np.sin(b * 22), outline=lambda a, b: .5 - np.abs(a - .5) - .2 * ss(.8, 1, b)); K.kneecop(sd, 'gold', DB, 1.05, tr, .04)
        for t in (.36, .72): K.limbring(f'calf_{sd}', t, .026, thick=.010, layer='worn', tint='#24140c', only=[f'calf_{sd}'])
    K.boots(1.28, 'worn', '#22140e', off=.009, sole='#0e0906', trim=dict(layer='worn', tint='#3d2213'))
    R = Hair(K, '#8a1f0a', '#ff7a1e'); mh_ = lambda r: np.where(np.abs(r[:, 2]) < .20, np.minimum(hairline(r, -.02), .20 - np.abs(r[:, 2])), -1); p, n, r = R.scalp(520, mh_); R.grow(p, n, lambda q, r, t: np.stack([-.55 - .5 * t + 0 * q[:, 0], .9 - .55 * t + .5 * r[:, 0] * 0, r[:, 2] * .9], 1), .1, 8, .003, .0095, vr=(0, 2), lens=(.075 + .075 * np.clip(r[:, 0] + .9, 0, 1.4) + .02 * R.rng.random(len(p))) * R.u, glow=.30)
    R.c2 = '#a8380c'; bf = R.beard(); p, n, r = R.scalp(560, bf); R.grow(p, n, lambda q, r, t: np.stack([.50 - .2 * t + 0 * q[:, 0], -.75 - .5 * t + 0 * q[:, 0], np.where(r[:, 1] > R.lip[1], np.sign(r[:, 2]) * .9, -.55 * r[:, 2])], 1), .1, 7, .003, .0085, vr=(1, 2), lens=(.022 + .055 * np.clip(R.lip[1] - .15 - r[:, 1], 0, .6) * (np.abs(r[:, 2]) < .5) + .010 * R.rng.random(len(p))) * R.u, tint='#45120a'); R.lashes()
    def paint(F):
        F.base('#9a5f3c', '#8f2f1c', '#653a22', contrast=1.1, veins=1.); F.torso('#5a2c1e'); F.mouth('#7d4336', .4); F.brows('#4a130a', 1.5, -.7, .0); F.stubble('#4a180d', .8, .7, dens=.9); F.scalp(lambda r: hairline(r, .0), '#5a1a0e', .62); F.dirt(.34, '#241510')
        w = worley(F.P + .02 * F.n1[:, None], 11 / F.u, 77); ck = ss(.060, .0, w[:, 1] - w[:, 0]); t, _ = K.H.limb(F.P, 'r', 'arm'); arm = ((F.part == 3) | (F.part == 0)) * ss(1.35, .2, np.abs(t)) * (F.P[:, 2] > -.02); reg = np.clip(np.maximum(arm, np.exp(-(((F.P - np.array([K.cx + .12 * F.u, K.Y(.66), 0])) / (.17 * F.u)) ** 2).sum(1))), 0, 1); face = F.isface * (F.side > 0) * ss(.010, .03, F.fz) * ss(-.10, -.055, F.fy) * ss(.012, -.004, F.fy) * .8; m = ck * np.maximum(reg * (F.n1 > -.35), face); F.mix('#1c0a06', np.clip(ss(.20, .0, w[:, 1] - w[:, 0]) * np.maximum(reg, face) * .75, 0, 1)); F.h -= m * .0014 * F.u; F.glow = np.where(m > .25, m, 0)
        F.scar([[.10 * u, K.Y(.52), -.09 * u], [.13 * u, K.Y(.46), -.02 * u], [.12 * u, K.Y(.40), .05 * u]], .006); F.scar([[F.ex, F.ey + .05 * F.hu, -F.ez + .012], [F.ex, F.ey + .01 * F.hu, -F.ez - .006], [F.ex, F.ey - .045 * F.hu, -F.ez - .014]], .004)
    return done(K, R, 'rhakor', '#ff6a1a', paint, ('#d0701a', '#2a0c02', .5))

def bodhan():
    K = Body(dict(gender=1, muscle=.98, weight=.44, height=.60, prop=.85, age=.12, race={'caucasian': .55, 'asian': .35, 'african': .25}, mods={**muscle(.6), 'head/head-oval': .4, 'nose/nose-hump-incr': .5, 'nose/nose-point-down': .3, 'nose/nose-scale-vert-incr': .3, 'eyes/l-eye-scale-incr': .2, 'chin/chin-height-incr': .2, 'cheek/l-cheek-bones-incr': .4, 'ears/l-ear-lobe-incr': 1.}), ripped=.85, hands=1.10)
    H = K.H; u = K.u; SA = '#b45f16'; MA = '#54161c'; GO = '#b98d3a'; WR = '#b7a27c'; tr = dict(r=.004, layer='gold', tint=GO)
    K.garment(K.pants(.10, 1.38), 'cloth', '#6f3412', folds(K, .058, .05, 1.45, .010, 7), tile=.17, smooth=8, tint2='#3c1a0c', mix=lambda Q: ss(.70, .42, Q[:, 1] / u))
    a = np.array([.165, .52 * K.tl / u]); b = np.array([-.075, 1.03 * K.tl / u]); d = (b - a) / np.linalg.norm(b - a); pz = K.z - a[0]; py = K.ty * K.tl / u - a[1]; dg = -(pz * d[1] - py * d[0]); dg = np.where(K.x < 0, dg + .02, dg); base = np.minimum(K.top(.06, .30, 1.06, drop=.058), 9); f = np.minimum(base, dg * .9); K.garment(f, 'cloth', SA, lambda P: .013 + .006 * np.sin(dg * 60) * (dg < .32), tile=.17, smooth=9, thick=.008, margin=.03, trim=None); K.garment(np.minimum(f, .048 - dg), 'brocade', MA, .021, tile=.14, smooth=9, thick=.008, hide=False, trim=dict(r=.004, layer='gold', tint=GO))
    y = K.Y(.115); K.belt([K.cx, y + .01 * u, 0], [.06, 1, 0], .135, .012, 'cloth', MA, .13, bulge=.006, wave=lambda a: .004 * np.sin(a * 5)); K.belt([K.cx, y + .02 * u, 0], [.05, 1, .05], .030, .016, 'cord', '#c08a2e', .055, bulge=.004); K.belt([K.cx, y - .02 * u, 0], [.07, 1, -.05], .024, .016, 'cord', '#c08a2e', .05, bulge=.004); K.buckle('filigree', GO, .044, '#7fb4ff', .9)
    K.skirtpanel('front', -24, 24, .52, 'brocade', MA, trim=tr, tile=.17, segs=4, slope=.15, width=lambda v: 1 - .1 * v, push=.012); K.skirtpanel('back', 150, 210, .50, 'cloth', SA, tint2='#4a200c', mix=lambda a, b: ss(.4, 1, b), tile=.17, segs=4, chains=3, slope=.12)
    for i, (d_, L) in enumerate(((62, .66), (76, .54))): K.skirtpanel(f'sash{i}', d_ - 8, d_ + 8, L, 'cloth', '#6b1d22', tile=.13, segs=5, chains=1, slope=.22, stiff=.08, width=lambda v: 1 + .25 * v, trim=None, tint2=GO, mix=lambda a, b: (b > .92) * 1.)
    K.beads([K.cx + .015 * u, K.Y(.985), 0], [-.42, 1, 0], 30, .0185, 'wood', '#6a3418', .11, alt=('gold', GO, 6))
    for sd in 'lr':
        K.garment(K.limb_f('arm', 1.10, 1.96, sd), 'wrap', WR, .005, tile=.17, smooth=3); K.garment(K.limb_f('arm', 1.98, 2.42, sd), 'wrap', WR, .003, tile=.09, smooth=1)
        for t in (.80, .90): K.limbring(f'lowerarm_{sd}', t, .018, thick=.009, layer='gold', tint=GO, only=[f'lowerarm_{sd}'], bulge=.004)
        K.garment(K.limb_f('leg', 1.30, 2.32, sd), 'wrap', WR, .006, tile=.19, smooth=3); K.limbring(f'calf_{sd}', .34, .026, thick=.009, layer='cord', tint='#7a1f22', only=[f'calf_{sd}']); K.limbring(f'calf_{sd}', .90, .024, thick=.009, layer='gold', tint=GO, only=[f'calf_{sd}'], bulge=.004)
    K.limbring('upperarm_r', .50, .045, thick=.007, layer='filigree', tint=GO, only=['upperarm_r'], edge=dict(r=.004, layer='gold', tint=GO))
    # ring of thunder drums on the back
    c = np.array([K.cx - .285 * u, K.Y(.94), 0]); a = np.arange(40) / 40 * TAU; Rr = .40 * u; P = c + np.stack([a * 0, np.cos(a) * Rr, np.sin(a) * Rr], 1); K.sweep(P, np.tile([1., 0, 0], (40, 1)), .015 * u, 'filigree', GO, .10, 8, True, bind='spine_03'); K.sweep(c + (P - c) * .86, np.tile([1., 0, 0], (40, 1)), .006 * u, 'gem', '#8fc0ff', .1, 6, True, bind='spine_03', glow=.55)
    for i in range(7):
        q = (i - 3) * .62; o_ = c + np.array([0, np.cos(q) * Rr, np.sin(q) * Rr]); n0 = len(K.parts); W.lathe(K, [(0, -.030), (.036, -.030), (.050, -.022), (.054, 0), (.050, .022), (.036, .030), (0, .030)], 'emboss', '#5e1a1c', 16, .08); W.lathe(K, [(.037, -.034), (.052, -.027), (.050, -.020)], 'gold', GO, 16); W.lathe(K, [(.037, .034), (.052, .027), (.050, .020)], 'gold', GO, 16); W.lathe(K, [(0, .0325), (.034, .0315)], 'gem', '#9ccaff', 16, glow=.6)
        for m in K.parts[n0:]: M_ = np.array([[0, 1., 0], [1., 0, 0], [0, 0, 1.]]); m.pos = m.pos @ np.array([[0, 1, 0], [1., 0, 0], [0, 0, -1.]]) + o_; m.nor = m.nor @ np.array([[0, 1, 0], [1., 0, 0], [0, 0, -1.]]); m.joi, m.wei = H.rigid(len(m.pos), 'spine_03')
    for sg in (-1, 1): K.sweep(np.array([[K.cx - .08 * u, K.Y(.90), sg * .07 * u], [K.cx - .19 * u, K.Y(.92), sg * .13 * u], [c[0], K.Y(.94) + .02 * u, sg * .30 * u]]), [0, 1., 0], .010 * u, 'gold', GO, .08, 6, bind='spine_03')
    R = Hair(K, '#1a1310', '#3a2c24'); bf = R.beard(low=1.9); p, n, r = R.scalp(700, bf); R.grow(p, n, lambda q, r, t: np.stack([.40 - .3 * t + 0 * q[:, 0], -.8 - .6 * t + 0 * q[:, 0], np.where(r[:, 1] > R.lip[1], np.sign(r[:, 2]) * .9, -.9 * r[:, 2])], 1), .1, 8, .003, .0085, vr=(0, 2), lens=(.020 + .150 * np.clip(R.lip[1] - .15 - r[:, 1], 0, .6) * (np.abs(r[:, 2]) < .42) + .012 * R.rng.random(len(p))) * R.u); R.lashes()
    def paint(F):
        F.base('#a8703f', '#93402a', '#6e4526', contrast=1., veins=.6, age=.5); F.torso('#5c3322'); F.mouth('#7f4a3c', .4); F.brows('#15100d', 1.45, -.15, .3); F.stubble('#1a1310', .85, .75, dens=.95); F.scalp(lambda r: hairline(r, .02), '#241a15', .30); F.dirt(.14)
        rg = np.random.default_rng(4); g = np.zeros(F.n)
        def bolt(p0, d0, L, w, dep):
            pts = [np.asarray(p0, float)]; d = nrm(np.asarray(d0, float)); k = 6
            for i in range(k):
                d = nrm(d + rg.normal(0, .42, 3)); q = pts[-1] + d * L / k; i_ = K.H.tree.query(q)[1]; q = K.H.v[i_] * .75 + q * .25; pts.append(q)
                if dep and rg.random() < .75: bolt(q, nrm(d + rg.normal(0, .8, 3)), L * .5, w * .7, dep - 1)
            m, t = F.line(pts, w); g[:] = np.maximum(g, m)
        S0 = K.H.head('upperarm_r'); A, B = K.seg('upperarm_r')
        for ang in (0, 60, 130, 200): bolt(S0 + rot(B - A, ang) @ np.array([.02, .07, .03]) * u, B - A, .42 * u, .0042, 2)
        bolt([.10 * u, K.Y(.86), .12 * u], [0, -.6, -1], .26 * u, .0042, 2); bolt([F.ex, F.ey + .075 * F.hu, .004], [0, 1, .5], .10 * u, .0028, 1); bolt([F.ex - .02, F.ey + .02 * F.hu, F.ez + .03], [-.6, .8, .2], .12 * u, .0028, 2); F.mix('#27406a', np.clip(g * .8, 0, 1)); F.glow = np.where(g > .2, g, 0)
    return done(K, R, 'bodhan', '#5c94ff', paint, ('#5b86c8', '#101a2c', .45))

def durgan():
    K = Body(dict(gender=1, muscle=1, weight=.86, height=.90, prop=.62, age=.25, race={'caucasian': 1.}, mods={**muscle(1.15), 'neck/neck-scale-horiz-incr': 1., 'neck/neck-scale-depth-incr': .6, 'head/head-square': .7, 'chin/chin-width-incr': .8, 'chin/chin-bones-incr': .6, 'nose/nose-scale-horiz-incr': .5, 'nose/nose-hump-incr': .6, 'eyebrows/eyebrows-trans-down': .7, 'eyebrows/eyebrows-angle-down': .4, 'forehead/forehead-trans-forward': .5, 'eyes/l-eye-height2-decr': .5, 'eyes/l-eye-bag-incr': .5}), ripped=.9, hands=1.22, head=1.10)
    H = K.H; u = K.u; IR = '#565c68'; DK = '#2b2f37'; BRA = '#96703a'; CY = '#7fefff'; tr = dict(r=.0052, layer='gold', tint=BRA, it=1); sp = ['spine_01', 'spine_02', 'spine_03']
    K.garment(K.top(.0, .95, 1.03, drop=.075), 'chain', '#4a4f58', .006, tile=.13, smooth=5); K.garment(K.pants(.10, 1.5), 'quilt', '#231c18', .010, tile=.16, smooth=6)
    for i in range(4): K.belt([K.cx, K.Y(.17 + .092 * i), 0], [.03, 1, 0], .062, .016 + .002 * i, 'steel', IR if i % 2 else '#484e59', .2, parts={0}, edge=dict(r=.0035, layer='gold', tint=BRA), bulge=.005, only=sp, seg=56)
    pec = lambda a, b: .020 * np.exp(-(((np.abs(a - .5) - .095) / .085) ** 2 + ((b - .52) / .22) ** 2)) - .010 * np.exp(-((a - .5) / .014) ** 2) * (b < .8)
    g = K.torso_grid(-179.5, 179.5, .50, .985, .022, 60, 20, relief=pec, sm=2.2); K.shell(g, 'iron', IR, lambda a, b: np.minimum(.985 - b, b - .02) - .0 * a, .012, .26, only=sp, trim=tr, surf=True)
    for sg in (-1, 1): g = K.torso_grid(sg * 10, sg * 62, .56, .90, .010, 14, 12, sm=1.6); K.shell(g, 'circuit', '#5b6270', lambda a, b: .5 - np.abs(a - .5) - .22 * ss(.75, 1, b) - .3 * ss(.25, 0, b) * a, .006, .20, only=sp, trim=dict(r=.0035, layer='gold', tint=BRA, it=1), glow=.8)
    c = np.array([K.cx, K.Y(.73), 0]); t = K.radius(c[None], np.array([[1., 0, 0]]), parts={0})[0]; c = c + [t - .012 * u, 0, 0]; F_ = np.eye(3); s3 = ['spine_03']
    K.shell(K.ellipsoid(c, F_, (.040, .080, .080), 6, 84, 0, 360, 7, 6), 'steel', '#6a7180', None, .010, .14, only=s3, trim=tr, surf=True); K.ball(c + [.030 * u, 0, 0], .043 * u, 'gem', CY, None, 6, 8, (.42, 1, 1), F_, glow=.9, only=s3)
    for i in range(6): a = i / 6 * TAU; d = np.array([0, np.cos(a), np.sin(a)]); K.box(c + d * .084 * u + [.004 * u, 0, 0], np.array([np.cross(d, [1., 0, 0]), d, [1., 0, 0]]), (.026, .034, .030), 'gold', BRA, None, s3)
    for t0, r, w, rm in ((.955, .026, .050, .135), (.990, .018, .040, .110)): K.belt([K.cx + .008 * u, K.Y(t0), 0], [-.16, 1, 0], w, r, 'iron' if r > .025 else 'steel', DK, .2, parts={0, 1}, only=['spine_03', 'neck_01'], edge=dict(r=.005, layer='gold', tint=BRA), seg=44, rmax=rm)
    for sd in 'lr':
        p = K.pauldron(sd, 'iron', IR, 1.42, rad=(.086, .112, .110), lames=3, trim=tr, lamelayer='steel', lametint='#474d58', lift=.026, tile=.24, th=82, relief=lambda a, b: .07 * np.exp(-((((a * 2) % 1) - .5) / .07) ** 2) * ss(.1, .4, b))
        X = K.ellipsoid(p['c'], p['F'], np.array([.086, .112, .110]) * 1.42 * 1.045, 14, 58, 120, 240, 16, 7); K.shell(X, 'circuit', '#626a78', None, .006, .20, only=p['on'], trim=dict(r=.004, layer='gold', tint=BRA, it=1), glow=.9)
        for ph in range(0, 360, 36): q, d = K.on_pauldron(p, 74, ph, 1.01); K.rivets([q], [d], .010, 'gold', BRA, None, p['on'])
        A, B = K.seg(f'lowerarm_{sd}'); o_ = nrm(K.outer(sd)); K.garment(K.limb_f('arm', .98, 2.0, sd), 'chain', '#3f434b', .006, tile=.12, smooth=5)
        K.bracer(sd, 'iron', IR, .04, .40, .022, 180, tr, relief=lambda a, b: .006 * np.abs(np.sin(a * TAU * 4))); K.bracer(sd, 'circuit', '#5b6270', .36, .98, .030, 180, tr, glow=.9, flare=-.012, tile=.18)
        for a in (-62, -20, 20, 62): q = rot(B - A, a) @ o_; P = np.array([A + (B - A) * .10 + q * .092 * u, A + (B - A) * .55 + q * .104 * u]); K.sweep(P, o_, .0125 * u, 'steel', '#8b94a4', .1, 8, bind=f'lowerarm_{sd}'); K.sweep(np.array([P[1] - (P[1] - P[0]) * .15, P[1] + (P[1] - P[0]) * .5]), o_, .0175 * u, 'gold', BRA, .1, 8, bind=f'lowerarm_{sd}')
        K.garment(K.limb_f('arm', 1.95, 2.72, sd), 'iron', '#3b3f48', .006, tile=.12, smooth=2); w0, m1 = H.head(f'hand_{sd}'), H.head(f'middle_01_{sd}'); i1, p1 = H.head(f'index_01_{sd}'), H.head(f'pinky_01_{sd}'); fd = nrm(m1 - w0); kd = nrm(i1 - p1); kd = nrm(kd - fd * (kd @ fd)); bk = np.cross(kd, fd); bk = bk * np.sign(bk @ o_); K.box(w0 + (m1 - w0) * .62 + bk * .036 * u, np.array([kd, fd, bk]), (.135, .110, .056), 'steel', '#525864', f'hand_{sd}', pw=6, tile=.16); K.box(w0 + (m1 - w0) * .58 + bk * .062 * u, np.array([kd, fd, bk]), (.085, .06, .020), 'gem', CY, f'hand_{sd}', glow=.7)
        for i in range(4): q = p1 + (i1 - p1) * (i / 3) + bk * .030 * u + fd * .012 * u; K.box(q, np.array([kd, fd, bk]), (.030, .040, .046), 'gold', BRA, f'hand_{sd}', pw=4)
        K.thighplate(sd, 'iron', IR, .16, .78, 78, .018, tr); K.greave(sd, 'iron', IR, .0, .95, .022, 180, tr, relief=lambda a, b: .012 * np.exp(-((a - .5) / .05) ** 2)); K.kneecop(sd, 'steel', '#6a7180', 1.35, tr, .05)
        g = K.wrapgrid(*K.seg(f'calf_{sd}'), [1, 0, .15 if sd == 'r' else -.15], -40, 40, 12, 12, .008, .20, .72, 1.4, parts=K.pl(sd, False)); K.shell(g, 'circuit', '#5b6270', None, .005, .18, only=[f'calf_{sd}'], glow=.7, trim=dict(r=.0035, layer='gold', tint=BRA, it=1))
    y = K.Y(.10); K.belt([K.cx, y, 0], [.04, 1, 0], .105, .020, 'emboss', '#2c211a', .2, bulge=.004, edge=dict(r=.006, layer='gold', tint=BRA)); K.buckle('steel', '#6a7180', .070, CY, .9, 1., 0)
    for i, d in enumerate((34, 74, 114, 154, -34, -74, -114, -154)): K.skirtpanel(f'tas{i}', d - 17, d + 17, .30, 'iron', IR, trim=tr, tile=.2, segs=2, chains=1, slope=.26, stiff=.7, width=lambda v: 1.05 - .12 * v, thick=.01)
    K.boots(1.75, 'iron', '#3d424c', sole='#17181c', off=.020, toe=1.05, heel=.016)
    for sg in (-1, 1):       # furnace stacks
        P = np.array([[K.cx - .20 * u, K.Y(.70), sg * .10 * u], [K.cx - .235 * u, K.Y(.86), sg * .115 * u], [K.cx - .25 * u, K.Y(1.16), sg * .135 * u]]); P = resample(P, 10); K.sweep(P, [-1., 0, 0], np.interp(np.linspace(0, 1, 10), [0, .15, .8, .86, 1], [.050, .036, .036, .046, .046]) * u, 'iron', '#4a4f59', .16, 12, bind='spine_03'); K.sweep(P[-1] + np.array([[0, -.006, 0], [0, .004, 0]]) * u, [-1., 0, 0], .034 * u, 'gem', CY, .1, 12, bind='spine_03', glow=.9)
        for t in (3, 6): K.sweep(P[t:t + 2], [-1., 0, 0], .043 * u, 'gold', BRA, .1, 12, bind='spine_03')
    K.box([K.cx - .185 * u, K.Y(.76), 0], np.array([[0, 0, 1.], [0, 1., 0], [-1., 0, 0]]), (.30, .24, .12), 'circuit', '#525864', 'spine_03', pw=6, tile=.2, glow=.7)
    # helm with brow ridge, nasal and cheek guards; face and beard stay visible
    hu = .1 * np.linalg.norm(H.tail('head') - H.head('head')) / .16; hc = lerp(H.head('head'), H.tail('head'), .55) + [.012 * H.scale, 0, 0]; R = Hair(K, '#5a3218', '#8a5a30'); ey = (R.eyeY - hc[1]) / hu; X = K.ellipsoid(hc + np.array([-.03, -.12, 0]) * hu, np.array([[0, 1., 0], [1., 0, 0], [0, 0, 1.]]), np.array([.98, 1.30, .98]) * hu / u, 1.5, 104, 0, 360, 48, 16, lambda a, b: .035 * np.exp(-((((a + .5) % 1) - .5) / .02) ** 2) * (b < .8) + .035 * ss(.68, .74, b) * ss(.86, .80, b)); fc = lambda a, b: (.80 - .06 * np.cos(a * TAU) + .30 * ss(.10, .16, np.minimum(a, 1 - a)) - .0) - b; K.shell(X, 'iron', IR, fc, .010, .2, bind='head', trim=tr, surf=True)
    K.sweep(np.array([[1.27, .02, 0], [1.24, -.18, 0], [1.28, -.36, 0], [1.33, -.52, 0]]) * hu + hc, [1., 0, 0], np.array([.11, .10, .085, .06]) * hu, 'gold', BRA, .1, 8, bind='head', flat=.6)
    for sg in (-1, 1):
        P = np.array([[.40, .35, sg * .98], [.30, .75, sg * 1.35], [.15, 1.25, sg * 1.50], [.18, 1.75, sg * 1.30]]) * hu + hc; K.spike(resample(P, 14), .34 * hu / u, 'bone', '#4b4038', 'head', 10, twist=9, tile=.12, tint2='#e6d6b8'); K.ball(P[0], .28 * hu, 'gold', BRA, 'head', 12, 8, (1, 1, .6))
    bf = R.beard(low=2.2, cheek=.05); p, n, r = R.scalp(720, bf); R.grow(p, n, lambda q, r, t: np.stack([.45 - .35 * t + 0 * q[:, 0], -.8 - .6 * t + 0 * q[:, 0], np.where(r[:, 1] > R.lip[1], np.sign(r[:, 2]) * .8, -.8 * r[:, 2])], 1), .1, 8, .004, .0105, vr=(0, 2), lens=(.030 + .20 * np.clip(R.lip[1] - .12 - r[:, 1], 0, .6) * (np.abs(r[:, 2]) < .5) + .014 * R.rng.random(len(p))) * R.u); R.lashes()
    ch = R.ctr + np.array([.72, R.lip[1] - .62, 0]) * hu
    for i, z in enumerate((-.24, .24)): K.strand(f'braid{i}', [ch + [0, 0, z * hu], ch + np.array([.22, -.55, z * 1.3]) * hu, ch + np.array([.20, -1.25, z * 1.35]) * hu, ch + np.array([.16, -1.9, z * 1.3]) * hu], 'head', lambda t: (.020 * (1 + .22 * np.abs(np.sin(t * 26)))) * (1 - .35 * t), 4, 'cord', '#6a3c1c', 8, .05, stiff=.22, bands=((.30, .027, 'gold', BRA), (.92, .025, 'gold', BRA)))
    def paint(F):
        F.base('#c1896a', '#a84a3a', '#8f5a44', contrast=1.2, freckles=.4, age=1.); F.mouth('#8f5146', .4); F.brows('#4a2a16', 1.8, -.35, .1); F.stubble('#5a3218', .9, .8, dens=.9); F.dirt(.34, '#1f1a18'); F.scar([[F.ex, F.ey - .02 * F.hu, F.ez + .012], [F.ex, F.ey - .055 * F.hu, F.ez + .022]], .005)
    return done(K, R, 'durgan', '#22e6ff', paint, ('#5fb8c8', '#0d2026', .5), bulk=1.25)

def eira():
    K = Body(dict(gender=0, muscle=.74, weight=.34, height=.72, prop=1., cup=.52, firm=.95, race={'caucasian': 1.}, mods={**FEM, 'cheek/l-cheek-bones-incr': .7, 'head/head-oval': .4, 'chin/chin-triangle': .4, 'nose/nose-scale-horiz-decr': .4, 'nose/nose-point-up': .2, 'eyes/l-eye-corner2-up': .5, 'eyebrows/eyebrows-angle-down': .3, 'mouth/mouth-upperlip-volume-incr': .3, 'mouth/mouth-lowerlip-volume-incr': .4}), ripped=.25, head=1.06)
    H = K.H; u = K.u; SI = '#a9b9cc'; NV = '#16203a'; PB = '#7d97ba'; tr = dict(r=.0038, layer='steel', tint='#c9d6e6', it=1); sp = ['spine_01', 'spine_02', 'spine_03']
    K.garment(np.where(K.isarm | K.ishead, -1, np.minimum((.98 - K.ty) * K.tl + 9 * (K.ty < .9), np.where(K.leg > .05, (1.0 - K.leg) * .45, 1))), 'silk', NV, .004, tile=.2, smooth=3); K.garment(K.top(.0, 1.95, 1.0, drop=.060), 'silk', '#1b2848', .005, tile=.2, smooth=4, trim=None)
    g = K.torso_grid(-88, 88, .10, .80, .010, 40, 24, sm=1.6, relief=lambda a, b: .004 * np.exp(-((a - .5) / .02) ** 2)); K.shell(g, 'filigree', '#8ea2bb', lambda a, b: np.minimum.reduce([.99 - b - .16 * np.exp(-((a - .5) / .10) ** 2) - .10 * ss(.30, .5, np.abs(a - .5)), b - .02 - .25 * np.clip(.18 - np.abs(a - .5), 0, 1) * 0, .5 - np.abs(a - .5) - .01]), .006, .15, only=sp, trim=tr, surf=True, glow=.12)
    g = K.torso_grid(110, 250, .10, .72, .009, 22, 18, sm=1.8); K.shell(g, 'steel', '#8d9db4', lambda a, b: .5 - np.abs(a - .5) - .2 * ss(.75, 1, b), .005, .2, only=sp, trim=tr, surf=True)
    y = K.Y(.10); K.belt([K.cx, y + .004, 0], [.10, 1, 0], .055, .010, 'filigree', SI, .10, edge=dict(r=.0035, layer='steel', tint='#dfe8f4')); K.buckle('filigree', SI, .040, '#bfeaff', .9, 1.5)
    PAN = dict(tint2='#dbe8f6', mix=lambda a, b: ss(.45, 1, b) * .85, tile=.24, trim=dict(r=.0035, layer='steel', tint='#cfdcec'))
    K.skirtpanel('front', -17, 17, .66, 'brocade', '#22345a', segs=5, slope=.10, width=lambda v: 1 - .25 * v, push=.012, **PAN)
    for sg in (-1, 1): K.skirtpanel(f'side{sg}', sg * 88 - 34, sg * 88 + 34, .92, 'brocade', '#1d2d50', segs=6, chains=3, slope=.14, width=lambda v: 1 + .45 * v, **PAN)
    K.skirtpanel('back', 132, 228, 1.02, 'brocade', '#22345a', segs=6, chains=4, slope=.16, width=lambda v: 1 + .5 * v, **PAN)
    # fur mantle
    c = np.array([K.cx, K.Y(.965), 0]); e1 = nrm(np.array([1., .32, 0])); a, r, D = K.section(c, e1, np.array([0, 0, 1.]), 60, True, .006, False, {0, 1}); P = c + D * (r + .014 * u)[:, None]; P[:, 1] += .012 * u * np.cos(2 * a) - .02 * u * np.exp(-((np.abs(a - np.pi) - np.pi) / .5) ** 2); K.sweep(P, D * .6 + np.array([0, 1., 0]), (.050 + .009 * np.sin(a * 9) + .006 * np.sin(a * 23)) * u, 'fur', '#cfdaE6', .11, 11, True, flat=.8, only=['spine_03', 'clavicle_l', 'clavicle_r', 'neck_01'])
    for sg in (-1, 1):
        ph = K.pauldron('r' if sg > 0 else 'l', 'filigree', SI, .92, lames=2, trim=tr, lamelayer='steel', lametint='#8697ae', tile=.13, glow=.12)
        for (th, q, L) in ((26, 180, .17), (44, 160, .14), (44, 205, .14), (60, 180, .11), (58, 135, .09), (58, 228, .09)): b_, d = K.on_pauldron(ph, th, q, .96); d = nrm(d + np.array([0, .75, 0])); K.spike([b_, b_ + d * L * .4 * u, b_ + d * L * u], .019, 'ice', '#a9d8f0', None, 6, only=ph['on'], glow=.30, tint2='#eefaff', tile=.09)
    for sd in 'lr':
        K.bracer(sd, 'filigree', SI, .10, .95, .009, 180, tr, relief=lambda a, b: .004 * np.exp(-((a - .5) / .06) ** 2), glow=.12); K.garment(K.limb_f('arm', 1.93, 2.75, sd), 'leather', '#22304e', .003, tile=.08, smooth=1); g = K.wrapgrid(H.head(f'hand_{sd}'), H.head(f'middle_01_{sd}'), K.outer(sd), -66, 66, 12, 8, .009, .02, 1.08, 1.4, parts=K.pl(sd)); K.shell(g, 'steel', SI, lambda a, b: .5 - np.abs(a - .5) - .16 * ss(.6, 1, b), .004, .1, only=[f'hand_{sd}'], trim=dict(r=.0025, layer='steel', tint='#dfe8f4', it=1))
        for fg in ('index', 'middle', 'ring', 'pinky', 'thumb'): p0, p1 = H.J[f'{fg}_03_{sd}']; d = nrm(p1 - p0); K.spike([p0 - d * .004 * u, p1 - d * .004 * u, p1 + d * .030 * u], .0098, 'steel', SI, f'{fg}_03_{sd}', 6)
        K.greave(sd, 'filigree', '#93a6bf', .0, .90, .010, 76, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .22 * ss(.8, 1, b) - .2 * ss(.12, 0, b), glow=.12); K.kneecop(sd, 'steel', SI, .86, tr, .04); K.limbring(f'thigh_{sd}', .42, .030, thick=.007, layer='filigree', tint=SI, only=[f'thigh_{sd}'], edge=dict(r=.003, layer='steel', tint='#dfe8f4'))
    K.garment(K.limb_f('leg', .52, 1.6), 'leather', '#2a3854', .006, tile=.2, smooth=5, trim=dict(r=.0045, layer='steel', tint=SI)); K.boots(1.5, 'leather', '#2a3854', sole='#10151f', off=.0055, toe=.6, heel=.022)
    R = Hair(K, '#aebccc', '#f2f8ff'); hu = .1 * R.u; tg = R.ctr
    for i in range(9): a = (i - 4) * .30; d = np.array([np.cos(a), 0, np.sin(a)]); L = (.115, .088, .072, .056, .042)[abs(i - 4)]; q = tg + np.array([-.05, .06, 0]) * hu + d * np.array([.98, 0, .90]) * hu; q[1] -= .10 * hu * abs(i - 4) * .5; K.spike([q, q + (d * .25 + [0, .9, 0]) * L * .5 * R.u, q + (d * .10 + [-.12, 1., 0]) * L * R.u], .011 + .002 * (4 - abs(i - 4)) / 4, 'ice', '#a9d8f0', 'head', 6, glow=.40, tint2='#f0fbff', tile=.08)
    a = np.radians(np.linspace(-118, 118, 30)); P = tg + np.stack([(-.05 + 1.0 * np.cos(a)) * hu, (.04 - .10 * np.abs(a) / 1.2 * .5) * hu, .925 * np.sin(a) * hu], 1); K.sweep(P, P - tg, .012 * R.u, 'filigree', '#c4d2e4', .06, 6, bind='head', flat=.6); K.ball(P[15] + [.006, .004, 0], .012 * R.u, 'gem', '#bfeaff', 'head', 10, 6, (.6, 1.3, 1), glow=.9)
    line = lambda r: hairline(r, .02, .10); L3 = []
    for i, z in enumerate((-.62, 0., .62)): b0 = tg + np.array([-.80 + .10 * abs(z), -.35, z]) * hu; L3.append(K.strand(f'hair{i}', [b0, b0 + np.array([-.46, -.75, z * .30]) * hu, b0 + np.array([-.86, -2.0, z * .50]) * hu, b0 + np.array([-.72, -4.6, z * .62]) * hu], 'head', lambda t: .002, 6, 'fur', '#aebccc', 4, stiff=.10, rad=.07))
    p, n, r = R.scalp(680, line); dn = lambda q, r, t: np.stack([-1.05 + .35 * t + 0 * q[:, 0], .35 - 1.6 * t * (r[:, 0] < .35) - .5 * (r[:, 0] < -.3), r[:, 2] * .55 + np.sign(r[:, 2]) * .18 * (r[:, 0] > 0)], 1); R.grow(p, n, dn, .2, 10, .0045, .0125, vr=(0, 1), lens=(.12 + .10 * np.clip(r[:, 0] + .8, 0, 1.6)) * R.u)
    for s_ in L3: R.tail(s_, 110, .046, .044, .3, .0165, (0, 1), .5)
    fr = lambda r: np.where((r[:, 0] > .30) & (np.abs(r[:, 2]) > .30) & (np.abs(r[:, 2]) < .75), np.minimum(line(r), .16 - line(r)), -1); p, n, r = R.scalp(40, fr); sg = np.where(p[:, 2] >= 0, 1., -1.); R.grow(p, n, lambda q, r, t: np.stack([.42 - .55 * t + 0 * q[:, 0], .2 - 2.2 * t + 0 * q[:, 0], sg * (.75 - .55 * t)], 1), .1, 12, .005, .0065, vr=(1, 2), lens=(.13 + .10 * R.rng.random(len(p))) * R.u); R.lashes('#2a3140')
    W.scythe(K)
    def paint(F):
        F.base('#d9cfd2', '#a58aa8', '#a9b4cc', contrast=.7); F.mouth('#7c6f92', .7); F.brows('#a9b4c4', .8, -.30, .55); F.scalp(line, '#b4bfcc', .9); m = F.isface * np.exp(-(((F.fz - F.dez * 1.05) / .026) ** 2 + ((F.fy - .002) / .010) ** 2) ** 1.4); F.mix('#3a4c78', np.clip(m * 1.0, 0, .72)); v = ss(.95, .998, 1 - np.abs(fbm(F.P, 26 / F.u, 91, 3) * 1.7)) * (F.isface * ss(.030, .055, F.fz) + .7 * (F.part != 1)); F.mix('#6f8cc4', v * .5); F.glow = np.where((v > .75) & (F.isface | (F.part == 0)), .35 * v, 0)
    return done(K, R, 'eira', '#9fdcff', paint, ('#a8dcf4', '#33506e', .55))

def oyara():
    K = Body(dict(gender=0, muscle=.98, weight=.42, height=.70, prop=.95, cup=.50, firm=.95, race={'african': 1.}, mods={**FEM, 'armslegs/l-upperarm-muscle-incr': .35, 'cheek/l-cheek-bones-incr': .6, 'eyes/l-eye-corner2-up': .4, 'eyebrows/eyebrows-angle-down': .25, 'chin/chin-prominent-incr': .2}), ripped=.45, head=1.06)
    H = K.H; u = K.u; GD = '#c0923a'; TE = '#0c3f4a'; DT = '#0a1e26'; tr = dict(r=.0042, layer='gold', tint='#d2a548', it=1); sp = ['spine_01', 'spine_02', 'spine_03']
    K.garment(np.where(K.isarm | K.ishead, -1, np.minimum((.98 - K.ty) * K.tl + 9 * (K.ty < .9), np.where(K.leg > .05, (1.7 - K.leg) * .45, 1))), 'hide', DT, .004, tile=.16, smooth=3); K.garment(K.top(.0, .02, .93, drop=.085, open_=None), 'brocade', TE, .006, tile=.2, smooth=4, trim=tr)
    g = K.torso_grid(-96, 96, .50, .93, .012, 44, 18, sm=1.5); K.shell(g, 'filigree', GD, lambda a, b: np.minimum.reduce([.98 - b - .34 * np.exp(-((a - .5) / .07) ** 2) - .25 * ss(.32, .5, np.abs(a - .5)), b - .05 - .55 * np.clip(np.abs(a - .5) - .10, 0, 1) + .10 * np.exp(-((a - .5) / .05) ** 2)]), .006, .15, only=sp, trim=tr, surf=True); g = K.torso_grid(-15, 15, .12, .56, .012, 12, 16, sm=1.6); K.shell(g, 'feather', GD, lambda a, b: .5 - np.abs(a - .5) - .3 * ss(.3, 0, b), .005, .11, only=sp, trim=tr)
    c = np.array([K.cx, K.Y(.60), 0]); t = K.radius(c[None], np.array([[1., 0, 0]]), parts={0})[0]; K.ball(c + [t + .002, 0, 0], .022 * u, 'gem', '#ffe27a', None, 14, 8, (.5, 1.4, 1), glow=.9, only=['spine_02', 'spine_03'])
    for i in range(5): K.belt([K.cx + (.006 + .0045 * i) * u, K.Y(.975 + .034 * i), 0], [-.16 - .015 * i, 1, 0], .0165, .009 - .0007 * i, 'gold', GD, .1, parts={0, 1}, only=['spine_03', 'neck_01'], bulge=.005, seg=32, surf=False, rmax=.080 - .0045 * i)
    y = K.Y(.10); K.belt([K.cx, y + .01 * u, 0], [.08, 1, 0], .085, .011, 'filigree', GD, .13, bulge=.003, edge=dict(r=.004, layer='gold', tint='#d2a548')); K.buckle('gold', GD, .050, '#ffe27a', .9, 1.15, 10)
    PAN = dict(tint2='#1a7282', mix=lambda a, b: ss(.3, 1, b), tile=.22, trim=dict(r=.0045, layer='gold', tint='#d2a548'))
    K.skirtpanel('front', -20, 20, .84, 'brocade', TE, segs=6, slope=.10, width=lambda v: 1 - .12 * v, push=.012, tail=lambda q: .10 * (1 - np.abs(q - .5) * 2), **PAN); K.skirtpanel('back', 146, 214, .90, 'brocade', TE, segs=6, chains=3, slope=.14, width=lambda v: 1 + .2 * v, tail=lambda q: .10 * (1 - np.abs(q - .5) * 2), **PAN)
    for i, d in enumerate((52, 84, 116, -52, -84, -116)): K.skirtpanel(f'hip{i}', d - 13, d + 13, .30, 'feather', GD, tile=.12, segs=2, chains=1, slope=.26, stiff=.5, trim=dict(r=.0035, layer='gold', tint='#d2a548'), width=lambda v: 1.05 - .3 * v ** 2, tail=lambda q: .18 * (1 - np.abs(q - .5) * 2))
    for sd in 'lr':
        p = K.pauldron(sd, 'feather', GD, 1.04, lames=3, trim=tr, tile=.13, lametint='#a57c30')
        for (th, q, L) in ((40, 180, .13), (54, 150, .11), (54, 212, .11)): b_, d = K.on_pauldron(p, th, q, .97); Z = nrm(np.cross(d, [0, 0, 1.])); Q_ = np.array([b_, b_ + d * L * .30 * u + Z * .018 * u, b_ + d * L * .42 * u - Z * .014 * u, b_ + d * L * .75 * u + Z * .010 * u, b_ + d * L * u]); K.sweep(Q_, Z, np.array([.013, .012, .010, .008, .0008]) * u, 'gold', '#d8ac4e', .08, 5, only=p['on'], flat=.6)
        K.limbring(f'upperarm_{sd}', .60, .045, thick=.007, layer='filigree', tint=GD, only=[f'upperarm_{sd}'], edge=dict(r=.0035, layer='gold', tint='#d2a548')); K.bracer(sd, 'filigree', GD, .22, .95, .008, 180, tr); K.garment(K.limb_f('arm', 1.95, 2.35, sd), 'hide', DT, .003, tile=.08, smooth=1)
        K.thighplate(sd, 'feather', GD, .22, .70, 46, .010, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .35 * ss(.6, 1, b), tile=.13); K.greave(sd, 'filigree', GD, .0, .92, .010, 96, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .2 * ss(.8, 1, b)); K.kneecop(sd, 'gold', GD, .88, tr, .05)
    K.boots(1.55, 'hide', '#0d2530', sole='#0a1014', off=.006, toe=.7, heel=.012)
    zs = np.linspace(-1, 1, 11); K.cape('cape', '#0f4c5a', '#061c22', 'cloth', width=.42, length=1.06, y=.93, segs=7, chains=3, flare=.34, trim=dict(r=.0045, layer='gold', tint='#d2a548'), clasp=GD)
    # radiant lightning crown
    R = Hair(K, '#15100e', '#e8dcc0'); hu = .1 * R.u; cc = R.ctr; a = np.radians(np.linspace(-150, 150, 40)); P = cc + np.stack([(-.06 + 1.04 * np.cos(a)) * hu, (.10 + .0 * a) * hu, .95 * np.sin(a) * hu], 1); K.sweep(P, P - cc, .016 * R.u, 'filigree', GD, .06, 7, bind='head', flat=.5, profile=[(-1.3, .0), (-1.2, .5), (0, .8), (1.2, .5), (1.3, 0), (0, -.3)]); K.ball(P[20] + [.007, 0, 0], .014 * R.u, 'gem', '#ffe27a', 'head', 12, 7, (.6, 1.5, 1), glow=.9)
    for i in range(9):
        q = np.radians((i - 4) * 21); L = (.235, .20, .185, .150, .125)[abs(i - 4)] * R.u; b0 = cc + np.array([-.62, .20, 0]) * hu + np.array([0, np.cos(q), np.sin(q)]) * .80 * hu; d = np.array([-.10, np.cos(q), np.sin(q)]); sdv = np.array([0, -np.sin(q), np.cos(q)]); Q_ = np.array([b0, b0 + d * L * .34 + sdv * .016 * R.u, b0 + d * L * .40 - sdv * .010 * R.u, b0 + d * L * .72 + sdv * .010 * R.u, b0 + d * L * .77 - sdv * .006 * R.u, b0 + d * L]); K.sweep(Q_, [1., 0, 0], np.array([.0125, .0115, .0125, .009, .0095, .0008]) * R.u, 'gold', '#d8ac4e', .08, 5, bind='head', flat=.45)
    K.sweep(cc + np.array([-.62, .20, 0]) * hu + np.stack([a * 0, np.cos(a * .62) * .82 * hu, np.sin(a * .62) * .82 * hu], 1), [1., 0, 0], .012 * R.u, 'filigree', GD, .06, 6, bind='head')
    line = lambda r: hairline(r, .03); tie = cc + np.array([-.72, .22, 0]) * hu; p, n, r = R.scalp(560, line); R.grow(p, n, lambda q, r, t: nrm(tie - q) + np.array([0, .12, 0]) * (1 - t), .16, 7, .003, .010, lens=np.linalg.norm(tie - p, axis=1) * 1.02, vr=(0, 0))
    for i in range(9): q = (i - 4) * .30; b0 = tie + np.array([0, .10 * np.cos(q * 2), .30 * np.sin(q)]) * hu; Lk = 3.4 + .9 * np.cos(q * 1.7); K.strand(f'loc{i}', [b0, b0 + np.array([-.50, .15, q * .35]) * hu, b0 + np.array([-.80, -1.0, q * .62]) * hu, b0 + np.array([-.62, -Lk, q * .72]) * hu], 'head', lambda t: .0105 * (1 + .12 * np.sin(t * 34)) * (1 - .3 * t), 5, 'cord', '#1b1512', 6, .035, stiff=.12, rad=.055, bands=((.42 + .04 * (i % 3), .0145, 'gold', GD), (.90, .0140, 'gold', GD)))
    K.sweep(np.array([tie + np.array([.10, .02, 0]) * hu, tie + np.array([-.22, .06, 0]) * hu]), [0, 0, 1.], .034 * R.u, 'filigree', GD, .06, 12, bind='head'); R.lashes(); W.spear(K)
    def paint(F):
        F.base('#6b4026', '#6e2f20', '#4a2a18', contrast=.8); F.mouth('#6e3330', .7); F.brows('#100b09', .95, -.3, .5); F.scalp(line, '#120d0b', .85); m = F.isface * np.exp(-(((F.fz - F.dez * 1.08) / .026) ** 2 + ((F.fy - .003) / .010) ** 2) ** 1.4); F.mix('#0c2a34', np.clip(m, 0, .75)); gold = np.zeros(F.n); ex, ey, ez = F.ex, F.ey, F.ez; h = F.hu
        for sg in (-1, 1):
            for i in range(4): p0 = np.array([ex - .002 * i, ey - (.026 + .003 * i) * h, sg * (ez * .55 + .0125 * i * h)]); q = F.H.v[F.H.tree.query(p0 + [.02, 0, 0])[1]]; gold = np.maximum(gold, ss(.0032, .0022, np.linalg.norm(F.P - q, axis=1) / h))
        gold = np.maximum(gold, F.isface * ss(.0034, .0024, F.fz) * ss(-.058, -.052, -np.abs(F.fy - .035) * 1.0 - .02 * 0) * (F.fy > .005) * (F.fy < .060)); gold = np.maximum(gold, F.isface * ss(.0030, .0018, F.fz) * (F.P[:, 1] < F.lipy - .006 * h) * (F.P[:, 1] > F.lipy - .042 * h)); F.mix('#d8a83c', gold * .95); F.oil = lerp(F.oil, 1., gold); F.oil = np.maximum(F.oil, .46)
    return done(K, R, 'oyara', '#ffd84a', paint, ('#c89a3a', '#2a1a08', .5))

def malvorn():
    K = Body(dict(gender=1, muscle=1, weight=.52, height=.82, prop=.85, age=.62, race={'caucasian': 1.}, mods={**muscle(.7), 'head/head-fat-decr': .8, 'head/head-rectangular': .5, 'chin/chin-prominent-incr': .5, 'chin/chin-width-incr': .4, 'forehead/forehead-trans-forward': .5, 'cheek/l-cheek-bones-incr': 1., 'cheek/l-cheek-inner-decr': .8, 'cheek/l-cheek-volume-decr': .7, 'chin/chin-bones-incr': .6, 'chin/chin-height-incr': .3, 'nose/nose-hump-incr': .5, 'nose/nose-scale-horiz-decr': .4, 'nose/nose-point-down': .4, 'eyebrows/eyebrows-angle-down': 1., 'eyebrows/eyebrows-trans-down': .5, 'eyes/l-eye-bag-incr': .8, 'eyes/l-eye-height2-decr': .4, 'forehead/forehead-temple-decr': .6}), ripped=.8, hands=1.10)
    H = K.H; u = K.u; OB = '#2a2c33'; GD = '#8f6f34'; CR = '#4a0c16'; tr = dict(r=.0048, layer='gold', tint='#a37e3c', it=1); sp = ['spine_01', 'spine_02', 'spine_03']; SG = '#8dffa0'
    K.garment(K.top(.0, 1.95, 1.0, drop=.070), 'hide', '#17161b', .005, tile=.17, smooth=4); K.garment(K.pants(.08, 1.6), 'hide', '#17161b', .006, tile=.17, smooth=4)
    for i in range(4): K.belt([K.cx, K.Y(.16 + .085 * i), 0], [.05, 1, 0], .052, .011 + .0015 * i, 'obsidian', '#34363f', .2, parts={0}, edge=dict(r=.003, layer='gold', tint=GD), bulge=.004, only=sp, seg=48)
    rib = lambda a, b: .009 * np.abs(np.sin((b * 5.2 + 1.7 * np.abs(a - .5)) * np.pi)) * ss(.46, .30, np.abs(a - .5)) * ss(.02, .06, np.abs(a - .5)) + .012 * np.exp(-((a - .5) / .025) ** 2)
    g = K.torso_grid(-179.5, 179.5, .46, .99, .017, 66, 26, relief=rib, sm=1.8); K.shell(g, 'obsidian', OB, lambda a, b: np.minimum(.985 - b, b - .02 - .22 * np.exp(-((a - .5) / .05) ** 2) * 0), .009, .24, only=sp, trim=tr, surf=True)
    for sg in (-1, 1): g = K.torso_grid(sg * 9, sg * 58, .60, .93, .008, 14, 12, sm=1.4); K.shell(g, 'filigree', GD, lambda a, b: np.minimum(.5 - np.abs(a - .5) - .40 * ss(.65, 0, b) * a, .98 - b), .005, .14, only=sp, trim=dict(r=.0035, layer='gold', tint='#a37e3c', it=1), glow=.05)
    c = np.array([K.cx, K.Y(.72), 0]); t = K.radius(c[None], np.array([[1., 0, 0]]), parts={0})[0]; c = c + [t - .004, 0, 0]; K.shell(K.ellipsoid(c - [.012 * u, 0, 0], np.eye(3), (.040, .062, .050), 3, 80, 0, 360, 29, 7), 'filigree', GD, None, .007, .10, only=['spine_03'], trim=tr, surf=True); K.ball(c + [.017 * u, 0, 0], .026 * u, 'gem', SG, None, 14, 8, (.5, 1.25, .95), glow=.9, only=['spine_03'])
    for i in range(8): a = i / 8 * TAU; d = np.array([.15, np.cos(a) * 1.2, np.sin(a)]); K.spike([c + d * .046 * u, c + d * .070 * u, c + d * .096 * u], .009, 'gold', '#a37e3c', None, 6, only=['spine_03'])
    y = K.Y(.09); K.belt([K.cx, y, 0], [.05, 1, 0], .085, .013, 'filigree', GD, .13, edge=dict(r=.0045, layer='gold', tint='#a37e3c')); K.buckle('filigree', GD, .058, SG, .9, 1.2, 8)
    PAN = dict(tint2='#12070b', mix=lambda a, b: ss(.4, 1, b), tile=.24, trim=dict(r=.0045, layer='gold', tint=GD))
    K.skirtpanel('front', -26, 26, .92, 'brocade', CR, segs=6, slope=.10, width=lambda v: 1 - .05 * v, push=.012, **PAN)
    for sg in (-1, 1): K.skirtpanel(f'side{sg}', sg * 80 - 36, sg * 80 + 36, .86, 'brocade', '#38101a', segs=5, chains=3, slope=.16, width=lambda v: 1 + .28 * v, ragged=.03, **PAN)
    K.skirtpanel('back', 136, 224, .92, 'brocade', CR, segs=6, chains=3, slope=.12, width=lambda v: 1 + .25 * v, **PAN)
    for i, d in enumerate((36, 72, 108, -36, -72, -108)): K.skirtpanel(f'tas{i}', d - 14, d + 14, .27, 'obsidian', '#34363f', tile=.2, segs=2, chains=1, slope=.34, stiff=.65, push=.022, trim=dict(r=.004, layer='gold', tint=GD), width=lambda v: 1.05 - .35 * v ** 2, tail=lambda q: .3 * (1 - np.abs(q - .5) * 2))
    for sd in 'lr':
        p = K.pauldron(sd, 'obsidian', OB, 1.24, lames=3, trim=tr, lamelayer='obsidian', lametint='#34363f', lift=.018, tile=.2, relief=lambda a, b: .05 * np.exp(-((((a * 3) % 1) - .5) / .10) ** 2) * b)
        X = K.ellipsoid(p['c'], p['F'], np.array([.082, .118, .104]) * 1.24 * 1.04, 10, 52, 125, 235, 14, 6); K.shell(X, 'filigree', GD, None, .005, .13, only=p['on'], trim=dict(r=.0035, layer='gold', tint='#a37e3c', it=1), glow=.05)
        for (th, q, L) in ((30, 180, .27), (46, 150, .20), (46, 212, .20), (62, 180, .15), (64, 128, .11), (64, 232, .11)): b_, d = K.on_pauldron(p, th, q, .97); K.spike([b_, b_ + d * L * .35 * u + [0, L * .14 * u, 0], b_ + d * L * .62 * u + [0, L * .45 * u, 0], b_ + d * L * .70 * u + [0, L * .92 * u, 0]], .024, 'obsidian', '#1c1d22', None, 7, only=p['on'], tint2='#6d5a34', tile=.12)
        K.bracer(sd, 'obsidian', OB, .06, .96, .012, 180, tr, relief=lambda a, b: .008 * np.exp(-((a - .5) / .05) ** 2)); A, B = K.seg(f'lowerarm_{sd}'); o_ = nrm(K.outer(sd))
        for t in (.12, .34, .56): b_ = A + (B - A) * t + o_ * .064 * u; K.spike([b_, b_ + o_ * .035 * u - (B - A) * .08, b_ + o_ * .050 * u - (B - A) * .24], .014, 'obsidian', '#1c1d22', f'lowerarm_{sd}', 6, tint2='#6d5a34', flat=.6)
        K.garment(K.limb_f('arm', 1.93, 2.75, sd), 'hide', '#141317', .003, tile=.08, smooth=1); g = K.wrapgrid(H.head(f'hand_{sd}'), H.head(f'middle_01_{sd}'), o_, -70, 70, 12, 8, .010, .02, 1.10, 1.4, parts=K.pl(sd)); K.shell(g, 'filigree', GD, lambda a, b: .5 - np.abs(a - .5) - .12 * ss(.6, 1, b), .004, .1, only=[f'hand_{sd}'], trim=dict(r=.0028, layer='gold', tint='#a37e3c', it=1))
        for fg in ('index', 'middle', 'ring', 'pinky', 'thumb'):
            p0, p1 = H.J[f'{fg}_03_{sd}']; d = nrm(p1 - p0); K.spike([p0 - d * .006 * u, p1 - d * .004 * u, p1 + d * .034 * u], .0112, 'obsidian', '#26272d', f'{fg}_03_{sd}', 6)
        K.thighplate(sd, 'obsidian', OB, .14, .74, 66, .013, tr, outline=lambda a, b: .5 - np.abs(a - .5) - .2 * ss(.7, 1, b)); K.greave(sd, 'obsidian', OB, .0, .94, .014, 125, tr, relief=lambda a, b: .012 * np.exp(-((a - .5) / .05) ** 2)); K.kneecop(sd, 'filigree', GD, 1.0, tr, .08)
    K.boots(1.7, 'obsidian', '#24252b', sole='#0c0c0f', off=.012, toe=.8, heel=.014)
    # high flared collar and cloak
    nk = np.array([K.cx - .005 * u, K.Y(.97), 0]); a = np.radians(np.linspace(62, 298, 40)); v = np.linspace(0, 1, 12); X = np.zeros((12, 40, 3)); back = ss(62, 150, np.degrees(a)) * ss(298, 210, np.degrees(a))
    for i, t in enumerate(v): r = .105 + .075 * t ** 1.4; X[i] = nk + np.stack([np.cos(a) * r * 1.05 - .02 * t, (.02 + (.13 + .11 * back) * t) + 0 * a, np.sin(a) * (r * 1.12)], 1) * u
    K.shell(X, 'brocade', '#5a0f1c', lambda p, q: 1.0 - q - .10 * np.abs(np.sin(p * np.pi * 5)) * q + .0, .008, .16, only=['spine_03'], bind='spine_03', trim=tr, flip=nk + [0, .1, 0]); K.cape('cape', '#16090d', '#4a0c18', 'cloth', width=.46, length=1.26, y=.95, segs=8, chains=5, flare=.55, trim=dict(r=.005, layer='gold', tint=GD), clasp=GD, ragged=.03, mix=lambda p, q: ss(.7, 1, q))
    # iron crown
    R = Hair(K, '#1c1a1e', '#77757c'); hu = .1 * R.u; cc = R.ctr; a = np.arange(48) / 48 * TAU; P = cc + np.stack([(-.03 + 1.13 * np.cos(a)) * hu, (.16 + .05 * np.cos(a)) * hu, .985 * np.sin(a) * hu], 1); K.sweep(P, P - cc, .02 * R.u, 'filigree', GD, .07, 7, True, bind='head', profile=[(-1.4, .0), (-1.3, .45), (0, .6), (1.3, .45), (1.4, 0), (0, -.3)], glow=.06)
    for i in range(11):
        q = (i - 5) * .50; L = (.20, .125, .165, .105, .135, .09)[abs(i - 5)] * R.u; d = np.array([np.cos(q), 0, np.sin(q)]); b0 = cc + np.array([(-.03 + 1.13 * np.cos(q)) * hu, .22 * hu, .985 * np.sin(q) * hu]); K.spike([b0, b0 + d * L * .16 + [0, L * .4, 0], b0 + d * L * .16 + [0, L * .75, 0], b0 + d * L * .02 + [0, L, 0]], .0175 * R.u / u, 'obsidian', '#26272d', 'head', 6, flat=.55, N=d, tint2='#8f6f34', tile=.1)
        if i % 2: K.ball(b0 + d * .010 * R.u + [0, -.004, 0], .009 * R.u, 'gem', SG, 'head', 8, 6, (.6, 1, 1), np.array([d, [0, 1., 0], np.cross(d, [0, 1., 0])]), glow=.9)
    line = lambda r: hairline(r, .10, .16); S3 = []
    for i, z in enumerate((-.60, .60)): b0 = cc + np.array([-.70, -.45, z]) * hu; S3.append(K.strand(f'hair{i}', [b0, b0 + np.array([-.20, -.9, z * .25]) * hu, b0 + np.array([-.25, -2.0, z * .3]) * hu, b0 + np.array([-.10, -3.4, z * .3]) * hu], 'head', lambda t: .002, 5, 'fur', '#1c1a1e', 4, stiff=.12, rad=.07))
    p, n, r = R.scalp(640, line); R.grow(p, n, lambda q, r, t: np.stack([-1.0 + .3 * t + 0 * q[:, 0], .2 - 1.7 * t * (r[:, 0] < .35) - .5 * (r[:, 0] < -.3), r[:, 2] * .5 + np.sign(r[:, 2]) * .15 * (r[:, 0] > 0)], 1), .2, 9, .004, .0125, vr=(0, 1), lens=(.12 + .09 * np.clip(r[:, 0] + .8, 0, 1.6)) * R.u)
    for s_ in S3: R.tail(s_, 100, .030, .028, .3, .013, (0, 1), .5)
    R.c2 = '#8b8890'; bf = R.beard(full=.40, low=2.2, cheek=-.30, mous=False); p, n, r = R.scalp(420, bf); R.grow(p, n, lambda q, r, t: np.stack([.40 - .3 * t + 0 * q[:, 0], -.8 - .6 * t + 0 * q[:, 0], np.where(r[:, 1] > R.lip[1], np.sign(r[:, 2]) * .9, -1.3 * r[:, 2])], 1), .1, 8, .003, .0080, vr=(0, 2), lens=(.018 + .19 * np.clip(R.lip[1] - .15 - r[:, 1], 0, .6) * (np.abs(r[:, 2]) < .34) + .010 * R.rng.random(len(p))) * R.u, tint='#242126'); R.lashes(); W.greatsword(K)
    def paint(F):
        F.base('#a39b95', '#7a5a5e', '#6e6a70', contrast=1.1, age=1.4); F.mouth('#5c464a', .3); F.brows('#17151a', 1.55, -1.1, .0); F.stubble('#2a272c', .5, .4); F.scalp(line, '#1a181c', .9); m = F.isface * np.exp(-(((F.fz - F.dez) / .023) ** 2 + ((F.fy + .001) / .0145) ** 2) ** 1.2); F.mix('#120e12', np.clip(m * 1.1, 0, .90)); v = ss(.945, .997, 1 - np.abs(fbm(F.P, 22 / F.u, 97, 3) * 1.8)) * F.head; dist = np.hypot(F.fz - F.dez, F.fy + .01); k = v * ss(.075, .018, dist) * F.isface; F.mix('#16201a', np.clip(v * .55, 0, 1)); F.glow = np.where(k > .35, k, 0); F.mul([.55, .5, .52], .6 * F.isface * np.exp(-(((F.fz - .036) / .012) ** 2 + ((F.fy + .055) / .022) ** 2)))
    return done(K, R, 'malvorn', '#66ff7a', paint, ('#6fe08a', '#0a2210', .9), bulk=1.08)
ALL = dict(masaru=masaru, veska=veska, rhakor=rhakor, bodhan=bodhan, durgan=durgan, eira=eira, oyara=oyara, malvorn=malvorn)
