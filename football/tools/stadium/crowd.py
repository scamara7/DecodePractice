"""
The people in the stands, photographed once. Forty invented fans are built from MakeHuman's CC0 bodies and clothes, take the
poses a crowd takes, and Cycles photographs each of them from four sides.

  python crowd.py shoot 0 40            each person into $CROWD_WORK/fan-NN.npz (Blender's python; a few minutes each)
  python crowd.py look 3 7              contact sheets of single people, to look at
Then pack.py puts them into assets/stadium/.
"""
import sys
import os
import time
import numpy as np
import human as H
import wear as Wr

VIEWS = (0, 42, 86, 180)
SLOTS = ('sitA', 'sitB', 'sitC', 'sitClapA', 'sitClapB', 'sitSad', 'standA', 'standB', 'clapA', 'clapB', 'upA', 'upB', 'sad', 'cheer')
PPM = 112                                                             # pixels per metre
STEP = 1.9                                                            # metres between two poses on the stage
TALL = 2.62

# ---- who ---------------------------------------------------------------------------------------------------------
BROWN, DARK, BLACK, BLOND, RED, GREY, WHITE = (.075, .042, .024), (.030, .018, .012), (.010, .009, .009), (.42, .27, .115), (.24, .075, .025), (.23, .22, .21), (.55, .54, .52)
C, A, E, L = (1, 0, 0), (0, 1, 0), (0, 0, 1), (.62, .14, .24)          # looks: European, African, East Asian, Latin mix
JEANS, NAVY, COAL, KHAKI = (.115, .165, .26), (.045, .065, .115), (.028, .029, .032), (.33, .25, .155)

# sex, age 0..1, looks, muscle, weight, height | hair, its colour, beard, hat | top, its paint, second layer, scarf | trousers | habit of hands
CAST = [
    dict(s='m', age=.52, r=C, m=.6, w=.55, h=.55, hair='short02', hc=BROWN, hat='cap', top='jersey', n='18', bot=JEANS, up='fists'),
    dict(s='m', age=.68, r=C, m=.5, w=.93, h=.5, hair='short04', hc=GREY, beard=('full', GREY), hat='cap', top='jersey', n='88', bot=JEANS, belly=.05, up='open'),
    dict(s='m', age=.58, r=A, m=.62, w=.6, h=.6, hair='short01', hc=BLACK, beard=('full', BLACK), hat='beanie', top='hoodie', paint='emblem', bot=COAL, up='open'),
    dict(s='f', age=.52, r=C, m=.45, w=.45, h=.5, hair='long01', hc=BLOND, top='jersey', n='11', bot=JEANS, up='open'),
    dict(s='m', age=.47, r=A, m=.6, w=.42, h=.62, hair='afro01', hc=BLACK, top='tee', paint='emblem', bot=NAVY, up='towel'),
    dict(s='m', age=.80, r=C, m=.4, w=.62, h=.45, hair='short04', hc=WHITE, top='jacket', bot=KHAKI, glasses=True, up='open'),
    dict(s='f', age=.56, r=A, m=.45, w=.6, h=.5, hair='afro01', hc=BLACK, top='hoodie', paint='plain', scarf='stripes', bot=JEANS, up='scarf'),
    dict(s='m', age=.55, r=E, m=.45, w=.5, h=.45, hair='short03', hc=BLACK, top='hoodie', paint='raglan', bot=COAL, up='fists', glasses=True),
    dict(s='f', age=.66, r=C, m=.4, w=.6, h=.45, hair='bob02', hc=BLOND, top='puffer', bot=JEANS, scarf='plain', up='open'),
    dict(s='m', age=.71, r=A, m=.55, w=.72, h=.55, hair='short01', hc=GREY, beard=('goatee', GREY), hat='cap', top='jersey', n='80', under=(.30, .30, .31), bot=COAL, up='fists'),
    dict(s='m', age=.60, r=L, m=.55, w=.66, h=.42, hair='short02', hc=DARK, beard=('goatee', DARK), hat='pom', top='puffer', bot=NAVY, up='open'),
    dict(s='f', age=.49, r=E, m=.4, w=.4, h=.4, hair='long01', hc=BLACK, hat='pom', top='hoodie', paint='emblem', bot=COAL, up='open'),
    dict(s='m', age=.57, r=C, m=.55, w=.6, h=.6, hair='short02', hc=RED, beard=('full', RED), hat='back', top='shirt', own='plaid', bot=JEANS, up='open', often=.6),
    dict(s='f', age=.60, r=L, m=.45, w=.55, h=.42, hair='ponytail01', hc=DARK, hat='cap', top='jersey', n='10', bot=JEANS, up='finger'),
    dict(s='m', age=.19, r=C, m=.5, w=.5, h=.5, hair='short03', hc=BLOND, hat='cap', top='jersey', n='1', bot=JEANS, up='open'),
    dict(s='m', age=.65, r=C, m=.5, w=.55, h=.55, hair=None, hc=BROWN, beard=('goatee', BROWN), top='tee', paint='plain', bot=KHAKI, up='fists'),
    dict(s='f', age=.80, r=C, m=.35, w=.62, h=.4, hair='bob02', hc=WHITE, top='jacket', scarf='stripes', bot=NAVY, glasses=True, up='open'),
    dict(s='m', age=.46, r=L, m=.5, w=.42, h=.5, hair='short03', hc=DARK, hat='back', top='hoodie', paint='block', bot=COAL, up='towel'),
    dict(s='f', age=.50, r=A, m=.45, w=.5, h=.5, hair='braid01', hc=BLACK, top='jersey', n='81', bot=NAVY, up='open'),
    dict(s='m', age=.50, r=C, m=.55, w=.5, h=.62, hair='bob01', hc=BLOND, top='tee', paint='stripes', bot=JEANS, up='open'),
    dict(s='m', age=.75, r=E, m=.4, w=.55, h=.4, hair='short04', hc=GREY, hat='cap', top='jacket', bot=COAL, up='fists'),
    dict(s='f', age=.54, r=C, m=.45, w=.5, h=.52, hair='ponytail01', hc=RED, top='tee', paint='emblem', bot=JEANS, up='finger'),
    dict(s='m', age=.63, r=C, m=.5, w=.8, h=.6, hair='short02', hc=DARK, beard=('stubble', DARK), top='hoodie', paint='emblem', bot=JEANS, belly=.03, up='open'),
    dict(s='m', age=.56, r=(.45, .3, .25), m=.45, w=.5, h=.48, hair='short03', hc=BLACK, beard=('full', BLACK), top='crew', paint='chest', bot=NAVY, up='scarf'),
    dict(s='f', age=.69, r=A, m=.45, w=.8, h=.45, hair='bob01', hc=BLACK, top='crew', paint='emblem', bot=COAL, up='open'),
    dict(s='m', age=.51, r=A, m=.75, w=.55, h=.65, hair='short01', hc=BLACK, top='jersey', n='8', bot=COAL, up='fists'),
    dict(s='f', age=.20, r=L, m=.5, w=.5, h=.5, hair='ponytail01', hc=DARK, top='hoodie', paint='plain', bot=JEANS, up='open'),
    dict(s='m', age=.84, r=A, m=.45, w=.55, h=.55, hair='short01', hc=WHITE, beard=('full', WHITE), hat='cap', top='crew', paint='chest', bot=KHAKI, up='open'),
    dict(s='m', age=.54, r=C, m=.5, w=.5, h=.52, hair='short03', hc=BROWN, beard=('stubble', BROWN), top='jersey', n='0', under=(.62, .61, .58), scarf='stripes', bot=JEANS, up='scarf'),
    dict(s='f', age=.47, r=C, m=.4, w=.42, h=.5, hair='braid01', hc=BROWN, hat='beanie', top='puffer', bot=JEANS, up='open'),
    dict(s='m', age=.60, r=C, m=.55, w=.7, h=.5, hair='short04', hc=BROWN, hat='cap', top='tee', paint='chest', bot=JEANS, sunglasses=True, up='towel'),
    dict(s='f', age=.62, r=E, m=.4, w=.5, h=.4, hair='bob01', hc=BLACK, top='jacket', bot=COAL, up='open'),
    dict(s='m', age=.66, r=C, m=.45, w=.66, h=.58, hair='short02', hc=GREY, top='crew', paint='zip', bot=KHAKI, up='open'),
    dict(s='f', age=.58, r=C, m=.45, w=.68, h=.48, hair='bob01', hc=BROWN, top='jersey', n='88', under=(.045, .046, .05), bot=JEANS, up='open'),
    dict(s='m', age=.49, r=C, m=.6, w=.45, h=.58, hair='short03', hc=BLOND, top='bare', bot=JEANS, up='fists', often=.12),
    dict(s='m', age=.24, r=A, m=.5, w=.45, h=.55, hair='short01', hc=BLACK, hat='beanie', top='hoodie', paint='emblem', bot=COAL, up='fists'),
    dict(s='f', age=.55, r=L, m=.45, w=.58, h=.44, hair='long01', hc=DARK, top='crew', paint='stripes', bot=COAL, up='towel'),
    dict(s='m', age=.72, r=L, m=.5, w=.78, h=.42, hair='short04', hc=GREY, beard=('goatee', GREY), hat='cap', top='jersey', n='10', bot=NAVY, belly=.04, up='open'),
    dict(s='f', age=.72, r=C, m=.4, w=.75, h=.46, hair='short04', hc=RED, top='hoodie', paint='chest', bot=JEANS, glasses=True, up='finger'),
    dict(s='m', age=.53, r=E, m=.5, w=.55, h=.52, hair='short03', hc=DARK, hat='cap', top='jersey', n='11', under=(.10, .10, .11), bot=COAL, up='open'),
]


