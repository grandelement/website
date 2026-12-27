#!/usr/bin/env python3
"""Prepare local, authorized media for GE Studio. No downloads or uploads.
Extract audio, trim leading/trailing quiet sections, retain original references.
Silence trimming is NOT speech detection or music separation. Optional locally
installed Demucs extracts vocals (including singing); review before public use.
Use --vocals only with a locally installed model already cached.
"""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

MEDIA={".mp4",".mov",".webm",".m4v",".mp3",".wav",".m4a",".aac",".flac",".ogg",".mkv"}
def run(command,timeout=3600):
    result=subprocess.run(command,capture_output=True,text=True,timeout=timeout)
    if result.returncode:
        raise RuntimeError(result.stderr[-800:] or "Media tool failed")
    return result
def iso():return datetime.now(timezone.utc).isoformat()
def hashfile(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        while chunk:=f.read(1024*1024):h.update(chunk)
    return h.hexdigest()
def silence(path,duration):
    # Detect quiet regions only. Keep interior gaps and 120 ms of edge padding.
    r=run(["ffmpeg","-nostdin","-hide_banner","-i",str(path),"-af","silencedetect=n=-42dB:d=0.20","-vn","-f","null","-"])
    starts=[float(v) for v in re.findall(r"silence_start:\s*([\d.]+)",r.stderr)]
    ends=[float(v) for v in re.findall(r"silence_end:\s*([\d.]+)",r.stderr)]
    start=max(0,ends[0]-.12) if starts and ends and starts[0]<.08 else 0
    end=min(duration,starts[-1]+.12) if starts and (len(starts)>len(ends) or ends and ends[-1]>=duration-.15) else duration
    if end-start<.15:return 0,duration
    return start,end
def prepare(path,out,vocals=False,model="htdemucs"):
    digest=hashfile(path);stem=re.sub(r"[^\w .-]","_",path.stem)[:80] or "sample"
    stem+=f"-{digest[:12]}"
    target=out/(stem+".wav")
    raw=json.loads(run(["ffprobe","-v","error","-show_format","-show_streams","-of","json",str(path)]).stdout)
    fmt=raw.get("format",{});tags={k.casefold():v for k,v in fmt.get("tags",{}).items()}
    seconds=float(fmt.get("duration") or 0)
    audio=next((s for s in raw["streams"] if s["codec_type"]=="audio"),None)
    video=next((s for s in raw["streams"] if s["codec_type"]=="video"),None)
    if not audio or seconds<=0:raise ValueError("No decodable audio track")
    with tempfile.TemporaryDirectory(prefix="ge-sample-") as temp:
        source=Path(temp)/"source.wav"
        run(["ffmpeg","-nostdin","-v","error","-y","-i",str(path),"-vn","-ac","2","-ar","48000","-c:a","pcm_s16le",str(source)])
        state="Original audio · edge silence trimmed; music may remain"
        if vocals:
            # Never automatically retrieve a third-party model from the network.
            import os
            env=os.environ.copy();env["HF_HUB_OFFLINE"]="1";env["TRANSFORMERS_OFFLINE"]="1"
            # Use local model repository only; explicit --repo forbids Demucs remote model lookup.
            repo=Path(model).expanduser().resolve()
            if not repo.is_dir():raise RuntimeError("--model must point to a local Demucs model repository")
            result=subprocess.run([sys.executable,"-m","demucs","--two-stems","vocals","--device","cpu","--repo",str(repo),"--name","htdemucs","-o",temp,str(source)],env=env,capture_output=True,text=True,timeout=3600)
            if result.returncode:raise RuntimeError("Local vocal separation failed: "+result.stderr[-500:])
            isolated=list(Path(temp).rglob("vocals.wav"))
            if len(isolated)!=1:raise RuntimeError("No unique vocal stem was produced")
            source=isolated[0];state="Demucs vocal stem (may include singing/bleed); review spoken content"
        start,end=silence(source,seconds)
        partial=target.with_suffix(".partial.wav")
        try:
            run(["ffmpeg","-nostdin","-v","error","-y","-ss",f"{start:.6f}","-i",str(source),"-t",f"{end-start:.6f}","-ac","2","-ar","48000","-c:a","pcm_s16le",str(partial)])
            duration=float(run(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nw=1:nk=1",str(partial)]).stdout)
            if duration<=0 or abs(duration-(end-start))>.15:raise RuntimeError("Extracted audio duration mismatch")
            partial.replace(target)
        finally:partial.unlink(missing_ok=True)
    return {"title":tags.get("title") or path.stem,"media_file":target.name,"duration_seconds":duration,"createdAt":tags.get("creation_time"),"creator":tags.get("artist") or tags.get("author"),"description":tags.get("comment") or tags.get("description"),"voiceState":state,"trimStart":0,"trimEnd":None,"analysis":{"original_file":path.name,"sha256":digest,"original_duration":seconds,"source_trim_start":start,"source_trim_end":end,"audio_codec":audio.get("codec_name"),"video_dimensions":[video.get("width"),video.get("height")] if video else None,"container_tags":tags,"prepared_at":iso()},"rights_status":"unreviewed"}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("input",type=Path,nargs="+");p.add_argument("--output-dir",type=Path,required=True)
    p.add_argument("--vocals",action="store_true");p.add_argument("--model",default="htdemucs",help="Local Demucs model repository directory")
    a=p.parse_args();out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True)
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):p.error("Local FFmpeg and FFprobe are required")
    files=sorted({f.resolve() for item in a.input for f in ([item] if item.is_file() else item.rglob("*")) if f.is_file() and f.suffix.lower() in MEDIA and not f.resolve().is_relative_to(out)})
    clips=[];failures=[]
    for i,f in enumerate(files,1):
        try:clips.append(prepare(f,out,a.vocals,a.model));print(f"{i}/{len(files)} Prepared {f.name}",flush=True)
        except Exception as e:failures.append({"file":f.name,"error":str(e)});print(f"{i}/{len(files)} FAILED {f.name}: {e}",file=sys.stderr,flush=True)
    manifest=out/"GE-prepared-samples.json";manifest.write_text(json.dumps({"schema_version":1,"clips":clips,"failures":failures},indent=2)+"\n",encoding="utf-8")
    print(f"Prepared {len(clips)} · Failed {len(failures)} · Import {manifest.name}, then the WAV files in Studio.")
    if failures:sys.exit(1)
if __name__=="__main__":main()
