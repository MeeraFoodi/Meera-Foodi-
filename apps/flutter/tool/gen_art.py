#!/usr/bin/env python3
"""Generates Meera Foodi's own flat illustrations (no third-party art).

Usage: python3 tool/gen_art.py   (needs Pillow)
Outputs:
  assets/art/onboarding_{1,2,3}.png   1080x1080 onboarding posters
  assets/art/module_{food,grocery,ride,custom,parcel,offers,pharmacy}.png  512x512 cut-outs
"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "art")
os.makedirs(OUT, exist_ok=True)

CREAM = "#FEF6E5"
BRAND = "#C8440B"
BRAND_BRIGHT = "#E8590C"
BRAND_SOFT = "#FFE7D6"
GREEN = "#15803D"
GREEN_SOFT = "#D7EAD0"
BLUE = "#1D4ED8"
BLUE_SOFT = "#CFE2F1"
VIOLET = "#6D28D9"
VIOLET_SOFT = "#E7DDFB"
BROWN = "#B45309"
BROWN_SOFT = "#FBE7C6"
RED = "#D62839"
RED_SOFT = "#FFE4E6"
AMBER = "#F4A300"
SKY_BLUE = "#0369A1"
INK = "#1D2025"
WHITE = "#FFFFFF"


def hex2rgb(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def new_canvas(size, bg=CREAM):
    return Image.new("RGBA", (size, size), hex2rgb(bg))


def blob(draw, cx, cy, r, color, alpha=255):
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hex2rgb(color, alpha))


def soft_shadow(size, draw_fn, blur=26, offset=(0, 18), alpha=70):
    """Draws draw_fn(mask_draw) on a blurred shadow layer."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    draw_fn(d, (0, 0, 0, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return layer


def dot_pattern(draw, size, color, step=54, r=3, alpha=60, corner="tl"):
    c = hex2rgb(color, alpha)
    for y in range(0, size, step):
        for x in range(0, size, step):
            if corner == "tl" and x + y < size * 0.35:
                draw.ellipse([x - r, y - r, x + r, y + r], fill=c)
            if corner == "br" and (size - x) + (size - y) < size * 0.52:
                draw.ellipse([x - r, y - r, x + r, y + r], fill=c)


# --------------------------------------------------------------------------
# Poster 1: Food — big plate with dome, steam and floating chips
# --------------------------------------------------------------------------
def poster_food():
    S = 1080
    img = new_canvas(S)
    d = ImageDraw.Draw(img)
    dot_pattern(d, S, BRAND, corner="tl")
    dot_pattern(d, S, BRAND, corner="br")
    blob(d, 540, 520, 430, BRAND_SOFT)
    blob(d, 540, 520, 360, BRAND)
    # highlight arc
    d.arc([250, 230, 830, 810], 200, 260, fill=hex2rgb("#FF9A5C", 180), width=22)
    # plate shadow
    d.ellipse([250, 700, 830, 810], fill=hex2rgb("#8C2A06", 90))
    # plate
    d.ellipse([230, 610, 850, 790], fill=hex2rgb("#FFF7EC"))
    d.ellipse([290, 636, 790, 764], fill=hex2rgb("#FFFFFF"))
    d.arc([290, 636, 790, 764], 20, 160, fill=hex2rgb(BRAND_SOFT), width=10)
    # rice dome
    d.pieslice([350, 440, 730, 720], 180, 360, fill=hex2rgb("#FFF1C9"))
    d.pieslice([380, 480, 700, 720], 180, 360, fill=hex2rgb("#FFE29A"))
    # grains
    import random
    random.seed(7)
    for _ in range(46):
        gx = random.randint(420, 660)
        gy = random.randint(488, 660)
        if (gx - 540) ** 2 / 150 ** 2 + (gy - 610) ** 2 / 130 ** 2 < 1 and gy < 610:
            d.ellipse([gx - 8, gy - 3, gx + 8, gy + 3], fill=hex2rgb("#FFF6DC"))
    # kebab pieces on rice
    for (kx, ky, rot) in [(470, 560, -20), (540, 530, 0), (610, 560, 20)]:
        d.rounded_rectangle([kx - 42, ky - 20, kx + 42, ky + 20], radius=20, fill=hex2rgb("#8A3A12"))
        d.rounded_rectangle([kx - 32, ky - 14, kx + 10, ky - 2], radius=8, fill=hex2rgb("#B45309"))
    # garnish leaves
    for (lx, ly) in [(430, 640), (660, 636)]:
        d.ellipse([lx - 30, ly - 12, lx + 30, ly + 12], fill=hex2rgb("#2F9E44"))
    # steam
    for i, sx in enumerate([450, 540, 630]):
        pts = []
        for t in range(0, 90):
            yy = 400 - t
            pts.append((sx + 16 * __import__("math").sin(t / 11 + i * 1.3), yy))
        d.line(pts, fill=hex2rgb(WHITE, 170), width=12, joint="curve")
    # floating chips
    draw_chip(img, 150, 300, 58, WHITE, "star")
    draw_chip(img, 930, 420, 52, AMBER, "clock")
    draw_chip(img, 860, 870, 62, WHITE, "heart")
    draw_chip(img, 190, 780, 54, BRAND_BRIGHT, "pin")
    img.save(os.path.join(OUT, "onboarding_1.png"))


