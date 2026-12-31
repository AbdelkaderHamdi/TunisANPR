# TunisANPR Computer Vision Engine

The CV engine is a local Python worker that captures a webcam / RTSP / video source, detects license plates with YOLOv8, tracks plate detections with SORT, reads the plate text with EasyOCR, and streams annotated frames plus structured detections to the React/Tauri desktop UI over WebSocket.

It starts in **Simulation Mode** by default. This produces an annotated mock gate feed and sample Tunisian plate detections, so the desktop UI can be exercised without a camera or model files.

## Architecture

```text
USB / RTSP / Video source
        |
        v
   OpenCV capture
        |
        +---- optional YOLOv8 vehicle detector (vehicle boxes)
        |
        v
 YOLOv8 plate detector (.pt weights)
        |
        v
  SORT multi-object tracker ---- track_id
        |
        v
 EasyOCR (English + Arabic)
        |
        v
 Tunisian plate normalization
        |
        v
 WebSocket server :8765
        |
        v
 React CV client -> annotated frame + cropped plate + confidence
```

### Modules

| File | Responsibility |
|---|---|
| `main.py` | Starts the local WebSocket service and CV pipeline. |
| `config.py` | Loads `.env` configuration and camera/model settings. |
| `pipeline.py` | Selects live inference or automatic simulation fallback. |
| `detector.py` | OpenCV capture, YOLOv8 plate/vehicle inference, annotation and payload creation. |
| `tracker.py` | SORT-style Kalman tracking with IoU matching and Hungarian assignment. |
| `ocr.py` | EasyOCR adapter with per-track OCR throttling. |
| `normalization.py` | Arabic digit / Tunisia marker normalization and plate formatting. |
| `simulation.py` | Synthetic gate feed, plate crops and deterministic mock detections. |
| `server.py` | WebSocket broadcast to the desktop frontend. |

## Windows setup (PowerShell)

Open a terminal at the TunisANPR repository root:

```powershell
py -3.11 -m venv cv_engine\.venv
.\cv_engine\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r .\cv_engine\requirements.txt
Copy-Item .\cv_engine\.env.example .\cv_engine\.env
```

Start the worker from the repository root:

```powershell
python .\cv_engine\main.py
```

Then open a second terminal and start the desktop app:

```powershell
npm run tauri dev
```

The frontend reconnects automatically to `ws://127.0.0.1:8765` while the app is open. The worker listens on localhost only; it is not exposed to the LAN.

## Simulation mode

The default `.env` contains:

```dotenv
SIMULATION_MODE=true
CV_HOST=127.0.0.1
CV_PORT=8765
```

This mode requires no camera or YOLO weights. The engine emits a sample feed, plate crop, track ID, confidence and timestamp. It is intended for UI development and integration testing, not security decisions or real gate operation.

## Live camera / RTSP mode

1. Obtain or train a YOLOv8 model whose classes detect **license plates**.
2. Copy its `.pt` file to `cv_engine/weights/license_plate.pt`.
3. Edit `cv_engine/.env`:

```dotenv
SIMULATION_MODE=false
AUTO_SIMULATION_FALLBACK=true
CAMERA_SOURCE=0
PLATE_MODEL_PATH=weights/license_plate.pt
CONFIDENCE_THRESHOLD=0.35
OCR_LANGUAGES=en,ar
OCR_GPU=false
```

`CAMERA_SOURCE` accepts a webcam index (`0`), a video file path, or an RTSP URL, for example:

```dotenv
CAMERA_SOURCE=rtsp://username:password@192.168.1.104:554/stream1
```

The default live-mode vehicle detector is the Ultralytics COCO checkpoint. It is downloaded on first use when internet access is available. To override it with local vehicle weights, set:

```dotenv
VEHICLE_MODEL_PATH=yolov8n.pt
```

`yolov8n.pt` is a general COCO model and can be downloaded by Ultralytics on first use if internet access is available. The pipeline filters its standard vehicle classes (car, motorcycle, bus, truck). It is optional; the plate detector is required for live ANPR. EasyOCR may download its language model files the first time it initializes.

When the camera or plate weights are unavailable and `AUTO_SIMULATION_FALLBACK=true`, the worker logs the reason and switches to simulation automatically. Set it to `false` to fail fast instead.

## WebSocket message contract

The frontend connects to `ws://127.0.0.1:8765`.

- `status`: worker health, camera state, mode and timestamp.
- `frame`: JPEG frame as base64 in `image_b64`.
- `detection`: `plate`, `confidence` (0–100), `ocr_confidence`, `track_id`, `bbox`, optional `vehicle_bbox`, `cropped_plate_b64`, `timestamp`, and `source` (`camera` or `simulation`).

Detection example (abbreviated):

```json
{
  "type": "detection",
  "plate": "214 TN 8492",
  "confidence": 98.2,
  "ocr_confidence": 98.2,
  "track_id": 104,
  "bbox": [420, 390, 610, 445],
  "vehicle_bbox": [280, 210, 760, 620],
  "cropped_plate_b64": "...",
  "timestamp": "2026-12-26T08:00:00.000+00:00",
  "source": "simulation"
}
```

## Notes and production boundaries

- Model weights are not committed. Place licensed/trained `.pt` files in `weights/` locally.
- A generic YOLOv8 COCO model does not detect license plates; configure a plate-specific model for real ANPR.
- The optional vehicle model adds vehicle boxes; SORT currently assigns stable IDs to plate detections.
- Arabic OCR text is normalized only for known Tunisia markers (`تونس`, `ن ت` / `ت ن`) and the requested numeric/letter patterns. Unknown plate text is preserved rather than guessed.
- The WebSocket protocol carries base64 JPEGs for a simple local MVP. For high-resolution production deployments, consider a separate MJPEG/WebRTC video transport and keep WebSocket for metadata.
- The worker is launched as a separate local process during development. Packaging it as a signed Tauri sidecar is a separate release/build step.
- A successful OCR result is not authorization. The operator must still verify registry status and approve entry through the Rust/SQLite workflow.
