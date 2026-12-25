"""Small software synthesiser: every sound in the game is generated from these building blocks."""
import numpy as np
from numba import njit
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; TAU = 2 * np.pi; rng = np.random.default_rng(7)
class Snd(np.ndarray):
    """array whose sums stretch to the longer sound and whose products trim to the shorter one"""
    __array_priority__ = 100
    def __add__(a, b):
        if np.ndim(b) == 1 and len(a) != len(b): o = np.zeros(max(len(a), len(b))); o[:len(a)] += a; o[:len(b)] += b; return o.view(Snd)
        return np.ndarray.__add__(a, b)
    __radd__ = __add__
    def __mul__(a, b):
        if np.ndim(b) == 1 and len(a) != len(b): n = min(len(a), len(b)); return np.ndarray.__mul__(a[:n], b[:n])
        return np.ndarray.__mul__(a, b)
    __rmul__ = __mul__
def _w(f): return lambda *a, **k: np.asarray(f(*a, **k)).view(Snd)
def n_(s): return int(round(s * SR))
def tt(s): return np.arange(n_(s)) / SR
def noise(s): return rng.standard_normal(n_(s))
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [max(20, lo), min(hi, SR * .49)], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, min(f, SR * .49), 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def exp(s, d): return np.exp(-tt(s) / d)
def adsr(s, a, d, su, r):
    n = n_(s); e = np.ones(n) * su; na, nd, nr = n_(a), n_(d), n_(r); na = min(na, n); e[:na] = np.linspace(0, 1, na) if na else 1; m = min(n, na + nd); e[na:m] = np.linspace(1, su, nd)[: m - na]; nr = min(nr, n); e[n - nr:] *= np.linspace(1, 0, nr); return e
def sweep(s, f0, f1, k=1.): t = tt(s) / s; f = f0 * (f1 / f0) ** (t ** k); return np.sin(TAU * np.cumsum(f) / SR)
def mix(*xs):
    n = max(len(x) for x in xs); o = np.zeros(n)
    for x in xs: o[: len(x)] += x
    return o
def at(x, t, y, g=1.):
    i = n_(t); n = min(len(y), len(x) - i)
    if n > 0: x[i:i + n] += y[:n] * g
    return x
def fade(x, a=.002, b=.01): x = x.copy(); na, nb = n_(a), min(n_(b), len(x)); x[:na] *= np.linspace(0, 1, na); x[len(x) - nb:] *= np.linspace(1, 0, nb); return x
def norm(x, p=.9): m = np.abs(x).max(); return x * (p / m) if m > 0 else x
def sat(x, k=1.): return np.tanh(x * k) / np.tanh(k)
noise, tt, exp, adsr, sweep, bp, lp, hp, mix, norm, sat, fade = map(_w, (noise, tt, exp, adsr, sweep, bp, lp, hp, mix, norm, sat, fade))
_ir = {}
def ir(s, damp=4500, seed=1, pre=.012, st=False):
    k = (s, damp, seed, st)
    if k not in _ir:
        r = np.random.default_rng(seed); t = np.arange(n_(s)) / SR; f = lambda: lp(r.standard_normal(len(t)) * np.exp(-t * 6.9 / s), damp, 1) * np.minimum(1, t / pre); a = [f(), f()] if st else [f()]; _ir[k] = [x / np.sqrt((x ** 2).sum()) for x in a]
    return _ir[k]
def verb(x, s=1.2, wet=.25, damp=4500, tail=True): x = np.asarray(fade(np.asarray(x), 0, .014)); y = fftconvolve(x, ir(s, damp)[0]); y = y if tail else y[: len(x)]; o = np.zeros(len(y)); o[: len(x)] += x; return (o + y * wet).view(Snd)
def verb2(L, R, s=2.4, wet=.3, damp=5200): a, b = ir(s, damp, 5, .018, True); return L + fftconvolve(L * .8 + R * .2, a)[: len(L)] * wet, R + fftconvolve(R * .8 + L * .2, b)[: len(R)] * wet
@njit(cache=True)
def ks(n, f, bright, decay, seed, bend=0.):
    """plucked string"""
    np.random.seed(seed); N = int(44100 / f + 2); b = np.zeros(N * 2 + 4); lpv = 0.
    for i in range(N): v = np.random.random() * 2 - 1; lpv += (v - lpv) * bright; b[i] = lpv
    o = np.zeros(n); w = N; ph = 0.; M = len(b); prev = 0.
    for i in range(n):
        d = 44100 / (f * (1 + bend * np.exp(-i / 2600.))) - .5; r = w - d
        while r < 0: r += M
        j = int(r); fr = r - j; y = b[j % M] * (1 - fr) + b[(j + 1) % M] * fr; z = .5 * (y + prev); prev = y; v = z * decay; b[w % M] = v; w = (w + 1) % M; o[i] = v
    return o
