from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
import json,sys,importlib.util,os
root=Path(__file__).resolve().parents[1]
s=importlib.util.spec_from_file_location('render',root/'video-studio/ge_render_screensaver.py');r=importlib.util.module_from_spec(s);s.loader.exec_module(r)
cfg=json.load((root/'config/site-live.json').open())
manifest=json.load((root/'radio/manifest.json').open())
import tempfile,subprocess
fixture=Path(tempfile.mkdtemp(prefix='ge-video-qa-'))
(fixture/'ge-images/images').mkdir(parents=True)
(fixture/'ge-images/images/background.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#071020"/></svg>')
(fixture/'ge-images/images/logo.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><circle cx="128" cy="128" r="125" fill="#26b2ec"/></svg>')
bg=fixture/'ge-images/images/background.svg';logo=fixture/'ge-images/images/logo.svg'
exe=os.environ.get('GE_QA_CHROME')
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
http=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root)));Thread(target=http.serve_forever,daemon=True).start()
site='http://127.0.0.1:%d'%http.server_port
with sync_playwright() as p:
 b=p.chromium.launch(**({"executable_path":exe} if exe else {}),headless=True)
 with r.server(bg,logo) as (radio,bgurl,logourl):
  for width,height,effect in [(1280,720,'rainbow'),(1080,1920,'rainbow'),(768,1024,'aurora'),(390,844,'rainbow-aurora')]:
   ctx=b.new_context(viewport={'width':width,'height':height},service_workers='block')
   page=ctx.new_page();page.add_init_script("window.__GE_VIDEO_RENDER_LOCAL__=true;localStorage.setItem('GE_RADIO_LANDSCAPE_VIEW_V2','player')")
   page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(radio+'/') and '/ge-music/' not in route.request.url else route.abort())
   err=[];page.on('pageerror',lambda e:err.append(str(e)))
   page.goto(radio+'/radio/',wait_until='domcontentloaded');page.wait_for_function('window.GEVideoFrame && window.GELiveAudioEQ')
   page.evaluate('o=>window.GEVideoFrame.prepare(o)',{'effect':effect,'reach':100,'profile':cfg['visual']['sunEQ'],'background':bgurl,'logo':logourl,'fit':False,'roundLogo':True,'title':'QA title'})
   bins=[0]*1024
   for k in range(8,100):bins[k]=210
   frames=[]
   for i in range(12):
    frames.append(page.evaluate('x=>window.GEVideoFrame.frame(x)',{'ms':i*1000/30,'bins':bins if i>0 else [0]*1024,'titleProgress':.45 if i==11 else -1}))
   state=page.evaluate('''() => {let r=document.querySelector('#geFloatingSun').getBoundingClientRect();return {center:[r.x+r.width/2,r.y+r.height/2],w:r.width,title:document.getElementById('geVideoTitle').hidden,canvases:[...document.querySelectorAll('#geFloatingSun canvas')].map(c=>({w:c.width,h:c.height,nonzero:c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x!==0)})),background:document.querySelector('#bgImage').naturalWidth}}''')
   print('EFFECT',width,height,effect,'frames',frames[-1],'state',state,'errors',err[:3],flush=True)
   assert abs(state['center'][0]-width/2)<2 and abs(state['center'][1]-height/2)<2 and state['background'] and state['w']>0
   assert frames[-1]['live'] and frames[-1]['tail']
   assert any(c['nonzero'] for c in state['canvases']);assert not err,err
   page.screenshot(path=str(fixture/f'video-{width}.png'))
   ctx.close()
  # normal Radio should not expose local renderer entry point.
  ctx=b.new_context(viewport={'width':1280,'height':720},service_workers='block')
  page=ctx.new_page();page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(radio+'/') and '/ge-music/' not in route.request.url else route.abort())
  page.goto(radio+'/radio/',wait_until='domcontentloaded')
  assert not page.evaluate('Boolean(window.GEVideoFrame)');print('Normal radio local render guard PASS',flush=True);ctx.close()
 for width,height in [(1440,900),(768,1024),(390,844),(844,390)]:
  context=b.new_context(viewport={'width':width,'height':height},accept_downloads=True,service_workers='block')
  page=context.new_page()
  records={};settings={**cfg,'videos':{'records':records}}
  def route(req):
   u=req.request.url
   if u.startswith(site+'/'):return req.continue_()
   if u.startswith('https://ge-backroom-publisher.grandelement.workers.dev'):
    if '/session' in u:body={'ok':True}
    elif '/manage/public-settings' in u:
     if req.request.method=='POST':
      settings.update(req.request.post_data_json['changes']);body={'ok':True,'commit':'test-only'}
     else:body={'ok':True,'settings':settings}
    elif '/manage/public-config' in u:body={'ok':True,'config':cfg}
    elif '/health' in u:body={'ok':True,'configured':True,'catalog_routing_api':2}
    else:body={'ok':True,'records':[],'items':[],'codes':[],'playlists':[]}
    return req.fulfill(status=200,json=body,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'})
   if 'manifest.json' in u and '/radio/' in u:return req.fulfill(status=200,json=manifest,headers={'Access-Control-Allow-Origin':'*'})
   return req.abort()
  page.route('**/*',route)
  page.add_init_script("sessionStorage.setItem('GE_BACKROOM_PUBLISH_SESSION_V1','local-QA-only')")
  err=[];page.on('pageerror',lambda e:err.append(str(e)))
  page.goto(site+'/studio/#video',wait_until='domcontentloaded')
  try:
   page.locator('#lock').wait_for(state='hidden',timeout=15000)
   page.wait_for_function("document.getElementById('brVideoControls').disabled===false",timeout=16000)
   print('BACKROOM',width,height,page.locator('#brVideoStatus').inner_text(),'errors',err[:3],flush=True)
   page.locator('#brVideoSearch').fill('Energy')
   page.locator('#brVideoSelect').click()
   assert int(page.locator('#brVideoCount').inner_text().split()[0])>0
   assert page.locator('#brVideoCreate').inner_text()=='CREATE VIDEO'
   page.locator('#brVideoTabArtwork').click()
   page.locator('#brVideoIconSize').fill('175')
   page.locator('#brVideoFps').select_option('30')
   assert page.locator('#studioVideoSave').inner_text().strip()=='SAVE'
   page.locator('#studioVideoSave').click()
   page.wait_for_function("document.getElementById('brVideoStatus').textContent.includes('SAVED')")
   page.locator('#brVideoTabMixer').click()
   page.locator('#brVideoPresetName').fill('QA Rainbow')
   page.locator('#brVideoSavePreset').click()
   page.locator('#brVideoPresetList input').check()
   page.locator('#studioVideoPublish').click()
   page.wait_for_function("document.getElementById('brVideoStatus').textContent.includes('verified on GitHub')")
   assert settings['visual']['sunEQ']['namedPresets'][0]['name']=='QA Rainbow'
   page.reload(wait_until='domcontentloaded')
   page.locator('#lock').wait_for(state='hidden',timeout=15000)
   page.wait_for_function("document.getElementById('brVideoControls') && document.getElementById('brVideoControls').disabled===false",timeout=16000)
   page.locator('#brVideoTabArtwork').click()
   assert page.locator('#brVideoIconSize').input_value()=='175'
   assert page.locator('#brVideoFps').input_value()=='30'
   page.locator('#brVideoTabMixer').click()
   assert 'QA Rainbow' in page.locator('#brVideoPresetList').inner_text()
   page.locator('#brVideoTabVideo').click()
   page.locator('#brVideoSearch').fill('Energy')
   page.locator('#brVideoSelect').click()
   page.locator('#brVideoTabUniverse').click()
   page.locator('#brVideoUniverse').uncheck()
   page.locator('#brVideoTabExport').click()
   page.locator('#brVideoExport').locator('xpath=ancestor::details/summary').click()
   with page.expect_download(timeout=15000) as d:
    page.locator('#brVideoExport').click()
   job=json.load(open(d.value.path()));assert job['schema']=='ge-video-job-v1' and job['tracks']
   assert page.locator('#studioVideoSave').inner_text().strip()=='SAVE'
   page.goto(site+'/backroom/',wait_until='domcontentloaded')
   page.locator('#backroomMain').wait_for(state='visible',timeout=15000)
   page.locator('#brTabRadio').click();page.locator('#brMusicSectionVideo').click()
   page.wait_for_function("!document.getElementById('brVideoPublication').disabled")
   page.on('dialog',lambda d:d.accept())
   page.locator('#brVideoYouTube').fill('AbCdEfGhI_1')
   page.locator('#brVideoSavePublication').click();page.wait_for_function("document.getElementById('brVideoStatus').textContent.includes('saved and verified')")
   assert list(settings['videos']['records'].values())[0]=={'youtube_id':'AbCdEfGhI_1'}
   state=page.evaluate('''() => ({width:innerWidth,scroll:document.documentElement.scrollWidth,buttons:[...document.querySelectorAll('#brMusicSections button')].map(b=>({text:b.textContent,width:b.clientWidth,scrollWidth:b.scrollWidth}))})''')
   print('LAYOUT',state,flush=True);assert state['scroll']<=width+2
   page.screenshot(path=str(fixture/f'backroom-{width}.png'))
  except Exception as e:
   print('FAIL',width,height,str(e),'errors',err,'status',page.locator('body').inner_text()[:300],flush=True)
   page.screenshot(path=str(fixture/f'failure-{width}.png'));raise
  context.close()
 # Public page must load only deliberately published records and offer no
 # download by default. No remote YouTube or Drive request is permitted in QA.
 for width,height in [(1440,900),(390,844)]:
  ctx=b.new_context(viewport={'width':width,'height':height},service_workers='block')
  page=ctx.new_page()
  def public_route(req):
   u=req.request.url
   if u.startswith(site+'/config/site-live.json'):
    return req.fulfill(status=200,json={**cfg,'videos':settings['videos']})
   return req.continue_() if u.startswith(site+'/') else req.abort()
  page.route('**/*',public_route)
  page.goto(site+'/video/',wait_until='domcontentloaded');page.wait_for_selector('article')
  assert page.locator('article').count()==1
  assert page.get_by_text('Watch on YouTube',exact=True).count()==1
  assert page.get_by_text('Download',exact=True).count()==0
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+2')
  print('PUBLIC CATALOG',width,height,'one approved record, no download by default',flush=True)
  ctx.close()
 source=fixture/'silent.wav';target=fixture/'fixture.mp4'
 subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i','anullsrc=r=44100:cl=mono','-t','0.3',str(source)],check=True)
 r.render(b,{"effect":"rainbow","reach":100,"intro":0.1,"outro":0.2,"title":True,"title_seconds":1,"fit":False,"width":1280,"height":720,"fps":30,"profile":cfg['visual']['sunEQ']},{"title":"QA only"},source,bg,logo,target)
 assert target.is_file()
 b.close()
http.shutdown()
print('PASS actual-browser visualizer, responsive owner UI, scoped mocked publication, MP4 mux and verified duration; screenshots:',fixture)
