"""Packs many short sounds into one MP3 and writes down where each one is.

MP3 decoders add a different few milliseconds of silence at the front (Safari and Chrome disagree), which would make every
hit late. So each file starts with a click at exactly MARK seconds; the player finds it and corrects all the times.
"""
import numpy as np
from dsp import *

MARK = 0.06
LEAD = 0.25


class Sprite:
    def __init__(self, name, kbps, rate=None):
        self.name, self.kbps, self.rate, self.parts, self.map, self.at = name, kbps, rate, [], {}, LEAD
        head = np.zeros(n_of(LEAD)); i = n_of(MARK)
        head[i:i + 6] = [0.9, -0.9, 0.9, -0.9, 0.5, -0.3]
        self.parts.append(head)

    def add(self, key, x, gap=0.05, loop=False, level=None):
        """loop: x is a seamless loop; its own end is put before it and its start after it, so the codec sees no edge."""
        x = mono(x)
        pad = n_of(0.08)
        if loop:
            body = np.concatenate([x[-pad:], x, x[:pad]])
            start = self.at + pad / SR
        else:
            body, start = x, self.at
        self.map.setdefault(key, []).append([round(start, 4), round(len(x) / SR, 4)])
        body = np.concatenate([body, np.zeros(n_of(gap))])
        self.parts.append(body)
        self.at += len(body) / SR

    def write(self, folder):
        x = np.concatenate(self.parts)
        encode_mp3(f'{folder}/{self.name}.mp3', x, self.kbps, self.rate)
        return x


def loop_of(x, seconds, fade_s=2.0):
    """A seamless loop: the end is cross-faded (equal power) into the start."""
    n, f = n_of(seconds), n_of(fade_s)
    assert len(x) >= n + f, (len(x) / SR, seconds + fade_s)
    y = x[:n].copy()
    w = np.linspace(0, np.pi / 2, f)
    y[:f] = x[:f] * np.sin(w) + x[n:n + f] * np.cos(w)
    return y


def onset(x, thresh=-24.0, back=0.002):
    """Index where a sound really begins."""
    m = np.abs(mono(x)); h = n_of(0.001)
    n = len(m) // h; e = m[:n * h].reshape(n, h).max(1)
    k = np.argmax(e >= e.max() * db(thresh))
    return max(0, int(k * h) - n_of(back))


def one(x, sr_from=None, start=0.0, end=None, tail=0.02, lead=0.0015, thresh=-24.0):
    """Cut a one-shot out of a longer recording and line its first sample up with the attack."""
    s = mono(x)[n_of(start):n_of(end) if end else None]
    s = s[onset(s, thresh):]
    return fade(s, lead, tail)
