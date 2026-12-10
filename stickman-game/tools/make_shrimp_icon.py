"""Draws the shrimp meat item icon (web/assets/shrimp.png): a peeled, curled pink shrimp."""
import math
from PIL import Image, ImageDraw, ImageFilter
S = 4
W = 256 * S
im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
cx, cy, R = 136 * S, 124 * S, 62 * S
# body: overlapping segments along a C-shaped arc, getting smaller towards the tail
segs = 9
for i in range(segs):
    a = math.radians(-200 + i * 26)
    r = (44 - i * 3.6) * S
    x, y = cx + math.cos(a) * R, cy + math.sin(a) * R
    d.ellipse((x - r, y - r * 0.92, x + r, y + r * 0.92), fill=(255, 128, 98, 255), outline=(214, 78, 58, 255), width=3 * S)
    # white meat band on each segment
    br = r * 0.62
    bx, by = cx + math.cos(a) * (R - r * 0.15), cy + math.sin(a) * (R - r * 0.15)
    d.ellipse((bx - br, by - br * 0.5, bx + br, by + br * 0.5), fill=(255, 226, 214, 200))
# tail fan at the end of the arc
a = math.radians(-200 + (segs - 1) * 26)
tx, ty = cx + math.cos(a) * R, cy + math.sin(a) * R
for k in (-0.55, 0, 0.55):
    b = a + math.pi / 2 + k                     # along the curl, past the last segment
    px, py = tx + math.cos(b) * 40 * S, ty + math.sin(b) * 40 * S
    d.polygon([(tx, ty), (px + math.cos(b + 1.4) * 10 * S, py + math.sin(b + 1.4) * 10 * S), (px - math.cos(b + 1.4) * 10 * S, py - math.sin(b + 1.4) * 10 * S)], fill=(240, 90, 60, 255))
# shine
d.ellipse((cx - 70 * S, cy - 82 * S, cx - 40 * S, cy - 64 * S), fill=(255, 255, 255, 170))
im = im.filter(ImageFilter.GaussianBlur(0.6 * S)).resize((256, 256), Image.LANCZOS)
im.save('web/assets/shrimp.png', optimize=True)
