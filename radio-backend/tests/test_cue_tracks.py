import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "radio-backend"))
from cue_tracks import radio_cue_index, cue_source


class CueTracksTests(unittest.TestCase):
    def test_journey_part_two_uses_master_and_exact_bounds(self):
        manifest = json.loads((ROOT / "radio/manifest.json").read_text())
        durations = json.loads((ROOT / "radio/track-durations.json").read_text())
        master = next(path for path in manifest["cueTracks"] if path.endswith("Aether_01-The Journey.mp3"))
        part = manifest["cueTracks"][master][1]["store_path"]
        cue = radio_cue_index(manifest, durations)[part]
        self.assertEqual((cue["cue_start_ms"], cue["cue_end_ms"], cue["duration_ms"]), (347250, 653250, 306000))
        fields = []
        self.assertEqual(cue_source({"path": part, **cue}, fields), master)
        self.assertIn('liq_cue_in="347.250"', fields)
        self.assertIn('liq_cue_out="653.250"', fields)

    def test_regular_song_keeps_source(self):
        fields = []
        self.assertEqual(cue_source({"path": "ordinary.mp3"}, fields), "ordinary.mp3")
        self.assertEqual(fields, [])
