# TunisANPR CV Engine

Local Python worker for the desktop application. It captures a USB/RTSP/video stream with OpenCV, detects plates with a plate-specific YOLOv8 model, tracks plate boxes with a local SORT implementation, reads text using EasyOCR, normalizes Tunisian plate formats, and streams frames/detections to the React frontend over localhost WebSocket.

## Modules

- `main.py`: starts the local WebSocket endpoint and pipeline.
- `config.py`: loads `cv_engine/.env` and worker parameters.
- `pipeline.py`: selects live camera inference or simulation mode.
- `detector.py`: OpenCV capture, YOLOv8 detection, vehicle boxes and SORT tracking.
- `tracker.py`: SORT-style Kalman tracking implementation.
- `ocr.py`: EasyOCR reader adapter with per-track throttling.
- `normalization.py`: Tunisian plate normalization (TN, RS, numeric plates and Arabic country markers).
- `simulation.py`: generated mock gate feed and test plates.
- `server.py`: localhost-only WebSocket broadcaster.

## Install

Simulation mode requires only the core dependencies:

```powershell
py -3.11 -m venv cv_engine\.venv
.\cv_engine\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
npm run cv:install
Copy-Item .\cv_engine\.env.example .\cv_engine\.env
```

To enable live YOLOv8 + EasyOCR inference, install the additional (large) ML dependencies:

```powershell
npm run cv:install-live
```

## Run

Start from the repository root:

```powershell
npm run cv
```

Or start/stop the worker from the Camera & Settings screen while running the Tauri development application. The app-managed process writes output to `cv_engine/logs/worker.log`.

The worker listens only on `ws://127.0.0.1:8765`.

## Simulation mode

Default configuration:

```dotenv
SIMULATION_MODE=true
AUTO_SIMULATION_FALLBACK=true
```

The generated stream sends mock plates and image crops without a physical camera or YOLO weights. This mode is strictly for UI development and integration tests, not real access-control decisions.

## Live camera / RTSP mode

1. Install `requirements-live.txt` with `npm run cv:install-live`.
2. Add a trained plate-specific model at `cv_engine/weights/license_plate.pt`.
3. In Camera & Settings, disable Simulation Mode and configure Camera Source as `0`, a video file path, or an RTSP URL.
4. Save settings, then restart the worker.

A generic YOLOv8 COCO checkpoint does not detect license plates. It can optionally add vehicle boxes only. EasyOCR may download its language data on first initialization. When camera/model initialization fails and fallback is enabled, the worker switches to Simulation Mode.

## WebSocket messages

The frontend connects to `ws://127.0.0.1:8765`.

- `status`: connection state, physical camera state, simulation mode and message.
- `frame`: JPEG frame in base64 (`image_b64`).
- `detection`: normalized `plate`, detector and OCR confidence (0–100), `track_id`, plate `bbox`, optional `vehicle_bbox`, cropped JPEG (`cropped_plate_b64`), timestamp and source.

The worker is bound to localhost. It is a local development sidecar at this stage; signed installer packaging with a managed Python runtime is a separate deployment task.
