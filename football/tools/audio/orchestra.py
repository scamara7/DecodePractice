"""A small band out of single recorded notes: finds the pitch of every sample itself, plays each part with several men who
are never quite together, and puts them in one room. Everything it plays is written in this folder."""
import functools, os, re
import numpy as np
from dsp import *
from sources import clip, CACHE
from sprite import onset

R = rng(77)
DRIVE, SHINE = 0.8, 6.5
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):
    m = re.match(r'([A-G])([#b]?)(-?\d)$', name)
    return NAMES[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


def pitch(x):
    """Pitch of a held note as a MIDI number, from the autocorrelation of its middle."""
    s = x[n_of(0.25):n_of(0.25) + 2 ** 15]
    if len(s) < 4096: s = x[:2 ** 15]
    s = s - s.mean(); n = len(s)
    f = np.fft.rfft(s * np.hanning(n), 2 * n); a = np.fft.irfft(np.abs(f) ** 2); a /= a[0]
    lo, hi = int(SR / 1300), int(SR / 27); w = a[lo:hi]; top = w.max()
    k = next(i for i in range(1, len(w) - 1) if w[i] > 0.86 * top and w[i] >= w[i - 1] and w[i] >= w[i + 1]) + lo
    d = (a[k - 1] - a[k + 1]) / (2 * (a[k - 1] - 2 * a[k] + a[k + 1]) + 1e-12)
    return 69 + 12 * np.log2(SR / (k + d) / 440)


INST = f'{CACHE}/inst'
WHERE = {
    'trumpet': [f'{INST}/to/package/samples/trumpet'], 'trombone': [f'{INST}/mc1/package/VSCO-2-CE/Brass/Tenor Trombone/sus', f'{INST}/to/package/samples/trombone'],
    'horn': [f'{INST}/mc1/package/VSCO-2-CE/Brass/F Horn/sus', f'{INST}/to/package/samples/horn'], 'tuba': [f'{INST}/mc1/package/VSCO-2-CE/Brass/Tuba/sus'], 'spic': [f'{INST}/mc2/package/VSCO-2-CE/Strings/Cello Section/spic'],
    'timpani': [f'{INST}/to/package/samples/timpani'], 'bell': [f'{INST}/to/package/samples/glockenspiel'],
}


@functools.lru_cache(None)
def section(name):
    """[(midi, samples)] of the loud recordings of an instrument."""
    out = []
    for d in WHERE[name]:
        for f in sorted(os.listdir(d)):
            v = re.search(r'_v(\d)', f)
            if v and int(v[1]) < (2 if name == 'spic' else 3 if re.search('Brass', d) else 1): continue
            x = mono(load(f'{d}/{f}')); x = x[onset(x, -26):][:n_of(3.2)]
            if len(x) < 2000: continue
            m = pitch(x); x = x / (np.sqrt((x[:n_of(0.5)] ** 2).mean()) + 1e-9) * 0.1
            t = re.search(r'([A-G])(s|#|b)?(\d)', re.sub(r'.*_(sus|spic)_|^.*(?=[A-G]s?\d\.mp3)', '', f))
            if t: # the letter in the file name says which note, the ear how far out of tune it is
                near = NAMES[t[1]] + (1 if t[2] in ('s', '#') else 0) + 12 * (int(t[3]) + (2 if 'VSCO' in d else 1)); m = m if abs(near - m) < 0.5 else near
            out.append((m, x, f))
    return out


def note(name, m, seconds, vel=0.8, man=0):
    s = section(name); c = sorted(s, key=lambda q: abs(q[0] - m))[:3]; k = c[man % len(c)] if abs(c[man % len(c)][0] - m) < 5 else c[0]
    x = repitch(k[1][:n_of((seconds + 0.4) * 1.5)], semis(m - k[0] + R.normal(0, 0.075)))
    n = min(len(x), n_of(seconds + (0.35 if name in ('timpani', 'bell', 'spic') else 0.09))); y = x[:n].copy(); r = min(n - 1, n_of(0.09 if name not in ('timpani', 'bell', 'spic') else 0.3)); y[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    if name in ('trumpet', 'trombone', 'horn', 'tuba'): # louder is brighter; lips bend into the note, the air swells, no two men alike
        t = np.arange(n) / SR; k = DRIVE * vel; y = y / (np.abs(y).max() + 1e-9); y = (np.tanh(y * k + 0.2) - np.tanh(0.2)) / np.tanh(k) * 0.3
        L = n / SR; swell = np.interp(t, [0, 0.05, 0.16, L * 0.6 + 0.1, L + 0.2], [0.75, 1.12, 0.92, 1.0, 0.86]); y = eq(hp(y * swell, 60), ('hs', 1900, 0.7, SHINE + (vel - 0.7) * 14))
        depth = 0.00022 * SR * min(1, L / 0.6); wob = np.cumsum(np.interp(t, [0, 0.03, 0.09, 9], [0.022, 0.006, 0, 0])) + depth * np.sin(2 * np.pi * R.uniform(4.8, 5.8) * t + R.uniform(0, 6)) * np.clip((t - 0.2) / 0.2, 0, 1); i = np.clip(np.arange(n) - wob + wob[-1] * 0, 0, n - 2); j = i.astype(int); y = y[j] * (1 - i + j) + y[j + 1] * (i - j)
        a = min(n, n_of(0.007)); y[:a] *= np.linspace(0, 1, a); y = y + 0.012 * R.standard_normal(n) * np.exp(-t / 0.03) * vel
    return y * vel


class Score:
    """A tempo, a length in beats, and stereo tracks that are mixed at the end."""
    def __init__(self, bpm, beats, tail=1.4, swing=0.0):
        self.b, self.swing = 60 / bpm, swing; self.n = n_of(beats * self.b + tail); self.out = {}
    def at(self, beat):
        f = beat % 1
        if self.swing and abs(f - 0.5) < 1e-6: beat += self.swing
        return beat * self.b
    def put(self, bus, x, beat, gain=1.0, p=0.0, loose=0.004):
        t = self.out.setdefault(bus, np.zeros((self.n, 2))); i = max(0, n_of(self.at(beat) + 0.02 + R.normal(0, loose)))
        y = pan(x, p) * gain; k = min(len(y), self.n - i)
        if k > 0: t[i:i + k] += y[:k]
    def line(self, bus, inst, notes, vel=0.85, men=2, shift=0, spread=0.25, p=0.0, short=0.92, gain=1.0):
        """notes: [(beat, midi, beats)]"""
        for i, (b, m, d) in enumerate(notes):
            acc = 1.0 + (0.08 if b % 1 == 0 else 0)
            for k in range(men):
                self.put(bus, note(inst, m + shift, d * self.b * short, min(1.05, vel * acc * R.uniform(0.94, 1.04)), k), b, gain / men ** 0.6, p + spread * (k / max(1, men - 1) - 0.5 if men > 1 else 0), 0.007)
    def mix(self, levels, ir, wet_db):
        y = np.zeros((self.n, 2))
        for k, x in self.out.items(): y += x * db(levels.get(k, 0.0))
        w = wet(y, ir, wet_db)[:self.n]
        return w


def tune(text, start=0.0):
    """'D5/1 F5/.5 -/1' -> [(beat, midi, beats)]"""
    out, t = [], start
    for tok in text.replace('|', ' ').split():
        a, d = tok.split('/'); d = float(eval(d, {}) if '+' in d else d)
        if a != '-': out.append((round(t, 4), midi(a), d))
        t += d
    return out


CHORD = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 10), 'sus': (0, 5, 7), '5': (0, 7, 12)}
def chord(name, low=50):
    m = re.match(r'([A-G][#b]?)(.*)', name); r = midi(m[1] + '3'); r = r - 12 * ((r - low) // 12)
    return [r + i for i in CHORD[m[2]]]
def root(name): return midi(re.match(r'([A-G][#b]?)', name)[1] + '2')


# ---- the drum line ------------------------------------------------------------------------------------------------------
@functools.lru_cache(None)
def drum(kind, k=0):
    ids = {'snare': (373478, 373480, 373481), 'ghost': (373474, 373476), 'rim': (375397, 375451), 'tenor': (375151, 375152, 375150), 'bass': (375264,), 'crash': (490148, 490159), 'tight': (375494, 490153), 'cym': (373422, 373423)}[kind]
    x = mono(load(clip(ids[k % len(ids)]))); x = x[onset(x, -22):]
    x = x[:n_of({'snare': 0.28, 'ghost': 0.2, 'rim': 0.3, 'tenor': 0.5, 'bass': 0.9, 'crash': 2.2, 'tight': 0.6, 'cym': 2.6}[kind])]
    x = fade(x, 0.0005, 0.08); x = x / np.abs(x).max()
    if kind in ('snare', 'rim', 'ghost'): x = eq(hp(x, 120), ('peak', 230, 0.8, 1.5), ('hs', 1900, 0.7, 9), ('hs', 6000, 0.7, 6)) # high-tension marching snares ring short and bright
    if kind == 'tenor': x = eq(x, ('hs', 1500, 0.7, 10))
    if kind == 'bass': x = eq(x, ('peak', 62, 0.9, 4), ('peak', 2400, 0.7, 12))
    return x


STICK = {'X': ('rim', 1.0), 'x': ('snare', 0.8), 'o': ('ghost', 0.42), '.': ('ghost', 0.2), 'f': ('flam', 0.95), 'z': ('buzz', 0.6)}
def line_up(sc, pattern, beat=0.0, step=0.25, men=5, gain=1.0, bus='snare', p=0.12, grow=0.0):
    """One letter a step: X rimshot, x accent, o tap, . ghost, f flam, z buzz, - rest. Five men, a hair apart."""
    pat = pattern.replace(' ', '').replace('|', '')
    for i, c in enumerate(pat):
        if c not in STICK: continue
        kind, v = STICK[c]; v *= 1 + grow * i / len(pat); hits = [(0, kind, v)] if kind not in ('flam', 'buzz') else [(-0.028, 'ghost', 0.4), (0, 'snare', v)] if kind == 'flam' else [(j * 0.03, 'ghost', v * (0.9 - 0.12 * j)) for j in range(4)]
        for dt, k_, vel in hits:
            for m in range(men): sc.put(bus, repitch(drum(k_, int(R.integers(0, 3))), semis(1.2 + R.normal(0, 0.35))) * vel * R.uniform(0.86, 1.08), beat + i * step + dt / sc.b, gain / men ** 0.7, p + (m / (men - 1) - 0.5) * 0.7 if men > 1 else p, 0.0032)
def tenors(sc, pattern, beat=0.0, step=0.25, gain=0.8):
    """1 to 4: the drums of a quad, high to low."""
    for i, c in enumerate(pattern.replace(' ', '')):
        if c in '1234':
            for m in range(2): sc.put('tenor', repitch(drum('tenor', int(R.integers(0, 3))), semis((9, 6, 3, 0)[int(c) - 1] + R.normal(0, 0.1))) * R.uniform(0.8, 1), beat + i * step, gain, -0.35 + 0.2 * m, 0.003)
def basses(sc, pattern, beat=0.0, step=0.25, gain=1.0):
    """1 to 4: four bass drums, small to large, across the field. A = all."""
    for i, c in enumerate(pattern.replace(' ', '')):
        for j in ((0, 1, 2, 3) if c == 'A' else (int(c) - 1,) if c in '1234' else ()): sc.put('bass', repitch(drum('bass'), semis((7, 4, 1, -2)[j])) * R.uniform(0.9, 1), beat + i * step, gain * (0.62 if c == 'A' else 0.9), (j - 1.5) * 0.3, 0.003)
def cymbals(sc, pattern, beat=0.0, step=1.0, gain=0.5):
    for i, c in enumerate(pattern.replace(' ', '')):
        if c in 'Cct': sc.put('cym', drum({'C': 'crash', 'c': 'tight', 't': 'tight'}[c], i) * {'C': 1, 'c': 0.7, 't': 0.35}[c], beat + i * step, gain, 0.25 * (-1) ** i, 0.004)


def organ(m, seconds, drive=1.6):
    """A tonewheel organ is nine sine waves a key, a click and a turning horn, so here it is made that way."""
    n = n_of(seconds + 0.05); t = np.arange(n) / SR; f = 440 * 2 ** ((m - 69) / 12); y = np.zeros(n)
    for h, a in ((0.5, .8), (1.5, .5), (1, 1), (2, .75), (3, .45), (4, .4), (6, .22), (8, .2)):
        if f * h < 7000: y += a * np.sin(2 * np.pi * f * h * t + R.uniform(0, 6))
    y += 0.5 * noise(R, n / SR)[:n] * np.exp(-t / 0.004); e = np.minimum(1, t / 0.004) * np.minimum(1, (n / SR - t) / 0.03)
    return np.tanh(y * 0.22 * drive) / drive * np.maximum(0, e)
def leslie(x, hz=6.6):
    t = np.arange(len(x)) / SR; a = np.sin(2 * np.pi * hz * t); d = (0.0006 + 0.00042 * a) * SR; i = np.clip(np.arange(len(x)) - d, 0, len(x) - 2); k = i.astype(int); fr = i - k; y = x[k] * (1 - fr) + x[k + 1] * fr
    return np.stack([y * (1 + 0.28 * a), y * (1 - 0.28 * a)], 1)
