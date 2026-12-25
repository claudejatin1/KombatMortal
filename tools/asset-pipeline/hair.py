"""Hair cards grown over the scalp, beards, brows/lashes and the shared strand texture."""
import numpy as np, cv2, os
import mh
from anatomy import top4
from export import Mesh, lin
from kit import nrm, ss, lerp, resample, TAU
def strand_texture(path, S=512):
    """4 clump variants across u (each 1/4), strands run along v (root at 0). R brightness, G highlight shift, A coverage. Last variant = lashes."""
    r = np.random.default_rng(3); R = np.zeros((S, S), np.float32); G = np.zeros((S, S), np.float32); A = np.zeros((S, S), np.float32); c = S // 4
    for k in range(4):
        n = [150, 105, 60, 64][k]; order = r.random(n)
        for i in range(n):
            t = np.linspace(0, 1, 40); s0 = 0 if r.random() < .35 else r.random() * .07; x0 = .5 + (r.random() - .5) * [.86, .8, .7, .92][k]; ln = [.86 + .14 * r.random(), .7 + .3 * r.random(), .5 + .5 * r.random(), .55 + .45 * r.random()][k]; bend = (r.random() - .5) * [.16, .3, .5, .12][k]; conv = [.12, .35, .6, -.05][k]; x = x0 + bend * t ** 2 * .5 + (.5 - x0) * conv * t ** 2 + .012 * np.sin(t * 9 + r.random() * 6); w = [3.2, 2.8, 2.4, 1.2][k]; b = .35 + .65 * r.random(); g = r.random()
            for a in range(39):
                q = max(1, int(round(w * (1 - (t[a]) ** 3)))); p0 = (int((k + np.clip(x[a], .03, .97)) * c * 16), int((s0 + t[a] * (ln - s0)) * (S - 4) * 16)); p1 = (int((k + np.clip(x[a + 1], .03, .97)) * c * 16), int((s0 + t[a + 1] * (ln - s0)) * (S - 4) * 16))
                for im, v in ((R, b), (G, g), (A, 1.)): cv2.line(im, p0, p1, float(v), q, cv2.LINE_AA, 4)
    m = (A > .3).astype(np.float32); 
    for im in (R, G):   # bleed colour outwards so mip-mapping does not darken edges
        f = im * m; w = m.copy()
        for s_ in (3, 9, 27): b = cv2.blur(f, (s_, s_)); bw = cv2.blur(w, (s_, s_)); z = w < .01; f[z] = (b[z] / np.maximum(bw[z], 1e-4)); w[z] = (bw[z] > .001)
        im[:] = np.where(m > 0, im, f)
    from PIL import Image
    Image.fromarray(np.clip(np.stack([R, G, R, A], -1) * 255, 0, 255).astype(np.uint8)).save(path, quality=84, method=6)

