#!/usr/bin/env python3
"""GE Video Studio: offline frame capture of the REAL Radio EQ.
Only explicit, local existing recordings are analyzed and included in output.
No music fetches, stream connections, login credentials, or always-on service.
"""
import argparse
import contextlib
import functools
import http.server
import json
import math
import mimetypes
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import urllib.parse

ROOT = Path(__file__).resolve().parent.parent
RATE, FFT = 44100, 2048
EFFECTS = {"rainbow", "spectrum", "aurora", "rainbow-aurora"}
SIZES = {(3840,2160), (1920,1080), (1280,720), (1080,1920)}
AUDIO = {".mp3",".m4a",".wav",".ogg",".flac"}
IMAGES = {".png",".jpg",".jpeg",".webp",".gif",".svg",".avif"}

def number(value, lo, hi, key):
    if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not lo <= value <= hi:
        raise ValueError(f"Invalid {key}: {value!r}")
    return value

def local_path(root, rel, allowed):
    if not isinstance(rel,str) or not rel or "\\" in rel or any(x in {"","..","."} for x in rel.split("/")):
        raise ValueError(f"Invalid catalog path: {rel!r}")
    base = root.resolve()
    resolved = (base/rel).resolve()
    if not resolved.is_relative_to(base) or resolved.suffix.lower() not in allowed or not resolved.is_file():
        raise FileNotFoundError(f"Local file missing or outside the selected folder: {rel}")
    return resolved

def image_override(value):
    if not value:
        return None
    p=Path(value).expanduser().resolve()
    if p.suffix.lower() not in IMAGES or not p.is_file():
        raise ValueError(f"Invalid local image: {value}")
    return p

def read_job(path):
    data=json.loads(Path(path).read_text(encoding="utf-8"))
    if data.get("schema")!="ge-video-job-v1":raise ValueError("Not a GE video job.")
    settings=data["settings"]
    if settings.get("universe") or (settings.get("automation") or {}).get("morph") or (settings.get("automation") or {}).get("hueSeconds"):
        raise ValueError("Use the Studio fixed-frame exporter for end scenes or EQ automation; CPU desktop renderer does not yet implement those features.")
    if settings.get("effect") not in EFFECTS:raise ValueError("Invalid effect.")
    number(settings["reach"],1,100,"reach");number(settings["intro"],0,60,"intro")
    if settings["outro"] in {"logo","fade","settle"}:
        ending=settings["ending"]
        number(ending["zoom"],.1,60,"zoom");number(ending["hold"],0,60,"hold");number(ending["fade"],.1,60,"fade");number(ending["settle"],1,180,"settle")
    elif settings["outro"]!="auto":number(settings["outro"],0,600,"outro")
    number(settings["title_seconds"],1,120,"title duration")
    if (settings["width"],settings["height"]) not in SIZES or settings["fps"] not in {30,60}:
        raise ValueError("Unsupported dimensions or frame rate.")
    if not isinstance(settings.get("profile",{}).get("profiles"),dict):raise ValueError("Missing Radio EQ profile.")
    if not isinstance(settings.get("fit"),bool) or not isinstance(settings.get("title"),bool):raise ValueError("Invalid display settings.")
    tracks=data["tracks"]
    if not isinstance(tracks,list) or not tracks:raise ValueError("No selected songs.")
    seen=set()
    for t in tracks:
        p=t["path"]
        if not p.startswith("ge-music/music/") or p in seen:raise ValueError("Invalid or duplicate recording.")
        if any(not isinstance(t.get(k),str) or not t[k] for k in ("path","title","album","background","logo")):raise ValueError("Incomplete recording metadata.")
        seen.add(p)
    return settings,tracks

def safe_name(value):
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]',"_",value).strip(" .")[:110] or "Untitled"

