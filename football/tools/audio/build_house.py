"""What the house sets off when its team comes out, scores or wins (src/render/stadium-fire.js draws it): its own horn, jets of flame,
rockets over the open end. And the interface: sticks, drums and the official's stripes. Writes house.mp3."""
import json, sys
import numpy as np
from dsp import *
from sources import clip
from sprite import Sprite, onset
from orchestra import Score, STICK, basses, chord, drum, line_up, tune
import orchestra

R = rng(41); BOWL = make_ir(rng(12), 2.4, 2.4, 0.9, predelay=0.03, early=((0.041, .4, -.7, 5200), (0.097, .34, .8, 4400), (0.173, .28, -.5, 3600), (0.262, .2, .5, 2900)), width_=1.0)


def piece(k, a, b): return mono(load(clip(k)))[n_of(a):n_of(b)]


def pipe(f0, seconds, seed):
    """One horn of the set: a steel plate that lets the air through once in every turn, so the wave is a narrow pulse. It comes up from below while the pressure builds, sags when the valve shuts, and its bell likes 400 to 1600 Hz."""
    q = rng(seed); t = time_axis(seconds); n = len(t); up, off = 1 - np.exp(-t / 0.045), np.clip((seconds - t) / 0.24, 0, 1); f = f0 * (1 - 0.05 * np.exp(-t / 0.06) - 0.045 * (1 - off) ** 1.5 + 0.0016 * np.sin(2 * np.pi * 5.3 * t + q.uniform(0, 6)) + wander(q, seconds, 9, -0.0016, 0.0016)[:n]); a = 2 * np.pi * np.cumsum(f) / SR; y = np.zeros(n)
    for k in range(1, int(5200 / f0) + 1): fk = k * f0; y += np.cos(k * a + q.uniform(0, 0.5)) * k ** -0.35 / (1 + (fk / 1500) ** 2.2) * (0.35 + 0.65 / (1 + (330 / fk) ** 2))
    y *= up * off ** 0.6; air = bp(noise(q, seconds, 0)[:n], 1700, 0.6) * up * off; return y / np.std(y) + 0.05 * air / np.std(air)


def horn():
    """Four of them on the roof of the scoreboard: F, C, F and A. They never start together."""
    y = np.zeros(n_of(3.9))
    for i, (f, g, at) in enumerate(((87.3, 1.0, 0.0), (130.8, 0.8, 0.018), (174.6, 0.62, 0.007), (220.6, 0.42, 0.03))): add(y, pipe(f, 2.15 - at, 50 + i), n_of(at), g)
    y = np.tanh(y / np.std(y) * 0.34) / 0.34; return fade(mono(wet(y, BOWL, -7))[:n_of(3.5)], 0.004, 0.9)


def jet(a, seed):
    """Gas under pressure, lit: a thump, half a second of roar, and it dies away upwards. The drawing burns for 1.2 s."""
    n = n_of(1.45); t = time_axis(1.45)[:n]; r = piece('572395', a, a + 1.5)[:n]; r = r / np.std(r); env = np.minimum(1, t / 0.035) * np.where(t < 0.46, 1, np.exp(-(t - 0.46) / 0.2)); bright, dark = hp(r, 900), lp(hp(r, 90), 1100)
    y = dark * env * 1.25 + bright * env * np.exp(-t / 0.34) * 0.8; q = rng(seed); low = lp(noise(q, 1.45, -2)[:n], 170, 2); low /= np.std(low); y += low * np.minimum(1, t / 0.03) * np.exp(-t / 0.24) * 1.5; y = np.tanh(y * 0.42) / 0.42; return fade(mono(wet(y, BOWL, -13))[:n_of(1.5)], 0.004, 0.4)


def shell(k, at, seed, crackle=0.0, tone=1.0):
    """A shell bursts a hundred and fifty metres away: the crack without its top, the thump behind it, the whole bowl answering, and sometimes the crackle of its stars."""
    q = rng(seed); x = piece(k, at - 0.05, at + 0.9); x = x[onset(x, -18):]; x = lp(x / np.abs(x).max(), 4200); y = np.zeros(n_of(1.9)); add(y, eq(repitch(x, tone), ('peak', 320, 0.7, 6)), 0, 1.0)
    t = time_axis(0.7); f = 44 + 62 * np.exp(-t / 0.05); add(y, np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.17) * 2) * 0.5, n_of(0.004), 0.42)
    if crackle: c = piece('588198', 1.36, 2.65); c = hp(c, 700) / np.abs(c).max(); add(y, fade(repitch(c, q.uniform(0.9, 1.12)), 0.08, 0.5), n_of(0.3), crackle)
    return fade(mono(wet(y, BOWL, -6.5))[:n_of(1.9)], 0.002, 0.7)


