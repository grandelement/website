#!/usr/bin/env python3
"""Local-only authorized Facebook video importer using the GE sample FFmpeg engine."""
import argparse
import base64
import json
import os
import re
import shutil
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urljoin, urlparse, parse_qs
from urllib.request import Request, build_opener, HTTPRedirectHandler
from ge_sample_prepare import prepare

ORIGINS = {"https://grandelement.com", "https://www.grandelement.com"}
HOST, PORT = "127.0.0.1", 8766
MAX_BYTES = 128 * 1024 * 1024
BUSY = threading.Lock()

def allowed(url, kind):
    u = urlparse(url)
    host = (u.hostname or "").lower()
    if u.scheme != "https" or u.username or u.password or u.port not in (None,443):
        return False
    if kind == "page":
        return host in {"facebook.com","www.facebook.com","m.facebook.com","fb.watch"}
    if kind == "graph":
        return host == "graph.facebook.com"
    return host == "fbcdn.net" or host.endswith(".fbcdn.net") or host.endswith(".fbsbx.com")

class SafeRedirect(HTTPRedirectHandler):
    def __init__(self, kind):
        self.kind = kind
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl, self.kind):
            raise ValueError("Facebook redirected outside the permitted service")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def open_meta(url, kind, headers=None):
    if not allowed(url, kind):
        raise ValueError("Unsupported Facebook URL")
    return build_opener(SafeRedirect(kind)).open(Request(url,headers=headers or {}),timeout=30)

def video_id(url):
    p = urlparse(url)
    if not allowed(url,"page"):
        raise ValueError("Paste an HTTPS Facebook video link")
    m = re.search(r"/(?:videos|reel|reels)/(\d+)(?:/|$)",p.path)
    if m:return m.group(1)
    q = parse_qs(p.query).get("v",[""])[0]
    return q if re.fullmatch(r"\d+",q) else None

def resolve(url, token, opener=open_meta):
    if not token:
        raise ValueError("Configure a Meta Graph API access token in the local helper")
    vid = video_id(url)
    if not vid:
        # Only follow official redirects; never scrape media or bypass login.
        with opener(url,"page") as response:
            vid = video_id(response.geturl())
        if not vid:
            raise ValueError("This share link did not resolve to a video ID. Open the video and copy its canonical /videos/ or /reel/ link.")
    version = os.environ.get("GE_META_GRAPH_VERSION","v23.0")
    if not re.fullmatch(r"v\d+\.\d+",version):
        raise ValueError("Invalid Meta Graph API version")
    endpoint = "https://graph.facebook.com/"+version+"/"+vid+"?"+urlencode({"fields":"id,name,description,created_time,source,from"})
    try:
        with opener(endpoint,"graph",{"Authorization":"Bearer "+token}) as response:
            data = json.loads(response.read(1024*1024))
    except HTTPError as exc:
        raise ValueError("Meta denied access to this video (HTTP %s). Use a video your token is authorized to access."%exc.code) from None
    source = data.get("source")
    if not source or not allowed(source,"media"):
        raise ValueError("Meta did not provide an authorized downloadable video source")
    return data

def import_link(url, token, opener=open_meta):
    meta=resolve(url,token,opener)
    with tempfile.TemporaryDirectory(prefix="ge-link-") as tmp:
        root=Path(tmp);source=root/"facebook-video.mp4"
        with opener(meta["source"],"media") as response, source.open("wb") as dest:
            ctype=response.headers.get("Content-Type","").split(";")[0].lower()
            if not (ctype.startswith("video/") or ctype=="application/octet-stream"):
                raise ValueError("Facebook returned a webpage, not video bytes")
            total=0
            while True:
                chunk=response.read(1024*1024)
                if not chunk:break
                total+=len(chunk)
                if total>MAX_BYTES:raise ValueError("Video exceeds the 128 MB import limit")
                dest.write(chunk)
        if not total:raise ValueError("Facebook returned an empty video")
        with source.open("rb") as check:
            if check.read(8)[4:8] != b"ftyp":raise ValueError("Facebook did not return an MP4 video container")
        # Bound decoding duration before invoking the shared FFmpeg engine.
        from ge_sample_prepare import audio_duration
        duration=audio_duration(source)
        if not 0<duration<=600:raise ValueError("Video must be no longer than ten minutes")
        info=prepare(source,root,format="mp3")
        path=root/info["media_file"]
        info.update(title=str(meta.get("name") or "Facebook video "+str(meta.get("id","")))[:220],
                    description=str(meta.get("description") or "")[:3000],
                    creator=str((meta.get("from") or {}).get("name") or "")[:180],
                    createdAt=meta.get("created_time"),source_url=url)
        info["analysis"]["facebook_video_id"]=str(meta.get("id",""))
        return {"metadata":info,"audio":base64.b64encode(path.read_bytes()).decode("ascii")}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def permitted(self):
        return self.headers.get("Host") in {f"{HOST}:{self.server.server_port}",f"localhost:{self.server.server_port}"} and self.headers.get("Origin") in ORIGINS
    def send_json(self,status,data):
        body=json.dumps(data).encode()
        self.send_response(status)
        if self.permitted():
            self.send_header("Access-Control-Allow-Origin",self.headers["Origin"])
            self.send_header("Vary","Origin")
            self.send_header("Access-Control-Allow-Methods","POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers","Content-Type")
            self.send_header("Access-Control-Allow-Private-Network","true")
        self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers();self.wfile.write(body)
    def do_OPTIONS(self):
        self.send_json(200 if self.permitted() else 403,{"ok":self.permitted()})
    def do_POST(self):
        if not self.permitted():return self.send_json(403,{"error":"Unapproved origin"})
        if self.path!="/sample-link":return self.send_json(404,{"error":"Unknown route"})
        if self.headers.get("Content-Type","").split(";")[0]!="application/json":
            return self.send_json(415,{"error":"JSON required"})
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<=8192:raise ValueError("Invalid request size")
            data=json.loads(self.rfile.read(n))
            if data.get("authorized") is not True:raise ValueError("Confirm authorization before importing")
            url=data.get("url")
            if not isinstance(url,str) or not allowed(url,"page"):raise ValueError("A Facebook video URL is required")
        except (ValueError,AttributeError,TypeError):
            return self.send_json(400,{"error":"Valid Facebook video URL and authorization required"})
        if not BUSY.acquire(blocking=False):return self.send_json(409,{"error":"Another import is running"})
        try:
            result=import_link(url,os.environ.get("GE_META_ACCESS_TOKEN",""))
            self.send_json(200,result)
        except ValueError as exc:self.send_json(422,{"error":str(exc)})
        except (HTTPError,URLError,TimeoutError):self.send_json(502,{"error":"Facebook media retrieval failed or timed out"})
        except Exception:self.send_json(500,{"error":"FFmpeg preparation failed; verify the local installation and source audio"})
        finally:BUSY.release()

if __name__=="__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise SystemExit("FFmpeg and FFprobe must be installed")
    print(f"GE sample link helper ready at http://{HOST}:{PORT}; keep this window open.",flush=True)
    ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
