"""Render the card stills (4 camera steps x 3 segments) in the style of the source edit."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

WORK = sys.argv[1]
OUT = 1080
S = 4  # world px per layout unit (layout is 540 units wide)
FONT = "/usr/share/fonts/opentype/inter/"

GAMES = {
    "throw": ("Throw Food For Animals", "45.5K", "93%"),
    "heist": ("Animal Heist", "1", "80%"),
    "road": ("Cross The Road For Eggs", "0", "100%"),
    "crack": ("Crack an Egg!", "0", "75%"),
    "blast": ("Blast Off! Catch Aliens", "0", "50%"),
    "punch": ("Punch Dummies for Figures", "0", "100%"),
}
SEGMENTS = {"A": ("throw", "heist"), "B": ("road", "crack"), "C": ("blast", "punch")}

# camera steps: (zoom, centre x, centre y) in layout units
STEPS = {
    "1small": (0.84, 270, 266),
    "2medium": (1.38, 270, 268),
    "3full": (1.75, 231, 270),
    "4pan": (1.70, 312, 268),
}


def font(name, size):
    return ImageFont.truetype(FONT + name, int(size * S))


def fit(draw, text, f, maxw):
    if draw.textlength(text, font=f) <= maxw:
        return text
    while text and draw.textlength(text + "...", font=f) > maxw:
        text = text[:-1]
    return text.rstrip() + "..."


def card(key, w, h):
    title, players, score = GAMES[key]
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=int(6 * S), fill=(52, 56, 64, 255))
    thumb = Image.open(f"{WORK}/{key}.png").convert("RGB").resize((w, w), Image.LANCZOS)
    mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, w + 40 * S), radius=int(6 * S), fill=255)
    im.paste(thumb, (0, 0), mask)
    pad = int(9 * S)
    ft = font("Inter-Bold.otf", 16.5)
    fl = font("Inter-Medium.otf", 13)
    fv = font("Inter-Bold.otf", 16)
    y = w + int(12 * S)
    d.text((pad, y), fit(d, title, ft, w - 2 * pad), font=ft, fill=(236, 238, 242))
    for i, (lab, val) in enumerate((("Players", players), ("Upvote Score", score))):
        yy = y + int((38 + i * 27) * S)
        d.text((pad, yy + int(1.5 * S)), lab, font=fl, fill=(150, 156, 166))
        tw = d.textlength(val, font=fv)
        d.text((w - pad - tw, yy), val, font=fv, fill=(240, 240, 244))
    return im


def world(pair):
    W = 540 * S
    im = Image.new("RGB", (W, W), (0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((60 * S, 86 * S, 480 * S, 440 * S), radius=18 * S, fill=(44, 50, 58))
    cw, ch = 178 * S, 318 * S
    for x, key in zip((84, 274), pair):
        c = card(key, cw, ch)
        im.paste(c, (x * S, 100 * S), c)
    return im


def sample(img, x, y):
    """Bilinear sample img (H,W,C float) at float coords x,y (arrays)."""
    H, W = img.shape[:2]
    x = np.clip(x, 0, W - 1.001)
    y = np.clip(y, 0, H - 1.001)
    x0 = x.astype(int)
    y0 = y.astype(int)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]
    a = img[y0, x0]
    b = img[y0, x0 + 1]
    c = img[y0 + 1, x0]
    e = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy


def shot(wimg, zoom, cx, cy, strong):
    w = np.asarray(wimg).astype(np.float32)
    yy, xx = np.mgrid[0:OUT, 0:OUT].astype(np.float32)
    u = (xx - OUT / 2) / (OUT / 2)
    v = (yy - OUT / 2) / (OUT / 2)
    r2 = u * u + v * v
    k = 0.16
    ca = 0.028 if strong else 0.012
    chans = []
    for ci, s in enumerate((1 + ca, 1.0, 1 - ca)):
        f = (1 - k * r2) * s
        # output px -> layout units -> world px
        sx = (cx + u * f * 270 / zoom) * S
        sy = (cy + v * f * 270 / zoom) * S
        chans.append(sample(w[..., ci:ci + 1], sx, sy)[..., 0])
    out = np.stack(chans, -1)
    img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

    # soft focus that grows toward the edges
    soft = img.filter(ImageFilter.GaussianBlur(2.2))
    edge = img.filter(ImageFilter.GaussianBlur(9))
    r = np.sqrt(r2)[..., None]
    m = np.clip((r - 0.35) / 0.6, 0, 1)
    a = np.asarray(soft).astype(np.float32) * (1 - m) + np.asarray(edge).astype(np.float32) * m

    # bloom
    bl = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(28))
    a = a + 0.32 * np.asarray(bl).astype(np.float32)
    # lifted, slightly washed contrast + cool tint like the source
    a = a * 0.93 + 4
    a[..., 2] += 6
    # vignette
    vig = np.clip(1.15 - 0.55 * r2, 0.15, 1)[..., None]
    a = a * vig
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if strong:
        img = ImageEnhance.Color(img).enhance(1.9)
        img = ImageEnhance.Contrast(img).enhance(1.12)
    else:
        img = ImageEnhance.Color(img).enhance(1.15)
    return img


if __name__ == "__main__":
    for seg, pair in SEGMENTS.items():
        wimg = world(pair)
        for name, (z, cx, cy) in STEPS.items():
            shot(wimg, z, cx, cy, strong=(seg == "C")).save(f"{WORK}/{seg}_{name}.png")
            print(seg, name)
