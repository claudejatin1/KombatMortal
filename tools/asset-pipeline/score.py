"""The soundtrack, written as note data and rendered with synth.py. Loops wrap their own reverb tails, so they repeat without a seam."""
import numpy as np
from functools import lru_cache
from synth import *
N = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11)
def m(s):  # 'd4', 'bb3', 'f#5'
    v = N[s[0]]; i = 1
    while s[i] in '#b' and not s[i].isdigit(): v += 1 if s[i] == '#' else -1; i += 1
    return v + 12 * (int(s[i:]) + 1)
class Song:
    def __init__(s, bpm, beats): s.b = 60 / bpm; s.L = int(round(beats * s.b * SR)); s.bus = {}
    def put(s, bus, beat, x, g=1., pan=0.):
        B = s.bus.setdefault(bus, np.zeros((2, s.L))); i = int(round(beat * s.b * SR)) % s.L; st = x if isinstance(x, tuple) else (x, x); gl, gr = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414
        for c, (y, k) in enumerate(zip(st, (gl, gr))):
            y = np.asarray(y); p = i; r = 0
            while r < len(y): q = min(s.L - p, len(y) - r); B[c, p:p + q] += y[r:r + q] * g * k; r += q; p = 0
    def notes(s, bus, inst, L, t=0, g=1., pan=0., tr=0):
        """L: 'note:beats' tokens, '-' rests, '+' chords as c4+e4+g4"""
        p = t
        for tok in (L.split() if isinstance(L, str) else L):
            a, d = tok.split(':'); d = float(d)
            if a != '-':
                v = g; a2 = a
                if a.endswith('!'): v = g * 1.35; a2 = a[:-1]
                for x in a2.split('+'): s.put(bus, p, inst(m(x) + tr, d * s.b), v, pan)
            p += d
        return p
    def wet(s, bus, sec, wet, damp=5200): B = s.bus[bus]; T = np.concatenate([B, B], 1); L, R = verb2(T[0], T[1], sec, wet, damp); s.bus[bus] = np.stack([L[s.L:2 * s.L], R[s.L:2 * s.L]])
    def master(s, gains, drive=1.25, rms=.17, tilt=1.):
        """sum, tilt the spectrum toward what a phone speaker can play, then glue and limit"""
        X = sum(s.bus[k] * gains.get(k, 1) for k in s.bus); T = np.concatenate([X, X], 1); o = []
        for c in T:
            c = np.asarray(hp(c, 42)); low = np.asarray(lp(c, 125)); air = np.asarray(hp(c, 2600)); mid = np.asarray(bp(c, 420, 2600, 1)); o.append(c - low * .52 * tilt + mid * .55 * tilt + air * 1.5 * tilt)
        T = np.stack(o); e = np.sqrt(np.maximum(1e-9, np.asarray(lp(np.maximum((T ** 2).mean(0), 0), 6, 1)))); th = np.sqrt((T ** 2).mean()) * 1.05; T = T * np.where(e > th, (th / np.maximum(e, 1e-6)) ** .45, 1.); T = T[:, s.L:2 * s.L]
        T *= rms / np.sqrt((T ** 2).mean()); return np.tanh(T * drive) / np.tanh(drive) * .93
C = lru_cache(maxsize=None)
r3 = lambda d: round(d, 3)
def cached(f): g = C(lambda a, d: f(a, d)); return lambda a, d: g(a, r3(d))
# ---- instruments --------------------------------------------------------------------------------------------------------------
@cached
def stac(n, d): s = min(.34, d * .95 + .05); x = super_(hz(n), s, .009, 4) + super_(hz(n), s, .004, 2) * .5; return np.asarray(lp(x, 3000 + n * 14) * adsr(s, .008, .10, .38, .09)) * .5
@cached
def stri(n, d): s = d + .25; t = tt(s); f = hz(n) * (1 + .0045 * np.sin(TAU * 5.4 * t) * np.minimum(1, t / .4)); k = len(t); x = sum(saw(f * (1 + q), k, i * .31) for i, q in enumerate((-.0055, -.0015, .002, .005))) / 4; return np.asarray(lp(hp(x, 160), 3400) * adsr(s, .07, .2, .85, .25)) * .5
def pad_(cut, vib=.003):
    @cached
    def f(n, d):
        s = d + .9; t = tt(s); k = len(t); o = []
        for c in (0, 1): x = sum(saw(hz(n) * (1 + q + vib * np.sin(TAU * (.3 + .1 * i) * t + i + c)), k, (i * .37 + c * .21) % 1) for i, q in enumerate((-.0062, -.002, .0022, .006))) / 4; o.append(np.asarray(lp(x, cut, 2) * adsr(s, min(.7, d * .35), .3, .85, .9)) * .42)
        return tuple(o)
    return f
