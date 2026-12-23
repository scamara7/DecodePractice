import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from theories import T, lab
NAMES = dict(t1="Top scorer: back everyone priced 10 cents or more", t2="Top scorer: bet against everyone under 10 cents", t3="Top scorer: bet against every candidate",
    t4="Underdog's clear best player to be top scorer", t5="Overtime: yes, every game", t6="Overtime: no, every game", t7="Overtime: yes, only when the spread is 3 or less",
    t8a="Race to 10, 20 or 30 points: the favorite", t8b="Race to 10, 20 or 30 points: the underdog", t9a="Favorite to win by 1-5, and by 6-10", t9b="Blowout bands: either team to win by 16+ or 21+",
    t9c="Winning margin: bet against every band under 10 cents", t10="Winning margin band or spread ladder, whichever is cheaper",
    o1="Top scorer: back anyone priced 40 cents or more", o2="Winning margin: bet against bands at 20 cents or more", o3="Race to 30 points: the underdog")
OUT = [dict(name=NAMES[k], **{s: v for s, v in lab.score(b).items() if s != "cut"}) for k, b in T.items()]
if __name__ == "__main__": print(json.dumps(OUT))
