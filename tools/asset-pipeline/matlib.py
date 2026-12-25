"""Procedural, tileable material library for armour and clothing (all original).
Each layer -> albedo multiplier, height (-> normal), roughness, metalness, glow mask. Packed into three sheets."""
import numpy as np, cv2, sys, os
from scipy.spatial import cKDTree
S = 512
Y, X = np.mgrid[0:S, 0:S] / S
TAU = 2 * np.pi
def fn(beta=2., seed=0, lo=1, hi=1e9, sx=1., sy=1.):
    """tileable noise with a power-law spectrum, normalised to roughly -1..1"""
    r = np.random.default_rng(seed); F = np.fft.fft2(r.standard_normal((S, S))); fy = np.fft.fftfreq(S) * S; fx = np.fft.fftfreq(S) * S
    k = np.sqrt((fx[None] * sx) ** 2 + (fy[:, None] * sy) ** 2); k[0, 0] = 1e9; A = k ** (-beta / 2) * (k >= lo) * (k <= hi); n = np.fft.ifft2(F * A).real; return np.clip(n / (n.std() * 2.5 + 1e-12), -1.5, 1.5)
def cells(n, seed, jitter=1., aspect=1.):
    r = np.random.default_rng(seed); g = int(np.sqrt(n)); gy = max(1, int(g * aspect)); i, j = np.meshgrid(np.arange(g), np.arange(gy)); p = np.stack([(i + .5 + jitter * (r.random(i.shape) - .5)) / g, (j + .5 + jitter * (r.random(i.shape) - .5)) / gy], -1).reshape(-1, 2) % 1
    d, k = cKDTree(p, boxsize=1).query(np.stack([X, Y], -1).reshape(-1, 2), 2); return d[:, 0].reshape(S, S) * g, d[:, 1].reshape(S, S) * g, k[:, 0].reshape(S, S), len(p)
def ss(a, b, x): t = np.clip((x - a) / (b - a + 1e-9), 0, 1); return t * t * (3 - 2 * t)
def blur(a, r): k = int(r * 3) * 2 + 1; return cv2.GaussianBlur(np.tile(a, (3, 3)).astype(np.float32), (k, k), r)[S:2 * S, S:2 * S]
def lines(n, seed, wmin=1, wmax=1, lmin=.1, lmax=.6, ang=None, spread=np.pi):
    r = np.random.default_rng(seed); im = np.zeros((3 * S, 3 * S), np.float32)
    for _ in range(n):
        a = (ang if ang is not None else 0) + (r.random() - .5) * spread; l = (lmin + r.random() * (lmax - lmin)) * S; c = r.random(2) * S; v = float(r.random() * .7 + .3); w = int(r.integers(wmin, wmax + 1))
        for ox in range(3):
            for oy in range(3): p = c + [ox * S, oy * S]; d = np.array([np.cos(a), np.sin(a)]) * l / 2; cv2.line(im, tuple(np.int32((p - d) * 16)), tuple(np.int32((p + d) * 16)), v, w, cv2.LINE_AA, 4)
    return im[S:2 * S, S:2 * S]
L = {}; ORDER = []
def layer(name, alb, h, rough, metal=0., glow=0., amp=1.):
    """h in 'pixels' of relief; alb may be scalar, (S,S) or (S,S,3)"""
    f = lambda a: np.broadcast_to(np.asarray(a, float), (S, S)).copy(); alb = np.asarray(alb, float); alb = np.repeat(f(alb)[..., None], 3, 2) if alb.ndim < 3 else alb
    h = f(h) * amp; nx = -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; ny = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2; k = 1 / np.sqrt(nx ** 2 + ny ** 2 + 1); L[name] = dict(alb=alb, nx=nx * k, ny=ny * k, rough=f(rough), metal=f(metal), glow=f(glow)); ORDER.append(name)
def warm(m, a, b): return np.asarray(a)[None, None] * (1 - m[..., None]) + np.asarray(b)[None, None] * m[..., None]