pad, dark = pad_(1500), pad_(620)
@cached
def choir(n, d):
    s = d + .6; t = tt(s); k = len(t); o = []
    for c in (0, 1): x = sum(saw(hz(n) * (1 + q + .005 * np.sin(TAU * (4.7 + .3 * i) * t + i * 2 + c) * np.minimum(1, t / .5)), k, (i * .29 + c * .4) % 1) for i, q in enumerate((-.008, -.0026, .003, .0076))) / 4 + np.asarray(noise(s)) * .02; y = bp(x, 480, 900, 1) * 1.1 + bp(x, 950, 1450, 1) * .8 + bp(x, 2300, 3100, 1) * .4; o.append(np.asarray(lp(y, 4200) * adsr(s, min(.22, d * .3), .3, .9, .55)) * .8)
    return tuple(o)
@cached
def brass(n, d): s = d + .12; t = tt(s); k = len(t); x = np.asarray(sum(saw(hz(n) * (1 + q - .012 * np.exp(-t / .03)), k, i * .3) for i, q in enumerate((-.003, .001, .004))) / 3); fc = 350 + (900 + n * 32) * np.minimum(1, t / .05) * (.55 + .45 * np.exp(-t / .3)); y = svf(x, np.asarray(fc), 1.1); return np.asarray(sat(y * adsr(s, .025, .15, .8, .10), 2.2)) * .5
@cached
def koto(n, d): s = max(1.1, d + .5); x = ks(n_(s), hz(n), .62, .9962, n * 7 + 1, .010); return np.asarray(fade(hp(x, 90) * 1.0 + bp(x, 1800, 5200) * .5, .001, .1)) * .9
@cached
def low_pluck(n, d): s = max(.8, d + .3); x = ks(n_(s), hz(n), .5, .996, n * 3 + 5, .016); return np.asarray(sat(fade(lp(x, 2600), .001, .1) * 2.2, 1.6)) * .55
def _gt(n, d, mute):
    o = []; s = d * (.55 if mute else 1) + .06
    for c in (0, 1): x = sum(ks(n_(s), hz(n + q) * (1 + (c - .5) * .003), .75, .985 if mute else .9975, n * 11 + q + c * 97, .006) * a for q, a in ((0, 1.), (7, .8), (12, .55))); x = np.asarray(hp(x, 90)) * adsr(s, .001, .05 if mute else .3, .5 if mute else .85, .03); y = np.tanh(np.asarray(x) * 26) * .6 + np.tanh(np.asarray(x) * 7) * .4; y = lp(bp(y, 95, 5200, 2), 4300, 2) - .35 * bp(y, 380, 640, 1); o.append(np.asarray(fade(y, .001, .02)) * .52)
    return tuple(o)