def draw_chip(img, cx, cy, r, color, icon):
    size = img.size[0]
    def shape(d, col):
        d.ellipse([cx - r, cy - r + 10, cx + r, cy + r + 10], fill=col)
    sh = soft_shadow(size, shape, blur=18, alpha=60)
    img.alpha_composite(sh)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hex2rgb(WHITE if color == WHITE else WHITE))
    d.ellipse([cx - r + 6, cy - r + 6, cx + r - 6, cy + r - 6], fill=hex2rgb(color))
    fg = hex2rgb(WHITE if color in (BRAND_BRIGHT, AMBER, GREEN, BLUE, VIOLET, RED) else BRAND)
    ir = r * 0.42
    if icon == "star":
        import math
        pts = []
        for k in range(10):
            ang = -math.pi / 2 + k * math.pi / 5
            rr = ir if k % 2 == 0 else ir * 0.46
            pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
        d.polygon(pts, fill=fg)
    elif icon == "clock":
        d.ellipse([cx - ir, cy - ir, cx + ir, cy + ir], outline=fg, width=7)
        d.line([cx, cy, cx, cy - ir * 0.6], fill=fg, width=7)
        d.line([cx, cy, cx + ir * 0.5, cy + ir * 0.2], fill=fg, width=7)
    elif icon == "heart":
        d.ellipse([cx - ir, cy - ir * 0.8, cx + ir * 0.1, cy + ir * 0.3], fill=fg)
        d.ellipse([cx - ir * 0.1, cy - ir * 0.8, cx + ir, cy + ir * 0.3], fill=fg)
        d.polygon([(cx - ir * 0.92, cy), (cx + ir * 0.92, cy), (cx, cy + ir)], fill=fg)
    elif icon == "pin":
        d.ellipse([cx - ir, cy - ir * 1.1, cx + ir, cy + ir * 0.9], fill=fg)
        d.polygon([(cx - ir * 0.72, cy + ir * 0.4), (cx + ir * 0.72, cy + ir * 0.4), (cx, cy + ir * 1.5)], fill=fg)
        d.ellipse([cx - ir * 0.38, cy - ir * 0.48, cx + ir * 0.38, cy + ir * 0.28], fill=hex2rgb(color if color != WHITE else WHITE))


