"""Half the size of the largest pictures of the men, for the start and for phones: a man fills a phone at most, and there one
texel of these meets one pixel. tools/manifest.mjs runs this by itself when one of the big ones has changed.

    python tools/model/halves.py
"""
import hashlib
import os
from PIL import Image

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/models/')
KIND = {'faces.webp': dict(format='WEBP', quality=88, method=6), 'arms.webp': dict(format='WEBP', quality=90, method=6), 'folds.jpg': dict(format='JPEG', quality=85, subsampling=0, optimize=True)}
note = []
for name, how in KIND.items():
    im = Image.open(HERE + name).convert('RGB')
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(HERE + name.replace('.', '-half.'), **how)
    note.append(hashlib.sha256(open(HERE + name, 'rb').read()).hexdigest()[:16] + ' ' + name)
open(HERE + 'halves.txt', 'w').write('\n'.join(note) + '\n')
print('halves of', ', '.join(KIND))