gtr = cached(lambda n, d: _gt(n, d, False)); chug = cached(lambda n, d: _gt(n, d, True))
@cached
def bass(n, d): s = d + .05; k = n_(s); t = tt(s); x = saw(hz(n), k) * .6 + np.sin(TAU * hz(n) * np.asarray(t)) * .9; return np.asarray(sat(lp(x, 760) * adsr(s, .004, .12, .75, .05), 1.9)) * .62
@cached
def acid(n, d): s = min(.22, d + .03); k = n_(s); t = np.asarray(tt(s)); return np.asarray(sat(svf(saw(hz(n), k) * .8, 300 + 3600 * np.exp(-t / .05), 4.) * np.asarray(adsr(s, .002, .08, .4, .04)), 1.5)) * .42
@cached
def flute(n, d): s = d + .22; t = np.asarray(tt(s)); f = hz(n) * (1 - .030 * np.exp(-t / .045) + .009 * np.sin(TAU * 5. * t) * np.clip((t - .25) / .5, 0, 1)); p = TAU * np.cumsum(f) / SR; b = np.asarray(bp(noise(s), hz(n) * .9, hz(n) * 2.4)) * (.12 + .4 * np.exp(-t / .05)); return (np.sin(p) + .32 * np.sin(2 * p) + .10 * np.sin(3 * p) + b) * np.asarray(adsr(s, .05, .1, .85, .2)) * .42
@cached
def bell(n, d): s = 2.6; t = np.asarray(tt(s)); return np.sin(TAU * hz(n) * t + 2.2 * np.exp(-t / .5) * np.sin(TAU * hz(n) * 3.01 * t)) * np.exp(-t / .8) * .4
@cached
def organ(n, d): s = d + .3; t = np.asarray(tt(s)); return sum(np.sin(TAU * hz(n) * h * t + h) * a for h, a in ((.5, .5), (1, 1), (2, .6), (3, .4), (4, .35), (6, .2), (8, .14))) * np.asarray(adsr(s, .06, .05, 1, .28)) * .2
@cached
def piano(n, d): s = 2.8; t = np.asarray(tt(s)); f = hz(n); return sum(np.sin(TAU * f * h * (1 + .0004 * h * h) * t) * np.exp(-t * (.9 + h * .7 + f / 700)) / h ** 1.35 for h in range(1, 8)) * np.minimum(1, t * 250) * .55 + np.asarray(smk(.05, 400, 2500, .008)).repeat(1)[:1].sum() * 0
def smk(s, lo, hi, d): return bp(noise(s), lo, hi) * exp(s, d)
# ---- percussion ---------------------------------------------------------------------------------------------------------------------
def _taiko(f, p): s = .5 + p * .5; return np.asarray(norm(sat((sweep(s, f * 2.1, f, .18) * exp(s, .20 * p) + sweep(s, f * 3.3, f * 1.8, .2) * exp(s, .07) * .45 + smk(s, 400, 2600, .012) * .7 + bp(noise(s), 90, 420) * exp(s, .05) * .5), 1.6)))
D = dict(O=_taiko(58, 1.3), o=_taiko(78, 1.), t=_taiko(118, .6), k=np.asarray(norm(sat(sweep(.32, 170, 46, .16) * exp(.32, .09) + smk(.32, 2500, 7000, .004) * .6, 2.2))), s=np.asarray(norm(sat(sweep(.26, 260, 170, .3) * exp(.26, .06) * .8 + smk(.26, 1200, 8500, .07) * 1.1, 1.5))), h=np.asarray(norm(hp(noise(.07), 7500) * exp(.07, .016))) * .5, H=np.asarray(norm(hp(noise(.35), 6800) * exp(.35, .10))) * .5, c=np.asarray(norm(hp(noise(1.9), 3800) * exp(1.9, .5) + sum(np.sin(TAU * f * tt(1.9)) for f in (3120, 4230, 5410, 6790)) * exp(1.9, .4) * .1)), x=np.asarray(norm(bp(noise(.2), 900, 3400) * exp(.2, .03) + bp(noise(.2), 2500, 7000) * exp(.2, .012))), r=np.asarray(norm(sum(np.sin(TAU * f * tt(.8)) * exp(.8, .22) for f in (811, 1287, 2090, 3377)))) * .6, w=np.asarray(norm(bp(noise(1.6), 900, 9000) * (tt(1.6) / 1.6) ** 3)), g=np.asarray(norm(sum(np.sin(TAU * 58 * q * tt(5.) * (1 + .002 * np.sin(TAU * 2.7 * tt(5.)))) * exp(5., 1.6 / (1 + i * .25)) / (1 + i * .4) for i, q in enumerate((1, 1.52, 2.03, 2.71, 3.4, 4.16, 5.43)))))
         )
def drums(S, bus, pat, beat, step=.25, g=1., pan=None):
    for i, ch in enumerate(pat.replace(' ', '').replace('|', '')):
        if ch in D: S.put(bus, beat + i * step, D[ch], g * (1.12 if i % 4 == 0 else .9) * (.96 + .08 * rng.random()), (pan or {}).get(ch, {'t': .35, 'o': -.2, 'h': .3, 'x': -.35, 'r': .4}.get(ch, 0)))
def chords(S, bus, inst, L, beats, t=0, g=1.):
    for i, c in enumerate(L): S.notes(bus, inst, f'{c}:{beats}', t + i * beats, g)
