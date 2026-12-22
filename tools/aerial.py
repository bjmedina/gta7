#!/usr/bin/env python3
"""Save sharp USGS NAIP aerials (public domain) for the chunks in a box, so they load instantly.
usage: tools/aerial.py i0 j0 i1 j1   (512 m chunk indices; skips files already saved)"""
import json, math, os, sys, urllib.request, concurrent.futures as cf
LAT0, LON0 = (25.803+25.978)/2, (-80.390-80.185)/2
KX, KY = 111320*math.cos(math.radians(LAT0)), 110774
D = os.path.join(os.path.dirname(__file__), '../data/aerial'); os.makedirs(D, exist_ok=True)
i0, j0, i1, j1 = map(int, sys.argv[1:5])
def get(c):
    i, j = c; f = f'{D}/{i}_{j}.jpg'
    if os.path.exists(f): return 1
    b = (LON0+i*512/KX, LAT0-(j+1)*512/KY, LON0+(i+1)*512/KX, LAT0-j*512/KY)
    u = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=' + ','.join(f'{v:.7f}' for v in b) + '&bboxSR=4326&imageSR=4326&size=1024,1024&format=jpg&compressionQuality=80&f=image'
    for _ in range(3):
        try:
            d = urllib.request.urlopen(u, timeout=90).read()
            if d[:2] == b'\xff\xd8': open(f, 'wb').write(d); return 1
        except Exception: pass
    return 0
cs = sorted(((i, j) for i in range(i0, i1+1) for j in range(j0, j1+1)), key=lambda c: math.hypot(c[0]+12.5, c[1]-2))
with cf.ThreadPoolExecutor(4) as ex: print(sum(ex.map(get, cs)), 'of', len(cs))
json.dump(sorted(f[:-4] for f in os.listdir(D) if f.endswith('.jpg')), open(D + '.json', 'w'))
