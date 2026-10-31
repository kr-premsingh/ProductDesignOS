import asyncio
import io
import warnings
from contextlib import asynccontextmanager

import torch
from fastapi import FastAPI, HTTPException, Request
from PIL import Image, ImageOps
from transformers import ViTForImageClassification, ViTImageProcessor

Image.MAX_IMAGE_PIXELS = 16_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
inference_lock = asyncio.Lock()


@asynccontextmanager
async def lifespan(application: FastAPI):
    torch.set_num_threads(2)
    application.state.processor = ViTImageProcessor.from_pretrained("/model", local_files_only=True)
    application.state.model = ViTForImageClassification.from_pretrained("/model", local_files_only=True, use_safetensors=True).eval()
    labels = application.state.model.config.id2label
    application.state.nsfw_index = next(index for index, label in labels.items() if label.lower() == "nsfw")
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)


def screen_image(body: bytes) -> dict[str, object]:
    try:
        with Image.open(io.BytesIO(body)) as source:
            if source.format not in ("PNG", "JPEG", "WEBP") or getattr(source, "n_frames", 1) != 1:
                return {"valid_image": False, "nsfw_score": None}
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGBA")
            background = Image.new("RGB", image.size, "white")
            background.paste(image, mask=image.getchannel("A"))
    except (OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        return {"valid_image": False, "nsfw_score": None}
    width, height = background.size
    samples = [background]
    if width >= 448 and height >= 448:
        half_width, half_height = width // 2, height // 2
        samples += [background.crop(box) for box in (
            (0, 0, half_width, half_height),
            (half_width, 0, width, half_height),
            (0, half_height, half_width, height),
            (half_width, half_height, width, height),
        )]
    inputs = app.state.processor(images=samples, return_tensors="pt")
    with torch.inference_mode():
        scores = app.state.model(**inputs).logits.softmax(dim=-1)[:, app.state.nsfw_index]
    return {"valid_image": True, "nsfw_score": float(scores.max().item())}


@app.get("/health")
async def health() -> dict[str, bool]:
    return {"ready": True}


@app.post("/classify")
async def classify(request: Request) -> dict[str, object]:
    if inference_lock.locked():
        raise HTTPException(status_code=503, detail="Screening is busy")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > 8 * 1_048_576:
            raise HTTPException(status_code=413, detail="Image too large")
        body.extend(chunk)
    async with inference_lock:
        return await asyncio.to_thread(screen_image, bytes(body))