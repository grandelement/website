#!/usr/bin/env python3
"""Prepare local, authorized media for GE Studio. No downloads or uploads.
Extract audio, trim leading/trailing quiet sections, retain original references.
Silence trimming is NOT speech detection or music separation. Optional locally
installed Demucs extracts vocals (including singing); review before public use.
Use --vocals only with a locally installed model already cached.
Optional --speech-model uses an installed local Whisper model to identify
time-coded speech candidates and trim to the first and last segment.
"""
import argparse
import hashlib
import json
import math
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
def audio_duration(path):
    return float(run(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nw=1:nk=1",str(path)]).stdout)
def speech_segments(path,model,duration):
    # Local-only path and local_files_only prevent automatic model downloads.
    segments,info=model.transcribe(str(path),vad_filter=True,beam_size=1,word_timestamps=True)
    result=[]
    for seg in segments:
        start,end=float(seg.start),float(seg.end)
        if not math.isfinite(start) or not math.isfinite(end):continue
        start=max(0,start);end=min(duration,end)
        if end>start:
            words=[]
            for w in getattr(seg,"words",None) or []:
                if w.start is None or w.end is None:continue
                a,b=max(start,float(w.start)),min(end,float(w.end))
                if math.isfinite(a) and math.isfinite(b) and b>a:
                    words.append({"start":round(a,3),"end":round(b,3),"text":w.word.strip()})
            result.append({"start":round(start,3),"end":round(end,3),"text":seg.text.strip(),"words":words})
    return result,getattr(info,"language",None)
def speech_bounds(segments,duration):
    if not segments:raise RuntimeError("No speech candidates detected; review the original clip")
    start=max(0,min(x["start"] for x in segments)-.12)
    end=min(duration,max(x["end"] for x in segments)+.12)
    if end-start<.15:raise RuntimeError("Detected speech is too short; review manually")
    return start,end
def prepare(path,out,vocals=False,model="htdemucs",speech_model=None,format="wav"):
    if format not in {"wav","mp3"}:raise ValueError("Unsupported audio output format")
    digest=hashfile(path);stem=re.sub(r"[^\w .-]","_",path.stem)[:80] or "sample"
    variant=("vocals" if vocals else "audio")+("-speech" if speech_model is not None else "")+("-mp3" if format=="mp3" else "")
    stem+=f"-{digest[:12]}-{variant}"
    target=out/(stem+"."+format)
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
        actual_duration=audio_duration(source)
        if actual_duration<=0:raise RuntimeError("Decoded audio has no duration")
        segments=[];language=None
        if speech_model is not None:
            segments,language=speech_segments(source,speech_model,actual_duration)
            start,end=speech_bounds(segments,actual_duration)
            state+=" · speech candidate boundaries (automatic transcription requires review)"
        else:start,end=silence(source,actual_duration)
        partial=target.with_suffix(".partial."+format)
        try:
            run(["ffmpeg","-nostdin","-v","error","-y","-ss",f"{start:.6f}","-i",str(source),"-t",f"{end-start:.6f}","-ac","2","-ar","48000",*(["-c:a","libmp3lame","-b:a","96k"] if format=="mp3" else ["-c:a","pcm_s16le"]),str(partial)])
            duration=audio_duration(partial)
            if duration<=0 or abs(duration-(end-start))>.15:raise RuntimeError("Extracted audio duration mismatch")
            partial.replace(target)
        finally:partial.unlink(missing_ok=True)
    return {"id":f"GE-prepared-{digest}-{variant}","title":(tags.get("title") or path.stem)+" · "+variant,"media_file":target.name,"sha256":hashfile(target),"sourceHash":digest,"voice":True,"kind":"audio","duration_seconds":duration,"createdAt":tags.get("creation_time"),"creator":tags.get("artist") or tags.get("author"),"description":tags.get("comment") or tags.get("description"),"voiceState":state,"trimStart":0,"trimEnd":None,"analysis":{"original_file":path.name,"sha256":digest,"original_duration":seconds,"decoded_audio_duration":actual_duration,"speech_segments":segments,"speech_language":language,"source_trim_start":start,"source_trim_end":end,"audio_codec":audio.get("codec_name"),"video_dimensions":[video.get("width"),video.get("height")] if video else None,"container_tags":tags,"prepared_at":iso()},"rights_status":"unreviewed"}
def transcribe_catalog(catalog, media_dir, model, limit=0):
    """Update existing catalog records atomically; never infer identity from titles."""
    data=json.loads(catalog.read_text(encoding="utf-8-sig"))
    clips=data["clips"]
    root=media_dir.resolve()
    def save():
        temp=catalog.with_suffix(catalog.suffix+".partial")
        temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        temp.replace(catalog)
    processed=0
    for clip in clips:
        name=clip.get("local_media_filename") or clip.get("media_file")
        if not name:continue
        source=(root/name).resolve()
        if not source.is_relative_to(root) or not source.is_file():continue
        digest=hashfile(source)
        if clip.get("transcript_status") in {"complete","no_speech"} and clip.get("transcript_source_sha256")==digest and clip.get("transcript_timing_version")==2:continue
        if limit and processed>=limit:break
        processed+=1
        import time
        started=time.monotonic()
        try:
            duration=audio_duration(source)
            segments,language=speech_segments(source,model,duration)
            clip.update(transcript=" ".join(x["text"] for x in segments),transcript_segments=segments,
                transcript_words=[w for segment in segments for w in segment["words"]],transcript_timing_version=2,
                transcript_language=language,transcript_status="complete" if segments else "no_speech",
                transcript_engine="faster-whisper-cpu-int8",transcript_source_sha256=digest,
                transcript_updated_at=iso(),transcript_seconds=round(time.monotonic()-started,2))
            clip.pop("transcript_error",None)
        except Exception as exc:
            clip.update(transcript_status="failed",transcript_error=str(exc))
        save()
        print(f'{processed}: {clip.get("id",name)} {clip["transcript_status"]} ({time.monotonic()-started:.1f}s)',flush=True)
    print(f"Catalog updated: {processed} attempted. Unlinked media skipped.",flush=True)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("input",type=Path,nargs="*");p.add_argument("--output-dir",type=Path)
    p.add_argument("--catalog",type=Path,help="Update existing GE JSON catalog in place")
    p.add_argument("--media-dir",type=Path,help="Root of linked local media")
    p.add_argument("--limit",type=int,default=0,help="Maximum catalog transcription attempts; 0 means all")
    p.add_argument("--vocals",action="store_true");p.add_argument("--model",default="htdemucs",help="Local Demucs model repository directory")
    p.add_argument("--speech-model",type=Path,help="Local faster-whisper model directory; optional speech timecodes and transcript")
    a=p.parse_args()
    if a.catalog:
        if not a.media_dir or not a.speech_model:p.error("--catalog requires --media-dir and --speech-model")
    elif not a.input or not a.output_dir:p.error("input and --output-dir are required for sample preparation")
    speech_model=None
    if a.speech_model:
        import os
        path=a.speech_model.expanduser().resolve()
        if not path.is_dir():p.error("--speech-model must be an existing local model directory")
        os.environ["HF_HUB_OFFLINE"]="1";os.environ["TRANSFORMERS_OFFLINE"]="1"
        try:
            from faster_whisper import WhisperModel
            speech_model=WhisperModel(str(path),device="cpu",compute_type="int8",local_files_only=True)
        except Exception as exc:p.error("Cannot load local speech model: "+str(exc))
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):p.error("Local FFmpeg and FFprobe are required")
    if a.catalog:
        transcribe_catalog(a.catalog.resolve(),a.media_dir,speech_model,a.limit)
        return
    out=a.output_dir.resolve();out.mkdir(parents=True,exist_ok=True)
    files=sorted({f.resolve() for item in a.input for f in ([item] if item.is_file() else item.rglob("*")) if f.is_file() and f.suffix.lower() in MEDIA and not f.resolve().is_relative_to(out)})
    clips=[];failures=[]
    for i,f in enumerate(files,1):
        try:clips.append(prepare(f,out,a.vocals,a.model,speech_model));print(f"{i}/{len(files)} Prepared {f.name}",flush=True)
        except Exception as e:failures.append({"file":f.name,"error":str(e)});print(f"{i}/{len(files)} FAILED {f.name}: {e}",file=sys.stderr,flush=True)
    manifest=out/"GE-prepared-samples.json";manifest.write_text(json.dumps({"schema_version":1,"clips":clips,"failures":failures},indent=2)+"\n",encoding="utf-8")
    print(f"Prepared {len(clips)} · Failed {len(failures)} · Import {manifest.name}, then the WAV files in Studio.")
    if failures:sys.exit(1)
if __name__=="__main__":main()
