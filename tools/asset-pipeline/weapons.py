"""Original weapon designs, modelled around the grip: +Y along the blade, +X towards the cutting edge."""
import numpy as np
import mh
from kit import nrm, ss, lerp, TAU, lin, LI
from build import hand_frame
def begin(K, side, bone=None, parent=None):
    o, y, x, palm = hand_frame(K.H, side); n = bone or f'weapon_{side}'
    K.bone(n, parent or f'hand_{side}', o); return dict(K=K, i=len(K.parts), o=o, R=np.stack([x, y, np.cross(x, y)]), n=n)
def end(w, tip, base, grip2=None, **kw):
    K = w['K']; R, o = w['R'], w['o']; u = K.u
    for m in K.parts[w['i']:]: m.pos = o + m.pos @ R; m.nor = m.nor @ R; j, ww = K._ext(len(m.pos), w['n']); m.joi, m.wei = j, ww
    f = lambda p: (np.asarray(p, float) @ R).round(4).tolist(); K.weapons[w['n']] = dict(tip=f(tip), base=f(base), **({'grip2': f(grip2)} if grip2 is not None else {}), **kw)
def blade(K, P, E, N, wf, wb, th, layer='steel', tint='#c9ced6', tile=.22, glow=0., ridge=.35, tint2=None, edge='#f2f6ff', rough=1.):
    """P centre path, E edge direction(s), N flat normal; wf/wb width to the edge/back, th half thickness (functions of t)"""
    n = len(P); t = np.linspace(0, 1, n); E = np.broadcast_to(np.asarray(E, float), P.shape); N = np.broadcast_to(np.asarray(N, float), P.shape); f = np.array([wf(x) for x in t])[:, None]; b = np.array([wb(x) for x in t])[:, None]; h = np.array([th(x) for x in t])[:, None]
    ring = [P + E * f, P + E * f * ridge + N * h, P - E * b * .75 + N * h, P - E * b + N * h * .15, P - E * b - N * h * .15, P - E * b * .75 - N * h, P + E * f * ridge - N * h]; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; k = len(ring)
    for j in range(k):
        A, B = ring[j], ring[(j + 1) % k]; V = np.stack([A, B], 1).reshape(-1, 3); T = []
        for i in range(n - 1): q = 2 * i; T += [[q, q + 1, q + 3], [q, q + 3, q + 2]]
        T = np.array(T); Nn = mh.normals(V, T); c = np.repeat(P, 2, 0)
        if ((V - c) * Nn).sum() < 0: T = T[:, ::-1]; Nn = -Nn
        w = np.linalg.norm(B - A, axis=1); uv = np.stack([np.stack([np.zeros(n), w / tile], 1).ravel(), np.repeat(d / tile, 2)], 1); ed = j in (0, k - 1); g = glow if not ed else glow * .3; m = K.add(V, T, layer if not ed else 'blade', edge if ed else tint, uv, Nn, 'hand_r', glow=g, rough=(.55 if ed else rough))
        if tint2: x = np.repeat(t, 2)[:, None]; m.col[:, :3] = lerp(m.col[:, :3], lin(tint2), x)
