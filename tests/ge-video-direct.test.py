"""Actual Back Room-to-MP4 QA using only synthetic test noise and artwork."""
import json, os, random, struct, subprocess, tempfile, wave
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
config=json.loads((root/'config/site-live.json').read_text())
manifest=json.loads((root/'radio/manifest.json').read_text())
tmp=Path(tempfile.mkdtemp(prefix='ge-video-direct-qa-'))
wav=tmp/'QA-noise.wav'
with wave.open(str(wav),'wb') as audio:
    audio.setnchannels(1);audio.setsampwidth(2);audio.setframerate(44100)
    rng=random.Random(42)
    audio.writeframes(b''.join(struct.pack('<h',rng.randint(-12000,12000)) for _ in range(44100)))
bg=tmp/'background.svg';logo=tmp/'logo.svg'
bg.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#071020"/></svg>')
logo.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="125" fill="#26b2ec"/></svg>')
class H(SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
site=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,**({'executable_path':os.environ['GE_QA_CHROME']} if os.environ.get('GE_QA_CHROME') else {}))
    for width,height in [(1440,900),(768,1024),(390,844),(844,390)]:
        settings={**config,'videos':{'records':{}}}
        ctx=browser.new_context(viewport={'width':width,'height':height},accept_downloads=True)
        def route(req):
            u=req.request.url
            if '/ge-music/' in u:raise AssertionError('Render must never fetch a song')
            if u.startswith(site+'/'):return req.continue_()
            if u.startswith('https://ge-backroom-publisher.grandelement.workers.dev'):
                if '/session' in u:body={'ok':True}
                elif '/manage/public-settings' in u:
                    if req.request.method=='POST':
                        settings['videos']=req.request.post_data_json['changes']['videos'];body={'ok':True,'commit':'test-only'}
                    else:body={'ok':True,'settings':settings}
                elif '/manage/public-config' in u:body={'ok':True,'config':config}
                elif '/health' in u:body={'ok':True,'configured':True,'catalog_routing_api':2}
                else:body={'ok':True,'records':[],'items':[],'codes':[],'playlists':[]}
                return req.fulfill(status=200,json=body,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'})
            if 'manifest.json' in u and '/radio/' in u:return req.fulfill(status=200,json=manifest,headers={'Access-Control-Allow-Origin':'*'})
            return req.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("try{sessionStorage.setItem('GE_BACKROOM_PUBLISH_SESSION_V1','local-QA-only')}catch(_){}")
        page.goto(site+'/backroom/',wait_until='domcontentloaded')
        page.locator('#backroomMain').wait_for(state='visible',timeout=16000)
        page.locator('#brTabRadio').click();page.locator('#brMusicSectionVideo').click()
        page.wait_for_function("document.getElementById('brVideoControls').disabled===false",timeout=16000)
        page.locator('#brVideoSearch').fill('Energy')
        page.locator('#brVideoTracks input[type=checkbox]').first.check()
        assert page.locator('#brVideoCount').inner_text()=='1 selected'
        assert page.locator('#brVideoCreate').inner_text()=='CREATE VIDEO'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
        page.locator('#brVideoCreate').click()
        page.wait_for_function("document.getElementById('brVideoStatus').textContent.includes('original audio file')",timeout=3000)
        page.locator('#brVideoAudioFiles').set_input_files(str(wav))
        page.locator('#brVideoBackgroundFile').set_input_files(str(bg))
        page.locator('#brVideoLogoFile').set_input_files(str(logo))
        page.locator('#brVideoIntro').fill('0.2')
        page.locator('#brVideoOutroMode').select_option('manual')
        page.locator('#brVideoOutro').fill('0.4')
        page.locator('#brVideoSize').select_option('1280x720')
        page.locator('#brVideoTitleTime').fill('1')
        if width==1440:
            page.locator('#brVideoFormat').select_option('mp4')
            with page.expect_download(timeout=65000) as d:
                page.locator('#brVideoCreate').click()
            path=tmp/'verified.mp4';d.value.save_as(path)
            info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(path)]))
            assert {'video','audio'}=={s['codec_type'] for s in info['streams']},info
            v=next(s for s in info['streams'] if s['codec_type']=='video')
            assert (v['width'],v['height'])==(1280,720)
            assert float(info['format']['duration'])>=1.4
            print('DIRECT MP4',v['codec_name'],info['format']['duration'],path,flush=True)
            assert page.locator('#brVideoDownload').is_visible()
            assert page.evaluate("document.querySelectorAll('iframe[title=\"Private isolated Radio visualizer\"]').length===0")
            page.wait_for_function("!document.getElementById('brVideoControls').disabled")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
        assert not any('sandboxed' in e or 'Blocked a frame' in e for e in errors),errors
        page.screenshot(path=str(tmp/f'backroom-{width}x{height}.png'))
        print('BACK ROOM',width,height,'PASS',flush=True)
        ctx.close()
    browser.close()
print('All direct video browser checks passed',tmp,flush=True)