# ================================================================================================================== pieces
def battle1():  # Seven Vows: war drums, strings, koto, choir, then guitars. D minor, 140
    S = Song(140, 128); ost = {'d': 'd3 d3 f3 d3 g3 d3 a3 g3', 'bb': 'bb2 bb2 d3 bb2 f3 bb2 g3 f3', 'c': 'c3 c3 e3 c3 g3 c3 a3 g3', 'g': 'g2 g2 bb2 g2 d3 g2 f3 d3', 'a': 'a2 a2 c#3 a2 e3 a2 g3 e3'}; prog = 'd d bb c d g a a'.split(); ch = dict(d='d3+a3+d4+f4', bb='bb2+f3+d4+f4', c='c3+g3+c4+e4', g='g2+d3+bb3+d4', a='a2+e3+a3+c#4'); hi = dict(d='d4+f4+a4', bb='d4+f4+bb4', c='c4+e4+g4', g='d4+g4+bb4', a='c#4+e4+a4'); mel = 'd5:1.5 f5:.5 e5:1 d5:1 a5:3 g5:1 f5:1.5 g5:.5 f5:1 d5:1 e5:3 c5:1 d5:1.5 f5:.5 a5:1 c6:1 bb5:2 a5:1 g5:1 a5:2 g5:.5 f5:.5 e5:1 a5:3 -:1'; g1 = 'O..o ..o. O.o. t.tt'; g2 = 'O.oo O.o. O.oo t.tt'
    for b in range(32):
        c = prog[b % 8]; q = b * 4; S.notes('str', stac, ' '.join(x + ':.5' for x in ost[c].split()), q, .52, -.25); 
        if b >= 8: S.notes('str', stac, ' '.join(x + ':.5' for x in ost[c].split()), q, .34, .35, 12)
        S.notes('bass', bass, f'{ch[c].split("+")[0]}:.5 -:.5 ' * 4, q, .55 if b >= 16 else .4, 0, -12); drums(S, 'drum', g2 if b % 4 == 3 else g1, q, .25, .85); 
        if b % 8 == 0: S.put('drum', q, D['c'], .40, .2)
        if b % 8 == 7: drums(S, 'drum', 'tttt oooo OOOO tOtO', q, .25, .6)
        if 8 <= b: S.notes('choir', choir, f'{hi[c]}:4', q, .26 if b < 16 else .30)
        if b >= 16: S.notes('gtr', chug, ' '.join(f'{ch[c].split("+")[0]}{"!" if i in (0, 3, 6) else ""}:.5' for i in range(8)), q, .5, 0, 0) if b % 2 == 0 else S.notes('gtr', gtr, f'{ch[c].split("+")[0]}:1.5 {ch[c].split("+")[0]}:1.5 {ch[c].split("+")[0]}:1', q, .5); drums(S, 'kit', 'k.k. s.k. k.kk s..k', q, .25, .55); drums(S, 'kit', 'h.h.h.h.h.h.h.h.', q, .25, .28)
    k = 'd5:.5 a4:.5 c5:.5 a4:.5 g4:.5 a4:.5 f4:.5 g4:.5 a4:2 -:2 d5:.5 a4:.5 c5:.5 d5:.5 f5:.5 d5:.5 c5:.5 a4:.5 g4:1 e4:3'
    for r in (0, 4): S.notes('koto', koto, k, r * 4, .7, .3)
    S.notes('lead', flute, mel, 32, .62, .1); S.notes('lead', brass, mel, 64, .40, -.1, -12); S.notes('lead', stri, mel, 64, .42, .15); S.notes('lead', stri, mel, 96, .48, .1); S.notes('lead', brass, mel, 96, .46, -.1, -12); S.notes('koto', koto, ' '.join(f'{x}:.25' for x in 'd5 a4 f4 a4 d5 a4 f4 a4 d5 a4 f4 a4 d5 a4 f5 a4'.split()) , 120, .4, .3)
    for x, s, w in (('str', 1.4, .28), ('choir', 2.6, .5), ('drum', 1.6, .22), ('koto', 1.8, .34), ('lead', 2.2, .34), ('gtr', .8, .10)): S.wet(x, s, w)
    return S.master(dict(str=1.05, choir=1.05, drum=.74, kit=.95, bass=.62, gtr=.74, lead=1.45, koto=1.1))