# --------------------------------------------------------------------------
# Poster 2: Grocery & shops — shopping basket full of fresh produce
# --------------------------------------------------------------------------
def poster_grocery():
    S = 1080
    img = new_canvas(S)
    d = ImageDraw.Draw(img)
    dot_pattern(d, S, GREEN, corner="tl")
    dot_pattern(d, S, GREEN, corner="br")
    blob(d, 540, 540, 430, GREEN_SOFT)
    blob(d, 540, 540, 360, GREEN)
    d.arc([250, 250, 830, 830], 200, 262, fill=hex2rgb("#6FD08C", 170), width=22)

    # handle
    d.arc([390, 250, 690, 560], 180, 360, fill=hex2rgb("#0B4F26"), width=30)
    # produce peeking out
    d.ellipse([330, 400, 480, 550], fill=hex2rgb("#F4A300"))  # orange
    d.ellipse([370, 380, 440, 450], fill=hex2rgb("#FFD166"))
    d.ellipse([560, 370, 720, 530], fill=hex2rgb(RED))  # apple
    d.ellipse([590, 380, 650, 420], fill=hex2rgb("#FF8E97"))
    d.line([640, 380, 655, 345], fill=hex2rgb("#5B2C0C"), width=12)
    d.ellipse([660, 340, 720, 372], fill=hex2rgb("#2F9E44"))  # leaf
    d.ellipse([450, 360, 600, 520], fill=hex2rgb("#2F9E44"))  # greens
    d.ellipse([480, 390, 570, 500], fill=hex2rgb("#51CF66"))
    # bottle
    d.rounded_rectangle([700, 420, 770, 580], radius=18, fill=hex2rgb("#58A6FF"))
    d.rounded_rectangle([716, 380, 754, 430], radius=10, fill=hex2rgb("#58A6FF"))
    d.rounded_rectangle([720, 360, 750, 392], radius=8, fill=hex2rgb(WHITE))
    d.ellipse([530, 400, 640, 520], fill=hex2rgb("#FFE29A"))  # lemon

    # basket shadow
    d.ellipse([270, 800, 830, 870], fill=hex2rgb("#0B3D1C", 80))
    # basket body (trapezoid, rounded look)
    body = [(290, 500), (790, 500), (720, 820), (360, 820)]
    d.polygon(body, fill=hex2rgb("#FFF7EC"))
    d.polygon([(330, 560), (750, 560), (700, 790), (380, 790)], fill=hex2rgb("#FFE7B3"))
    # vertical ribs
    for i, tx in enumerate([410, 480, 550, 620, 690]):
        bx = 360 + (tx - 290) * 0.72 + 24
        d.line([(tx, 520), (bx + (tx - 540) * 0.08, 800)], fill=hex2rgb("#E0A94A"), width=10)
    # rim
    d.rounded_rectangle([270, 480, 810, 560], radius=36, fill=hex2rgb("#FFF7EC"))
    d.rounded_rectangle([290, 500, 790, 540], radius=20, fill=hex2rgb("#FFE7B3"))
    # price tag
    d.rounded_rectangle([640, 640, 760, 700], radius=18, fill=hex2rgb(GREEN))
    d.ellipse([656, 656, 682, 682], fill=hex2rgb(WHITE))
    d.line([700, 670, 740, 670], fill=hex2rgb(WHITE), width=8)

    draw_chip(img, 160, 320, 56, WHITE, "heart")
    draw_chip(img, 930, 300, 52, AMBER, "star")
    draw_chip(img, 900, 880, 58, WHITE, "clock")
    draw_chip(img, 180, 800, 54, GREEN, "pin")
    img.save(os.path.join(OUT, "onboarding_2.png"))


