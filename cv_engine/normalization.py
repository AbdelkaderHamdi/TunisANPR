"""Normalize OCR output into the TunisANPR plate display conventions."""
from __future__ import annotations

import re

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def normalize_tunisian_plate(raw_text: str) -> str:
    """Normalize whitespace, Arabic markers and common Tunisian plate shapes.

    Recognized display shapes:
      - 214 TN 8492
      - 123 RS 456
      - 12-3456

    Unknown text is returned uppercased with normalized spacing rather than
    inventing missing characters.
    """
    if not raw_text:
        return ""

    text = raw_text.translate(_ARABIC_DIGITS).upper().strip()
    text = text.replace("تونس", " TN ")
    # OCR reading order can vary for right-to-left Arabic characters.
    text = re.sub(r"ن\s*ت|ت\s*ن", " TN ", text)
    display_text = re.sub(r"[^A-Z0-9\u0600-\u06FF-]+", " ", text)
    display_text = re.sub(r"\s+", " ", display_text).strip()
    compact = re.sub(r"[^A-Z0-9\u0600-\u06FF]", "", display_text)

    match = re.fullmatch(r"(\d{2,3})TN(\d{3,4})", compact)
    if match:
        return f"{match.group(1)} TN {match.group(2)}"

    match = re.fullmatch(r"(\d{2,3})RS(\d{2,4})", compact)
    if match:
        return f"{match.group(1)} RS {match.group(2)}"

    match = re.fullmatch(r"(\d{2})(\d{4})", compact)
    if match:
        return f"{match.group(1)}-{match.group(2)}"

    # Keep meaningful Arabic/Latin text when it does not match a known pattern.
    return display_text
