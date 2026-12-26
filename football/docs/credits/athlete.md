# Athletes: outside assets

| What | Source | Licence |
| --- | --- | --- |
| Body shape in `assets/models/athlete.bin` (skin of head, neck, arms and hands; the surfaces the clothing was built around) | MakeHuman base mesh, shape targets and default bone weights by the MakeHuman community, read from the data folder of MPFB 2.0.18 | CC0 1.0 (the MPFB program itself is GPL and is neither used nor shipped) |
| Brows, lids, lips and pores in `assets/models/face.webp` | Skin "skin_male_african_middleage" by mindfront, MakeHuman asset pack `skins02` | CC0 1.0 |
| Muscles, veins, knuckles and skin of arms and hands in `assets/models/arms.webp` | Skin "skin_male_african_middleage" (picture and relief) by mindfront, MakeHuman asset pack `skins02`; skin "middleage_caucasian_male" of the MakeHuman system assets | CC0 1.0 |
| Numerals on jerseys | `assets/look/fonts/numerals.woff2`, see `docs/credits/look.md` | SIL OFL 1.1 |
| Names on jerseys, second numeral style | `assets/ui/archivo.woff2` (Archivo) | SIL OFL 1.1, `assets/ui/OFL.txt` |

Everything else (helmet, face mask, visor, chin strap, shoulder pads, jersey, pants, belt, socks, cleats, towel, cap,
officials' and coaches' clothing, all patterns and materials) was made for this game by the scripts in `tools/model`.
The helmet and the shoes are original designs that copy no manufacturer.

Tools used to build the file, not shipped: Blender (bpy, GPL) for thinning meshes, NumPy, SciPy, scikit-image.
