"""Where every recording comes from. Clips are fetched once into a cache folder outside the project (AUDIO_CACHE)."""
import os
CACHE = os.environ.get('AUDIO_CACHE', '/tmp/claude-0/s/702652787206/scratchpad/audio')


def clip(k):
    for p in (f'{CACHE}/dl/fs/{k}.flac', f'{CACHE}/dl/fsd/{k}.wav'):
        if os.path.exists(p):
            return p
    raise FileNotFoundError(k)


def orch(path):
    for r in ('inst/mc1/package/VSCO-2-CE', 'inst/mc2/package/VSCO-2-CE', 'inst/mc1/package/VCSL', 'inst/to/package/samples', 'inst/ss/package/samples'):
        if os.path.exists(f'{CACHE}/{r}/{path}'):
            return f'{CACHE}/{r}/{path}'
    raise FileNotFoundError(path)
