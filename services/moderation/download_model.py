import hashlib
from pathlib import Path
from urllib.request import urlretrieve

REVISION = "96cb0d0342c7afb80cab76ecc58b265fa44da256"
ROOT = Path("/model")
ROOT.mkdir(parents=True, exist_ok=True)
for filename in ("config.json", "preprocessor_config.json", "model.safetensors"):
    urlretrieve(f"https://huggingface.co/Falconsai/nsfw_image_detection/resolve/{REVISION}/{filename}", ROOT / filename)
with (ROOT / "model.safetensors").open("rb") as weights:
    digest = hashlib.file_digest(weights, "sha256").hexdigest()
if digest != "97b2ce64ec146884b37f98ee7944ca4891aa72f6827dc0cb10684a1cbecd5830":
    raise RuntimeError("Moderation model checksum mismatch")