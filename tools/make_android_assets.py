"""Usage: python3 tools/make_android_assets.py path/to/logo.png  (needs Pillow)
Writes the launcher icons; the splash screen reuses the foreground image."""
import sys
from PIL import Image, ImageDraw

logo = Image.open(sys.argv[1]).convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())
RES, NAVY = 'android/app/src/main/res', (12, 35, 64, 255)

def place(size, ratio, bg=(0, 0, 0, 0)):
    img = logo.copy()
    scale = size * ratio / max(img.size)
    img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), bg)
    canvas.alpha_composite(img, ((size - img.width) // 2, (size - img.height) // 2))
    return canvas

def masked(img, round_icon):
    big = img.width * 4
    mask = Image.new('L', (big, big), 0)
    d = ImageDraw.Draw(mask)
    if round_icon:
        d.ellipse((0, 0, big - 1, big - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=big // 6, fill=255)
    img.putalpha(mask.resize(img.size, Image.LANCZOS))
    return img

for dpi, k in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    d, s = f'{RES}/mipmap-{dpi}', int(48 * k)
    place(int(108 * k), 0.58).save(f'{d}/ic_launcher_foreground.png')
    masked(place(s, 0.8, NAVY), False).save(f'{d}/ic_launcher.png')
    masked(place(s, 0.72, NAVY), True).save(f'{d}/ic_launcher_round.png')
