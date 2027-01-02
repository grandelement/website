"""Reconcile GE jobs with local media. Only prepare and details contact Facebook."""
import argparse, csv, json, re, subprocess, tempfile, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from ge_sample_prepare import hashfile, iso, transcribe_catalog

VIDEO = {'.mp4','.webm','.mov','.mkv','.m4v'}
META = 'title creator timestamp release_timestamp release_date uploader uploader_id uploader_url channel channel_url description upload_date duration width height fps id webpage_url'.split()

def identity(url):
    u = urlparse(url)
    if u.hostname == 'facebook.com' or (u.hostname or '').endswith('.facebook.com'):
        video = re.fullmatch(r'/(?:reels?|(?:[^/]+/)?videos)/(\d+)/?', u.path)
        v = parse_qs(u.query).get('v',[''])[0]
        if video: return 'fb:'+video[1]
        if u.path.rstrip('/') in ('/watch','/video.php') and v.isdigit(): return 'fb:'+v
        if re.fullmatch(r'/share/[rv]/[\w-]+/?',u.path): return u.path.rstrip('/')
    return url

def keys(c):
    yield identity(c['source_url'])
    video = str((c.get('download_source_metadata') or {}).get('id'))
    if video.isdigit(): yield 'fb:'+video

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def probe(path):
    p = subprocess.run(['ffprobe','-v','error','-show_entries','format=duration:stream=codec_type,width,height,codec_name','-of','json',str(path)],capture_output=True,timeout=45,check=True)
    data = json.loads(p.stdout)
    duration = float(data['format']['duration'])
    if not 0 < duration < float('inf'): raise ValueError('Invalid duration')
    return duration,data['streams']

def fetch(url,folder=None):
    cmd = ['yt-dlp','--ignore-config','--socket-timeout','15','--retries','1','--fragment-retries','1','--no-playlist','--cookies-from-browser','firefox']
    if folder:
        cmd += ['--write-info-json','--write-subs','--write-auto-subs','--sub-langs','en.*,en','--sub-format','vtt','--merge-output-format','mp4','-f','bv*+ba/b','-o',str(folder/'clip.%(ext)s')]
    else: cmd += ['--skip-download','--dump-single-json']
    p = subprocess.run(cmd+['--',url],capture_output=True,timeout=240)
    if p.returncode:
        raise ValueError('Source unavailable. Check Firefox login, link and yt-dlp.')
    m = read(folder/'clip.info.json') if folder else json.loads(p.stdout)
    return {k:m.get(k) for k in META}

def useful(value):
    if not isinstance(value,str):return ''
    value=' '.join(value.split())
    if not value or re.fullmatch(r'(?:facebook(?: video)?|untitled(?: video)?|watch|play|go to link|open attachment.*|source · .*|https?://.*)',value,re.I):return ''
    return value

def safe_name(value,limit):
    value=re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_',value).strip(' .')[:limit].rstrip(' .')
    if re.fullmatch(r'(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?',value,re.I):value='_'+value
    return value

def archive_name(c,digest):
    m=c.get('download_source_metadata') or {}
    uploader=next((v for x in (m.get('uploader'),m.get('channel'),c.get('uploader_name'),c.get('poster_name'),c.get('creator')) if (v:=useful(x))), 'Unknown uploader')
    def lines(value):
        return [v for x in str(value or '').splitlines() if (v:=useful(x)) and not v.startswith('#')]
    title=next((v for x in (c.get('original_title'),m.get('title'),*lines(m.get('description')),c.get('title'),c.get('comment'),*lines(c.get('transcript'))) if (v:=useful(x))), 'Untitled clip')
    title=re.sub(r'^Preview · ','',title)
    return ' - '.join([safe_name(uploader,30) or 'Unknown uploader',safe_name(title,52) or 'Untitled clip',digest[:8]])

