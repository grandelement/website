"""Actual HTTP retrieval of synthetic MP4 bytes through the authorized importer.
Meta identity and permission response are fixtures; no third-party media fetched."""
import base64
import hashlib
import http.client
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"video-studio"))
import ge_sample_link as mod
assert mod.video_id("https://www.facebook.com/reel/123")=="123"
assert mod.video_id("https://www.facebook.com/watch?v=123")=="123"
assert not mod.allowed("https://facebook.com.evil.com/videos/123","page")
assert not mod.allowed("https://fbcdn.net.evil.com/file.mp4","media")
assert not mod.allowed("https://127.0.0.1/file.mp4","media")
with tempfile.TemporaryDirectory() as tmp:
    src=Path(tmp)/"fixture.mp4"
    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=black:s=64x64:r=10:d=1.5","-f","lavfi","-i","sine=frequency=997:duration=1.5","-c:v","mpeg4","-c:a","aac","-shortest",str(src)],check=True)
    calls=[]
    class Fixture(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def do_GET(self):
            calls.append(self.path)
            if self.path=="/graph":
                assert self.headers["Authorization"]=="Bearer fixture"
                data=json.dumps({"id":"123","name":"Synthetic clip","from":{"name":"Fixture creator"},"source":"https://video.fbcdn.net/fixture.mp4","created_time":"2026-01-01"}).encode()
                typ="application/json"
            else:data=src.read_bytes();typ="video/mp4"
            self.send_response(200);self.send_header("Content-Type",typ);self.end_headers();self.wfile.write(data)
    fixture=ThreadingHTTPServer(("127.0.0.1",0),Fixture)
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    def opener(url,kind,headers=None):
        from urllib.request import Request
        assert mod.allowed(url,kind)
        return urlopen(Request("http://127.0.0.1:%s/%s"%(fixture.server_port,"graph" if kind=="graph" else "media"),headers=headers or {}))
    real_import=mod.import_link
    mod.import_link=lambda url,token:real_import(url,token,opener)
    os.environ["GE_META_ACCESS_TOKEN"]="fixture"
    server=ThreadingHTTPServer(("127.0.0.1",0),mod.Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    def post(data,origin="https://grandelement.com"):
        c=http.client.HTTPConnection("127.0.0.1",server.server_port,timeout=30)
        c.request("POST","/sample-link",json.dumps(data),{"Content-Type":"application/json","Origin":origin})
        response=c.getresponse();status=response.status;data=json.loads(response.read());c.close();return status,data
    url="https://www.facebook.com/reel/123"
    assert post({"url":url,"authorized":False})[0]==400
    assert post({"url":url,"authorized":True},"https://evil.example")[0]==403
    assert not calls
    status,result=post({"url":url,"authorized":True})
    assert status==200,result
    m=result["metadata"];audio=base64.b64decode(result["audio"])
    assert m["creator"]=="Fixture creator"
    assert m["title"]=="Synthetic clip" and m["source_url"]==url and m["rights_status"]=="unreviewed"
    assert hashlib.sha256(audio).hexdigest()==m["sha256"]
    assert calls==["/graph","/media"]
    output=Path(tmp)/"prepared.mp3";output.write_bytes(audio)
    assert subprocess.check_output(["ffprobe","-v","error","-show_entries","stream=codec_name","-of","csv=p=0",str(output)],text=True).strip()=="mp3"
    assert len(audio)<src.stat().st_size*2
    os.environ.pop("GE_META_ACCESS_TOKEN")
    assert post({"url":url,"authorized":True})[0]==422
    server.shutdown();fixture.shutdown()
print("PASS: authorized origin and consent, real HTTP fixture retrieval, real video-to-MP3 FFmpeg extraction, metadata, checksum, missing-token failure.")