class LocalAssets(http.server.SimpleHTTPRequestHandler):
    """Source files only; explicitly mapped private image assets.
    Never serve music, other media, .git, or secrets."""
    def __init__(self,*args,assets,**kwargs):
        self.assets=assets
        super().__init__(*args,directory=str(ROOT),**kwargs)
    def log_message(self,*args):pass
    def do_GET(self):
        path=urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path in self.assets:
            file=self.assets[path];self.send_response(200)
            self.send_header("Content-Type",mimetypes.guess_type(file)[0] or "application/octet-stream")
            self.send_header("Content-Length",str(file.stat().st_size));self.end_headers()
            try:
                with file.open("rb") as stream:shutil.copyfileobj(stream,self.wfile)
            except (BrokenPipeError,ConnectionResetError):pass
            return
        if path=="/radio/":path="/radio/index.html"
        root_assets={"/ge-device-view.js","/ge-accessibility.js","/ge-accessibility.css","/ge-vault-client.js"}
        if (path not in root_assets and not path.startswith(("/radio/","/config/","/shared/","/scripts/","/ge-images/","/modules/"))) or Path(path).suffix.lower() not in {".html",".js",".css",".json",".woff",".woff2",*IMAGES}:
            self.send_error(404);return
        if any(x.startswith(".") for x in path.split("/") if x):
            self.send_error(404);return
        file=(ROOT/path.lstrip("/")).resolve()
        if not file.is_relative_to(ROOT) or not file.is_file():self.send_error(404);return
        self.path=urllib.parse.quote(path,safe="/")
        super().do_GET()
    def do_HEAD(self):self.send_error(405)
    def list_directory(self,path):self.send_error(403);return None

@contextlib.contextmanager
def server(background,logo):
    assets={"/__ge_video_assets/background/"+background.name:background,
            "/__ge_video_assets/logo/"+logo.name:logo}
    handler=functools.partial(LocalAssets,assets=assets)
    listener=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler)
    worker=threading.Thread(target=listener.serve_forever,daemon=True);worker.start()
    try:
        base=f"http://127.0.0.1:{listener.server_port}"
        yield (base,*(base+urllib.parse.quote(k,safe="/") for k in assets))
    finally:listener.shutdown();listener.server_close();worker.join()

def decode_pcm(source,dest):
    subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(source),"-map","0:a:0","-vn","-ac","1","-ar",str(RATE),"-f","f32le",str(dest)],check=True)
    size=dest.stat().st_size
    if size==0 or size%4:raise ValueError("Audio decoder returned invalid or empty PCM.")
    return size//4