# ---- how they sit, stand and shout ---------------------------------------------------------------------------------
def sit(r, q, lean=6., turn=0., knees=.15, z=-.16, **k):
    y = .455 + .088 * r.J['neck'][1] / 1.407
    fz = .24 + q.uniform(-.06, .09)
    leg = lambda: dict(to=(knees + q.uniform(-.03, .03), r.J['l-ankle'][1], fz + q.uniform(-.07, .07)), pole=(.12 + q.uniform(-.1, .15), .5, 1), toe=(q.uniform(.1, .4), 0, 1))
    P = dict(hips=(0, y, z), hipsR=(-10, turn * .25, 0), chest=(lean + 10, turn * .75, q.uniform(-3, 3)), legL=leg(), legR=leg())
    P.update(k)
    return P


def stand(r, q, lean=3., turn=0., bend=.012, z=-.02, **k):
    w = q.uniform(-.03, .03)
    P = dict(hips=(w, r.J['pelvis'][1] - bend, z), hipsR=(lean * .25, turn * .3, w * 60), chest=(lean, turn * .7, -w * 70),
             legL=dict(to=(.11 + q.uniform(0, .05), r.J['l-ankle'][1], q.uniform(-.05, .06)), toe=(q.uniform(.15, .4), 0, 1)), legR=dict(to=(.11 + q.uniform(0, .05), r.J['l-ankle'][1], q.uniform(-.05, .06)), toe=(q.uniform(.15, .4), 0, 1)))
    P.update(k)
    return P


KNEE = lambda q: dict(on=('knee', (q.uniform(-.02, .02), .085, -.05 + q.uniform(-.05, .02))), pole=(1, -.2, -.35), curl=.35, hand=((-.25, -.35, 1), (0, -1, -.3)))
LAP = lambda q, up=.0: dict(on=('thigh', (-.07, .12 + up, .02)), pole=(1, -.3, -.4), curl=.45, hand=((-.8, -.1, .6), (-.2, -1, 0)))
HANG = lambda q: dict(to=(.10 + q.uniform(0, .04), -.52, .06 + q.uniform(-.04, .06)), pole=(.55, -.2, -1), curl=.45)
POCKET = lambda q: dict(to=(.05, -.43, .12), pole=(.8, -.1, -.9), curl=.5)
FOLD_L = dict(to=(-.24, -.25, .22), pole=(.85, -.6, .1), curl=.3, hand=((-1, .15, .1), (0, .1, -1)))
FOLD_R = dict(to=(-.20, -.21, .285), pole=(.85, -.6, .1), curl=.3, hand=((-1, .1, -.1), (0, .1, -1)))


def clap(q, gap, high=0., side=0.):
    k = dict(pole=(.8, -.75, -.15), curl=.06)
    f = (-.2, .8, .62)
    return dict(armL=dict(to=(-.165 + gap + side, -.14 + high, .34), hand=(f, (-1, 0, .1)), **k), armR=dict(to=(-.165 + gap - side, -.15 + high, .34), hand=(f, (-1, 0, .1)), **k))


