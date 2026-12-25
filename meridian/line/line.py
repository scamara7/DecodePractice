"""The men's line: five kinds of garment, four hours each, five dyes. The single source for the store and the pictures.
python3 line.py        checks everything and writes ../store/data/catalog.json
Prices are starting points: the desk changes them later. Sizes are the garment laid flat, in centimeters: M is measured on the pattern, the others are graded from it."""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); AD = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
LATS = ['66N', '23N', '0', '23S', '66S']
HOURS = [('06', 'First Light', '6 AM'), ('12', 'High Noon', '12 PM'), ('18', 'Golden Hour', '6 PM'), ('00', 'Dead of Night', '12 AM')]
# the five dyes, north to south. The coldest one is ink for the fine knits and shirts, graphite for the heavy cloth.
INK, GRAPHITE, ESPRESSO, OXBLOOD, PINE, BLACK = '#141c2e', '#2f3236', '#33241b', '#3d1117', '#1f2a20', '#0f1012'
SILVER, GOLD, STEEL = '#d5d8da', '#c39a4a', '#7d8287'

# code: id, name, cloth (true for all four), fit, size M (chest flat, length, shoulder, sleeve), the first dye, how to wash it
KINDS = dict(
  pl=('knit-polo', 'Knit polo', 'Fine merino with silk, tight 14-gauge knit', 'Fitted, long sleeve. Close at the waist, room at the shoulders.', (50, 68, 44, 65), INK, 'Inside out, cold, wool cycle. Dry it flat.'),
  kn=('sweater', 'Sweater', 'Merino or mohair, mid-weight knit', 'Fitted. The hem sits at the belt and stays there.', (52, 67, 45, 66), INK, 'Inside out, cold, wool cycle. Dry it flat.'),
  ho=('hoodie', 'Hoodie', 'Dense double knit, 13.6 to 15 oz', 'Fitted through the body, with room for a shirt under it.', (55, 69, 47, 66), GRAPHITE, 'Inside out, cold, wool cycle. Dry it flat.'),
  ls=('long-sleeve', 'Long sleeve', 'Heavy cotton jersey, 8.3 oz', 'Fitted. Take one size up if you want it loose.', (50, 70, 44.5, 64.5), GRAPHITE, 'Inside out, cold, hang to dry. Never iron the silver.'),
  bu=('camp-shirt', 'Camp shirt', 'Heavy satin-back crepe, 6.5 oz', 'Open collar, short sleeve. Easy at the chest, straight to the hem.', (57, 72, 47, 23), INK, 'Inside out, cold, hang to dry. Iron low, from the inside.'))

# the cloth of one piece, where the line above only gives the range: first by piece, then by kind
CLOTH = dict(kn00='Brushed mohair and wool, mid-weight knit', kn='Merino wool, mid-weight knit', ho18='Merino and cotton double knit, 15 oz', ho='Dense double knit, 13.6 oz')

