"""Exercise the real backend ownership cleanup function with isolated fixtures.
No BLITZ host, credentials, public stream or live network calls.
"""
import ast
import pathlib
import threading
source=pathlib.Path(__file__).resolve().parents[1]/'radio-backend/control-server.py'
tree=ast.parse(source.read_text())
cleanup=next(x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name=='realtime_cleanup')
class Engine:
    def __init__(self):self.stops=[]
    def stop(self,**kw):self.stops.append(kw)
engine=Engine()
state={'owner':'dj','session_id':'fixture','adapter_id':'fixture'}
ns={'REALTIME_LOCK':threading.RLock(),'REALTIME_STATE':state,'realtime_configured':lambda:False,'broadcast_engine':lambda:engine}
exec(compile(ast.Module(body=[cleanup],type_ignores=[]),str(source),'exec'),ns)
try:ns['realtime_cleanup'](owner='studio',force=False)
except RuntimeError:pass
else:raise AssertionError('Studio should be refused when DJ owns Realtime')
assert state['owner']=='dj' and not engine.stops
state.update(owner='none')
ns['realtime_cleanup'](owner='studio',force=False)
assert not engine.stops,'No owned reservation must not result in global PCM stop'
state.update(owner='studio')
ns['realtime_cleanup'](owner='studio',force=False)
assert state['owner']=='none' and engine.stops==[{'owner':'studio','force':True}]
print('PASS: backend realtime cleanup preserves other owner and never stops all PCM sources for missing Studio reservation.')
