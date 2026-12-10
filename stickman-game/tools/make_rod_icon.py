"""Draws the fishing rod item icon (web/assets/rod.png): a rod with a reel, its line and a fish."""
from PIL import Image, ImageDraw
S = 4                       # supersample
W = 256 * S
im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
def P(*xy): return [v * S for v in xy]
# line from the tip down to the fish
d.line(P(214, 30, 206, 120, 186, 166), fill=(235, 235, 235, 255), width=3 * S)
# rod: cork handle + dark blank, bottom-left to top-right
d.line(P(34, 228, 214, 30), fill=(40, 40, 46, 255), width=11 * S)
d.line(P(38, 224, 214, 30), fill=(90, 90, 104, 255), width=5 * S)
d.line(P(26, 238, 78, 182), fill=(196, 146, 84, 255), width=22 * S)
for k in range(6):
    x, y = 34 + k * 8, 230 - k * 9
    d.line(P(x - 6, y - 6, x + 6, y + 6), fill=(160, 112, 58, 255), width=2 * S)
# reel
d.ellipse(P(70, 168, 104, 202), fill=(230, 190, 40, 255), outline=(120, 90, 10, 255), width=3 * S)
d.ellipse(P(81, 179, 93, 191), fill=(120, 90, 10, 255))
# guides
for t in (0.45, 0.62, 0.8):
    x, y = 34 + (214 - 34) * t, 228 + (30 - 228) * t
    d.ellipse(P(x - 5, y - 5, x + 5, y + 5), outline=(200, 200, 210, 255), width=2 * S)
# fish on the hook
d.ellipse(P(140, 160, 216, 200), fill=(196, 170, 120, 255), outline=(90, 70, 40, 255), width=3 * S)
d.ellipse(P(146, 176, 214, 200), fill=(236, 230, 214, 255))
d.polygon(P(140, 180, 112, 160, 116, 200), fill=(90, 70, 50, 255))
for sx, sy in ((172, 170), (186, 174), (160, 174), (196, 170)):
    d.ellipse(P(sx - 3, sy - 3, sx + 3, sy + 3), fill=(150, 90, 50, 255))
d.ellipse(P(198, 170, 208, 180), fill=(255, 255, 255, 255)); d.ellipse(P(201, 173, 206, 178), fill=(20, 20, 20, 255))
im = im.resize((256, 256), Image.LANCZOS)
im.save('web/assets/rod.png', optimize=True)
