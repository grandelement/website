import os,json,secrets,threading,subprocess,sys,re,time
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse
CODE=Path(__file__).resolve().parent
ROOT=Path(os.environ.get("GE_MEDIA_ROOT",CODE)).resolve()
keyfile=ROOT/"ge-service.key"
if not keyfile.exists():keyfile.write_text(secrets.token_urlsafe(32),encoding="ascii")
KEY=keyfile.read_text().strip()
jobs={}
lock=threading.Lock()
def work(job,clips,mode):
    path=ROOT/("GE-job-"+job+".json")
    try:
        path.write_text(json.dumps({"clips":clips}),encoding="utf-8")
        p=subprocess.run([sys.executable,str(CODE/"ge_batch_media.py"),"--catalog",str(path),"--model",str(ROOT/"models/tiny"),"--authorized","--mode",mode],cwd=ROOT)
        jobs[job]["status"]="Finished" if p.returncode==0 else "Review errors or scan warnings"
    except Exception as e:jobs[job]["status"]=str(e)
    finally:jobs[job]["done"]=True
def write_studio(rows):
    if not isinstance(rows,list) or not rows or len(rows)>20000:raise ValueError("Invalid Studio selection")
    root=(ROOT/"Videos").resolve()
    target=root/"GE-prepared-samples.json"
    if target.exists():
        previous=json.loads(target.read_text(encoding="utf-8-sig"))
        if not isinstance(previous,dict) or previous.get("source")!="GE-Collector-049":
            raise ValueError("Existing Studio manifest belongs to another workflow. Preserve it before filing.")
        prior={}
        for row in previous['clips']:
            path=(root/row['local_media_filename']).resolve()
            if not path.is_relative_to(root) or not path.is_file():
                path=find_media(row['sha256'])
                if path is None:continue
                row={**row,'local_media_filename':path.relative_to(root).as_posix()}
            prior[row['sha256']]=row
        prior.update({row['sha256']:row for row in rows})
        rows=list(prior.values())
    for row in rows:
        path=(root/row["local_media_filename"]).resolve()
        if not path.is_relative_to(root) or not path.is_file() or path.suffix.lower() not in {".mp4",".mkv",".mov",".webm",".m4v",".mp3"}:
            raise ValueError("Media moved or missing. Audit all local files before filing.")
        if not re.fullmatch("[0-9a-f]{64}",row["sha256"]):raise ValueError("Missing fingerprint")
    content=json.dumps(dict(source="GE-Collector-049",clips=rows),ensure_ascii=False).encode()
    if len(content)>99*1024*1024:raise ValueError("Catalog exceeds Studio import size")
    tmp=target.with_suffix(".json.partial")
    tmp.write_bytes(content)
    tmp.replace(target)
    return len(rows)

archive_lock=threading.Lock()
INDEX=ROOT/'GE-master-archive.json'
def archive():
    from ge_sample_prepare import hashfile,iso
    from ge_batch_media import VIDEO
    import datetime
    with archive_lock:
        root=(ROOT/'Videos').resolve()
        root.mkdir(exist_ok=True)
        cache=json.loads(INDEX.read_text(encoding='utf8'))['files'] if INDEX.exists() else {}
        known={};files={};out={};warnings=[]
        for job in sorted(ROOT.glob('GE-job-*.json'),key=lambda x:x.stat().st_mtime):
            try:
                for c in json.loads(job.read_text(encoding='utf-8-sig'))['clips']:
                    h=c.get('media_sha256') or c.get('transcript_source_sha256')
                    if h and c.get('source_url','').startswith('https://'):
                        known.setdefault(h,{}).update({k:v for k,v in c.items() if v is not None and k in ('source_url','id','media_duration','download_source_metadata','radio_sha256','radio_filename','transcript','transcript_source_sha256','transcript_status','transcript_segments','transcript_words','transcript_language','transcript_timing_version','radio_status','comment','tags','notes','title','original_title','poster_name','uploader_name','creator','speaker','source_date','creator_credit')})
            except (ValueError,OSError,KeyError,TypeError,AttributeError):warnings.append(job.name)
        def fingerprint(path):
            name=path.relative_to(root).as_posix()
            st=path.stat();stamp=[st.st_size,st.st_mtime_ns]
            prev=cache.get(name,{})
            h=prev['hash'] if prev.get('stamp')==stamp else hashfile(path)
            files[name]=dict(hash=h,stamp=stamp)
            return h
        for path in sorted(root.rglob('*')):
            if path.suffix.lower() not in VIDEO or not path.is_file() or not path.resolve().is_relative_to(root) or any(x.startswith(('.ge-stage','Radio-Loops-')) for x in path.parts):continue
            try:
                h=fingerprint(path)
                if h in out:continue
                c=known.get(h,dict(id='local-'+h,source_url='local:'+h,original_title=path.stem))
                when=datetime.datetime.fromtimestamp(path.stat().st_mtime,datetime.timezone.utc).isoformat()
                c.update(media_sha256=h,local_media_filename=path.relative_to(root).as_posix(),download_status='complete',checked_at=iso(),archived_at=when)
                audio=(root/(c.get('radio_filename') or ('GE-'+h+'.mp3'))).resolve()
                if audio.is_relative_to(root) and audio.suffix.lower()=='.mp3' and audio.is_file() and fingerprint(audio)==c.get('radio_sha256'):
                    c.update(radio_status='complete',radio_filename=audio.relative_to(root).as_posix())
                elif c.get('radio_status')!='no_audio':c['radio_status']='missing'
                out[h]=c
            except OSError:warnings.append(path.name)
        result=dict(clips=list(out.values()),warnings=warnings)
        tmp=INDEX.with_suffix('.partial')
        tmp.write_text(json.dumps(dict(result,files=files)),encoding='utf8')
        tmp.replace(INDEX)
        return result

