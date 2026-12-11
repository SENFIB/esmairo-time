import sys, glob, os
from PIL import Image, ImageDraw, ImageChops


def badge(d):
    S = d * 4
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    dr.ellipse((0, 0, S - 1, S - 1), fill=(255, 255, 255, 255))
    m = int(S * 0.07)
    box = (m, m, S - 1 - m, S - 1 - m)
    dr.ellipse(box, fill=(108, 77, 255, 255))
    inner = Image.new('L', (S, S), 0)
    ImageDraw.Draw(inner).ellipse(box, fill=255)
    body = Image.new('L', (S, S), 0)
    ImageDraw.Draw(body).ellipse((S * 0.22, S * 0.58, S * 0.78, S * 1.15), fill=255)
    body = ImageChops.multiply(body, inner)
    white = Image.new('RGBA', (S, S), (255, 255, 255, 255))
    im.paste(white, (0, 0), body)
    cx, cy, hr = S / 2, S * 0.37, S * 0.15
    dr.ellipse((cx - hr, cy - hr, cx + hr, cy + hr), fill=(255, 255, 255, 255))
    return im.resize((d, d), Image.LANCZOS)


def overlay(img, margin_ratio=0.02):
    img = img.convert('RGBA')
    w, h = img.size
    d = max(int(w * 0.46), 8)
    mg = int(w * margin_ratio)
    img.alpha_composite(badge(d), (max(w - d - mg, 0), max(h - d - mg, 0)))
    return img


kind, target = sys.argv[1], sys.argv[2]
if kind == 'android':
    files = glob.glob(os.path.join(target, 'mipmap-*', 'ic_launcher*.png'))
    for f in files:
        with Image.open(f) as im:
            out = overlay(im, 0.2 if 'foreground' in os.path.basename(f) else 0.02)
        out.save(f)
    print('badge added to', len(files), 'files')
else:
    with Image.open(target) as ico:
        base = ico.convert('RGBA')
    if base.width < 256:
        base = base.resize((256, 256), Image.LANCZOS)
    overlay(base).save(
        target, format='ICO',
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print('badge added to ico')
