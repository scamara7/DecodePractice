"""Signal processing kit shared by the audio asset scripts (numpy + scipy, 44.1 kHz float64).

Arrays are (n,) for mono and (n, 2) for stereo. Everything is deterministic: every random stream comes from a
seeded generator, so a rebuild gives the same files.
"""
import subprocess
import tempfile
import os
from fractions import Fraction

import numpy as np
import soundfile as sf
from scipy import signal

SR = 44100


def rng(seed):
    return np.random.default_rng(seed)


def db(x):
    return 10.0 ** (np.asarray(x) / 20.0)


def to_db(x):
    return 20.0 * np.log10(np.maximum(np.abs(x), 1e-12))


def n_of(seconds):
    return int(round(seconds * SR))


def time_axis(seconds):
    return np.arange(n_of(seconds)) / SR


# ---- files ----------------------------------------------------------------------------------------------------

def load(path, sr=SR):
    """Read any sound file as float64 (n, channels) at our rate."""
    x, r = sf.read(path, always_2d=True, dtype='float64')
    return resample_rate(x, r, sr)


def resample_rate(x, r, sr=SR):
    if r == sr:
        return x
    f = Fraction(int(sr), int(r)).limit_denominator(2000)
    return signal.resample_poly(x, f.numerator, f.denominator, axis=0)


def save_wav(path, x):
    sf.write(path, np.clip(x, -1, 1), SR, subtype='PCM_24')


def encode_mp3(path, x, kbps, rate=None):
    """LAME through ffmpeg. Joint stereo, reservoir on, no metadata. rate: fewer samples a second for speech."""
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'x.wav')
        save_wav(w, x)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-threads', '1', '-i', w, '-map_metadata', '-1', '-codec:a', 'libmp3lame', *(['-ar', str(rate)] if rate else []),
                        '-b:a', f'{kbps}k', '-compression_level', '0', '-id3v2_version', '0', path], check=True)


# ---- channels -------------------------------------------------------------------------------------------------

def mono(x):
    return x if x.ndim == 1 else x.mean(axis=1)


def stereo(x):
    return x if x.ndim == 2 and x.shape[1] == 2 else np.column_stack([mono(x), mono(x)])


def pan(x, p):
    """Constant-power pan of a mono signal, p = -1 left .. 1 right."""
    a = (p + 1) * np.pi / 4
    return np.column_stack([mono(x) * np.cos(a), mono(x) * np.sin(a)]) * np.sqrt(2) * 0.7071 * 1.4142 / 1.4142


def width(x, w):
    """Mid/side width of a stereo signal: 0 mono, 1 unchanged, above 1 wider."""
    m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2 * w
    return np.column_stack([m + s, m - s])


def add(dst, x, at, gain=1.0):
    """Mix x into dst starting at a sample index, clipped to the destination."""
    i = int(round(at))
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(dst) - i)
    if n > 0:
        dst[i:i + n] += x[:n] * gain
    return dst


# ---- filters --------------------------------------------------------------------------------------------------

