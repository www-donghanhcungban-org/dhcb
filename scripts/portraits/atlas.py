"""Prepare the per-model texture and picker thumbnail with Pillow."""
import sys
from PIL import Image

path, dest, x, top, k = sys.argv[1:]
x, top, k = map(float, (x, top, k))
with Image.open(path) as im:
    rgb = im.convert("RGB")
    box = (x - 512/k, top - 56/k, x + 512/k, top + 1480/k)
    atlas = rgb.crop(tuple(round(v) for v in box))
    atlas.crop((round(300/k), round(4/k), round(724/k), round(428/k))).resize(
        (192, 192), Image.Resampling.LANCZOS
    ).save(dest, quality=91, subsampling=0)
    atlas.save(sys.stdout.buffer, "JPEG", quality=94, subsampling=0)
