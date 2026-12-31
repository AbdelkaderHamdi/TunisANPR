import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from normalization import normalize_tunisian_plate


class TunisianPlateNormalizationTests(unittest.TestCase):
    def test_tn_format(self):
        self.assertEqual(normalize_tunisian_plate("214 tn 8492"), "214 TN 8492")

    def test_arabic_marker(self):
        self.assertEqual(normalize_tunisian_plate("٢١٤ تونس ٨٤٩٢"), "214 TN 8492")

    def test_arabic_letters_marker(self):
        self.assertEqual(normalize_tunisian_plate("214 ن ت 8492"), "214 TN 8492")

    def test_rs_format(self):
        self.assertEqual(normalize_tunisian_plate("092 rs 418"), "092 RS 418")

    def test_numeric_format(self):
        self.assertEqual(normalize_tunisian_plate("27-4816"), "27-4816")

    def test_unknown_is_not_guessed(self):
        self.assertEqual(normalize_tunisian_plate("ABC-123"), "ABC-123")


if __name__ == "__main__":
    unittest.main()
