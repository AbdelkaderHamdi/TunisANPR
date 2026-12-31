"""EasyOCR adapter with per-track throttling."""
from __future__ import annotations

import time
from typing import Any

import cv2
import numpy as np

from normalization import normalize_tunisian_plate


class PlateOCR:
    def __init__(self, languages: tuple[str, ...], gpu: bool, min_interval_seconds: float) -> None:
        import easyocr

        self.reader = easyocr.Reader(list(languages), gpu=gpu)
        self.min_interval_seconds = min_interval_seconds
        self.last_read: dict[int, float] = {}
        self.last_result: dict[int, tuple[str, float]] = {}

    def read(self, crop: np.ndarray, track_id: int) -> tuple[str, float]:
        now = time.monotonic()
        if now - self.last_read.get(track_id, 0.0) < self.min_interval_seconds:
            return self.last_result.get(track_id, ("", 0.0))
        self.last_read[track_id] = now
        if crop.size == 0:
            return self.last_result.get(track_id, ("", 0.0))

        results: list[Any] = self.reader.readtext(crop, detail=1, paragraph=False)
        if not results:
            return self.last_result.get(track_id, ("", 0.0))

        # Prefer high-confidence fragments and preserve their visual reading order.
        results.sort(key=lambda item: min(point[0] for point in item[0]))
        raw = " ".join(str(item[1]) for item in results)
        confidence = float(max(float(item[2]) for item in results))
        normalized = normalize_tunisian_plate(raw)
        result = (normalized, confidence)
        if normalized:
            self.last_result[track_id] = result
        return self.last_result.get(track_id, result)