class Hair:
    def __init__(s, K, color='#1a1412', color2=None):
        s.K = K; s.H = K.H; s.c = color; s.c2 = color2 or color; H = s.H; hv = H.v[:13380]; s.ctr = lerp(H.head('head'), H.tail('head'), .55) + [.012 * H.scale, 0, 0]; s.rng = np.random.default_rng(11); s.parts = []; s.u = np.linalg.norm(H.tail('head') - H.head('head')) / .160
        e = np.array([H.eye('l')[0], H.eye('r')[0]]); s.eyeY = e[:, 1].mean(); s.eyeX = e[:, 0].mean(); s.eyeZ = abs(e[1, 2]); s.top = hv[:, 1].max(); b_ = mh.base(); jm = H.v[np.unique(b_['f'][b_['g'] == b_['groups'].index('joint-mouth')])].mean(0); s.lip = (jm - s.ctr) / (.1 * s.u); fc = hv[(np.abs(hv[:, 2]) < .012 * s.u) & (hv[:, 1] > jm[1] + .012 * s.u) & (hv[:, 1] < s.eyeY)]; s.nose = (fc[fc[:, 0].argmax()] - s.ctr) / (.1 * s.u); part, S = H.part(); hh = S[:13380, 1] > .5; q = hv[hh]; s.back = q[:, 0].min()
    def scalp(s, n, field):
        """random points on the head where field(rel) > 0. rel = (x fwd, y up, z right) relative to the skull centre in head units (~.1 m)"""
        H = s.H; t = H.tris; P = H.v[:13380]; part, S = H.part(); ok = S[:13380, 1] > .6; t = t[ok[t].all(1)]; C = P[t].mean(1); rel = (C - s.ctr) / (.1 * s.u); t = t[(rel[:, 1] > -1.2)]; a = np.linalg.norm(np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), axis=1); k = s.rng.choice(len(t), n * 6, p=a / a.sum()); u, v = s.rng.random((2, n * 6)); f = u + v > 1; u[f] = 1 - u[f]; v[f] = 1 - v[f]; w = np.stack([1 - u - v, u, v], 1); p = np.einsum('ij,ijk->ik', w, P[t[k]]); nn = nrm(np.einsum('ij,ijk->ik', w, H.N[t[k]])); rel = (p - s.ctr) / (.1 * s.u); m = field(rel) > 0; return p[m][:n], nn[m][:n], rel[m][:n]
    def beard(s, full=1., mous=True, low=1.7, cheek=0.):
        """beard area: jaw and chin below the lip, sideburns, optional moustache; the mouth itself stays clear"""
        ly, ny = s.lip[1], s.nose[1]
        def f(r):
            az = np.abs(r[:, 2]); top = np.interp(az, [0, .16, .30, .50, .72], [ly - .20, ly - .16, ly + .02 + cheek, ly + .18 + cheek, ly + .42 + cheek]); jaw = np.minimum.reduce([top - r[:, 1], r[:, 0] - .10 - .25 * np.clip(ly - .35 - r[:, 1], 0, 1), r[:, 1] - (ly - low * .45), .05 + full * .9 - az]); m = np.minimum.reduce([(ny - .13) - r[:, 1] - .10 * az, r[:, 1] - (ly + .085 - .55 * np.clip(az - .20, 0, 1)), .38 - az, r[:, 0] - .5]) if mous else np.full(len(r), -1.); return np.maximum(jaw, m)
        return f
    def grow(s, p, n, flow, length, step=9, lift=.004, wide=.012, stiff=.0, layer=None, bind='head', vr=(0, 2), curl=0., clump=0., side=None, taper=.0, tint=None, glow=0., lens=None):
        """grow cards: flow(p, rel, k) -> direction per point; collision keeps strands above the skin"""
        H = s.H; m = len(p); L = np.full(m, length) if lens is None else lens; P = np.zeros((m, step + 1, 3)); P[:, 0] = p - n * .002; q = p.copy(); d0 = n.copy(); ph = s.rng.random(m) * TAU; Nn = np.zeros((m, step + 1, 3)); Nn[:, 0] = n
        for k in range(step):
            t = (k + 1) / step; d = flow(q, (q - s.ctr) / (.1 * s.u), t); d = nrm(lerp(d0, nrm(d), min(1., .45 + .8 * t))); q = q + d * (L / step)[:, None]; dist, i = H.tree.query(q); base = H.v[i]; nb = H.N[i]; h = ((q - base) * nb).sum(1); want = lift * s.u * (1 + 1.0 * np.minimum(1, t * 3)) * (.6 + .8 * ((ph * 3.7) % 1)); fix = np.where(dist < .05, np.clip(want - h, 0, None), 0); q = q + nb * fix[:, None]
            P[:, k + 1] = q; Nn[:, k + 1] = nrm(lerp(nb, nrm(q - s.ctr), np.clip(dist / .06, 0, 1)[:, None])); d0 = d
        return s.cards(P, Nn, wide, vr, bind, curl, ph, taper, tint, glow)
    def cards(s, P, Nn, wide, vr=(0, 2), bind='head', curl=0., ph=None, taper=0., tint=None, glow=0., jw=None):
        m, k, _ = P.shape; T = nrm(np.gradient(P, axis=1)); B = nrm(np.cross(T, Nn)); w = (np.full(m, wide) * (.75 + .5 * s.rng.random(m)) * s.u)[:, None, None] * (1 - taper * np.linspace(0, 1, k)[None, :, None] ** 1.5); tl = (s.rng.random(m) - .5)[:, None, None] * .9; B = nrm(B + Nn * tl)
        if curl: a = (np.linspace(0, 1, k) * 9)[None] + (ph if ph is not None else 0)[:, None]; P = P + (B * np.sin(a)[..., None] + Nn * np.cos(a)[..., None]) * curl * np.linspace(0, 1, k)[None, :, None]
        N2 = nrm(np.cross(B, T)); N2 *= np.sign((N2 * Nn).sum(-1, keepdims=True) + 1e-9); mid = P + N2 * w * .22; X = np.stack([P - B * w, mid, P + B * w], 2); nn = np.stack([nrm(N2 - B * .55), N2, nrm(N2 + B * .55)], 2); var = s.rng.integers(vr[0], vr[1] + 1, m); u = np.stack([var / 4 + .006, var / 4 + .125, var / 4 + .244], 1); u = np.where(s.rng.random(m)[:, None] < .5, u, u[:, ::-1]); uv = np.stack(np.broadcast_arrays(u[:, None], np.linspace(.004, .996, k)[None, :, None]), -1); i = np.arange(k - 1)[:, None] * 3 + np.arange(2)[None]; i = i.ravel(); f = np.concatenate([np.stack([i, i + 1, i + 4], 1), np.stack([i, i + 4, i + 3], 1)]); F = (f[None] + np.arange(m)[:, None, None] * 3 * k).reshape(-1, 3); V = X.reshape(-1, 3); N = nn.reshape(-1, 3); q = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); 
        flip = (q * N[F[:, 0]]).sum(1) < 0; F[flip] = F[flip][:, ::-1]
        c1, c2 = lin(tint or s.c), lin(s.c2); g = np.repeat(np.tile(np.linspace(0, 1, k), m), 3); br = np.repeat((.7 + .6 * s.rng.random(m)), 3 * k); c = np.ones((len(V), 4)); c[:, :3] = (c1 + (c2 - c1) * (g ** 1.5)[:, None]) * br[:, None]; pr = np.zeros((len(V), 4)); pr[:, 1] = glow * g ** 2; pr[:, 2] = .8
        if jw is not None: j, w_ = jw(V, np.repeat(np.arange(m), 3 * k), g)
        elif isinstance(bind, str): j, w_ = s.H.rigid(len(V), bind) if bind in s.H.bi else s.K._ext(len(V), bind)
        else: j, w_ = s.H.weights_at(V)
        o = Mesh(V, F, N, uv.reshape(-1, 2), j, w_, c, pr); o.cards = m; s.parts.append(o); return o
    def tail(s, st, n, r0, r1, length_jitter=.25, wide=.012, vr=(0, 1), fluff=.35, tint=None, glow=0.):
        """clothe a physics strand (Kit.strand result) with hair cards that follow its bones"""
        P, ix, ka, kb, f = st['P'], st['ix'], st['ka'], st['kb'], st['f']; N = len(P); k = 14; T = nrm(np.gradient(P, axis=0)); a = nrm(np.cross(T, [.2, .1, 1.])); b = np.cross(T, a); X = np.zeros((n, k, 3)); Nn = X.copy(); par = np.zeros((n, k))
        for i in range(n):
            ph = s.rng.random() * TAU; rr = np.sqrt(s.rng.random()); t0 = 0 if s.rng.random() < .6 else s.rng.random() * .5; t1 = min(1., t0 + .55 + s.rng.random() * .45) if t0 else 1 - s.rng.random() * length_jitter; t = np.linspace(t0, t1, k); par[i] = t; ii = t * (N - 1); r = lerp(r0, r1, t) * (1 + fluff * np.sin(np.pi * t) * s.rng.random()) * s.u; ph2 = ph + t * (s.rng.random() - .5) * 1.6; D = np.stack([np.interp(ii, np.arange(N), a[:, q]) for q in range(3)], 1) * np.cos(ph2)[:, None] + np.stack([np.interp(ii, np.arange(N), b[:, q]) for q in range(3)], 1) * np.sin(ph2)[:, None]; X[i] = np.stack([np.interp(ii, np.arange(N), P[:, q]) for q in range(3)], 1) + D * (r * (.35 + .65 * rr))[:, None]; Nn[i] = D
        def jw(V, ci, g): tt = np.repeat(par.reshape(-1), 3) * (N - 1); i = np.clip(np.round(tt).astype(int), 0, N - 1); fz = f[i]; z = ix[ka[i]] * 0; return np.stack([ix[ka[i]], ix[kb[i]], z, z], 1), np.stack([1 - fz, fz, fz * 0, fz * 0], 1)
        return s.cards(X, Nn, wide, vr, tint=tint, glow=glow, jw=jw)
    def lashes(s, tint='#0b0808', amount=1.):
        """uses the helper lash strips of the base mesh so they follow blinks"""
        H = s.H; b = mh.base(); ms = []
        for side in 'lr':
            ks = sorted((1, 2), key=lambda k: -H.v[np.unique(H.group(f'helper-{side}-eyelashes-{k}')[0])][:, 1].mean())[:1]      # upper lashes only; lower ones alias badly
            for k in ks:
                f, ft = H.group(f'helper-{side}-eyelashes-{k}'); u = np.unique(f); uvv = {}
                for a, t in zip(f.ravel(), ft.ravel()): uvv.setdefault(a, b['vt'][t])
                uv = np.array([uvv[x] for x in u]); lo, hi = uv.min(0), uv.max(0); q = (uv - lo) / (hi - lo); r = {x: i for i, x in enumerate(u)}; c = H.eye(side)[0]; P = H.v[u]; d = np.linalg.norm(P - c, axis=1); t = (d - d.min()) / (np.ptp(d) + 1e-9); z = (P[:, 2] - P[:, 2].min()) / np.ptp(P[:, 2]); UV = np.stack([.75 + .008 + .234 * z, np.clip(t * .8, .01, .97)], 1); T = mh.quads_to_tris(np.vectorize(r.get)(f)); N = np.tile([.8, .5, 0], (len(u), 1)); j, w = H.rigid(len(u), 'head'); co = np.ones((len(u), 4)); co[:, :3] = lin(tint); m = Mesh(P, T, nrm(N), UV, j, w, co); m.src = u; ms.append(m)
        for m in ms:
            for e in ('blink', 'angry', 'pain'): d = H.expression(e)[m.src]; m.morphs[e] = (np.arange(len(d)), d)
        s.parts += ms; return ms
    def lods(s, ratios=(.5, .26)):
        """coarser hair = an even random subset of the cards"""
        out = []
        for r in ratios:
            T = []; o = 0; g = np.random.default_rng(5)
            for p in s.parts:
                m = getattr(p, 'cards', 0); t = p.tri
                if m: k = len(t) // m; keep = np.sort(g.permutation(m)[:max(1, int(m * r))]); t = t.reshape(m, k, 3)[keep].reshape(-1, 3)
                T.append(t + o); o += len(p.pos)
            out.append(np.concatenate(T))
        return out
    def merged(s):
        if not s.parts: return None
        m = Mesh.merge(s.parts); o = 0; ex = {}
        for p in s.parts:
            for k, (i, d) in p.morphs.items(): ex.setdefault(k, []).append((i + o, d))
            o += len(p.pos)
        m.morphs = {k: (np.concatenate([a for a, _ in v]), np.concatenate([b for _, b in v])) for k, v in ex.items()}; return m
