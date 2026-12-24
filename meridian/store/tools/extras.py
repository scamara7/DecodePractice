"""The small pictures and marks made from the big ones.
python3 extras.py <pictures folder> <brand page folder> <brand pictures folder> <Grenze.ttf> <Ysabeau.ttf> [codes, such as hd06 oh12]
With codes it makes only the thumbs and link cards of those pieces.
  k/<code>-<n>.webp  320x400 for the bag, orders and the desk      z/<code>.webp  close-ups      b/<name>.webp  tag, label, box, nave, window
  m/<code>-<n>-<side>.webp  800x1000 for the dial on the front page
  o/<code>.jpg       1200x630 for links people send each other     data/marks.json  the symbol and the wordmark at 48 half hours"""
import sys, os, json, re, shutil
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw, ImageFont
shop, page, brand, head, text = sys.argv[1:6]; only = sys.argv[6:]; HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); cat = json.load(open(HERE+'/data/catalog.json')); some = [p for p in cat['pieces'] if not only or p['code'] in only]
SKY = {'06': '#9db4c4', '12': '#dfe0db', '18': '#d0913f', '00': '#121316'}; INK = {'06': '#0e1a22', '12': '#14161a', '18': '#221405', '00': '#e6e8e3'}; BRASS = {'06': '#7d5f1c', '12': '#a9832f', '18': '#6b460c', '00': '#b08d3e'}
for d in 'kmzbo': os.makedirs(f'{shop}/{d}', exist_ok=True)

def thumb(a):
    p, n = a; im = Image.open(f"{shop}/i/{p['code']}-{n}-{p['side']}.webp").convert('RGBa').resize((320, 400), Image.LANCZOS).convert('RGBA'); im.save(f"{shop}/k/{p['code']}-{n}.webp", quality=80, method=6)
def mid(d):
    f = f"{d['code']}-{d['color']}-{d['side']}.webp"; Image.open(f'{shop}/i/{f}').convert('RGBa').resize((800, 1000), Image.LANCZOS).convert('RGBA').save(f'{shop}/m/{f}', quality=82, method=6)
def card(name, hour, shot, title, sub, size=104):
    im = Image.new('RGB', (1200, 630), SKY[hour]); d = ImageDraw.Draw(im); g = Image.open(shot).convert('RGBA').resize((576, 720), Image.LANCZOS)
    d.rectangle((872, 0, 875, 630), fill=BRASS[hour]); im.paste(g, (586, -45), g); f = ImageFont.truetype(head, size); lines, cur = [], ''
    for w in title.split():
        t = (cur+' '+w).strip()
        if d.textlength(t, font=f) > 540 and cur: lines.append(cur); cur = w
        else: cur = t
    lines.append(cur); y = 315-len(lines)*size*.47-24
    for l in lines: d.text((60, y), l, font=f, fill=INK[hour]); y += size*.94
    d.text((62, y+22), sub, font=ImageFont.truetype(text, 36), fill=INK[hour]); im.save(f'{shop}/o/{name}.jpg', quality=86, optimize=True, progressive=True)
with ThreadPoolExecutor(4) as ex:
    list(ex.map(thumb, [(p, n) for p in some for n in range(5)]))
    list(ex.map(mid, [d for d in cat['dial'] if not only or d['code'] in only]))
    G = {g['code']: g['name'] for g in cat['garments']}
    list(ex.map(lambda p: card(p['code'], p['hour'], f"{shop}/i/{p['code']}-{p['lead']}-{p['side']}.webp", p['name'], G[p['garment']]), some))
if only: print('thumbs and cards for', len(some), 'pieces'); sys.exit()
card('meridian', '12', f'{shop}/i/ot12-2-b.webp', 'Meridian', '52 pieces for four hours of the day', 150)
for p in cat['pieces']: shutil.copy(f"{page}/z/{p['code']}.webp", f"{shop}/z/{p['code']}.webp")
for n in ('tag', 'label', 'box', 'nave', 'window'): shutil.copy(f'{brand}/{n}.webp', f'{shop}/b/{n}.webp')
Image.open(HERE+'/../brand/label.png').convert('RGB').resize((324, 150), Image.LANCZOS).save(f'{shop}/b/neck.webp', quality=88)          # the woven neck label for the 3D view
t = open(page+'/index.html').read(); i = t.index('window.MERIDIAN=')+16; marks = json.JSONDecoder().raw_decode(t[i:])[0]['marks']; hours = json.load(open(page+'/wordmark-hours.json'))
short = lambda d: re.sub(r'-?\d+\.\d+', lambda m: f'{float(m[0]):.1f}'.rstrip('0').rstrip('.') or '0', d)
json.dump(dict(symbol=short(marks['symbol']), hours=[[short(d), g] for d, g in hours[::2]]), open(HERE+'/data/marks.json', 'w'), separators=(',', ':'))
print({d: (len(os.listdir(f'{shop}/{d}')), sum(os.path.getsize(f'{shop}/{d}/{f}') for f in os.listdir(f'{shop}/{d}'))//1024) for d in 'kzbo'}, os.path.getsize(HERE+'/data/marks.json')//1024, 'KB marks')
