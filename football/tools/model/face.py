"""assets/models/face.webp: the small differences in colour that make a face (brows, lids, lips, pores, stubble), seen
from the front, as a factor on the skin tone (grey 128 = unchanged). Taken from a CC0 MakeHuman skin.

    python tools/model/face.py <skin picture> assets/models/face.webp
"""
import sys
import numpy as np
import bpy  # noqa: F401  (brings mathutils with it)
from PIL import Image
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter, map_coordinates
import field as F
from body import WORK

BOX = (-0.090, 1.620, 0.090, 1.860)      # x0 y0 x1 y1 in the bind pose, the same numbers as in athlete-shader.js
W, H = 384, 512


def main(skin, out):
    b = np.load(WORK + '/body.npz')
    v, q, fq, uv = b['athletic'], b['faces'], b['fuv'], b['uv']
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    tuv = np.concatenate([fq[:, [0, 1, 2]], fq[:, [0, 2, 3]]])
    ok = (v[tri][:, :, 1] > 1.58).all(1) & (tri[:, 0] != tri[:, 2])
    tri, tuv = tri[ok], tuv[ok]
    bvh = BVHTree.FromPolygons([Vector(p) for p in v], tri.tolist())
    img = np.asarray(Image.open(skin).convert('RGB'), float) / 255
    img = img ** 2.2
    h, w = img.shape[:2]
    out_uv, hit = np.zeros((H, W, 2)), np.zeros((H, W), bool)
    for j in range(H):
        y = BOX[3] - (j + 0.5) / H * (BOX[3] - BOX[1])
        for i in range(W):
            x = BOX[0] + (i + 0.5) / W * (BOX[2] - BOX[0])
            p, n, k, _ = bvh.ray_cast(Vector((x, y, 0.4)), Vector((0, 0, -1)), 0.5)
            if k is None:
                continue
            a, c, d = v[tri[k]]
            e0, e1, e2 = c - a, d - a, np.array(p) - a
            d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1
            den = d00 * d11 - d01 * d01
            s, t = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
            out_uv[j, i] = (1 - s - t) * uv[tuv[k, 0]] + s * uv[tuv[k, 1]] + t * uv[tuv[k, 2]]
            hit[j, i] = True
    c = [(1 - out_uv[..., 1]) * (h - 1), out_uv[..., 0] * (w - 1)]
    face = np.stack([map_coordinates(img[..., k], c, order=1, mode='nearest') for k in range(3)], -1)
    # Divide by the broad tone so that only detail is left; keep a little of it (cheeks, eye sockets).
    m = hit.astype(float)
    broad = np.stack([gaussian_filter(face[..., k] * m, 45) / np.maximum(gaussian_filter(m, 45), 1e-3) for k in range(3)], -1)
    ratio = np.where(hit[..., None], face / np.maximum(broad, 1e-3), 1)
    yy, xx = np.mgrid[0:H, 0:W]
    r = np.maximum(np.abs(xx / W - 0.5) * 2 / 0.92, np.abs(yy / H - 0.5) * 2 / 0.96)
    fade = np.clip((1 - r) / 0.12, 0, 1)[..., None]
    ratio = 1 + (ratio - 1) * fade
    Image.fromarray(np.clip(ratio * 128 + 0.5, 0, 255).astype(np.uint8)).save(out, quality=88)


if __name__ == '__main__':
    main(*sys.argv[1:3])
