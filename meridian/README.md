# Meridian

Brand, artwork and catalog for the Meridian clothing line. Nothing in this folder is used by the robot code in the rest of this repository.

| Folder or file | What it is |
|---|---|
| `line-sheet.jpg` | All 52 designs on one picture, with product numbers and colors |
| `BRIEF.md` | The brand in one document: story, rules, palette, type, legal limits |
| `brand/logo/` | Final logos as SVG: symbol, wordmarks, seals, lockups |
| `designs/CONCEPTS.md` | The idea behind each of the 52 designs |
| `designs/<garment>/<hour>/art.py` | The artwork itself, drawn in code, in five colorways |
| `atelier/` | The drawing tools the designs share: lettering, engraving, thread, metal, ink, light |
| `garments/` | The 13 garments: patterns, cloth simulation, photo setup |
| `world/` | The brand pictures: cathedral, watch, pendant, box, label, tag, hardware, stage, banner |
| `site/` | The catalog page and the scripts that build it |

Hours are `06` First Light, `12` High Noon, `18` Golden Hour and `00` Dead of Night.

![All 52 designs](line-sheet.jpg)

## Make a print-size file

Artwork is drawn in code, so it can be exported at any size as a transparent PNG. `--pp` is pixels per centimeter: 60 is about 150 dpi, 118 is 300 dpi (large files, needs 16 GB of memory).

```
python3 studio.py print oversized-tee/12 0 --pp 118
```

The last word is the colorway: `66N`, `23N`, `0`, `23S` or `66S`. Files land in the design's own `print/` folder.

Before the first export, run `pip install -r requirements.txt`, put the fonts listed in `fonts.txt` in a folder called `fonts/`, and run the command from inside this folder. A few pieces have parts modeled in 3D (`football-jersey/12`, `sweatshirt/12`, `oversized-hoodie/12` and the other folders with a `scene.py` or `scene3d.py`). Those need their 3D passes rendered once with Blender's Python module, using the script in the same folder.

The garment meshes, fonts and finished pictures are too large to store here. The fonts are all open source and free to use.
