"""Coordinates live camera inference or the built-in simulation feed."""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

import cv2

from config import Settings
from detector import CameraDetector, _b64_jpeg
from server import StreamServer
from simulation import SimulationFeed

logger = logging.getLogger("tunisanpr.cv.pipeline")


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class CvPipeline:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.detector: CameraDetector | None = None
        self.simulation = SimulationFeed(settings)
        self.mode = "simulation"
        self.camera_connected = False
        if not settings.simulation_mode:
            self._try_start_live()

    def _try_start_live(self) -> None:
        try:
            self.detector = CameraDetector(self.settings)
            self.mode = "camera"
            self.camera_connected = True
            logger.info("Live camera pipeline initialized")
        except Exception as exc:
            if not self.settings.auto_simulation_fallback:
                raise
            logger.exception("Live CV initialization failed; using simulation fallback: %s", exc)
            self.detector = None
            self.mode = "simulation"
            self.camera_connected = False

    async def run(self, stream: StreamServer) -> None:
        await stream.broadcast({
            "type": "status",
            "connected": True,
            "cameraConnected": self.camera_connected,
            "simulationMode": self.mode == "simulation",
            "mode": self.mode,
            "message": "Simulation feed ready" if self.mode == "simulation" else "Camera stream ready",
            "timestamp": _utc_now(),
        })

        frame_interval = 1.0 / max(1.0, self.settings.target_fps)
        last_status = 0.0
        try:
            while True:
                loop_started = time.monotonic()
                if self.mode == "simulation":
                    frame_b64, detection = self.simulation.next()
                    if frame_b64:
                        await stream.broadcast({"type": "frame", "image_b64": frame_b64, "timestamp": _utc_now()})
                    if detection:
                        await stream.broadcast(detection)
                else:
                    assert self.detector is not None
                    frame = await asyncio.to_thread(self.detector.read_frame)
                    if frame is None:
                        logger.warning("Camera frame unavailable")
                        if self.settings.auto_simulation_fallback:
                            self.detector.close()
                            self.detector = None
                            self.mode = "simulation"
                            self.camera_connected = False
                            await stream.broadcast({
                                "type": "status", "connected": True, "cameraConnected": False,
                                "simulationMode": True, "mode": "simulation",
                                "message": "Camera unavailable; simulation fallback active",
                                "timestamp": _utc_now(),
                            })
                            continue
                        await asyncio.sleep(1.0)
                        continue

                    annotated, detections = await asyncio.to_thread(self.detector.process, frame)
                    frame_b64 = await asyncio.to_thread(_b64_jpeg, annotated, self.settings.jpeg_quality)
                    if frame_b64:
                        await stream.broadcast({"type": "frame", "image_b64": frame_b64, "timestamp": _utc_now()})
                    for detection in detections:
                        await stream.broadcast(detection)

                now = time.monotonic()
                if now - last_status >= 5.0:
                    await stream.broadcast({
                        "type": "status", "connected": True,
                        "cameraConnected": self.camera_connected,
                        "simulationMode": self.mode == "simulation",
                        "mode": self.mode,
                        "message": "Simulation feed active" if self.mode == "simulation" else "Camera feed active",
                        "timestamp": _utc_now(),
                    })
                    last_status = now

                elapsed = time.monotonic() - loop_started
                await asyncio.sleep(max(0.0, frame_interval - elapsed))
        finally:
            if self.detector:
                self.detector.close()
