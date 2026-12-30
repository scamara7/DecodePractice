"""What happens on the grass: hits, falls, catches, kicks, feet, whistles, voices. Writes assets/audio/field.mp3."""
import json, sys
import numpy as np
from dsp import *
from sources import clip
from sprite import Sprite, one, onset

R = rng(7)


def src(k):
    return mono(load(clip(k)))


def cut(k, a, b, **kw):
    return one(src(k), start=a, end=b, **kw)


def strike(k, t, length, before=0.05):
    """A blow lined up on its loudest instant, not on the rustle before it: that is what makes a hit feel immediate."""
    s = src(k)[n_of(t - before):n_of(t + length)]; e = np.abs(s[:n_of(before + 0.09)]); i = int(np.argmax(e >= e.max() * 0.5)); return fade(s[max(0, i - n_of(0.0025)):], 0.001, 0.03)


def fit(x, seconds):
    n = n_of(seconds)
    return fade(np.pad(x, (0, max(0, n - len(x))))[:n], 0.0, 0.03)


def punch(x, attack=6.0, body=0.0):
    """Transient shaper: lift the first few milliseconds against what follows."""
    fast, slow = follow(x, 0.0004, 0.03), follow(x, 0.012, 0.12)
    g = np.clip((fast + 1e-6) / (slow + 1e-6), 0.5, 4.0)
    return x * db(np.clip(to_db(g), -6, 12) / 12 * attack + body)


# ---- parts of a collision
thuds = [strike('586841', t, 0.5) for t in (0.55, 2.56, 4.57, 6.56, 8.54, 10.59, 12.55)] + [strike('503277', t, 0.5) for t in (0.32, 1.90, 5.13)]
shells = [strike('550295', t, 0.2, 0.03) for t in (2.09, 5.83, 9.30, 17.97, 21.32, 35.24, 40.48, 41.67)]
cloth = [strike('593948', t, 0.16) for t in (0.16, 1.40, 2.70, 4.73, 7.06)] + [cut('629977', 0.03, 0.3), cut('562041', 0.0, 0.3)]
turf = [cut('504626', 0.33, 1.25), cut('575413', 0.6, 1.5), cut('575418', 0.93, 1.9), cut('584441', 0.35, 1.2)]
thuds = [t / np.abs(t).max() for t in thuds]; shells = [t / np.abs(t).max() for t in shells]; cloth = [t / np.abs(t).max() for t in cloth]; turf = [t / np.abs(t).max() for t in turf]


def helmet(r, size=1.0, length=0.12):
    """Polycarbonate shell: a few stiff modes that die in hundredths of a second, struck by a hard click."""
    f = np.array([610, 1130, 1720, 2460, 3350, 4700]) / size * r.uniform(0.96, 1.04, 6)
    m = modes(length, f, np.array([0.055, 0.05, 0.04, 0.03, 0.022, 0.016]), np.array([0.5, 1.0, 0.85, 0.6, 0.4, 0.25]) * r.uniform(0.7, 1.2, 6), r.uniform(0, 6, 6))
    c = noise(r, 0.006, 0) * np.exp(-np.arange(n_of(0.006)) / SR / 0.0012)
    return add(m * 0.35, hp(c, 1500) * 0.5, 0)


# the pads of a real line of scrimmage: every one a run of two or three contacts, most of it between 300 and 1600 Hz. That is where a small loudspeaker is at home
pads = [strike('322927', t, 0.2, 0.02) for t in (4.835, 4.935, 5.045, 6.505, 15.13, 15.205, 16.395, 16.62)]; pads = [eq(hp(t / np.abs(t).max(), 180), ('peak', 1500, 0.7, 4), ('hs', 5200, 0.7, 5)) for t in pads]
body = [strike('570241', 0.25, 0.4), strike('434147', 0.01, 0.28), strike('573691', 0.39, 0.35), strike('573691', 6.81, 0.4), strike('573691', 11.60, 0.4), strike('474534', 3.71, 0.3)]; body = [t / np.abs(t).max() for t in body]
wall = strike('161996', 4.81, 0.55, 0.06); wall /= np.abs(wall).max()  # a hockey check into the boards


def drop(f0, f1, seconds, fall, decay, drive=2.4):
    """A blow against something heavy: a tone that falls at once and dies. Driven hard, so a speaker without bass still plays the notes above it and the ear puts the bass back."""
    t = time_axis(seconds); f = f1 + (f0 - f1) * np.exp(-t / fall); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay) * np.minimum(1, t / 0.0012)
    return oversampled(lambda v: saturate(v, drive, 0.25), x)


