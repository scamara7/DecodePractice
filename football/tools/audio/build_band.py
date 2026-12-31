"""The music: a title theme, a touchdown song for every team, drum cadences, stings and an organ. All of it is written
here, note by note, and played by tools/audio/orchestra.py. argv: out folder, path for a WAV copy."""
import json, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from orchestra import *
from sprite import Sprite

HALL = make_ir(rng(5), 1.5, 1.3, 0.7, predelay=0.012, early=((0.017, .35, -.6, 6000), (0.026, .3, .7, 5500), (0.041, .22, -.3, 4500)), width_=1.0)
FIELD_IR = make_ir(rng(9), 1.9, 1.7, 0.9, predelay=0.018, early=((0.019, .4, -.7, 7000), (0.031, .35, .8, 6500), (0.047, .28, -.4, 5000), (0.083, .25, .5, 4500), (0.12, .2, -.6, 4000)), width_=1.0)
STAGE = make_ir(rng(6), 2.6, 2.3, 1.1, predelay=0.022, early=((0.021, .3, -.7, 6000), (0.034, .3, .6, 5500), (0.057, .2, -.4, 4500)), width_=1.0)
BRASS = {'tpt': -1.0, 'tp2': -3.5, 'hrn': -3.5, 'tbn': -1.5, 'tba': 0.5, 'snare': 1.0, 'tenor': -1.5, 'bass': 3.5, 'cym': -4.5, 'spic': -3.0, 'timp': -4.0, 'bell': -14}


def under(m, ch):
    """The chord note that sounds best below a melody note: a third to a sixth away."""
    pcs = {c % 12 for c in ch}; c = [k for k in range(m - 9, m - 2) if k % 12 in pcs]; return c[-1] if c else m - 5


