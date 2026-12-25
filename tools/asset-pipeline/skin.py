"""Procedural skin, face and eye painting in UV space. Everything is evaluated from 3D position so it follows the anatomy."""
import numpy as np, cv2
import mh
from noise import fbm, perlin, worley, raster, dilate
from kit import ss, lerp
def srgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
class Paint:
    def __init__(s, H, sk, S=2048):
        s.H = H; s.S = S; P, N, UV, T, AO = [], [], [], [], []; o = 0
        for m in sk.values(): P.append(m.pos); N.append(m.nor); UV.append(m.uv); T.append(m.tri + o); AO.append(m.col[:, 3]); o += len(m.pos)
        A = np.concatenate([np.concatenate(P), np.concatenate(N), np.concatenate(AO)[:, None]], 1).astype(np.float32); g, cov = raster(np.concatenate(UV).astype(np.float64), np.concatenate(T), S, A); s.map = g; s.mask = cov >= 0; s.P = g[s.mask][:, :3].astype(np.float64); s.N = g[s.mask][:, 3:6]; s.ao = np.clip(g[s.mask][:, 6], 0, 1); s.n = len(s.P); u = H.height / 1.85; s.u = u
        yy, xx = np.where(s.mask); s.uvp = np.stack([(xx + .5) / S, (yy + .5) / S], 1)
        e = np.array([H.eye('l')[0], H.eye('r')[0]]); s.ey = e[:, 1].mean(); s.ex = e[:, 0].mean(); s.ez = abs(e[1, 2]); s.er = H.eye('l')[1]; hu = np.linalg.norm(H.tail('head') - H.head('head')) / .16; s.hu = hu
        s.az = np.abs(s.P[:, 2]); s.side = np.sign(s.P[:, 2]); s.fx = s.P[:, 0]; s.fy = (s.P[:, 1] - s.ey) / hu; s.fz = s.az / hu; s.dez = s.ez / hu; pt, w = H.part(); d, i = H.tree.query(s.P[::1], 1, workers=-1); s.head = w[i, 1]; s.part = pt[i]; s.isface = (s.head > .5) & (s.uvp[:, 0] > .63) & (s.uvp[:, 1] > .15) & (s.uvp[:, 1] < .87)
        f = s.isface & (s.az < .012 * hu) & (s.fy < -.01) & (s.fy > -.06); s.nose = s.P[f][s.P[f][:, 0].argmax()] if f.any() else np.array([s.ex + .04, s.ey - .04, 0])
        s.lips = s.uvmask('lips'); s.lids = s.uvmask('eyelids'); s.ears = s.uvmask('ears'); s.nails = s.uvmask('fingernails')
        s.lipy = s.P[s.lips > .5][:, 1].mean() if (s.lips > .5).any() else s.ey - .075; s.n1 = fbm(s.P, 7 / u, 1, 3); s.n2 = fbm(s.P, 30 / u, 5, 3); s.n3 = fbm(s.P, 170 / u, 9, 3); s.n4 = perlin(s.P, 800 / u, 13); s.col = np.zeros((s.n, 3)); s.h = np.zeros(s.n); s.oil = np.full(s.n, .34); s.glow = np.zeros(s.n)
    def uvmask(s, n):
        m = cv2.imread(f'{mh.MPFB}/textures/mpfb_{n}.jpg', 0); m = cv2.resize(m, (s.S, s.S), interpolation=cv2.INTER_AREA); m = cv2.GaussianBlur(m, (0, 0), 2.2 * s.S / 2048); return m[s.mask] / 255.
    def near(s, p, r): return np.exp(-(((s.P - p) / (r * s.u)) ** 2).sum(1))
    def mix(s, c, a): c = srgb(c) if isinstance(c, str) else np.asarray(c); s.col = s.col * (1 - a[:, None]) + c * a[:, None]
    def mul(s, c, a): c = srgb(c) if isinstance(c, str) else np.asarray(c); s.col = s.col * (1 - a[:, None] + c * a[:, None])
    def base(s, tone, red='#a8432f', deep=None, contrast=1., veins=0., freckles=0., age=0.):
        H = s.H; s.col[:] = srgb(tone); s.col *= (1 + contrast * (.09 * s.n1 + .08 * s.n2 + .08 * s.n3 + .05 * s.n4))[:, None]
        r = np.clip(.10 + .35 * s.n2 + .25 * s.n1, 0, .4) * .55; J = H.J
        for n in ('lowerarm_l', 'lowerarm_r', 'calf_l', 'calf_r'): r += .28 * s.near(J[n][0], .045)
        for sd in 'lr':
            for f_ in ('index', 'middle', 'ring', 'pinky'): r += .25 * s.near(J[f'{f_}_01_{sd}'][0], .014) + .22 * s.near(J[f'{f_}_02_{sd}'][0], .010)
        r += .42 * s.near(s.nose, .014) + .16 * s.isface * np.exp(-(((s.fz - s.dez * 1.25) / .02) ** 2 + ((s.fy + .035) / .017) ** 2)) + .30 * s.ears; s.mix(red, np.clip(r * .62, 0, .5))
        if deep: s.mix(deep, np.clip(.5 * ss(.1, .9, -s.n1 - .4 * s.n2), 0, .4))
        # hollow of the eyes, nostrils, jaw line
        s.mul([.72, .60, .62], .55 * s.isface * np.exp(-(((s.fz - s.dez) / .019) ** 2 + ((s.fy + .012) / .012) ** 2)) * (1 + age)); s.mul([.82, .7, .7], .35 * s.lids)
        if veins:
            v = ss(.93, .995, 1 - np.abs(fbm(s.P, 13 / s.u, 71, 2) * 1.6)); m = np.zeros(s.n)
            for sd in 'lr': t, _ = H.limb(s.P, sd, 'arm'); m = np.maximum(m, ss(.35, .7, t) * ss(2.35, 1.9, t) * ((s.part == 2) | (s.part == 3)))
            m = np.maximum(m, .5 * (s.part == 0)); v *= m; s.mix('#5d5a6e', v * .30 * veins); s.h += v * .0011 * veins * s.u
        if freckles: a = worley(s.P, 260 / s.u, 3)[:, 0]; s.mix('#6d3b22', ss(.24, .1, a) * freckles * np.clip(.3 + s.n2, 0, 1) * .5)
        a = worley(s.P, 34 / s.u, 4)[:, 0]; s.mix('#3b2219', ss(.045, .02, a) * .55)
        w = ss(.80, .99, 1 - np.abs(fbm(s.P, 95 / s.u, 21, 2) * 1.5)); s.h -= w * .00012 * (1 + 2 * age); s.h += s.n2 * .0004 + s.n3 * .00016
        # knuckle / finger creases
        s.nail(tone)
    def nail(s, tone, c='#c79a86'): s.mix(c, s.nails * .55); s.oil = np.where(s.nails > .4, .85, s.oil)
    def torso(s, areola='#7a4030', hair=0., haircol='#1c1310'):
        b = mh.base()
        for uvc in ((.3255, .3012), (.4355, .3012)): d = np.hypot(s.uvp[:, 0] - uvc[0], s.uvp[:, 1] - uvc[1]); s.mix(areola, ss(.0135, .0095, d) * .75); s.mix(areola, ss(.004, .002, d) * .5)
    def mouth(s, lip='#9c5348', gloss=.7, line=True):
        s.mix(lip, np.clip(s.lips * .8, 0, 1) * (.85 + .3 * s.n3)); f = perlin(s.P * [1, .25, 1], 520 / s.hu, 33); s.h += s.lips * f * .00022; s.oil = lerp(s.oil, gloss, s.lips)
        u, v = s.uvp.T; te = (u > .672) & (u < .745) & (v > .075) & (v < .13); s.col[te] = srgb('#d8cdb4') * (.9 + .12 * s.n3[te])[:, None]; s.oil[te] = .8; to = (u > .618) & (u < .652) & (v < .08); s.col[to] = srgb('#7a2f33'); s.oil[to] = .8; im = (u > .752) & (v > .858) & (u < .93); s.col[im] = srgb('#4a1517') * (.7 + .3 * s.ao[im])[:, None]; s.oil[im] = .8; s.h[im | te | to] = 0
    def brows(s, col='#17100c', thick=1., angle=.0, arch=.35, density=1., gap=1.):
        t = (s.fz - s.dez * .40 * gap) / (s.dez * 1.46); tc = np.clip(t, 0, 1); c = .0222 + arch * .012 * np.sin(tc * np.pi * .8) + angle * .012 * (t - .4) - .010 * np.clip(t - .62, 0, 1) ** 1.3 * 3; hw = thick * np.interp(tc, [0, .12, .35, .7, 1.], [.0030, .0050, .0054, .0036, .0012]); d = s.fy - c; e = np.abs(d + .0008 * s.n3) / hw; m = ss(1.25, .30, e) * ss(-.03, .22, t) * ss(1.05, .80, t) * s.isface * (s.P[:, 0] > s.ex - .035)
        # individual hairs: noise stretched along the growth direction (up at the nose, sweeping outwards)
        an = lerp(1.15, .12, ss(0, .45, tc)) - .5 * np.clip(d / hw, -1, 1) * .5; al = s.fz * np.cos(an) + s.fy * np.sin(an); ac = -s.fz * np.sin(an) + s.fy * np.cos(an); st = perlin(np.stack([ac, al * .10, s.side * 7.], 1), 1500, 5) * .75 + perlin(np.stack([ac, al * .16, s.side * 3.], 1), 2600, 6) * .5; k = np.clip(m * density * (.80 + 1.0 * st), 0, 1); s.mix(col, k * .94); s.h += k * .0004 * s.hu; s.oil = lerp(s.oil, .1, k)
    def stubble(s, col='#2a1f1a', amount=.5, neck=.6, mous=1., dens=1., top=.0):
        jaw = s.isface * ss(s.nose[1] - .004 * s.hu + top, s.nose[1] - .014 * s.hu + top, s.P[:, 1]) + (1 - s.isface) * s.head * neck * ss(s.lipy - .11 * s.hu, s.lipy - .06 * s.hu, s.P[:, 1]); ck = ss(s.dez * 1.9, s.dez * 1.5, s.fz + .35 * (s.P[:, 1] - s.lipy) / s.hu); up = ss(-.052, -.070, s.fy - .42 * np.clip(s.fz - s.dez * .95, 0, 1)); m = np.clip(jaw, 0, 1) * np.maximum(up, 0) * (1 - s.lips) ; m *= np.where(s.fz < .012, lerp(1, .35, ss(s.lipy + .004, s.lipy + .012, s.P[:, 1]) * ss(.004, .001, s.fz)), 1); w = worley(s.P, 780 / s.u * dens, 41)[:, 0]; dot = ss(.42, .14, w); s.mix(col, np.clip(m * amount * (.38 + .62 * dot), 0, .92)); s.h += m * dot * .00016 * amount; return m
    def scalp(s, field, col='#15100d', amount=.9):
        """tint the skin under hair. field(rel) in the same head space as Hair.scalp"""
        H = s.H; c = lerp(H.head('head'), H.tail('head'), .55) + [.012 * H.scale, 0, 0]; rel = (s.P - c) / (.1 * s.hu); m = ss(0, .22, field(rel)) * (s.head > .5) * (1 - s.ears); st = perlin(np.stack([rel[:, 0] * .3, rel[:, 1] * .6, rel[:, 2]], 1), 60, 8); s.mix(col, np.clip(m * amount * (.88 + .3 * st), 0, 1)); s.h += m * st * .0002; return m
    def line(s, pts, w, soft=.4):
        """distance mask to a polyline in 3D (for scars and paint)"""
        pts = np.asarray(pts, float); d = np.full(s.n, 9.); tt = np.zeros(s.n)
        for i in range(len(pts) - 1): a, b = pts[i], pts[i + 1]; L = ((b - a) ** 2).sum(); t = np.clip((s.P - a) @ (b - a) / L, 0, 1); q = np.linalg.norm(s.P - a - t[:, None] * (b - a), axis=1); k = q < d; d[k] = q[k]; tt[k] = (i + t[k]) / (len(pts) - 1)
        return ss(w * s.u, w * soft * s.u, d + .0012 * s.n3 * s.u), tt
    def scar(s, pts, w=.004, col='#c98f80', deep=1.):
        m, t = s.line(pts, w * (1.)); f = m * ss(0, .12, t) * ss(1, .88, t); s.mix(col, f * .75); e = np.clip(s.line(pts, w * 1.9)[0] - m, 0, 1) * ss(0, .1, t) * ss(1, .9, t); s.mix('#6b2f28', e * .35); s.h += (-f * .0009 + e * .0004) * deep * s.u; s.oil = lerp(s.oil, .75, f)
    def dirt(s, amount=.3, col='#2b2019'): m = ss(.0, .8, s.n1 * .7 + s.n2 * .8 + .35 * (1 - s.ao)); s.mix(col, m * amount)
    def finish(s, path, size=2048, nsize=1024, npath=None, ao=.45):
        s.col *= (1 - ao + ao * s.ao[:, None] ** 1.2); s.col = np.clip(s.col, 0.01, 1); al = np.where(s.glow > .02, .5 - .5 * np.clip(s.glow, 0, 1), .5 + .5 * np.clip(s.oil, 0.02, 1)); im = np.zeros((s.S, s.S, 4), np.float32); im[s.mask] = np.concatenate([s.col, al[:, None]], 1); im = dilate(im, s.mask, 10); im[~s.mask & (im.sum(-1) == 0)] = [*s.col.mean(0), .67]
        from PIL import Image
        im = im if size == s.S else cv2.resize(im, (size, size), interpolation=cv2.INTER_AREA); Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=86, method=6)
        if npath:
            h = np.zeros((s.S, s.S), np.float32); h[s.mask] = s.h; h = dilate(h[..., None], s.mask, 6)[..., 0]; P = s.map[..., :3]; gx = np.linalg.norm(np.gradient(P, axis=1), axis=-1); gy = np.linalg.norm(np.gradient(P, axis=0), axis=-1); med = np.median(gx[s.mask]); gx = np.clip(cv2.GaussianBlur(gx, (0, 0), 2), med * .3, med * 3); gy = np.clip(cv2.GaussianBlur(gy, (0, 0), 2), med * .3, med * 3); nx = -np.gradient(h, axis=1) / gx; ny = -np.gradient(h, axis=0) / gy; er = cv2.erode(s.mask.astype(np.uint8), np.ones((5, 5))) > 0; nx[~er] = 0; ny[~er] = 0; n = np.stack([nx, ny, np.ones_like(nx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); n = cv2.resize(n, (nsize, nsize), interpolation=cv2.INTER_AREA); Image.fromarray((np.clip(n * .5 + .5, 0, 1) * 255 + .5).astype(np.uint8)).save(npath, quality=84, subsampling=0)

def eye_texture(path, iris='#5a3a1e', ring='#1a0f08', glow=0., S=256, red=.25, sclera='#e6dfd6', seed=1):
    """polar eye map: centre = pupil. matches Human.eyes() uv. alpha = 1 - glow"""
    y, x = (np.mgrid[0:S, 0:S] + .5) / S - .5; r = np.hypot(x, y) / .5; a = np.arctan2(y, x); P = np.stack([np.cos(a) * 3, np.sin(a) * 3, r * 2.2], -1).reshape(-1, 3); n = perlin(P, 6., seed).reshape(S, S); n2 = perlin(P * [1, 1, .2], 14., seed + 1).reshape(S, S); ir, pr = .255, .10; c = np.ones((S, S, 3)) * srgb(sclera); v = ss(.80, .99, 1 - np.abs(fbm(np.stack([x * 9, y * 9, x * 0], -1).reshape(-1, 3), 1.6, seed + 5, 3).reshape(S, S) * 2.2)); c = lerp(c, srgb('#b5453a'), (v * red * ss(.35, .9, r))[..., None]); c = lerp(c, srgb('#c98d80'), (ss(.62, 1., r) * .55)[..., None]); f = .72 + .55 * n2 + .35 * n; ic = srgb(iris) * f[..., None] * (1.15 - .5 * ss(pr, ir, r))[..., None] + srgb(iris) * (.55 * ss(.24, .14, r) * np.clip(n2 + .4, 0, 1))[..., None]; m = ss(ir + .018, ir - .012, r); c = lerp(c, np.clip(ic, 0, 1), m[..., None]); c = lerp(c, srgb(ring), (ss(ir - .055, ir, r) * m * .8)[..., None]); c = lerp(c, np.array([.012, .01, .01]), ss(pr + .014, pr - .008, r)[..., None])
    c *= (1 - .55 * ss(-.05, -.42, y + .0 * x) * (r > ir * .8))[..., None]; g = glow * m * ss(pr - .01, pr + .02, r) * np.clip(.6 + n2, 0, 1); im = np.concatenate([np.clip(c, 0, 1), (1 - g)[..., None]], -1)
    from PIL import Image
    Image.fromarray((im * 255).astype(np.uint8)).save(path, quality=90, method=6)
