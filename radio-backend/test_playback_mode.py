import unittest
from rotation_transitions import album_sort_key, playback_mode

class PlaybackModeTests(unittest.TestCase):
    def test_published_mode(self):
        self.assertEqual(playback_mode('album'), 'album')
        self.assertEqual(playback_mode('shuffle'), 'shuffle')
        self.assertEqual(playback_mode(None), 'shuffle')

    def test_album_order(self):
        rows = [
            {'album':'Love','path':'Love_10_Song.mp3'},
            {'album':'Aether','path':'Aether_01_Song.mp3'},
            {'album':'Love','path':'Love_02_Song.mp3'},
            {'album':'Fundamental Groove','path':'FG_04_Song.mp3'},
        ]
        self.assertEqual([x['path'] for x in sorted(rows,key=album_sort_key)],
                         ['FG_04_Song.mp3','Love_02_Song.mp3','Love_10_Song.mp3','Aether_01_Song.mp3'])

if __name__ == '__main__':
    unittest.main()
