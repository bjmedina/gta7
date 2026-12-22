#!/usr/bin/env python3
"""Compose assets/tex/trees.webp from scanned leaves (ambientCG, CC0) and bark (Poly Haven, CC0).
usage: tools/leaves.py rawdir   Layout, 2048 x 2048: two leafy sprays on top, a palm frond across the middle, then flower spray, palm bark, bark, fan leaf."""
import sys, math, random
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np
D = sys.argv[1] + '/'; R = random.Random(4)
def cut(name, boxes, vert=True):
    c = Image.open(f'{D}{name}/{name}_1K-JPG_Color.jpg').convert('RGB'); o = Image.open(f'{D}{name}/{name}_1K-JPG_Opacity.jpg').convert('L').resize(c.size); im = c.copy(); im.putalpha(o); out = []
    W, H = c.size
    for x0, y0, x1, y1 in boxes: p = im.crop((int(x0*W), int(y0*H), int(x1*W), int(y1*H))); out.append(p.crop(p.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox()))
    return out
broad = cut('LeafSet022', [(i/3, j/2, (i+1)/3, (j+1)/2) for j in range(2) for i in range(3)])[1:3] + cut('LeafSet022', [(1/3, .5, 2/3, 1), (2/3, .5, 1, 1)])
blade = cut('LeafSet018', [(0, 0, .33, 1), (.33, 0, .62, 1), (.62, 0, 1, 1)])
def tone(im, rgb, k):
    a = np.asarray(im).astype(float); l = a[..., :3].mean(-1, keepdims=True); m = l[a[..., 3] > 128].mean(); t = np.array(rgb, float) * (l / m) ** 1.25 * k; a[..., :3] = np.clip(t * .75 + a[..., :3] * .25 * k * (np.array(rgb).mean() / m), 0, 255); return Image.fromarray(a.astype('uint8'), 'RGBA')
