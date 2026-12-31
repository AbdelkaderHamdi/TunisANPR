# TunisANPR

TunisANPR is a Windows-first Tauri v2 desktop application for Tunisian license-plate recognition and vehicle gate check-in. The frontend is React + TypeScript, persistence is local SQLite managed by Rust, and computer vision runs in a local Python worker.

## Implemented

- Single-screen Live Gate view based on `design-reference/tunisanpr-production-layout.html`, including the dark palette, typography, camera viewport, detection crop, editable check-in form, confidence, IN/OUT direction and approval action.
- Python WebSocket stream integration for annotated frames and detection payloads.
- Detection → Rust `lookup_plate` → editable driver/company/phone/purpose fields. A known BLOCKED plate disables approval.
- Approval → transactional registry upsert + SQLite access log → barrier feedback command. The barrier command is still simulation-only until a physical controller adapter is configured.
- Cropped plate image persistence under the Tauri app-data directory; Entry Logs can preview saved snapshots.
- Entry Logs search/date/direction filters and CSV export.
- Registry / Whitelist CRUD for AUTHORIZED, VISITOR and BLOCKED vehicles.
- Camera & Settings screen for mock/live mode, camera source, confidence threshold, fallback and Python executable. Settings are written to `cv_engine/.env`.
- Start/stop controls for the development CV worker. The worker log is written to `cv_engine/logs/worker.log`.
- Python CV pipeline: OpenCV capture, YOLOv8 plate detection, SORT tracking, EasyOCR, Tunisian plate normalization, and a built-in Simulation Mode.

## Project tree

```text
TunisANPR/
├── src/
│   ├── components/       # Header, camera, gate form, logs, registry, settings
│   ├── lib/              # Typed Tauri IPC + CV WebSocket client
│   ├── App.tsx
│   └── styles.css
├── src-tauri/
│   ├── migrations/       # SQLite schema
│   └── src/              # Rust DB, commands and worker/snapshot management
├── cv_engine/
│   ├── main.py           # Local WebSocket worker
│   ├── detector.py       # OpenCV + YOLOv8
│   ├── tracker.py        # SORT
│   ├── ocr.py            # EasyOCR adapter
│   ├── normalization.py  # Tunisian number plate normalization
│   ├── simulation.py     # Mock gate stream
│   ├── pipeline.py
│   ├── tests/
│   └── weights/          # Add trained plate detector weights here
├── assets/
├── design-reference/
└── package.json
```

## Requirements (Windows)

- Node.js 22 LTS or later supported by Vite 8.
- Rust stable toolchain and Tauri v2 Windows prerequisites (Microsoft C++ Build Tools and WebView2 Runtime).
- Python 3.11 recommended for OpenCV, PyTorch/Ultralytics and EasyOCR compatibility.

See the official Tauri prerequisite guide: https://v2.tauri.app/start/prerequisites/

## Setup

Run from the repository root in PowerShell:

```powershell
npm install
py -3.11 -m venv cv_engine\.venv
.\cv_engine\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
npm run cv:install
if (!(Test-Path .\cv_engine\.env)) { Copy-Item .\cv_engine\.env.example .\cv_engine\.env }
```

Start the Tauri app:

```powershell
npm run tauri dev
```

Open **Camera & Settings** and click **Start CV worker**. The worker can also be started in a separate PowerShell terminal:

```powershell
npm run cv
```

For the app-managed worker, set **Python executable** to `python` when the app is launched from an activated environment, or use the full path:

```text
C:\TunisANPR\cv_engine\.venv\Scripts\python.exe
```

Run the lightweight worker tests:

```powershell
npm run cv:test
```

## Simulation mode (default)

`SIMULATION_MODE=true` emits a generated gate feed and sample Tunisian plates without a physical camera or YOLO weights. This mode is for development and UI integration only; it must not be used to make real access-control decisions.

## Live camera / RTSP mode

1. Obtain/train a YOLOv8 model whose class detects license plates.
2. Place the model at `cv_engine/weights/license_plate.pt`.
3. In Camera & Settings, disable Simulation Mode and set Camera Source to `0`, a video file path, or an RTSP URL.
4. Save settings and restart the CV worker.

A generic YOLOv8 COCO model does **not** detect license plates. The separate optional COCO model is only useful for vehicle boxes. Install the live inference packages with `npm run cv:install-live` before switching to a real camera; EasyOCR may download its language data on first initialization. When camera/model initialization fails and fallback is enabled, the worker switches to Simulation Mode.

## Database and access-control notes

SQLite is created under the Tauri application data directory as `tunisanpr.sqlite3`. No external database server is required. Approval performs the registry upsert and access-log insert in one transaction. BLOCKED vehicles are rejected by the Rust database layer even if a frontend control is bypassed.

The barrier command returns explicit simulation feedback; it does not operate a physical relay, serial controller or HTTP gate actuator. A hardware adapter and deployment-specific safety validation are still required before real barrier operation.

## Snapshots and exports

Plate crops are saved under the Tauri app-data directory in `plate_snapshots/`; only snapshot paths are stored in `access_logs`. The Logs page loads snapshots through a Rust command restricted to that directory. CSV exports are written under the app-data `exports/` directory.

## Development worker vs installer packaging

The worker start/stop commands currently target the source-tree `cv_engine/` folder and are intended for local development. For a distributable installer, package a Python runtime and the CV worker as a signed Tauri sidecar/resource, ensure model/licence files are deployed correctly, and test the runtime paths on a clean Windows machine. Do not assume the development interpreter or `cv_engine/` source path exists after installation.

## Validation boundaries

Python unit/simulation tests can run without YOLO model weights. Live camera inference has not been validated without the target webcam/RTSP stream and a plate-specific trained model. The simulation barrier acknowledgement is not a physical barrier operation.