def sticks():
    """The clicks of the menus, played on the drums of the band: nothing that beeps. move, select, back."""
    rim = lambda up, g, d: fade(repitch(drum('rim', 0), semis(up))[:n_of(d)], 0.0005, d * 0.6) * g; tom = lambda n, up, g, d: fade(repitch(drum('tenor', n), semis(up))[:n_of(d)], 0.0008, d * 0.6) * g
    mv = hp(rim(7, 1, 0.05), 900); sel = add(add(np.zeros(n_of(0.2)), rim(1, 0.9, 0.11), 0), tom(0, 2, 0.9, 0.19), n_of(0.002)); bk = add(add(np.zeros(n_of(0.2)), lp(rim(-4, 0.5, 0.08), 2600), 0), tom(1, -5, 0.9, 0.19), n_of(0.002)); return mv, sel, bk


def go():
    """The big button: the whole line and the brass on one beat, and a cymbal."""
    orchestra.R = rng(17); sc = Score(112, 3, 0.4); sc.line('tpt', 'trumpet', [(0.25, 69, .22), (0.5, 74, 1.1)], 1, 3, spread=0.3); sc.line('tbn', 'trombone', [(0.5, m, 1.1) for m in (50, 57, 62)], 1, 1, p=-0.2); sc.line('tba', 'tuba', [(0.5, 38, 1.1)], 1, 2)
    line_up(sc, 'xXX-', gain=1.0); basses(sc, 'A-A-'); sc.put('cym', drum('crash', 0), 0.5, 0.7); y = sc.mix({'tpt': -2, 'tbn': -3, 'tba': -2, 'snare': 0, 'bass': 2, 'cym': -5}, BOWL, -11); return fade(mono(y)[:n_of(1.25)], 0.001, 0.55)


def stripes():
    """The wipe: cloth pulled across the glass (0.22 s), it is there with a blow, and away again."""
    q = rng(23); t = time_axis(0.62); n = len(t); sweep = np.where(t < 0.22, 500 * 9 ** (t / 0.22), 4500 * 0.12 ** ((t - 0.22) / 0.4)); x = noise(q, 0.62, 0)[:n]; y = np.zeros(n); h = n_of(0.01)
    for i in range(0, n, h): s = slice(max(0, i - h), min(n, i + 2 * h)); y[i:i + h] += bp(x[s], float(sweep[i]), 0.9)[i - s.start:i - s.start + h][:len(y[i:i + h])]
    y = lp(y, 9000) * np.interp(t, [0, 0.19, 0.22, 0.3, 0.62], [0.05, 1, 0.8, 0.42, 0]); y /= np.abs(y).max(); hit = piece('586841', 4.52, 4.9); hit = hit[onset(hit, -12):]; add(y, hit / np.abs(hit).max(), n_of(0.215), 0.75); add(y, fade(drum('bass')[:n_of(0.35)], 0.001, 0.25), n_of(0.215), 0.5); return fade(y, 0.004, 0.12)


if __name__ == '__main__':
    out = sys.argv[1]; s = Sprite('house', 40); put = lambda key, x, v: s.add(key, limit(to_lufs(x, v), -1.4))
    put('horn', horn(), -14)
    for i, a in enumerate((14.1, 16.0, 17.8)): put('jet', jet(a, 70 + i), -15)
    for i, (k, at, c, tone) in enumerate((('613673', 12.51, 0, 0.86), ('613672', 0.82, 0.32, 0.8), ('613673', 42.75, 0, 0.74), ('613673', 34.69, 0.4, 0.92))): put('shell', shell(k, at, 80 + i, c, tone), -15.5)
    for key, y, v in zip(('move', 'select', 'back'), sticks(), (-9, -5, -6)): s.add(key, limit(to_peak(y, v), -1.4), gap=0.03)
    s.add('start', limit(to_lufs(go(), -15), -1.4)); s.add('whoosh', limit(to_peak(stripes(), -4), -1.4))
    x = s.write(out); json.dump(s.map, open(f'{out}/house.json', 'w')); print('house', round(len(x) / SR, 1), 's', {k: len(v) for k, v in s.map.items()})
    if len(sys.argv) > 2: save_wav(sys.argv[2], x)
