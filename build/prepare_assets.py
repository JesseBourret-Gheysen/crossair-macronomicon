"""Crops only the sprites the app uses out of the three downloaded packs. Sources and licences: ../ATTRIBUTION.md

  python build/prepare_assets.py <folder with raven/, bars/ and ui/ unpacked>
  node build/art.mjs art-loose

The loose images go in art-loose, which git ignores. The second command encrypts them into src/assets/art.bin.
"""
import glob, json, os, sys
from PIL import Image

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art-loose")
os.makedirs(OUT, exist_ok=True)
load = lambda *p: Image.open(glob.glob(os.path.join(SRC, *p))[0]).convert("RGBA")
save = lambda im, name: im.save(os.path.join(OUT, name + ".png"), optimize=True)


def crop(im, x, y, w, h):
    return im.crop((x, y, x + w, y + h))


def nine(im, xs, ys):
    """Joins column and row ranges into one small image for CSS border-image."""
    out = Image.new("RGBA", (sum(w for _, w in xs), sum(h for _, h in ys)))
    dy = 0
    for y, h in ys:
        dx = 0
        for x, w in xs:
            out.paste(crop(im, x, y, w, h), (dx, dy))
            dx += w
        dy += h
    return out


fantasy = load("ui", "UIBundleFree", "freefantasy.png")
horror = load("ui", "UIBundleFree", "FreeHorrorUi.png")
demo = load("ui", "UIBundleFree", "FreeDemo.png")
bars = load("bars", "All.png")

# window frames
save(nine(fantasy, [(84, 12), (112, 16), (143, 12)], [(67, 12), (96, 16), (148, 12)]), "frame-wood")
save(nine(horror, [(128, 12), (176, 8), (180, 12)], [(131, 12), (150, 8), (195, 12)]), "frame-stone")
save(crop(horror, 145, 131, 28, 10), "plate")
save(crop(fantasy, 137, 2, 47, 29), "sign")
save(crop(fantasy, 194, 2, 29, 28), "gem-off")
save(crop(fantasy, 225, 2, 29, 28), "gem-on")
# buttons and item slots
save(crop(demo, 139, 151, 48, 16), "button-brown")
save(crop(demo, 140, 184, 48, 16), "button-green")
save(crop(demo, 140, 217, 48, 16), "button-gold")
save(crop(horror, 6, 234, 52, 15), "button-red")
save(crop(horror, 70, 234, 52, 15), "button-grey")
save(crop(horror, 1, 17, 14, 14), "slot")
save(crop(horror, 33, 17, 14, 14), "slot-full")
# glowing outlines: gold for the picked macro (4 animation frames side by side), blue for macros in the open loadout
glow = Image.new("RGBA", (96, 24))
for i in range(4):
    glow.paste(crop(bars, 452 + 32 * i, 20, 24, 24), (24 * i, 0))
save(glow, "glow-gold")
save(crop(bars, 324, 100, 24, 24), "glow-blue")
# fullness bar: frame, empty bar, coloured fills
save(crop(bars, 582, 163, 38, 11), "bar-frame")
for name, x, y in (("empty", 873, 133), ("red", 633, 133), ("blue", 633, 149), ("yellow", 633, 165), ("green", 633, 181)):
    save(crop(bars, x, y, 32, 5), f"bar-{name}")
# icons: only the ones listed in pictures.json, by their position in the pack's 16-wide sheet
sheet = load("raven", "Free*", "Full Spritesheet", "16x16.png")
with open(os.path.join(os.path.dirname(OUT), "src", "core", "pictures.json")) as f:
    pictures = json.load(f)
icons = Image.new("RGBA", (256, 16 * ((len(pictures) + 15) // 16)))
for i, at in enumerate(pictures):
    icons.paste(crop(sheet, at % 16 * 16, at // 16 * 16, 16, 16), (i % 16 * 16, i // 16 * 16))
save(icons, "icons")