# --------------------------------------------------------------------------
# Poster 3: Ride & parcel — car with route pin and parcel
# --------------------------------------------------------------------------
def poster_ride():
    S = 1080
    img = new_canvas(S)
    d = ImageDraw.Draw(img)
    dot_pattern(d, S, BLUE, corner="tl")
    dot_pattern(d, S, BLUE, corner="br")
    blob(d, 540, 540, 430, BLUE_SOFT)
    blob(d, 540, 540, 360, BLUE)
    d.arc([250, 250, 830, 830], 200, 262, fill=hex2rgb("#7FA6FF", 180), width=22)

    # road
    d.rounded_rectangle([120, 720, 960, 800], radius=40, fill=hex2rgb("#12328F"))
    for rx in range(170, 900, 120):
        d.rounded_rectangle([rx, 754, rx + 64, 768], radius=7, fill=hex2rgb(WHITE, 170))

    # car shadow
    d.ellipse([250, 690, 850, 760], fill=hex2rgb("#0C1F5C", 90))
    # car body
    d.rounded_rectangle([260, 520, 820, 720], radius=80, fill=hex2rgb("#FFF7EC"))
    d.rounded_rectangle([340, 400, 720, 600], radius=70, fill=hex2rgb("#FFF7EC"))
    # windows
    d.rounded_rectangle([380, 430, 510, 540], radius=28, fill=hex2rgb("#9CC2FF"))
    d.rounded_rectangle([545, 430, 680, 540], radius=28, fill=hex2rgb("#9CC2FF"))
    d.rounded_rectangle([300, 560, 780, 590], radius=15, fill=hex2rgb(BLUE_SOFT))
    # stripe
    d.rounded_rectangle([260, 640, 820, 680], radius=20, fill=hex2rgb(BLUE))
    # lights
    d.rounded_rectangle([276, 590, 330, 630], radius=16, fill=hex2rgb(AMBER))
    d.rounded_rectangle([750, 590, 804, 630], radius=16, fill=hex2rgb(RED))
    # wheels
    for wx in (390, 690):
        d.ellipse([wx - 78, 650, wx + 78, 806], fill=hex2rgb(INK))
        d.ellipse([wx - 40, 688, wx + 40, 768], fill=hex2rgb("#ECEEE9"))
        d.ellipse([wx - 16, 712, wx + 16, 744], fill=hex2rgb(BLUE))

    # route dashed line from top-left to pin
    import math
    for k in range(9):
        t0 = k / 9
        x0 = 190 + t0 * 230
        y0 = 250 + math.sin(t0 * 3.14) * -50 + t0 * 90
        d.ellipse([x0 - 9, y0 - 9, x0 + 9, y0 + 9], fill=hex2rgb(WHITE, 210))
    # destination pin (top right)
    px, py = 800, 290
    d.ellipse([px - 78, py - 78, px + 78, py + 78], fill=hex2rgb(WHITE))
    d.ellipse([px - 60, py - 60, px + 60, py + 60], fill=hex2rgb(RED))
    d.ellipse([px - 26, py - 26, px + 26, py + 26], fill=hex2rgb(WHITE))

    # parcel box floating bottom-left
    d.rounded_rectangle([90, 610, 260, 750], radius=22, fill=hex2rgb("#E0A94A"))
    d.rectangle([90, 610, 260, 660], fill=hex2rgb("#C98A2E"))
    d.rectangle([155, 610, 195, 750], fill=hex2rgb("#FFF1C9"))
    d.rectangle([90, 672, 260, 692], fill=hex2rgb("#FFF1C9"))

    draw_chip(img, 930, 540, 54, WHITE, "star")
    draw_chip(img, 170, 420, 52, AMBER, "clock")
    img.save(os.path.join(OUT, "onboarding_3.png"))


# --------------------------------------------------------------------------
# Cut-out module illustrations (512x512, transparent background)
# --------------------------------------------------------------------------
def cutout(name, draw_fn):
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    draw_fn(d)
    img.save(os.path.join(OUT, name))


def mod_food(d):
    # bowl
    d.ellipse([96, 390, 416, 440], fill=hex2rgb("#7A2A08", 60))
    d.pieslice([96, 190, 416, 430], 0, 180, fill=hex2rgb("#FFF7EC"))
    d.pieslice([120, 210, 392, 410], 0, 180, fill=hex2rgb("#FFE29A"))
    d.rounded_rectangle([86, 180, 426, 226], radius=23, fill=hex2rgb("#FFF7EC"))
    # rice mound
    d.pieslice([176, 110, 336, 240], 180, 360, fill=hex2rgb("#FFF1C9"))
    # toppings
    d.rounded_rectangle([214, 150, 300, 186], radius=18, fill=hex2rgb("#8A3A12"))
    d.ellipse([160, 170, 212, 200], fill=hex2rgb("#2F9E44"))
    d.ellipse([304, 168, 352, 198], fill=hex2rgb(RED))
    # steam
    for sx in (220, 256, 292):
        pts = [(sx - 10, 96), (sx + 10, 80), (sx - 8, 62), (sx + 8, 46)]
        d.line(pts, fill=hex2rgb(BRAND, 170), width=9, joint="curve")