def battle2():  # Iron and Cinder: down-tuned guitars, machine percussion, acid sequence. E phrygian, 144
    S = Song(144, 128); R = ['e2! e2 - e2 e2! - e2 e2 - e2 e2! - f2! f2 - f2'.split(), 'e2! e2 - e2 e2! - e2 e2 - g2! - f2! - e2 e2 e2'.split()]; prog = 'e e f e e g f e'.split(); hi = dict(e='e4+g4+b4', f='f4+a4+c5', g='d4+g4+b4', d='d4+f#4+a4'); root = dict(e='e1', f='f1', g='g1'); seq = dict(e='e3 b3 e4 b3 f4 e4 b3 g3', f='f3 c4 f4 c4 g4 f4 c4 a3', g='g3 d4 g4 d4 a4 g4 d4 b3'); mel = 'e5:2 f5:1 e5:1 b4:3 -:1 a4:1 c5:1 b4:1 a4:1 b4:3 -:1 e5:2 f5:1 g5:1 a5:2 g5:1 f5:1 e5:1.5 f5:.5 d5:1 c5:1 b4:3 -:1'
    for b in range(32):
        q = b * 4; c = prog[b % 8]; heavy = not (8 <= b < 12); 
        if heavy: S.notes('gtr', chug, ' '.join(f'{x}:.25' for x in R[b % 2]), q, .60, 0, {'e': 0, 'f': 1, 'g': 3}[c]) if b < 16 or b % 4 != 3 else S.notes('gtr', gtr, 'e2:1 f2:1 g2:1 f2:1', q, .52)
        S.notes('bass', bass, f'{root[c]}:.5 ' * 8, q, .6, 0, 12); S.notes('seq', acid, ' '.join(f'{x}:.25' for x in (seq[c] + ' ') .split() * 2), q, .34 if b < 8 else .5, .3 if b % 2 else -.3); drums(S, 'kit', 'k..k s.k. .kk. s.k.' if b % 4 != 3 else 'k..k s.k. ssks kkss', q, .25, .8 if heavy else .45); drums(S, 'kit', 'h.hh h.hh h.hh h.H.', q, .25, .30); drums(S, 'mach', '..r. ..x. .r.. x.xr', q, .25, .38)
        if b % 8 == 0: S.put('kit', q, D['c'], .42, -.2)
        if b % 8 == 7: S.put('mach', q, D['w'], .4)
        if b >= 12: S.notes('choir', choir, f'{hi[c]}:4', q, .20)
        if b >= 16: drums(S, 'drum', 'O...o...O..o..tt', q, .25, .6)
    S.notes('lead', stri, mel, 32, .36, .1); S.notes('lead', acid, mel, 32, .3, 0, -12); S.notes('lead', brass, mel, 64, .46, 0, -12); S.notes('lead', stri, mel, 64, .42, .1); S.notes('lead', brass, mel, 96, .5, 0, -12); S.notes('lead', stri, mel, 96, .5, .1); S.notes('lead', choir, mel, 96, .34, 0)
    for x, s, w in (('seq', 1., .2), ('choir', 2.4, .5), ('drum', 1.4, .2), ('mach', 1.2, .3), ('lead', 1.8, .3), ('gtr', .6, .08)): S.wet(x, s, w)
    return S.master(dict(gtr=.82, bass=.58, kit=.85, seq=.95, choir=.95, mach=.85, lead=1.35, drum=.6))
