# CV engine placeholder

The next implementation stage will add the Python sidecar modules:

- `detector.py`: OpenCV camera/video capture and YOLOv8 inference.
- `tracker.py`: SORT tracker adapter and stable track identifiers.
- `ocr.py`: EasyOCR inference and Tunisian plate normalization.
- `stream.py`: WebSocket event/frame transport to the Tauri frontend.
- `simulation.py`: deterministic mock detections when no camera or model weights are configured.

The Rust `get_system_status` command intentionally reports `cameraConnected: false` until the worker reports a healthy stream.