# code, slug, name, price in dollars, first color to show, first side to show
#   line, story, how it is made, where it sits, five color names from north to south, two accents for the swatch
P = [
 ('pl06', 'sunray', 'Sunray', 210, 4, 'f',
  'A watch dial you can wear. Sixty rays, and the light goes round when you move.',
  'Good dials are brushed from the middle outward, so a band of light swings around them when you turn your wrist. This one is knitted. Sixty rays fan out from a small silver pin on the chest, one for every minute, satin next to matte. Standing still it is a plain dark polo. Then somebody opens a door.',
  'Sixty rays in matte merino and glossy silk, fanned out on the machine. Short zip with a slim silver pull. The pin where they meet is polished silver plate.',
  'Front: the rays start at the pin, at the foot of the zip, and run to the shoulders, the sides and the hem. The sleeves are plain. Back: a single ray, from the silver eyelet to the hem.',
  ['Blued Steel', 'Tobacco Dial', 'Ruby Bearing', 'Patina', 'Black Dial'], SILVER, STEEL),
 ('pl12', 'two-hands', 'Two Hands', 220, 2, 'f',
  'The collar tells the time: a short point for the hours, a long one for the minutes.',
  'A collar has two points and so does a clock. One is short, the other is long, and both wear a polished tip cut like the hand of a watch. Buttoned up, it says half past six. Leave it open and it says twenty past eight, which is when the table is booked.',
  'Smooth Milano-stitch merino. Two tips in polished silver plate, 28 and 42 mm long, that come off before washing. Hidden buttons down to the chest.',
  'Front: the two tips and nothing else. Back: one fine raised line from the silver eyelet to the hem.',
  ['Night Train', 'Cigar Room', 'Dinner Red', 'Billiard Green', 'Half Past Six'], SILVER, SILVER),
 ('pl18', 'long-shadow', 'Long Shadow', 220, 3, 'f',
  'An argyle at six in the evening, when every diamond throws a long shadow.',
  'Argyle is a midday pattern. The diamonds stand up straight and nothing casts anything. We left this one outside until the sun was low. At the shoulders the diamonds are as wide as your palm. By the hem they have stretched to three times their height, and one thin gold line runs through them like the last light across a lawn.',
  'Every diamond is its own yarn, joined by hand in three shades that are nearly black. The gold line is stitched in last. Open collar, no buttons.',
  'Front, back and sleeves: the same grid, 3 in tall at the shoulders and 9 in at the hem.',
  ['Blue Hour', 'Long Drive', 'Red Sky', 'Eighteenth Green', 'Lights Out'], GOLD, STEEL),
 ('pl00', 'black-tie', 'Black Tie', 240, 4, 'f',
  'A dinner jacket you can pull over your head.',
  'The satin lapel, the satin buttons, and the satin stripe that usually runs down the trousers. We moved the stripe to the sleeves, because after midnight people look at what your hands are doing. It gets you past the door, and you can sleep in it on the flight home.',
  'Matte merino body. The shawl collar, the stripes and the buttons are heavy silk satin, and the stripe is set into the knit so it bends with your arm.',
  'Front: the satin collar runs down to the first of three buttons. Sleeves: a stripe 0.8 in wide from shoulder to cuff. Back: the satin ends at the nape, above the silver eyelet.',
  ['Midnight Blue', 'Cognac', 'Smoking Room', 'Casino Cloth', 'After Dinner'], '#3a3d42', '#6b6f75'),

 ('kn06', 'knurl', 'Knurl', 320, 0, 'f',
  'Knitted like the grip on a barbell: rough where you hold it, smooth where you don’t.',
  'Every bar in every gym wears the same pattern: small steel diamonds, cut so your hands cannot slip, with a smooth ring to show you where to hold. The sleeves of this sweater are knurled from the shoulder down and stop for two smooth rings. The body is plain. That part is up to you.',
  'Sleeves in a raised diamond stitch, steel-gray and black yarn twisted together, with two satin rings each. Body in compact merino. Crew neck, ribbed hem.',
  'Sleeves: diamonds a quarter inch wide, with rings above the elbow and near the wrist. Back: one smooth line from the silver eyelet to the hem.',
  ['Twenty Kilos', 'Leather Belt', 'Twenty-Five Kilos', 'Ten Kilos', 'Empty Bar'], STEEL, SILVER),
 ('kn12', 'vault', 'Vault', 340, 2, 'f',
  'A roof with a hole in it, where the sun comes in at noon.',
  'In 1655 an astronomer in Bologna opened a small hole in the roof of a basilica. On every clear day since, the sun has come through it and crossed a line in the floor at noon. This is that roof. The ribs climb from the hem, lean together over your chest and meet at one silver ring. The ring is the hole.',
  'Raised ribs as thick as a pencil, shaped on the machine so that every one of them reaches the neck. One ring in polished silver plate, sewn on by hand. Mock neck.',
  'Front: the ribs cross over the chest and the ring sits 4 in below the collar. Back: the same vault. The silver eyelet sits where the ribs meet, and the middle rib is the noon line.',
  ['Slate Roof', 'Old Pews', 'Stained Glass', 'Copper Dome', 'Candles Out'], SILVER, STEEL),
 ('kn18', 'gold-inside', 'Gold Inside', 320, 1, 'f',
  'Dark outside and gold inside, like a good watch.',
  'The best part of a watch is on the side nobody sees. Zipped up, this is a plain dark sweater with ribs as wide as the stripes polished into a movement. Pull the zip down and the collar falls open in old gold. Show it to whoever you like.',
  'Broad flat ribs in merino wool. The inside of the collar is knitted in old-gold yarn. Antique-gold zip with a long, slim pull.',
  'Front: an 8 in zip from the top of the collar. Back: a gold eyelet at the nape, the only one in the line that is not silver.',
  ['Deep Water', 'Whiskey Neat', 'Merlot', 'Bottle Green', 'Case Closed'], GOLD, GOLD),
 ('kn00', 'eclipse', 'Eclipse', 380, 4, 'f',
  'A black sun with a thin silver edge. You can look straight at this one.',
  'Every so often the sun goes out in the middle of the day and only its edge is left. Birds stop singing. Grown people cry in parking lots. We knitted that minute. The sweater is brushed mohair, soft and dull as a night sky. The disc is glossy silk, and one silver thread runs around it.',
  'The disc, 8 in across, is knitted in, smooth silk in a fuzzy ground, and the silver thread is laid around it by hand.',
  'Front: the disc sits in the center of the chest. Back: plain, with the silver eyelet at the nape and one glossy line to the hem.',
  ['Polar Night', 'Sun Dog', 'Blood Moon', 'Green Flash', 'Totality'], SILVER, '#202226'),

 ('ho06', 'half-lit', 'Half Lit', 360, 3, 'f',
  'One cloth, both ways up: satin where the sun is, matte where it isn’t.',
  'At any moment one half of the planet is lit and the other half isn’t, and in midsummer the edge between them leans by 23.4 degrees. So does this one. The cloth is satin on one face and matte on the other. We cut it once, from the shoulder to the hem, and turned one side over.',
  'Satin-faced double knit, the same cloth on both sides of the cut. One lapped seam through the body and the back. Satin hood and high neck, no ribs, no cord.',
  'Front: the cut starts at the left shoulder, crosses the chest and reaches the hem on the right. Back: the same slice, carried around, under the silver eyelet.',
  ['Civil Twilight', 'Dry Season', 'Red Sky at Morning', 'Wet Grass', 'Far Side'], '#8b9095', STEEL),
 ('ho12', 'twelve-bar', 'Twelve Bar', 560, 4, 'f',
  'Twelve silver bars, spaced like the marks on a noon line: tight at the throat, wide at the hem.',
  'On the church floors where noon used to be measured, the marks for summer sit close together and the marks for winter drift far apart. We took twelve of them and put them down the front. High summer is at your throat, midwinter is at the hem. Open as many as the weather asks for.',
  'Compact Milano knit with a flat ridge every 5 mm. Twelve bar snaps in polished silver plate, 1.7 in wide, on a covered placket. Stand collar with its own hood behind it, two welt pockets.',
  'Front: the gaps grow from 1 in at the collar to 5.2 in at the hem. Back: a fine silver chain runs from the eyelet to the hem in a groove of its own.',
  ['Blues in E', 'Upright Bass', 'Red Room', 'Back Room', 'Last Bar'], SILVER, SILVER),
 ('ho18', 'lost-cord', 'Lost Cord', 480, 0, 'f',
  'The drawcord is knitted in, so the wash can’t eat it.',
  'Every hoodie you ever loved lost its cord by spring. This one can’t. Two ropes as thick as your thumb come out of the hood, cross once at the throat and hang down the front, and all of it is part of the cloth. The ends are bound in gold thread, the way the ropes on a good boat are finished.',
  'Rope cables 1 in wide, the ends whipped with gold thread. Knitted-in pouch pocket, wide ribbed cuffs and hem.',
  'Front: one rope ends a little higher than the other, like a real cord. Back: a thin rope runs down the spine from the eyelet to a gold binding above the hem.',
  ['Deep Harbor', 'Teak', 'Port', 'Starboard', 'Night Watch'], GOLD, GOLD),
 ('ho00', 'exit-12', 'Exit 12', 460, 4, 'f',
  'The zip goes up the middle, then takes the exit.',
  'Nobody wants cold metal under the chin at midnight. So the zip runs up the center like a road with no one on it, and at the chest it takes the exit: one long curve to the side and up past your throat. From behind you can see the rest of the road. Five silver dashes, running home.',
  'Matte double knit, no ribs and no visible stitching. One continuous curved zip in polished metal, a three-panel hood, pockets hidden in the side seams, a card pocket on the left forearm.',
  'Front: the zip leaves the center at the chest and ends to the left of your throat. Back: five foil dashes down the center line, under the silver eyelet.',
  ['Cold Asphalt', 'Dirt Road', 'Brake Lights', 'Exit Sign', 'No Streetlights'], SILVER, SILVER),

 ('ls06', 'headlights', 'Headlights', 160, 4, 'f',
  'Black until a car sees you.',
  'Before six the street belongs to runners, bakers and people who have not been to bed yet. Thin lines of reflecting tape run from the neck, over the shoulders and down to the wrists. In daylight they are gray and polite. In headlights they switch on, and the driver sees a drawing of somebody running.',
  'Dense stretch jersey with flat seams. Reflecting tape a fifth of an inch wide, bonded along both shoulders and sleeves. Crew neck, thumb loops inside the cuffs.',
  'Front and sleeves: one line on each side, from the collar to the cuff. Back: the line goes on down the middle, under the silver eyelet.',
  ['Black Ice', 'Dirt Track', 'Heart Rate', 'Tree Line', 'Unlit Street'], SILVER, '#ffffff'),
 ('ls12', 'every-noon', 'Every Noon', 140, 4, 'b',
  '365 dots, one for where the sun stood at noon on every day of a year.',
  'Point a camera at the sky, leave it there, and take one picture every day at noon. After a year the sun has drawn a tall, thin figure of eight. Astronomers call it an analemma. It is the back of this shirt. All the dots are the same size, and one of them is polished silver. That is the longest day.',
  '364 dots in raised silver ink, each one placed by its date, and one polished stud. Heavy jersey, plain cuffs, straight hem.',
  'Back: 13 in tall, centered on the spine under the silver eyelet. Front: one dot on the chest, for today.',
  ['Blue Filter', 'Sepia', 'Darkroom', 'Night Vision', 'Long Exposure'], SILVER, SILVER),
 ('ls18', 'last-light', 'Last Light', 150, 2, 'f',
  'Black up to the horizon, and above it the last two minutes of a sunset.',
  'The sun is gone and the sky has not noticed yet. Everything under the line is dark. Just above it the color still burns, and it fades into night before it reaches your collar. The line runs around the chest and both arms at the same height. Stand still with your hands down and you have a horizon.',
  'Dyed twice by hand, once from the hem up and once from the collar down. The horizon is a single gold thread, matched from sleeve to body to sleeve.',
  'Front and back: the horizon sits 6 in below the collar. The silver eyelet at the nape is the first star.',
  ['Sunset at Eleven', 'Dust in the Air', 'Quick and Red', 'Burning Fields', 'Barely There'], GOLD, GOLD),
 ('ls00', 'night-snake', 'Night Snake', 180, 4, 'f',
  'It climbs up your arm and falls asleep on your shoulder.',
  'Snakes have no eyelids, so you can never tell whether one is asleep. This one winds around your left arm and lays its head on your collarbone some time after midnight. It is stitched in gunmetal thread, one scale at a time. The open eye is polished silver.',
  'Embroidery in gunmetal and black silk on dense cotton jersey, matched across the seam of the sleeve. One polished stud for the eye.',
  'Left sleeve: the snake climbs from the wrist to the shoulder. Front: the head rests on the left collarbone. Back: a plain line under the silver eyelet.',
  ['Blue Krait', 'Copperhead', 'Coral', 'Green Mamba', 'Black Racer'], STEEL, SILVER),

 ('bu06', 'pit-crew', 'Pit Crew', 260, 4, 'f',
  'A racing team sponsored entirely by things that waste your time.',
  'None of the sponsors is in a hurry: an airline called Late, a fuel company run by a snail, an oil brand called Tomorrow. Each logo was drawn from nothing and sewn on as its own patch. On the back the car is up on a jack with one wheel to go, and the note underneath says when we will get to you.',
  'Embroidered patches with a stitched edge on heavy crepe, and corded piping. The big names are chain-stitched by hand.',
  'Front: patches from 1.5 to 3 in and one name in chain stitch across the buttons. Back: chain stitch from shoulder to shoulder, plus a patch on each sleeve.',
  ['Cold Start', 'Oil Change', 'Red Mist', 'Barn Find', 'Night Stint'], '#c9f04a', '#f2f0e6'),
 ('bu12', 'gates', 'Gates', 260, 4, 'f',
  'A pair of wrought iron gates across the chest. They open when you unbutton the shirt.',
  'The placket is the gap between two forged leaves, hung at the side seams and clasped in the middle by one twelve-sided lock. The lock is a dial and its keyhole is both hands at noon, so undoing the shirt opens it exactly in half. From behind you look through the railings, down the garden, to where the light is.',
  'Printed full width on heavy crepe, cut and sewn so the two leaves meet at the buttons. Spear tips, bosses and the rim of the lock are printed over in metallic gold.',
  'Front: both leaves, from the shoulder to just above the hem, with the lock between the third and fourth buttons. Back: railings side to side and a garden path to a vanishing point.',
  ['First Frost', 'Rust', 'Red Door', 'Ivy', 'Locked Up'], '#8d9299', GOLD),
 ('bu18', 'a-dozen', 'A Dozen', 260, 4, 'b',
  'Twelve oysters on ice, told like a clock. The forks say two, because lunch runs long.',
  'On the front it is noon: twelve on ice, nothing touched, both forks straight up. On the back it is two o’clock. Twelve and one are empty shells, the third is about to go, and somebody has left a pearl on the plate. The lemon in the middle was cut to show twelve segments.',
  'Watercolor and gouache, printed full width with reactive inks on heavy crepe. Shell buttons.',
  'Back: one platter, 16.5 in across, centered below the collar. Front: a second platter over the left chest and sleeve, matched at the buttons, and a third cut by the right hip.',
  ['Ice Water', 'Brown Bread', 'Mignonette', 'Low Tide', 'Squid Ink'], '#a9c9de', '#d9a642'),
 ('bu00', 'nocturne', 'Nocturne', 260, 4, 'b',
  'An aloha shirt for people who are never up at sunset. The flower on it only opens after midnight.',
  'Every aloha shirt is set at sunset. This one is set at 3 a.m.: the taco stand is shut until noon, the pool light is still on, the moon has parked on the water tower, and a coyote has walked out in front of the only car on the road. The bloom is queen of the night, the flower that opens after dark and is finished by sunrise.',
  'Flat-color print in fourteen separations on heavy crepe, with crisp edges. Coconut-shell buttons.',
  'All over, front and back. The pattern runs unbroken across the buttons, and the sleeves are cut from the same lay.',
  ['Pool Light', 'Sodium Light', 'Red Eye', 'Palm Shade', 'Three in the Morning'], '#2f7564', '#f6ecd2'),
]
# the twelve on the dial of the front page, clockwise from six in the morning: piece and color
DIAL = [('ls06', 4), ('kn06', 0), ('ho06', 3), ('kn12', 2), ('ho12', 4), ('bu12', 4), ('pl18', 3), ('ho18', 0), ('ls18', 2), ('kn00', 4), ('ho00', 4), ('ls00', 4)]
# the four big doors of the front page, one for each hour: piece, color, picture (w: on a man, z: close up)
FOUR = [('ho06', 3, 'f'), ('kn12', 2, 'f'), ('kn18', 1, 'f'), ('kn00', 4, 'w')]
# the pieces there is a photo of on a man. Front, back and close-up exist for all of them
WORN = {'kn00'}
# what the sky of Last Light burns in, north to south: the shirt itself stays black
SKIES = ['#5a5d9a', '#b8742e', '#c0341d', '#a8842a', '#8e9296']

