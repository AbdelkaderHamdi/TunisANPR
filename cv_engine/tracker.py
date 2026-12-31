"""SORT multi-object tracker (Kalman filtering + Hungarian assignment).

The implementation follows the SORT tracking approach: predict existing tracks,
associate detections by IoU, correct matched Kalman filters, then age unmatched
tracks. It is intentionally kept local so the worker does not depend on a
separate tracker repository.
"""
from __future__ import annotations

from typing import Iterable

import numpy as np


def _bbox_to_measurement(bbox: np.ndarray) -> np.ndarray:
    x1, y1, x2, y2 = bbox[:4]
    width = max(1.0, x2 - x1)
    height = max(1.0, y2 - y1)
    center_x = x1 + width / 2.0
    center_y = y1 + height / 2.0
    return np.array([[center_x], [center_y], [width * height], [width / height]])


def _state_to_bbox(state: np.ndarray) -> np.ndarray:
    width = np.sqrt(max(1.0, state[2] * state[3]))
    height = max(1.0, state[2] / max(width, 1e-6))
    return np.array([
        state[0] - width / 2.0,
        state[1] - height / 2.0,
        state[0] + width / 2.0,
        state[1] + height / 2.0,
    ])


def _iou_matrix(detections: np.ndarray, trackers: np.ndarray) -> np.ndarray:
    if len(detections) == 0 or len(trackers) == 0:
        return np.zeros((len(detections), len(trackers)), dtype=float)
    matrix = np.zeros((len(detections), len(trackers)), dtype=float)
    for d, det in enumerate(detections):
        xx1 = np.maximum(det[0], trackers[:, 0])
        yy1 = np.maximum(det[1], trackers[:, 1])
        xx2 = np.minimum(det[2], trackers[:, 2])
        yy2 = np.minimum(det[3], trackers[:, 3])
        width = np.maximum(0.0, xx2 - xx1)
        height = np.maximum(0.0, yy2 - yy1)
        intersection = width * height
        det_area = max(0.0, (det[2] - det[0]) * (det[3] - det[1]))
        tracker_area = np.maximum(
            0.0, (trackers[:, 2] - trackers[:, 0]) * (trackers[:, 3] - trackers[:, 1])
        )
        matrix[d] = intersection / np.maximum(det_area + tracker_area - intersection, 1e-6)
    return matrix


class _KalmanTrack:
    _next_id = 1

    def __init__(self, detection: np.ndarray) -> None:
        from filterpy.kalman import KalmanFilter

        self.kf = KalmanFilter(dim_x=7, dim_z=4)
        self.kf.F = np.array([
            [1, 0, 0, 0, 1, 0, 0],
            [0, 1, 0, 0, 0, 1, 0],
            [0, 0, 1, 0, 0, 0, 1],
            [0, 0, 0, 1, 0, 0, 0],
            [0, 0, 0, 0, 1, 0, 0],
            [0, 0, 0, 0, 0, 1, 0],
            [0, 0, 0, 0, 0, 0, 1],
        ], dtype=float)
        self.kf.H = np.array([
            [1, 0, 0, 0, 0, 0, 0],
            [0, 1, 0, 0, 0, 0, 0],
            [0, 0, 1, 0, 0, 0, 0],
            [0, 0, 0, 1, 0, 0, 0],
        ], dtype=float)
        self.kf.R[2:, 2:] *= 10.0
        self.kf.P[4:, 4:] *= 1000.0
        self.kf.P *= 10.0
        self.kf.Q[-1, -1] *= 0.01
        self.kf.Q[4:, 4:] *= 0.01
        self.kf.x[:4] = _bbox_to_measurement(detection[:4])
        self.track_id = _KalmanTrack._next_id
        _KalmanTrack._next_id += 1
        self.time_since_update = 0
        self.hits = 1
        self.hit_streak = 1
        self.age = 0
        self.confidence = float(detection[4]) if len(detection) > 4 else 0.0

    def predict(self) -> np.ndarray:
        if self.kf.x[6] + self.kf.x[2] <= 0:
            self.kf.x[6] *= 0.0
        self.kf.predict()
        self.age += 1
        if self.time_since_update > 0:
            self.hit_streak = 0
        self.time_since_update += 1
        return _state_to_bbox(self.kf.x[:, 0])

    def update(self, detection: np.ndarray) -> None:
        self.time_since_update = 0
        self.hits += 1
        self.hit_streak += 1
        self.confidence = float(detection[4]) if len(detection) > 4 else self.confidence
        self.kf.update(_bbox_to_measurement(detection[:4]))

    def result(self) -> np.ndarray:
        return np.concatenate((_state_to_bbox(self.kf.x[:, 0]), [self.track_id, self.confidence]))


class Sort:
    """Simple Online and Realtime Tracking manager."""

    def __init__(self, max_age: int = 12, min_hits: int = 2, iou_threshold: float = 0.25) -> None:
        self.max_age = max_age
        self.min_hits = min_hits
        self.iou_threshold = iou_threshold
        self.frame_count = 0
        self.trackers: list[_KalmanTrack] = []

    def update(self, detections: Iterable[Iterable[float]]) -> np.ndarray:
        dets = np.asarray(list(detections), dtype=float)
        if dets.size == 0:
            dets = np.empty((0, 5), dtype=float)
        else:
            dets = dets.reshape((-1, 5))

        self.frame_count += 1
        predicted = np.asarray([track.predict() for track in self.trackers], dtype=float)
        if predicted.size == 0:
            predicted = np.empty((0, 4), dtype=float)

        ious = _iou_matrix(dets[:, :4], predicted)
        matched: list[tuple[int, int]] = []
        unmatched_dets = set(range(len(dets)))
        unmatched_tracks = set(range(len(self.trackers)))
        if ious.size:
            from scipy.optimize import linear_sum_assignment

            rows, cols = linear_sum_assignment(-ious)
            for row, col in zip(rows.tolist(), cols.tolist()):
                if ious[row, col] < self.iou_threshold:
                    continue
                matched.append((row, col))
                unmatched_dets.discard(row)
                unmatched_tracks.discard(col)

        for det_index, track_index in matched:
            self.trackers[track_index].update(dets[det_index])
        for det_index in sorted(unmatched_dets):
            self.trackers.append(_KalmanTrack(dets[det_index]))

        output = []
        survivors = []
        for track in self.trackers:
            if track.time_since_update <= self.max_age:
                survivors.append(track)
            if track.time_since_update == 0 and (
                track.hit_streak >= self.min_hits or self.frame_count <= self.min_hits
            ):
                output.append(track.result())
        self.trackers = survivors
        return np.asarray(output, dtype=float).reshape((-1, 6)) if output else np.empty((0, 6), dtype=float)
