"""Fast procedural noise + UV-space rasterisation for texture painting (numba)."""
import numpy as np, numba as nb
@nb.njit(inline='always')
def _h(x, y, z, s):
    h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) & 0xffffffff; h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff; return (h ^ (h >> 16)) & 0xffffffff
@nb.njit(inline='always')
def _g(h, x, y, z):
    k = h & 15; u = x if k < 8 else y; v = y if k < 4 else (x if k == 12 or k == 14 else z); return (u if k & 1 == 0 else -u) + (v if k & 2 == 0 else -v)
@nb.njit(inline='always')
def _p(x, y, z, s):
    X, Y, Z = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); x -= X; y -= Y; z -= Z
    u = x * x * x * (x * (x * 6 - 15) + 10); v = y * y * y * (y * (y * 6 - 15) + 10); w = z * z * z * (z * (z * 6 - 15) + 10); r = 0.0
    for i in range(2):
        for j in range(2):
            for k in range(2): r += (u if i else 1 - u) * (v if j else 1 - v) * (w if k else 1 - w) * _g(_h(X + i, Y + j, Z + k, s), x - i, y - j, z - k)
    return r
@nb.njit(parallel=True, fastmath=True)
def perlin(P, f, seed):
    o = np.empty(len(P), np.float32)
    for i in nb.prange(len(P)): o[i] = _p(P[i, 0] * f, P[i, 1] * f, P[i, 2] * f, seed)
    return o
def fbm(P, f, seed=0, oct=4, gain=.5):
    o = np.zeros(len(P), np.float32); a = 1.; t = 0.
    for i in range(oct): o += a * perlin(P, f * 2 ** i, seed + i * 17); t += a; a *= gain
    return o / t
@nb.njit(parallel=True, fastmath=True)
def worley(P, f, seed):
    """distance to nearest and second nearest feature point"""
    o = np.empty((len(P), 2), np.float32)
    for i in nb.prange(len(P)):
        x, y, z = P[i, 0] * f, P[i, 1] * f, P[i, 2] * f; X, Y, Z = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); a = 9.; b = 9.
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    h = _h(X + dx, Y + dy, Z + dz, seed); q = _h(X + dx, Y + dy, Z + dz, seed + 7); px = X + dx + (h & 1023) / 1023.; py = Y + dy + ((h >> 10) & 1023) / 1023.; pz = Z + dz + (q & 1023) / 1023.
                    d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2
                    if d < a: b = a; a = d
                    elif d < b: b = d
        o[i, 0] = np.sqrt(a); o[i, 1] = np.sqrt(b)
    return o
@nb.njit
def raster(uv, tri, S, A):
    """Rasterise triangles in UV space, interpolating attributes A (n,k). Returns (S,S,k) and coverage id."""
    k = A.shape[1]; out = np.zeros((S, S, k), np.float32); cov = np.full((S, S), -1, np.int32)
    for t in range(len(tri)):
        a, b, c = tri[t]; x0, y0, x1, y1, x2, y2 = uv[a, 0] * S - .5, uv[a, 1] * S - .5, uv[b, 0] * S - .5, uv[b, 1] * S - .5, uv[c, 0] * S - .5, uv[c, 1] * S - .5
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(np.floor(min(y0, y1, y2)))), min(S - 1, int(np.ceil(max(y0, y1, y2)))) + 1):
            for x in range(max(0, int(np.floor(min(x0, x1, x2)))), min(S - 1, int(np.ceil(max(x0, x1, x2)))) + 1):
                u = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d; v = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d; w = 1 - u - v
                e = -.02 if cov[y, x] >= 0 else -.35
                if u >= e and v >= e and w >= e and (cov[y, x] < 0 or (u >= 0 and v >= 0 and w >= 0)):
                    cov[y, x] = t
                    for i in range(k): out[y, x, i] = u * A[a, i] + v * A[b, i] + w * A[c, i]
    return out, cov
def dilate(img, mask, it=6):
    import cv2
    img = img.copy(); m = mask.astype(np.uint8); k = np.ones((3, 3), np.uint8)
    for _ in range(it):
        g = cv2.dilate(m, k); ring = (g > 0) & (m == 0); s = cv2.blur(img * m[..., None], (3, 3)); c = cv2.blur(m.astype(np.float32), (3, 3)); s = s if s.ndim == 3 else s[..., None]
        img[ring] = s[ring] / c[ring][:, None]; m = g
    return img
