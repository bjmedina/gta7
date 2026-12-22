#!/usr/bin/env python3
"""Pack what the game streams into a few dozen files in data/pack: buildings (4 x 4 tiles), sharp aerials (2 x 2 chunks)
and the citywide aerial (8 x 8 chunks). Run after bake.py, aerial.py or coarse.py.   usage: tools/pack.py [b|s|c ...]   (default: all three)"""
import collections, concurrent.futures as cf, glob, json, math, os, sys
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../data/'); P = R + 'pack/'; os.makedirs(P, exist_ok=True)
do = sys.argv[1:] or ['b', 's', 'c']; idx = json.load(open(P + 'index.json')) if len(do) < 3 else {}
for k in do:
    idx[k] = []
    for f in glob.glob(f'{P}{k}_*'): os.remove(f)
G = collections.defaultdict(dict)
for f in glob.glob(R + 'b/*.json') if 'b' in do else []:
    k = os.path.basename(f)[:-5]; i, j = map(int, k.split('_')); G[i//4, j//4][k] = json.load(open(f))
for (i, j), g in sorted(G.items()): json.dump(g, open(f'{P}b_{i}_{j}.json', 'w'), separators=(',', ':'), ensure_ascii=False); idx['b'].append(f'{i}_{j}')
KX, KY = 111320*math.cos(math.radians((25.803+25.978)/2)), 110774
def group(pat, n, size, q, fix, name):
    if name not in do: return
    G = collections.defaultdict(list)
    for f in glob.glob(R + pat):
        k = os.path.basename(f)[:-4]; i, j = map(int, k.split('_')); G[i//n, j//n].append((i, j, f)); idx[name].append(k)
    def one(it):
        (I, J), l = it; m = Image.new('RGB', (size*n, size*n), (110, 118, 100))
        for i, j, f in l: m.paste(fix(Image.open(f).convert('RGB')).resize((size, size), Image.LANCZOS), ((i-I*n)*size, (j-J*n)*size))
        m.save(f'{P}{name}_{I}_{J}.jpg', quality=q, optimize=True)
    with cf.ThreadPoolExecutor(5) as ex: list(ex.map(one, sorted(G.items())))
def band(im): h = im.height*KX/KY; return im.crop((0, round((im.height-h)/2), im.width, round((im.height+h)/2)))  # the server pads the box to square degrees
group('aerial/*.jpg', 2, 1024, 72, band, 's')
group('coarse/*.jpg', 2, 1024, 70, lambda im: im, 'c')
for k in idx: idx[k].sort()
json.dump(idx, open(P + 'index.json', 'w'), separators=(',', ':'))
fs = glob.glob(P + '*'); print(len(fs), 'files', round(sum(map(os.path.getsize, fs))/1e6, 1), 'MB', {k: len(v) for k, v in idx.items()})
