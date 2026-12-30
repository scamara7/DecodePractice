#!/usr/bin/env python3
"""Numerals of the eight teams and the small marks of the league as distance fields, one grey picture (needs fonttools, brotli, Pillow, scipy).

    python3 tools/look/make-digits.py <folder with the .woff2 files named below> assets/look/digits.webp

Ten cells a row, a row per team in the order of TEAMS, the marks in the last row. 128 on the edge, brighter inside. Prints the
widths that athlete-atlas.js needs. Portland's numerals and all marks are our own drawings, the others come from faces under the
SIL Open Font License 1.1, reshaped: height, width, weight and slant.
"""
import io
import json
import re
import sys

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt

W, H, REACH, TALL, OVER = 96, 144, 14, 114, 6      # cell, reach of the field, height of a numeral in texels; oversampling of the drawing
# own block numerals as they are cut from twill, 60 x 100: corners taken off at 45 degrees, strokes 17 wide and 16 high
BLOCK = [
    'M11 0H49L60 11V89L49 100H11L0 89V11ZM22 16L18 20V80L22 84H38L42 80V20L38 16Z',
    'M17 0H38V84H52V100H4V84H18V25H4V12Z',
    'M0 32V11L11 0H49L60 11V44L52 53L23 74L18 84H60V100H0V74L7 62L37 41L42 34V20L38 16H22L18 20V32Z',
    'M0 30V11L11 0H49L60 11V42L52 50L60 58V89L49 100H11L0 89V70H18V80L22 84H38L42 80V62L38 58H20V42H38L42 38V20L38 16H22L18 20V30Z',
    'M29 0H49V62H60V78H49V100H31V78H0V63ZM31 25L16 62H31Z',
    'M4 0H57V16H21V38H49L60 49V89L49 100H11L0 89V70H18V80L22 84H38L42 80V58L38 54H4Z',
    'M11 0H49L60 11V28H42V20L38 16H22L18 20V40H49L60 51V89L49 100H11L0 89V11ZM18 56V80L22 84H38L42 80V60L38 56Z',
    'M0 0H60V20L34 100H14L40 16H18V28H0Z',
    'M11 0H49L60 11V42L52 50L60 58V89L49 100H11L0 89V58L8 50L0 42V11ZM22 16L18 20V38L22 42H38L42 38V20L38 16ZM22 58L18 62V80L22 84H38L42 80V62L38 58Z',
    'M49 100H11L0 89V72H18V80L22 84H38L42 80V60H11L0 49V11L11 0H49L60 11V89ZM42 44V20L38 16H22L18 20V40L22 44Z',
]
# face, width of a zero in texels, weight added on every side, slant
TEAMS = [
    ('POR', None, 68, 0, 0),
    ('ORL', 'squada-one-400', 68, 0.5, 0.13),
    ('SAT', 'alfa-slab-one-400', 72, -1.0, 0),
    ('SLC', 'quantico-700', 70, 0.8, 0),
    ('STL', 'exo-2-900', 72, -0.6, 0),
    ('COL', 'saira-stencil-one-400', 72, -0.7, 0),
    ('MEM', 'righteous-400', 72, 2.2, 0),
    ('SAC', 'anton-400', 66, -0.6, 0),
]


def polygons(d):
    out, x, y = [], 0, 0
    for c, args in re.findall(r'([MLHVZ])([^MLHVZ]*)', d):
        a = [float(v) for v in args.replace(',', ' ').split()]
        if c == 'M':
            out.append([])
        if c == 'Z':
            continue
        if c == 'H':
            x = a[0]
        elif c == 'V':
            y = a[0]
        else:
            x, y = a
        out[-1].append((x, y))
    return out


