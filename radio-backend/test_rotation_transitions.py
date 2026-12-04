import unittest

from rotation_transitions import normalize_crossfade, transition_seconds, render_playlist


class RotationTransitionsTest(unittest.TestCase):
    def test_normalization(self):
        for value, expected in [(None, 8), (float('nan'), 8), (99, 30), (-2, 0), (15, 15)]:
            self.assertEqual(normalize_crossfade(value), expected)

    def test_transition(self):
        song, ident = {'kind': 'song'}, {'kind': 'station_id'}
        for outgoing, incoming, ordinary, expected in [(song,song,8,8), (song,ident,8,1), (ident,song,8,1), (ident,song,0,0)]:
            self.assertEqual(transition_seconds(outgoing, incoming, ordinary), expected)

    def test_render_preserves_boundaries_and_metadata(self):
        song = {'kind':'song','path':'ge-music/music/A B.mp3','title':'A "B"','ascap_work_id':'123'}
        ident = {'kind':'station_id','path':'id.mp3'}
        temp = {'kind':'temp_upload','path':'/app/runtime/uploads/x.wav'}
        lines = render_playlist([song,song,ident,temp], 'abc', 8).splitlines()
        self.assertIn('liq_fade_in="8.0"', lines[1])
        self.assertIn('liq_fade_out="8.0"', lines[1])
        self.assertIn('liq_fade_in="8.0"', lines[2])
        self.assertIn('liq_fade_out="1.0"', lines[2])
        self.assertIn('liq_fade_in="1.0"', lines[3])
        self.assertIn('liq_fade_out="1.0"', lines[3])
        self.assertIn('liq_fade_in="1.0"', lines[4])
        self.assertTrue(lines[4].endswith('/app/runtime/uploads/x.wav'))
        self.assertIn('ascap_work_id="123"', lines[1])
        self.assertIn('A%20B.mp3', lines[1])
        self.assertIn(r'A \"B\"', lines[1])


if __name__ == '__main__':
    unittest.main()
