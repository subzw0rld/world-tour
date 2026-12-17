#!/usr/bin/env python3
"""
Offline 16-bit depth map generator for 2.5D depth-projected city scenes.

Uses Hugging Face `transformers` with `depth-anything/Depth-Anything-V2-Large-hf`
to infer relative depth from a reference city photograph and export a normalized
16-bit grayscale PNG (`mode="I;16"`) where brighter pixels are closer (+Z).
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

DEFAULT_MODEL_ID = "depth-anything/Depth-Anything-V2-Large-hf"
REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = REPO_ROOT / "public" / "images" / "cities" / "shanghai-ref.jpg"
DEFAULT_OUTPUT = REPO_ROOT / "public" / "images" / "cities" / "shanghai-depth.png"


def select_device(requested: str | None = None) -> torch.device:
    if requested:
        return torch.device(requested)
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def normalize_depth_to_uint16(depth: np.ndarray) -> np.ndarray:
    """Normalize a 2D depth array to [0, 65535] uint16 (near = 65535, far = 0)."""
    finite_depth = np.nan_to_num(depth.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    min_val = float(finite_depth.min())
    max_val = float(finite_depth.max())
    span = max_val - min_val
    if span <= 1e-8:
        return np.zeros_like(finite_depth, dtype=np.uint16)

    normalized = np.clip((finite_depth - min_val) / span, 0.0, 1.0)
    return np.rint(normalized * 65535.0).astype(np.uint16)


def generate_depth_map(
    input_path: Path,
    output_path: Path,
    model_id: str = DEFAULT_MODEL_ID,
    device_name: str | None = None,
) -> Path:
    if not input_path.is_file():
        raise FileNotFoundError(f"Reference image not found: {input_path}")

    device = select_device(device_name)
    image = Image.open(input_path).convert("RGB")
    orig_w, orig_h = image.size

    processor = AutoImageProcessor.from_pretrained(model_id, token=False)
    model = AutoModelForDepthEstimation.from_pretrained(model_id, token=False).to(device)
    model.eval()

    inputs = processor(images=image, return_tensors="pt")
    inputs = {key: value.to(device) for key, value in inputs.items()}

    with torch.no_grad():
        outputs = model(**inputs)
        predicted_depth = outputs.predicted_depth

    resized = torch.nn.functional.interpolate(
        predicted_depth.unsqueeze(1),
        size=(orig_h, orig_w),
        mode="bicubic",
        align_corners=False,
    ).squeeze()

    depth_np = resized.detach().cpu().numpy()
    depth_u16 = normalize_depth_to_uint16(depth_np)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(depth_u16, mode="I;16").save(output_path)
    return output_path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate a normalized 16-bit grayscale depth map using Depth Anything V2 Large.",
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_INPUT,
        help=f"Input RGB reference image (default: {DEFAULT_INPUT})",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Output 16-bit grayscale PNG path (default: {DEFAULT_OUTPUT})",
    )
    parser.add_argument(
        "--model",
        type=str,
        default=DEFAULT_MODEL_ID,
        help=f"Hugging Face model ID (default: {DEFAULT_MODEL_ID})",
    )
    parser.add_argument(
        "--device",
        type=str,
        default=None,
        help="Torch device override (cuda, mps, cpu). Defaults to auto-detect.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    out = generate_depth_map(
        input_path=args.input,
        output_path=args.output,
        model_id=args.model,
        device_name=args.device,
    )
    print(f"Saved 16-bit depth map to {out}")


if __name__ == "__main__":
    main()