def wind(seconds, at, r):
    """The air that is knocked out of a man."""
    n = noise(r, seconds, -2); e = curve([(0, 0), (at, 1), (at + 0.05, 0.55), (seconds, 0)], len(n)); return bp(n, 900, 0.7) * e + bp(n, 2300, 1.1) * e ** 2 * 0.6


# Twelve blows, each its own accident. at: when the next contacts come (seconds), low: chest and ground, knock: the short punch around 200 to 400 Hz, crack: shell on shell, bell: helmet, long: how it rings out
BLOWS = [
    dict(at=(0.041,), low=1.0, knock=0.8, crack=1.0, bell=0.35, tail=0.3, st=0, air=0.10),            # square on the shoulder
    dict(at=(0.062, 0.12), low=1.35, knock=0.9, crack=0.62, bell=0.2, tail=0.35, st=-4, air=0.16),    # chest to chest, deep
    dict(at=(0.03,), low=0.7, knock=0.75, crack=1.35, bell=0.9, tail=0.2, st=2, air=0.0),              # helmet first, bright
    dict(at=(0.052,), low=0.95, knock=0.85, crack=1.1, bell=0.3, tail=0.3, st=-1, air=0.08, again=0.95),   # from both sides: two cracks
    dict(at=(0.028, 0.055, 0.083, 0.118, 0.16), low=0.9, knock=0.75, crack=0.85, bell=0.25, tail=0.75, st=-2, air=0.0),   # everything rattles
    dict(at=(0.047,), low=0.85, knock=1.3, crack=0.7, bell=0.55, tail=0.25, st=-3, air=0.05),         # hollow, into the breastplate
    dict(at=(0.036,), low=0.8, knock=0.9, crack=1.2, bell=0.1, tail=0.3, st=3, air=0.12, slap=0.8),   # a slap of cloth and hand
    dict(at=(0.07, 0.15), low=1.45, knock=0.7, crack=0.55, bell=0.12, tail=0.4, st=-5, air=0.2, turf=0.4),  # run over: slow and heavy
    dict(at=(), low=0.75, knock=1.0, crack=1.45, bell=0.5, tail=0.0, st=1, air=0.0),                   # one dry shot
    dict(at=(0.055, 0.12, 0.2), low=1.1, knock=0.9, crack=0.8, bell=0.3, tail=0.5, st=-2, air=0.0, again=0.75),  # three bodies
    dict(at=(0.04,), low=0.9, knock=0.8, crack=1.0, bell=0.25, tail=0.2, st=0, air=0.42),              # the wind knocked out
    dict(at=(0.05, 0.19), low=1.15, knock=0.85, crack=0.95, bell=0.4, tail=0.35, st=-1, air=0.05, turf=0.55, wall=0.5),  # and into the ground
]