def mod_grocery(d):
    # handle
    d.arc([166, 80, 346, 250], 180, 360, fill=hex2rgb("#0B4F26"), width=20)
    # produce
    d.ellipse([112, 150, 222, 260], fill=hex2rgb(AMBER))
    d.ellipse([300, 140, 404, 244], fill=hex2rgb(RED))
    d.ellipse([220, 150, 320, 250], fill=hex2rgb("#2F9E44"))
    # basket
    d.polygon([(92, 200), (420, 200), (382, 404), (130, 404)], fill=hex2rgb("#FFF7EC"))
    d.polygon([(122, 244), (390, 244), (360, 378), (152, 378)], fill=hex2rgb("#FFE7B3"))
    for tx in (170, 226, 282, 338):
        bx = 130 + (tx - 92) * 0.76 + 14
        d.line([(tx, 222), (bx + (tx - 256) * 0.08, 392)], fill=hex2rgb("#E0A94A"), width=8)
    d.rounded_rectangle([80, 180, 432, 232], radius=26, fill=hex2rgb("#FFF7EC"))


def mod_ride(d):
    # car cut-out
    d.ellipse([70, 350, 442, 410], fill=hex2rgb("#0C1F5C", 45))
    d.rounded_rectangle([66, 226, 446, 380], radius=58, fill=hex2rgb("#FFFFFF"))
    d.rounded_rectangle([130, 130, 380, 300], radius=54, fill=hex2rgb("#FFFFFF"))
    d.rounded_rectangle([162, 156, 250, 242], radius=22, fill=hex2rgb("#9CC2FF"))
    d.rounded_rectangle([264, 156, 350, 242], radius=22, fill=hex2rgb("#9CC2FF"))
    d.rounded_rectangle([70, 300, 442, 334], radius=16, fill=hex2rgb(BLUE))
    d.rounded_rectangle([82, 262, 126, 294], radius=14, fill=hex2rgb(AMBER))
    d.rounded_rectangle([386, 262, 430, 294], radius=14, fill=hex2rgb(RED))
    for wx in (164, 348):
        d.ellipse([wx - 54, 322, wx + 54, 430], fill=hex2rgb(INK))
        d.ellipse([wx - 26, 350, wx + 26, 402], fill=hex2rgb("#ECEEE9"))


def mod_custom(d):
    # Custom Order: a violet shopping bag holding a white checklist with a
    # small plus badge — "tell us what to buy and we fetch it".
    d.ellipse([82, 392, 430, 440], fill=hex2rgb("#3B1D82", 45))
    # handle
    d.arc([188, 84, 324, 236], 180, 360, fill=hex2rgb("#5B21B6"), width=18)
    # bag body
    d.rounded_rectangle([112, 158, 400, 424], radius=28, fill=hex2rgb(VIOLET))
    d.rounded_rectangle([132, 184, 380, 404], radius=22, fill=hex2rgb("#7C3AED"))
    # checklist card
    d.rounded_rectangle([176, 212, 336, 376], radius=18, fill=hex2rgb("#FFF7EC"))
    for i, y in enumerate((244, 292, 340)):
        d.ellipse([194, y, 222, y + 28], fill=hex2rgb(VIOLET_SOFT))
        d.line([(199, y + 14), (205, y + 20), (217, y + 8)], fill=hex2rgb(VIOLET), width=6)
        w = 78 if i < 2 else 56
        d.rounded_rectangle([236, y + 8, 236 + w, y + 20], radius=6, fill=hex2rgb("#C4B5FD"))
    # plus badge
    d.ellipse([346, 112, 446, 212], fill=hex2rgb(WHITE))
    d.ellipse([362, 128, 430, 196], fill=hex2rgb(VIOLET_SOFT))
    d.rectangle([388, 142, 404, 182], fill=hex2rgb(VIOLET))
    d.rectangle([374, 154, 418, 170], fill=hex2rgb(VIOLET))
    # sparkles
    for cx, cy, r, col in ((92, 176, 10, AMBER), (420, 300, 8, "#A78BFA"), (78, 320, 7, "#A78BFA")):
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hex2rgb(col))