def make_loop(source, digest, duration, gif=False):
    folder=source.parent/('Radio-Loops-'+digest[:8])
    folder.mkdir(exist_ok=True)
    settings=folder/'Loop-Settings.json'
    cfg=read(settings) if settings.exists() else {'start':0,'end':min(8,duration),'fps':24,'approved':False}
    start,end=float(cfg['start']),float(cfg['end'])
    fps=int(cfg.get('fps',24))
    if not 0<=start<end<=duration+.001 or end-start>30 or fps not in (12,15,24,30):raise ValueError('Invalid loop settings')
    vf=f"fps={fps},scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2"
    formats=[('mp4',['-c:v','libx264','-pix_fmt','yuv420p','-b:v','700k','-maxrate','900k','-bufsize','900k','-movflags','+faststart']),('webm',['-c:v','libvpx-vp9','-b:v','600k','-deadline','good','-cpu-used','4'])]
    if gif:formats.append(('gif',['-filter_complex',vf+',split[a][b];[a]palettegen[p];[b][p]paletteuse','-loop','0']))
    with tempfile.TemporaryDirectory(dir=folder,prefix='.ge-stage') as stage:
        for ext,args in formats:
            out=Path(stage)/('Radio-Loop.'+ext)
            cmd=['ffmpeg','-nostdin','-v','error','-y','-ss',str(start),'-i',str(source),'-t',str(end-start),'-an','-map_metadata','-1']
            if ext!='gif':cmd+=['-vf',vf]
            subprocess.run(cmd+args+[str(out)],check=True,timeout=600)
            if not out.stat().st_size:raise ValueError('Empty loop')
        for ext,_ in formats:(Path(stage)/('Radio-Loop.'+ext)).replace(folder/('Radio-Loop.'+ext))
    cfg.update(source_sha256=digest,approved=False)
    tmp=settings.with_suffix('.partial');tmp.write_text(json.dumps(cfg,indent=2));tmp.replace(settings)
    return folder

def radio(source,dest,old):
    if dest.exists():
        if not old or hashfile(dest)!=old: raise ValueError('MP3 needs review')
        if abs(probe(dest)[0]-probe(source)[0])>1: raise ValueError('MP3 length mismatch')
    else:
        tmp = dest.with_suffix('.partial.mp3')
        try:
            subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror','-y','-i',str(source),'-map','0:a:0','-vn','-map_metadata','-1','-c:a','libmp3lame','-b:a','128k',str(tmp)],check=True,timeout=600)
            if abs(probe(tmp)[0]-probe(source)[0])>1: raise ValueError('Audio length mismatch')
            tmp.replace(dest)
        finally: tmp.unlink(missing_ok=True)
    return dest,hashfile(dest)

