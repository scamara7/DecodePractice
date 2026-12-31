"""The stands: three endless beds from quiet to deafening, and the noises a crowd makes about something. Writes beds.mp3 and crowd.mp3."""
import json, sys
import numpy as np
from dsp import *
from sources import clip
from sprite import Sprite, loop_of, one

R = rng(21)


def src(k):
    return mono(load(clip(k)))


def piece(k, a, b):
    return src(k)[n_of(a):n_of(b)]


def level(x, hop=0.4, amount=0.85):
    """Slow gain riding, so a loop has no loud corner that gives away its length."""
    h = n_of(hop); n = len(x) // h + 1; e = np.array([np.sqrt((x[max(0, i * h - h):i * h + h] ** 2).mean() + 1e-12) for i in range(n)])
    g = (np.exp(np.log(e).mean()) / e) ** amount
    return x * np.interp(np.arange(len(x)), np.arange(n) * h, g)


def dense(x, k=3, spread=0.8):
    """More people: the same recording again, elsewhere in time and a little higher or lower."""
    y = x.copy()
    for i in range(k):
        c = repitch(x, semis(R.uniform(-spread, spread))); s = int(R.uniform(0.2, 0.8) * len(c)); c = np.roll(c, s); c = np.pad(c, (0, max(0, len(x) - len(c))), mode='wrap')[:len(x)]
        y += c * 0.8
    return y


def tame(x, *bands):
    return eq(hp(x, 170), *bands)


sp = Sprite('beds', 64); S, F = 15.0, 2.5
quiet = level(tame(piece('612076', 34, 34 + S + F), ('hs', 5000, 0.7, 2))) / 1
quiet = quiet / np.std(quiet) + 0.9 * (lambda v: v / np.std(v))(level(tame(piece('424295', 2, 2 + S + F), ('ls', 250, 0.7, -6)))) + 0.5 * (lambda v: v / np.std(v))(level(tame(piece('112266', 0.5, 0.5 + S + F))))
sp.add('quiet', to_lufs(loop_of(quiet, S, F), -23), loop=True)
mid = level(tame(piece('612131', 6, 6 + S + F), ('hs', 4000, 0.7, 4))); mid2 = level(tame(piece('201203', 0, 14.4), ('peak', 760, 3, -5))); mid2 = np.pad(mid2, (0, n_of(S + F) - len(mid2)), mode='wrap')
mid = mid / np.std(mid) + 0.55 * mid2 / np.std(mid2)
sp.add('charged', to_lufs(loop_of(mid, S, F), -21), loop=True)
loud = level(tame(piece('328623', 51.2, 51.2 + S + F), ('peak', 700, 1.2, -2), ('hs', 3500, 0.7, 3)), 0.3); l2 = level(tame(piece('528799', 8, 8 + S + F), ('hs', 3000, 0.7, 5)), 0.3)
loud = loud / np.std(loud) + 0.8 * l2 / np.std(l2)
sp.add('roar', to_lufs(limit(loop_of(loud / np.abs(loud).max() * 0.9, S, F), -3), -19), loop=True)
beds = sp

sp = Sprite('crowd', 64)
def say(key, x, a=0.03, b=0.6, lufs_=-18):
    sp.add(key, limit(to_lufs(fade(x, a, b), lufs_), -1.5))
hi = ('hs', 3500, 0.7, 3)
# cheers, biggest first. Real eruptions: the attack is the crowd's own
c1 = tame(piece('494352', 5.45, 11.6), hi); c1b = tame(piece('528799', 3.75, 9.9), hi)
say('cheer', c1 / np.std(c1) + 0.8 * c1b / np.std(c1b), 0.05, 1.8, -15)
c2 = tame(piece('189821', 23.1, 28.2), ('ls', 300, 0.7, -5), hi); c2b = dense(tame(piece('612046', 0.05, 5.15), hi), 1); say('cheer', c2 / np.std(c2) + 0.6 * c2b / np.std(c2b), 0.05, 1.6, -16)
c3 = tame(piece('209991', 13.35, 17.2)); c3b = tame(piece('328623', 40.0, 43.85), hi); say('cheer', c3 / np.std(c3) * 0.6 + c3b / np.std(c3b), 0.08, 1.4, -17)
# a smaller hand for a good play
say('clap', dense(level(tame(piece('191914', 4.2, 8.4)), 0.25), 1), 0.2, 1.6, -19)
say('clap', dense(tame(piece('191911', 2, 6.0)), 1), 0.2, 1.6, -19)
# groans: the breath out of sixty thousand people
say('groan', dense(tame(piece('577098', 2.0, 5.2), ('hs', 3000, 0.7, 2)), 2, 0.6), 0.08, 1.2, -17)
say('groan', dense(tame(piece('577098', 11.1, 13.9), ('hs', 3000, 0.7, 2)), 1, 0.8), 0.06, 1.1, -17)
say('groan', dense(tame(piece('494362', 2.9, 5.7)), 2, 1.0), 0.1, 1.1, -17)
# the sharp breath and "ooh" after a big hit or a ball that almost was
say('ooh', dense(tame(piece('494361', 0.55, 2.5)), 2, 0.9), 0.06, 0.8, -17)
say('ooh', dense(tame(piece('494359', 5.0, 7.0)), 2, 1.2), 0.05, 0.9, -17)
say('ooh', dense(repitch(tame(piece('189822', 0.15, 2.2)), semis(-1)), 1, 0.8), 0.06, 0.9, -17)
# "OHHH!": the stands have seen a man hit hard. Small groups of men, laid over each other at slightly different moments and heights until they are a stadium, with the real gasp of one under them
OH = [('613179', 0.24, 2.0), ('619007', 0.30, 1.75), ('480785', 0.34, 1.65), ('528983', 0.22, 2.3), ('486216', 1.72, 3.3), ('486216', 6.72, 8.5), ('486216', 9.52, 11.4), ('486216', 13.78, 15.6)]
OH = [(lambda v: v / np.sqrt((v[:n_of(0.7)] ** 2).mean()))(tame(piece(*o), ('peak', 900, 0.8, 3), ('hs', 4200, 0.7, 2))) for o in OH]
def gasp(picks, seconds, copies, low, under, seed):
    q = rng(seed); y = np.zeros(n_of(seconds))
    for i in range(copies):
        v = repitch(OH[picks[i % len(picks)]], semis(low + q.uniform(-2.6, 2.4))); v = lp(v, q.uniform(2600, 7000)); add(y, fade(v, 0.012, 0.25), n_of(abs(q.normal(0, 0.045))), q.uniform(0.45, 1.0))
    u = tame(piece(*under), ('hs', 3000, 0.7, 3)); u = dense(u, 1, 0.7)[:len(y)]; y[:len(u)] += u / np.std(u) * np.std(y) * 0.75
    e = curve([(0, 0), (0.07, 1), (0.45, 1), (seconds, 0)], len(y)); return y * e ** 1.3
