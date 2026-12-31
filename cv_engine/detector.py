"""Live OpenCV + YOLOv8 + SORT + EasyOCR detection pipeline."""
from __future__ import annotations

import base64
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from config import Settings
from ocr import PlateOCR
from tracker import Sort


def _b64_jpeg(image: np.ndarray, quality: int) -> str:
    ok, buffer = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        return ""
    return base64.b64encode(buffer.tobytes()).decode("ascii")


def _timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class CameraDetector:
    def __init__(self, settings: Settings) -> None:
        from ultralytics import YOLO

        if not settings.plate_model_path.is_file():
            raise FileNotFoundError(
                f"Plate YOLO weights not found: {settings.plate_model_path}. "
                "Set PLATE_MODEL_PATH in cv_engine/.env."
            )

        self.settings = settings
        self.plate_model = YOLO(str(settings.plate_model_path))
        self.vehicle_model = None
        if settings.vehicle_model_path:
            configured_vehicle_path = Path(settings.vehicle_model_path)
            vehicle_path = configured_vehicle_path if configured_vehicle_path.is_absolute() else (
                Path(__file__).resolve().parent / configured_vehicle_path
            )
            if vehicle_path.is_file():
                vehicle_model_source = str(vehicle_path)
            elif configured_vehicle_path.name == "yolov8n.pt":
                # Ultralytics can fetch its standard COCO checkpoint on first use.
                vehicle_model_source = "yolov8n.pt"
            else:
                raise FileNotFoundError(f"Vehicle YOLO weights not found: {vehicle_path}")
            self.vehicle_model = YOLO(vehicle_model_source)

        self.ocr = PlateOCR(
            settings.ocr_languages,
            settings.ocr_gpu,
            settings.ocr_min_interval_seconds,
        )
        self.tracker = Sort(max_age=12, min_hits=1, iou_threshold=0.25)

        source = settings.camera_source
        self.capture = cv2.VideoCapture(source, cv2.CAP_DSHOW) if isinstance(source, int) else cv2.VideoCapture(source)
        if not self.capture.isOpened():
            self.capture.release()
            raise RuntimeError(f"Could not open camera/video source: {source}")
        self.capture.set(cv2.CAP_PROP_FRAME_WIDTH, settings.frame_width)
        self.capture.set(cv2.CAP_PROP_FRAME_HEIGHT, settings.frame_height)

    def read_frame(self) -> np.ndarray | None:
        ok, frame = self.capture.read()
        if not ok or frame is None:
            return None
        return frame

    def process(self, frame: np.ndarray) -> tuple[np.ndarray, list[dict[str, Any]]]:
        height, width = frame.shape[:2]
        vehicle_boxes: list[list[float]] = []
        if self.vehicle_model is not None:
            vehicle_results = self.vehicle_model.predict(
                frame, conf=self.settings.confidence_threshold, classes=[2, 3, 5, 7], verbose=False
            )
            for result in vehicle_results:
                if result.boxes is None:
                    continue
                for box in result.boxes:
                    x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
                    vehicle_boxes.append([x1, y1, x2, y2])
                    cv2.rectangle(frame, (int(x1), int(y1)), (int(x2), int(y2)), (59, 130, 246), 2)

        plate_results = self.plate_model.predict(
            frame, conf=self.settings.confidence_threshold, verbose=False
        )
        raw_detections: list[list[float]] = []
        for result in plate_results:
            if result.boxes is None:
                continue
            for box in result.boxes:
                x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
                confidence = float(box.conf[0])
                raw_detections.append([x1, y1, x2, y2, confidence])

        tracks = self.tracker.update(raw_detections)
        detections: list[dict[str, Any]] = []
        for track in tracks:
            x1, y1, x2, y2 = [int(round(value)) for value in track[:4]]
            track_id = int(track[4])
            confidence = float(track[5])
            x1, x2 = max(0, x1), min(width, x2)
            y1, y2 = max(0, y1), min(height, y2)
            if x2 <= x1 or y2 <= y1:
                continue

            crop = frame[y1:y2, x1:x2].copy()
            plate, ocr_confidence = self.ocr.read(crop, track_id)
            cv2.rectangle(frame, (x1, y1), (x2, y2), (16, 185, 129), 2)
            caption = f"#{track_id}  {plate or 'PLATE'}  {confidence:.2f}"
            cv2.rectangle(frame, (x1, max(0, y1 - 24)), (min(width, x1 + 250), y1), (16, 185, 129), -1)
            cv2.putText(frame, caption, (x1 + 5, max(15, y1 - 7)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 255, 255), 1, cv2.LINE_AA)

            vehicle_bbox = None
            plate_center = ((x1 + x2) / 2.0, (y1 + y2) / 2.0)
            for vehicle in vehicle_boxes:
                if vehicle[0] <= plate_center[0] <= vehicle[2] and vehicle[1] <= plate_center[1] <= vehicle[3]:
                    vehicle_bbox = [round(v, 1) for v in vehicle]
                    break

            detections.append({
                "type": "detection",
                "plate": plate,
                "confidence": round(confidence * 100.0, 2),
                "ocr_confidence": round(ocr_confidence * 100.0, 2),
                "track_id": track_id,
                "bbox": [x1, y1, x2, y2],
                "vehicle_bbox": vehicle_bbox,
                "cropped_plate_b64": _b64_jpeg(crop, self.settings.jpeg_quality),
                "timestamp": _timestamp(),
                "source": "camera",
            })
        return frame, detections

    def close(self) -> None:
        self.capture.release()