def poses(p, r, q):
    """Slot name -> (pose, face, prop). Every person has habits of his own; q is his dice."""
    u = lambda a, b: q.uniform(a, b)
    face = lambda: (u(-22, 22), u(-6, 5))
    hd = lambda y=0., t=0.: (t + u(-5, 4), y + u(-14, 14), u(-6, 6))
    sits = dict(
        knees=lambda: (sit(r, q, u(6, 14), u(-10, 10), head=hd(), armL=KNEE(q), armR=KNEE(q)), 'calm', None),
        elbows=lambda: (sit(r, q, u(34, 42), u(-6, 6), head=hd(0, -30), armL=dict(on=('knee', (-.13, .12, .10)), pole=(1, -.6, -.2), curl=.7, hand=((-.7, .1, .6), (-.4, -.4, 0))), armR=dict(on=('knee', (-.12, .10, .13)), pole=(1, -.6, -.2), curl=.7, hand=((-.7, .1, .6), (-.4, -.4, 0)))), 'calm', None),
        folded=lambda: (sit(r, q, u(-4, 4), u(-10, 10), head=hd(), armL=FOLD_L, armR=FOLD_R), 'calm', None),
        talk=lambda: (sit(r, q, u(4, 10), u(18, 30) * (s := q.choice([-1, 1])), head=(0, 38 * s, 4 * s), armL=LAP(q) if s > 0 else dict(to=(.02, -.24, .33), pole=(.8, -.8, 0), curl=.25, hand=((.1, .6, .8), (-.6, .5, .2))), armR=LAP(q) if s < 0 else dict(to=(.02, -.24, .33), pole=(.8, -.8, 0), curl=.25, hand=((.1, .6, .8), (-.6, .5, .2)))), 'talk', None),
        drink=lambda: (sit(r, q, u(0, 6), u(-6, 6), head=(-8, 0, 0), armL=LAP(q), armR=dict(on=('face', (.045, -.215, .15)), pole=(1, -.7, .1), curl=.75, hand=((-.75, .45, -.1), (-.2, .1, -1)))), 'calm', ('cup', 'R')),
        cup=lambda: (sit(r, q, u(4, 12), u(-14, 14), head=hd(), armL=KNEE(q), armR=dict(on=('knee', (-.05, .20, -.02)), pole=(1, -.4, -.2), curl=.75, hand=((-.6, .1, .8), (-1, 0, -.6)))), 'smile', ('cup', 'R')),
        eat=lambda: (sit(r, q, u(8, 14), u(-8, 8), head=(10, 0, 0), armL=dict(on=('thigh', (-.13, .20, .08)), pole=(1, -.3, -.2), curl=.5, hand=((-.9, .1, .5), (-.3, .7, -.4))), armR=dict(on=('face', (.02, -.11, .13)), pole=(1, -.6, .1), curl=.7, hand=((-.5, .6, -.5), (-.2, -.1, -1)))), 'talk', ('box', 'L')),
        phone=lambda: (sit(r, q, u(14, 20), 0, head=(26, u(-6, 6), 0), armL=dict(on=('thigh', (-.13, .24, .10)), pole=(1, -.4, -.2), curl=.7, hand=((-.6, .5, .5), (-.3, .6, -.7))), armR=dict(on=('thigh', (-.13, .22, .10)), pole=(1, -.4, -.2), curl=.7, hand=((-.6, .5, .5), (-.3, .6, -.7)))), 'calm', ('phone', 'mid')),
        chin=lambda: (sit(r, q, u(22, 28), u(-8, 8), head=(-12, 0, 6), armL=LAP(q), armR=dict(on=('face', (.01, -.17, .06)), pole=(.7, -1, .3), curl=.9, hand=((-.4, .9, .1), (-.2, 0, -1)))), 'calm', None),
        back=lambda: (sit(r, q, -6, u(-12, 12), head=hd(), armL=dict(to=(.24, -.26, .16), pole=(1, -.5, -.6), curl=.4), armR=LAP(q)), 'smile', None),
        point=lambda: (sit(r, q, u(8, 14), u(-14, 0), head=hd(), armL=LAP(q), armR=dict(to=(.10, .02, .50), pole=(.6, -1, 0), curl=[.7, .02, .9, .9, .9], hand=((.05, .08, 1), (-.3, -1, 0)))), 'talk', None),
    )
    stands = dict(
        hang=lambda: (stand(r, q, u(1, 5), u(-10, 10), head=hd(), armL=HANG(q), armR=HANG(q)), 'calm', None),
        folded=lambda: (stand(r, q, u(-2, 3), u(-8, 8), head=hd(), armL=FOLD_L, armR=FOLD_R), 'calm', None),
        pockets=lambda: (stand(r, q, u(1, 5), u(-8, 8), head=hd(), armL=POCKET(q), armR=POCKET(q)), 'smile', None),
        hips=lambda: (stand(r, q, u(0, 4), u(-8, 8), head=hd(), armL=dict(to=(.10, -.36, .03), pole=(1, .1, -.5), curl=.6, hand=((-.4, -.6, .6), (-1, 0, 0))), armR=dict(to=(.10, -.36, .03), pole=(1, .1, -.5), curl=.6, hand=((-.4, -.6, .6), (-1, 0, 0)))), 'calm', None),
        film=lambda: (stand(r, q, u(-2, 2), 0, head=(-4, 0, 0), armL=dict(on=('face', (.055, .0, .36)), pole=(.9, -.9, 0), curl=.6, hand=((-.5, .8, .1), (-.4, 0, -1))), armR=dict(on=('face', (.055, .0, .36)), pole=(.9, -.9, 0), curl=.6, hand=((-.5, .8, .1), (-.4, 0, -1)))), 'smile', ('film', 'mid')),
        cup=lambda: (stand(r, q, u(1, 5), u(-10, 10), head=hd(), armL=HANG(q), armR=dict(to=(-.02, -.22, .26), pole=(.9, -.8, -.2), curl=.75, hand=((-.75, .15, .6), (-.6, 0, -.8)))), 'smile', ('cup', 'R')),
        talk=lambda: (stand(r, q, 3, 20 * (s := q.choice([-1, 1])), head=(0, 42 * s, 3), armL=HANG(q), armR=dict(to=(-.02, -.20, .30), pole=(.9, -.8, -.2), curl=.3, hand=((0, .6, .8), (-.7, .4, .2)))), 'talk', None),
        shade=lambda: (stand(r, q, 2, u(-8, 8), head=(-4, 0, 0), armL=POCKET(q), armR=dict(on=('face', (.06, .06, .10)), pole=(1, .1, .2), curl=.1, hand=((-1, .1, .25), (0, -1, -.2)))), 'calm', None),
    )
    cheer = dict(
        fists=lambda k: (stand(r, q, -5, 0, bend=.03, head=(-12, u(-10, 10), 0), armL=dict(to=(.16 + .05 * k, .44 - .22 * k, .10), pole=(1, -.4, .3), curl=.95, hand=((0, 1, .1), (-.6, 0, 1))), armR=dict(to=(.18 - .03 * k, .30 + .16 * k, .12), pole=(1, -.4, .3), curl=.95, hand=((0, 1, .1), (-.6, 0, 1)))), 'shout', None),
        open=lambda k: (stand(r, q, -7, 0, bend=.02, head=(-14, u(-12, 12), 0), armL=dict(to=(.24 - .09 * k, .43 + .04 * k, .04), pole=(1, -.1, .1), curl=.12, spread=1, hand=((.25 - .2 * k, 1, 0), (0, 0, 1))), armR=dict(to=(.20 - .08 * k, .45 + .03 * k, .06), pole=(1, -.1, .1), curl=.12, spread=1, hand=((.25 - .2 * k, 1, 0), (0, 0, 1)))), 'shout', None),
        towel=lambda k: (stand(r, q, -4, 0, bend=.02, head=(-8, u(-10, 10), 0), armL=dict(to=(.20, .10 + .2 * k, .24), pole=(1, -.6, .2), curl=.9, hand=((0, 1, .2), (-.5, 0, 1))), armR=dict(to=(.16 - .22 * k, .46, .08), pole=(1, -.2, .1), curl=.95, hand=((-.2 + .5 * k, 1, .2), (0, 0, 1)))), 'shout', ('towel', k)),
        scarf=lambda k: (stand(r, q, -6, 0, bend=.02, head=(-10, 0, 0), armL=dict(to=(.18 + .02 * k, .40 + .05 * k, .08), pole=(1, -.2, .1), curl=.95, hand=((.1, 1, 0), (0, 0, 1))), armR=dict(to=(.18, .44 - .04 * k, .08), pole=(1, -.2, .1), curl=.95, hand=((.1, 1, 0), (0, 0, 1)))), 'grin', ('scarf', k)),
        finger=lambda k: (stand(r, q, -5, 0, bend=.02, head=(-10, u(-10, 10), 0), armL=dict(to=(.20, -.02 + .2 * k, .34), pole=(1, -.7, .1), curl=.95, hand=((0, 1, .2), (-.5, 0, 1))), armR=dict(to=(.12 - .10 * k, .44, .10), pole=(1, -.2, .1), curl=.9, hand=((.1 - .3 * k, 1, 0), (0, 0, 1)))), 'shout', ('finger', k)),
    )
    names = list(sits) if p['age'] > .3 else ['knees', 'eat', 'point', 'back', 'talk']
    s3 = [names[i] for i in q.permutation(len(names))[:3]]
    t2 = [list(stands)[i] for i in q.permutation(len(stands))[:2]]
    high, side = u(-.05, .16), u(-.03, .03)
    lean, hh = u(6, 12), hd()
    st = q.bit_generator.state

    def same(f):                                                      # both frames of one movement share their dice
        q.bit_generator.state = st
        return f()
    up = cheer[p['up']]
    sad_sit = [lambda: (sit(r, q, 30, 0, head=(26, 0, 0), armL=dict(on=('face', (.035, .02, .10)), pole=(.8, -1, .2), curl=.25, hand=((-.4, .9, -.1), (0, 0, -1))), armR=dict(on=('face', (.035, .02, .10)), pole=(.8, -1, .2), curl=.25, hand=((-.4, .9, -.1), (0, 0, -1)))), 'sad', None),
               lambda: (sit(r, q, 4, 0, head=(4, 0, 0), armL=dict(on=('face', (.09, .11, -.03)), pole=(1, .1, .1), curl=.35, hand=((-.8, .5, -.3), (-.4, -1, 0))), armR=dict(on=('face', (.09, .11, -.03)), pole=(1, .1, .1), curl=.35, hand=((-.8, .5, -.3), (-.4, -1, 0)))), 'sad', None)]
    sad_up = [lambda: (stand(r, q, 2, 0, head=(-2, 0, 0), armL=dict(on=('face', (.09, .11, -.03)), pole=(1, .1, .1), curl=.35, hand=((-.8, .5, -.3), (-.4, -1, 0))), armR=dict(on=('face', (.09, .11, -.03)), pole=(1, .1, .1), curl=.35, hand=((-.8, .5, -.3), (-.4, -1, 0)))), 'sad', None),
              lambda: (stand(r, q, 6, 0, head=(-4, u(-10, 10), 0), armL=dict(to=(.26, -.20, .30), pole=(.7, -1, -.3), curl=.15, spread=.8, hand=((.4, .2, 1), (-.2, 1, 0))), armR=dict(to=(.26, -.20, .30), pole=(.7, -1, -.3), curl=.15, spread=.8, hand=((.4, .2, 1), (-.2, 1, 0)))), 'shout', None)]
    loud = [lambda: (stand(r, q, 8, u(-8, 8), head=(-8, 0, 0), armL=dict(on=('face', (.055, -.09, .10)), pole=(1, -.6, .2), curl=.3, hand=((-.2, .6, .9), (-1, 0, 0))), armR=dict(on=('face', (.055, -.09, .10)), pole=(1, -.6, .2), curl=.3, hand=((-.2, .6, .9), (-1, 0, 0)))), 'shout', None),
            lambda: (stand(r, q, -2, -10, bend=.03, head=(-8, 6, 0), armL=dict(to=(.10, -.30, .20), pole=(.8, -.4, -.6), curl=.95), armR=dict(to=(.12, .46, .10), pole=(1, -.2, .2), curl=.95, hand=((0, 1, .1), (-.4, 0, 1)))), 'shout', None),
            lambda: (stand(r, q, 6, -12, head=(-2, 6, 0), armL=HANG(q), armR=dict(to=(.10, .06, .50), pole=(.6, -1, 0), curl=[.7, .02, .9, .9, .9], hand=((.05, .1, 1), (-.3, -1, 0)))), 'shout', None)]
    out = {}
    for n, k in zip(('sitA', 'sitB', 'sitC'), s3):
        out[n] = sits[k]()
    for n, g in (('sitClapA', .0), ('sitClapB', .085)):
        out[n] = same(lambda: (sit(r, q, lean, 0, head=hh, **clap(q, g, high * .5, side)), 'smile', None))
    out['sitSad'] = sad_sit[q.integers(2)]()
    for n, k in zip(('standA', 'standB'), t2):
        out[n] = stands[k]()
    for n, g in (('clapA', .0), ('clapB', .10)):
        out[n] = same(lambda: (stand(r, q, lean * .4, 0, head=hh, **clap(q, g, high, side)), 'grin', None))
    for n, k in (('upA', 0), ('upB', 1)):
        out[n] = same(lambda: up(k))
    out['sad'] = sad_up[q.integers(2)]()
    out['cheer'] = loud[q.integers(3)]()
    return out


