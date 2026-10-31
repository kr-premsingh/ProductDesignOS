from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = Image.open(root / "apps/web/public/brand/shapemaker.png").convert("RGBA")
output = root / "apps/web/public/brand/app"
output.mkdir(parents=True, exist_ok=True)
for size in (32, 180, 192, 512):
    background = (0, 0, 0, 0) if size == 32 else "#f5f5f7"
    canvas = Image.new("RGBA", (size, size), background)
    portrait = source.copy()
    portrait.thumbnail((int(size * 0.84), int(size * 0.84)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(portrait, ((size - portrait.width) // 2, (size - portrait.height) // 2))
    if size == 32:
        canvas.save(output / "qubi-32.png", optimize=True)
    else:
        canvas.convert("RGB").save(output / f"qubi-{size}.png", optimize=True)