def battle3():  # The Last Warrior: choir and organ over guitars. C minor, 132
    S = Song(132, 128); prog = 'c ab f g c eb db g'.split(); lo = dict(c='c2', ab='ab1', f='f1', g='g1', eb='eb2', db='db2'); ch = dict(c='c4+eb4+g4', ab='c4+eb4+ab4', f='c4+f4+ab4', g='b3+d4+g4', eb='bb3+eb4+g4', db='db4+f4+ab4'); ost = dict(c='c3 g3 eb3 g3', ab='ab2 eb3 c3 eb3', f='f2 c3 ab2 c3', g='g2 d3 b2 d3', eb='eb3 bb3 g3 bb3', db='db3 ab3 f3 ab3'); mel = 'g4:2 ab4:1 g4:1 eb5:3 d5:1 c5:2 bb4:1 ab4:1 g4:3 -:1 c5:2 d5:1 eb5:1 g5:3 f5:1 f5:1.5 eb5:.5 db5:1 c5:1 b4:3 -:1'
    for b in range(32):
        q = b * 4; c = prog[b % 8]; S.notes('org', organ, f'{lo[c]}+{ch[c]}:4', q, .5 if b < 8 or b >= 24 else .3, 0); S.notes('choir', choir, f'{ch[c]}:4', q, .34); S.notes('str', stac, ' '.join(x + ':.25' for x in (ost[c].split() * 4)), q, .44, -.3); S.notes('str', stac, ' '.join(x + ':.25' for x in (ost[c].split() * 4)), q, .26, .3, 12); drums(S, 'drum', 'O..O ..o. O..o o.tt' if b % 4 != 3 else 'O.oO o.oO tttt OOOO', q, .25, .95); S.notes('bass', bass, f'{lo[c]}:.5 ' * 8, q, .5, 0, 12)
        if b >= 8: S.notes('gtr', chug, ' '.join(f'{lo[c]}{"!" if i % 3 == 0 else ""}:.25' if i % 8 not in (5, 7) else '-:.25' for i in range(16)), q, .52, 0, 12) if b % 4 != 3 else S.notes('gtr', gtr, f'{lo[c]}:2 {lo[c]}:2', q, .5, 0, 12); drums(S, 'kit', 'k.kk s.k. k.k. s.kk', q, .25, .6)
        if b % 8 == 0: S.put('drum', q, D['c'], .45); S.put('drum', q, D['g'], .4)
    S.notes('lead', brass, mel, 0, .5, 0, -12); S.notes('lead', choir, mel, 32, .55, 0, 0); S.notes('lead', stri, mel, 64, .5, .1, 0); S.notes('lead', brass, mel, 64, .5, -.1, -12); S.notes('lead', stri, mel, 96, .56, .1, 12); S.notes('lead', choir, mel, 96, .5); S.notes('lead', brass, mel, 96, .55, -.1, -12)
    for x, s, w in (('str', 1.4, .28), ('choir', 3., .55), ('drum', 1.9, .26), ('org', 2.6, .4), ('lead', 2.4, .36), ('gtr', .8, .1)): S.wet(x, s, w)
    return S.master(dict(str=1., choir=1.15, drum=.72, kit=.9, bass=.5, gtr=.74, org=.75, lead=1.4))
def menu():  # The Oath: slow, wide, D minor, 60
    S = Song(60, 64); L = ['d3+a3+d4+f4', 'bb2+f3+d4+f4', 'g2+d3+bb3+d4', 'a2+e3+a3+c#4', 'd3+a3+d4+f4', 'f2+c3+a3+c4', 'g2+d3+g3+bb3', 'a2+e3+a3+c#4']
    chords(S, 'pad', pad, L * 2, 4, 0, .5); chords(S, 'pad', dark, [x.split('+')[0] for x in L] * 2, 4, 0, .9); chords(S, 'choir', choir, ['f4+a4', 'd4+f4', 'd4+g4', 'c#4+e4', 'f4+a4', 'c4+f4', 'd4+g4', 'e4+a4'], 4, 32, .34)
    for r in (0, 32): S.notes('koto', koto, 'd5:.5 a4:.5 f4:1 a4:2 d5:.5 f5:.5 d5:3 bb4:.5 d5:.5 g4:3 a4:.5 e4:.5 c#5:3 d5:.5 a4:.5 f4:1 d4:2 c5:.5 a4:.5 f4:3 g4:.5 bb4:.5 d5:3 c#5:.5 a4:.5 e4:3', r, .75, .25)
    S.notes('lead', flute, '-:4 a5:2 g5:1 f5:1 d5:3 -:1 e5:3 -:1 -:4 c5:1.5 d5:.5 f5:2 g5:1 f5:1 d5:2 e5:3 -:1', 32, .55, -.1); S.notes('lead', stri, 'd4:4 f4:4 d4:4 e4:4 f4:4 a4:4 bb4:4 a4:4', 32, .30, .2)
    for b in range(16): S.put('drum', b * 4, D['O'], .8 if b % 2 == 0 else .4); S.put('drum', b * 4 + .5, D['O'], .35) if b % 4 == 3 else None
    for b in (0, 32): S.put('drum', b, D['g'], .5)
    S.put('drum', 30.4, D['w'], .25)
    for x, s, w in (('pad', 3.2, .4), ('choir', 3.6, .6), ('koto', 2.8, .5), ('lead', 3.2, .55), ('drum', 3., .5)): S.wet(x, s, w, 4200)
    return S.master(dict(pad=.8, choir=.95, koto=1.15, lead=1.2, drum=.62), 1.1, .13)