class Archive:
    def __init__(self,root,catalog):
        self.root=root
        self.links,self.files,self.history,self.radio_hash,self.radio_paths={},{},{},{},{}
        self.warnings=[]
        self.model=None
        for job in sorted(root.parent.glob('GE-job-*.json'),key=lambda p:p.stat().st_mtime):
            if job==catalog: continue
            try:
                for record in read(job)['clips']: self.remember(record)
            except (OSError,ValueError,TypeError,KeyError,AttributeError): self.warnings.append(job.name)
        for path in sorted(root.rglob('*')):
            if path.suffix.lower() not in VIDEO or not path.is_file() or not path.resolve().is_relative_to(root): continue
            if any(part.startswith(('.ge-stage','Radio-Loops-')) for part in path.relative_to(root).parts): continue
            try:
                digest=hashfile(path)
                self.files.setdefault(digest,[]).append(path)
                info=path.with_suffix('.info.json')
                if info.exists():
                    m=read(info)
                    url=m.get('original_url') or m.get('webpage_url')
                    if url:
                        self.remember(dict(id=path.stem,source_url=url,media_sha256=digest,download_source_metadata={k:m.get(k) for k in META}))
            except (OSError,ValueError,TypeError,AttributeError): self.warnings.append(path.name)

    def remember(self,c):
        if not c.get('source_url'): return
        digest=c.get('media_sha256') or c.get('transcript_source_sha256')
        if not digest: return
        for k in keys(c): self.links.setdefault(k,{})[digest]=c
        if c.get('radio_sha256'):
            self.radio_hash[digest]=c['radio_sha256']
            if c.get('radio_filename'): self.radio_paths[digest]=c['radio_filename']
        if c.get('transcript_status') in ('complete','no_speech'):
            self.history[digest]={k:v for k,v in c.items() if k.startswith('transcript') and k!='transcript_error'}

    def match(self,c):
        known={}
        for k in keys(c): known.update(self.links.get(k,{}))
        expected=c.get('expected_sha256')
        if expected: known.setdefault(expected,c)
        if known and not expected:
            c['expected_sha256']=next(iter(known))
        if len(known)>1: raise ValueError('Conflicting source hashes. Review files.')
        if known:
            digest,prior=next(iter(known.items()))
            if not c.get('download_source_metadata'): c['download_source_metadata']=prior.get('download_source_metadata')
            if digest in self.files: return digest
        if any(p.suffix.lower() in VIDEO for p in self.root.glob(c['id']+'.*')):
            raise ValueError('Unverified file or changed content. Review before retry.')
        return None

    def download(self,c):
        with tempfile.TemporaryDirectory(dir=self.root,prefix='.ge-stage') as folder:
            stage=Path(folder)
            m=fetch(c['source_url'],stage)
            prior=(c.get('download_source_metadata') or {}).get('id')
            if prior and m.get('id') and str(m['id'])!=str(prior): raise ValueError('Source ID changed during download')
            c['download_source_metadata']=m
            files=[p for p in stage.iterdir() if p.suffix.lower() in VIDEO]
            if len(files)!=1: raise ValueError('No unique video')
            source=files[0]
            if not any(s['codec_type']=='video' for s in probe(source)[1]): raise ValueError('No video stream')
            digest=hashfile(source)
            if c.get('expected_sha256') and digest!=c['expected_sha256']: raise ValueError('Replacement differs from prior download')
            if digest in self.files: return digest
            name=archive_name(c,digest)
            destdir=self.root/name
            # A staged folder is moved as a unit, never overwrite a matching name.
            if destdir.exists():raise ValueError('Existing folder needs review')
            for path in sorted(stage.glob('clip.*'),key=lambda p:p==source):
                path.rename(stage/(name+path.name[4:]))
            stage.rename(destdir)
            self.files[digest]=[destdir/(name+source.suffix)]
            return digest

    def rename_managed(self,c,source,digest):
        folder=source.parent
        name=archive_name(c,digest)
        # Loose/imported files are not ours to reorganize.
        if folder==self.root or not (source.with_suffix('.info.json').is_file() or (folder/'Metadata.json').is_file()):
            raise ValueError('Not a managed clip folder; left unchanged')
        if len([p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in VIDEO])!=1:
            raise ValueError('Multiple videos in folder; left unchanged')
        target=folder.with_name(name)
        if target!=folder and target.exists():raise ValueError('Named folder already exists')
        pairs=[]
        for p in folder.iterdir():
            if p.is_file() and p.name.startswith(source.stem+'.'):
                pairs.append((p,folder/(name+p.name[len(source.stem):])))
        audio=(self.root/c['radio_filename']).resolve() if c.get('radio_status')=='complete' and c.get('radio_filename') else None
        if audio and audio.parent in (folder,self.root) and not any(p==audio for p,_ in pairs):
            pairs.append((audio,folder/(name+'.mp3')))
        pairs=[(p,q) for p,q in pairs if p!=q]
        if len({q for _,q in pairs})!=len(pairs) or any(q.exists() for _,q in pairs):
            raise ValueError('Filename collision; left unchanged')
        done=[]
        try:
            for p,q in pairs:p.rename(q);done.append((p,q))
            if target!=folder:folder.rename(target)
        except OSError:
            for p,q in reversed(done):q.rename(p)
            raise
        new=target/(name+source.suffix)
        self.files[digest]=[new if p==source else p for p in self.files[digest]]
        c.update(local_media_filename=new.relative_to(self.root).as_posix(),
                 matching_files=[p.relative_to(self.root).as_posix() for p in self.files[digest]])
        if audio and audio.parent in (folder,self.root):
            c['radio_filename']=(target/(name+'.mp3')).relative_to(self.root).as_posix()
        self.remember(c)

    def process(self,c,mode,model,save):
        digest=self.match(c)
        if mode=='details' or (mode=='prepare' and not digest):
            c['stage']='Looking up source';save()
            previous=c.get('download_source_metadata') or {}
            fresh=fetch(c['source_url'])
            if previous.get('id') and fresh.get('id') and str(previous['id'])!=str(fresh['id']):
                raise ValueError('Source ID changed. Check original link.')
            c['download_source_metadata']={**previous,**{k:v for k,v in fresh.items() if v is not None}}
            digest=self.match(c)
        if not digest and mode=='prepare':
            c['stage']='Downloading';save()
            digest=self.download(c)
        if not digest:
            if mode in ('rename','loops','loops-gif'):raise ValueError('Archived video not found')
            c['download_status']='missing'
            return
        paths=self.files[digest]
        source=paths[0]
        duration,streams=probe(source)
        video=next((s for s in streams if s['codec_type']=='video'),None)
        if not video: raise ValueError('No video stream')
        c.update(local_media_filename=source.relative_to(self.root).as_posix(),media_sha256=digest,
                 media_duration=duration,media_width=video.get('width'),media_height=video.get('height'),
                 download_status='complete',matching_files=[p.relative_to(self.root).as_posix() for p in paths])
        c.update(self.history.get(digest,{}))
        self.remember(c)
        if mode in ('loops','loops-gif'):
            c['stage']='Rendering radio loops';save()
            c['loop_folder']=make_loop(source,digest,duration,mode=='loops-gif').relative_to(self.root).as_posix()
            return
        if not any(s['codec_type']=='audio' for s in streams):
            c.update(radio_status='no_audio',transcript_status='no_audio')
            if mode=='rename':self.rename_managed(c,source,digest)
            return
        old=self.radio_hash.get(digest)
        recorded=(self.root/self.radio_paths[digest]).resolve() if digest in self.radio_paths else None
        candidates=[recorded,source.with_suffix('.mp3'),source.parent/('GE-'+digest+'.mp3'),self.root/('GE-'+digest+'.mp3')]
        mp3=next((p for p in candidates if p and p.is_relative_to(self.root) and p.is_file()),source.parent/(source.stem+'.mp3' if source.parent!=self.root and source.stem==source.parent.name else archive_name(c,digest)+'.mp3'))
        c['radio_status']='missing'
        if mode=='prepare' or mp3.exists():
            c['stage']='Checking MP3';save()
            try:
                name,sha=radio(source,mp3,old)
                c.update(radio_filename=name.relative_to(self.root).as_posix(),radio_sha256=sha,radio_status='complete')
                self.remember(c)
            except Exception:
                c.update(radio_status='failed',radio_error='Check MP3, FFmpeg and free space')
        if mode=='rename':
            if c.get('radio_status')=='failed':raise ValueError('MP3 verification failed; folder left unchanged')
            self.rename_managed(c,source,digest)
            return
        if mode!='prepare' or (c.get('transcript_timing_version')==2 and (c.get('transcript_words') or c.get('transcript_status')=='no_speech')): return
        c['stage']='Transcribing';save()
        if self.model is None:
            from faster_whisper import WhisperModel
            self.model=WhisperModel(str(model.resolve()),device='cpu',compute_type='int8',local_files_only=True)
        with tempfile.TemporaryDirectory(dir=self.root,prefix='.ge-stage') as folder:
            one=Path(folder)/'one.json'
            one.write_text(json.dumps({'clips':[{'id':c['id'],'local_media_filename':c['local_media_filename']}]}))
            transcribe_catalog(one,self.root,self.model,1)
            result=read(one)['clips'][0]
            if result.get('transcript_status')=='failed': raise ValueError('Transcription failed')
            c.update(result)
            self.remember(c)

