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


def collision(i, seconds, low, mid, crack, rattle, turf_=0.0, drive=1.6, loud=-15.5):
    n = n_of(seconds); y = np.zeros(n)
    a, b = thuds[i % 10], thuds[(i * 3 + 4) % 10]
    # weight: the body blow, slowed a little so it sits lower, with everything under 45 Hz removed (phones cannot play it)
    add(y, hp(repitch(a, semis(-3 - (i % 3))), 45), 0, low)
    # the part a phone speaker can play: 160 to 700 Hz
    add(y, eq(bp(repitch(b, semis(2)), 330, 0.7), ('peak', 420, 1.0, 5)), n_of(0.001), mid * 1.6)
    # pads: hard shell over foam
    add(y, hp(eq(repitch(shells[i % 8], semis(-5 + i % 4)), ('peak', 1500, 0.8, 6), ('hs', 7000, 0.7, -7)), 500), 0, crack * 1.25)
    add(y, helmet(R, 1.0 + 0.06 * (i % 4)), n_of(0.0015), crack * 1.5)
    # straps, buckles and the second contact
    for k in range(3):
        add(y, hp(repitch(shells[(i + k * 3 + 1) % 8], semis(R.uniform(-2, 5))), 900)[:n_of(0.09)], n_of(0.035 + 0.03 * k + R.uniform(0, 0.012)), rattle * 0.5 ** k)
    add(y, repitch(cloth[(i + 2) % len(cloth)], semis(-1)), n_of(0.028), mid * 0.5)
    if turf_:
        add(y, hp(turf[i % 4], 70), n_of(0.11), turf_)
    y = punch(y, 5.0)
    y = oversampled(lambda v: saturate(v, drive), y / np.abs(y).max())
    y = compress(y, -16, 2.6, attack=0.006, release=0.09, makeup=3)
    # the first click may be clipped by a few decibels: nobody hears that, and it buys weight for the body
    y = oversampled(lambda v: np.tanh(v), y / np.abs(y).max() * 2.1)
    return fade(limit(to_lufs(y, loud), -1.0, 0.05), 0.0006, 0.06)


sp = Sprite('field', 88)
for i in range(6):
    sp.add('big', collision(i, 0.62, 1.0, 0.95, 0.72, 0.34, 0.22))
for i in range(6):
    sp.add('hit', collision(i + 11, 0.36, 0.75, 0.9, 0.55, 0.22, loud=-18))
for i in range(7):
    x = add(np.zeros(n_of(0.17)), hp(repitch(cloth[i % 7], semis(-2 + i % 3)), 80), 0, 0.8); add(x, bp(repitch(thuds[i], semis(5)), 420, 0.8), 0, 0.9); add(x, hp(repitch(shells[(i * 3) % 8], semis(-3)), 700), 0, 0.42 + 0.06 * (i % 3)); add(x, helmet(R, 1.15, 0.08), n_of(0.004), 0.3)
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