def field(mask):
    """Oversampled mask of a cell to the field, in 0..255"""
    d = distance_transform_edt(mask) - distance_transform_edt(~mask)
    d = np.asarray(d).reshape(mask.shape[0] // OVER, OVER, mask.shape[1] // OVER, OVER).mean((1, 3)) / OVER
    return np.clip(np.round(128 + d / REACH * 127), 0, 255).astype(np.uint8)


def paint(polys, w, h, evenodd=True):
    m = np.zeros((H * OVER, W * OVER), bool)
    for p in polys:
        im = Image.new('1', (W * OVER, H * OVER))
        ImageDraw.Draw(im).polygon([((W / 2 + (x - w / 2)) * OVER, (H / 2 + (y - h / 2)) * OVER) for x, y in p], fill=1)
        m = m ^ np.asarray(im) if evenodd else m | np.asarray(im)
    return m


def digits(folder, face, zero, weight, slant):
    cells, widths, font = [], [], None
    if face:
        t = TTFont(f'{folder}/{face}.woff2')
        t.flavor = None
        b = io.BytesIO()
        t.save(b)
        b.seek(0)
        font = ImageFont.truetype(b, 900)
    tall, scale = (TALL - 2 * weight) * OVER, None
    for n in range(10):
        if font:
            left, top, right, low = font.getbbox(str(n))
            g = Image.new('L', (right - left + 8, low - top + 8))
            ImageDraw.Draw(g).text((4 - left, 4 - top), str(n), font=font, fill=255)
            g = g.crop(g.getbbox())
            scale = scale or (zero - 2 * weight) * OVER / g.width
            g = g.resize((round(g.width * scale), round(tall)), Image.LANCZOS)
            wide = g.width / OVER
            m = Image.new('L', (W * OVER, H * OVER))
            m.paste(g, ((m.width - g.width) // 2, (m.height - g.height) // 2))
            m = np.asarray(m) > 127
        else:
            k, polys = TALL / 100, polygons(BLOCK[n])
            polys = [[(x * zero / 60, y * k) for x, y in p] for p in polys]
            xs = [x for p in polys for x, _ in p]
            wide = max(xs) - min(xs)
            m = paint([[(x - min(xs), y) for x, y in p] for p in polys], wide, TALL)
        if weight:
            d = distance_transform_edt(m) - distance_transform_edt(~m)
            m = d > -weight * OVER
        if slant:
            img = Image.fromarray(m)
            m = np.asarray(img.transform(img.size, Image.AFFINE, (1, slant, -slant * img.height / 2, 0, 1, 0), Image.NEAREST))
        cells.append(field(m))
        widths.append(round(wide + 2 * weight + slant * TALL * 0.25))
    return cells, widths


def star(cx, cy, r, inner=0.42):
    return [(cx + np.sin(k * np.pi / 5) * r * (1 if k % 2 == 0 else inner), cy - np.cos(k * np.pi / 5) * r * (1 if k % 2 == 0 else inner)) for k in range(10)]


def marks():
    """0 the shield of the league, 1 what stands on it, 2 the captain's C, 3 a star, 4 the maker's mark, 5 patch of the season, 6 what stands on it"""
    def shield(g):
        top = [(6 + g, 10 + g), (28, 4 + g), (48, 10 + g), (68, 4 + g), (90 - g, 10 + g)]
        side = [(90 - g - (t ** 3) * (42 - g), 10 + g + t * (92 - 2.2 * g)) for t in np.linspace(0, 1, 24)[1:]]
        return top + side + [(96 - x, y) for x, y in reversed(side[:-1])]
    two = ['M53 7H92V93H69V52L53 29Z', 'M7 93V74L40 40H57V60H45L31 93Z']             # the two men at the line, see logos.js
    men = [[(48 + (x - 50) * 0.50, 44 + (y - 50) * 0.50) for x, y in polygons(d)[0]] for d in two]
    c = polygons('M14 0H46L60 14V34H41V24L36 18H24L19 24V76L24 82H36L41 76V66H60V86L46 100H14L0 86V14Z')
    maker = [[(0, 60), (30, 0), (52, 0), (22, 60)], [(34, 60), (52, 24), (92, 24), (81, 46), (63, 46), (56, 60)]]       # two cuts of cloth laid side by side
    disc = [[(48 + np.cos(t) * 40, 48 + np.sin(t) * 40) for t in np.linspace(0, 2 * np.pi, 72)[:-1]]]
    ring = lambda r: [(48 + np.cos(t) * r, 48 + np.sin(t) * r) for t in np.linspace(0, 2 * np.pi, 72)[:-1]]
    ball = [(48 + s * 27 * np.sin(t), 48 - 15.5 * np.cos(t) * (1 if s > 0 else -1)) for s in (1, -1) for t in np.linspace(0, np.pi, 24)]
    ball = [(48 + x, 48 + y) for x, y in [(-29 + 58 * t, -15.5 * np.sin(np.pi * t) ** 0.85) for t in np.linspace(0, 1, 30)] + [(29 - 58 * t, 15.5 * np.sin(np.pi * t) ** 0.85) for t in np.linspace(0, 1, 30)]]
    lace = [[(36, 46), (60, 46), (60, 49.5), (36, 49.5)]] + [[(x, 42), (x + 3, 42), (x + 3, 53.5), (x, 53.5)] for x in (38.5, 46.5, 54.5)]
    full = lambda polys, h=96, eo=True: paint(polys, 96, h, eo)
    laces = full(lace, eo=False)
    return [field(m) for m in (
        full([shield(0)], 106), full([shield(6)], 106) & ~full(men, 106, False) & ~full([star(48, 21, 7)], 106), paint([[(x, y * 1.1) for x, y in c[0]]], 60, 110),
        paint([star(48, 48, 40)], 96, 96), paint(maker, 92, 60), full(disc), full([ring(40), ring(35)]) | (full([ball]) & ~laces) | full([star(x, y, 5) for x, y in ((48, 21), (34, 24), (62, 24))], eo=False))] + [np.zeros((H, W), np.uint8)] * 3


def main(folder, out):
    rows, table = [], {}
    for team, face, *shape in TEAMS:
        cells, table[team] = digits(folder, face, *shape)
        rows.append(np.hstack(cells))
    rows.append(np.hstack(marks()))
    picture = np.vstack(rows)
    Image.fromarray(np.dstack([picture] * 3)).save(out, lossless=True, method=6)
    for team, w in table.items():
        print(f'  {team}: {json.dumps(w)},')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