# where the measuring lines go on the front photo, 800 x 1000: neck, shoulder seam, armpit (x y each), hem (y), end of the sleeve (x y), top of the garment (y)
PLAN = dict(pl=[300, 138, 160, 208, 196, 463, 871, 37, 880, 103], kn=[306, 124, 158, 206, 198, 470, 848, 37, 884, 122], ho=[262, 188, 160, 246, 203, 498, 915, 36, 925, 47], ls=[306, 124, 158, 206, 196, 463, 852, 37, 882, 120], bu=[290, 108, 165, 160, 196, 500, 907, 41, 505, 81],
  pl00=[272, 158, 160, 214, 196, 477, 871, 36, 905, 107], kn12=[300, 155, 160, 212, 189, 492, 883, 34, 915, 114], kn18=[262, 188, 162, 248, 203, 498, 915, 36, 925, 104], ho12=[250, 178, 150, 212, 195, 476, 894, 30, 896, 51])

def chart(m):
    r = lambda v: round(v*2)/2; out = {}
    for i, k in enumerate(AD): d = i-2; big = max(0, d-1); out[k] = [r(m[0]+2.5*d+.5*big), r(m[1]+2*d), r(m[2]+1.4*d), r(m[3]+(1.2 if m[3] > 40 else .7)*d)]
    return dict(cols=['Chest, flat', 'Length', 'Shoulder', 'Sleeve'], rows=out)
