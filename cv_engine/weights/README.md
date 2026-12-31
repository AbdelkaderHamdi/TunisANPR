# Model weights

Place your trained YOLOv8 license-plate detection model here as `license_plate.pt`
(or change `PLATE_MODEL_PATH` in `.env`). Model weights are intentionally not
committed to Git because they can be large and may have separate licensing terms.

An optional vehicle detector can be configured with `VEHICLE_MODEL_PATH`.
The live pipeline requires a plate detector and EasyOCR; vehicle detection is an
additional overlay/metadata feature. Without valid weights or an accessible camera,
the worker automatically falls back to the built-in simulation when enabled.