# ---- paint on cloth ------------------------------------------------------------------------------------------------
SW, SH = 1536, 1024                                                   # a paint sheet: front, back and sleeves side by side


def digits(d, x, y, h, text):
    """Block numerals that read the same in a mirror: 0, 1 and 8. x, y: centre in sheet pixels, h: height in metres."""
    kx, ky = SW / 2, SH                                                # pixels per metre
    w, t = h * .62, h * .19
    x0 = x - (len(text) * w + (len(text) - 1) * h * .12) * kx / 2
    for c in text:
        cw = w if c != '1' else w * .5
        cx, a = x0 + w * kx / 2, .30 * t
        def slab(u0, v0, u1, v1, fill):
            c1 = .05 * h
            pts = [(u0 + c1, v0), (u1 - c1, v0), (u1, v0 + c1), (u1, v1 - c1), (u1 - c1, v1), (u0 + c1, v1), (u0, v1 - c1), (u0, v0 + c1)]
            d.polygon([(cx + px * kx, y + py * ky) for px, py in pts], fill=fill)
        G, R = (0, 255, 0), (255, 0, 0)
        if c == '1':
            slab(-t * .62, -h / 2, t * .62, h / 2, G); slab(-w * .42, h / 2 - t, w * .42, h / 2, G)
        else:
            slab(-w / 2, -h / 2, w / 2, h / 2, G)
            if c == '0':
                slab(-w / 2 + t, -h / 2 + t, w / 2 - t, h / 2 - t, R)
            else:
                m = t * .45
                slab(-w / 2 + t, -h / 2 + t, w / 2 - t, -m, R); slab(-w / 2 + t, m, w / 2 - t, h / 2 - t, R)
        x0 += (w + h * .12) * kx