def catalog():
    G, Q = [], []; low = {}
    for p in P: low[p[0][:2]] = min(low.get(p[0][:2], 9e9), p[3])
    for c, (i, name, cloth, fit, m, cold, care) in KINDS.items(): G.append(dict(code=c, id=i, name=name, fabric=cloth, fit=fit, care=care, sizes=AD, price=low[c]*100, chart=chart(m)))
    for code, slug, name, price, lead, side, line, story, made, sits, names, a, b in P:
        dyes = [KINDS[code[:2]][5], ESPRESSO, OXBLOOD, PINE, BLACK]
        if code == 'ls18': sw = [[s, GOLD] for s in SKIES]; dyes = [BLACK]*5
        else: sw = [[a, b]]*5
        Q.append(dict(code=code, garment=code[:2], hour=code[2:], slug=slug, name=name, price=price*100, line=line, story=story, cloth=CLOTH.get(code) or CLOTH.get(code[:2]) or KINDS[code[:2]][2], technique=made, print=sits, lead=lead, side=side, shots='fbwz' if code in WORN else 'fbz', plan=PLAN.get(code, PLAN[code[:2]]), colors=[dict(name=n, hex=h, swatch=s) for n, h, s in zip(names, dyes, sw)]))
    side = {q['code']: q['side'] for q in Q}
    return dict(hours=[dict(id=i, name=n, time=t) for i, n, t in HOURS], lats=LATS, garments=G, pieces=Q, dial=[dict(code=c, color=n, side=side[c]) for c, n in DIAL], four=[dict(code=c, color=n, side=v) for c, n, v in FOUR])
