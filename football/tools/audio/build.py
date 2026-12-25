"""Builds every sound file and src/audio/bank.js. Run: python tools/audio/build.py [folder for WAV copies]"""
import json, os, subprocess, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', '..'); out = os.path.join(root, 'assets', 'audio'); os.makedirs(out, exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    wav = sys.argv[1] if len(sys.argv) > 1 else d
    jobs = [subprocess.Popen([sys.executable, os.path.join(here, f), d, *a], cwd=here) for f, a in (('build_field.py', [f'{wav}/field.wav']), ('build_crowd.py', [wav]), ('build_band.py', [f'{wav}/band.wav'])) if os.path.exists(os.path.join(here, f))]
    assert not any(j.wait() for j in jobs)
    bank = {}
    for f in sorted(os.listdir(d)):
        if f.endswith('.mp3'):
            n = f[:-4]; bank[n] = json.load(open(f'{d}/{n}.json')); open(f'{out}/{f}', 'wb').write(open(f'{d}/{f}', 'rb').read())
            if wav != d: open(f'{wav}/{n}.json', 'w').write(json.dumps(bank[n]))
with open(os.path.join(root, 'src', 'audio', 'bank.js'), 'w') as f:
    f.write('// Written by tools/audio/build.py. Where every sound sits in its file: name -> [[start, seconds], ...]. Every file starts with a\n// click at MARK seconds, so the player can correct for the silence each browser\'s decoder adds.\nexport const MARK = 0.06;\nexport const BANK = {\n')
    for n, m in bank.items(): f.write(f'  {n}: {{\n' + ''.join(f"    {k}: {json.dumps(v)},\n" for k, v in m.items()) + '  },\n')
    f.write('};\n')
print({f: os.path.getsize(f'{out}/{f}') for f in os.listdir(out)})
