"""Local synthetic fixtures, no external media or model retrieval."""
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import wave

script=pathlib.Path(__file__).resolve().parents[1]/'video-studio/ge_sample_prepare.py'
spec=importlib.util.spec_from_file_location('prepare',script);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
assert mod.speech_bounds([{'start':.5,'end':1.2},{'start':1.5,'end':2}],3)==(.38,2.12)
try:mod.speech_bounds([],3)
except RuntimeError:pass
else:raise AssertionError('Empty speech detection should not invent boundaries')
class Seg:
    start=.3;end=.9;text=' Synthetic test segment '
class Info:language='en'
class FixtureModel:
    def transcribe(self,*args,**kwargs):return iter([Seg()]),Info()
with tempfile.TemporaryDirectory() as temp:
    root=pathlib.Path(temp);src=root/'quiet.wav';out=root/'prepared';out.mkdir()
    with wave.open(str(src),'wb') as f:
        f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000)
        import math,struct
        f.writeframes(b''.join(struct.pack('<h',int(11000*math.sin(2*math.pi*997*i/8000)) if 2400<=i<9600 else 0) for i in range(12000)))
    first=mod.prepare(src,out);again=mod.prepare(src,out)
    assert first['id']==again['id'] and first['sha256']==again['sha256']
    assert first['voice'] and first['rights_status']=='unreviewed' and first['duration_seconds']<1.5
    speech=mod.prepare(src,out,speech_model=FixtureModel())
    assert speech['id']!=first['id'] and speech['media_file']!=first['media_file']
    assert speech['analysis']['speech_segments'][0]['text']=='Synthetic test segment'
    assert speech['analysis']['source_trim_start']==.18 and speech['analysis']['source_trim_end']==1.02
    assert (out/first['media_file']).is_file() and (out/speech['media_file']).is_file()
print('PASS: stable prepared audio identity and hash, separate optional speech output, real local WAV trim, speech boundary contract with fixture model (not actual speech recognition).')