def find_media(digest):
    from ge_sample_prepare import hashfile
    root=(ROOT/"Videos").resolve()
    for job in [INDEX,*sorted(ROOT.glob("GE-job-*.json"),key=lambda f:f.stat().st_mtime,reverse=True)]:
        try:
            rows=json.loads(job.read_text(encoding="utf-8-sig"))["clips"]
            for row in rows:
                for key,name in (("radio_sha256","radio_filename"),("media_sha256","local_media_filename"),("transcript_source_sha256","local_media_filename")):
                    if row.get(key)!=digest or not row.get(name):continue
                    path=(root/row[name]).resolve()
                    if path.is_relative_to(root) and path.suffix.lower() in {".mp3",".mp4",".webm",".mov",".m4v",".mkv"} and path.is_file() and hashfile(path)==digest:
                        return path
        except (OSError,ValueError,TypeError,KeyError,AttributeError):continue
    return None

class Handler(BaseHTTPRequestHandler):
    def reply(self,status,data):
        body=json.dumps(data).encode()
        self.send_response(status);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def authorized(self):
        if not secrets.compare_digest(self.headers.get("Authorization",""),"Bearer "+KEY):
            self.reply(403,{"error":"Invalid service key"});return False
        return True
    def do_POST(self):
        if not self.authorized():return
        if self.path=='/open-folder':
            try:
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=1024:raise ValueError("Invalid request")
                h=json.loads(self.rfile.read(n)).get("sha256","")
                if not re.fullmatch("[a-f0-9]{64}",h):raise ValueError("Invalid fingerprint")
                path=find_media(h)
                if not path or not path.resolve().is_relative_to(ROOT):return self.reply(404,{"error":"Media missing"})
                if os.name!="nt":return self.reply(400,{"error":"Windows only"})
                os.startfile(str(path.parent))
                return self.reply(200,{"ok":True})
            except Exception as e:return self.reply(400,{"error":str(e)})
        if self.path=='/studio-ready':
            (ROOT/'ge-studio-0495.ready').touch()
            return self.reply(200,{'ok':True})
        if self.path=="/studio":
            try:
                n=int(self.headers.get("Content-Length","0"))
                if not 0<n<=100*1024*1024:raise ValueError("Studio manifest too large")
                rows=json.loads(self.rfile.read(n))["clips"]
                with lock:
                    if any(not j["done"] for j in jobs.values()):return self.reply(409,{"error":"Wait for processing to finish"})
                    count=write_studio(rows)
                return self.reply(200,{"count":count})
            except Exception as e:return self.reply(400,{"error":str(e)})
        if self.path!="/jobs":return self.reply(404,{})
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<32000000:raise ValueError("Invalid request size")
            data=json.loads(self.rfile.read(n))
            mode=data.get("mode","prepare")
            if mode not in ("audit","prepare","details","rename","loops","loops-gif"):raise ValueError("Invalid mode")
            clips=data["clips"]
            if not isinstance(clips,list) or not 0<len(clips)<=10000:raise ValueError("Invalid selection")
            clean=[]
            for c in clips:
                u=urlparse(c["source_url"])
                if u.scheme!="https" or not (u.hostname in {"facebook.com","fb.watch","messenger.com"} or (u.hostname or "").endswith(".facebook.com")):raise ValueError("Unsupported source")
                if not re.fullmatch(r"[A-Za-z0-9_-]+",c["id"]):raise ValueError("Invalid ID")
                row=dict(id=c["id"],source_url=c["source_url"])
                for field in ('comment','tags','notes','title','original_title','poster_name','uploader_name','creator','speaker','source_date','creator_credit'):
                    if isinstance(c.get(field),str):row[field]=c[field][:4000]
                if re.fullmatch("[a-f0-9]{64}",c.get("expected_sha256") or ""):row["expected_sha256"]=c["expected_sha256"]
                clean.append(row)
            with lock:
                if any(not j["done"] for j in jobs.values()):return self.reply(409,{"error":"A job is already running"})
                job=secrets.token_hex(12);jobs[job]={"status":"Processing","done":False,"mode":mode}
                threading.Thread(target=work,args=(job,clean,mode),daemon=True).start()
            self.reply(200,{"id":job})
        except Exception as e:self.reply(400,{"error":str(e)})
    def do_GET(self):
        if urlparse(self.path).path=='/ge-messenger-collector.user.js':
            body=(CODE/'ge-messenger-collector.user.js').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type','application/javascript; charset=utf-8')
            self.send_header('Content-Length',str(len(body)))
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path=='/health':return self.reply(200,{'service':'GE transcription','version':'1.5','ready':True,'card_progress':1,'readable_names':1,'radio_loops':1})
        if not self.authorized():return
        if self.path=='/archive':
            try:return self.reply(200,archive())
            except Exception as e:return self.reply(500,{'error':str(e)})
        if self.path=='/sources':
            return self.reply(200,[])
        media=re.fullmatch(r'/media/([a-f0-9]{64})',self.path)
        if media:
            import shutil
            path=find_media(media[1])
            if not path:return self.reply(404,{"error":"Media missing or changed"})
            with path.open('rb') as f:
                self.send_response(200)
                self.send_header('Content-Type','application/octet-stream')
                self.send_header('Content-Length',str(os.fstat(f.fileno()).st_size))
                self.send_header('Cache-Control','no-store')
                self.end_headers()
                shutil.copyfileobj(f,self.wfile)
            return
        if self.path=='/':return self.reply(200,{'version':'1.5','active':next((k for k,j in jobs.items() if not j['done']),None)})
        job=self.path.removeprefix("/jobs/")
        if not re.fullmatch('[a-f0-9]{24}',job):return self.reply(404,{})
        if job not in jobs:
            if not (ROOT/("GE-job-"+job+".json")).is_file():return self.reply(404,{})
            jobs[job]={"done":True,"status":"Service restarted. Audit before retry"}
        result=dict(jobs[job]);path=ROOT/("GE-job-"+job+".json")
        try:
            data=json.loads(path.read_text(encoding="utf-8"))
            result.update({k:v for k,v in data.items() if k in ("clips","scan_warnings","video_files","duplicate_files")})
            if not result["done"]:
                result["checked"]=sum(c.get("stage")=="Checked" for c in data["clips"])
                result["status"]=next((c["stage"] for c in data["clips"] if c.get("stage") and c["stage"]!="Checked"),"Indexing files")
                # Small per-clip stage summary: no transcripts or byte percentages.
                result["progress"]=[dict(id=c.get("id"),stage=c.get("stage"),download_status=c.get("download_status"),
                    radio_status=c.get("radio_status"),transcript_status=c.get("transcript_status"),
                    error=bool(c.get("job_error") or c.get("radio_error"))) for c in data["clips"]]
                result["clips"]=[]
        
        except (OSError,ValueError):
            result["clips"]=[]
            if result["done"]:return self.reply(503,{"error":"Cannot read job. Reconnect."})
        self.reply(200,result)
