#!/usr/bin/env python3
"""Draws the social preview pictures from the app icon and a real screenshot.
Writes site/og.png (1200x630, used by og:image) and social-preview.png (1280x640, the size GitHub asks for,
uploaded by hand in the repository settings). Both come from the same drawing code, so they match.
Needs Pillow: pip install pillow."""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BG, TEXT, MUTED, ACCENT = (14, 15, 20), (240, 240, 247), (160, 162, 180), (124, 140, 255)

def font(size, bold=False):
    for name in (['DejaVuSans-Bold.ttf', 'arialbd.ttf'] if bold else ['DejaVuSans.ttf', 'arial.ttf']):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()

def draw(w, h):
    im = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(im)
    pad = int(h * 0.09)
    icon = Image.open(ROOT / 'site' / 'icon.png').convert('RGBA').resize((int(h * 0.16),) * 2)
    im.paste(icon, (pad, pad), icon)
    d.text((pad + icon.width + 20, pad + 10), 'Material qBittorrent', font=font(int(h * 0.06), True), fill=TEXT)
    y = int(h * 0.36)
    for line in ('Download inside a', 'throwaway machine.', 'Keep only the files.'):
        d.text((pad, y), line, font=font(int(h * 0.072), True), fill=TEXT)
        y += int(h * 0.095)
    d.text((pad, h - pad - 24), 'Free and open source (GPL-2.0-or-later)', font=font(int(h * 0.04)), fill=MUTED)
    shot = ROOT / 'site' / 'screens' / 'machines.png'
    if shot.exists():
        s = Image.open(shot).convert('RGB')
        tw = int(w * 0.40)
        s = s.resize((tw, int(s.height * tw / s.width)))
        s = s.crop((0, 0, tw, min(s.height, int(h * 0.62))))
        x, yy = w - tw - pad, int(h * 0.19)
        d.rounded_rectangle((x - 4, yy - 4, x + tw + 4, yy + s.height + 4), 18, outline=ACCENT, width=3)
        im.paste(s, (x, yy))
    return im

draw(1200, 630).save(ROOT / 'site' / 'og.png', optimize=True)
big = draw(1280, 640)
big.save(ROOT / 'social-preview.png', optimize=True)
big.save(ROOT / 'site' / 'social-preview.png', optimize=True)
print('wrote site/og.png, site/social-preview.png and social-preview.png')