for j, (picks, low, under) in enumerate((((0, 4, 2, 6), -2.0, ('494361', 0.55, 2.5)), ((1, 5, 0, 3), -3.0, ('494359', 5.0, 7.0)), ((2, 6, 7, 1), -1.0, ('189822', 0.15, 2.2)), ((4, 7, 5, 0), -2.5, ('494361', 0.55, 2.5)))):
    say('ohh', gasp(picks, 1.7, 22, low, under, 60 + j), 0.02, 0.6, -14.5)
# boos
b1 = tame(piece('577098', 16.8, 21.8)); b2 = tame(piece('557189', 3, 8)); say('boo', b1 / np.std(b1) + 0.8 * b2 / np.std(b2), 0.7, 1.6, -18)

# "Defense!" and two beats: six rounds of a real high school crowd laid over each other, so a hundred voices become thousands
C = hp(src('11537'), 260, 2); per = 1.852
env = follow(bp(C, 520, 1.0), 0.02, 0.1); t0 = 0.0
rounds = [C[n_of(t0 + i * per):][:n_of(per)] for i in range(7)]; ref = rounds[1]
def align(a, r):
    ea, er = follow(bp(a, 900, 0.6), 0.01, 0.08), follow(bp(r, 900, 0.6), 0.01, 0.08); m = n_of(0.12); best = max(range(-m, m, 60), key=lambda s: float((np.roll(ea, s) * er).sum())); return np.roll(a, best)
rounds = [align(r, ref) for r in rounds]
def chant(seed):
    q = rng(seed); y = np.zeros(n_of(per + 0.4))
    for i in range(26):
        v = repitch(rounds[i % 7][:n_of(1.0)], semis(q.uniform(-2.6, 1.6))); v = fade(eq(v, ('peak', 460, 8, -9), ('peak', 230, 6, -9)), 0.05, 0.14); add(y, v, n_of(0.09 + q.normal(0, 0.028)), q.uniform(0.5, 1.0))
    y = eq(y, ('peak', 700, 0.8, 4), ('peak', 1800, 0.8, 3))
    y = y / np.abs(y).max() * 0.75
    for at in (1.12, 1.58):  # thousands of hands, never quite together
        for _ in range(150):
            add(y, bp(noise(q, 0.018, 0), q.uniform(900, 2600), 1.2) * np.exp(-np.arange(n_of(0.018)) / SR / 0.004), n_of(at + abs(q.normal(0, 0.022))), q.uniform(0.02, 0.075))
        add(y, modes(0.3, [64, 101, 150], [0.28, 0.2, 0.12], [1, 0.6, 0.3]), n_of(at), 0.35)
    return y
full = np.zeros(n_of(per * 3))
for i in range(3):
    c = chant(40 + i); e = n_of(i * per); k = min(len(c), len(full) - e); full[e:e + k] += c[:k]
    if len(c) > k: full[:len(c) - k] += c[k:]
sp.add('defense', limit(to_lufs(full, -17), -2), loop=True)
# whoops from the front rows
for k, a, b in (('161340', 0, 0.62), ('112285', 0.0, 1.6)):
    say('whoop', tame(piece(k, a, b)), 0.01, 0.2, -18)

if __name__ == '__main__':
    out = sys.argv[1]
    for s in (beds, sp):
        x = s.write(out); json.dump(s.map, open(f'{out}/{s.name}.json', 'w')); print(s.name, round(len(x) / SR, 1), 's', {k: len(v) for k, v in s.map.items()})
        if len(sys.argv) > 2: sf.write(f'{sys.argv[2]}/{s.name}.wav', x, SR)
