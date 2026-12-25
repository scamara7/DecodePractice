#!/usr/bin/env python3
"""Turn Radiance .hdr skies into the small encoded images src/render/sky.js loads.

    python3 tools/look/make-skies.py <folder with the .hdr files> assets/look/sky

Only the part of the sky above -6 degrees is kept: the stadium hides the rest. Colour c (linear, scaled so that an
overcast white card on the ground would read 1) is stored as (c / (1 + c)) ^ (1 / 2.2), which keeps clouds next to
the sun and dusk gradients apart in 8 bits. The sun's disc is clipped: the game draws its own, so that light,
shadow and glare always agree. skies.json records what the lighting needs to know about each picture.
Needs numpy and Pillow with WebP.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

SKIES = {
    'day': 'kloofendal_48d_partly_cloudy_puresky',
    'dusk': 'kloppenheim_06_puresky',
    'night': 'kloppenheim_07_puresky',
    'overcast': 'overcast_soil_puresky',
}
LOWEST = 6.0          # degrees below the horizon that are kept
SIZES = (4096, 2048)  # full pictures for desktops, half size for phones
CEILING = 60.0        # brightest value kept, in units of the white card


def read_hdr(path):
    with open(path, 'rb') as f:
        while f.readline().strip():
            pass
        _, h, _, w = f.readline().split()
        h, w = int(h), int(w)
        data = np.frombuffer(f.read(), dtype=np.uint8)
    out = np.zeros((h, w, 4), np.uint8)
    p = 0
    for y in range(h):
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(data[p])
                p += 1
                if n > 128:
                    out[y, x:x + n - 128, c] = data[p]
                    x += n - 128
                    p += 1
                else:
                    out[y, x:x + n, c] = data[p:p + n]
                    x += n
                    p += n
    exponent = out[..., 3].astype(np.float32)
    return out[..., :3].astype(np.float32) * np.where(exponent > 0, np.exp2(exponent - 136.0), 0.0)[..., None]


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    info = {}
    for name, source in SKIES.items():
        a = read_hdr(os.path.join(src, source + '_4k.hdr'))
        h, w, _ = a.shape
        lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        elevation = 90.0 - (np.arange(h) + 0.5) / h * 180.0
        solid = (np.pi / h) * (2 * np.pi / w) * np.cos(np.radians(elevation))
        up = np.clip(np.sin(np.radians(elevation)), 0, None)
        # Light a level white card gets from the sky alone, sun clipped off; everything is scaled so this is 1.
        soft = a * np.minimum(1.0, np.percentile(lum, 99.7) * 3.0 / np.maximum(lum, 1e-9))[..., None]
        card = (soft * (solid * up)[:, None, None]).sum((0, 1)) / np.pi
        scale = 1.0 / float(card @ np.array([0.2126, 0.7152, 0.0722]))
        a = np.minimum(a * scale, CEILING)
        rows = int(round((90.0 + LOWEST) / 180.0 * h))
        sy, sx = np.unravel_index(np.argmax(lum), lum.shape)
        ring = a[int(h * (90 - 14) / 180):int(h * (90 - 2) / 180)]
        info[name] = {
            'source': source, 'sunU': round((sx + 0.5) / w, 4), 'sunElevation': round(float(elevation[sy]), 1),
            'card': [round(float(v), 3) for v in card * scale],
            'horizon': [round(float(v), 3) for v in np.median(ring, axis=(0, 1))],
            'zenith': [round(float(v), 3) for v in np.median(a[:h // 12], axis=(0, 1))],
        }
        enc = np.power(a / (1.0 + a), 1.0 / 2.2)[:rows]
        # A whisper of noise before rounding, so slow gradients do not turn into steps.
        rng = np.random.default_rng(1)
        for width in SIZES:
            step = w // width
            e = enc[:rows // step * step].reshape(rows // step, step, width, step, 3).mean((1, 3)) if step > 1 else enc
            e = np.clip(e * 255.0 + rng.uniform(-0.5, 0.5, e.shape[:2])[..., None], 0, 255).astype(np.uint8)
            path = os.path.join(dst, f'{name}-{width}.webp')
            Image.fromarray(e).save(path, 'WEBP', quality=93, method=6)
            print(path, e.shape[1], 'x', e.shape[0], os.path.getsize(path) // 1024, 'KB')
    with open(os.path.join(dst, 'skies.json'), 'w') as f:
        json.dump({'lowest': LOWEST, 'skies': info}, f, indent=1)
    print(json.dumps(info, indent=1))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