def song(bpm, melody, chords, groove, snare, bass, cym='C---|--c-|----|----', swing=0.0, low=False, tenor='', short=0.86, seed=1):
    """Four bars and a last chord. chords: one name for every two beats. groove: how trombones and tuba move."""
    import orchestra; orchestra.R = rng(seed)
    mel = tune(melody); beats = 16; sc = Score(bpm, beats, 1.1, swing); at = lambda b: chord(chords[min(len(chords) - 1, int(b // 2))])
    sc.line('tpt', 'trumpet', mel if not low else [(b, m + 12, d) for b, m, d in mel], 0.95, 3, short=short, spread=0.35, p=-0.15)
    sc.line('tp2', 'trumpet', [(b, under(m + (12 if low else 0), at(b)), d) for b, m, d in mel], 0.88, 2, short=short, spread=0.3, p=0.1)
    sc.line('hrn' if not low else 'tbn', 'horn' if not low else 'trombone', [(b, m - (12 if not low else 0), d) for b, m, d in mel], 0.9, 2, short=short, p=0.35)
    for i, c in enumerate(chords):
        b0, ch, r = i * 2, chord(c), root(c); last = i == len(chords) - 1; r = r - 12 if r > 45 else r
        if last: hits, tub = [(0, 0.9)], [(0, r, 0.95)]
        elif groove == 'march': hits, tub = [(0.5, .4), (1.5, .4)], [(0, r, .85), (1, r + 7 if r + 7 < 48 else r - 5, .85)]
        elif groove == 'drive': hits, tub = [(0, .45), (0.75, .25), (1.5, .45)], [(k * .5, r + (12 if k == 3 else 0), .4) for k in range(4)]
        elif groove == 'gallop': hits, tub = [(0, .45), (1, .45)], [(k + j, r, g) for k in (0, 1) for j, g in ((0, .45), (.5, .22), (.75, .22))]
        elif groove == 'broad': hits, tub = [(0, 1.9)], [(0, r, 1.4), (1.5, r, .45)]
        elif groove == 'swing': hits, tub = [(0.5, .3), (1.5, .3)], [(0, r, .7), (.5, r, .25), (1, r + 4, .7), (1.5, r + 7, .3)]
        elif groove == 'stomp': hits, tub = [(0, .7), (1, .7)], [(0, r, .9), (1, r, .45), (1.5, r - 2, .45)]
        else: hits, tub = [(.5, .3), (1.25, .2), (1.5, .4)], [(0, r, .5), (.75, r, .2), (1, r, .3), (1.5, r + 7 if r + 7 < 48 else r - 5, .4)] # soul
        for b, d in hits:
            for j, m in enumerate(ch): sc.line('tbn', 'trombone', [(b0 + b, m, d)], 0.85, 1, p=-0.4 + 0.25 * j, short=0.95)
        sc.line('tba', 'tuba', [(b0 + b, m, d) for b, m, d in tub], 0.95, 2, p=0.05, short=0.95)
    end = mel[-1][0] # everybody hits the last note together
    line_up(sc, snare, men=5); basses(sc, bass); cymbals(sc, cym); tenors(sc, tenor) if tenor else None
    sc.put('cym', drum('crash', 1), end, 0.6); sc.put('cym', drum('cym', 0), end, 0.4, -0.3)
    for j in range(4): sc.put('bass', repitch(drum('bass'), semis(1 - 2 * j)), end, 0.5, (j - 1.5) * 0.3)
    y = sc.mix(BRASS, FIELD_IR, -7); return finish(y, sc.at(end) + 1.35, -13.5)


def finish(y, seconds, level):
    y = y[:n_of(seconds)]; y = hp(y, 38); y = compress(y, -20, 2.2, 0.012, 0.16, 0); y = to_lufs(y, level); y = fade(y, 0.001, 0.35); return limit(np.tanh(y * 1.05) / 1.05, -1.2)


SONGS = {
    'POR': dict(bpm=146, melody='F4/.5 Bb4/.5 D5/1 D5/.5 C5/.5 D5/1 | Eb5/.5 D5/.5 C5/1 Bb4/.5 C5/.5 D5/1 | F5/1.5 Eb5/.5 D5/1 C5/1 | Bb4/.5 C5/.5 D5/.5 C5/.5 Bb4/1 -/1', chords=['Bb', 'Bb', 'Eb', 'Bb', 'Bb', 'F7', 'F7', 'Bb'], groove='march',
                snare='x.oox.xo x.oox.xo | x.oox.xo xoxoxoxo | f.oox.xo x.oox.xo | X.x.x.x. f---zzzz', bass='4---1---4---1---|4---1---4---1-2-|4---1---4---1---|4-3-2-1-A-------', cym='C-t-|--t-|C-t-|----'),
    'ORL': dict(bpm=158, melody='G4/.75 G4/.25 Bb4/.5 D5/1 C5/.5 D5/1 | F5/1 D5/.5 C5/.5 D5/2 | G5/1.5 F5/.5 D5/1 C5/.5 Bb4/.5 | G4/.5 Bb4/.5 C5/.5 D5/.5 G5/1 -/1', chords=['Gm', 'Gm', 'F', 'Gm', 'Eb', 'Bb', 'F', 'Gm'], groove='drive',
                snare='X..xo.xo X..xo.xo | X..xo.xo xoxoXoXo | X..xo.xo X..xo.xo | X.X.X.X. f---zzzz', bass='4--41-4-4--41-4-|4--41-4-4-3-2-1-|4--41-4-4--41-4-|A-A-A-A-A-------', cym='C---|c---|C---|c---', tenor='--------------- 1234|---------------- |------------1234|1-2-3-4-1-------'),
    'SAT': dict(bpm=138, melody='D4/.5 G4/.5 B4/.5 D5/1 B4/.5 D5/1 | E5/.5 D5/.5 B4/.5 A4/.5 G4/1 A4/1 | B4/.5 D5/.5 E5/.5 G5/1 E5/.5 D5/1 | B4/.5 D5/.5 A4/.5 B4/.5 G4/1 -/1', chords=['G', 'G', 'C', 'D', 'Em', 'C', 'D', 'G'], groove='gallop',
                snare='x-xxx-xx x-xxx-xx | x-xxx-xx x-xxxoxo | x-xxx-xx x-xxx-xx | X-xxX-xx f---zz--', bass='4---2---4---2---|4---2---4-2-4-2-|4---2---4---2---|4---3---A-------', cym='C---|----|C-c-|----'),
    'SLC': dict(bpm=132, melody='C5/1 F5/1.5 E5/.5 C5/1 | D5/1 Bb4/.5 C5/.5 D5/1 F5/1 | G5/1.5 F5/.5 E5/1 C5/1 | D5/.5 E5/.5 F5/2 -/1', chords=['F', 'F', 'Bb', 'Bb', 'C', 'C', 'Bb', 'F'], groove='broad', short=0.95,
                snare='x...oox. x...oox. | x...oox. xoxoxoxo | x...oox. x...oox. | X.X.f... zzzz----', bass='4-----4-1-----2-|4-----4-1-2-3-4-|4-----4-1-----2-|4-4-A-----------', cym='C-c-|C---|C-c-|----'),
    'STL': dict(bpm=126, swing=0.16, melody='C5/.5 Eb5/.5 F5/.5 Gb5/.5 G5/1 Eb5/1 | Bb4/.5 C5/.5 Eb5/.5 F5/.5 G5/1 Bb5/1 | G5/.5 F5/.5 Eb5/1 C5/.5 Eb5/.5 F5/1 | G5/.5 F5/.5 D5/.5 F5/.5 Eb5/1 -/1', chords=['Eb', 'Eb', 'Ab', 'Eb', 'Eb', 'Ab', 'Bb7', 'Eb'], groove='swing',
                snare='x-ox-ox- x-oxxox- | x-ox-ox- x-X-x-X- | x-ox-ox- x-oxxox- | x-X-X-x- f---zzz-', bass='4-----4-4--4----|4-----4-4---4---|4-----4-4--4----|4-3-2-1-A-------', cym='C-t-|t-t-|C-t-|t---'),
    'COL': dict(bpm=108, low=True, melody='C4/1 Eb4/.5 F4/.5 G4/1.5 F4/.5 | Eb4/1 C4/1 Bb3/1 C4/1 | C4/1 Eb4/.5 F4/.5 Ab4/1 G4/1 | F4/.5 Eb4/.5 D4/.5 Bb3/.5 C4/1 -/1', chords=['Cm', 'Cm', 'Ab', 'Bb', 'Cm', 'Ab', 'Bb', 'C5'], groove='stomp', short=0.95,
                snare='X...x..x X...xoxo | X...x..x X...xoxo | X...x..x X...xoxo | X.x.X.x. f---zz--', bass='A-------4---3---|A-------4---3---|A-------4---3---|A---A---A-------', cym='C---|C---|C---|c-c-'),
    'MEM': dict(bpm=118, melody='-/.5 F5/.5 -/.5 F5/.25 Eb5/.25 C5/.5 Eb5/.5 F5/1 | -/.5 Ab5/.5 -/.5 F5/.25 Eb5/.25 C5/.5 Bb4/.5 C5/1 | -/.5 F5/.5 -/.5 F5/.25 Eb5/.25 C5/.5 Eb5/.5 F5/1 | C5/.5 Eb5/.5 F5/.5 Ab5/.5 F5/1 -/1', chords=['F7', 'F7', 'Bb7', 'F7', 'F7', 'F7', 'C7', 'F7'], groove='soul', short=0.8,
                snare='--.-X.-. --.-X.-. | --.-X.-. --.oX.oo | --.-X.-. --.-X.-. | --.-X.oo f-------', bass='4--4--4---4-----|4--4--4---4-----|4--4--4---4-----|4--4--4-A-------', cym='c-t-|t-t-|c-t-|t---'),
    'SAC': dict(bpm=152, melody='A4/.5 D5/.5 F#5/.5 A5/1 F#5/.5 E5/1 | D5/.5 E5/.5 F#5/.5 E5/.5 D5/1 B4/1 | G5/1 F#5/.5 E5/.5 F#5/1 D5/1 | E5/.5 F#5/.5 E5/.5 C#5/.5 D5/1 -/1', chords=['D', 'D', 'Bm', 'G', 'G', 'D', 'A7', 'D'], groove='march',
                snare='x.xox.xo x.xox.xo | x.xox.xo xxoxxoxo | x.xox.xo x.xox.xo | X.xoX.xo f---zzzz', bass='4---1---4---1---|4---1---4-1-4-1-|4---1---4---1---|4-3-2-1-A-------', cym='C-t-|--t-|C-t-|----', tenor='------------1-2-|------------1234|------------1-2-|1---2---4-------'),
}


def theme():
    """Kickoff is close: D minor at 112. Four bars of the drum line alone over one low note, then eight with the tune: trombones and tuba push on the beats between, low strings run sixteenths, trumpets join for the second half."""
    import orchestra; orchestra.R = rng(88)
    bars = ['Dm', 'C', 'Bb', 'A', 'Dm', 'C', 'Gm', 'A']; bpm = 112; outs = []
    drums = 'X-ooX-oxo-oxX-oo|X-ooX-oxo-xxX-X-'; bass = '4--3--4---2-3-1-|4--3--4-1-2-3-4-'
    push = ((0, .45), (1.5, .3), (2, .3), (3.5, .4))      # one, and of two, three, and of four
    for full, ch in ((False, ['Dm', 'Dm', 'Dm', 'A']), (True, bars)):
        n = len(ch) * 4; sc = Score(bpm, n * 2, 0.5)
        for rep in (0, 1): # played twice, and the second time is kept: so the end of the reverb is already in the start
            b0 = rep * n
            for i, c in enumerate(ch):
                b = b0 + i * 4; r = root(c); r = r - 12 if r > 45 else r; t = chord(c, 48); last = i == len(ch) - 1
                fig = [r + 12, r + 12, t[1], r + 12, t[2], r + 12, t[1], r + 12] * 2; sc.line('spic', 'spic', [(b + k * .25, m, .2) for k, m in enumerate(fig)], 0.85, 2, p=0.2, spread=0.5)
                line_up(sc, 'X-X-XxXxzzzzXXXX' if last and full else 'f-xxf-xxXxXxXXXX' if last else drums.split('|')[i % 2], b, men=5, gain=1.0); basses(sc, 'A---A---A-A-A-A-' if last else bass.split('|')[i % 2], b); tenors(sc, '----------------' if i % 2 == 0 else '--------1122334-' if not last else '1-2-3-4-1234----', b)
                sc.line('tba', 'tuba', [(b + k, r, d) for k, d in push], 1, 2); sc.line('timp', 'timpani', [(b + k, r if r > 37 else r + 12, d) for k, d in ((0, .8), (2, .4), (3.5, .4))], 0.8, 1)
                if full: [sc.line('tbn', 'trombone', [(b + k, m, d) for k, d in push], 0.9, 1, p=-0.45 + 0.25 * j) for j, m in enumerate(t)]
                else: sc.line('tbn', 'trombone', [(b + 1.5, r + 12, .3), (b + 3.5, r + 12, .4)] if i else [], 0.8, 2, p=-0.2)
            if full:
                mel = tune('D4/.75 D4/.25 F4/.5 A4/1 G4/.5 A4/1 | C5/.75 Bb4/.25 G4/.5 E4/1 G4/.5 C5/1 | D5/1.5 C5/.5 Bb4/.5 A4/.5 F4/1 | E4/.5 A4/.5 C#5/.5 E5/1.5 -/1 | D5/.75 D5/.25 F5/.5 A5/1 G5/.5 F5/1 | E5/.75 F5/.25 G5/.5 E5/1 D5/.5 C5/1 | Bb4/.5 D5/.5 G5/.5 F5/1 D5/.5 Bb4/1 | C#5/.5 D5/.5 E5/.5 A5/1.5 -/1', b0)
                sc.line('hrn', 'horn', mel, 0.95, 3, short=0.9, p=0.3, spread=0.4); sc.line('tpt', 'trumpet', [x for x in mel if x[0] >= b0 + 16], 0.95, 3, short=0.88, p=-0.05); sc.line('tpt', 'trumpet', [(b, m + 12, d) for b, m, d in mel if b < b0 + 16], 0.72, 2, short=0.8, p=-0.15, gain=0.7)
                sc.line('tp2', 'trumpet', [(b, under(m, chord(bars[int((b - b0) // 4)])), d) for b, m, d in mel if b >= b0 + 16], 0.88, 2, short=0.88, p=0.2)
                for b, k in ((0, 0), (8, 1), (16, 0), (24, 1)): sc.put('cym', drum('crash', k), b0 + b, 0.6, 0.2 * (-1) ** k)
            else: sc.line('hrn', 'horn', [(b0 + 8, 57, .4), (b0 + 8.5, 62, 1.4), (b0 + 12, 57, .4), (b0 + 12.5, 64, .9), (b0 + 13.5, 61, .4), (b0 + 14, 64, 1.6)], 0.85, 3, short=0.95, p=0.3); sc.put('cym', drum('cym', 0), b0 + 14, 0.5, 0.2)
        sc.out['spic'] = eq(sc.out['spic'], ('peak', 881, 3, -8)) # the string keeps ringing on one high note
        y = sc.mix({**BRASS, 'spic': -5.5, 'timp': -6, 'snare': -2.5, 'tenor': -4, 'bass': 2, 'cym': -9}, STAGE, -11); a = n_of(sc.at(n)); L = n_of(sc.at(2 * n)) - a; y = hp(y, 34); y = compress(y, -20, 2.4, 0.012, 0.14); f = n_of(0.05); w = np.linspace(0, np.pi / 2, f)[:, None]; e = y[a + L - f:a + L] * np.cos(w) + y[a - f:a] * np.sin(w); y = y[a:a + L].copy(); y[-f:] = e
        y = to_lufs(y, -14.5 if full else -16); outs.append(limit(y, -1.5))
    return outs


def cadence(k):
    import orchestra; orchestra.R = rng(300 + k)
    sc = Score((116, 124, 108)[k], 8, 0.8)
    line_up(sc, ('f..xo.xo X.xoo.xo | f.xox.oo XoxoX---', 'X.oox.oo xoXox.xo | xxoxxoxo X-X-f---', 'x-x-X--x x-xxX-oo | x-x-X--x f-zzX---')[k])
    basses(sc, ('4---4-3-2---1---|4-3-2-1-4---A---', '4--4--3-2--2--1-|1-2-3-4-A-A-A---', '4-4---4-4-4---3-|4-4---4-3-2-A---')[k]); tenors(sc, ('----1-2---3-4-4-|1212343-1-2-4---', '1--2--3-4--3--2-|1111222233334---', '----1---------1234|----1---2-3-4---')[k][:35]); cymbals(sc, 'C-t-|--c-' if k < 2 else 'c-c-|c-C-')
    return finish(sc.mix({**BRASS, 'snare': -5, 'tenor': -5, 'bass': -4, 'cym': -11}, HALL, -12), sc.at(7) + 0.9, -15)


def sting(name):
    import orchestra; orchestra.R = rng(sum(map(ord, name)))
    if name == 'third': # low, tight, twice round: the stadium wants a stop
        sc = Score(104, 16, 0.1); f = 'D2/.5 D2/.25 D2/.25 -/.5 Eb2/.5 D2/1 -/1 | D2/.5 D2/.25 D2/.25 -/.5 F2/.5 Eb2/.5 C2/.5 D2/1'
        for r in (0, 8):
            t = tune(f, r); sc.line('tba', 'tuba', t, 1, 2); sc.line('tbn', 'trombone', [(b, m + 12, d) for b, m, d in t], 1, 3, spread=0.8); sc.line('hrn', 'horn', [(b, m + 24, d) for b, m, d in t if (b - r) >= 4], 0.9, 2)
            basses(sc, '4-4---4-4---4---|4-4---4-3-2-A---', r); line_up(sc, '----X-------X-oo|----X-------Xooo' if r == 0 else '----X--oX---Xoxo|x-x-X-x-XxXxXXXX', r, grow=0.2); cymbals(sc, '--c-|--C-', r, gain=0.35)
        return finish(sc.mix({**BRASS, 'bass': 1}, HALL, -13), sc.at(16), -14)
    if name.startswith('organ'):
        lines = {'organ1': ('G4/.25 A4/.25 B4/.25 D5/.75 B4/.5 E5/.5 D5/1.5', 132, ['G', 'C']), 'organ2': ('E4/.33 G4/.33 C5/.34 E5/.5 C5/.5 D5/.5 E5/.5 G5/1.5', 120, ['C', 'F']), 'organ3': ('C5/.5 C5/.25 Bb4/.25 C5/.5 Eb5/.5 F5/.5 Gb5/.5 G5/1.5', 126, ['C7', 'F7'])}[name]
        sc = Score(lines[1], 5, 1.0); y = np.zeros(sc.n)
        def key(b, m, d, g):
            x = organ(m, d * sc.b * 0.96) * g; i = n_of(b * sc.b + 0.02); k = min(len(x), sc.n - i); y[i:i + k] += x[:k]
        t = tune(lines[0])
        for b, m, d in t: key(b, m, d, 1); key(b, under(m, chord(lines[2][0])), d, .6)
        for m in chord(lines[2][0], 48): key(t[-1][0], m, t[-1][2], .5)
        key(t[-1][0], root(lines[2][0]) - 12, t[-1][2], .8)
        return finish(wet(leslie(y), HALL, -9), sc.b * (t[-1][0] + t[-1][2]) + 0.8, -15)
    ch, mel, bpm, dr, bs = {
        'first': (['C'], 'G4/.25 C5/.25 E5/.25 G5/1.25', 138, 'x-xxX---', '4-4-A---'), 'score': (['F', 'Bb', 'F'], 'C5/.5 F5/.25 F5/.25 G5/.5 A5/.25 G5/.25 A5/1.75', 140, 'f-xxf-xxX---zz--', '4---2-3-A-------'),
        'stop': (['Cm'], 'C4/.25 C4/.25 G4/.25 Gb4/.25 F4/.25 Eb4/.25 C4/1.5', 126, 'X-X-X-X-----', 'A-A-A-A-----'), 'open': (['Bb', 'Ab', 'Bb'], 'F4/.75 Bb4/.25 D5/.5 F5/.5 Eb5/.75 C5/.25 F5/2', 118, 'f..of..of-xxX-oozz--', '4---1---4-3-A---1---'),
    }[name]; t = tune(mel); sc = Score(bpm, t[-1][0] + t[-1][2], 1.0); low = name == 'stop'
    sc.line('tpt', 'trumpet' if not low else 'horn', [(b, m + (12 if low else 0), d) for b, m, d in t], 1, 3, spread=0.4); sc.line('tp2', 'trumpet' if not low else 'trombone', [(b, under(m, chord(ch[0])) if not low else m, d) for b, m, d in t], 0.9, 2)
    e = t[-1]; [sc.line('tbn', 'trombone', [(b, m, d) for b, _, d in (t if low else [t[0], e])], 0.95, 1, p=-0.4 + 0.3 * j) for j, m in enumerate(chord(ch[-1]))]; sc.line('tba', 'tuba', [(e[0], root(ch[-1]) - (12 if root(ch[-1]) > 45 else 0), e[2])], 1, 2); sc.line('hrn', 'horn', [(e[0], m, e[2]) for m in chord(ch[-1], 56)], 0.85, 1, p=0.4)
    line_up(sc, dr); basses(sc, bs); sc.put('cym', drum('crash', 0), e[0], 0.7); return finish(sc.mix(BRASS, HALL, -12), sc.at(e[0] + e[2]) + 0.6, -14)


def job(a): return a, theme() if a == 'theme' else song(**SONGS[a[5:]], seed=sum(map(ord, a))) if a.startswith('song_') else cadence(int(a[-1])) if a.startswith('cadence') else sting(a)


if __name__ == '__main__':
    out, wavp = sys.argv[1], sys.argv[2]; names = ['theme'] + [f'song_{k}' for k in SONGS] + ['cadence0', 'cadence1', 'cadence2', 'third', 'first', 'score', 'stop', 'open', 'organ1', 'organ2', 'organ3']
    with ProcessPoolExecutor(3) as ex: got = dict(ex.map(job, names))
    s = Sprite('band', 48)
    for k in names[1:]:
        x = got[k]; x = to_lufs(mono(x), -14); s.add({'cadence0': 'cadence', 'cadence1': 'cadence', 'cadence2': 'cadence', 'organ1': 'organ', 'organ2': 'organ', 'organ3': 'organ'}.get(k, k), limit(x, -1.2))
    save_wav(wavp, s.write(out)); json.dump(s.map, open(f'{out}/band.json', 'w'))
    # the theme keeps both speakers: two loops, one file
    head = np.zeros((n_of(0.25), 2)); i = n_of(0.06); head[i:i + 6] = np.array([0.9, -0.9, 0.9, -0.9, 0.5, -0.3])[:, None]; parts, m, at, pad = [head], {}, 0.25, n_of(0.08)
    for k, x in zip(('intro', 'main'), got['theme']): body = np.concatenate([x[-pad:], x, x[:pad], np.zeros((n_of(0.05), 2))]); m[k] = [[round(at + 0.08, 4), round(len(x) / SR, 4)]]; parts.append(body); at += len(body) / SR
    x = np.concatenate(parts); encode_mp3(f'{out}/theme.mp3', x, 64); save_wav(wavp.replace('band.wav', 'theme.wav'), x); json.dump(m, open(f'{out}/theme.json', 'w'))
