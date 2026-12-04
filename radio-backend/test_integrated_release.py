"""Run real candidate rotation and device-control functions against isolated fixtures."""
import ast
import importlib.util
import json
import os
import random
import re
import tempfile
import threading
import time
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch
from rotation_transitions import station_id_gaps

ROOT=Path(__file__).parent

class DeviceControls(unittest.TestCase):
    def setUp(self):
        tree=ast.parse((ROOT/"control-server.py").read_text())
        names={"clamp_number","queue_dj_board_command","take_dj_board_commands","dj_shared_controls","update_dj_shared_controls"}
        assigns={"DJ_SHARED_CONTROL_LOCK","DJ_SHARED_CONTROLS"}
        nodes=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in names or isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in assigns for t in n.targets)]
        self.rows={key:dict(id=key,role=role,online=True,line_connected=role=="home",last_seen=time.time()) for key,role in (("mac","home"),("pc","home"),("phone","remote"),("ipad","remote"))}
        self.ns=dict(re=re,threading=threading,time=time,uuid=uuid,DJ_BOARD_LOCK=threading.RLock(),DJ_BOARD_PRESENCE=self.rows,DJ_BOARD_COMMANDS={},list_dj_board_presence=lambda:list(self.rows.values()))
        exec(compile(ast.Module(body=nodes,type_ignores=[]),"control-server.py","exec"),self.ns)
        self.change=self.ns["update_dj_shared_controls"]
        self.snapshot=self.ns["dj_shared_controls"]

    def test_device_isolation(self):
        self.change("phone",{"mic_level":30,"line_level":31,"line_air":True},"mac")
        self.change("ipad",{"mic_level":80,"line_level":90,"line_air":True},"pc")
        before=self.snapshot()
        self.change("phone",{"line_air":False},"mac")
        after=self.snapshot()
        self.assertEqual(after["mic_controls"]["phone"]["level"],30)
        self.assertEqual(after["mic_controls"]["ipad"]["level"],80)
        self.assertFalse(after["line_controls"]["mac"]["air"])
        self.assertTrue(after["line_controls"]["pc"]["air"])
        self.assertEqual(after["line_controls"]["pc"],before["line_controls"]["pc"])
        self.assertEqual(after["line_controls"]["mac"]["level"],31)

    def test_target_validation(self):
        with self.assertRaises(ValueError): self.change("phone",{"line_air":True})
        with self.assertRaises(ValueError): self.change("phone",{"line_air":True},"missing")
        self.rows["mac"]["line_connected"]=False
        with self.assertRaises(ValueError): self.change("phone",{"line_air":True},"mac")
        self.rows["mac"]["online"]=False
        with self.assertRaises(ValueError): self.change("phone",{"line_level":60},"mac")

    def test_command_revision_and_expiry(self):
        self.change("phone",{"mic_level":20})
        queue=self.ns["queue_dj_board_command"]
        queue("phone","mic_level",75)
        self.assertEqual(self.snapshot()["mic_controls"]["phone"]["level"],75)
        self.assertEqual(self.ns["take_dj_board_commands"]("phone"),[])
        queue("phone","mic_air",True)
        self.ns["DJ_BOARD_COMMANDS"]["phone"][0]["created_at"]-=30
        self.assertEqual(self.ns["take_dj_board_commands"]("phone"),[])
        self.rows["phone"]["last_seen"]-=30
        with self.assertRaises(ValueError): queue("phone","mic_air",True)

    def test_snapshot_is_independent(self):
        snapshot=self.change("phone",{"line_level":50},"mac")
        snapshot["line_controls"]["mac"]["level"]=150
        self.assertEqual(self.snapshot()["line_controls"]["mac"]["level"],50)

class RotationIntegration(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        spec=importlib.util.spec_from_file_location("ge_watcher_test",ROOT/"library-watcher.py")
        self.w=importlib.util.module_from_spec(spec)
        with patch.dict(os.environ,{"GE_DATA_DIR":temp.name,"GE_VAULT_ADMIN_TOKEN":""}):
            spec.loader.exec_module(self.w)
        self.w.PLAYLIST=Path(temp.name)/"rotation.m3u"
        self.w.ROTATION=Path(temp.name)/"rotation.json"
        self.songs=[dict(album="Love",title=str(n),path=f"ge-music/music/Grand Element - Love/Love_{n:02d}_Song.mp3",sha=str(n),ascap_work_id=str(100+n)) for n in range(1,9)]
        self.clips=[dict(path="ge-music/clips/Station Identification.mp3",title="GE Radio",album="Station Identification",sha="id")]
        self.music={"radioMasterSongPaths":[x["path"] for x in self.songs[:7]]}
        self.settings={"legacy":False,"crossfade_seconds":8,"custom_mix_enabled":False}

    def rotation(self,mode):
        self.music["radioPlaybackMode"]=mode
        self.w.build_rotation("candidate",list(reversed(self.songs)),self.clips,self.settings,self.music)
        return json.loads(self.w.ROTATION.read_text())

    def test_album_order(self):
        state=self.rotation("album")
        self.assertEqual(state["playback_mode"],"album")
        self.assertEqual(len(state["entries"]),84)
        self.assertEqual([x["path"] for x in state["entries"][:7]],self.music["radioMasterSongPaths"])
        self.assertTrue(all(x["kind"]=="song" for x in state["entries"]))
        self.assertTrue(all(x["ascap_work_id"] for x in state["entries"]))

    def test_shuffle_spacing(self):
        state=self.rotation("shuffle")
        count=0; songs=[]
        for entry in state["entries"]:
            if entry["kind"]=="station_id":
                self.assertIn(count,(4,5,6));count=0
            else:
                songs.append(entry["path"]);count+=1
        self.assertEqual(count,0)
        self.assertEqual(len(songs),84)
        self.assertEqual(set(songs),set(self.music["radioMasterSongPaths"]))
        self.assertIn('liq_cross_duration="1.0"',self.w.PLAYLIST.read_text())

    def test_partition(self):
        for count in (1,2,3,7,41,85,200):
            for seed in range(30):
                gaps=list(station_id_gaps(count*12,random.Random(seed)))
                self.assertEqual(sum(gaps),count*12)
                self.assertTrue(all(x in (4,5,6) for x in gaps))

    def test_custom_selection(self):
        self.settings.update(custom_mix_enabled=True,custom_mix_id="bangers")
        chosen=[self.songs[0]["path"],self.songs[7]["path"]]
        with patch.object(self.w,"active_custom_paths",return_value=chosen):
            state=self.rotation("album")
        self.assertEqual(set(x["path"] for x in state["entries"]),set(chosen))
        self.assertEqual(state["custom_mix_id"],"bangers")

if __name__=="__main__":
    unittest.main()
