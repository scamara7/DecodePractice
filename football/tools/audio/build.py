"""Builds the sound files and src/audio/bank.js. Run: python tools/audio/build.py [names of the files to build, all of them without] [--wav folder for WAV copies]"""
import json, os, re, subprocess, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', '..'); out = os.path.join(root, 'assets', 'audio'); os.makedirs(out, exist_ok=True)
JOBS = {'build_field.py': ['field'], 'build_crowd.py': ['beds', 'crowd'], 'build_band.py': ['theme', 'band'], 'build_house.py': ['house'], 'build_men.py': ['men']}
args = sys.argv[1:]; copy = args.pop(args.index('--wav') + 1) if '--wav' in args else None; only = [a for a in args if a != '--wav']
js = os.path.join(root, 'src', 'audio', 'bank.js'); bank = {m[1]: {k: json.loads(v) for k, v in re.findall(r'^    (\w+): (\[\[.*\]\]),$', m[2], re.M)} for m in re.finditer(r'^  (\w+): \{\n(.*?)^  \},$', open(js).read(), re.M | re.S)} if only and os.path.exists(js) else {}
with tempfile.TemporaryDirectory() as d:
    wav = copy or d
    for f, makes in JOBS.items():
        if os.path.exists(os.path.join(here, f)) and (not only or set(only) & set(makes)): subprocess.run([sys.executable, os.path.join(here, f), d, wav if f == 'build_crowd.py' else f'{wav}/{f[6:-3]}.wav'], cwd=here, check=True)
    for f in sorted(os.listdir(d)):
        if f.endswith('.mp3'):
            n = f[:-4]; bank[n] = json.load(open(f'{d}/{n}.json')); open(f'{out}/{f}', 'wb').write(open(f'{d}/{f}', 'rb').read())
            if wav != d: open(f'{wav}/{n}.json', 'w').write(json.dumps(bank[n]))
with open(js, 'w') as f:
    f.write('// Written by tools/audio/build.py. Where every sound sits in its file: name -> [[start, seconds], ...]. Every file starts with a\n// click at MARK seconds, so the player can correct for the silence each browser\'s decoder adds.\nexport const MARK = 0.06;\nexport const BANK = {\n')
    for n, m in sorted(bank.items()): f.write(f'  {n}: {{\n' + ''.join(f"    {k}: {json.dumps(v)},\n" for k, v in m.items()) + '  },\n')
    f.write('};\n')
    f.write(f"/** Are there recorded voices (voice.json and its files)? */\nexport const VOICES = {str(os.path.exists(out + '/voice.json')).lower()};\n")
print({f: os.path.getsize(f'{out}/{f}') for f in os.listdir(out)})