def build():
    big = fn(2.6, 1, 1, 24); mid = fn(1.8, 2, 6, 90); fine = fn(.6, 3, 40)
    # 0 leather
    a, b, *_ = cells(9000, 5); g = ss(0, .55, b - a); layer('leather', .92 + .12 * big + .1 * (g - .7), g * 1.2 + mid * .5, .56 + .1 * (1 - g) + .06 * big)
    # 1 worn leather
    a, b, *_ = cells(5200, 6); g = ss(0, .5, b - a); cr = 1 - np.abs(fn(2.2, 8, 2, 60)); cr = ss(.86, .99, cr); sc = lines(70, 9, 1, 1, .03, .2); wear = ss(.1, .9, big * .7 + mid * .5)
    layer('worn', warm(np.clip(wear * .7 + sc * .5, 0, 1), [.82, .8, .78], [1.45, 1.3, 1.12]) * (1 - .45 * cr[..., None]), g * 1.1 - cr * 2.6 - sc * .8 + mid, .62 + .12 * cr - .1 * wear)
    # 2 coarse cloth
    n = 56; u = X * n; v = Y * n; iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); over = (iu + iv) % 2 == 0; hu = np.sqrt(np.clip(1 - (2 * (u - iu) - 1) ** 2, 0, 1)); hv = np.sqrt(np.clip(1 - (2 * (v - iv) - 1) ** 2, 0, 1)); h = np.where(over, hu * (.7 + .3 * hv), hv * (.7 + .3 * hu)); layer('cloth', .72 + .34 * h + .1 * big + .1 * fine, h * 2.0 + fine * .5 + big * 2, .86 - .06 * h)
    # 3 silk damask
    r = np.hypot((X * 2 % 1) - .5, (Y * 2 % 1) - .5); th = np.arctan2((Y * 2 % 1) - .5, (X * 2 % 1) - .5); o = np.zeros((S, S))
    for k, (p, q, w) in enumerate([(8, .30, .05), (8, .19, .035), (4, .42, .05), (12, .10, .03)]): o = np.maximum(o, ss(w, w * .4, np.abs(r - q * (1 + .32 * np.cos(p * th)))))
    o = np.maximum(o, ss(.06, .03, r)); r2 = np.hypot(((X * 2 + .5) % 1) - .5, ((Y * 2 + .5) % 1) - .5); th2 = np.arctan2(((Y * 2 + .5) % 1) - .5, ((X * 2 + .5) % 1) - .5); o = np.maximum(o, ss(.035, .012, np.abs(r2 - .17 * (1 + .45 * np.cos(4 * th2))))); o = blur(o, .8)
    tw = .5 + .5 * np.sin(TAU * (X * 128 + Y * 128)); layer('silk', .86 + .42 * o + .06 * tw + .05 * big, tw * .35 + o * .9 + big * 2.5, .52 - .2 * o + .05 * tw)
    # 4 quilted leather
    n = 5; p = (X + Y) * n; q = (X - Y) * n; dp = np.abs((p % 1) - .5) * 2; dq = np.abs((q % 1) - .5) * 2; e = np.minimum(1 - dp, 1 - dq); puff = np.sqrt(np.clip(e, 0, 1)); st = ((np.sin(TAU * q * 9) > -.2) & (1 - dp < .045)) | ((np.sin(TAU * p * 9) > -.2) & (1 - dq < .045)); st = blur(st.astype(float), .9); a, b, *_ = cells(6000, 12); g = ss(0, .55, b - a)
    layer('quilt', .55 + .5 * puff + .35 * st + .06 * big, puff * 13 + g * .8 + st * 1.6, .62 - .12 * puff + .1 * (1 - g))
    # 5 steel
    br = fn(1., 15, 3, 1e9, sx=.06, sy=1.); sc = lines(130, 16, 1, 1, .04, .5); dn = fn(2.4, 17, 3, 30); gr = ss(.15, 1., fn(2., 18, 2, 60)); layer('steel', warm(gr * .6, [1.03, 1.03, 1.05], [.5, .47, .44]) * (1 + .05 * br[..., None]) + .12 * sc[..., None], br * .22 - sc * .5 + dn * 1.6, .30 + .06 * br + .28 * gr - .05 * sc, 1 - .25 * gr)
    # 6 iron, hammered and pitted
    a, b, *_ = cells(420, 20); dim = np.clip(a, 0, 1) ** 2; pa, *_ = cells(2600, 21); pit = ss(.32, .1, pa) * (fn(1.5, 22, 3, 60) > .1); rust = ss(.3, 1., fn(1.9, 23, 2, 80)); layer('iron', warm(rust * .75, [.86, .86, .9], [1.02, .56, .34]) * (1 - .45 * pit[..., None]) * (.9 + .16 * dim[..., None]), dim * 5. - pit * 2.4 + fine * .4, .44 + .1 * mid + .24 * rust + .15 * pit, .96 - .5 * rust)
    # 7 gold / bronze
    sc = lines(110, 25, 1, 1, .03, .3); gr = ss(.05, .95, fn(1.9, 26, 2, 70) * .8 + pit * .5); layer('gold', warm(gr * .7, [1.06, 1.04, 1.], [.36, .28, .22]) + .14 * sc[..., None], fn(2.2, 27, 4, 40) * 1.4 - sc * .5 - gr * .6, .27 + .3 * gr - .04 * sc, 1 - .3 * gr)
    # 8 filigree: mirrored scrollwork in relief, glow mask on the scrolls
    H = S // 2; im = np.zeros((H, H), np.float32); rg = np.random.default_rng(31)
    def spiral(cx, cy, r0, a0, turns, sg, w):
        t = np.linspace(0, 1, 90); rr = r0 * (1 - t) ** .8 + 1.5; an = a0 + sg * t * turns * TAU; P = np.stack([cx + rr * np.cos(an), cy + rr * np.sin(an)], -1)
        for i in range(len(P) - 1): cv2.line(im, tuple(np.int32(P[i] * 16)), tuple(np.int32(P[i + 1] * 16)), 1., max(1, int(round(w * (1 - .6 * t[i])))), cv2.LINE_AA, 4)
        cv2.circle(im, (int(P[-1][0]), int(P[-1][1])), int(w * .9) + 1, 1., -1, cv2.LINE_AA); return P
    for cx, cy, r0, a0, tn, sg in [(70, 74, 62, 2.6, 1.6, 1), (186, 60, 50, .4, 1.5, -1), (64, 190, 50, 4.2, 1.5, -1), (178, 178, 66, 1.0, 1.7, 1), (128, 124, 26, 3.3, 1.2, 1), (128, 20, 20, 5., 1.2, 1), (22, 128, 20, 1., 1.2, -1), (236, 124, 24, 2., 1.2, 1), (124, 236, 22, 3., 1.2, -1)]:
        P = spiral(cx, cy, r0, a0, tn, sg, 7)
        for k in (12, 24, 38):
            d = P[k + 1] - P[k]; nrm = np.array([-d[1], d[0]]) / (np.linalg.norm(d) + 1e-6) * -sg; tip = P[k] + nrm * r0 * .32 + d * 2.2; q = np.array([P[k], P[k] + nrm * r0 * .2 + d * .2, tip, P[k] + nrm * r0 * .06 + d * 2.]); cv2.fillPoly(im, [np.int32(q * 16)], 1., cv2.LINE_AA, 4)
    cv2.line(im, (0, 0), (H, 0), 1., 6); cv2.line(im, (0, 0), (0, H), 1., 6); im = np.block([[im, im[:, ::-1]], [im[::-1], im[::-1, ::-1]]]); m = im > .5; dt = cv2.distanceTransform((np.tile(m, (3, 3))).astype(np.uint8), cv2.DIST_L2, 5)[S:2 * S, S:2 * S]; rel = np.sqrt(np.clip(dt / 5., 0, 1)); sm = blur(im, .8)
    dot = np.clip(1 - cells(5200, 33, .35)[0] * 1.6, 0, 1); layer('filigree', warm(sm, [.22, .2, .19], [1.12, 1.1, 1.06]) + .07 * (dot * (1 - sm))[..., None], rel * 6.5 + dot * (1 - sm) * 1.6, .55 - .3 * sm + .05 * mid, .85 + .15 * sm, sm)
    # 9 chainmail
    n = 20; hh = np.zeros((S, S)); 
    for row in range(-1, 2 * n + 2):
        cy = row * .5 / n * 1.; off = .5 * (row % 2)
        dx = ((X * n - off + .5) % 1 - .5); dy = (Y - cy); dy = (dy + .5) % 1 - .5; dy = dy * n; rr = np.hypot(dx, dy * 1.05); t = np.clip(1 - ((rr - .40) / .115) ** 2, 0, 1); z = np.sqrt(t) * (1 + .55 * np.sin(np.arctan2(dy, dx) + (row % 2) * np.pi)); hh = np.maximum(hh, z * (t > 0))
    k = ss(0, .4, hh); layer('chain', .1 + .95 * k * (.8 + .2 * mid), hh * 5.5, .34 + .4 * (1 - k), .25 + .75 * k)
    # 10 lamellar scales
    nx, ny = 9, 10; hh = np.full((S, S), -1.); idc = np.zeros((S, S)); ed = np.zeros((S, S))
    for row in range(-1, ny + 2):
        off = .5 * (row % 2); u = (X * nx - off) % 1; iu = np.floor(X * nx - off); v = Y * ny - row; bot = 1.45 - .55 * (np.abs(u - .5) * 2) ** 2.4; side = np.minimum(u, 1 - u); ins = (v > -.1) & (v < bot) & (side > .03); z = v * .55 + .35 * np.sqrt(np.clip(side * 3, 0, 1)); z = z * ins - 1 * (~ins); m = z > hh; hh = np.where(m, z, hh); idc = np.where(m, (iu * 7.13 + row * 3.71) % 1, idc); ed = np.where(m, np.minimum(bot - v, side * 1.6), ed)
    hh = np.maximum(hh, 0); eg = ss(.14, .02, ed); layer('scale', (.72 + .3 * idc + .55 * eg) * (.45 + .55 * ss(0, .45, hh)) + .05 * mid, hh * 13, .38 + .12 * idc - .1 * eg + .06 * mid, .8)
    # 11 bandage wrap
    n = 7; v = (Y + .06 * np.sin(TAU * X) + .012 * fn(2., 41, 2, 20)) * n; f = v % 1; iv = np.floor(v); thr = .5 + .5 * np.sin(TAU * X * 90 + iv); thr2 = .5 + .5 * np.sin(TAU * v * 11); e = ss(0, .07, f) * ss(1., .97, f); layer('wrap', (.6 + .32 * e + .1 * thr * thr2 + .14 * ((iv * .37) % 1) + .12 * big) , f * 5.5 * e + thr * thr2 * 1.1 + fine * .5, .9 - .05 * e)
    # 12 bone
    st = fn(1.4, 44, 3, 1e9, sx=1., sy=.07); ck = ss(.93, .995, 1 - np.abs(fn(2., 45, 3, 40, sx=1., sy=.25))); layer('bone', warm(ss(-.4, 1, st * .6 + big * .6), [1.1, 1.05, .95], [.72, .58, .42]) * (1 - .6 * ck[..., None]), st * 1.4 - ck * 3 + mid, .5 + .1 * st + .2 * ck)
    # 13 magma rock
    wx = X + .03 * fn(2.4, 47, 1, 10); wy = Y + .03 * fn(2.4, 48, 1, 10); r = np.random.default_rng(49); p = r.random((64, 2)); d, _ = cKDTree(p, boxsize=1).query(np.stack([wx % 1, wy % 1], -1).reshape(-1, 2), 2); e = (d[:, 1] - d[:, 0]).reshape(S, S) * 8; ck = ss(.2, .02, e); layer('magma', (.55 + .3 * mid + .2 * big) * (1 - .6 * ck), ss(0, .7, e) * 9 + fn(1.6, 50, 4) * 3, .82 - .2 * ck, .0, ck ** 1.3)
    # 14 ice
    p = r.random((26, 2)); d, _ = cKDTree(p, boxsize=1).query(np.stack([wx % 1, wy % 1], -1).reshape(-1, 2), 2); e1 = (d[:, 1] - d[:, 0]).reshape(S, S) * 5; c1 = ss(.07, .0, e1); a, b, *_ = cells(260, 52); c2 = ss(.09, 0, b - a) * .5; cl = ss(-.3, 1, fn(2.3, 53, 1, 40)); layer('ice', .8 + .5 * c1 + .25 * c2 + .35 * cl, ss(0, .8, e1) * 7 + (b - a) * 2.4 + mid, .1 + .2 * cl + .25 * c1, .05, np.clip(c1 * .9 + c2 * .4 + .12 * cl, 0, 1))
    # 15 runes cut into steel
    im = np.zeros((S, S), np.float32); rg = np.random.default_rng(61); n = 6; cs = S / n
    for i in range(n):
        for j in range(n):
            o = np.array([(i + .5) * cs, (j + .5) * cs]); pts = np.array([[-.22, -.32], [.22, -.32], [-.22, 0], [.22, 0], [-.22, .32], [.22, .32], [0, -.32], [0, .32], [0, 0]]) * cs
            for _ in range(int(rg.integers(3, 6))): a, b = rg.choice(9, 2, replace=False); cv2.line(im, tuple(np.int32((o + pts[a]) * 16)), tuple(np.int32((o + pts[b]) * 16)), 1., 5, cv2.LINE_AA, 4)
    gl = blur(im, 1.); s5 = L['steel']; layer('rune', s5['alb'] * (1 - .75 * gl[..., None]), br * .22 + dn - gl * 6, s5['rough'] + .25 * gl, 1 - .6 * gl, gl)
    # 16 fur: overlapping pointed locks made of fine strands
    hh = np.zeros((S, S)); al = np.zeros((S, S)); wv = .02 * fn(2.2, 65, 2, 14)
    for row in range(-2, 20):
        off = (row * .382) % 1; u = ((X + wv) * 15 - off) % 1; iu = np.floor((X + wv) * 15 - off) % 15; rn = ((iu * 7.31 + row * 3.17) % 1); v = (Y * 16 - row + .8 * rn); hw = .62 * np.clip(1 - v / (2.6 + rn), 0, 1) ** .7; d = np.abs(u - .5 + .10 * np.sin(v * 2 + rn * 6)); ins = (v > -.1) & (d < hw); z = np.where(ins, v * .28 + .35 * (1 - d / (hw + 1e-6)), 0); m_ = z > hh; st = .5 + .5 * np.sin(TAU * (u * 9 + rn * 5) + 3 * d); hh = np.where(m_, z + .06 * st, hh); al = np.where(m_, .52 + .30 * st + .35 * np.clip(v / 3, 0, 1) - .18 * rn, al)
    layer('fur', al * (.55 + .45 * ss(0, .5, hh)), hh * 10, .88)
    # 17 cord wrapped grip
    n = 4; p = ((X + Y) * n) % 1; q = ((X - Y) * n) % 1; bp = np.sqrt(np.clip(1 - ((p - .5) / .33) ** 2, 0, 1)); bq = np.sqrt(np.clip(1 - ((q - .5) / .33) ** 2, 0, 1)); sel = (np.floor((X + Y) * n) + np.floor((X - Y) * n)) % 2 == 0; h = np.where(sel, np.maximum(bp * 1.25, bq), np.maximum(bp, bq * 1.25)); ry = np.clip(1 - cells(1500, 70, .5)[0] * 1.3, 0, 1); gap = h < .05; fib = .5 + .5 * np.sin(TAU * np.where(bp > bq, X - Y, X + Y) * 64); layer('cord', np.where(gap, 1.5 * (.5 + .5 * ry), .55 + .35 * h + .08 * fib), np.where(gap, ry * 2, 3 + h * 7 + fib * .5), np.where(gap, .5, .78))
    # 18 tech panels with light strips
    im = np.zeros((S, S), np.float32); gl = np.zeros((S, S), np.float32); tone = np.ones((S, S), np.float32); rg = np.random.default_rng(77)
    def split(x, y, w, h, d):
        if d == 0 or (d < 3 and rg.random() < .25) or min(w, h) < 44:
            tone[y:y + h, x:x + w] = .75 + .4 * rg.random(); cv2.rectangle(im, (x, y), (x + w, y + h), 1., 3)
            if rg.random() < .3 and min(w, h) > 40:
                if w > h: cv2.line(gl, (x + 16, y + h // 2), (x + w - 16, y + h // 2), 1., 4, cv2.LINE_AA)
                else: cv2.line(gl, (x + w // 2, y + 16), (x + w // 2, y + h - 16), 1., 4, cv2.LINE_AA)
            else:
                for cx, cy in ((x + 10, y + 10), (x + w - 10, y + 10), (x + 10, y + h - 10), (x + w - 10, y + h - 10)): cv2.circle(im, (cx, cy), 3, .7, -1, cv2.LINE_AA)
            return
        if w > h: c = int(w * (.35 + .3 * rg.random())); split(x, y, c, h, d - 1); split(x + c, y, w - c, h, d - 1)
        else: c = int(h * (.35 + .3 * rg.random())); split(x, y, w, c, d - 1); split(x, y + c, w, h - c, d - 1)
    split(0, 0, S, S, 5); gr = blur(im, .8); glb = blur(gl, .8); layer('circuit', s5['alb'] * tone[..., None] * (1 - .7 * gr[..., None]), br * .2 - gr * 4 - glb * 2.5, .36 + .3 * gr + .05 * mid, 1 - .5 * gr, glb)
    # 19 gem / glass
    layer('gem', 1., 0, .07, 0., 1.)
    # 20 skin pores (normal only)
    a, b, *_ = cells(3600, 81, .9); po = ss(.28, .05, a); w1 = ss(.75, .98, 1 - np.abs(fn(1.2, 82, 20, 90))); layer('skin', 1., -po * 1.3 - w1 * .8 + fine * .35 + mid * .5, .6)

def build2():
    big = fn(2.6, 101, 1, 24); mid = fn(1.8, 102, 6, 90); fine = fn(.6, 103, 40); s5 = L['steel']
    # 21 polished blade
    br = fn(.8, 115, 6, 1e9, sx=1., sy=.03); sc = lines(60, 116, 1, 1, .05, .35, ang=np.pi / 2, spread=.5); layer('blade', 1.02 + .05 * br - .06 * sc + .04 * big, br * .10 - sc * .22, .15 + .05 * br + .06 * ss(0, 1, mid) + .08 * sc, 1.)
    # 22 reptile hide
    a, b, i, n = cells(620, 121, .55); r = np.random.default_rng(5).random(n)[i]; e = b - a; g = ss(.0, .5, e); layer('hide', (.45 + .6 * g) * (.78 + .4 * r) + .06 * mid, np.sqrt(np.clip(e, 0, 1)) * 6 + mid * .5, .42 + .2 * (1 - g) + .1 * r)
    # 23 polished wood
    w = X * 5 + .6 * fn(2.4, 131, 1, 6, sx=1., sy=.2); rg = .5 + .5 * np.sin(TAU * w * 3 + 2 * fn(2., 132, 2, 12, sx=1., sy=.15)); pr = fn(.8, 133, 10, 1e9, sx=1., sy=.03); layer('wood', warm(rg, [1.12, 1.0, .9], [.62, .5, .42]) * (1 + .12 * pr[..., None]), rg * 1.2 + pr * .8, .42 + .14 * rg)
    # 24 feathers / layered lames
    nx, ny = 7, 7; hh = np.full((S, S), -1.); al = np.zeros((S, S))
    for row in range(-1, ny + 3):
        off = .5 * (row % 2); u = (X * nx - off) % 1; v = Y * ny - row; bot = 2.05 - 1.5 * np.abs(u - .5) ** 1.5 * 1.6; ins = (v > -.2) & (v < bot) & (np.minimum(u, 1 - u) > .02); barb = .5 + .5 * np.sin(TAU * (v * 9 + np.abs(u - .5) * 14)); rachis = ss(.035, .01, np.abs(u - .5)); z = np.where(ins, v * .45 + .25 * (1 - np.abs(u - .5) * 2) + .05 * barb + .12 * rachis, -1); m_ = z > hh; hh = np.where(m_, z, hh); al = np.where(m_, .62 + .22 * barb + .35 * rachis + .5 * ss(.35, 0, bot - v), al)
    hh = np.maximum(hh, 0); layer('feather', al * (.55 + .5 * ss(0, .6, hh)), hh * 11, .36 + .08 * mid + .06 * barb, .88)
    # 25 embossed knotwork leather
    p = X * 4 % 1; q = Y * 4 % 1; o = np.zeros((S, S)); dep = np.zeros((S, S))
    for k in range(2):
        for sg in (1, -1):
            c = .5 + sg * .30 * np.cos(TAU * (q if k == 0 else p)); d = np.abs((p if k == 0 else q) - c); over = np.sin(TAU * (q if k == 0 else p) * 1. + (0 if sg > 0 else np.pi) + k * np.pi / 2) > 0; b_ = ss(.085, .055, d) * (1. + .5 * over); o = np.maximum(o, b_); dep = np.where(b_ >= o - 1e-6, ss(.02, .05, d) * b_, dep)
    a, b, *_ = cells(8000, 141); g = ss(0, .55, b - a); rl = np.clip(o, 0, 1.5); layer('emboss', .62 + .34 * np.clip(rl, 0, 1) + .08 * g + .08 * big, rl * 6 + g * .9 + mid * .5, .58 - .14 * np.clip(rl, 0, 1))
    # 26 obsidian
    r = np.random.default_rng(151); P = r.random((46, 2)); nn = r.random((46, 2)) - .5; d, i = cKDTree(P, boxsize=1).query(np.stack([X, Y], -1).reshape(-1, 2), 2); i0 = i[:, 0].reshape(S, S); e = (d[:, 1] - d[:, 0]).reshape(S, S) * 7; dx = (X - P[i0, 0] + .5) % 1 - .5; dy = (Y - P[i0, 1] + .5) % 1 - .5; pl = (dx * nn[i0, 0] + dy * nn[i0, 1]) * 150; rip = np.sin(np.hypot(dx, dy) * 160 + nn[i0, 0] * 40) * .35; ck = ss(.06, .0, e); layer('obsidian', .75 + .35 * (nn[i0, 0] + .5) + .5 * ck, pl + rip - ck * 2, .13 + .1 * (nn[i0, 1] + .5) + .3 * ck, .35, ck * .8)
    # 27 brocade with metallic thread
    s3 = L['silk']; m2 = ss(.98, 1.16, s3['alb'][..., 0]); st = .5 + .5 * np.sin(TAU * (X * 170 - Y * 60)); layer('brocade', warm(m2, [.62, .62, .62], [1.9, 1.75, 1.45]) * (.88 + .18 * st)[..., None], m2 * 2.6 + st * .5 + big * 2., .62 - .28 * m2, .75 * m2)
COLS = 7
def pack(out):
    build(); build2(); n = len(ORDER); rows = (n + COLS - 1) // COLS; A = np.zeros((rows * S, COLS * S, 3), np.uint8); B = A.copy(); D = np.zeros((rows * S // 2, COLS * S // 2, 3), np.uint8)
    for i, k in enumerate(ORDER):
        y, x = i // COLS * S, i % COLS * S; m = L[k]; q = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)
        A[y:y + S, x:x + S] = q(np.sqrt(np.clip(m['alb'], 0, 2) / 2)); B[y:y + S, x:x + S] = np.stack([q(m['nx'] * .5 + .5), q(m['ny'] * .5 + .5), q(m['rough'])], -1)
        h = cv2.resize(np.stack([m['metal'], m['glow'], m['glow']], -1).astype(np.float32), (S // 2, S // 2), interpolation=cv2.INTER_AREA); D[y // 2:y // 2 + S // 2, x // 2:x // 2 + S // 2] = q(h)
    from PIL import Image
    Image.fromarray(A).save(f'{out}/gear_albedo.webp', quality=82, method=6); Image.fromarray(B).save(f'{out}/gear_surface.jpg', quality=86, subsampling=0); Image.fromarray(D).save(f'{out}/gear_mask.webp', quality=85, method=6)
    import json; json.dump(dict(size=S, cols=COLS, layers=ORDER), open(f'{out}/gear.json', 'w')); return n
LAYERS = ['leather', 'worn', 'cloth', 'silk', 'quilt', 'steel', 'iron', 'gold', 'filigree', 'chain', 'scale', 'wrap', 'bone', 'magma', 'ice', 'rune', 'fur', 'cord', 'circuit', 'gem', 'skin', 'blade', 'hide', 'wood', 'feather', 'emboss', 'obsidian', 'brocade']
if __name__ == '__main__':
    out = os.path.join(os.path.dirname(__file__), '../../frontend/assets/textures'); n = pack(out); assert ORDER == LAYERS, ORDER; print(n, {f: os.path.getsize(f'{out}/{f}') for f in os.listdir(out)})
