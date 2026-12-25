import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import urllib.request
import numpy as np

root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("renderer",root/"video-studio/ge_render_screensaver.py")
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

class VideoContracts(unittest.TestCase):
 def test_silence_and_duration(self):
  # Silence only, no music or sound effect is generated or fetched.
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/"silence.wav";pcm=Path(d)/"samples.f32"
   subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","anullsrc=r=44100:cl=mono","-t","0.5",str(p)],check=True)
   self.assertEqual(r.decode_pcm(p,pcm),22050)
   data=np.memmap(pcm,dtype="<f4",mode="r");analyzer=r.MeasuredFFT(data)
   for t in (-.1,0,.1,.49,.5,1):
    self.assertEqual(analyzer.frame(t),[0]*1024)
 def test_local_assets_no_traversal(self):
  with tempfile.TemporaryDirectory() as d:
   base=Path(d);path=base/"test.jpg";path.write_bytes(b"fixture")
   self.assertEqual(r.local_path(base,"test.jpg",r.IMAGES),path)
   with self.assertRaises(ValueError):r.local_path(base,"../test.jpg",r.IMAGES)
   with self.assertRaises(FileNotFoundError):r.local_path(base,"missing.mp3",r.AUDIO)
   with r.server(path,path) as (url,bg,logo):
    self.assertEqual(urllib.request.urlopen(bg).read(),b"fixture")
    with urllib.request.urlopen(url+"/radio/") as response:
     self.assertEqual(response.status,200);response.read()
    for endpoint in ("/ge-music/music/anything.mp3","/.git/config","/backroom/index.html"):
     with self.assertRaises(urllib.error.HTTPError):urllib.request.urlopen(url+endpoint)
 def test_job_validation(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/"job.json"
   config=json.loads((root/"config/site-live.json").read_text())
   settings={"effect":"rainbow","reach":100,"intro":3,"outro":"auto","title":True,"title_seconds":12,"fit":False,"width":1920,"height":1080,"fps":30,"profile":config["visual"]["sunEQ"]}
   q={"schema":"ge-video-job-v1","settings":settings,"tracks":[{"path":"ge-music/music/GE/track.wav","title":"Track","album":"GE","background":"ge-images/images/bg.jpg","logo":"ge-images/images/logo.jpg"}]}
   p.write_text(json.dumps(q));self.assertEqual(r.read_job(p)[0]["effect"],"rainbow")
   q["settings"]["outro"]=-1;p.write_text(json.dumps(q))
   with self.assertRaises(ValueError):r.read_job(p)
if __name__=="__main__":unittest.main()
