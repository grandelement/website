"""Offline regression checks. Uses synthetic video, no Facebook account or model."""
import json,unittest,subprocess,tempfile,shutil
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import ge_batch_media as ge

class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)/'Videos'
        self.root.mkdir()
        self.file=self.root/'old.mp4'
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=blue:s=128x96:d=1','-f','lavfi','-i','anullsrc=r=44100:cl=mono','-shortest',str(self.file)],check=True)
        self.record=dict(id='old',source_url='https://www.facebook.com/reel/123/',transcript='existing',transcript_status='complete',transcript_source_sha256=ge.hashfile(self.file),download_source_metadata={'id':'123'})
        self.job=self.root.parent/'GE-job-old.json'
        self.job.write_text(json.dumps({'clips':[self.record]}))
        self.clip=dict(id='new',source_url='https://m.facebook.com/watch/?v=123&fs=e')
    def archive(self):
        return ge.Archive(self.root,self.root.parent/'GE-job-new.json')
    def runclip(self,archive,mode):
        archive.process(self.clip,mode,Path('.'),lambda:None)
    def test_move(self):
        self.file.rename(self.root/'renamed.mp4')
        self.runclip(self.archive(),'audit')
        self.assertEqual(self.clip['local_media_filename'],'renamed.mp4')
        self.assertEqual(self.clip['transcript'],'existing')
        self.assertFalse(list(self.root.glob('*.mp3')))
    def test_duplicate(self):
        shutil.copy(self.file,self.root/'extra.mp4')
        self.runclip(self.archive(),'audit')
        self.assertEqual(len(self.clip['matching_files']),2)
    def test_conflict(self):
        self.file.write_bytes(b'changed')
        self.clip['id']='old'
        with self.assertRaises(ValueError):self.runclip(self.archive(),'audit')
    def test_repeat(self):
        ar=self.archive()
        word=SimpleNamespace(start=0,end=.5,word='test')
        segment=SimpleNamespace(start=0,end=.5,words=[word],text='test')
        ar.model=SimpleNamespace(transcribe=lambda *a,**kw:([segment],SimpleNamespace(language='en')))
        with patch.object(ge,'fetch',side_effect=AssertionError):
            self.runclip(ar,'prepare')
            self.assertEqual(len(self.clip['transcript_words']),1)
            mp3=self.root/self.clip['radio_filename']
            stamp=mp3.stat().st_mtime_ns
            self.assertEqual(ge.probe(mp3)[1][0]['codec_name'],'mp3')
            (self.root.parent/'GE-job-done.json').write_text(json.dumps({'clips':[self.clip]}))
            self.clip=dict(id='repeat',source_url=self.record['source_url'])
            self.runclip(self.archive(),'prepare')
            self.assertEqual(stamp,mp3.stat().st_mtime_ns)
            self.assertEqual(self.clip['transcript'],'test')
            mp3.write_bytes(b'changed')
            self.runclip(self.archive(),'audit')
            self.assertEqual(self.clip['radio_status'],'failed')
    def test_new_share(self):
        self.clip['source_url']='https://www.facebook.com/share/r/abc/'
        with patch.object(ge,'fetch',return_value={'id':'123'}) as fetch:
            self.runclip(self.archive(),'details')
            fetch.assert_called_once_with(self.clip['source_url'])
        self.assertEqual(self.clip['local_media_filename'],'old.mp4')
    def test_sidecars(self):
        ar=self.archive()
        word=SimpleNamespace(start=0,end=.5,word='test')
        segment=SimpleNamespace(start=0,end=.5,words=[word],text='test')
        ar.model=SimpleNamespace(transcribe=lambda *a,**kw:([segment],SimpleNamespace(language='en')))
        with patch.object(ge,'fetch',side_effect=AssertionError):
            self.runclip(ar,'prepare')
        ge.sidecars(self.root,self.clip)
        folder=self.root/'new-metadata'
        self.assertEqual((folder/'Transcript.txt').read_text(),'test')
        self.assertIn('00:00:00,500',(folder/'Subtitles.srt').read_text())
        self.assertIn('WEBVTT',(folder/'Subtitles.vtt').read_text())
        self.assertEqual(json.loads((folder/'Metadata.json').read_text())['media_sha256'],ge.hashfile(self.file))
        self.assertTrue((folder/'Preview.jpg').stat().st_size)
        self.assertTrue((folder/'Source-and-Credits.txt').exists())
    def test_same_bytes(self):
        def fake(url,folder=None):
            if folder:shutil.copy(self.file,folder/'clip.mp4')
            return {'id':'456'}
        self.clip['source_url']='https://www.facebook.com/share/r/xyz/'
        with patch.object(ge,'fetch',side_effect=fake):
            self.assertEqual(self.archive().download(self.clip),ge.hashfile(self.file))
        self.assertEqual(len(list(self.root.glob('*.mp4'))),1)

if __name__=='__main__':unittest.main()
