#!/usr/bin/env python3
"""Turn raw OpenStreetMap JSON (Overpass `out body geom`) into data/map.json.

usage: python3 tools/bake.py rawdir data
Writes data/city.json (streets, water, names) and data/b/<i>_<j>.json (buildings, 1024 m tiles).
Coordinates are decimetres: x east, y south (three.js z). The origin is fixed at the centre of the first,
smaller map, because every hand-placed thing in the game is measured from it. Needs shapely for the coastline.
"""
import glob, json, math, os, sys, heapq, collections, re
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree
from shapely.prepared import prep

raw_dir, out_dir = sys.argv[1:3]
S, W, N, E = 25.635, -80.390, 25.978, -80.115
LAT0, LON0 = (25.803 + 25.978) / 2, (-80.390 - 80.185) / 2
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110774
def pt(lat, lon): return (round((lon - LON0) * KX * 10), round((LAT0 - lat) * KY * 10))
(X0, Y0), (X1, Y1) = pt(N, W), pt(S, E)
def inside(p, m=600): return X0 - m <= p[0] <= X1 + m and Y0 - m <= p[1] <= Y1 + m
els, got = [], set()
for f in [f for k in 'tsex' for f in sorted(glob.glob(f'{raw_dir}/{k}[0-9_]*.json'))]:
    for e in json.load(open(f))['elements']:
        if (e['type'], e['id']) not in got: got.add((e['type'], e['id'])); els.append(e)

def geom(e): return [pt(g['lat'], g['lon']) for g in e['geometry'] if g]
def rings(rel):
    """Join a relation's outer members into closed rings."""
    segs = [[pt(g['lat'], g['lon']) for g in m['geometry'] if g] for m in rel.get('members', [])
            if m['type'] == 'way' and m.get('role') in ('outer', '') and m.get('geometry')]
    out = []
    while segs:
        r = segs.pop()
        while r[0] != r[-1]:
            for i, s in enumerate(segs):
                if s[0] == r[-1]: r += s[1:]
                elif s[-1] == r[-1]: r += s[::-1][1:]
                else: continue
                segs.pop(i); break
            else: break
        if len(r) > 3: out.append(r)
    return out
def area(p): return sum(p[i-1][0]*p[i][1] - p[i][0]*p[i-1][1] for i in range(len(p))) / 200  # m^2
def clean(p):
    if p[0] == p[-1]: p = p[:-1]
    q = []
    for a in p:
        if not q or a != q[-1]: q.append(a)
    ch = True
    while ch and len(q) > 3:  # drop near-collinear points
        ch = False
        for i in range(len(q)):
            a, b, c = q[i-1], q[i], q[(i+1) % len(q)]
            if abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])) < 2.0*math.hypot(c[0]-a[0], c[1]-a[1]):
                q.pop(i); ch = True; break
    return q
def clip(poly, m=500):
    for ax, lim, sg in ((0, X1+m, 1), (0, X0-m, -1), (1, Y1+m, 1), (1, Y0-m, -1)):
        out = []
        for i in range(len(poly)):
            a, b = poly[i-1], poly[i]
            ia, ib = sg*a[ax] <= sg*lim, sg*b[ax] <= sg*lim
            if ia != ib:
                t = (lim-a[ax])/(b[ax]-a[ax])
                out.append((round(a[0]+t*(b[0]-a[0])), round(a[1]+t*(b[1]-a[1]))))
            if ib: out.append(b)
        poly = out
        if len(poly) < 3: return []
    return poly
def enc(p):
    o, lx, ly = [], 0, 0
    for x, y in p: o += [x-lx, y-ly]; lx, ly = x, y
    return o
def num(s):
    m = re.match(r'\s*([\d.]+)', s or '')
    return float(m.group(1)) if m else None

# ---------- the sea: coastline ways cut the map into faces; water is on the right of a coastline
coast = [LineString([(x/10, y/10) for x, y in geom(e)]) for e in els if e['type'] == 'way' and e.get('tags', {}).get('natural') == 'coastline']
frame = box(X0/10-60, Y0/10-60, X1/10+60, Y1/10+60)
faces = list(polygonize(unary_union([l.intersection(frame) for l in coast] + [frame.exterior]))); tree = STRtree(faces); vote = collections.Counter()
for l in coast:
    p = list(l.coords)
    for a, q in list(zip(p, p[1:]))[::3]:
        L = math.dist(a, q)
        if L < 1: continue
        for sg in (1, -1):
            for i in tree.query(Point((a[0]+q[0])/2 - (q[1]-a[1])/L*sg*.4, (a[1]+q[1])/2 + (q[0]-a[0])/L*sg*.4), predicate='within'): vote[int(i)] += sg
