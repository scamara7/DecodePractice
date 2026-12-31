"""Writes docs/credits/audio.md from the clip numbers used in the build scripts, so the list cannot drift from the files. The part
about the voices at its end is written by hand and stays."""
import json, os, re
from sources import CACHE
here = os.path.dirname(os.path.abspath(__file__)); used = {}
for f in ('build_field.py', 'build_crowd.py', 'build_band.py', 'build_house.py', 'orchestra.py'):
    p = os.path.join(here, f)
    if os.path.exists(p):
        for k in re.findall(r"(?<![\w.])'?(\d{5,6})'?(?![\w.])", open(p).read()): used.setdefault(int(k), set()).add(f[6:-3])
info = json.load(open(f'{CACHE}/dl/dev_clips_info_FSD50K.json')); by, zero = [], []
for k in sorted(used):
    p = f'{CACHE}/dl/fs/{k}.json'
    if os.path.exists(p): j = json.load(open(p)); lic, user, title = j['license'], j['user'], j['title']
    elif os.path.exists(f'{CACHE}/dl/fsd/{k}.wav'): v = info[str(k)]; user, title = v['uploader'], v['title']; lic = 'CC0' if 'zero' in v['license'] else 'BY3'
    else: continue
    (zero if lic == 'CC0' else by).append(f'* "{title.strip()}" by {user}, https://freesound.org/s/{k}/ ' + ('' if lic == 'CC0' else f'({ {"BY3": "CC BY 3.0", "BY4": "CC BY 4.0"}[lic] })')); assert lic in ('CC0', 'BY3', 'BY4'), (k, lic)
page = os.path.join(here, '..', '..', 'docs', 'credits', 'audio.md'); voices = '## Voices' + open(page).read().split('## Voices')[-1] if '## Voices' in open(page).read() else ''
open(page, 'w').write(f"""# Sound credits

Everything in `assets/audio` is made by `tools/audio/build.py` out of the recordings below, all from Freesound, plus sounds
calculated from scratch (helmet shell, goal post, arm swing, hand claps). The recordings were cut, filtered, pitched, layered
and levelled; none is used unchanged.

## CC BY: credit required

Licences: https://creativecommons.org/licenses/by/3.0/ and https://creativecommons.org/licenses/by/4.0/

{chr(10).join(by)}

## CC0: no credit required, thank you all the same

{chr(10).join(zero)}

## Band

The brass, low strings and timpani are single notes from Versilian Studios Chamber Orchestra 2, Community Edition
(CC0, https://vis.versilstudios.com/vsco-community.html). The drums and
cymbals are in the lists above, the organ and the ship's horn on the scoreboard are calculated. Every tune was written for this game.

{voices}""".rstrip() + '\n')
print(len(by), 'CC BY', len(zero), 'CC0')