def lathe(K, prof, layer, tint, seg=16, tile=.1, glow=0., sx=1., sz=1., at=(0, 0, 0)):
    """prof: (radius, y) pairs revolved around +Y"""
    pr = np.asarray(prof, float); n = len(pr); a = np.linspace(0, TAU, seg + 1); V = np.stack([pr[:, 0:1] * np.cos(a) * sx, np.repeat(pr[:, 1:2], seg + 1, 1), pr[:, 0:1] * np.sin(a) * sz], -1).reshape(-1, 3) * K.u + np.asarray(at) * K.u; T = []
    for i in range(n - 1):
        for j in range(seg): q = i * (seg + 1) + j; T += [[q, q + seg + 1, q + seg + 2], [q, q + seg + 2, q + 1]]
    T = np.array(T); N = mh.normals(V, T).reshape(n, seg + 1, 3); e = N[:, 0] + N[:, -1]; N[:, 0] = e; N[:, -1] = e; N = N.reshape(-1, 3); r = np.stack([V[:, 0], V[:, 1] * 0, V[:, 2]], 1)
    if (r * N).sum() < 0: T = T[:, ::-1]; N = -N
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))]; R = max(pr[:, 0].mean(), .005); uv = np.stack([np.tile(np.linspace(0, 1, seg + 1) * max(1, round(TAU * R / tile)), n), np.repeat(d / tile, seg + 1)], 1); return K.add(V, T, layer, tint, uv, N, 'hand_r', glow=glow)
def curve(f, n): return np.array([f(t) for t in np.linspace(0, 1, n)], float)
def katana(K, side='r', steel='#c4c9d4', guard='#7a5a22', cord='#5a0f14', L=.74, glow=.55):
    w = begin(K, side); u = K.u; c = lambda t: np.array([-.030 * (t * 1.9 - .35) ** 2 + .004, .135 + L * t, 0]) * u; P = curve(c, 26); T = nrm(np.gradient(P, axis=0)); E = np.stack([T[:, 1], -T[:, 0], T[:, 2]], 1); tp = lambda t: np.clip((1 - t) / .075, 0, 1) ** .6
    blade(K, P, E, [0, 0, 1.], lambda t: .017 * u * tp(t) * (1 - .18 * t), lambda t: .012 * u * (tp(t) if t > .97 else 1) * (1 - .18 * t), lambda t: .0036 * u * (1 - .3 * t), 'blade', steel, .30, 0, .2)
    for sg in (-1, 1): Q = np.stack([P + E * .0035 * u + np.array([0, 0, sg * .0034 * u]), P - E * .0025 * u + np.array([0, 0, sg * .0038 * u])], 1)[1:22]; K.shell(Q.transpose(1, 0, 2), 'gem', '#ff2a3c', None, .0004, .1, bind='hand_r', glow=glow, flip=P.mean(0))
    lathe(K, [(.0, .128), (.017, .128), (.017, .150), (.0, .150)], 'gold', '#b08a3c', 12, sx=1., sz=.42); lathe(K, [(.0, .117), (.036, .117), (.040, .121), (.040, .125), (.036, .129), (.0, .129)], 'filigree', guard, 22, .06)
    lathe(K, [(.0145, -.125), (.0155, -.06), (.0142, .0), (.0150, .06), (.0160, .117)], 'cord', cord, 12, .055, sx=1.12, sz=.82); lathe(K, [(0, -.147), (.012, -.146), (.0175, -.138), (.0175, -.124), (.0, -.122)], 'gold', '#b08a3c', 12, sx=1.1, sz=.85)
    end(w, P[-1], P[1], np.array([0, -.105, 0]) * u)

def dagger(K, side, steel='#aeb4c4', grip='#1a1522', glow=.8, L=.30, gc='#a24bff'):
    w = begin(K, side); u = K.u; c = lambda t: np.array([.075 * t ** 2 - .008 * np.sin(t * np.pi), .060 + L * t, 0]) * u; P = curve(c, 18); T = nrm(np.gradient(P, axis=0)); E = np.stack([T[:, 1], -T[:, 0], T[:, 2]], 1); wd = lambda t: (.016 + .012 * np.sin(np.pi * min(1, t * 1.5))) * u * np.clip((1 - t) / .5, 0, 1) ** .7
    blade(K, P, E, [0, 0, 1.], wd, lambda t: .009 * u * np.clip((1 - t) / .3, 0, 1) ** .6, lambda t: .0042 * u * (1 - .6 * t), 'blade', steel, .25, 0, .1)
    for sg in (-1, 1): Q = np.stack([P + E * .004 * u + [0, 0, sg * .0040 * u], P - E * .003 * u + [0, 0, sg * .0043 * u]], 1)[1:13]; K.shell(Q.transpose(1, 0, 2), 'gem', gc, None, .0004, .1, bind='hand_r', glow=glow, flip=P.mean(0))
    K.sweep(np.array([[-.045, .052, 0], [-.02, .044, 0], [.02, .044, 0], [.05, .060, 0], [.062, .078, 0]]) * u, [0, 0, 1.], np.array([.004, .0075, .0085, .006, .001]) * u, 'steel', '#3a3745', .06, 8, bind='hand_r'); lathe(K, [(.0105, -.065), (.0135, -.03), (.011, 0), (.013, .03), (.012, .046)], 'hide', grip, 10, .05); lathe(K, [(0, -.092), (.008, -.088), (.0125, -.078), (.009, -.066), (0, -.064)], 'steel', '#4a4656', 8); end(w, P[-1], P[1])
