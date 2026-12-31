"""Deterministic simulated gate camera feed used without camera/model weights."""
from __future__ import annotations

import base64
from datetime import datetime, timezone

import cv2
import numpy as np

from config import Settings


class SimulationFeed:
    PLATES = ["214 TN 8492", "138 TN 7254", "092 RS 418", "27-4816"]

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.frame_number = 0
        self.last_detection_slot = -1
        self.track_id = 104

    def next(self) -> tuple[str, dict | None]:
        width = min(max(self.settings.frame_width, 800), 1600)
        height = min(max(self.settings.frame_height, 450), 900)
        frame = np.zeros((height, width, 3), dtype=np.uint8)
        frame[:] = (22, 28, 38)
        horizon = int(height * 0.58)
        frame[:horizon] = (31, 43, 57)
        frame[horizon:] = (43, 49, 56)

        # Gate lane and perspective markings.
        cv2.line(frame, (int(width * .12), height), (int(width * .36), horizon), (105, 119, 137), 3)
        cv2.line(frame, (int(width * .88), height), (int(width * .64), horizon), (105, 119, 137), 3)
        cv2.line(frame, (int(width * .50), height), (int(width * .50), horizon), (76, 88, 103), 2)
        for x in (int(width * .18), int(width * .82)):
            cv2.rectangle(frame, (x - 13, int(height * .19)), (x + 13, int(height * .69)), (17, 25, 37), -1)
            cv2.rectangle(frame, (x - 13, int(height * .19)), (x + 13, int(height * .69)), (93, 111, 132), 2)

        # Stylized vehicle facing the camera.
        car_cx = width // 2
        car_top = int(height * .36)
        car_bottom = int(height * .82)
        car_half = int(width * .18)
        points = np.array([
            [car_cx - car_half, car_top + 40], [car_cx - int(car_half * .75), car_top],
            [car_cx + int(car_half * .75), car_top], [car_cx + car_half, car_top + 40],
            [car_cx + int(car_half * .92), car_bottom], [car_cx - int(car_half * .92), car_bottom],
        ], dtype=np.int32)
        cv2.fillPoly(frame, [points], (65, 91, 113))
        cv2.polylines(frame, [points], True, (144, 166, 184), 3)
        cv2.fillPoly(frame, [np.array([
            [car_cx - int(car_half * .60), car_top + 22],
            [car_cx + int(car_half * .60), car_top + 22],
            [car_cx + int(car_half * .73), car_top + 113],
            [car_cx - int(car_half * .73), car_top + 113],
        ], dtype=np.int32)], (24, 39, 54))
        cv2.rectangle(frame, (car_cx - car_half + 18, car_top + 145), (car_cx - car_half + 48, car_top + 175), (175, 192, 205), -1)
        cv2.rectangle(frame, (car_cx + car_half - 48, car_top + 145), (car_cx + car_half - 18, car_top + 175), (175, 192, 205), -1)

        slot = (self.frame_number // max(1, int(self.settings.target_fps * 4))) % len(self.PLATES)
        plate_text = self.PLATES[slot]
        plate_width = int(width * .16)
        plate_height = max(38, int(height * .075))
        px1, py1 = car_cx - plate_width // 2, int(height * .69)
        px2, py2 = px1 + plate_width, py1 + plate_height
        cv2.rectangle(frame, (px1, py1), (px2, py2), (235, 238, 240), -1)
        cv2.rectangle(frame, (px1, py1), (px2, py2), (25, 31, 40), 2)
        font_scale = max(.65, width / 1800)
        text_size = cv2.getTextSize(plate_text, cv2.FONT_HERSHEY_SIMPLEX, font_scale, 2)[0]
        cv2.putText(frame, plate_text, (car_cx - text_size[0] // 2, py1 + plate_height * 2 // 3),
                    cv2.FONT_HERSHEY_SIMPLEX, font_scale, (15, 20, 28), 2, cv2.LINE_AA)

        # Detection overlay and gate label.
        bx1, by1, bx2, by2 = px1 - 12, py1 - 16, px2 + 12, py2 + 16
        cv2.rectangle(frame, (bx1, by1), (bx2, by2), (16, 185, 129), 2)
        cv2.putText(frame, f"ID #{self.track_id}  0.98", (bx1, by1 - 8), cv2.FONT_HERSHEY_SIMPLEX,
                    .55, (92, 255, 193), 2, cv2.LINE_AA)
        cv2.putText(frame, "SIMULATION MODE  |  GATE 01", (20, 36), cv2.FONT_HERSHEY_SIMPLEX,
                    .65, (169, 190, 215), 2, cv2.LINE_AA)

        ok, buffer = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, self.settings.jpeg_quality])
        frame_b64 = base64.b64encode(buffer.tobytes()).decode("ascii") if ok else ""
        self.frame_number += 1

        detection = None
        if slot != self.last_detection_slot:
            self.last_detection_slot = slot
            crop = frame[max(0, py1 - 3):min(height, py2 + 3), max(0, px1 - 3):min(width, px2 + 3)]
            crop_ok, crop_buffer = cv2.imencode(".jpg", crop, [cv2.IMWRITE_JPEG_QUALITY, self.settings.jpeg_quality])
            crop_b64 = base64.b64encode(crop_buffer.tobytes()).decode("ascii") if crop_ok else ""
            detection = {
                "type": "detection",
                "plate": plate_text,
                "confidence": 98.2,
                "ocr_confidence": 98.2,
                "track_id": self.track_id,
                "bbox": [bx1, by1, bx2, by2],
                "vehicle_bbox": [car_cx - car_half, car_top, car_cx + car_half, car_bottom],
                "cropped_plate_b64": crop_b64,
                "timestamp": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                "source": "simulation",
            }
            self.track_id += 1
        return frame_b64, detection
