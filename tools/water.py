#!/usr/bin/env python3
"""Measure canal widths from the saved aerials and write data/water.json: {"w": {canal index: metres}, "extra": [[width, [x, z], ...]]}.
usage: python3 tools/water.py"""
import json, math, os, statistics
from PIL import Image
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../data/'); c = json.load(open(D + 'city.json')); C = {}
def tile(i, j):
    if (i, j) not in C:
        p = f'{D}aerial/{i}_{j}.jpg'; k = .9040
        C[i, j] = Image.open(p).convert('RGB').crop((0, int(1024*(1-k)/2), 1024, int(1024*(1+k)/2))).resize((1024, 1024)).load() if os.path.exists(p) else None
    return C[i, j]
def lum(x, z):
    i, j = math.floor(x/512), math.floor(z/512); t = tile(i, j)
    return None if t is None else sum(t[min(1023, int((x-i*512)*2)), min(1023, int((z-j*512)*2))])/3
def dec(a):
    o = []; x = y = 0
    for q in range(0, len(a), 2): x += a[q]; y += a[q+1]; o.append((x/10, y/10))
    return o
out = {}
for n, (w, l) in enumerate(c['canals']):
    P = dec(l); W = []; O = []
    for (ax, az), (bx, bz) in zip(P, P[1:]):
        L = math.hypot(bx-ax, bz-az)
        if L < 6: continue
        dx, dz = (bx-ax)/L, (bz-az)/L; s = 3
        while s < L:
            pr = [lum(ax+dx*s-dz*o*.5, az+dz*s+dx*o*.5) for o in range(-44, 45)]; s += 8
            if None in pr: continue
            pr = [sum(pr[max(0, q-2):q+3])/len(pr[max(0, q-2):q+3]) for q in range(89)]; dark = [v < 92 for v in pr]; m = min((abs(q-44), q) for q in range(89) if dark[q])[1] if any(dark[32:57]) else None
            if m is None: continue
            a = b = m
            while a > 0 and (dark[a-1] or (a > 2 and dark[a-2])): a -= 1
            while b < 88 and (dark[b+1] or (b < 86 and dark[b+2])): b += 1
            W.append((b-a+1)*.5); O.append((a+b-88)*.25)
    if len(W) >= 5 and statistics.median(W) > 3: out[n] = (round(statistics.median(W), 1), round(statistics.median(O), 1), len(W))
print(len(out), 'measured of', len(c['canals'])); print(sorted(out.values()))
json.dump({'w': {str(k): max(8, min(v[0], 40)) for k, v in out.items()}, 'extra': [[8, [-5234, 766], [-5232, 860], [-5229.5, 984]], [8.5, [-5225, 1004], [-5222, 1100], [-5216, 1284]]]}, open(D + 'water.json', 'w'), separators=(',', ':'))
