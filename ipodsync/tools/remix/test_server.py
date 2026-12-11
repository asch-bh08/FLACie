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
