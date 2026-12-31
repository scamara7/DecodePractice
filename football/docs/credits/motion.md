# Motion: outside data

`assets/anim/motion.bin` is written by `tools/motion/build.mjs`. The walk, the jog, the run and the fast run start from
motion capture and are cut into one clean symmetric cycle each, moved to the game's skeleton and reshaped (speed, lean,
foot contacts). The seven ways to get up from the grass are whole recordings, moved to the
game's skeleton with the path the man travels on them (`tools/motion/rises.mjs`). Everything else (sprint reshaping, backpedal, shuffle, chop steps, stances, all actions) is authored by
hand in `tools/motion/gaits.mjs` and `tools/motion/author/`.

| Used for | Source | Licence |
| --- | --- | --- |
| Walk | 100STYLE dataset, Ian Mason, clip `Neutral_FW` | CC BY 4.0 |
| Jog | CMU Graphics Lab Motion Capture Database, clips 02_03, 16_35, 16_36 | Free to use, also inside products that are sold; the data itself may not be resold |
| Run | CMU, clips 09_01, 09_02, 09_04 to 09_07, 09_09 to 09_11, 16_45, 16_46 | same |
| Fast run, base of the sprint | CMU, clips 102_05, 102_10, 104_48, 127_07, 127_08 | same |
| Getting up from the belly | CMU, clips 139_16, 139_17 (over the knees), 140_01 (crawling), 114_02 (from the side, heavy and tired men) | same |
| Getting up from the back | CMU, clips 140_09, 140_03 (over one knee), 113_08 (rolling over) | same |

Both were read from the glb conversions `codepawl/100style-glb` and `codepawl/cmu-mocap-glb` on Hugging Face.

Credit lines that must appear in the game's credits:

- "The 100STYLE Dataset", Ian Mason, https://www.ianxmason.com/100style/, CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changed: cut to one cycle, retargeted, reshaped.
- "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF
  EIA-0196217." Terms: https://mocap.cs.cmu.edu/faqs.php
