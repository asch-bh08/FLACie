# The helper's index: built once per song, kept on disk, picked up again after a restart, redone when the file changes.
import os
import numpy as np

def test_index_is_kept_and_resumed(tmp_path, monkeypatch=None):
    os.environ["HUM_ROOT"] = str(tmp_path); os.environ["HUM_CACHE"] = str(tmp_path / "cache")
    import importlib, server
    importlib.reload(server)
    music = tmp_path / "Music" / "A"; music.mkdir(parents=True)
    for i in range(3): (music / f"{i}.flac").write_bytes(b"x")
    calls = []
    def fake(path):
        calls.append(path); return np.array([60, 60, np.nan, 62, 62, np.nan, 64, 64, np.nan, 65, 65], dtype=float)
    server.build(melody=fake)
    assert len(calls) == 3 and len(server.index) == 3
    server.index.clear(); server.load_all()
    assert len(server.index) == 3 and list(server.index["Music/A/0.flac"]) == [2, 2, 1]
    calls.clear(); server.build(melody=fake)
    assert calls == []                       # nothing redone
    os.utime(music / "1.flac", (1, 1)); server.build(melody=fake)
    assert len(calls) == 1                   # the changed file only
