"""Packs the spoken lines: assets/audio/say-*.mp3 and voice.json. argv: folder with the cut takes (report.json and one WAV per line), out folder, and
which of the files, if not all of them.
Every line is a small MP3 of its own, one behind the other in the file: the page keeps the files packed and decodes only what is said
next. voice.json: {file: {line: [first byte, bytes, seconds before the first sound, seconds]}}. The line called click tells the page how
much silence its decoder adds. 16 kHz, and less than that at the top: a headset in a loud stadium has nothing up there, and the few bits go
where the words are. The loudspeakers of the bowl end at 4.3 kHz anyway (src/audio/desk.js)."""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy import signal
from dsp import db, eq, hp, limit, compress
import dsp

SR = 24000; dsp.SR = SR; MARK, OUT = 0.06, 16000
# file: level of the voice while it speaks, kbit/s, top end in Hz. A stadium lies under all of it, so the talk between the plays can do with less
FILES = {'say-hot': (-15.0, 22, 6800), 'say-calm': (-17.5, 18, 6400), 'say-why': (-17.0, 18, 6200), 'say-house': (-16.0, 16, 4600)}


def level(x):
    """Level of the speech itself: the pauses do not count."""
    h = int(0.02 * SR); n = len(x) // h; e = (x[:n * h].reshape(n, h) ** 2).mean(1); return 10 * np.log10(e[e > e.max() * 10 ** -2.4].mean() + 1e-12)


def hush(x):
    """The room behind the words goes away between them: silence costs no bytes."""
    h = int(0.005 * SR); n = len(x) // h + 1; e = np.array([np.sqrt((x[max(0, i * h - h):i * h + h] ** 2).mean() + 1e-12) for i in range(n)]); g = np.clip((20 * np.log10(e / e.max()) + 46) / 14, 0, 1); g = np.array([g[max(0, i - 3):i + 8].max() for i in range(n)]); return x * np.interp(np.arange(len(x)), np.arange(n) * h, 0.08 + 0.92 * g)


def ready(x, file):
    """One line as it goes into the file: rumble off, evened out, the same loudness as its neighbours. A shout is driven a little, like a headset that is shouted into."""
    want = FILES[file][0]; x = hp(hush(x), 75, 2); x = x * db(-18 - level(x))
    if file == 'say-hot': x = compress(eq(x, ('peak', 2700, 0.8, 1.5)), -20, 2.5, 0.004, 0.09); x = np.tanh(x * 2.2) / 2.2
    else: x = compress(x, -20, 2.2, 0.006, 0.12)
    x = limit(x * db(want - level(x)), -1.5); return x


def frames(x, file, d):
    """The line as bare MP3 frames, without those that only hold the silence behind it."""
    a, b = f'{d}/a.wav', f'{d}/b.mp3'; y = signal.resample_poly(x, 2, 3); sf.write(a, np.clip(y, -1, 1), OUT, subtype='PCM_24')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', a, '-c:a', 'libmp3lame', '-write_xing', '0', '-id3v2_version', '0', '-abr', '1', '-b:a', f'{FILES[file][1]}k', '-cutoff', str(FILES[file][2]), b], check=True)
    data, at, need = open(b, 'rb').read(), 0, int(np.ceil((1105 + len(y)) / 576))
    for _ in range(need):
        if at + 4 > len(data): break
        h = data[at:at + 4]; assert h[0] == 255 and h[1] >> 1 == 0b1111001 and h[2] >> 2 & 3 == 2, h  # MPEG 2, layer 3, 16 kHz
        at += 72 * [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160][h[2] >> 4] * 1000 // OUT + (h[2] >> 1 & 1)
    return data[:at]


def best(folder):
    """{line: (wav, report)}: of several takes of a line the one whose words are clearest."""
    out = {}
    for take, clips in json.load(open(f'{folder}/report.json')).items():
        for i, c in enumerate(clips):
            key, w = c.get('key') or c['text'], f'{folder}/{take}_{i}.wav'
            if c.get('bad') or c['ok'] < 0.8 or not os.path.exists(w): continue
            s = c['ok'] * 2 + c['p'] + 0.0001 * (sum(map(ord, take)) % 97) + c.get('plus', 0)
            if key not in out or s > out[key][0]: out[key] = (s, w, c, take)
    return out


if __name__ == '__main__':
    folder, out = sys.argv[1:3]; got = best(folder); only = sys.argv[3:] or list(FILES); index = json.load(open(f'{out}/voice.json')) if sys.argv[3:] else {}
    with tempfile.TemporaryDirectory() as d:
        for file in only:
            m, parts, at = {}, [], 0
            def put(key, x):
                f = frames(x, file, d); parts.append(f); m[key] = [at, len(f)]; return len(f)
            if file == 'say-hot':
                c = np.zeros(int(0.2 * SR)); i = int(MARK * SR); c[i:i + 6] = [0.9, -0.9, 0.9, -0.9, 0.5, -0.3]; at += put('click', c); m['click'] += [0, 0.2]
            for key in sorted(got):
                s, w, c, take = got[key]
                if c['file'] != file: continue
                x, r = sf.read(w); assert r == SR; x = ready(x, file); pad = np.zeros(int(0.012 * SR)); n = len(x) / SR
                at += put(key, np.concatenate([pad, x])); m[key] += [0.012, round(n, 3)]
            if len(parts): index[file] = m; open(f'{out}/{file}.mp3', 'wb').write(b''.join(parts)); print(file, len(m), 'lines', round(sum(v[3] for v in m.values()), 1), 's', at, 'bytes', round(at * 8 / 1000 / max(1, sum(v[3] for v in m.values())), 1), 'kbit/s')
    json.dump(index, open(f'{out}/voice.json', 'w'), separators=(',', ':'), ensure_ascii=False); print('voice.json', os.path.getsize(f'{out}/voice.json'))
