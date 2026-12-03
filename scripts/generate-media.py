"""Genera el arte original de demostración (photos, covers) and short vertical videos
used by the demo content. Everything is rendered procedurally — no third-party assets.
Uso: python3 scripts/generate-media.py
"""
import math, os, random, subprocess, sys, textwrap
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'media')
os.makedirs(OUT, exist_ok=True)
SERIF = '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf'
SERIF_I = '/usr/share/fonts/truetype/freefont/FreeSerifItalic.ttf'
SANS_B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

PALETTES = {
    'dawn':  [(14, 27, 61), (88, 64, 128), (232, 140, 98), (250, 210, 150)],
    'gold':  [(10, 20, 48), (52, 48, 92), (198, 150, 70), (246, 222, 160)],
    'lake':  [(9, 30, 58), (30, 82, 122), (130, 180, 200), (225, 236, 240)],
    'night': [(4, 8, 24), (12, 24, 60), (36, 52, 110), (90, 100, 170)],
    'hills': [(20, 46, 80), (70, 120, 150), (220, 190, 140), (250, 236, 200)],
    'sea':   [(6, 24, 48), (18, 70, 110), (60, 150, 170), (190, 230, 230)],
    'rose':  [(30, 20, 56), (110, 60, 110), (220, 130, 130), (250, 200, 180)],
}

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
def grad(stops, t):
    n = len(stops) - 1; i = min(int(t * n), n - 1); return lerp(stops[i], stops[i + 1], t * n - i)

def sky(w, h, pal, horizon=0.68):
    img = Image.new('RGB', (w, h)); d = ImageDraw.Draw(img)
    for y in range(h):
        t = min(1, y / (h * horizon)); d.line([(0, y), (w, y)], fill=grad(pal, t))
    return img

def stars(img, n, seed):
    r = random.Random(seed); d = ImageDraw.Draw(img); w, h = img.size
    for _ in range(n):
        x, y = r.randrange(w), r.randrange(int(h * 0.6)); s = r.choice([1, 1, 1, 2, 2, 3]); a = r.randint(120, 255)
        d.ellipse([x, y, x + s, y + s], fill=(a, a, min(255, a + 10)))

def sun(img, cx, cy, r, color=(255, 226, 170)):
    glow = Image.new('RGB', img.size, (0, 0, 0)); d = ImageDraw.Draw(glow)
    for i in range(14, 0, -1):
        rr = r * (1 + i * 0.5); a = int(18 + (14 - i) * 4)
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=tuple(int(c * a / 255) for c in color))
    glow = glow.filter(ImageFilter.GaussianBlur(r * 0.6))
    img = Image.composite(img, img, Image.new('L', img.size, 255))
    from PIL import ImageChops
    img = ImageChops.add(img, glow)
    ImageDraw.Draw(img).ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)
    return img

def mountains(img, base, amp, color, seed, rough=6):
    r = random.Random(seed); d = ImageDraw.Draw(img); w, h = img.size
    pts = [(0, h)]; phase = [r.random() * 6 for _ in range(rough)]
    for x in range(0, w + 8, 8):
        y = base
        for k in range(rough): y -= amp / (k + 1) * math.sin(x / w * math.pi * (k + 1) * 1.3 + phase[k])
        pts.append((x, y))
    pts.append((w, h)); d.polygon(pts, fill=color)

def water(img, top, pal):
    w, h = img.size; src = img.crop((0, int(2 * top - h), w, top)).transpose(Image.FLIP_TOP_BOTTOM)
    src = src.resize((w, h - top)).filter(ImageFilter.GaussianBlur(3))
    tint = Image.new('RGB', src.size, pal[1]); src = Image.blend(src, tint, 0.35)
    d = ImageDraw.Draw(src)
    for y in range(0, src.size[1], 7): d.line([(0, y), (w, y)], fill=tuple(min(255, c + 12) for c in pal[2]), width=1)
    src = Image.blend(src, src.filter(ImageFilter.GaussianBlur(2)), 0.6)
    img.paste(src, (0, top))

