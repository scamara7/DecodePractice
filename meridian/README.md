# Meridian

Brand, clothing line and store for Meridian. Nothing in this folder is used by the robot code in the rest of this repository.

| Folder or file | What it is |
|---|---|
| `line-sheet.jpg` | All 20 pieces on one picture, with numbers, prices and dyes |
| `BRIEF.md` | The brand in one document: story, rules, palette, legal limits |
| `line/` | The line: one file with every name, price, text, size and color, and the scripts that make the pictures |
| `store/` | The store: shop, bag, checkout, stock and the back office. How to go live is in its README |
| `site/` | The brand page and the scripts that build it |
| `brand/logo/` | Final logos as SVG: symbol, wordmarks, seals, lockups |
| `world/` | The brand pictures: nave, watch, pendant, box, tag, hardware, stage, banner |
| `atelier/` | Drawing tools: lettering, engraving, thread, metal, ink, light |
| `garments/`, `designs/` | The first line, retired: 13 garments, 52 designs. The four camp shirts of today's line are drawn here |

Hours are `06` First Light, `12` High Noon, `18` Golden Hour and `00` Dead of Night.
Dyes are `66N` ink (graphite on hoodies and long sleeves), `23N` espresso, `0` oxblood, `23S` pine and `66S` black.

![All 20 pieces](line-sheet.jpg)

The pictures show designs, not sewn samples.

## Change a name, a price or a text

Everything about the line lives in `line/line.py`. Change it there, then:

```
python3 line/line.py                          checks it and writes store/data/catalog.json
cd store && npm run build                     the store
```

Once the store is live, prices and stock are changed in its back office.

## Build the brand page

```
python3 site/pack.py store/pictures <out>     pictures of the line
python3 site/build.py <out>                   the page
node site/sheet.js <out> <out>/img/line-sheet.jpg
```

The pictures are too large to store here. `line/README.md` says how to get them back or make them again.

## Print files for the camp shirts

The four camp shirts are drawn in code, so their artwork comes out at any size as see-through PNG files, in all five dyes:

```
mkdir -p line/photos && cd line/photos
python3 ../studio/shirts.py ../.. shirts 06 print 60       Pit Crew at 150 dpi (12 Gates, 18 A Dozen, 00 Nocturne)
```

That is 6240 x 5028 pixels a side, ten files in about five minutes, with 7 GB of memory. 118 instead of 60 is 300 dpi: four times the pixels, so plan for a machine with 32 GB. The 300 dpi size has not been tried yet. Before the first export, run `pip install -r requirements.txt` and put the fonts listed in `fonts.txt` in a folder called `fonts/`. They are all open source and free to use.
