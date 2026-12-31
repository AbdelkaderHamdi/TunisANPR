"""Environment-backed configuration for the TunisANPR CV worker."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # Simulation can still run with environment variables only.
    load_dotenv = None

BASE_DIR = Path(__file__).resolve().parent
if load_dotenv:
    load_dotenv(BASE_DIR / ".env")


def _as_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    return default if value is None else value.strip().lower() in {"1", "true", "yes", "on"}


def _camera_source(value: str) -> int | str:
    value = value.strip()
    return int(value) if value.isdigit() else value


@dataclass(frozen=True)
class Settings:
    host: str = os.getenv("CV_HOST", "127.0.0.1")
    port: int = int(os.getenv("CV_PORT", "8765"))
    simulation_mode: bool = _as_bool("SIMULATION_MODE", True)
    auto_simulation_fallback: bool = _as_bool("AUTO_SIMULATION_FALLBACK", True)
    camera_source: int | str = _camera_source(os.getenv("CAMERA_SOURCE", "0"))
    plate_model_path: Path = BASE_DIR / os.getenv("PLATE_MODEL_PATH", "weights/license_plate.pt")
    vehicle_model_path: str = os.getenv("VEHICLE_MODEL_PATH", "yolov8n.pt").strip()
    confidence_threshold: float = float(os.getenv("CONFIDENCE_THRESHOLD", "0.35"))
    frame_width: int = int(os.getenv("FRAME_WIDTH", "1280"))
    frame_height: int = int(os.getenv("FRAME_HEIGHT", "720"))
    target_fps: float = float(os.getenv("TARGET_FPS", "10"))
    jpeg_quality: int = int(os.getenv("JPEG_QUALITY", "78"))
    ocr_languages: tuple[str, ...] = tuple(
        item.strip() for item in os.getenv("OCR_LANGUAGES", "en,ar").split(",") if item.strip()
    )
    ocr_gpu: bool = _as_bool("OCR_GPU", False)
    ocr_min_interval_seconds: float = float(os.getenv("OCR_MIN_INTERVAL_SECONDS", "0.8"))


settings = Settings()