def stamp(dst, leaf, x, y, ang, L, W):  # base of the leaf at x,y, pointing along ang (0 = right, clockwise down)
    p = leaf.resize((max(2, int(W)), max(2, int(L))), Image.LANCZOS); s = int(L * 2 + 8); c = Image.new('RGBA', (s, s), (0, 0, 0, 0)); c.paste(p, (s // 2 - p.width // 2, s // 2 - p.height)); c = c.rotate(-math.degrees(ang) - 90, Image.BICUBIC)
    dst.alpha_composite(c, (max(0, int(x - s / 2)), max(0, int(y - s / 2)))) if 0 <= x - s / 2 and 0 <= y - s / 2 and x + s / 2 < dst.width and y + s / 2 < dst.height else dst.paste(Image.alpha_composite(dst.crop((int(x - s / 2), int(y - s / 2), int(x - s / 2) + s, int(y - s / 2) + s)), c), (int(x - s / 2), int(y - s / 2)))
def spray(size, n, L, cols, flowers=0):
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0)); d = ImageDraw.Draw(im); tw = []
    base = (size * .5, size * .97)
    for i in range(n):
        a = -math.pi / 2 + (i / (n - 1) - .5) * 2.5; ln = size * (.62 + R.random() * .16) * (1 - .22 * abs(i / (n - 1) - .5) * 2); x, y = base; pts = [(x, y)]
        for k in range(12): a += (R.random() - .5) * .16; x += math.cos(a) * ln / 12; y += math.sin(a) * ln / 12; pts.append((x, y)); tw.append((x, y, a, k))
        d.line(pts, fill=(86, 68, 46, 255), width=max(2, size // 170))
    R.shuffle(tw); tw.sort(key=lambda t: -t[3] * 0 + R.random())
    for x, y, a, k in tw:
        if k < 2: continue
        for s in (-1, 1, 1 if R.random() < .5 else -1):
            l = L * (.75 + R.random() * .5); an = a + s * (.45 + R.random() * .75); lf = tone(R.choice(broad), R.choice(cols), .62 + R.random() * .62)
            if .06*size < x + math.cos(an)*l < .94*size and y + math.sin(an)*l > .03*size: stamp(im, lf, x, y, an, l, l * .4)
        if flowers and k > 4 and R.random() < flowers:
            for _ in range(7): an = R.random() * 6.28; stamp(im, tone(R.choice(broad), R.choice([(214, 58, 28), (232, 84, 30), (190, 36, 26)]), .75 + R.random() * .5), x + R.uniform(-1, 1) * L * .3, y + R.uniform(-1, 1) * L * .3, an, L * .5, L * .3)
    return im
def frond(w, h):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); cy = h / 2; N = 84
    for i in list(range(N)):
        t = i / (N - 1); x = w * (.1 + .87 * t); l = h * .47 * min(1, .35 + t * 3.2) * (1 - .62 * max(0, t - .45) / .55); a = 1.12 - .75 * t
        for s in (-1, 1): an = s * (a + R.uniform(-.09, .09)); L = min(l * R.uniform(.88, 1.06) / max(.35, abs(math.sin(an))) * .92, h * .8, (w - x) * 1.0 + 60) ; L = min(L, (cy - 6) / abs(math.sin(an))); x1 = x + math.cos(an) * L; L = L if x1 < w - 6 else (w - 6 - x) / math.cos(an); stamp(im, tone(R.choice(blade), R.choice([(84, 116, 48), (96, 126, 54), (72, 104, 46), (112, 130, 62)]), .7 + R.random() * .5), x, cy, an, max(10, L), 25 - 9 * t)
    d = ImageDraw.Draw(im); d.polygon([(0, cy - 15), (w * .97, cy - 2), (w * .97, cy + 2), (0, cy + 15)], fill=(146, 150, 84, 255)); d.line([(0, cy - 4), (w * .9, cy)], fill=(178, 180, 112, 255), width=4); return im
def fan(s):
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); c = (s * .5, s * .62)
    for i in range(46): a = -math.pi / 2 + (i / 45 - .5) * 4.5; stamp(im, tone(R.choice(blade), R.choice([(104, 128, 72), (92, 118, 62), (118, 138, 82)]), .68 + R.random() * .5), *c, a + R.uniform(-.03, .03), s * (.52 if abs(a + 1.57) < 1.2 else .4) * R.uniform(.9, 1) * .98, s * .05)
    ImageDraw.Draw(im).line([c, (s * .5, s)], fill=(140, 146, 88, 255), width=s // 50); return im
G = [(74, 104, 42), (88, 116, 48), (62, 92, 40), (104, 126, 56)]
A = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0)); A.paste(spray(1024, 9, 120, G), (0, 0)); A.paste(spray(1024, 11, 100, G + [(120, 134, 58)]), (1024, 0)); A.paste(frond(2048, 512), (0, 1024)); A.paste(spray(512, 8, 44, [(98, 124, 54), (84, 112, 48)], .62), (0, 1536)); A.paste(fan(512), (1536, 1536))
pb = Image.open(D + 'palm_tree_bark_diff.jpg').convert('RGB'); pb = pb.crop((420, 0, 1024, 1208)).resize((512, 512), Image.LANCZOS); A.paste(pb, (512, 1536)); A.paste(Image.open(D + 'japanese_camphor_bark_diff.jpg').convert('RGB').resize((512, 512), Image.LANCZOS).point(lambda v: int(v * .74)), (1024, 1536))
a = np.asarray(A).copy(); al = a[..., 3:4].astype(float) / 255 # spread leaf color under the transparent pixels, so edges don't go dark
rgb = a[..., :3].astype(float); acc = rgb * al; wt = al.copy(); img = rgb.copy(); 
for r in (4, 14, 60):
    num = np.stack([np.asarray(Image.fromarray((acc[..., k]).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float) for k in range(3)], -1); den = np.asarray(Image.fromarray((wt[..., 0] * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float)[..., None] / 255; f = np.where(den > .03, num / np.maximum(den, .03), img); img = np.where(al > .5, rgb, f) if r == 4 else np.where((al > .5) | (np.abs(img - rgb).sum(-1, keepdims=True) > 1), img, f)
a[..., :3] = np.clip(np.where(al > .5, rgb, img), 0, 255); Image.fromarray(a, 'RGBA').save('assets/tex/trees.webp', quality=88, exact=True, method=5)
p = Image.new('RGB', (2048, 2048), (150, 180, 220)); p.paste(A, (0, 0), A); p.resize((1100, 1100), Image.LANCZOS).save(D + 'atlas.jpg')
