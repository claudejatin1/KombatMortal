"""Tileable 1024px PBR surfaces for the arenas. <name>.webp = albedo (alpha = glow mask), <name>_n.jpg = normal xy + roughness."""
import numpy as np, cv2, os, sys
import matlib as m
from scipy.spatial import cKDTree
S = 1024; m.S = S; m.Y, m.X = np.mgrid[0:S, 0:S] / S; X, Y = m.X, m.Y; fn, cells, ss, blur, lines, TAU = m.fn, m.cells, m.ss, m.blur, m.lines, m.TAU
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/assets/arenas')
def col(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
def mix(a, b, t): return a * (1 - t[..., None]) + b * t[..., None]
def save(name, rgb, h, rough, glow=None, amp=1.):
    from PIL import Image
    h = h * amp; nx = -(np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; ny = -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2; k = 1 / np.sqrt(nx ** 2 + ny ** 2 + 1); q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); rgb = np.clip(rgb, 0, 1)
    if glow is None: Image.fromarray(q(rgb)).save(f'{OUT}/{name}.webp', quality=80, method=6)
    else: Image.fromarray(q(np.dstack([rgb, 1 - np.clip(glow, 0, 1) * .98]))).save(f'{OUT}/{name}.webp', quality=80, method=6)
    Image.fromarray(q(np.dstack([nx * k * .5 + .5, ny * k * .5 + .5, np.broadcast_to(rough, (S, S))]))).save(f'{OUT}/{name}_n.jpg', quality=70, subsampling=0)
def slabs(rows, seed, jitter=.25, gap=.008, minw=.12, maxw=.30):
    """irregular ashlar: returns distance to the joint, id noise"""
    r = np.random.default_rng(seed); ed = np.zeros((S, S)); idn = np.zeros((S, S)); hs = 1 + jitter * (r.random(rows) - .5); hs = np.cumsum(hs / hs.sum()); y0 = 0
    for i, y1 in enumerate(hs):
        a, b = int(y0 * S), int(y1 * S) if i < rows - 1 else S; x = 0; cuts = [0.]
        while cuts[-1] < 1: cuts.append(cuts[-1] + minw + r.random() * (maxw - minw))
        cuts = np.array(cuts) / cuts[-1]; off = r.random(); xs = (X[a:b] + off) % 1; k = np.searchsorted(cuts, xs, 'right') - 1; k = np.clip(k, 0, len(cuts) - 2); d = np.minimum(xs - cuts[k], cuts[k + 1] - xs); yy = Y[a:b]; d = np.minimum(d, np.minimum(yy - y0, y1 - yy)); ed[a:b] = d; idn[a:b] = r.random(len(cuts))[k]; y0 = y1
    return ed, idn
def cracks(seed, n=26, w=.05, warp=.05):
    r = np.random.default_rng(seed); p = r.random((n, 2)); wx = (X + warp * fn(2.2, seed + 1, 1, 24)) % 1; wy = (Y + warp * fn(2.2, seed + 2, 1, 24)) % 1; d, _ = cKDTree(p, boxsize=1).query(np.stack([wx, wy], -1).reshape(-1, 2), 2); return ss(w, 0, (d[:, 1] - d[:, 0]).reshape(S, S) * np.sqrt(n))
def build(only=None):
    big = fn(2.8, 1, 1, 12); mid = fn(2., 2, 4, 90); fine = fn(1.1, 3, 40); grit = fn(.5, 4, 120); R = {}
    def flag():
        w = .006 * fn(2., 11, 3, 40); ed, idn = slabs(5, 12, .5, minw=.16, maxw=.34); e = ed + w; ck = cracks(13, 20, .035) * (fn(1.8, 14, 1, 8) > .0); joint = ss(.011, .002, e); lvl = (idn - .5) * 9; h = ss(0, .018, e) * 16 + lvl + mid * 7 + fine * 2.4 + grit * .8 - ck * 12; moss = ss(.0, .7, fn(2., 15, 2, 40) + joint * .6 - .15); wet = ss(-.2, .55, big + .35 * (1 - idn) - mid * .4)
        c = mix(col('#4a4d52'), col('#6d6a66'), idn) * (.82 + .22 * mid + .10 * fine + .06 * grit)[..., None]; c = mix(c, col('#23272a') * np.ones((S, S, 1)), np.clip(joint + ck * .8, 0, 1) * .85); c = mix(c, col('#33402a') * np.ones((S, S, 1)), moss * .42); c *= (1 - .42 * wet)[..., None]; save('flag', c, h, np.clip(.82 - .60 * wet * (1 - .5 * moss) + .10 * fine, .10, 1), amp=.55)
    def rock():
        rd = 1 - np.abs(fn(2.3, 21, 2, 120)); ck = cracks(22, 40, .06, .08); h = rd * 38 + mid * 16 + fine * 5 + grit * 1.6 - ck * 16; c = mix(col('#3a3a3d'), col('#6b655e'), ss(-.6, .9, mid + .5 * fine)) * (.62 + .5 * rd + .08 * grit)[..., None] * (1 - .55 * ck)[..., None]; save('rock', c, h, .86 + .08 * fine, amp=.42)
    def brick():
        w = .004 * fn(2., 31, 4, 50); ed, idn = slabs(8, 32, .12, minw=.13, maxw=.20); e = ed + w; j = ss(.009, .002, e); chip = ss(.45, .9, fn(1.7, 33, 4, 70)); h = ss(0, .012, e) * 14 + (idn - .5) * 6 + mid * 6 + fine * 2.2 - chip * 9; soot = ss(-.2, .9, big); c = mix(col('#4d4842'), col('#7a7065'), idn) * (.80 + .22 * mid + .10 * fine)[..., None]; c = mix(c, col('#1e1c1b') * np.ones((S, S, 1)), j * .8); c *= (1 - .38 * soot)[..., None]; save('brick', c, h, .88 - .10 * soot + .06 * fine, amp=.5)
    def roof():
        n = 12; u = X * n % 1; v = Y * 8; iv = np.floor(v); f = v % 1; cyl = np.sqrt(np.clip(1 - ((u - .5) / .36) ** 2, 0, 1)); trough = .25 * np.cos((u) * TAU) * 0; h = (cyl * 20 + f * 9 + trough) + mid * 2 + fine; idn = ((np.floor(X * n) * 7.13 + iv * 3.37) % 1); edge = ss(.90, 1., f); c = mix(col('#1e2a30'), col('#33474c'), idn) * (.55 + .55 * cyl + .14 * mid)[..., None] * (1 - .55 * edge)[..., None]; moss = ss(.2, .9, fn(2., 41, 2, 40)); c = mix(c, col('#3a4a2a') * np.ones((S, S, 1)), moss * .35); save('roof', c, h, .62 + .15 * moss + .06 * fine, amp=.55)
    def ice():
        c1 = cracks(51, 14, .030, .05); c2 = cracks(52, 60, .035, .05) * .55; c3 = cracks(53, 7, .016, .03); fr = ss(-.1, .8, big + .4 * mid); bub = ss(.16, .05, cells(900, 54)[0]) * (fn(2., 55, 1, 12) > .2); h = -c1 * 9 - c2 * 4 + fr * 3 + mid * 3 * fr + fine * 1.4 * fr; deep = .5 + .5 * fn(2.4, 56, 1, 10); c = mix(col('#0f2b40'), col('#3f7492'), np.clip(deep, 0, 1)); c = mix(c, col('#cfe6f2') * np.ones((S, S, 1)), np.clip(c1 * .75 + c2 * .5 + c3 * .8, 0, 1)); c = mix(c, col('#b9d3e2') * np.ones((S, S, 1)), fr * .52); c = mix(c, col('#dff2fb') * np.ones((S, S, 1)), bub * .4); save('ice', c, h, np.clip(.07 + .42 * fr + .30 * c1, .05, 1), amp=.5)
    def tech():
        g = 2; u = X * g % 1; v = Y * g % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)); seam = ss(.010, .004, e); q = np.abs(np.abs(u - .5) - .34); q2 = np.abs(np.abs(v - .5) - .34); inner = np.maximum(np.abs(u - .5), np.abs(v - .5)); ring = ss(.010, .004, np.abs(inner - .36)); tr = ((np.sin((X + Y) * TAU * 32) > .55) & (np.floor((X - Y) * 32) % 2 == 0)) | ((np.sin((X - Y) * TAU * 32) > .55) & (np.floor((X + Y) * 32) % 2 == 1)); tr = blur(tr.astype(float), 1.2) * (inner < .33); bolt = ss(.020, .014, np.hypot(np.abs(u - .5) - .44, np.abs(v - .5) - .44)); wear = ss(.0, .9, fn(1.8, 61, 3, 80)); sc = lines(160, 62, 1, 1, .02, .3); h = -seam * 12 - ring * 5 + tr * 4 + bolt * 5 + mid * 1.2 - sc * .8; idn = (np.floor(X * g) * 3 + np.floor(Y * g) * 5) % 4 / 4; c = mix(col('#1d2126'), col('#30363e'), idn + .1 * mid) * (1 + .30 * tr + .12 * sc)[..., None]; c = mix(c, col('#5a5348') * np.ones((S, S, 1)), wear * .28); c *= (1 - .7 * seam)[..., None]; arc = ring * ((np.abs(u - .5) < .16) | (np.abs(v - .5) < .16)); save('tech', c, h, np.clip(.34 + .22 * wear - .06 * tr + .3 * seam, .1, 1), glow=arc, amp=.5)
    def basalt():
        r = np.random.default_rng(71); p = r.random((70, 2)); wx = (X + .035 * fn(2.2, 72, 1, 24)) % 1; wy = (Y + .035 * fn(2.2, 73, 1, 24)) % 1; d, i = cKDTree(p, boxsize=1).query(np.stack([wx, wy], -1).reshape(-1, 2), 2); e = (d[:, 1] - d[:, 0]).reshape(S, S) * 8.4; idn = r.random(70)[i[:, 0]].reshape(S, S); heat = ss(-.25, .55, fn(2.4, 74, 1, 8)); ck = ss(.16, .02, e); gl = ck ** 1.4 * heat; h = ss(0, .55, e) * 26 + (idn - .5) * 12 + mid * 9 + fine * 3.4 + grit; c = mix(col('#17161a'), col('#37322f'), np.clip(idn * .7 + .3 * mid, 0, 1)) * (.8 + .2 * fine)[..., None]; c = mix(c, col('#7a2408') * np.ones((S, S, 1)), np.clip(gl, 0, 1)); ash = ss(.2, 1, fn(2., 75, 2, 60)); c = mix(c, col('#4b4643') * np.ones((S, S, 1)), ash * .35 * (1 - ck)); save('basalt', c, h, np.clip(.80 + .1 * fine - .3 * ck, 0, 1), glow=gl, amp=.5)
    def marble():
        g = 2; u = X * g % 1; v = Y * g % 1; e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v)); seam = ss(.006, .002, e); dia = np.abs(u - .5) + np.abs(v - .5); inl = ss(.009, .004, np.abs(dia - .46)) + ss(.007, .003, np.abs(dia - .40)); inl = np.clip(inl, 0, 1); star = ss(.0, .02, .16 * (1 + .55 * np.cos(4 * np.arctan2(v - .5, u - .5))) - np.hypot(u - .5, v - .5)); vein = ss(.90, .995, 1 - np.abs(fn(2.2, 81, 1, 60))) * .8 + ss(.93, .998, 1 - np.abs(fn(2., 82, 3, 90))) * .5; ck = cracks(83, 9, .014) * (fn(2., 84, 1, 6) > .15); inside = dia < .46; c = np.where(inside[..., None], col('#1a1214'), col('#121216')) * (1 + .35 * big + .2 * mid)[..., None]; c = mix(c, col('#6d6468') * np.ones((S, S, 1)), vein * .45); gold = np.clip(inl + star * .9, 0, 1); c = mix(c, col('#8a6428') * (.8 + .3 * mid[..., None]), gold); c *= (1 - .8 * np.clip(seam + ck, 0, 1))[..., None]; h = -seam * 6 - ck * 8 + gold * 1.6 + mid * .7; dust = ss(.0, 1, big + .5 * fine); save('marble', c, h, np.clip(.14 + .26 * dust + .10 * gold + .4 * ck, .06, 1), amp=.5)
    def cobble():
        a, b, i, n = cells(230, 91, .8, 1.15); r = np.random.default_rng(92).random(n)[i]; e = b - a + .05 * fine; st = np.sqrt(np.clip(ss(0, .7, e), 0, 1)); mud = ss(-.05, .55, fn(2.3, 93, 1, 14) + .3 * (1 - st)); h = st * 20 * (1 - .75 * mud) + r * 5 + mid * 4 + fine * 2 + mud * 5; c = mix(col('#35363a'), col('#5a5650'), r) * (.72 + .28 * st + .16 * mid)[..., None]; c = mix(c, col('#1c1b18') * np.ones((S, S, 1)), (1 - st) * .7); c = mix(c, col('#2a2620') * np.ones((S, S, 1)), mud * .75); pud = ss(.28, .75, fn(2.6, 94, 1, 9)); c *= (1 - .45 * pud)[..., None]; h = h * (1 - pud) + 8 * pud; save('cobble', c, h, np.clip(.84 - .76 * pud - .18 * mud, .05, 1), amp=.5)
    def planks():
        n = 7; u = X * n; iu = np.floor(u); f = u % 1; r = (iu * .618) % 1; gr = fn(1.5, 101, 4, 1e9, sx=1., sy=.03); e = np.minimum(f, 1 - f); gap = ss(.035, .01, e); yb = (Y + r) % .5; bt = ss(.004, .001, np.minimum(yb, .5 - yb)); h = -gap * 16 - bt * 10 + gr * 4 + fine; c = mix(col('#33241a'), col('#5c4431'), r) * (.8 + .25 * gr)[..., None] * (1 - .8 * np.clip(gap + bt, 0, 1))[..., None]; save('planks', c, h, .74 + .1 * gr, amp=.5)
    def seal():
        """bronze oath-seal: seven-pointed star grate in concentric rings (disc decal, alpha = coverage)"""
        from PIL import Image
        x, y = X * 2 - 1, Y * 2 - 1; r = np.hypot(x, y); a = np.arctan2(y, x); H = np.zeros((S, S)); ring = lambda c, w: ss(w, w * .5, np.abs(r - c)); H = np.maximum.reduce([ring(.95, .040), ring(.70, .022), ring(.30, .024), ring(.82, .012)]); st = np.zeros((S, S))
        for k in range(7):
            p0, p1 = [np.array([np.cos(q), np.sin(q)]) * .69 for q in (TAU * k / 7, TAU * (k + 3) / 7)]; d = p1 - p0; L = d @ d; t = np.clip(((x - p0[0]) * d[0] + (y - p0[1]) * d[1]) / L, 0, 1); st = np.maximum(st, ss(.026, .013, np.hypot(x - p0[0] - t * d[0], y - p0[1] - t * d[1])))
        rad = ss(.10, .04, np.abs(((a / TAU * 28) % 1) - .5) * (r * .9)) * (r > .84) * (r < .93); gl = np.zeros((S, S), np.float32); rg = np.random.default_rng(5)
        for k in range(21):
            q = TAU * (k + .5) / 21; c = np.array([np.cos(q), np.sin(q)]) * .76; R = np.array([[np.cos(q), -np.sin(q)], [np.sin(q), np.cos(q)]]); P = np.array([[-.035, -.03], [.035, -.03], [-.035, .03], [.035, .03], [0, -.03], [0, .03], [0, 0], [-.035, 0], [.035, 0]]) @ R.T + c
            for _ in range(4): i, j = rg.choice(9, 2, replace=False); cv2.line(gl, tuple(np.int32((P[i] * .5 + .5) * S)), tuple(np.int32((P[j] * .5 + .5) * S)), 1., 6, cv2.LINE_AA)
        eye = ss(.20, .17, r) * (1 - ss(.075, .06, r)); H = np.clip(np.maximum.reduce([H, st, rad * .8, gl.astype(float), eye]), 0, 1); H = blur(H, 1.2); m_ = ss(.99, .975, r); h = H * 13 + mid * 2 + fine; c = mix(col('#0d0f10') * np.ones((S, S, 1)), col('#6b4f2a') * (.75 + .3 * mid[..., None]), H); ver = ss(.0, .8, fn(2., 111, 2, 60)); c = mix(c, col('#2f5a4c') * np.ones((S, S, 1)), ver * .55 * H); q = lambda z: (np.clip(z, 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(q(np.dstack([c, m_]))).save(f'{OUT}/seal.webp', quality=84, method=6); hh = h * .5; nx = -(np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) / 2; ny = -(np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) / 2; k = 1 / np.sqrt(nx ** 2 + ny ** 2 + 1); Image.fromarray(q(np.dstack([nx * k * .5 + .5, ny * k * .5 + .5, .62 - .24 * H + .1 * ver]))).save(f'{OUT}/seal_n.jpg', quality=82, subsampling=0)
    F = dict(flag=flag, rock=rock, brick=brick, roof=roof, ice=ice, tech=tech, basalt=basalt, marble=marble, cobble=cobble, planks=planks, seal=seal)
    for k in (only or F): F[k]()
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); build(sys.argv[1:] or None); fs = {f: os.path.getsize(f'{OUT}/{f}') // 1024 for f in sorted(os.listdir(OUT))}; print(fs, sum(fs.values()), 'KB')