def sheet(kind, n='', q=None):
    """Code picture of a top. Red takes the main dye, green the second one. Row 0 is 1.72 m above the floor on the average man."""
    from PIL import Image, ImageDraw
    im = Image.new('RGB', (SW, SH), (255, 0, 0))
    d = ImageDraw.Draw(im)
    G, R = (0, 255, 0), (255, 0, 0)
    F, B, S0 = SW / 6, SW / 2, SW * 2 / 3                              # middle of the front, of the back, start of the sleeves
    Y = lambda m: (1.72 - m) * SH                                      # height above the floor to a row
    T = lambda t: (1 - t) * SH                                         # along the arm to a row
    band = lambda a, b, c: d.rectangle([S0, T(b), SW, T(a)], fill=c)
    if kind == 'jersey':
        digits(d, F, Y(1.20), .22, n)
        digits(d, B, Y(1.17), .30, n)
        band(.255, .285, G); band(.31, .37, G); band(.395, .425, G)
        d.rectangle([B - .15 * SW / 2, Y(1.395), B + .15 * SW / 2, Y(1.355)], fill=G)
    elif kind == 'emblem':
        w = .085 * SW / 2; h = .085 * SH
        y = Y(1.21)
        d.ellipse([F - w * 1.25, y - h * 1.25, F + w * 1.25, y + h * 1.25], fill=G)
        d.polygon([(F, y - h), (F + w * .9, y - h * .3), (F + w * .55, y + h * .85), (F, y + h * .45), (F - w * .55, y + h * .85), (F - w * .9, y - h * .3)], fill=R)
        d.rectangle([B - .16 * SW / 2, Y(1.36), B + .16 * SW / 2, Y(1.31)], fill=G)
    elif kind == 'chest':
        for x in (F, B):
            for i, l in enumerate((.12, .16, .09)):
                d.rectangle([x - l * SW / 2, Y(1.27 - i * .062), x + l * SW / 2, Y(1.235 - i * .062)], fill=G)
    elif kind == 'raglan':
        d.rectangle([S0, 0, SW, SH], fill=G)
        digits(d, F, Y(1.20), .14, '8')
    elif kind == 'block':
        d.rectangle([0, 0, SW * 2 / 3, Y(1.24)], fill=G); band(0, .32, G)
        d.rectangle([0, Y(1.255), SW * 2 / 3, Y(1.215)], fill=(0, 0, 0))
    elif kind == 'stripes':
        for i in range(0, 12, 2):
            d.rectangle([0, Y(1.50 - i * .055), SW * 2 / 3, Y(1.445 - i * .055)], fill=G)
        for i in range(0, 12, 2):
            band(.08 * i, .08 * i + .08, G)
    elif kind == 'zip':
        d.rectangle([F - 4, 0, F + 4, Y(1.18)], fill=G); d.rectangle([0, 0, SW * 2 / 3, Y(1.44)], fill=G)
    elif kind == 'puffer':
        d.rectangle([F - 5, 0, F + 5, SH], fill=(0, 0, 0))
    a = np.asarray(im, np.float32)[::-1] / 255
    return a


def strands(path, color):
    """A hair picture in another colour: its light and dark kept, its own colour dropped."""
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGBA').resize((1024, 1024)), np.float32)[::-1] / 255
    l = (a[..., :3] ** 2.2) @ np.array([.3, .6, .1], np.float32)
    m = l[a[..., 3] > .5].mean()
    l = np.clip(l / m, .35, 2.1) ** .8
    return np.concatenate([np.clip(l[..., None] * np.array(color, np.float32), 0, 1) ** (1 / 2.2), a[..., 3:]], -1)


def plaid():
    from PIL import Image
    y, x = np.mgrid[0:SH, 0:SW]
    x, y = x / SW * 2, y / SH
    a = ((x % .11) < .055).astype(float) + ((y % .11) < .055)
    b = (np.abs((x % .11) - .0275) < .004) | (np.abs((y % .11) - .0275) < .004)
    c = np.array([.42, .045, .040]) * (1 - a[..., None] * .44) + b[..., None] * np.array([.30, .28, .20])
    return np.clip(c, 0, 1) ** (1 / 2.2)


# ---- a person: parts in rest position ------------------------------------------------------------------------------
SKIN = {(1, 0, 0): 'caucasian', (0, 1, 0): 'african', (0, 0, 1): 'asian'}