sea = unary_union([f for i, f in enumerate(faces) if vote[i] > 0]); insea = prep(sea)
east = [f for f in faces if vote[faces.index(f)] > 0 and f.bounds[2] > X1/10+50]  # open ocean carries on past the edge of the map
if east: sea = unary_union([sea, box(X1/10+50, Y0/10-3000, X1/10+3200, Y1/10+3200)])
def cells(g, x0, y0, x1, y1, out):
    c = g.intersection(box(x0-4, y0-4, x1+4, y1+4))
    for q in getattr(c, 'geoms', [c]):
        if q.geom_type != 'Polygon' or q.area < 30: continue
        if q.interiors and x1-x0 > 40:
            mx, my = (x0+x1)/2, (y0+y1)/2
            for b in ((x0, y0, mx, my), (mx, y0, x1, my), (x0, my, mx, y1), (mx, my, x1, y1)): cells(q, *b, out)
        else: out.append(clean([(round(x*10), round(y*10)) for x, y in q.simplify(.4).exterior.coords]))
seas = []; bx = sea.bounds
for gx in range(int(bx[0]//1024), int(bx[2]//1024)+1):
    for gy in range(int(bx[1]//1024), int(bx[3]//1024)+1): cells(sea, gx*1024, gy*1024, gx*1024+1024, gy*1024+1024, seas)

# ---------- roads
W_ = dict(motorway=3.7, trunk=3.6, primary=3.5, secondary=3.4, tertiary=3.4)
CLS = ['motorway','trunk','primary','secondary','tertiary','residential','service','link']
names, nidx = [], {}
def name_id(n):
    if not n: return -1
    if n not in nidx: nidx[n] = len(names); names.append(n)
    return nidx[n]
roads, rails, xy = [], [], {}
fake = -1
for e in els:
    t = e.get('tags', {})
    if e['type'] == 'way' and t.get('aeroway') in ('runway', 'taxiway') and e['nodes'][0] != e['nodes'][-1]:
        for i, p in zip(e['nodes'], geom(e)): xy[i] = p
        rw = t['aeroway'] == 'runway'
        roads.append(dict(ids=list(e['nodes']), c=6, w=45 if rw else 18, l=9 if rw else 1, one=False, n=name_id('Runway ' + t.get('ref', '') if rw else ''), br=False, layer=0, tun=False)); continue
    if e['type'] != 'way' or not ('highway' in t or t.get('railway') == 'rail'): continue
    if t.get('area') == 'yes': continue
    h = t.get('highway')
    ids, g = e['nodes'], geom(e)
    if len(ids) != len(g): continue
    for i, p in zip(ids, g): xy[i] = p
    if not h: rails.append(dict(ids=ids, layer=int(num(t.get('layer')) or 0))); continue
    link = h.endswith('_link'); base = h[:-5] if link else h
    if base in ('unclassified', 'living_street', 'road'): base = 'residential'
    if base not in CLS: continue
    one = t.get('oneway') in ('yes', '1', '-1') or base == 'motorway' or t.get('junction') == 'roundabout'
    if t.get('oneway') == '-1': ids = ids[::-1]
    dl = dict(motorway=3, trunk=2 if one else 4, primary=2 if one else 4, secondary=2 if one else 4, tertiary=2, residential=2, service=1)[base]
    lanes = int(num(t.get('lanes')) or (1 if link else dl)); lanes = max(1, min(lanes, 7))
    wd = 5.2 if base == 'service' else 7.4 if base == 'residential' else lanes*W_[base] + (2.5 if base == 'motorway' else 1.0)
    if base == 'service' and t.get('service') in ('driveway', 'parking_aisle'): wd = 4.6
    if base == 'service' and t.get('service') == 'parking_aisle': wd = 4.8
    if link: wd = max(6.0, lanes*3.7+1.6)
    br = t.get('bridge', 'no') != 'no'
    roads.append(dict(ids=list(ids), c=7 if link else CLS.index(base), w=wd, l=lanes, one=one, n=name_id(t.get('name')),
                      br=br, layer=int(num(t.get('layer')) or (1 if br else 0)), tun=t.get('tunnel') == 'yes'))

# bridges over open water: the big causeways climb, the small ones stay level
def oversea(r):
    p = [xy[i] for i in r['ids']]; m = [((a[0]+b[0])/20, (a[1]+b[1])/20) for a, b in zip(p, p[1:])]
    return sum(insea.contains(Point(q)) for q in m) * 2 > len(m)
for r in roads: r['sea'] = r['br'] and r['c'] != 6 and oversea(r)
# subdivide long segments of roads that may ramp
for r in roads:
    if r['c'] in (5, 6) and not r['sea']: continue
    out = [r['ids'][0]]
    for a, b in zip(r['ids'], r['ids'][1:]):
        pa, pb = xy[a], xy[b]; n = int(math.dist(pa, pb) // (400 if r['sea'] else 300))
        for k in range(1, n+1):
            f = k/(n+1); xy[fake] = (round(pa[0]+f*(pb[0]-pa[0])), round(pa[1]+f*(pb[1]-pa[1])))
            out.append(fake); fake -= 1
        out.append(b)
    r['ids'] = out

# which bridges really cross a road or a railway? (canal crossings stay flat)
cell = 500; grid = collections.defaultdict(list)
for k, r in enumerate(roads + rails):
    if r.get('c') == 6: continue
    for a, b in zip(r['ids'], r['ids'][1:]):
        (x1, y1), (x2, y2) = xy[a], xy[b]
        for gx in range(min(x1, x2)//cell, max(x1, x2)//cell+1):
            for gy in range(min(y1, y2)//cell, max(y1, y2)//cell+1): grid[gx, gy].append((k, a, b))
def cross(p, q, r, s):
    o = lambda a, b, c: (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    return (o(p, q, r) > 0) != (o(p, q, s) > 0) and (o(r, s, p) > 0) != (o(r, s, q) > 0)
allw = roads + rails; pinned = set(); high = {}
for k, r in enumerate(roads):
    if not r['br'] or r['c'] == 6: continue
    hit = False; mine = set(r['ids'])
    for a, b in zip(r['ids'], r['ids'][1:]):
        (x1, y1), (x2, y2) = xy[a], xy[b]
        for gx in range(min(x1, x2)//cell, max(x1, x2)//cell+1):
            for gy in range(min(y1, y2)//cell, max(y1, y2)//cell+1):
                for j, c, d in grid[gx, gy]:
                    if j == k or c in mine or d in mine or allw[j]['layer'] >= r['layer']: continue
                    if cross(xy[a], xy[b], xy[c], xy[d]):
                        hit = True
                        if allw[j]['layer'] <= 0 and not allw[j].get('br'): pinned |= {c, d}
    if hit:
        for i in r['ids']: high[i] = max(high.get(i, 0), 6.5*min(3, max(1, r['layer'])))
sadj = collections.defaultdict(list); sc = {}
for r in roads:
    if r['sea']:
        for a, b in zip(r['ids'], r['ids'][1:]): d = math.dist(xy[a], xy[b])/10; sadj[a].append((b, d)); sadj[b].append((a, d)); sc[a] = min(sc.get(a, 9), r['c']); sc[b] = min(sc.get(b, 9), r['c'])
land_end = {i for r in roads if not r['sea'] and r['c'] != 6 for i in r['ids'] if i in sadj}
dist = {i: 0.0 for i in land_end}; pq = [(0.0, i) for i in land_end]; heapq.heapify(pq)
while pq:
    d, i = heapq.heappop(pq)
    if d > dist[i]: continue
    for j, L in sadj[i]:
        if d + L < dist.get(j, 1e9): dist[j] = d + L; heapq.heappush(pq, (d + L, j))
comp = {}
for i in sadj:
    if i in comp: continue
    q, seen_ = [i], {i}
    while q:
        for j, _ in sadj[q.pop()]:
            if j not in seen_: seen_.add(j); q.append(j)
    half = max(dist.get(j, 0) for j in seen_); c = min(sc[j] for j in seen_)
    top = 0 if c > 2 else 18 if half > 330 else 10 if half > 170 else 6 if half > 95 else 0
    for j in seen_: comp[j] = top
for i, top in comp.items():
    if top and i in dist: high[i] = max(high.get(i, 0), min(top, dist[i] * .046))
adj = collections.defaultdict(list)
for r in roads:
    if r['c'] in (5, 6) or (r['c'] == 4 and not r['br']): 
        pinned |= {i for i in r['ids'] if i not in high}
    if r['c'] == 6: continue
    for a, b in zip(r['ids'], r['ids'][1:]):
        d = math.dist(xy[a], xy[b])/10; adj[a].append((b, d)); adj[b].append((a, d))
pinned -= set(high)
def spread(src, slope, sign, cap):
    best = dict(src); pq = [(-sign*h, i) for i, h in src.items()]; heapq.heapify(pq)
    while pq:
        d, i = heapq.heappop(pq); h = -sign*d
        if h != best[i]: continue
        for j, L in adj[i]:
            v = h - sign*slope*L
            if (sign > 0 and v <= 0) or (sign < 0 and v >= cap): continue
            if j not in best or sign*(v-best[j]) > 1e-6: best[j] = v; heapq.heappush(pq, (-sign*v, j))
    return best
up = spread(high, .045, 1, 0); dn = spread({i: 0.0 for i in pinned}, .09, -1, 20)
H = {i: (high[i] if i in high else max(0, min(h, dn.get(i, 99)))) for i, h in up.items()}

deg = collections.Counter()
for r in roads:
    if r['c'] != 6:
        for a, b in zip(r['ids'], r['ids'][1:]): deg[a] += 1; deg[b] += 1
R = []
for r in roads:
    if r['tun']: continue
    run = []
    def flush():
        if len(run) > 1:
            hs = [round(H.get(i, 0)*10) for i in run] if r['c'] != 6 else [0]
            R.append([r['c'], round(r['w']*10), r['l'], int(r['one']), r['n'], enc([xy[i] for i in run]), hs if any(hs) else 0] + ([1] if r['sea'] else []))
    for i in r['ids']:
        if inside(xy[i]): run.append(i)
        else: flush(); run = []
    flush()
guide = [[int(e['tags']['railway'] == 'monorail'), *enc([p for p in geom(e) if inside(p)])] for e in els if e['type'] == 'way' and e.get('tags', {}).get('railway') in ('subway', 'light_rail', 'monorail') and e['tags'].get('tunnel') != 'yes' and e['tags'].get('service') != 'yard' and sum(inside(p) for p in geom(e)) > 1]
piers = [enc(geom(e)) for e in els if e['type'] == 'way' and e.get('tags', {}).get('man_made') == 'pier' and e['nodes'][0] != e['nodes'][-1] and all(inside(p) for p in geom(e))]
rail = [enc([xy[i] for i in r['ids'] if inside(xy[i])]) for r in rails if sum(inside(xy[i]) for i in r['ids']) > 1]
sig = []
way_dir = {}
for r in roads:
    if r['c'] == 6: continue
    for k, i in enumerate(r['ids']):
        a, b = r['ids'][max(0, k-1)], r['ids'][min(len(r['ids'])-1, k+1)]
        way_dir.setdefault(i, (math.atan2(xy[b][1]-xy[a][1], xy[b][0]-xy[a][0]), r['w']))
for e in els:
    if e['type'] == 'node' and e.get('tags', {}).get('highway') == 'traffic_signals' and e['id'] in way_dir:
        a, w = way_dir[e['id']]; p = xy[e['id']]; sig.append([*p, round(a*100), round(w*10)])

# ---------- buildings, land, water
B, land, water, canals, poi = [], [], [], [], []
LK = dict(park=0, pitch=0, golf_course=0, playground=0, recreation_ground=0, grass=0, meadow=0, forest=0, greenfield=0,
          parking=1, industrial=2, commercial=2, retail=2, quarry=3, landfill=3, swimming_pool=4)
NK = dict(beach=5, sand=5, wood=6, scrub=6, wetland=6)
hn = 0
for e in els:
    t = e.get('tags', {})
    if e['type'] == 'way' and 'geometry' in e: ps = [geom(e)]
    elif e['type'] == 'relation': ps = rings(e)
    else: ps = []
    if 'building' in t and t['building'] != 'no':
        for p in ps:
            if len(p) < 4 or not inside(p[0], 0): continue
            p = clean(p)
            if len(p) < 3: continue
            a = area(p)
            if abs(a) < 12: continue
            if a < 0: p = p[::-1]
            a = abs(a); k = t['building']; h = num(t.get('height')); lv = num(t.get('building:levels'))
            if h: hn += 1
            if not h: h = lv*3.2 if lv else 3.6 if a < 450 else 7
            h = max(2.6, min(h, 290))
            ty = 0 if k in ('house', 'detached', 'terrace', 'residential') else 1 if k == 'apartments' else 3 if k in ('warehouse', 'industrial') else 2 if k in ('commercial','retail','hospital','school','university','hotel','office') else 4 if k in ('roof','carport') else 5 if k == 'shed' else -1
            if ty < 0: ty = 0 if a < 420 and h < 9 else 1 if h > 9 and a < 2500 else 3 if a > 2200 else 2
            B.append((ty, round(h*10), p, a))
    elif e['type'] != 'node':
        if t.get('natural') in NK:
            for p in ps:
                if len(p) > 3 and p[0] == p[-1]:
                    p = clip(clean(p))
                    if len(p) > 2 and abs(area(p)) > 60: land.append((NK[t['natural']], p))
            continue
        k = t.get('leisure') or t.get('landuse') or (t.get('amenity') if t.get('amenity') == 'parking' else None)
        if t.get('natural') == 'water' or t.get('landuse') in ('reservoir', 'basin'):
            for p in ps:
                if len(p) > 3 and p[0] == p[-1]:
                    p = clip(clean(p))
                    if len(p) > 2: water.append(p)
        elif k in LK:
            for p in ps:
                if len(p) > 3 and p[0] == p[-1]:
                    p = clip(clean(p))
                    if len(p) > 2: land.append((LK[k], p))
        elif t.get('waterway') in ('canal', 'drain', 'river', 'stream') and ps and t.get('tunnel') != 'yes' and t.get('tunnel') != 'culvert':
            run = [q for q in ps[0] if inside(q)]
            if len(run) > 1: canals.append([80 if t['waterway'] == 'drain' else round((num(t.get('width')) or 16)*10), enc(run)])

# ---------- shops: hang each name on the wall that faces the nearest street
bg = collections.defaultdict(list)
for i, b in enumerate(B):
    for g in {(x//600, y//600) for x, y in b[2]}: bg[g].append(i)
def segd(p, a, b):
    dx, dy = b[0]-a[0], b[1]-a[1]; L = dx*dx+dy*dy
    f = max(0, min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L)) if L else 0
    q = (a[0]+f*dx, a[1]+f*dy); return math.dist(p, q), q
def pip(p, P):
    c = False
    for i in range(len(P)):
        a, b = P[i-1], P[i]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]: c = not c
    return c
seen = {}
for e in els:
    t = e.get('tags', {}); n = t.get('name')
    kind = t.get('amenity') or t.get('shop') or t.get('leisure') or t.get('tourism') or (('building' in t) and 'building')
    if not n or not kind or 'highway' in t or kind in ('doctors', 'kindergarten', 'dentist', 'weighbridge', 'parking') or re.search(r'Day Care|Dr\.|Attorney|Child', n): continue
    if e['type'] == 'node': p = pt(e['lat'], e['lon'])
    elif e.get('geometry'): g = geom(e); p = (sum(q[0] for q in g)//len(g), sum(q[1] for q in g)//len(g))
    else: continue
    if not inside(p, -100) or any(math.dist(p, q) < 1200 for q in seen.get(n, [])): continue
    seen.setdefault(n, []).append(p)
    best = None
    for gx in range(p[0]//600-1, p[0]//600+2):
        for gy in range(p[1]//600-1, p[1]//600+2):
            for i in bg[gx, gy]:
                P = B[i][2]; d = 0 if pip(p, P) else min(segd(p, P[k-1], P[k])[0] for k in range(len(P)))
                if d < 450 and B[i][3] > 60 and (best is None or d < best[0]): best = (d, i)
    s = 0
    if best and kind not in ('park', 'golf_course'):
        P = B[best[1]][2]
        near = min(((segd(p, xy[a], xy[b])) for gx in range(p[0]//cell-4, p[0]//cell+5) for gy in range(p[1]//cell-4, p[1]//cell+5)
                    for j, a, b in grid[gx, gy] if j < len(roads) and roads[j]['c'] in (1, 2, 3, 4, 5)), default=None, key=lambda v: v[0])
        if near:
            c = None
            for k in range(len(P)):
                a, b = P[k-1], P[k]; L = math.dist(a, b)
                if L < 45: continue
                m = ((a[0]+b[0])/2, (a[1]+b[1])/2); nx, ny = (b[1]-a[1])/L, -(b[0]-a[0])/L
                dx, dy = near[1][0]-m[0], near[1][1]-m[1]; D = math.hypot(dx, dy) or 1
                sc = (nx*dx+ny*dy)/D*200 + min(L, 300)*.4 - segd(p, a, b)[0]*.5
                if c is None or sc > c[0]:
                    q = segd(p, a, b)[1]; f = max(.5*min(L, 80)/L, min(1-.5*min(L, 80)/L, math.dist(a, q)/L))
                    c = (sc, round(a[0]+f*(b[0]-a[0])), round(a[1]+f*(b[1]-a[1])), round(nx*100), round(ny*100), round(L), B[best[1]][1])
            if c: s = list(c[1:])
    poi.append([n, kind, *p, s])

cities = []
for r in json.load(open(raw_dir + '/admin.json'))['elements']:
    for p in rings(r): cities.append([r['tags']['name'], enc(clip(clean(p), 2000))])
TALL = 34
tow = [[round(h), ty, *enc(p)] for ty, h, p, _ in B if h >= TALL*10]
json.dump(tow, open(out_dir + '/towers.json', 'w'), separators=(',', ':'))
for n, s_, w_, n_, e_ in (('Key Biscayne', 25.655, -80.185, 25.7265, -80.140), ('Virginia Key', 25.7265, -80.185, 25.765, -80.140)):  # missing from the border data
    cities.append([n, enc([pt(n_, w_), pt(n_, e_), pt(s_, e_), pt(s_, w_)])])
out = dict(bounds=[X0, Y0, X1, Y1], names=names, sea=[enc(p) for p in seas], guide=guide, piers=piers, roads=R, rail=rail, sig=sig, cities=cities, canals=canals, poi=poi,
           land=[[k, *enc(p)] for k, p in land], water=[enc(p) for p in water])
os.makedirs(out_dir + '/b', exist_ok=True)
# driveways, aisles and alleys are more than half of all streets, so they stream with the buildings: cut at tile borders
tiles = collections.defaultdict(lambda: dict(b=[], r=[]))
def dec(a):
    o, x, y = [], 0, 0
    for k in range(0, len(a), 2): x += a[k]; y += a[k+1]; o.append((x, y))
    return o
keep = []
for r in R:
    if r[0] != 6 or r[1] >= 150 or len(r) > 7: keep.append(r); continue
    p = dec(r[5]); run, key = [p[0]], None
    for a, b in zip(p, p[1:]):
        k = ((a[0]+b[0])//2//10240, (a[1]+b[1])//2//10240)
        if key is not None and k != key: tiles[key]['r'].append([r[1], *enc(run)]); run = [a]
        key = k; run.append(b)
    if len(run) > 1: tiles[key]['r'].append([r[1], *enc(run)])
out['roads'] = keep
json.dump(out, open(out_dir + '/city.json', 'w'), separators=(',', ':'), ensure_ascii=False)
for ty, h, p, _ in B:
    xs, ys = [q[0] for q in p], [q[1] for q in p]
    tiles[(min(xs)+max(xs))//2//10240, (min(ys)+max(ys))//2//10240]['b'].append([ty, h, *enc(p)])
for (i, j), v in tiles.items(): json.dump(v, open(f'{out_dir}/b/{i}_{j}.json', 'w'), separators=(',', ':'))
json.dump(sorted(f'{i}_{j}' for i, j in tiles), open(out_dir + '/tiles.json', 'w'))
print('buildings', len(B), 'with height', hn, collections.Counter(b[0] for b in B))
print('roads', len(keep), 'of', len(R), 'raised', sum(1 for r in R if r[6]), 'high nodes', len(high), 'signals', len(sig))
print('land', len(land), 'water', len(water), 'canals', len(canals), 'poi', len(poi), 'signed', sum(1 for p in poi if p[4]), 'cities', [c[0] for c in cities])
print('sea', len(seas), 'cells', sum(len(p) for p in seas), 'points; sea bridges', sum(1 for r in roads if r['sea']), 'highest', max(high.values()), 'towers', len(tow), 'guideways', len(guide), 'piers', len(piers))