def mod_parcel(d):
    d.ellipse([82, 392, 430, 440], fill=hex2rgb("#7A4A08", 45))
    # box
    d.rounded_rectangle([96, 160, 416, 420], radius=22, fill=hex2rgb("#E0A94A"))
    d.polygon([(96, 182), (256, 110), (416, 182), (416, 214), (256, 144), (96, 214)], fill=hex2rgb("#C98A2E"))
    d.polygon([(256, 122), (416, 196), (416, 420), (384, 420), (384, 224), (256, 160), (128, 224), (128, 420), (96, 420), (96, 196)], fill=hex2rgb("#F2C879"))
    d.rectangle([232, 128, 280, 420], fill=hex2rgb("#FFF1C9"))
    d.rounded_rectangle([160, 286, 352, 332], radius=14, fill=hex2rgb(WHITE))
    d.ellipse([178, 298, 196, 316], fill=hex2rgb(BROWN))
    d.rounded_rectangle([208, 302, 330, 314], radius=6, fill=hex2rgb("#E0A94A"))


def mod_offers(d):
    # tag
    d.polygon([(104, 104), (300, 104), (420, 224), (420, 408), (104, 408)], fill=hex2rgb(RED))
    d.polygon([(124, 128), (290, 128), (396, 234), (396, 384), (124, 384)], fill=hex2rgb("#FF6B7A"))
    d.ellipse([160, 146, 204, 190], fill=hex2rgb(WHITE))
    d.ellipse([172, 158, 192, 178], fill=hex2rgb(RED))
    # percent mark drawn with shapes
    d.ellipse([196, 222, 252, 278], outline=hex2rgb(WHITE), width=16)
    d.ellipse([292, 300, 348, 356], outline=hex2rgb(WHITE), width=16)
    d.line([(336, 228), (208, 352)], fill=hex2rgb(WHITE), width=18)


def mod_pharmacy(d):
    # bottle body
    d.rounded_rectangle([120, 160, 392, 420], radius=24, fill=hex2rgb("#E6F2FA"))
    d.rounded_rectangle([140, 180, 372, 400], radius=16, fill=hex2rgb("#B8D8EE"))
    # cap
    d.rounded_rectangle([160, 120, 352, 180], radius=16, fill=hex2rgb(SKY_BLUE))
    # cross on bottle
    d.rectangle([226, 220, 286, 340], fill=hex2rgb(WHITE))
    d.rectangle([206, 250, 306, 310], fill=hex2rgb(WHITE))
    # pills around
    for cx, cy, col in ((380, 380, "#FF6B7A"), (100, 360, AMBER), (400, 180, "#2F9E44")):
        d.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill=hex2rgb(col))
    d.line([(200, 392), (312, 392)], fill=hex2rgb(SKY_BLUE), width=10)


def main():
    poster_food()
    poster_grocery()
    poster_ride()
    cutout("module_food.png", mod_food)
    cutout("module_grocery.png", mod_grocery)
    cutout("module_ride.png", mod_ride)
    cutout("module_custom.png", mod_custom)
    cutout("module_parcel.png", mod_parcel)
    cutout("module_offers.png", mod_offers)
    cutout("module_pharmacy.png", mod_pharmacy)
    print("art written to", OUT)


if __name__ == "__main__":
    main()
