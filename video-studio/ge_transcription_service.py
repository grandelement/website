import json,secrets,threading,subprocess,sys,re
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse
ROOT=Path(__file__).resolve().parent
keyfile=ROOT/"ge-service.key"
if not keyfile.exists():keyfile.write_text(secrets.token_urlsafe(32),encoding="ascii")
KEY=keyfile.read_text().strip()
jobs={}
lock=threading.Lock()
def work(job,clips):
    path=ROOT/("GE-job-"+job+".json")
    path.write_text(json.dumps({"clips":clips}),encoding="utf-8")
    try:
        p=subprocess.run([sys.executable,str(ROOT/"ge_batch_media.py"),"--catalog",str(path),"--model",str(ROOT/"models/tiny"),"--authorized"],cwd=ROOT)
        jobs[job]["status"]="Finished" if p.returncode==0 else "Processing failed; see service console"
    except Exception as e:jobs[job]["status"]=str(e)
    finally:jobs[job]["done"]=True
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
        if self.path!="/jobs":return self.reply(404,{})
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 0<n<4000000:raise ValueError("Invalid request size")
            clips=json.loads(self.rfile.read(n))["clips"]
            if not isinstance(clips,list) or not 0<len(clips)<=10000:raise ValueError("Invalid selection")
            for c in clips:
                u=urlparse(c["source_url"])
                if u.scheme!="https" or not (u.hostname in {"facebook.com","fb.watch","messenger.com"} or (u.hostname or "").endswith(".facebook.com")):raise ValueError("Unsupported source")
                if not re.fullmatch(r"[A-Za-z0-9_-]+",c["id"]):raise ValueError("Invalid ID")
                c.pop("local_media_filename",None)
            with lock:
                if any(not j["done"] for j in jobs.values()):return self.reply(409,{"error":"A job is already running"})
                job=secrets.token_hex(12);jobs[job]={"status":"Processing","done":False}
                threading.Thread(target=work,args=(job,clips),daemon=True).start()
            self.reply(200,{"id":job})
        except Exception as e:self.reply(400,{"error":str(e)})
    def do_GET(self):
        if self.path=='/health':return self.reply(200,{'service':'GE transcription','version':'1.1','ready':True})
        if not self.authorized():return
        job=self.path.removeprefix("/jobs/")
        if job not in jobs:return self.reply(404,{})
        result=dict(jobs[job]);path=ROOT/("GE-job-"+job+".json")
        try:result["clips"]=json.loads(path.read_text(encoding="utf-8"))["clips"]
        except (OSError,ValueError):result["clips"]=[]
        self.reply(200,result)
if __name__=="__main__":
    server=ThreadingHTTPServer(("127.0.0.1",8765),Handler)
    print("GE service listening on http://127.0.0.1:8765/health",flush=True)
    print("GE service key:",KEY,flush=True)
    print("Keep this window open while transcribing.",flush=True)
    server.serve_forever()