if __name__=="__main__":
    import socket
    class LocalServer(ThreadingHTTPServer):
        last_activity=time.monotonic()
        active_requests=0
        activity_lock=threading.Lock()
        def process_request(self,request,address):
            with self.activity_lock:
                self.active_requests+=1
                self.last_activity=time.monotonic()
            super().process_request(request,address)
        def process_request_thread(self,request,address):
            try:super().process_request_thread(request,address)
            finally:
                with self.activity_lock:
                    self.active_requests-=1
                    self.last_activity=time.monotonic()
        allow_reuse_address=False
        allow_reuse_port=False
        def server_bind(self):
            if os.name=='nt':self.socket.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
            super().server_bind()
    try:server=LocalServer(("127.0.0.1",8765),Handler)
    except OSError:
        print("Cannot start GE. Close all older GE service windows, then open Start-GE.cmd again. Your key has not changed.")
        sys.exit(1)
    print("GE service listening on http://127.0.0.1:8765/health",flush=True)
    print("GE service key is in",keyfile,flush=True)
    print("Keep this window open while transcribing.",flush=True)
    if os.name=='nt' and '--open' in sys.argv:
        import webbrowser
        url='http://127.0.0.1:8765/ge-messenger-collector.user.js'
        for var in ['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA']:
            firefox=Path(os.environ.get(var,''))/'Mozilla Firefox'/'firefox.exe'
            if os.environ.get(var) and firefox.is_file():
                subprocess.Popen([str(firefox),url])
                break
        else:webbrowser.open(url)
    def idle_watch():
        while True:
            time.sleep(5)
            with server.activity_lock,lock:
                idle=not server.active_requests and not any(not j['done'] for j in jobs.values()) and time.monotonic()-server.last_activity>=300
            if idle:
                print("Idle shutdown",flush=True)
                server.shutdown()
                return
    threading.Thread(target=idle_watch,daemon=True).start()
    server.serve_forever()
    server.server_close()