def scythe(K, side='r', shaft='#20242e', metal='#9fb0c4', ice='#a9d4ee', glow=.8):
    w = begin(K, side); u = K.u; S = curve(lambda t: np.array([.035 * np.sin(t * np.pi * 1.6), -.62 + 1.62 * t, 0]) * u, 26); K.sweep(S, [0, 0, 1.], np.interp(np.linspace(0, 1, 26), [0, .1, .5, .9, 1], [.010, .0135, .0135, .015, .018]) * u, 'wood', shaft, .12, 9, bind='hand_r')
    for t in (.02, .22, .52, .74, .95): i = int(t * 25); K.sweep(S[max(i - 1, 0):i + 2], [0, 0, 1.], .0185 * u, 'filigree', metal, .06, 10, bind='hand_r')
    lathe(K, [(0, -.70), (.006, -.69), (.014, -.64), (.0165, -.61), (0, -.60)], 'steel', metal, 8); top = S[-1]; c = lambda t: top / u + np.array([.05 + .66 * np.sin(t * 1.62), .02 + .13 * np.sin(t * 2.4) - .36 * t ** 2.1, 0]); P = curve(lambda t: c(t) * u, 30); T = nrm(np.gradient(P, axis=0)); E = np.stack([T[:, 1], -T[:, 0], T[:, 2]], 1); f = lambda t: np.clip((1 - t) / .85, 0, 1) ** .8
    blade(K, P, E, [0, 0, 1.], lambda t: (.075 * f(t) + .001) * u, lambda t: (.032 * f(t) + .001) * u, lambda t: .0095 * u * f(t) + .0006, 'ice', ice, .22, .35, .25)
    for i, (t, l, a) in enumerate(((.10, .16, .5), (.22, .13, .2), (.36, .10, -.05), (.5, .07, -.3))): p = P[int(t * 29)] - E[int(t * 29)] * .02 * u; d = np.array([np.sin(a - .55), np.cos(a - .55), 0]); K.spike([p, p + d * l * .5 * u, p + d * l * u], .017, 'ice', ice, 'hand_r', 5, glow=.35)
    K.ball(top + [.0, .012 * u, 0], .036 * u, 'filigree', metal, 'hand_r', 12, 8, (1, 1.1, .8)); K.ball(top + [0, .012 * u, .026 * u], .015 * u, 'gem', '#bfeaff', 'hand_r', 10, 6, (1, 1, .6), glow=glow); K.ball(top + [0, .012 * u, -.026 * u], .015 * u, 'gem', '#bfeaff', 'hand_r', 10, 6, (1, 1, .6), glow=glow); end(w, P[-2], P[2], np.array([0, .40, 0]) * u)
