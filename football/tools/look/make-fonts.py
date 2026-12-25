#!/usr/bin/env python3
"""Cut the lettering painted on the field down to the characters it needs (needs fonttools and brotli).

    python3 tools/look/make-fonts.py <folder with the @fontsource packages> assets/look/fonts

Every face is under the SIL Open Font License 1.1; the copyright and licence records stay inside each file.
"""
import os
import sys

from fontTools import subset

LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ .'&-"
FACES = {
    'numerals': ('alfa-slab-one', 400, '0123456789'),
    'POR': ('bevan', 400, LETTERS),
    'ORL': ('racing-sans-one', 400, LETTERS),
    'SAT': ('sancreek', 400, LETTERS),
    'SLC': ('teko', 700, LETTERS),
    'STL': ('abril-fatface', 400, LETTERS),
    'COL': ('black-ops-one', 400, LETTERS),
    'MEM': ('limelight', 400, LETTERS),
    'SAC': ('holtwood-one-sc', 400, LETTERS),
}


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    for name, (package, weight, chars) in FACES.items():
        options = subset.Options()
        options.flavor = 'woff2'
        options.layout_features = ['kern']
        options.name_IDs = [0, 13, 14]
        options.hinting = False
        path = os.path.join(src, package, 'files', f'{package}-latin-{weight}-normal.woff2')
        font = subset.load_font(path, options)
        cut = subset.Subsetter(options)
        cut.populate(text=chars)
        cut.subset(font)
        out = os.path.join(dst, f'{name}.woff2')
        subset.save_font(font, out, options)
        print(out, os.path.getsize(out), 'bytes')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
