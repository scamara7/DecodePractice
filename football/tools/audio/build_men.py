"""The men on the grass: two quarterbacks calling their cadence, and the defense shouting at each other. Writes men.mp3 from the takes
in AUDIO_CACHE/say (see build_voice.py). argv: out folder, path for a WAV copy."""
import json, sys
import numpy as np
from dsp import *
from sources import CACHE
from sprite import Sprite, onset

# (voice, words): the name of the clip. The words are the calls every team in the country uses, with names and numbers of our own
CLIPS = {
    'call': ['Blue eighty! Blue eighty!', 'White twenty! White twenty!', 'Green nineteen!', 'Red thirty!'], 'mike': ["Fifty-four's the Mike!"], 'set': ['Set!', 'Ready!'], 'hut': ['Hut!', 'Hut, hut!'], 'kill': ['Kill! Kill! Kill!'],
    'defense': ['Watch the run! Watch the run!', "Let's go, defense! Let's go!", 'Watch the screen! Watch the screen!'], 'run': ['Run! Run! Run!'], 'pass': ['Pass! Pass! Pass!'], 'ball': ['Ball! Ball!'], 'loose': ['Fumble! Get on it!'],
    'after': ["That's what I'm talking about!", 'All day long! All day long!', 'Get up! Next one!'],
}
R = rng(31); OPEN = make_ir(rng(8), 0.9, 0.7, 0.35, predelay=0.02, early=((0.024, .3, -.5, 3000), (0.061, .2, .6, 2400)), width_=1.0)


def field(x, level):
    """As a microphone on the sideline hears him: no rumble, the bark forward, a little of the open air behind it."""
    x = eq(hp(x, 170, 2), ('peak', 1500, 0.8, 3), ('hs', 4200, 0.7, 2)); x = x / np.abs(x).max(); x = np.tanh(compress(x, -18, 3, 0.003, 0.08) * 2.4) / 2.4; n = len(x) + n_of(0.18); y = mono(wet(np.pad(x, (0, n_of(0.2))), OPEN, -15))[:n]; return limit(to_lufs(fade(y, 0.003, 0.12), level), -1.4)


if __name__ == '__main__':
    out = sys.argv[1]; s = Sprite('men', 24, 24000); takes = json.load(open(f'{CACHE}/say/report.json')); of = {}
    for t, clips in takes.items():
        for i, c in enumerate(clips):  # numbers come back from the transcription as digits: that is why the bar for the words is so low
            if c['file'] == 'men' and not c.get('bad') and c['ok'] >= 0.4: of.setdefault((t[:2] if t[0] == 'q' else 'l', c['text']), f'{CACHE}/say/{t}_{i}.wav')
    for who, pre in (('q1', 'qb0_'), ('q2', 'qb1_'), ('l', '')):
        for key, words in CLIPS.items():
            for w in words:
                if (who, w) in of: s.add(pre + key, field(mono(load(of[who, w])), -13 if pre else -14), gap=0.03)
    x = s.write(out); json.dump(s.map, open(f'{out}/men.json', 'w')); print('men', round(len(x) / SR, 1), 's', {k: len(v) for k, v in s.map.items()})
    if len(sys.argv) > 2: save_wav(sys.argv[2], x)