def check(c):
    q = c['pieces']; names = [k['name'] for p in q for k in p['colors']]; bad = []
    if len(q) != 20 or len({p['slug'] for p in q}) != 20 or len({p['name'] for p in q}) != 20: bad.append('20 different pieces')
    for n in {n for n in names if names.count(n) > 1}: bad.append('color name twice: '+n)
    for g in c['garments']:
        if sorted(p['hour'] for p in q if p['garment'] == g['code']) != ['00', '06', '12', '18']: bad.append(g['code']+' needs four hours')
    order = [h for h, _, _ in HOURS]; at = [order.index(d['code'][2:]) for d in c['dial']]
    if at != sorted(at) or len(c['dial']) != 12 or len({d['code'] for d in c['dial']}) != 12: bad.append('the dial')
    if [d['code'][2:] for d in c['four']] != order or any(d['side'] == 'w' and d['code'] not in WORN for d in c['four']): bad.append('the four doors')
    for p in q:
        for k in ('line', 'story', 'technique', 'print'):
            t = p[k]
            if re.search(r'—|--|\'|"|  ', t): bad.append(f"{p['code']} {k}: dash or straight quote")
            if not t.endswith('.'): bad.append(f"{p['code']} {k}: no full stop")
        if len(p['line']) > 104: bad.append(f"{p['code']} line has {len(p['line'])} letters")
    return bad
if __name__ == '__main__':
    c = catalog(); bad = check(c); print('\n'.join(bad) or 'all good', len(c['pieces']), 'pieces', sum(len(p['colors']) for p in c['pieces']), 'colors')
    if bad: sys.exit(1)
    j = lambda v: json.dumps(v, ensure_ascii=False); o = os.path.join(HERE, '../store/data/catalog.json')
    open(o, 'w').write('{\n"hours": '+j(c['hours'])+',\n"lats": '+j(LATS)+',\n"dial": '+j(c['dial'])+',\n"four": '+j(c['four'])+',\n"garments": [\n'+',\n'.join(j(x) for x in c['garments'])+'\n],\n"pieces": [\n'+',\n'.join(j(x) for x in c['pieces'])+'\n]\n}\n'); print(os.path.relpath(o), os.path.getsize(o)//1024, 'KB')