def collision(i, seconds, low=1.0, small=0.0, loud=-13.5):
    B = BLOWS[i % 12]; n = n_of(seconds); y = np.zeros(n); st = B['st']; g = lambda k: B.get(k, 0.0)
    # weight: a body, slowed so it sits low, and the drop under it. Nothing under 42 Hz
    add(y, hp(repitch(thuds[i % 10], semis(-3 + st * 0.4)), 45), 0, 0.62 * g('low') * low); add(y, hp(repitch(body[i % 6], semis(-1 + st * 0.5)), 45), n_of(0.0015), 0.5 * g('low') * low)
    add(y, drop(150 * semis(st), 52 * semis(st * 0.5), min(seconds, 0.5), 0.022, 0.13), n_of(0.002), 0.66 * g('low') * low)
    # the punch a laptop can play
    add(y, drop(560 * semis(st), 205 * semis(st), 0.2, 0.012, 0.034, 1.8), n_of(0.001), 0.62 * g('knock')); add(y, eq(bp(repitch(thuds[(i * 3 + 4) % 10], semis(2 + st * 0.5)), 340, 0.7), ('peak', 420, 1.0, 5)), n_of(0.001), 1.25 * g('knock'))
    # shell on shell
    def crack(at, k, v):
        add(y, repitch(pads[k % 8], semis(st * 0.6 + R.uniform(-0.8, 0.8))), n_of(at), 1.25 * v); add(y, hp(eq(repitch(shells[(k * 3 + 1) % 8], semis(-5 + k % 4)), ('peak', 1700, 0.8, 5), ('hs', 7000, 0.7, -6)), 600), n_of(at), 1.05 * v)
    crack(0, i, g('crack'))
    if g('bell'): add(y, helmet(R, 1.0 + 0.06 * (i % 4)), n_of(0.0015), 1.7 * g('bell'))
    if g('slap'): add(y, repitch(cloth[i % len(cloth)], semis(-2)), 0, 1.2 * g('slap')); add(y, hp(body[5], 300), 0, 0.7 * g('slap'))
    # what touches next: the other shoulder, the second man, straps and buckles
    for j, at in enumerate(B['at']):
        if at < seconds - 0.05: crack(at + R.uniform(-0.003, 0.003), i + 3 + j * 2, (g('again') or 0.34) * 0.72 ** j * g('crack') * (1 - 0.35 * small)); add(y, repitch(thuds[(i + 2 + j) % 10], semis(-1)), n_of(at), 0.3 * (g('again') or 0.5) * g('low') * low)
    for j in range(int(round(5 * g('tail')))): add(y, hp(repitch(shells[(i + j * 3 + 1) % 8], semis(R.uniform(-3, 5))), 900)[:n_of(0.07)], n_of(0.045 + 0.036 * j + R.uniform(0, 0.014)), 0.3 * 0.72 ** j)
    if g('wall') and not small: add(y, eq(wall, ('hs', 4000, 0.7, -5)), 0, g('wall'))
    if g('air') and not small: add(y, wind(0.3, 0.05, R), n_of(0.03), 1.5 * g('air'))
    if g('turf') and not small: add(y, hp(turf[i % 4], 70), n_of(0.14), g('turf'))
    # an edge that arrives at once, then everything pressed together; the first click may be clipped by a few decibels, nobody hears that and it buys weight
    y = punch(y, 5.0); y = oversampled(lambda v: saturate(v, 1.9), y / np.abs(y).max()); y = compress(y, -15, 2.4, attack=0.007, release=0.08, makeup=3); y = oversampled(lambda v: np.tanh(v), y / np.abs(y).max() * 2.3)
    return fade(limit(to_lufs(y, loud), -1.0, 0.05), 0.0004, 0.07)


sp = Sprite('field', 88)
for i in range(12):
    sp.add('big', collision(i, 0.6))
for i in range(8):
    sp.add('hit', collision([8, 0, 2, 5, 6, 3, 10, 4][i], 0.3, low=0.62, small=1.0, loud=-16.5))
# under the biggest ones, for which the time stands: chest, ground and nothing else
for f0, f1 in ((128, 41), (150, 47)):
    x = drop(f0, f1, 1.0, 0.05, 0.3, 3.0); add(x, hp(repitch(thuds[1], semis(-9)), 38), 0, 0.9); add(x, hp(repitch(body[3], semis(-7)), 38), n_of(0.004), 0.7); add(x, bp(noise(R, 0.9, -3), 210, 0.6) * exp_env(0.9, 0.004, 0.16), 0, 0.9)
    sp.add('boom', fade(limit(to_lufs(oversampled(lambda v: np.tanh(1.6 * v), x / np.abs(x).max()), -13), -1.0, 0.05), 0.0008, 0.3))
for i in range(7):
    x = add(np.zeros(n_of(0.17)), hp(repitch(cloth[i % 7], semis(-2 + i % 3)), 80), 0, 0.5); add(x, bp(repitch(thuds[i], semis(5)), 420, 0.8), 0, 0.7); add(x, repitch(pads[(i * 3 + 2) % 8], semis(i % 4 - 1)), 0, 0.95); add(x, hp(repitch(shells[(i * 3) % 8], semis(-3)), 700), 0, 0.42 + 0.06 * (i % 3)); add(x, helmet(R, 1.15, 0.08), n_of(0.004), 0.24)
    sp.add('pads', fade(limit(to_lufs(punch(x, 4), -21), -3, 0.04), 0.0005, 0.05))
for i in range(5):
    t = turf[[0, 1, 2, 3, 0][i]]; x = hp(repitch(t, semis([0, 0, 2, -2, -4][i])), 60); x = add(x.copy(), hp(repitch(thuds[i + 3], semis(-5)), 45), 0, 0.55)
    sp.add('fall', fade(to_peak(limit(fit(eq(x, ('peak', 240, 0.9, 3)), 0.6) * 1.2, -1), -2), 0.001, 0.12))