class MeasuredFFT:
    def __init__(self,pcm):
        import numpy as np
        self.np=np;self.pcm=pcm;self.smoothed=np.zeros(FFT//2,dtype=float)
        # Web Audio's Blackman window, FFT size and dB normalization.
        n=np.arange(FFT)/FFT
        self.window=.42-.5*np.cos(2*np.pi*n)+.08*np.cos(4*np.pi*n)
    def frame(self,t):
        np=self.np
        if t<0 or t>=len(self.pcm)/RATE:
            self.smoothed.fill(0);return [0]*(FFT//2)
        end=min(len(self.pcm),int(t*RATE));start=max(0,end-FFT)
        window=np.zeros(FFT);window[FFT-(end-start):]=self.pcm[start:end]
        spectrum=np.abs(np.fft.rfft(window*self.window))[:FFT//2]/FFT
        self.smoothed=.25*self.smoothed+.75*spectrum
        db=20*np.log10(np.maximum(self.smoothed,1e-12))
        return np.clip((db+95)*255/71,0,255).astype(np.uint8).tolist()

def render(browser,settings,track,source,background,logo,target,replace=False,round_logo=True):
    import numpy as np
    if target.exists() and not replace:raise FileExistsError(f"Already exists: {target} (use --replace to overwrite)")
    target.parent.mkdir(parents=True,exist_ok=True)
    partial=target.with_name(target.stem+".partial.mp4")
    if partial.exists():raise FileExistsError(f"Remove or rename prior partial output: {partial}")
    width,height,fps=(settings[k] for k in ("width","height","fps"))
    intro=round(settings["intro"]*fps)/fps
    automatic=settings["outro"]=="auto"
    timed_ending=settings["outro"] in {"logo","fade","settle"}
    ending={**settings["ending"],"mode":settings["outro"]} if timed_ending else None
    ending_duration=(ending["zoom"]+ending["hold"]+ending["fade"] if ending["mode"]=="logo" else ending["fade"] if ending["mode"]=="fade" else ending["settle"]+1) if timed_ending else (600 if automatic else settings["outro"])
    with tempfile.TemporaryDirectory(prefix="ge-video-") as temp:
        pcm_path=Path(temp)/"audio.f32"
        samples=decode_pcm(source,pcm_path)
        duration=samples/RATE
        pcm=np.memmap(pcm_path,dtype="<f4",mode="r")
        measured=MeasuredFFT(pcm)
        context=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,service_workers="block",reduced_motion="reduce")
        encoder=None
        try:
            with server(background,logo) as (base,bg,sun):
                page=context.new_page()
                page.add_init_script("window.__GE_VIDEO_RENDER_LOCAL__=true; localStorage.setItem('GE_RADIO_LANDSCAPE_VIEW_V2','player')")
                # Never contact any external origin, music path or service.
                page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base+"/") and "/ge-music/" not in r.request.url else r.abort())
                page.goto(base+"/radio/",wait_until="domcontentloaded",timeout=30000)
                page.wait_for_function("window.GEVideoFrame && window.GELiveAudioEQ",timeout=30000)
                page.evaluate("options=>window.GEVideoFrame.prepare(options)",
                    {"effect":settings["effect"],"reach":settings["reach"],"profile":settings["profile"],"overrides":settings.get("overrides"),"blend":settings.get("blend"),"background":bg,"logo":sun,
                     "fit":settings["fit"],"roundLogo":round_logo,"iconScale":settings.get("iconScale",1),"title":track["title"] if settings["title"] else "","ending":ending})
                # Assert both images decoded and local Radio's actual sun is centered.
                page.evaluate("""() => {
                    const bg=document.getElementById('bgImage'),sun=document.getElementById('geFloatingSun'),logo=document.getElementById('geFloatingSunImg');
                    const r=sun.getBoundingClientRect();
                    if(!bg.naturalWidth||!logo.naturalWidth||r.width<=0||Math.abs(r.x+r.width/2-innerWidth/2)>2||Math.abs(r.y+r.height/2-innerHeight/2)>2||
                       getComputedStyle(bg.parentElement).display==='none')throw Error('Video layout verification failed');
                }""")
                # Encode video frames sequentially. Then mux the original soundtrack
                # at the verified frame count, avoiding FFmpeg's -shortest audio
                # buffering extending the file past its final visible frame.
                video_only=Path(temp)/"frames.mp4"
                command=["ffmpeg","-nostdin","-v","error","-n","-f","image2pipe","-framerate",str(fps),"-vcodec","png","-i","pipe:0",
                         "-map","0:v:0","-c:v","libx264","-preset","fast","-crf","19","-pix_fmt","yuv420p",str(video_only)]
                encoder=subprocess.Popen(command,stdin=subprocess.PIPE)
                stop=int(math.ceil((intro+duration+ending_duration)*fps))+(2 if timed_ending else 0)
                song_end=math.ceil((intro+duration)*fps)
                minimum_end=max(song_end,1)
                frames=0
                for i in range(stop):
                    seconds=i/fps;audio_time=seconds-intro
                    progress=seconds/settings["title_seconds"] if audio_time<duration else -1
                    result=page.evaluate("(x)=>window.GEVideoFrame.frame(x)",{"ms":seconds*1000,"bins":measured.frame(audio_time),"titleProgress":progress,"outroElapsed":audio_time-duration,"introOpacity":min(1,seconds/max(.0001,min(intro,settings.get("introFade",0)))) if min(intro,settings.get("introFade",0))>0 else 1})
                    encoder.stdin.write(page.screenshot(type="png",animations="allow"))
                    frames+=1
                    if i%fps==0:print(f"{track['title']}: {seconds:.0f}s / audio {duration:.0f}s",flush=True)
                    if (automatic and i>=minimum_end and not result["tail"]) or (timed_ending and result.get("finished")):break
                else:
                    if automatic and result["tail"]:raise RuntimeError("Effects still visible after 600 seconds. Adjust speed or choose a manual outro.")
                encoder.stdin.close()
                if encoder.wait()!=0 or not video_only.is_file():raise RuntimeError("FFmpeg failed to encode video.")
                subprocess.run(["ffmpeg","-nostdin","-v","error","-n","-i",str(video_only),"-i",str(source),"-map","0:v:0","-map","1:a:0",
                                "-af",f"adelay={round(intro*1000)}:all=1,apad","-t",f"{frames/fps:.9f}",
                                "-c:v","copy","-c:a","aac","-b:a","320k","-movflags","+faststart",str(partial)],check=True)
                if not partial.is_file():raise RuntimeError("FFmpeg failed to mux the soundtrack.")
                # Verify output has both video and audio and the intended image dimensions.
                probe=subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(partial)],text=True)
                meta=json.loads(probe);video=next(x for x in meta["streams"] if x["codec_type"]=="video")
                if (video["width"],video["height"])!=(width,height) or not any(x["codec_type"]=="audio" for x in meta["streams"]):raise RuntimeError("Output verification failed.")
                actual=float(meta["format"]["duration"])
                if abs(actual-frames/fps)>.15:raise RuntimeError(f"Output duration mismatch: {actual:.3f}s vs {frames/fps:.3f}s")
                if target.exists() and not replace:raise FileExistsError(target)
                os.replace(partial,target)
                print(f"Saved {target} · {actual:.1f}s",flush=True)
        finally:
            if encoder and encoder.poll() is None:
                if encoder.stdin and not encoder.stdin.closed:encoder.stdin.close()
                encoder.terminate();encoder.wait()
            context.close()
            del measured,pcm
            if partial.exists():partial.unlink()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--job",required=True,type=Path)
    parser.add_argument("--music-root",type=Path,default=ROOT,help="Local GE repository folder containing ge-music/ (and optionally ge-images/)")
    parser.add_argument("--output-dir",type=Path,required=True,help="Local output folder, including Google Drive for desktop if available")
    parser.add_argument("--background",help="Optional custom local image for the selected batch")
    parser.add_argument("--logo",help="Optional custom local logo for the batch")
    parser.add_argument("--square-logo",action="store_true",help="Keep custom logo's original shape")
    parser.add_argument("--replace",action="store_true",help="Explicitly replace existing MP4 files")
    parser.add_argument("--validate",action="store_true",help="Validate the full job and local files without opening browser or rendering")
    parser.add_argument("--browser",help="Optional installed Chromium/Chrome executable")
    args=parser.parse_args()
    settings,tracks=read_job(args.job)
    bg=image_override(args.background);logo=image_override(args.logo)
    jobs=[]
    for track in tracks:
        source=local_path(args.music_root,track["path"],AUDIO)
        def asset(rel):
            try:return local_path(args.music_root,rel,IMAGES)
            except FileNotFoundError:return local_path(ROOT,rel,IMAGES)
        background=bg or asset(track["background"]);center=logo or asset(track["logo"])
        # Filename includes original track stem to avoid album-name collisions.
        target=args.output_dir/safe_name(track["album"])/(safe_name(Path(track["path"]).stem)+".mp4")
        jobs.append((track,source,background,center,target))
    if len(set(x[-1] for x in jobs))!=len(jobs):raise ValueError("Output filenames collide; adjust job names.")
    if args.validate:
        print(f"Validated {len(jobs)} local recording(s). No audio or video rendered.");return
    from playwright.sync_api import sync_playwright
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):raise RuntimeError("Install FFmpeg and FFprobe first.")
    with sync_playwright() as p:
        options={"headless":True,"args":["--disable-gpu","--disable-accelerated-2d-canvas","--disable-dev-shm-usage"]}
        if args.browser:options["executable_path"]=args.browser
        browser=p.chromium.launch(**options)
        try:
            for track,source,background,center,target in jobs:
                render(browser,settings,track,source,background,center,target,args.replace,settings.get("roundLogo",True) and not args.square_logo)
        finally:browser.close()

if __name__=="__main__":main()