def sidecars(root,c):
    if not c.get('local_media_filename') or c.get('download_status')!='complete':return
    source=root/c['local_media_filename']
    folder=source.parent if source.parent!=root else root/(c['id']+'-metadata')
    folder.mkdir(exist_ok=True)
    def atomic(name,value):
        dest=folder/name;tmp=dest.with_name(dest.name+'.partial')
        tmp.write_text(value,encoding='utf-8');tmp.replace(dest)
    def stamp(t,separator):
        ms=max(0,round(float(t)*1000));h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);sec,ms=divmod(ms,1000)
        return f'{h:02}:{m:02}:{sec:02}{separator}{ms:03}'
    segments=c.get('transcript_segments') or []
    if c.get('transcript_status') in ('complete','no_speech','no_audio'):
        atomic('Transcript.txt',c.get('transcript') or '')
        for ext,sep,header in [('srt',',',''),('vtt','.','WEBVTT\n\n')]:
            atomic('Subtitles.'+ext,header+'\n\n'.join(f"{i}\n{stamp(x['start'],sep)} --> {stamp(x['end'],sep)}\n{x['text']}" for i,x in enumerate(segments,1))+'\n')
    m=c.get('download_source_metadata') or {}
    atomic('Source-and-Credits.txt','Source: '+c['source_url']+'\nUploader: '+str(m.get('uploader') or '')+'\nSpeaker: '+str(c.get('speaker') or '')+'\nCredit: '+str(c.get('creator_credit') or '')+'\nRights: unreviewed; verify before publication.\n')
    if not (folder/'Preview.jpg').exists():
        tmp=folder/'Preview.partial.jpg'
        try:
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(source),'-frames:v','1','-vf','scale=640:-2',str(tmp)],check=True,timeout=60)
            tmp.replace(folder/'Preview.jpg')
        finally:tmp.unlink(missing_ok=True)
    atomic('Metadata.json',json.dumps(c,ensure_ascii=False,indent=2))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--catalog',type=Path,required=True)
    p.add_argument('--model',type=Path,required=True)
    p.add_argument('--authorized',action='store_true')
    p.add_argument('--mode',choices=['audit','prepare','details','rename','loops','loops-gif'],default='prepare')
    p.add_argument('--limit',type=int,default=0)
    a=p.parse_args()
    if not a.authorized:p.error('Confirm authorization')
    catalog=a.catalog.resolve()
    root=catalog.parent/'Videos';root.mkdir(exist_ok=True)
    data=read(catalog)
    clips=data['clips']
    last=0
    def save(force=False):
        nonlocal last
        if not force and time.monotonic()-last<2:return
        last=time.monotonic()
        tmp=catalog.with_suffix('.json.partial')
        tmp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
        for attempt in range(10):
            try:
                tmp.replace(catalog)
                break
            except PermissionError:
                if attempt==9:raise
                time.sleep(.1)
    archive=Archive(root,catalog)
    data['scan_warnings']=archive.warnings
    data['video_files']=sum(map(len,archive.files.values()))
    data['duplicate_files']=data['video_files']-len(archive.files)
    failures=0
    for c in clips[:a.limit or None]:
        if not re.fullmatch(r'[A-Za-z0-9_-]+',c.get('id','')): raise ValueError('Invalid ID')
        archive.remember(c)
        c.pop('job_error',None)
        try:
            archive.process(c,a.mode,a.model,lambda: save(True))
            if a.mode=='prepare':sidecars(root,c)
            elif a.mode=='rename':
                source=root/c['local_media_filename'];metadata=source.parent/'Metadata.json'
                tmp=metadata.with_suffix('.json.partial');tmp.write_text(json.dumps(c,ensure_ascii=False,indent=2),encoding='utf-8');tmp.replace(metadata)
        except Exception as exc:
            failures+=1
            c['job_error']=str(exc)[:160] if type(exc)==ValueError else 'Check media tools and files ('+type(exc).__name__+')'
        else:
            if c.get('radio_status')=='failed': failures+=1
        c.update(stage='Checked',checked_at=iso())
        save(a.mode=='prepare')
    data['inventory']=[dict(sha256=digest,files=[p.relative_to(root).as_posix() for p in paths])
                       for digest,paths in archive.files.items()]
    save(True)
    fields=sorted({k for c in clips for k in c})
    with catalog.with_suffix('.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=fields);writer.writeheader()
        for c in clips:
            row={k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in c.items()}
            writer.writerow({k:"'"+v if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@')) else v for k,v in row.items()})
    return int(bool(failures or archive.warnings))
if __name__=='__main__':raise SystemExit(main())