# ---- men working: short grunts, each from a different throat
g1, g2 = src('610991'), src('171659')
grunts = [one(g1, start=t - 0.12, end=t + 0.42, thresh=-20) for t in (1.2, 2.3, 3.8, 6.2, 8.6, 9.8, 13.5, 17.3, 19.6, 23.4)] + [one(g2, start=t - 0.1, end=t + 0.4, thresh=-20) for t in (4.85, 7.55, 11.2)] + [cut(k, 0.2, 0.75, thresh=-20) for k in ('621357', '621358', '621359')]
for i, g in enumerate(grunts):
    x = eq(hp(repitch(g, semis([-2, 1, -3, 0, -1, 2, -4, -2, 0, -3, -2, 1, -1, 0, 0, -1][i])), 130), ('peak', 1100, 0.9, 4), ('hs', 6000, 0.7, -4))
    sp.add('grunt', fade(to_lufs(compress(x, -20, 3), -17), 0.004, 0.06)[:n_of(0.42)])

# ---- a man with the ball: his breath in the open field, the effort of a cut, the turf under it, his arm in another man's chest
br = hp(src('543174'), 240)
for i in range(7):
    x = br[n_of(0.86 + 0.8 * i):n_of(0.86 + 0.8 * i + (0.74 if i < 6 else 0.5))]; x = eq(x, ('peak', 420, 0.8, 4), ('peak', 1500, 0.8, 3), ('hs', 5500, 0.7, -5)); sp.add('breath', fade(to_lufs(compress(x, -22, 2.5), -20), 0.03, 0.09))
eff = hp(src('547126'), 90)
for i, (a, b) in enumerate(((0.09, 0.24), (2.59, 2.76), (4.63, 4.80), (6.49, 6.72), (8.80, 9.0), (13.51, 13.71), (32.89, 33.04), (46.41, 46.6))):  # low and short, a big man under a face mask
    x = repitch(eff[n_of(a):n_of(b)], semis([-5, -4, -5, -3, -4, -6, -4, -2][i])); x = eq(x, ('peak', 520, 0.9, 4), ('peak', 1500, 0.9, 5), ('hs', 5000, 0.7, -6)); sp.add('effort', fade(limit(to_lufs(compress(x, -18, 3), -17), -2), 0.004, 0.05))
for i in range(4):  # a foot is planted, the turf gives, the jersey swings round
    x = add(np.zeros(n_of(0.34)), eq(hp(turf[(i + 1) % 4], 300), ('peak', 1200, 0.7, 4))[n_of(0.05):] * curve([(0, 1), (0.09, 0.7), (0.24, 0)], len(turf[(i + 1) % 4]) - n_of(0.05)), 0, 1.0); add(x, hp(strike('521587', [0.10, 1.49, 2.28, 3.06][i], 0.16, 0.04), 80) * 2.2, 0, 1.0); add(x, repitch(cloth[i], semis(-3)), n_of(0.05), 0.7); add(x, bp(noise(R, 0.24, -2), 900, 0.7) * curve([(0, 0), (0.09, 1), (0.24, 0)], n_of(0.24)), n_of(0.03), 0.16)
    sp.add('cut', fade(limit(to_lufs(x, -19), -2, 0.04), 0.001, 0.08))
for i in range(3):  # the flat of a hand and a stiff arm against pads
    x = add(np.zeros(n_of(0.3)), hp(body[5], 160), 0, 0.8); add(x, repitch(pads[i * 2 + 1], semis(-2)), 0, 0.8); add(x, drop(420, 180, 0.2, 0.014, 0.04, 1.8), 0, 0.5); add(x, repitch(cloth[i + 2], semis(-2)), n_of(0.02), 0.7); add(x, hp(repitch(thuds[i + 4], semis(-1)), 60), n_of(0.002), 0.6)
    sp.add('arm', fade(limit(to_lufs(punch(x, 5), -16.5), -1.5, 0.04), 0.0005, 0.07))

# ---- the ball
b = src('451641')
hands = [strike('451641', t, 0.13, 0.03) for t in (3.04, 17.31, 19.62, 22.90, 25.26)]
slap = src('425254'); slaps = [strike('425254', t, 0.1, 0.03) for t in (13.76, 14.83, 28.33, 5.43, 6.69)]
for i in range(5):
    x = add(np.zeros(n_of(0.16)), hp(hands[i] / np.abs(hands[i]).max(), 90), 0, 0.9); add(x, eq(repitch(slaps[i], semis(-5)) / np.abs(slaps[i]).max(), ('peak', 1400, 0.8, 5), ('hs', 6000, 0.7, -5)), 0, 1.0)
    sp.add('catch', fade(limit(to_lufs(punch(x, 3), -18), -1.5, 0.04), 0.0005, 0.04))
