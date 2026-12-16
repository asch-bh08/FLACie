"""The job server's own rules: library paths only, known styles only, one job per ask, made versions not made again."""
import os

import pytest

os.environ.setdefault("REMIX_KEY", "test")
import server  # noqa: E402


@pytest.fixture
def lib(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "ROOT", str(tmp_path))
    server.jobs.clear()
    d = tmp_path / "music" / "A"
    d.mkdir(parents=True)
    (d / "A - Song.flac").write_bytes(b"x")
    (d / "A - Song (FLACie Sped Up).flac").write_bytes(b"x")
    (tmp_path / "secret.txt").write_text("no")
    return tmp_path


@pytest.mark.parametrize("bad", ["../etc/passwd.flac", "/etc/passwd", "music/../../x.flac", "secret.txt", "C:/x.flac", ""])
def test_paths_outside_the_library_are_refused(lib, bad):
    with pytest.raises((ValueError, FileNotFoundError)):
        server.submit(bad, "bass", False)


def test_unknown_style_is_refused(lib):
    with pytest.raises(ValueError):
        server.submit("music/A/A - Song.flac", "nightcore", True)


def test_a_made_version_is_not_made_again(lib):
    with pytest.raises(ValueError):
        server.submit("music/A/A - Song (FLACie Sped Up).flac", "bass", True)


def test_the_same_ask_is_the_same_job(lib):
    a = server.submit("music/A/A - Song.flac", "slowed", True)
    b = server.submit("music/A/A - Song.flac", "slowed", True)
    c = server.submit("music/A/A - Song.flac", "sped", True)
    assert a["id"] == b["id"] != c["id"]
    assert a["state"] == "queued"


# owner, 16 Dec (1r6): "make make a version so much quicker somehow": a previewed song is split ahead, and that never holds up anyone's ask
def ahead(monkeypatch, secs):
    import sys
    monkeypatch.setattr(server, "ahead_command", lambda full: [sys.executable, "-c", f"import time,sys; print('stems 30%', file=sys.stderr, flush=True); time.sleep({secs})"])


def test_split_ahead_runs_to_its_end_when_nobody_waits(lib, monkeypatch):
    ahead(monkeypatch, 0.2)
    assert server.split_ahead(str(lib / "music/A/A - Song.flac"), poll=0.05)


def test_split_ahead_stops_for_another_ask(lib, monkeypatch):
    import time
    (lib / "music/A/B - Other.flac").write_bytes(b"x")
    server.submit("music/A/B - Other.flac", "bass", True)
    ahead(monkeypatch, 20)
    t = time.time()
    assert not server.split_ahead(str(lib / "music/A/A - Song.flac"), poll=0.05)
    assert time.time() - t < 5


def test_the_version_itself_waits_for_the_split_and_shows_it(lib, monkeypatch):
    monkeypatch.setattr(server.remix, "probe", lambda p: {"tags": {}})
    j = server.submit("music/A/A - Song.flac", "bass", False)
    ahead(monkeypatch, 1.5)
    assert server.split_ahead(j["src"], poll=0.05)
    assert j["stage"] == "stems" and j["percent"] == 30


def test_next_job_offers_the_song_to_split_only_when_nothing_waits(lib, monkeypatch):
    monkeypatch.setattr(server, "prep", "x")
    assert server.next_job() is None
    j = server.submit("music/A/A - Song.flac", "sped", True)
    assert server.next_job() is j