@njit(cache=True)
def formant(src, F, BW, A):
    """time-varying parallel resonators: F, BW are [formants, samples]"""
    n = len(src); o = np.zeros(n)
    for k in range(F.shape[0]):
        y1 = y2 = 0.
        for i in range(n):
            r = np.exp(-np.pi * BW[k, i] / 44100); c = 2 * r * np.cos(2 * np.pi * F[k, i] / 44100); y = src[i] * (1 - r) + c * y1 - r * r * y2; y2 = y1; y1 = y; o[i] += y * A[k]
    return o
@njit(cache=True)
def svf(x, fc, q):
    """low-pass with a moving cutoff"""
    n = len(x); o = np.zeros(n); a = b = 0.
    for i in range(n): g = np.tan(np.pi * min(fc[i], 18000.) / 44100); k = 1 / q; h = 1 / (1 + g * (g + k)); v3 = x[i] - b; v1 = h * a + g * h * v3; v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; o[i] = v2
    return o
def saw(f, n, ph=0.): p = (np.cumsum(np.broadcast_to(f, n)) / SR + ph) % 1; return 2 * p - 1
def super_(f, s, det=.006, v=5):
    n = n_(s); o = np.zeros(n)
    for i in range(v): o += saw(f * (1 + det * (i - (v - 1) / 2) / ((v - 1) / 2 or 1)), n, rng.random())
    return o / v
# ---- voices ----------------------------------------------------------------------------------------------------------------
VOW = dict(a=(740, 1150, 2500, 3500), A=(660, 1220, 2450, 3450), e=(530, 1800, 2500, 3500), i=(310, 2150, 2850, 3600), o=(520, 860, 2450, 3300), u=(330, 900, 2300, 3250), m=(270, 900, 2100, 3000), r=(480, 1300, 1700, 3200))
def voice(vow, s, f0, female=False, rough=.3, breath=.25, seed=0, attack=.02, rel=.08, h=.0):
    r = np.random.default_rng(seed); n = n_(s); t = np.linspace(0, 1, n); k = 1.17 if female else .97; f = np.interp(t, np.linspace(0, 1, len(f0)), f0) * (1 + .012 * np.interp(t * s * 28, np.arange(int(s * 28) + 3), r.standard_normal(int(s * 28) + 3))) ; ph = np.cumsum(f) / SR; g = ph % 1; pulse = np.where(g < .62, .5 - .5 * np.cos(np.pi * np.minimum(g / .44, 1)), 0) * np.where(g > .44, np.cos(np.pi / 2 * np.clip((g - .44) / .18, 0, 1)), 1); src = np.diff(pulse, prepend=0) * 14 + .12 * (2 * g - 1)
    if rough: src *= 1 + rough * np.sin(TAU * ph * .5 + 1.2 * np.sin(TAU * 31 * t * s)) + rough * .5 * r.standard_normal(n) * (g < .5); src = np.tanh(src * (1 + rough * 2.4))
    nz = r.standard_normal(n); src = src * (1 - breath * .5) + nz * breath * (.35 + .65 * (g < .5)); e = adsr(s, attack, .05, .9, rel); src *= e
    if h: q = n_(h); q = min(q, n); src[:q] = src[:q] * .15 + nz[:q] * np.sin(np.linspace(0, np.pi, q)) * .55
    V = np.array([VOW[c] for c in vow]).T * k; V[0] *= 1.02 if female else 1; F = np.array([np.interp(t, np.linspace(0, 1, V.shape[1]), V[j]) for j in range(4)]); BW = np.array([[90], [110], [170], [250]]) * (1 + rough) * np.ones((4, n)); o = formant(np.asarray(src, float), F, BW, np.array([1., .72, .42, .24])); return fade(norm(hp(o, 90)), .003, .03)