class Person:
    def __init__(self, k, spec=None):
        import studio as S
        self.p = p = spec or CAST[k]
        self.q = q = np.random.default_rng(1000 + k)
        sex = 'male' if p['s'] == 'm' else 'female'
        look = [(f'head/head-{q.choice(["oval", "round", "rectangular", "square"])}', q.uniform(.2, .7)), ('nose/nose-scale-vert-incr', q.uniform(0, .5)), (f'nose/nose-scale-horiz-{q.choice(["incr", "decr"])}', q.uniform(0, .5)),
                ('chin/chin-width-' + q.choice(['incr', 'decr']), q.uniform(0, .6)), ('cheek/{s}-cheek-volume-' + q.choice(['incr', 'decr']), q.uniform(0, .5))]
        look = [(n, w) for n, w in look if os.path.exists(os.path.join(H.mh.DATA, 'targets', n.replace('{s}', 'l') + '.target.gz'))]
        make = lambda: H.shape(sex, p['age'], p['r'], p['m'], p['w'], p['h'], .62, .45 + .3 * (p['w'] > .55), .6, look)
        h = make()
        self.rig = rig = H.Rig(h)
        g = np.array([0, rig.ground, 0])
        self.faces = {}
        race = SKIN.get(tuple(p['r']), 'caucasian')
        for e, kd, a in (('calm', None, 0), ('smile', 'smile', 1), ('grin', 'grin', 1), ('talk', 'talk', 1), ('shout', 'shout', 1), ('sad', 'sad', 1)):
            hh = make()
            if kd:
                H.expression(hh, kd, a, race)
            self.faces[e] = hh.verts() - g
        body = self.faces['calm']
        self.skull = sk = Wr.Skull(rig, body[:H.NB], H.SEGMENTS['head'][:H.NB])
        self.parts = []
        im = lambda *a: S.image(os.path.join(H.SYSTEM, *a))
        M = S.Mat
        # skin
        ages = 'young' if p['age'] < .62 else 'middleage' if p['age'] < .76 else 'old'
        tone = 'african' if p['r'][1] > .5 else 'asian' if p['r'][2] > .5 else 'caucasian'
        d = os.path.join(H.SYSTEM, 'skins', f'{ages}_{tone}_{sex}')
        f = next(x for x in sorted(os.listdir(d)) if x.endswith('.png'))
        lum = q.uniform(.92, 1.06)
        tint = (lum, lum * q.uniform(.95, 1.), lum * q.uniform(.9, 1.)) if p['r'] in (C, E) else (1.45, 1.40, 1.35) if p['r'] == A and q.random() < .6 else (1.15, 1.1, 1.05) if p['r'] == A else (.72, .62, .54)
        skin = M('skin', tint, S.image(os.path.join(d, f)), rough=.5, spec=.4)
        hide = np.zeros(len(h.v), bool)
        tops = {'jersey': 'male_casualsuit04', 'tee': 'male_casualsuit04', 'hoodie': 'male_casualsuit02', 'puffer': 'male_casualsuit02', 'crew': 'male_casualsuit02', 'jacket': 'male_casualsuit05', 'shirt': 'male_casualsuit03', 'bare': None}
        if sex == 'female' and p['top'] in ('jersey', 'tee'):
            tops['jersey'] = tops['tee'] = 'female_casualsuit01'
        suit = tops[p['top']]
        is_top = lambda x: x[:, 1].min() > .55 * rig.J['neck'][1] and x[:, 1].max() > .9 * rig.J['neck'][1]
        fold = .8
        # trousers and shoes for everybody
        j = Wr.garment_part(h, rig, 'male_casualsuit02', lambda x: x[:, 1].max() < .8 * rig.J['neck'][1])
        dj = os.path.join('clothes', 'male_casualsuit02', 'male_casualsuit02_')
        c = np.array(p['bot'])
        grey = c / np.array([.105, .165, .265]) if p['bot'] in (JEANS, NAVY) else None
        j['mat'] = M('jeans', tuple(grey) if grey is not None else tuple(c), im(dj + 'diffuse.png') if grey is not None else None, normal=S.image(os.path.join(H.SYSTEM, dj + 'normal.png'), False), ao=im(dj + 'ao.png'), folds=.3)
        self.parts.append(j)
        gs = H.garment('clothes', 'male_casualsuit02')
        if suit is None:
            legs = body[:, 1] < rig.J['pelvis'][1] + .02
            hide[gs.hide] = True
            hide &= legs
        else:
            hide[H.garment('clothes', suit).hide] = True
            if p.get('under') or p['top'] in ('hoodie', 'puffer', 'crew', 'jacket', 'shirt'):
                hide[gs.hide] = True
        shoe = f'shoes0{q.integers(1, 7)}'
        s = Wr.garment_part(h, rig, shoe, lambda x: True)
        s['mat'] = M('shoe', (1, 1, 1), im('clothes', shoe, next(x for x in os.listdir(os.path.join(H.SYSTEM, 'clothes', shoe)) if 'diffuse' in x)), rough=.6)
        hide[H.garment('clothes', shoe).hide] = True
        self.parts.append(s)
        chest = body[:H.NB]
        if p.get('under'):                                            # long sleeves under a jersey
            t = Wr.garment_part(h, rig, 'male_casualsuit02', is_top)
            t = Wr.pad(t, rig, .003, 0, .012, cuff=.93)
            t['crease'] = .007
            t['mat'] = M('under', p['under'], normal=S.image(os.path.join(H.SYSTEM, dj + 'normal.png'), False), folds=fold)
            self.parts.append(t)
        if suit:
            pre = os.path.join('clothes', suit, suit + '_')
            nrm = S.image(os.path.join(H.SYSTEM, pre + 'normal.png'), False)
            ao = im(pre + 'ao.png') if os.path.exists(os.path.join(H.SYSTEM, pre + 'ao.png')) else None
            t = Wr.garment_part(h, rig, suit, is_top)
            b = p.get('belly', 0)
            K = dict(jersey=dict(torso=.020, sleeve=.026, hem=.02, drop=.07), tee=dict(torso=.010, sleeve=.012, drop=.03), hoodie=dict(torso=.026, sleeve=.022, cuff=.93, hem=-.03, drop=.05), puffer=dict(torso=.042, sleeve=.034, cuff=.95, hem=-.02, drop=.05),
                     crew=dict(torso=.014, sleeve=.014, cuff=.94, hem=-.01, drop=.04), jacket=dict(torso=.010, sleeve=.010, drop=.02), shirt=dict(torso=.010, sleeve=.010, drop=.04))[p['top']]
            if p.get('under'):
                K['torso'] += .006
            Wr.planar(t, rig)
            Wr.pad(t, rig, belly=b, **K)
            kind = {'jersey': 'jersey', 'puffer': 'puffer', 'jacket': 'plain', 'shirt': 'plain'}.get(p['top'], p.get('paint', 'plain'))
            if p.get('own') == 'plaid':
                t['mat'] = M('plaid', (1, 1, 1), S.painted('plaid', plaid()), uv='uv2', normal=nrm, ao=ao, folds=fold)
            else:
                t['mat'] = M('top', (.05, .05, .055), paint=S.painted('paint', sheet(kind, p.get('n', ''), q), False), normal=nrm, ao=ao, folds=fold if p['top'] != 'puffer' else .25, quilt=np.pi / .075 if p['top'] == 'puffer' else 0, rough=.55 if p['top'] in ('puffer', 'jersey') else .85, spec=.35 if p['top'] == 'puffer' else .2)
            t['crease'] = dict(puffer=.004, jersey=.013, hoodie=.013, crew=.011, tee=.010).get(p['top'], .008)
            self.parts.append(t)
            chest = np.concatenate([chest[(body[:H.NB, 1] > rig.J['pelvis'][1])], t['v']])
            if p['top'] == 'jacket':                                  # the shirt under it has its own colour, the collar too
                pass
        hd = M('dye', code=(1, 0, 0), color=(0, 0, 0), folds=.3)
        tr = M('trim', code=(0, 1, 0), color=(0, 0, 0), folds=.3)
        if p['top'] == 'hoodie':
            self.parts.append(Wr.hood(rig, hd if p.get('paint') not in ('raglan', 'block') else tr))
            for x in (-.03, .03):
                y0 = rig.J['neck'][1] - .02
                z = lambda yy: max(chest[(np.abs(chest[:, 0] - x) < .03) & (np.abs(chest[:, 1] - yy) < .03)][:, 2], default=.1) + .006
                self.parts.append(Wr.tube([(x, yy, z(yy)) for yy in np.linspace(y0 - .02, y0 - .17, 6)], .0035, M('cord', (.6, .6, .58)), nu=6, seg='spine02'))
        if p['top'] == 'puffer':
            s = Wr.body_scale(rig)
            c = rig.J['neck'] + np.array([0, .035, .004]) * s
            a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
            self.parts.append(Wr.tube(c + np.stack([np.sin(a) * .082, -.012 * np.cos(a), np.cos(a) * .088], 1) * s, .026 * s, hd, closed=True, flat=1.7))
        if p.get('scarf'):
            code = np.zeros((8, 256, 3), np.float32)
            code[..., 1] = 1
            if p['scarf'] == 'stripes':
                st = (np.arange(256) // 16) % 2 == 0
                code[:, st] = (1, 0, 0)
            t = S.painted('scarf', code, False)
            for x in Wr.scarf(rig, chest, None, ends=p['top'] != 'puffer'):
                x['uv2'], x['fuv2'] = x['uv'], x['fuv']
                x['mat'] = M('scarf', (0, 0, 0), paint=t, folds=.5)
                self.parts.append(x)
        # body, face, eyes, brows
        keep = (h.groups == 'body') & ~hide[h.faces].all(1)
        if suit is None:                                               # painted to the skin
            w = sum(H.SEGMENTS[k][:H.NB] for k in ('hips', 'spine04', 'spine03', 'spine02', 'spine01', 'clavicleL', 'clavicleR', 'shoulder01L', 'shoulder01R'))
            chestf = keep & (w[np.minimum(h.faces, H.NB - 1)].mean(1) > .5) & (body[h.faces, 1].mean(1) < rig.J['neck'][1] + .02)
            t = dict(v=body, W=H.SEGMENTS, f=h.faces[chestf], uv=h.uv, fuv=h.fuv[chestf])
            Wr.planar(t, rig)
            t['mat'] = M('painted', (.5, .3, .2), paint=S.painted('paint', sheet('jersey', '8'), False), rough=.5, spec=.3)
            self.parts.append(t)
            keep &= ~chestf
        self.body = dict(f=h.faces[keep], uv=h.uv, fuv=h.fuv[keep], mat=skin)
        eye = H.garment('eyes', 'low-poly')
        v, W = eye.fit(h)
        iris = q.choice(['brown', 'brownlight', 'blue', 'green', 'grey']) if p['r'] == C else 'brown'
        f = os.path.join(H.SYSTEM, 'eyes', 'materials', f'{iris}_eye.png')
        self.parts.append(dict(v=v - g, W=W, f=eye.faces, uv=eye.uv, fuv=eye.fuv, mat=M('eye', (1, 1, 1), S.image(f if os.path.exists(f) else os.path.join(H.SYSTEM, 'eyes', 'materials', 'brown_eye.png')), rough=.1, spec=.5)))
        n = f'eyebrow0{q.integers(10, 13)}' if sex == 'female' else f'eyebrow00{q.integers(1, 10)}'
        bg = H.garment('eyebrows', n)
        v, W = bg.fit(h)
        self.parts.append(dict(v=v - g, W=W, f=bg.faces, uv=bg.uv, fuv=bg.fuv, brow=bg, mat=M('brow', tuple(np.array(p['hc']) * .8), im('eyebrows', n, n + '.png'), alpha=True)))
        # hair
        if p.get('hair'):
            hg = H.garment('hair', p['hair'])
            v, W = hg.fit(h)
            t = dict(v=v - g, W=W, f=hg.faces, uv=hg.uv, fuv=hg.fuv)
            if p.get('hat') in ('beanie', 'pom'):
                Wr.tuck(t, sk, 14, -16)
            elif p.get('hat'):
                Wr.tuck(t, sk, *((13, 6) if p['hat'] == 'back' else ()))
            if p['hair'] in ('long01', 'braid01', 'ponytail01'):
                Wr.lay(t, rig, {'tee': .012, 'jersey': .022, 'crew': .016, 'puffer': .05}.get(p['top'], .034))
            t['mat'] = M('hair', (1, 1, 1), S.painted('hair', strands(os.path.join(H.SYSTEM, 'hair', p['hair'], ('afro' if p['hair'] == 'afro01' else p['hair']) + '_diffuse.png'), p['hc'])), alpha=True, rough=.5, spec=.25)
            self.parts.append(t)
        if p.get('beard'):
            st, bc = p['beard']
            self.beard = (st, M('beard', bc, rough=.9, spec=.1, folds=.8))
        if p.get('hat') in ('cap', 'back'):
            self.parts += Wr.cap(sk, (hd, tr), p['hat'] == 'back')
        elif p.get('hat') in ('beanie', 'pom'):
            self.parts += Wr.beanie(sk, (hd, tr), p['hat'] == 'pom')
        if p.get('glasses') or p.get('sunglasses'):
            fz = body[:H.NB][(np.abs(body[:H.NB, 1] - rig.J['l-eye'][1]) < .012) & (np.abs(np.abs(body[:H.NB, 0]) - abs(rig.J['l-eye'][0])) < .012)][:, 2].max()
            m = M('glass', (.012, .012, .014) if p.get('sunglasses') else (.05, .045, .04), rough=.15, spec=.8)
            gl = Wr.glasses(sk, rig.J['l-eye'], rig.J['r-eye'], fz, m, 1.1 if p.get('sunglasses') else 1.)
            self.parts += gl if p.get('sunglasses') else gl[1:2] + gl[3:]
        self.M, self.S, self.h = M, S, h
        self.props = {}

    def prop(self, kind, *a):
        """Materials of things in hand are made once."""
        if kind not in self.props:
            self.props[kind] = self.M(kind, *a) if not isinstance(a[0], dict) else self.M(kind, **a[0])
        return self.props[kind]

    def put(self, P, face, prop, x, yaw):
        """Pose him and stand him on the stage."""
        S, rig = self.S, self.rig
        T = rig.solve(P)
        rest = self.faces[face]
        vb = H.skin(rest, H.SEGMENTS, T)
        out = [('body', vb, self.body)]
        for i, t in enumerate(self.parts):
            v = t['v']
            if 'brow' in t:                                           # brows ride on the face of the moment
                g = t['brow']
                v = v + (((rest - self.faces['calm'])[g.ref]) * g.w[..., None]).sum(1)
            v = H.skin(v, t['W'], T)
            if 'crease' in t:
                v = Wr.crease(v, t['f'], t['crease'], int(self.q.integers(1 << 30)))
            out.append((f'part{i}', v, t))
        if hasattr(self, 'beard'):
            st, m = self.beard
            t = Wr.beard(rig, rest, self.h.faces[self.h.groups == 'body'], H.SEGMENTS, {'full': .012, 'goatee': .010, 'stubble': .0015}[st], m, st)
            out.append(('beard', H.skin(t['v'], t['W'], T), t))
        for n, v, t in out:
            S.place(S.mesh(n, v, t['f'], t['uv'], t['fuv'], t['mat'], uv2=t.get('uv2'), fuv2=t.get('fuv2')), x, 0, 0, yaw)
        for v, f, uv, m, smooth in self.hold(prop, P) if prop else ():
            S.place(S.mesh('prop', v, f, uv, f, m, smooth, uv, f), x, 0, 0, yaw)

    def hold(self, prop, P):
        kind, how = prop
        w = self.rig.wrist
        z = np.zeros
        at = lambda s, a, b: w[s][0] + w[s][2] * a + w[s][3] * b       # along the fingers, out of the palm
        if kind == 'cup':
            c = at('R', .085, .045) + [0, .035, 0]
            v, f, uv = Wr.cylinder(c, (0, 1, .12), .031, .043, .135)
            col = [(.62, .60, .56), (.55, .03, .03), (.65, .45, .06)][int(self.q.integers(3))]
            return [(v, f, uv, self.prop('cup', col), True)]
        if kind == 'box':
            c = at('L', .09, .06) + [0, .05, 0]
            v, f = Wr.box(c, np.eye(3), (.11, .16, .09))
            tex = np.ones((4, 64, 3), np.float32) * .85
            tex[:, (np.arange(64) // 8) % 2 == 0] = (.75, .05, .05)
            uv = np.stack([(v[:, 0] - c[0]) * 5 + .5, (v[:, 1] - c[1]) * 5 + .5], 1)
            return [(v, f, uv, self.prop('box', dict(color=(1, 1, 1), tex=self.S.painted('box', tex))), False)] + [(b['v'], b['f'], b['uv'], self.prop('corn', (.80, .62, .25)), True) for b in [Wr.ball(c + [dx, .085, dz], .035, None) for dx in (-.03, .03) for dz in (-.02, .02)]]
        if kind in ('phone', 'film'):
            c = (at('L', .10, .02) + at('R', .10, .02)) / 2
            n = H.unit([0, .25 if kind == 'film' else .9, -1 if kind == 'film' else -.8])
            x = np.array([1., 0, 0])
            R = np.stack([x, np.cross(n, x), n], 1)
            size = (.155, .075, .009) if kind == 'film' else (.075, .155, .009)
            v, f = Wr.box(c, R, size)
            s, fs = Wr.box(c + n * .006, R, (size[0] * .94, size[1] * .92, .002))
            return [(v, f, z((8, 2)), self.prop('phone', (.02, .02, .022)), False), (s, fs, z((8, 2)), self.prop('screen', dict(color=(.55, .68, .9), emit=1.3)), False)]
        if kind == 'towel':
            a = at('R', .08, .02)
            side = np.array([1, .10, .25]) if how else np.array([-1, .25, .15])
            v, f, uv = Wr.ribbon(a, a + H.unit(side) * .62, .30, (0, -1, .1) if how else (.15, -1, 0), waves=.05, phase=how * 2.)
            v2 = v.copy(); t = uv[:, 0]
            v2[:, 1] = a[1] + (v[:, 1] - a[1]) * (.18 + .95 * t)
            return [(v2, f, uv, self.prop('towel', dict(color=(0, 0, 0), code=(0, 1, 0), folds=.7)), True)]
        if kind == 'scarf':
            a, b = at('L', .06, .02), at('R', .06, .02)
            d = H.unit(b - a)
            v, f, uv = Wr.ribbon(a - d * .20, b + d * .20, .17, (0, -1, .05), sag=.03, waves=.012, n=40, phase=how)
            code = np.zeros((8, 256, 3), np.float32)
            code[..., 0] = 1
            code[:, 20:40], code[:, 216:236], code[2:6, 80:176] = (0, 1, 0), (0, 1, 0), (0, 1, 0)
            return [(v, f, uv, self.prop('held', dict(color=(0, 0, 0), paint=self.S.painted('held', code, False), folds=.4)), True)]
        if kind == 'finger':
            v, f, uv = Wr.finger(at('R', .10, 0), w['R'][2], (0, 0, 1))
            return [(v, f, uv, self.prop('foam', dict(color=(0, 0, 0), code=(1, 0, 0), rough=.95)), True)]
        return []


# ---- the shooting --------------------------------------------------------------------------------------------------
def stadium_light(turn):
    """What a seat sees: lamps and sky above the field in front of it, a roof and the row behind, a lit field below. turn: how far the picture's subject is turned."""
    import studio as S
    el, az = S.directions()
    a = np.radians(az - turn)                                          # 0 = where the person looks
    front = .5 + .5 * np.cos(a)
    e = .13 + 1.75 * np.exp(-((el - 40) / 21) ** 2) * (.12 + .88 * front ** .8) + .55 * np.clip((el - 50) / 25, 0, 1) + .20 * (el < 0) * front
    S.world(e * .92)


def neighbours(x, yaw, up):
    """Whoever sits around him keeps light from him; the lens does not see them."""
    import studio as S
    m = S.Mat('shade', (.22, .19, .17))
    tops = 1.45 if up else 1.16
    for dx, dz, dy, w in ((-.66, -.05, 0, .2), (.66, -.05, 0, .2), (-.27, -.81, .32, .34), (.27, -.81, .32, .34), (-.27, .84, -.32, .34), (.27, .84, -.32, .34)):
        v, f = Wr.box((dx, dy + tops / 2, dz), np.eye(3), (w, tops, .22))
        S.place(S.mesh('n', v, f, mat=m, smooth=False), x, 0, 0, yaw, False)
    v, f = Wr.box((0, -.01, .0), np.eye(3), (2.2, .02, .8))
    S.place(S.mesh('floor', v, f, mat=S.Mat('floor', (.24, .23, .22)), smooth=False), x, 0, 0, yaw, False)


def shoot(k, threads=2, samples=22, views=VIEWS, slots=SLOTS, ppm=PPM):
    import studio as S
    S.reset(threads)
    t0 = time.time()
    P = Person(k)
    todo = poses(P.p, P.rig, P.q)
    out = {}
    for a in views:
        import bpy
        for ob in list(bpy.data.objects):
            if ob.name != '_cam':
                bpy.data.objects.remove(ob)
        for me in list(bpy.data.meshes):
            bpy.data.meshes.remove(me)
        yaw = np.radians(a)
        for i, s in enumerate(slots):
            pose, face, prop = todo[s]
            P.put(pose, face, prop, i * STEP, yaw)
            neighbours(i * STEP, yaw, not s.startswith('sit'))
        stadium_light(a)
        n = len(slots)
        S.camera((n - 1) * STEP / 2, TALL / 2 - .1, n * STEP, TALL)
        fine = ppm // 2 if a == 180 else ppm                          # few ever see a fan from behind
        w, h = int(round(n * STEP * fine)), int(round(TALL * fine))
        own, dye, nrm = S.shoot(w, h, samples, f'fan{k}')
        out[f'own{a}'], out[f'dye{a}'], out[f'nrm{a}'] = own.astype(np.float16), dye.astype(np.float16), nrm.astype(np.float16)
        print(f'person {k} view {a}: {time.time() - t0:.0f} s', flush=True)
    return out


def sheet_of(o, views, shirt=(.42, .05, .05), trim=(.8, .78, .7)):
    """A contact sheet of a shooting, dyed."""
    rows = []
    for a in views:
        own, dye = o[f'own{a}'].astype(float), o[f'dye{a}'].astype(float)
        c = own[..., :3] + dye[..., :1] * np.array(shirt) + dye[..., 1:] * np.array(trim) + (1 - own[..., 3:]) * .05
        rows.append(c)
    return (np.clip(np.concatenate(rows), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


if __name__ == '__main__':
    import studio as S
    how, ids = sys.argv[1], [int(x) for x in sys.argv[2:]]
    if how == 'shoot':
        for k in range(*ids[:2]):
            f = os.path.join(S.WORK, f'fan-{k:02d}.npz')
            if not os.path.exists(f):
                np.savez_compressed(f, **shoot(k))
    else:
        from PIL import Image
        for k in ids:
            views = (0, 42, 180) if how == 'look' else (42,)
            o = shoot(k, 2, 10, views, SLOTS, 80)
            Image.fromarray(sheet_of(o, views)).save(os.path.join(S.WORK, f'{how}-{k:02d}.png'))
