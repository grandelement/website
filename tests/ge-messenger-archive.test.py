"""Offline archive fixtures; no account access or protected media."""
import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile
import zipfile
import io
import wave
import csv

script = pathlib.Path(__file__).resolve().parents[1] / 'video-studio/ge_messenger_import.py'
with tempfile.TemporaryDirectory() as temp:
    root = pathlib.Path(temp)
    b = io.BytesIO()
    with wave.open(b, 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(8000)
        f.writeframes(b'\x00\x00' * 800)
    media = b.getvalue()
    p = 'messages/inbox/first/audio/clip.wav'
    q = 'messages/inbox/second/audio/clip.wav'
    missing = 'messages/inbox/first/audio/missing.wav'
    duplicate = 'messages/inbox/first/audio/ambiguous.wav'
    shared = {'sender_name': '=Sender', 'timestamp_ms': 1700000000000,
              'audio_files': [{'uri': p, 'creation_timestamp': 1690000000},
                              {'uri': missing}, {'uri': duplicate}, {'uri': '../not-authorized.wav'}],
              'share': {'link': 'https://www.facebook.com/reel/123?fbclid=tracking'}}
    other = {'sender_name': 'Another sender', 'timestamp_ms': 1700000100000,
             'audio_files': [{'uri': p}, {'uri': q, 'creator_name': 'Explicit creator'}]}
    paths = {'messages/inbox/first/message_1.json': {'title':'First', 'messages':[shared]},
             'messages/inbox/second/message_1.json': {'title':'Second', 'messages':[other]}}
    zip_path = root / 'archive.zip'
    with zipfile.ZipFile(zip_path,'w') as z:
        for k,v in paths.items(): z.writestr(k,json.dumps(v))
        z.writestr(p,media); z.writestr(q,media+b'\x00\x00')
        z.writestr(duplicate,media)
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter('ignore',UserWarning)
            z.writestr(duplicate,media)
    output = root / 'private'
    def run(src, dest):
        f = dest / 'ge-messenger-links.json'
        subprocess.run([sys.executable,str(script),str(src),'--media-dir',str(dest),
                        '--output',str(f),'--csv',str(dest/'ge-messenger-links.csv')],check=True,capture_output=True)
        return json.loads(f.read_text())
    result=run(zip_path,output)
    assert result['local_media_copied']==2, result
    assert len(result['media_copy_errors'])==2, result
    assert result['conversations_processed']==2 and result['messages_processed']==2
    records = {x.get('attachment_path') or x.get('source_url'):x for x in result['clips']}
    assert len(records)==5
    a,c=records[p],records[q]
    assert len(a['message_sources'])==2 and a['creator_name'] is None
    assert a['rights_status']=='unreviewed' and c['creator_name']=='Explicit creator'
    assert a['post_date'].startswith('2023-07-22')
    assert a['sha256']==hashlib.sha256(media).hexdigest()
    assert c['media_file']!=a['media_file']
    assert (output/a['media_file']).read_bytes()==media
    assert records['https://www.facebook.com/reel/123']['media_file'] is None
    rows=list(csv.reader((output/'ge-messenger-links.csv').open()))
    assert any("'=Sender" in r for r in rows),rows
    assert run(zip_path,output)['local_media_copied']==2
    # Separate extracted archive: same stable identifiers and source paths.
    folder=root/'extracted'
    for k,v in paths.items():
        target=folder/k; target.parent.mkdir(parents=True,exist_ok=True); target.write_text(json.dumps(v))
    for k,data in [(p,media),(q,media+b'\x00\x00')]:
        target=folder/k;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
    result2=run(folder,root/'private2')
    assert result2['local_media_copied']==2
    assert sorted(x['id'] for x in result2['clips'])==sorted(x['id'] for x in result['clips'])
print('PASS: Meta ZIP and extracted archive, two conversations, stable source IDs, local media SHA256, duplicate path rejection, no inferred creator, formula-safe CSV, repeat-safe media copy.')
