"""Actual Back Room-to-MP4 QA using only synthetic test noise and artwork."""
import json, math, os, random, struct, subprocess, tempfile, wave
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
config=json.loads((root/'config/site-live.json').read_text())
manifest=json.loads((root/'radio/manifest.json').read_text())
tmp=Path(tempfile.mkdtemp(prefix='ge-video-direct-qa-'))
wav=tmp/'QA-clock.wav'
with wave.open(str(wav),'wb') as audio:
    audio.setnchannels(1);audio.setsampwidth(2);audio.setframerate(44100)
    rng=random.Random(42)
    audio.writeframes(b''.join(struct.pack('<h',int(11000*math.sin(2*math.pi*997*i/44100))) for i in range(44100)))
live_wav=tmp/'QA-live-clock.wav'
with wave.open(str(live_wav),'wb') as audio:
    audio.setnchannels(1);audio.setsampwidth(2);audio.setframerate(44100)
    audio.writeframes(b''.join(struct.pack('<h',int(11000*math.sin(2*math.pi*997*i/44100))) for i in range(44100*6)))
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
        page.locator('#brVideoBackground').select_option('local')
        page.locator('#brVideoBackgroundFile').set_input_files(str(bg))
        assert page.locator('#brVideoIcon').input_value()=='sun'
        assert page.locator('#brVideoRoundLogo').is_checked()
        assert not page.locator('#brVideoIconLibraryLabel').is_visible()
        assert not page.locator('#brVideoLogoFileLabel').is_visible()
        page.locator('#brVideoIcon').select_option('library')
        page.wait_for_function("document.getElementById('brVideoIconLibrary').options.length>80")
        assert page.locator('#brVideoIconLibraryLabel').is_visible()
        page.locator('#brVideoIconLibrary').select_option('ge-images/images/ge-logo-2.jpg')
        page.locator('#brVideoBackground').select_option('library')
        page.wait_for_function("document.getElementById('brVideoBackgroundLibrary').options.length>80")
        page.locator('#brVideoBackgroundLibrary').select_option('ge-images/images/favicon-square.jpg')
        page.locator('#brVideoBackground').select_option('local')
        page.locator('#brVideoIcon').select_option('ship')
        assert not page.locator('#brVideoRoundLogo').is_checked()
        page.locator('#brVideoIcon').select_option('sun')
        assert page.locator('#brVideoRoundLogo').is_checked()
        page.locator('#brVideoIntro').fill('1.2')
        assert page.locator('#brVideoOutroMode').input_value()=='logo'
        assert page.locator('#brVideoOutroHold').input_value()=='1'
        assert page.locator('#brVideoOutroSettle').input_value()=='20'
        page.locator('#brVideoOutroZoom').fill('0.4')
        page.locator('#brVideoOutroFade').fill('0.4')
        page.locator('#brVideoSize').select_option('1280x720')
        page.locator('#brVideoTitleTime').fill('1')
        page.wait_for_function("document.getElementById('brVideoPreviewStatus').textContent.includes('composition')",timeout=45000)
        # The selected Blue Sun must have no cyan corners (check real composite).
        result=page.locator('#brVideoPreview').evaluate("""c=>{const x=c.getContext('2d'),w=c.width,h=c.height,center=[w/2,h/2],b=x.getImageData(0,0,1,1).data;
          let r=0;for(let i=0;i<w/2;i++){const p=x.getImageData(w/2+i,h/2,1,1).data;if(p[2]>100&&p[1]>50)r=i;}
          const p=x.getImageData(Math.round(center[0]+r*.85),Math.round(center[1]+r*.85),1,1).data;
          return {r,corner:Array.from(p),background:Array.from(b)};}""")
        assert result['r']>20 and result['corner'][2]<100,result
        page.wait_for_selector('#brVideoLab-rainbow-effectTransparency')
        assert page.locator('#brVideoLab-rainbow-spectrumSpeed').is_visible()
        if width==1440:
            # Check the three actual ending modes through the real preview renderer.
            for mode in ['fade','settle','logo']:
                page.locator('#brVideoOutroMode').select_option(mode)
                if mode=='settle':page.locator('#brVideoOutroSettle').fill('1')
                page.locator('#brVideoPreviewEnding').click()
                page.wait_for_function("document.getElementById('brVideoPreviewStatus').textContent.includes('preview finished')",timeout=40000)
                pixels=page.locator('#brVideoPreview').evaluate("c=>{let x=c.getContext('2d');return [Array.from(x.getImageData(c.width/2,c.height/2,1,1).data),Array.from(x.getImageData(0,0,1,1).data)];}")
                if mode=='settle':assert pixels[0][2]>100 and pixels[1][2]<100,pixels
                else:assert all(max(p[:3])<=2 for p in pixels),(mode,pixels)
                print('ENDING PREVIEW',mode,'PASS',flush=True)
            page.locator('#brVideoPlayPreview').click()
            page.wait_for_function("document.getElementById('brVideoPreviewStatus').textContent.includes('preview finished')",timeout=45000)
            page.locator('#brVideoFormat').select_option('mp4')
            with page.expect_download(timeout=65000) as d:
                page.locator('#brVideoCreate').click()
            path=tmp/'verified.mp4';d.value.save_as(path)
            info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(path)]))
            assert {'video','audio'}=={s['codec_type'] for s in info['streams']},info
            v=next(s for s in info['streams'] if s['codec_type']=='video')
            assert (v['width'],v['height'])==(1280,720)
            assert 4.0<=float(info['format']['duration'])<=4.6,info
            # Frame near end of hold is bright, final frame is black.
            def rgb_at(time):
                return subprocess.check_output(['ffmpeg','-v','error','-ss',str(time),'-i',str(path),'-frames:v','1','-vf','scale=64:36','-pix_fmt','rgb24','-f','rawvideo','-'])
            hold=rgb_at(3.2);assert max(hold)>100 and hold[(3*64+32)*3+2]>90,'logo did not zoom to fit'
            all_frames=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-vf','scale=64:36','-pix_fmt','rgb24','-f','rawvideo','-'])
            final=all_frames[-64*36*3:]
            assert final and max(final)<10,'final frame is not black'
            before_title=rgb_at(.12);during_title=rgb_at(.86)
            assert sum(abs(a-b)>25 for a,b in zip(before_title,during_title))>50,'song title did not animate during silent intro'
            print('TITLE DURING INTRO PASS',flush=True)
            print('VIDEO ZOOM/HOLD/BLACK PASS',flush=True)
            pcm=subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-ss','1.45','-t','0.4','-f','s16le','-ac','1','-ar','48000','-'])
            values=struct.unpack('<'+'h'*(len(pcm)//2),pcm)
            crossings=sum(a<=0<b for a,b in zip(values,values[1:]))
            hz=crossings/(len(values)/48000)
            assert abs(hz-997)<15,(hz,'audio tempo/pitch changed')
            print('VERIFIED SOURCE CLOCK',hz,'Hz (original 997 Hz)',flush=True)
            print('DIRECT MP4',v['codec_name'],info['format']['duration'],path,flush=True)
            assert page.locator('#brVideoDownload').is_visible()
            assert page.evaluate("document.querySelectorAll('iframe[title=\"Private isolated Radio visualizer\"]').length===0")
            page.wait_for_function("!document.getElementById('brVideoControls').disabled")
            # Full-song playback: record from current playhead, adjust the real
            # layer's transparency while playing, switch modes and stop/save.
            page.locator('#brVideoAudioFiles').set_input_files(str(live_wav))
            page.locator('#brVideoIntro').fill('0.1')
            page.locator('#brVideoTitle').uncheck()
            page.locator('#brVideoFullPreview').click()
            page.wait_for_function("document.getElementById('brVideoPreviewStatus').textContent.startsWith('PLAYING')",timeout=40000)
            assert page.locator('#brVideoCreate').is_disabled()
            assert page.locator('#brVideoLab-rainbow-effectTransparency').is_enabled()
            frame=page.frame_locator('iframe[title="Private isolated Radio visualizer"]')
            page.locator('#brVideoLab-rainbow-effectTransparency').press('End')
            frame.locator('#sunEQAura .ge-sun-effect-layer').first.wait_for(state='attached')
            page.wait_for_timeout(300)
            assert frame.locator('#sunEQAura .ge-sun-effect-layer').first.evaluate("e=>Number(e.style.opacity)")<.02
            page.locator('#brVideoRecord').click()
            page.wait_for_function("document.getElementById('brVideoPreviewStatus').textContent.startsWith('● RECORDING')",timeout=4000)
            page.locator('#brVideoEffect').select_option('spectrum')
            page.locator('#brVideoLab-spectrum-effectTransparency').press('Home')
            page.locator('#brVideoLab-spectrum-spectrumSpeed').press('End')
            page.wait_for_timeout(1200)
            assert page.locator('iframe[title="Private isolated Radio visualizer"]').count()==1
            with page.expect_download(timeout=20000) as live_d:
                page.locator('#brVideoStopRecord').click()
            live_path=tmp/'verified-live.mp4';live_d.value.save_as(live_path)
            live_info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(live_path)]))
            assert {'video','audio'}=={x['codec_type'] for x in live_info['streams']}
            assert .8<float(live_info['format']['duration'])<6,live_info
            print('LIVE PERFORMANCE STOP/SAVE PASS',live_info['format']['duration'],flush=True)
            page.wait_for_function("!document.getElementById('brVideoCreate').disabled")

        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
        assert not any('sandboxed' in e or 'Blocked a frame' in e for e in errors),errors
        page.screenshot(path=str(tmp/f'backroom-{width}x{height}.png'))
        print('BACK ROOM',width,height,'PASS',flush=True)
        ctx.close()
    browser.close()
print('All direct video browser checks passed',tmp,flush=True)
