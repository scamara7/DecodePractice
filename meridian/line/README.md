# The line

Twenty pieces for men: five kinds of garment (knit polo, sweater, hoodie, long sleeve, camp shirt), each designed for four hours of the day, each in five dark dyes. `line.py` is the single source: names, prices, copy, colors, sizes, the twelve on the dial, the four doors of the front page, and where the measuring lines go.

```
python3 line.py        checks everything and writes ../store/data/catalog.json
```

The older folders `../garments` and `../designs` hold the first line (13 garments, 52 designs). It is retired. The four camp shirts come from it and got new, darker inks.

## Pictures

The pictures show designs, not sewn samples. They are too big for the repository. The store reads them from `../store/pictures`, one folder per use:

| folder | what | size |
| --- | --- | --- |
| `i` | front and back in five colors, cut out | 1200 × 1500 |
| `z` | close-up in five colors | 1200 × 1500 |
| `w` | on a man | 1200 × 1600 |
| `s` | all ten views of a piece on one sheet | 2200 × 1100 |
| `m` | the dial and the four doors | 800 × 1000 |
| `k` | thumbs | 320 × 400 |
| `b` | tag, label, box, nave, window light | |
| `o` | link cards | 1200 × 630 |

To get them back from the private preview of the store: `node ../store/tools/unpack.mjs <folder with the preview's files>`. That also puts the finished black photos (`done`) into `photos/`.

To make them again, from inside `photos/`:

```
python3 ../studio/make.py ../../store/pictures            i, m, k, s from the finished black photos
python3 ../studio/crops.py ../../store/pictures z         close-ups          (w, b, o work the same way)
python3 ../studio/shirts.py <first studio> shirts 06 photo     one camp shirt, front and back    (12, 18, 00; `close` for the close-ups)
python3 ../studio/shirts.py <first studio> shirts 06 print 60     its artwork for the factory, only the ink, 150 dpi (118 is 300 dpi and needs about 32 GB of memory)
```

`studio/` holds the whole route. Eleven black garments were made with an image model. Everything else is worked out of those eleven: plain bodies (`blank`, `blank2`), then one script per idea (`sleeves`, `knits`, `hood`, `goldin`, `rope`, `polo`, `backs`, `serpent`), then the dyes (`dye`), which change the cloth and leave metal, gold and light alone. `show`, `sheet5`, `zoom`, `peek`, `grid` and `measure` are for looking.