def _sos(kind, f, q=0.7071, gain=0.0):
    """RBJ biquads as one second-order section."""
    f = min(max(f, 5.0), SR * 0.49)
    w = 2 * np.pi * f / SR
    c, s = np.cos(w), np.sin(w)
    al = s / (2 * q)
    A = 10 ** (gain / 40)
    if kind == 'lp':
        b, a = [(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'hp':
        b, a = [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'bp':
        b, a = [al, 0, -al], [1 + al, -2 * c, 1 - al]
    elif kind == 'peak':
        b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'notch':
        b, a = [1, -2 * c, 1], [1 + al, -2 * c, 1 - al]
    else:
        r = 2 * np.sqrt(A) * al
        k = 1 if kind == 'ls' else -1
        b = [A * ((A + 1) - k * (A - 1) * c + r), 2 * k * A * ((A - 1) - k * (A + 1) * c), A * ((A + 1) - k * (A - 1) * c - r)]
        a = [(A + 1) + k * (A - 1) * c + r, -2 * k * ((A - 1) + k * (A + 1) * c), (A + 1) + k * (A - 1) * c - r]
    b, a = np.array(b) / a[0], np.array(a) / a[0]
    return np.concatenate([b, a])[None, :]


def filt(x, kind, f, q=0.7071, gain=0.0, order=1):
    s = _sos(kind, f, q, gain)
    for _ in range(order):
        x = signal.sosfilt(s, x, axis=0)
    return x


def lp(x, f, order=1, q=0.7071):
    return filt(x, 'lp', f, q, order=order)


def hp(x, f, order=1, q=0.7071):
    return filt(x, 'hp', f, q, order=order)


def bp(x, f, q=1.0, order=1):
    return filt(x, 'bp', f, q, order=order)


def eq(x, *bands):
    """eq(x, ('ls', 120, 0.7, -3), ('peak', 900, 1.2, 4), ...)"""
    for kind, f, q, g in bands:
        x = filt(x, kind, f, q, g)
    return x


def match_eq(x, freqs, gains_db, taps=2047):
    """Linear-phase filter through the given (frequency, dB) points, used to match a measured spectrum."""
    f = np.concatenate([[0], np.clip(freqs, 1, SR / 2 - 1), [SR / 2]])
    g = db(np.concatenate([[gains_db[0]], gains_db, [gains_db[-1]]]))
    h = signal.firwin2(taps, f, g, fs=SR)
    return convolve(x, h)[taps // 2:taps // 2 + len(x)]


def convolve(x, h):
    """FFT convolution, any mix of mono and stereo."""
    if x.ndim == 1 and h.ndim == 1:
        return signal.fftconvolve(x, h)
    x2, h2 = stereo(x), stereo(h)
    return np.column_stack([signal.fftconvolve(x2[:, c], h2[:, c]) for c in (0, 1)])


# ---- noise, envelopes, modes ----------------------------------------------------------------------------------

def noise(r, seconds, slope=0.0):
    """White noise tilted by slope dB per octave (-3 pink, -6 brown), unit RMS."""
    n = n_of(seconds)
    X = np.fft.rfft(r.standard_normal(n))
    f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 20.0)
    x = np.fft.irfft(X * (f / 1000.0) ** (slope / 6.0206), n)
    return x / (np.std(x) + 1e-12)


def adsr(seconds, a, d, s, r, curve=3.0):
    """Attack, exponential decay to the sustain level, release, over a fixed length."""
    n, na, nr = n_of(seconds), max(1, n_of(a)), max(1, n_of(r))
    e = s + (1 - s) * np.exp(-np.maximum(np.arange(n) - na, 0) / max(1.0, d * SR / curve))
    e[:na] *= np.linspace(0, 1, na, endpoint=False)[:n]
    k = min(nr, n)
    e[n - k:] *= np.linspace(1, 0, k) ** 1.5
    return e


def exp_env(seconds, attack, decay):
    """Sharp attack, exponential decay. decay is the time to fall 60 dB."""
    t = time_axis(seconds)
    return np.minimum(1.0, t / max(attack, 1e-5)) * np.exp(-6.9078 * np.maximum(0, t - attack) / decay)


def fade(x, a=0.002, b=0.01):
    x = x.copy()
    na, nb = min(n_of(a), len(x)), min(n_of(b), len(x))
    wa, wb = np.sin(np.linspace(0, np.pi / 2, na)) ** 2, np.cos(np.linspace(0, np.pi / 2, nb)) ** 2
    if x.ndim == 2:
        wa, wb = wa[:, None], wb[:, None]
    if na:
        x[:na] *= wa
    if nb:
        x[-nb:] *= wb
    return x


def modes(seconds, freqs, decays, amps, phases=None):
    """Struck object: a sum of decaying sinusoids. decays are 60 dB times."""
    t = time_axis(seconds)
    y = np.zeros(len(t))
    for i, (f, d, a) in enumerate(zip(freqs, decays, amps)):
        if f < SR * 0.45:
            y += a * np.sin(2 * np.pi * f * t + (phases[i] if phases is not None else 0.0)) * np.exp(-6.9078 * t / d)
    return y


def curve(points, n):
    """Piecewise-linear automation through (seconds, value) points."""
    t, v = zip(*points)
    return np.interp(np.arange(n) / SR, t, v)


def wander(r, seconds, hz, lo, hi):
    """Slow smooth random movement between lo and hi, about hz changes per second."""
    n = n_of(seconds)
    k = max(4, int(seconds * hz) + 3)
    p = r.random(k)
    t = np.linspace(0, k - 1, n)
    i = np.minimum(t.astype(int), k - 2)
    f = t - i
    f = f * f * (3 - 2 * f)
    return lo + (hi - lo) * (p[i] * (1 - f) + p[i + 1] * f)


# ---- pitch and time -------------------------------------------------------------------------------------------

def repitch(x, ratio):
    """Play faster (ratio > 1) or slower, band-limited, like a tape machine."""
    if abs(ratio - 1) < 1e-6:
        return x
    if ratio > 1:
        x = signal.sosfiltfilt(signal.butter(8, min(0.98, 0.95 / ratio), output='sos'), x, axis=0)
    up = signal.resample_poly(x, 4, 1, axis=0)
    t = np.arange(0, len(x) - 1, ratio) * 4
    i = np.minimum(t.astype(int), len(up) - 2)
    f = t - i
    if x.ndim == 2:
        f = f[:, None]
    return up[i] * (1 - f) + up[i + 1] * f


def semis(s):
    return 2.0 ** (s / 12.0)


# ---- dynamics and level ---------------------------------------------------------------------------------------

def follow(x, attack, release):
    """Peak envelope follower on a mono control signal, block-smoothed so it stays fast in numpy."""
    hop = 32
    n = -(-len(x) // hop)
    p = np.zeros(n)
    y = np.abs(x)
    y = np.pad(y, (0, n * hop - len(y))).reshape(n, hop).max(axis=1)
    ka, kr = np.exp(-hop / (attack * SR)), np.exp(-hop / (release * SR))
    e = 0.0
    for i in range(n):
        v = y[i]
        e = v + (e - v) * (ka if v > e else kr)
        p[i] = e
    return np.interp(np.arange(len(x)), np.arange(n) * hop + hop / 2, p)


def compress(x, thresh, ratio, attack=0.01, release=0.15, makeup=0.0, key=None, knee=6.0):
    k = mono(x if key is None else key)
    lvl = to_db(follow(k, attack, release))
    over = lvl - thresh
    g = np.where(over <= -knee / 2, 0.0, np.where(over >= knee / 2, over, (over + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1)
    g = db(g + makeup)
    return x * (g[:, None] if x.ndim == 2 else g)


def saturate(x, drive=1.0, bias=0.0):
    """Soft tape-like clipping, level compensated for small signals."""
    y = np.tanh(x * drive + bias) - np.tanh(bias)
    return y / drive / (1 - np.tanh(bias) ** 2)


def oversampled(fn, x, k=4):
    """Run a nonlinear process at k times the rate so its harmonics do not fold back."""
    return signal.resample_poly(fn(signal.resample_poly(x, k, 1, axis=0)), 1, k, axis=0)[:len(x)]


def limit(x, ceiling=-1.0, release=0.08, look=0.003):
    """Look-ahead peak limiter on a 4x oversampled envelope, so inter-sample peaks stay under the ceiling too."""
    c = db(ceiling)
    up = np.abs(signal.resample_poly(stereo(x), 4, 1, axis=0)).max(axis=1)
    pk = up[:len(up) // 4 * 4].reshape(-1, 4).max(axis=1)[:len(x)]
    pk = np.pad(pk, (0, len(x) - len(pk)))
    n = max(1, n_of(look))
    need = np.minimum(1.0, c / np.maximum(pk, 1e-9))
    # the smallest gain needed in the next few milliseconds, then a smooth ramp into it
    hold = np.lib.stride_tricks.sliding_window_view(np.pad(need, (n, n), constant_values=1.0), 2 * n + 1).min(axis=1)
    k = np.exp(-1 / (release * SR))
    rel = _release(hold, k)
    g = np.convolve(np.pad(rel, (n, n), mode='edge'), np.ones(2 * n + 1) / (2 * n + 1), mode='valid')
    g = np.minimum(g, hold if n < 2 else g)
    y = x * (g[:, None] if x.ndim == 2 else g)
    return np.clip(y, -c, c)


def _release(g, k):
    """Instant drop, exponential recovery."""
    out = np.empty_like(g)
    e = 1.0
    for i, v in enumerate(g):
        e = v if v < e else v + (e - v) * k
        out[i] = e
    return out


_KW = np.vstack([_sos('hs', 1500.0, 0.7071, 4.0), _sos('hp', 38.0, 0.5)])


def lufs_blocks(x, block=0.4, hop=0.1):
    """Momentary loudness (BS.1770 K-weighting, 400 ms blocks), in LUFS."""
    y = signal.sosfilt(_KW, stereo(x), axis=0)
    b, h = n_of(block), n_of(hop)
    if len(y) < b:
        y = np.pad(y, ((0, b - len(y)), (0, 0)))
    e = np.concatenate([[0], np.cumsum((y ** 2).sum(axis=1))])
    i = np.arange(0, len(y) - b + 1, h)
    return -0.691 + 10 * np.log10(np.maximum((e[i + b] - e[i]) / b, 1e-12))


def lufs(x):
    """Gated integrated loudness. A mono file is measured as it will be played, on both speakers."""
    L = lufs_blocks(x)
    P = 10 ** ((L + 0.691) / 10)
    k = L > -70
    if not k.any():
        return -120.0
    k &= L > -0.691 + 10 * np.log10(P[k].mean()) - 10
    return -0.691 + 10 * np.log10(P[k].mean())


def to_lufs(x, target):
    return x * db(target - lufs(x))


def to_peak(x, peak_db):
    return x * db(peak_db) / (np.abs(x).max() + 1e-12)


def peak_db(x):
    return float(to_db(np.abs(x).max()))


# ---- rooms ----------------------------------------------------------------------------------------------------

def make_ir(r, seconds, rt_low, rt_high, predelay=0.0, early=(), width_=1.0, density=1.0, bright=9000.0):
    """Stereo impulse response: discrete early echoes, then a diffuse tail whose highs die sooner.

    early is a list of (seconds, gain, pan -1..1, low-pass Hz).
    """
    n = n_of(seconds)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    bands = [(20, 250, rt_low), (250, 1000, (rt_low * 2 + rt_high) / 3), (1000, 4000, (rt_low + rt_high * 2) / 3), (4000, bright, rt_high)]
    for c in (0, 1):
        for lo, hi, rt in bands:
            w = r.standard_normal(n)
            if density < 1:
                w *= r.random(n) < density + (1 - density) * np.minimum(1, t / 0.4)
            sos = signal.butter(2, [lo, min(hi, SR * 0.45)], 'band', fs=SR, output='sos')
            out[:, c] += signal.sosfilt(sos, w) * np.exp(-6.9078 * t / rt)
    if width_ < 1:
        out = width(out, width_)
    if predelay > 0:
        k = n_of(predelay)
        out = np.vstack([np.zeros((k, 2)), out])[:n]
        out[k:k + n_of(0.03)] *= np.linspace(0, 1, n_of(0.03))[:, None]
    out /= np.sqrt((out ** 2).sum(axis=0)).max()
    for s, g, p, f in early:
        tap = np.zeros(n_of(0.02))
        tap[n_of(0.004)] = 1.0
        add(out, pan(lp(tap, f), p), n_of(s) - n_of(0.004), g)
    return out


def wet(x, ir, level):
    """Dry signal plus level (dB) of its reverb, with the tail kept."""
    x2 = stereo(x)
    y = convolve(x2, ir) * db(level)
    y[:len(x2)] += x2
    return y