def spear(K, side='r', shaft='#123038', metal='#c9a24a', steel='#dfe6ee', glow=1.):
    w = begin(K, side); u = K.u; S = curve(lambda t: np.array([0, -.78 + 1.52 * t, 0]) * u, 14); K.sweep(S, [0, 0, 1.], .0132 * u, 'cord', shaft, .09, 9, bind='hand_r'); 
    for y in (-.78, -.40, .16, .58, .74): lathe(K, [(.0, y - .03), (.018, y - .03), (.021, y), (.018, y + .03), (0, y + .03)], 'filigree', metal, 12, .06)
    lathe(K, [(0, -.93), (.004, -.92), (.015, -.83), (.012, -.80), (0, -.80)], 'gold', metal, 6); P = curve(lambda t: np.array([0, .78 + .40 * t, 0]) * u, 16); wd = lambda t: (.012 + .040 * np.sin(np.pi * min(1, .15 + t * .9) ** .8)) * u * np.clip((1 - t) / .25, 0, 1) ** .7
    for sg in (1, -1): blade(K, P, [sg, 0, 0], [0, 0, 1.], wd, lambda t: .0005, lambda t: .0065 * u * (1 - .8 * t) + .0004, 'blade', steel, .25, 0, .12)
    for sg in (1, -1):      # forked lightning wings
        Q = np.array([[.012, .74], [.075, .80], [.055, .86], [.115, .93], [.095, .98], [.150, 1.10]]); Q = np.c_[Q[:, 0] * sg, Q[:, 1], Q[:, 0] * 0] * u; K.sweep(Q, [0, 0, 1.], np.array([.011, .012, .010, .009, .006, .001]) * u, 'gold', metal, .08, 5, flat=.5, bind='hand_r')
    for sg in (1, -1): K.ball(np.array([0, .77, sg * .015]) * u, .020 * u, 'gem', '#ffe27a', 'hand_r', 10, 6, (1, 1.3, .5), glow=glow)
    end(w, P[-1], P[0], np.array([0, .42, 0]) * u)
def greatsword(K, side='r', steel='#4b4f58', metal='#8d6b2e', gc='#66ff7a', glow=.9):
    w = begin(K, side); u = K.u; P = curve(lambda t: np.array([0, .17 + 1.02 * t, 0]) * u, 30); tp = lambda t: np.clip((1 - t) / .10, 0, 1) ** .75; jag = lambda t: 1 + .16 * (np.abs((t * 7) % 1 - .5) * 2 - .5) * (t > .1) * (t < .9)
    for sg in (1, -1): blade(K, P, [sg, 0, 0], [0, 0, 1.], lambda t: .046 * u * tp(t) * jag(t) * (1 + .25 * ss(.15, 0, t)), lambda t: .0005, lambda t: .0085 * u * (1 - .4 * t) * (tp(t) ** .5) + .0004, 'obsidian', steel, .28, 0, .45)
    for sg in (1, -1): Q = np.stack([P + [.0075 * u, 0, sg * .0083 * u], P + [-.0075 * u, 0, sg * .0083 * u]], 1)[1:24]; K.shell(Q.transpose(1, 0, 2), 'rune', '#1a1f1c', None, .0006, .15, bind='hand_r', glow=glow, flip=P.mean(0))
    for sg in (1, -1): K.sweep(np.array([[0, .145, 0], [sg * .05, .140, 0], [sg * .10, .155, 0], [sg * .135, .205, 0], [sg * .128, .250, 0]]) * u, [0, 0, 1.], np.array([.017, .015, .013, .009, .001]) * u, 'filigree', metal, .08, 7, bind='hand_r')
    K.ball(np.array([0, .145, 0]) * u, .034 * u, 'filigree', metal, 'hand_r', 12, 8, (1, 1.1, .75)); K.ball(np.array([0, .145, .021]) * u, .015 * u, 'gem', gc, 'hand_r', 10, 6, (1, 1, .6), glow=1.); K.ball(np.array([0, .145, -.021]) * u, .015 * u, 'gem', gc, 'hand_r', 10, 6, (1, 1, .6), glow=1.); lathe(K, [(.0145, -.15), (.0165, -.09), (.014, -.02), (.0165, .05), (.018, .12)], 'cord', '#15121a', 12, .06); lathe(K, [(0, -.215), (.012, -.212), (.026, -.19), (.022, -.165), (.014, -.15), (0, -.148)], 'filigree', metal, 10, .06); end(w, P[-1], P[1], np.array([0, -.12, 0]) * u)
