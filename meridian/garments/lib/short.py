"""quick look: short drape for checking pose and pattern. python short.py <gid>"""
import sys; src=open(__file__.replace('short.py','tailor.py')).read()
src=src.replace("C.run(S, 45, damp=1.5, self_r=.75); C.run(S, 40, damp=5, self_r=.75)\n        if hood == 'down':","C.run(S, 6, damp=5, self_r=.75)\n        if hood == 'down':").replace("/drape.npz'","/drape_test.npz'").replace("/clay.png'","/clay_test.png'").replace("K = 16; h = g['hang']","K = 11; h = g['hang']").replace("C.run(S, 14, damp=3, self_r=.75);","C.run(S, 5, damp=3, self_r=.75);")
src=src.replace('C.run(S, 60, damp=1.5, self_r=.75); C.run(S, 40, damp=5, self_r=.75)','C.run(S, 26, damp=2.5, self_r=.75)')
ns={'__name__':'t','__file__':__file__.replace('short.py','tailor.py')}; exec(compile(src,'tailor_test','exec'),ns); ns['drape'](sys.argv[1]); ns['clay'](sys.argv[1],w=360,h=450)