def cross(img, cx, base, hgt, color):
    d = ImageDraw.Draw(img); t = max(6, hgt // 14)
    d.rectangle([cx - t // 2, base - hgt, cx + t // 2, base], fill=color)
    d.rectangle([cx - hgt * 0.32, base - hgt * 0.74, cx + hgt * 0.32, base - hgt * 0.74 + t], fill=color)

def rays(img, cx, cy, n=14, alpha=40):
    w, h = img.size; layer = Image.new('RGB', img.size, (0, 0, 0)); d = ImageDraw.Draw(layer)
    for i in range(n):
        a = math.pi * (0.1 + 0.8 * i / n); L = max(w, h) * 1.6
        d.polygon([(cx, cy), (cx + L * math.cos(a - 0.03), cy + L * math.sin(a - 0.03)), (cx + L * math.cos(a + 0.03), cy + L * math.sin(a + 0.03))], fill=(alpha, alpha - 6, alpha - 20))
    from PIL import ImageChops
    return ImageChops.add(img, layer.filter(ImageFilter.GaussianBlur(18)))

def grain(img, amt=6, seed=1):
    noise = Image.effect_noise(img.size, 40).convert('RGB'); return Image.blend(img, noise, amt / 255)

def scene(kind, w, h, seed=1):
    r = random.Random(seed)
    if kind == 'sunrise':
        pal = PALETTES['dawn']; img = sky(w, h, pal, 0.62); img = sun(img, w * 0.5, h * 0.6, w * 0.07)
        img = rays(img, w * 0.5, h * 0.6)
        mountains(img, h * 0.66, h * 0.1, (60, 44, 84), seed); mountains(img, h * 0.74, h * 0.07, (34, 28, 60), seed + 1); mountains(img, h * 0.84, h * 0.05, (16, 16, 38), seed + 2)
    elif kind == 'cross':
        pal = PALETTES['gold']; img = sky(w, h, pal, 0.7); img = sun(img, w * 0.62, h * 0.62, w * 0.09, (255, 214, 150))
        img = rays(img, w * 0.62, h * 0.62, 18, 50)
        mountains(img, h * 0.78, h * 0.06, (20, 22, 44), seed, 3); cross(img, int(w * 0.5), int(h * 0.74), int(h * 0.3), (14, 16, 34))
    elif kind == 'lake':
        pal = PALETTES['lake']; img = sky(w, h, pal, 0.55); img = sun(img, w * 0.3, h * 0.34, w * 0.05, (255, 246, 226))
        mountains(img, h * 0.5, h * 0.12, (40, 76, 108), seed); mountains(img, h * 0.55, h * 0.06, (22, 50, 80), seed + 3)
        water(img, int(h * 0.56), pal)
    elif kind == 'night':
        pal = PALETTES['night']; img = sky(w, h, pal, 0.9); stars(img, int(w * h / 900), seed)
        d = ImageDraw.Draw(img); d.ellipse([w * 0.7, h * 0.12, w * 0.7 + w * 0.12, h * 0.12 + w * 0.12], fill=(240, 236, 220))
        img = img.filter(ImageFilter.GaussianBlur(0.6)); mountains(img, h * 0.8, h * 0.08, (6, 10, 26), seed); cross(img, int(w * 0.3), int(h * 0.78), int(h * 0.16), (6, 10, 26))
    elif kind == 'hills':
        pal = PALETTES['hills']; img = sky(w, h, pal, 0.6); img = sun(img, w * 0.75, h * 0.45, w * 0.05)
        for i, c in enumerate([(120, 150, 120), (80, 120, 90), (50, 90, 70), (30, 60, 50)]):
            mountains(img, h * (0.6 + i * 0.09), h * 0.04, c, seed + i, 3)
    elif kind == 'sea':
        pal = PALETTES['sea']; img = sky(w, h, pal, 0.5); img = sun(img, w * 0.5, h * 0.48, w * 0.06, (255, 236, 200)); img = rays(img, w * 0.5, h * 0.48, 12, 30)
        water(img, int(h * 0.5), pal)
    elif kind == 'rose':
        pal = PALETTES['rose']; img = sky(w, h, pal, 0.75); img = sun(img, w * 0.4, h * 0.7, w * 0.08, (255, 220, 190))
        mountains(img, h * 0.78, h * 0.05, (60, 30, 60), seed); mountains(img, h * 0.86, h * 0.04, (30, 16, 40), seed + 1)
    elif kind == 'candle':
        img = Image.new('RGB', (w, h), (10, 12, 26)); glow = Image.new('RGB', (w, h)); d = ImageDraw.Draw(glow)
        cx, cy = w * 0.5, h * 0.5
        for i in range(20, 0, -1):
            rr = w * 0.03 * i; a = 12 + (20 - i) * 6; d.ellipse([cx - rr, cy - rr * 1.3, cx + rr, cy + rr * 1.3], fill=(a + 40, int(a * 0.7) + 10, int(a * 0.3)))
        img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(w * 0.05)), 0.85); d = ImageDraw.Draw(img)
        d.rounded_rectangle([cx - w * 0.07, cy + h * 0.04, cx + w * 0.07, h * 0.9], 12, fill=(236, 226, 206))
        d.ellipse([cx - w * 0.025, cy - h * 0.06, cx + w * 0.025, cy + h * 0.03], fill=(255, 214, 120)); d.ellipse([cx - w * 0.012, cy - h * 0.02, cx + w * 0.012, cy + h * 0.025], fill=(255, 250, 230))
    elif kind == 'book':
        img = Image.new('RGB', (w, h)); d = ImageDraw.Draw(img)
        for y in range(h): d.line([(0, y), (w, y)], fill=lerp((40, 30, 24), (110, 80, 56), y / h))
        img = rays(img, w * 0.8, -h * 0.1, 10, 60); d = ImageDraw.Draw(img)
        bx, by, bw, bh = w * 0.12, h * 0.3, w * 0.76, h * 0.42
        d.polygon([(bx, by + 20), (w / 2, by), (w / 2, by + bh), (bx, by + bh + 20)], fill=(244, 236, 218))
        d.polygon([(w / 2, by), (bx + bw, by + 20), (bx + bw, by + bh + 20), (w / 2, by + bh)], fill=(236, 226, 204))
        for i in range(14):
            yy = by + 50 + i * (bh - 80) / 14
            d.line([(bx + 30, yy + 18 * (1 - (i / 14))), (w / 2 - 24, yy)], fill=(170, 160, 140), width=3)
            d.line([(w / 2 + 24, yy), (bx + bw - 30, yy + 18 * (1 - (i / 14)))], fill=(170, 160, 140), width=3)
        d.line([(w / 2, by), (w / 2, by + bh)], fill=(150, 130, 100), width=3)
    else:
        raise ValueError(kind)
    return grain(img, 5, seed)

def overlay_text(img, text, ref):
    w, h = img.size; shade = Image.new('RGB', img.size, (0, 0, 0)); mask = Image.new('L', img.size, 0); md = ImageDraw.Draw(mask)
    for y in range(h): md.line([(0, y), (w, y)], fill=int(150 * max(0, 1 - abs(y - h * 0.3) / (h * 0.32))))
    img = Image.composite(shade, img, mask.filter(ImageFilter.GaussianBlur(20)))
    d = ImageDraw.Draw(img); size = int(w * 0.068); font = ImageFont.truetype(SERIF_I, size)
    lines = textwrap.wrap(text, width=24); lh = size * 1.3; y0 = h * 0.3 - len(lines) * lh / 2
    for i, ln in enumerate(lines):
        tw = d.textlength(ln, font=font); d.text(((w - tw) / 2, y0 + i * lh), ln, font=font, fill=(255, 255, 255))
    rf = ImageFont.truetype(SANS_B, int(w * 0.032)); ref = ref.upper(); tw = d.textlength(ref, font=rf)
    d.text(((w - tw) / 2, y0 + len(lines) * lh + size * 0.6), ref, font=rf, fill=(226, 190, 110))
    return img

PHOTOS = [('sunrise', 11), ('cross', 12), ('lake', 13), ('night', 14), ('hills', 15), ('sea', 16), ('rose', 17), ('candle', 18), ('book', 19),
          ('sunrise', 21), ('lake', 22), ('cross', 23)]
COVERS = ['dawn', 'gold', 'lake', 'night', 'hills', 'sea', 'rose']
COVER_SCENE = {'dawn': 'sunrise', 'gold': 'cross', 'lake': 'lake', 'night': 'night', 'hills': 'hills', 'sea': 'sea', 'rose': 'rose'}
VIDEOS = [
    ('sunrise', 'Nuevas son cada mañana; grande es tu fidelidad.', 'Lamentaciones 3:23'),
    ('lake', 'Estad quietos, y conoced que yo soy Dios.', 'Salmos 46:10'),
    ('cross', 'Porque de tal manera amó Dios al mundo.', 'Juan 3:16'),
    ('night', 'Y la luz en las tinieblas resplandece.', 'Juan 1:5'),
    ('sea', 'La paz os dejo, mi paz os doy.', 'Juan 14:27'),
    ('hills', 'Alzaré mis ojos á los montes.', 'Salmos 121:1'),
    ('candle', 'Lámpara es á mis pies tu palabra.', 'Salmos 119:105'),
    ('rose', 'La caridad nunca deja de ser.', '1 Corintios 13:8'),
]

def main():
    for i, (k, s) in enumerate(PHOTOS):
        p = os.path.join(OUT, f'photo-{i + 1}.jpg')
        if not os.path.exists(p): scene(k, 1080, 1350, s).save(p, quality=86, optimize=True)
    for c in COVERS:
        p = os.path.join(OUT, f'cover-{c}.jpg')
        if not os.path.exists(p): scene(COVER_SCENE[c], 1200, 520, 40 + len(c)).save(p, quality=84, optimize=True)
    for i, (k, text, ref) in enumerate(VIDEOS):
        out = os.path.join(OUT, f'video-{i + 1}.mp4'); poster = os.path.join(OUT, f'video-{i + 1}.jpg')
        if os.path.exists(out): continue
        base = scene(k, 1080, 1920, 60 + i); frame = overlay_text(base, text, ref)
        tmp = os.path.join(OUT, f'_frame{i}.png'); frame.save(tmp); frame.resize((540, 960)).save(poster, quality=82)
        # Slow Ken Burns push-in, 8 seconds, 720x1280, silent AAC track for player compatibility.
        cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', tmp, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
               '-vf', "scale=1440:2560,zoompan=z='min(zoom+0.0009,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=240:s=720x1280:fps=30,format=yuv420p",
               '-t', '8', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', out]
        subprocess.run(cmd, check=True); os.remove(tmp)
        print('video', out)
    print('media ready in', OUT)

if __name__ == '__main__':
    main()
