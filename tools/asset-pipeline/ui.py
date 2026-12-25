"""Builds the wordmark, icons and web-font subsets used by the interface."""
import os, math, subprocess
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools import subset
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../frontend/assets/ui'); F = os.environ.get('OFL_FONTS', '/usr/share/fonts/truetype/google-fonts/ofl')
def sub(src, name, extra=''):
    o = subset.Options(); o.flavor = 'woff'; o.layout_features = ['kern', 'liga', 'tnum', 'lnum']; o.hinting = False; o.desubroutinize = True
    f = subset.load_font(f'{F}/{src}', o); s = subset.Subsetter(o); s.populate(unicodes=list(range(0x20, 0x7f)) + list(range(0xa0, 0x100)) + [0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x2190, 0x2191, 0x2192, 0x2193, 0x00d7, 0x2212]); s.subset(f); subset.save_font(f, f'{OUT}/fonts/{name}.woff', o); print(name, os.path.getsize(f'{OUT}/fonts/{name}.woff') // 1024, 'KB')
def star(cx, cy, R, w, ring=True):
    """seven-pointed oath star as a stroked path"""
    p = [(cx + R * math.cos(-math.pi / 2 + i * 2 * math.pi / 7), cy + R * math.sin(-math.pi / 2 + i * 2 * math.pi / 7)) for i in range(7)]; o = [p[(i * 3) % 7] for i in range(7)]
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in o) + 'Z'
def logo():
    f = TTFont(f'{F}/cardo/Cardo-Bold.ttf'); gs = f.getGlyphSet(); cm = f.getBestCmap(); u = f['head'].unitsPerEm; H = f['OS/2'].sCapHeight or .7 * u; K = 100 / H; x = 0; parts = []; word = 'DREADOATH'; gap = {'DR': 3, 'RE': 2, 'EA': -3, 'AD': 0, 'DO': 6, 'OA': 0, 'AT': -13, 'TH': 1}; oc = None; xs = []
    for i, c in enumerate(word):
        g = gs[cm[ord(c)]]; adv = g.width * K
        if c == 'O': adv = 96; oc = x + adv / 2; xs.append((x, x + adv)); x += adv + gap['OA']; continue
        pen = SVGPathPen(gs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')); g.draw(TransformPen(pen, (K, 0, 0, -K, x, 100))); parts.append(pen.getCommands()); xs.append((x, x + adv)); x += adv + gap.get(word[i:i + 2], 0)
    W = x; body = ' '.join(parts); d0 = xs[0][0]; h1 = xs[-1][1]
    # stems drawn down into blades at either end, and a long cut through the whole word
    blade = f'M{d0 + 11:.1f} 96L{d0 + 28:.1f} 96L{d0 + 25:.1f} 128L{d0 + 17:.1f} 158L{d0 + 13:.1f} 128Z M{h1 - 28:.1f} 96L{h1 - 11:.1f} 96L{h1 - 13:.1f} 128L{h1 - 17:.1f} 158L{h1 - 25:.1f} 128Z'
    y0, y1 = 66, 40; cut_top = f'M-20 -60L{W + 20:.0f} -60L{W + 20:.0f} {y1 - 1.6}L-20 {y0 - 1.6}Z'; cut_bot = f'M-20 {y0 + 1.6}L{W + 20:.0f} {y1 + 1.6}L{W + 20:.0f} 180L-20 180Z'
    seal = f'<g fill="none" stroke="url(#b)" stroke-linejoin="round"><circle cx="{oc:.1f}" cy="50" r="45" stroke-width="6.5"/><circle cx="{oc:.1f}" cy="50" r="37.6" stroke-width="1.4"/><path d="{star(oc, 50, 36.5, 3)}" stroke-width="3.4"/></g><circle cx="{oc:.1f}" cy="50" r="6.4" fill="#e23b45"/>'
    s = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -12 {W + 28:.0f} 176" role="img" aria-label="Dreadoath"><defs><linearGradient id="m" x1="0" y1="0" x2="0" y2="150" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f6efe0"/><stop offset=".34" stop-color="#cfc3ad"/><stop offset=".5" stop-color="#8d8171"/><stop offset=".53" stop-color="#efe4cd"/><stop offset=".72" stop-color="#a99a84"/><stop offset="1" stop-color="#4e453c"/></linearGradient><linearGradient id="b" x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f3d79c"/><stop offset=".5" stop-color="#a8752f"/><stop offset="1" stop-color="#e2b768"/></linearGradient><clipPath id="t"><path d="{cut_top}"/></clipPath><clipPath id="u"><path d="{cut_bot}"/></clipPath></defs><g fill="url(#m)"><g clip-path="url(#t)"><path d="{body}"/></g><g clip-path="url(#u)" transform="translate(3.2 1.2)"><path d="{body}"/><path d="{blade}"/></g></g>{seal}<path d="M-12 {y0 + .7:.1f}L{W + 12:.0f} {y1 + .7:.1f}L-12 {y0 + 2:.1f}Z" fill="#e23b45"/></svg>'''
    open(f'{OUT}/logo.svg', 'w').write(s); print('logo', len(s) // 1024, 'KB', 'w', round(W))
def icon():
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><radialGradient id="g" cx=".5" cy=".42" r=".7"><stop offset="0" stop-color="#3a0d14"/><stop offset=".6" stop-color="#12070b"/><stop offset="1" stop-color="#050406"/></radialGradient><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d79c"/><stop offset=".5" stop-color="#a8752f"/><stop offset="1" stop-color="#e2b768"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/><g fill="none" stroke="url(#b)" stroke-linejoin="round"><circle cx="256" cy="256" r="176" stroke-width="18"/><circle cx="256" cy="256" r="150" stroke-width="5"/><path d="{star(256, 256, 146, 1)}" stroke-width="13"/></g><circle cx="256" cy="256" r="25" fill="#e23b45"/><path d="M70 318L446 188L70 326Z" fill="#e23b45"/></svg>'
    open(f'{OUT}/icon.svg', 'w').write(s)
if __name__ == '__main__':
    sub('cardo/Cardo-Bold.ttf', 'cardo-bold'); sub('cardo/Cardo-Italic.ttf', 'cardo-italic'); sub('anton/Anton-Regular.ttf', 'anton'); sub('firasans/FiraSans-Medium.ttf', 'fira-500'); sub('firasans/FiraSans-Bold.ttf', 'fira-700'); logo(); icon()
