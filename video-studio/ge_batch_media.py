"""Download authorized catalog entries and update the same local catalog."""
import argparse,csv,json,re,subprocess
from pathlib import Path
from ge_sample_prepare import transcribe_catalog

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--catalog",type=Path,required=True)
    p.add_argument("--model",type=Path,required=True)
    p.add_argument("--authorized",action="store_true",help="Confirm permission to download all selected entries")
    p.add_argument("--limit",type=int,default=0)
    a=p.parse_args()
    if not a.authorized:p.error("Confirm authorization before downloading")
    catalog=a.catalog.resolve()
    root=catalog.parent/"Videos";root.mkdir(exist_ok=True)
    data=json.loads(catalog.read_text(encoding="utf-8-sig"))
    clips=data["clips"]
    def save():
        tmp=catalog.with_suffix(".json.partial")
        tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf-8")
        tmp.replace(catalog)
    from faster_whisper import WhisperModel
    model=WhisperModel(str(a.model.resolve()),device="cpu",compute_type="int8",local_files_only=True)
    count=0
    for c in clips:
        url=c.get("source_url")
        ident=c.get("id","")
        if not url or not re.fullmatch(r"[A-Za-z0-9_-]+",ident):continue
        name=c.get("local_media_filename")
        if name and (root/name).is_file():continue
        if a.limit and count>=a.limit:break
        count+=1
        c["download_status"]="downloading";save()
        print(ident,"downloading",flush=True)
        cmd=["yt-dlp","--socket-timeout","15","--retries","1","--fragment-retries","1","--no-playlist","--cookies-from-browser","firefox","--continue","--no-overwrites","--write-info-json","--write-subs","--write-auto-subs","--sub-langs","en.*,en","--sub-format","vtt","--merge-output-format","mp4","-f","bv*+ba/b","-o",str(root/(ident+".%(ext)s")),"--print","after_move:filepath","--no-simulate","--",url]
        try:
            result=subprocess.run(cmd,capture_output=True,text=True,encoding="utf-8",errors="replace",timeout=120)
            if result.returncode:raise RuntimeError(result.stderr[-1000:])
            files=[x for x in root.glob(ident+".*") if x.suffix.lower() in {".mp4",".webm",".mkv",".mov",".m4v"}]
            if len(files)!=1:raise RuntimeError("No unique downloaded video")
            c["local_media_filename"]=files[0].name
            info=root/(ident+".info.json")
            if info.exists():
                m=json.loads(info.read_text(encoding="utf-8"))
                c["download_source_metadata"]={k:m.get(k) for k in ("title","uploader","uploader_id","uploader_url","channel","channel_url","description","upload_date","duration","width","height","fps","id","webpage_url")}
            c["download_status"]="complete"
            c.pop("download_error",None)
        except Exception as e:
            c["download_status"]="failed";c["download_error"]=str(e)
        save()
        print(ident,c["download_status"],flush=True)
        if c["download_status"]=="complete":
            transcribe_catalog(catalog,root,model,0)
            data=json.loads(catalog.read_text(encoding="utf-8"))
            for old,new in zip(clips,data["clips"]):old.update(new)
            data["clips"]=clips
    transcribe_catalog(catalog,root,model,a.limit)
    data=json.loads(catalog.read_text(encoding="utf-8"))
    fields=sorted({k for c in data["clips"] for k in c})
    with catalog.with_suffix(".csv").open("w",encoding="utf-8-sig",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader()
        for c in data["clips"]:
            writer.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in c.items()})
if __name__=="__main__":main()
