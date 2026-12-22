#!/usr/bin/env python3
"""Save a medium-sharp aerial of the whole map (USGS imagery tiles, public domain), so the game needs no outside server.
usage: tools/coarse.py cachedir   -> data/coarse/I_J.jpg, each 4 x 4 chunks of 512 m at 256 px per chunk"""
import concurrent.futures as cf, io, json, math, os, sys, urllib.request
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); C = sys.argv[1]; os.makedirs(C, exist_ok=True); D = HERE + '/../data/coarse'; os.makedirs(D, exist_ok=True)
LAT0, LON0 = (25.803+25.978)/2, (-80.390-80.185)/2; KX, KY = 111320*math.cos(math.radians(LAT0)), 110774; Z, N, S = 16, 2**16, 256
mx = lambda lon: (lon+180)/360*N
my = lambda lat: (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*N
x0, z0, x1, z1 = (v/10 for v in json.load(open(HERE + '/../data/city.json'))['bounds'])
i0, i1, j0, j1 = math.floor(x0/512), math.floor((x1-1)/512), math.floor(z0/512), math.floor((z1-1)/512)
def tile(x, y):
    f = f'{C}/{x}_{y}.jpg'
    if not os.path.exists(f):
        for t in range(4):
            try:
                d = urllib.request.urlopen(f'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{Z}/{y}/{x}', timeout=40).read(); Image.open(io.BytesIO(d)).load(); open(f, 'wb').write(d); break
            except Exception: pass
        else: return 0
    return 1
X0, X1 = int(mx(LON0+i0*512/KX)), int(mx(LON0+(i1+1)*512/KX)); Y0, Y1 = int(my(LAT0-j0*512/KY)), int(my(LAT0-(j1+1)*512/KY))
want = [(x, y) for x in range(X0, X1+1) for y in range(Y0, Y1+1)]
with cf.ThreadPoolExecutor(6) as ex: print('tiles', sum(ex.map(lambda c: tile(*c), want)), 'of', len(want), flush=True)
keys = []
for I in range(i0//4, i1//4+1):
    for J in range(j0//4, j1//4+1):
        ax, bx = mx(LON0+I*4*512/KX), mx(LON0+(I*4+4)*512/KX); ay, by = my(LAT0-J*4*512/KY), my(LAT0-(J*4+4)*512/KY); tx, ty = int(ax), int(ay); w, h = int(bx)-tx+1, int(by)-ty+1
        m = Image.new('RGB', (w*256, h*256), (110, 118, 100)); got = 0
        for x in range(w):
            for y in range(h):
                f = f'{C}/{tx+x}_{ty+y}.jpg'
                if os.path.exists(f): m.paste(Image.open(f).convert('RGB'), (x*256, y*256)); got += 1
        if not got: continue
        m.transform((S*4, S*4), Image.EXTENT, ((ax-tx)*256, (ay-ty)*256, (bx-tx)*256, (by-ty)*256), Image.BICUBIC).save(f'{D}/{I}_{J}.jpg', quality=84, optimize=True); keys.append(f'{I}_{J}')
json.dump(sorted(keys), open(D + '.json', 'w')); print('mosaics', len(keys), 'chunks', i0, i1, j0, j1)
