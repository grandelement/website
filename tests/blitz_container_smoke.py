"""Only localhost: isolated candidate container verification."""
import array, json, os, shutil, subprocess, traceback, tempfile, time, urllib.error, urllib.request
BASE="http://127.0.0.1:18080"
KEY=os.environ["GE_QA_DJ_PASSWORD"]
FFMPEG=shutil.which("ffmpeg")
if not FFMPEG:
    raise SystemExit("FFmpeg is missing on the test runner")
def call(path, body=None, auth=True):
    headers={"Accept":"application/json"}
    if auth: headers["X-GE-DJ-Key"]=KEY
    if body is not None: headers["Content-Type"]="application/json"
    req=urllib.request.Request(BASE+path,headers=headers,data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(req,timeout=15) as r: return json.load(r)
deadline=time.monotonic()+120
while True:
    try:
        call("/control/status")
        break
    except Exception:
        if time.monotonic()>=deadline: raise
        time.sleep(2)
def check_controls():
    try:
        call("/control/status",auth=False)
        raise AssertionError("Private controls accessible without authentication")
    except urllib.error.HTTPError as e:
        assert e.code==401,e.code
    for name,role in (("qa-mac","home"),("qa-pc","home"),("qa-phone","remote"),("qa-ipad","remote")):
        response=call("/control/board/heartbeat",{"board_id":name,"role":role,"label":name,"channel_state":{"line_connected":role=="home","mic_connected":True,"line_level":100}})
        assert response["ok"],response
    for name,target,level in (("qa-phone","qa-mac",30),("qa-ipad","qa-pc",90)):
        result=call("/control/board/control",{"board_id":name,"target_board_id":target,"values":{"mic_level":level,"line_level":level,"line_air":True}})
        assert result["ok"],result
    state=result["controls"]
    assert state["line_controls"]["qa-mac"]["level"]==30
    assert state["line_controls"]["qa-pc"]["level"]==90
    assert state["mic_controls"]["qa-phone"]["level"]==30
    assert state["mic_controls"]["qa-ipad"]["level"]==90
    result=call("/control/board/control",{"board_id":"qa-phone","target_board_id":"qa-mac","values":{"line_air":False}})
    assert result["controls"]["line_controls"]["qa-pc"]["air"] is True
    assert result["controls"]["line_controls"]["qa-mac"]["air"] is False
    print("PASS: actual container authentication and independent board control endpoints",flush=True)

def check_audio():
    deadline=time.monotonic()+240
    while True:
        try:
            with urllib.request.urlopen(BASE+"/stream.mp3",timeout=10) as r:
                assert r.status==200
                data=r.read(65536)
            if len(data)<16000: raise RuntimeError("Insufficient stream bytes")
            with tempfile.NamedTemporaryFile(suffix=".mp3") as f:
                f.write(data);f.flush()
                pcm = subprocess.check_output([FFMPEG,"-nostdin","-v","error","-i",f.name,"-f","s16le","-ac","1","-"],timeout=20)
                samples = array.array("h", pcm)
                if not samples or max(map(abs, samples)) <= 32:
                    raise RuntimeError("The decoded MP3 sample was silent")
            print("PASS: actual container non-silent MP3 output decoded by FFmpeg",flush=True)
            break
        except Exception as e:
            if time.monotonic()>=deadline: raise
            print("Waiting for isolated stream:",str(e)[:160],flush=True);time.sleep(5)

def check_rotation():
    status=call("/control/status")
    assert status.get("crossfade_seconds")==8.0,status.get("crossfade_seconds")
    assert status.get("playback_mode") in ("album","shuffle"),status.get("playback_mode")
    print("PASS: actual loaded rotation mode and eight-second clean-install default",flush=True)

failures=[]
for check in (check_controls, check_audio, check_rotation):
    try:
        check()
    except Exception:
        failures.append(check.__name__)
        traceback.print_exc()
if failures:
    raise SystemExit('Failed checks: ' + ', '.join(failures))