def story():  # What the Sword Remembers: piano and strings, 64
    S = Song(64, 64); L = ['d3+a3+f4', 'bb2+f3+d4', 'f3+c4+a4', 'c3+g3+e4', 'g2+d3+bb3', 'd3+a3+f4', 'a2+e3+c#4', 'a2+e3+c4']; arp = ['d3 a3 d4 f4 a4 f4 d4 a3', 'bb2 f3 bb3 d4 f4 d4 bb3 f3', 'f3 c4 f4 a4 c5 a4 f4 c4', 'c3 g3 c4 e4 g4 e4 c4 g3', 'g2 d3 g3 bb3 d4 bb3 g3 d3', 'd3 a3 d4 f4 a4 f4 d4 a3', 'a2 e3 a3 c#4 e4 c#4 a3 e3', 'a2 e3 a3 c4 e4 c4 a3 e3']
    for r in (0, 1):
        for i, a in enumerate(arp): S.notes('pno', piano, ' '.join(x + ':.5' for x in a.split()), r * 32 + i * 4, .55, -.1)
    chords(S, 'pad', pad, L * 2, 4, 0, .36); S.notes('mel', piano, 'a5:2 f5:1 e5:1 d5:3 -:1 c5:1.5 d5:.5 f5:2 e5:3 -:1 d5:2 bb4:1 d5:1 a4:3 -:1 c#5:1.5 e5:.5 g5:2 e5:3 -:1', 0, .8, .15); S.notes('str', stri, 'a4:2 f4:1 e4:1 d4:4 c4:1.5 d4:.5 f4:2 e4:4 d4:2 bb3:1 d4:1 a4:4 g4:2 e4:2 a4:4', 32, .5, .15); S.notes('str', stri, 'f4:4 d4:4 a4:4 g4:4 bb4:4 f4:4 e4:4 e4:4', 32, .3, -.2); S.notes('str', flute, '-:16 d5:2 f5:2 a5:4 g5:2 e5:2 c5:3 -:1', 32, .32, -.1)
    for x, s, w in (('pno', 2.4, .34), ('pad', 3., .4), ('mel', 2.8, .45), ('str', 3., .45)): S.wet(x, s, w, 4600)
    return S.master(dict(pno=.8, pad=.7, mel=1.05, str=1.), 1.05, .115, .7)
def tense():  # Something Is Behind You: pulse and unease, 80
    S = Song(80, 64); r = 'd d eb d d f eb d eb d d c# d eb f eb'.split(); 
    for b in range(16):
        n = r[b]; q = b * 4; S.notes('str', stac, ' '.join((f'{n}3{"!" if i % 4 == 0 else ""}:.5' if i % 8 != 7 else f'{n}4:.5') for i in range(8)), q, .42, -.2); S.notes('pad', dark, f'{n}2:4', q, 1.); S.notes('pad', pad, ('d4+eb4+a4:4' if b % 4 == 2 else 'd4+a4:4'), q, .26); drums(S, 'drum', 'O.o. .... O.o. ....' if b % 4 != 3 else 'O.o. ..t. O.o. t.tt', q, .25, .75)
        if b % 4 == 1: S.notes('koto', koto, '-:1 a4:.25 bb4:.25 a4:2.5', q, .55, .3)
        if b % 8 == 7: S.put('drum', q + 1, D['w'], .4)
    S.notes('ch', choir, 'a4:8 bb4:8 a4:8 g#4:8', 32, .3); S.notes('ch', stri, 'd5:4 eb5:4 d5:4 c#5:4 d5:4 f5:4 eb5:4 d5:4', 32, .22, .2)
    for x, s, w in (('str', 1.8, .3), ('pad', 3., .4), ('koto', 2.6, .5), ('drum', 2.4, .4), ('ch', 3.2, .6)): S.wet(x, s, w, 4200)
    return S.master(dict(str=1.35, pad=.75, koto=1.2, drum=.62, ch=1.1), 1.15, .125)
