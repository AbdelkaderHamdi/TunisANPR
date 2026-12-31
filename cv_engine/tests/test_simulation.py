import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import Settings
from simulation import SimulationFeed


class SimulationFeedTests(unittest.TestCase):
    def test_first_frame_contains_a_detection_and_plate_crop(self):
        settings = Settings()
        feed = SimulationFeed(settings)
        frame_b64, detection = feed.next()

        self.assertTrue(frame_b64)
        self.assertIsNotNone(detection)
        self.assertEqual(detection["type"], "detection")
        self.assertIn("TN", detection["plate"])
        self.assertTrue(detection["cropped_plate_b64"])
        self.assertGreaterEqual(detection["confidence"], 0)
        self.assertIn("track_id", detection)


if __name__ == "__main__":
    unittest.main()