kk = src('420163')
for t in (2.98, 5.84, 12.78):
    x = strike('420163', t, 0.24); x = eq(x / np.abs(x).max(), ('peak', 95, 0.9, 4), ('peak', 380, 0.9, 5), ('peak', 2300, 0.8, 9)); add(x, hp(repitch(slaps[1], semis(-9)) / np.abs(slaps[1]).max(), 500), 0, 0.5)
    sp.add('kick', fade(limit(to_lufs(punch(x, 4), -17), -1, 0.04), 0.0005, 0.1))
for i in range(2):  # the arm and the ball cutting the air
    n = noise(R, 0.3, -2); f = curve([(0, 0), (0.07, 0.5), (0.13, 1), (0.2, 0.35), (0.3, 0)], n_of(0.3)); x = bp(n, 620 + 160 * i, 0.9) * f + bp(n, 1500 + 300 * i, 1.2) * f ** 2 * 0.7
    sp.add('whoosh', to_peak(x, -6))
boot = src('521587')
steps = [strike('521587', t, 0.16, 0.04) for t in (0.10, 0.80, 1.49, 2.28, 3.06, 3.80)]
for i, s in enumerate(steps):
    sp.add('step', fade(to_peak(eq(hp(s, 90), ('peak', 300, 0.8, 3), ('hs', 4000, 0.7, 4)), -6), 0.001, 0.05)[:n_of(0.17)])

# ---- whistles: the short one that kills a play, the long one that ends a quarter
def blow(k, a=0, b=None, st=0):
    x = one(src(k), start=a, end=b, thresh=-30); return fade(to_peak(hp(repitch(x, semis(st)), 700), -4), 0.004, 0.06)
sp.add('whistle', blow('495332')); sp.add('whistle', blow('495335', 0.1, 0.62, 0.4)); sp.add('whistle', blow('495337', 0, 0.7, -0.4)); sp.add('whistle', blow('495332', st=0.8))
sp.add('long', blow('495336', 0, 1.62)); sp.add('long', blow('495353', 0.05, 1.6))
sp.add('three', blow('495341'))

# ---- voices under a face mask
def bark(x, st=0.0, drive=2.2):
    x = repitch(x, semis(st)); x = eq(hp(x, 170), ('peak', 750, 0.9, 4), ('peak', 1900, 0.9, 5), ('hs', 6000, 0.7, -5)); x = oversampled(lambda v: saturate(v, drive), x / np.abs(x).max())
    return to_lufs(compress(x, -18, 3.5, 0.004, 0.08), -16)
hut = [cut('162010', 11.08, 11.52, thresh=-16), cut('482801', 6.28, 6.66, thresh=-16), cut('482801', 17.48, 17.86, thresh=-16), cut('162010', 5.1, 5.45, thresh=-16)]
for i, h in enumerate(hut):
    sp.add('hut', fade(bark(h, [0, -2, -1, 1][i])[:n_of(0.34)], 0.002, 0.09))
for k in ('212162', '212158', '212160', '212175', '212171', '212173'):  # eighty sixty fifty forty thirty twenty
    x = src(k); a = onset(x, -26); e = len(x) - onset(x[::-1], -30); sp.add('number', fade(bark(x[a:e], 2.6, 3.0)[:n_of(0.6)], 0.003, 0.06))
p = src('322927'); q = src('323412')  # linemen at a real practice
for x in (cut('322927', 7.95, 8.42, thresh=-14), cut('322927', 14.32, 14.75, thresh=-14), cut('323412', 2.8, 3.35, thresh=-14), cut('323412', 4.35, 5.1, thresh=-14)):
    sp.add('chatter', fade(bark(hp(x, 260), -1, 1.5), 0.01, 0.08))

# ---- the upright
f0 = 311.0
x = modes(1.5, [f0, f0 * 2.76, f0 * 5.4, f0 * 8.93, f0 * 1.51], [1.5, 0.8, 0.4, 0.2, 0.6], [1, 0.75, 0.5, 0.25, 0.3], [0, 1, 2, 3, 4]); add(x, bp(noise(R, 0.02, 0), 1800, 0.7) * np.linspace(1, 0, n_of(0.02)), 0, 0.8)
sp.add('post', fade(to_peak(x, -3), 0.0005, 0.2))

if __name__ == '__main__':
    out = sys.argv[1]; x = sp.write(out); json.dump(sp.map, open(f'{out}/field.json', 'w')); sf.write(sys.argv[2], x, SR) if len(sys.argv) > 2 else None
    print('field', round(len(x) / SR, 1), 's', {k: len(v) for k, v in sp.map.items()})