def dread():  # The Throne: organ, low choir, bells. C minor, 80
    S = Song(80, 64); L = ['c2+c3+eb4+g4', 'ab1+ab2+c4+eb4', 'f1+f2+c4+f4+ab4', 'g1+g2+b3+d4+g4', 'c2+c3+eb4+g4', 'db2+db3+f4+ab4', 'ab1+ab2+c4+eb4', 'g1+g2+b3+f4']; chords(S, 'org', organ, L * 2, 4, 0, .55); chords(S, 'choir', choir, [x.split('+', 2)[2] for x in L] * 2, 4, 0, .3); chords(S, 'pad', dark, [x.split('+')[1] for x in L] * 2, 4, 0, .8); S.notes('ch', choir, 'g4:3 ab4:1 g4:4 f4:3 eb4:1 d4:4 eb4:2 g4:2 ab4:4 g4:2 eb4:2 d4:4', 32, .5)
    for b in range(0, 16, 2): S.put('drum', b * 4, D['g'], .45); S.put('drum', b * 4, D['O'], .9); S.put('drum', b * 4 + 6.5, D['O'], .5); S.put('drum', b * 4 + 7, D['O'], .7)
    S.notes('bell', bell, 'c5:8 g4:8 c5:8 b4:8 c5:8 db5:8 c5:8 g4:8', 0, .5, .3)
    for x, s, w in (('org', 3., .45), ('choir', 3.6, .6), ('ch', 3.4, .6), ('drum', 3., .5), ('bell', 3.4, .6)): S.wet(x, s, w, 4200)
    return S.master(dict(org=.85, choir=1.05, pad=.6, ch=1.15, drum=.6, bell=.9), 1.12, .13)
def sting(win):
    S = Song(100 if win else 70, 16 if win else 12)
    if win: chords(S, 'pad', choir, ['d4+f#4+a4', 'g4+b4+d5', 'a4+c#5+e5', 'd4+f#4+a4+d5'], 2, 0, .4); S.notes('b', brass, 'd4:.5 d4:.25 d4:.25 a4:1 b4:.75 a4:.25 g4:1 a4:.5 c#5:.5 e5:1 d5:3', 0, .75); S.notes('b', stri, 'd5:.5 d5:.25 d5:.25 a5:1 b5:.75 a5:.25 g5:1 a5:.5 c#6:.5 e6:1 d6:3', 0, .4); S.notes('l', bass, 'd2:2 g1:2 a1:2 d2:3', 0, .7, 0, 12); drums(S, 'd', 'O.oo O.O. O.oo O.O. O.oo tttt O...........', 0, .25, .9); S.put('d', 6, D['c'], .5); S.put('d', 6, D['g'], .4)
    else: chords(S, 'pad', pad, ['d3+f3+a3+d4', 'bb2+d3+f3+bb3', 'g2+bb2+d3+g3', 'd2+a2+d3+f3'], 2, 0, .6); S.notes('b', stri, 'a4:1.5 g4:.5 f4:1.5 d4:.5 d4:1 c#4:1 d4:3', 0, .7); S.notes('b', koto, '-:6 d4:.5 a3:.5 d3:2', 0, .7); S.put('d', 0, D['g'], .5); S.put('d', 6, D['O'], .9)
    for x in list(S.bus): S.wet(x, 2.6, .4)
    X = S.master(dict(pad=.7, b=1, l=.8, d=1), 1.15, .15); n = X.shape[1]; e = np.ones(n); f = n_(1.6); e[-f:] = np.linspace(1, 0, f) ** 1.5; return X * e
ALL = dict(menu=menu, battle1=battle1, battle2=battle2, battle3=battle3, story=story, tense=tense, dread=dread, victory=lambda: sting(True), defeat=lambda: sting(False))
def run(names, mp3):
    for k in names or ALL:
        X = ALL[k](); loop = k not in ('victory', 'defeat'); mp3(k, np.concatenate([X[:, -n_(2.):], X, X[:, : n_(.6)]], 1) if loop else X, 128 if k.startswith('battle') else 112, 2); print('   loop', X.shape[1] / SR, 'peak', round(float(np.abs(X).max()), 2), flush=True)
