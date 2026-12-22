"""Tests for the remix studio on a made-up 30 s song: a bass tone, a kick on every beat and a sung "vowel" (a buzz through two formants) over
noise. The stems are known (they are what the song was built from), so the styles are tested without Demucs; one test runs Demucs itself.
Run in the image: docker run --rm --memory 4g --cpus 4 flacie-remix:local python -m pytest -q /app"""
import os
import subprocess

import mutagen
import numpy as np
import pytest
import soundfile as sf

import remix

SR = 44100
BPM = 120.0
DUR = 30.0


def make_song():
    t = np.arange(int(SR * DUR)) / SR
    beat = 60.0 / BPM
    # bass: a note per bar, A1 / C2 / E2 / G1, with a pluck-like envelope per beat
    notes = [55.0, 65.41, 82.41, 49.0]
    bar = 4 * beat
    f = np.array([notes[int(x // bar) % 4] for x in t])
    phase = 2 * np.pi * np.cumsum(f) / SR
    env = np.exp(-((t % beat) / 0.35))
    bass = 0.35 * np.sin(phase) * env
    # kick: a falling sine burst on every beat
    kick = np.zeros_like(t)
    n = int(0.25 * SR)
    kt = np.arange(n) / SR
    burst = 0.8 * np.sin(2 * np.pi * (50 + 100 * np.exp(-kt * 30)) * kt) * np.exp(-kt * 14)
    for b in np.arange(0, DUR, beat):
        i = int(b * SR)
        kick[i:i + n] += burst[: len(kick) - i]
    # the voice: a 150 Hz buzz through formants at 700 and 1200 Hz (an "ah"), plus a little breath noise
    rng = np.random.default_rng(7)
    buzz = sum(np.sin(2 * np.pi * 150 * k * t) / k for k in range(1, 40))
    voice = remix.formant_filter(buzz, SR, [700.0, 1200.0]) * 0.08 + 0.01 * rng.standard_normal(len(t))
    voice *= (np.sin(2 * np.pi * t / 4) > -0.3)  # phrases
    other = 0.05 * np.sin(2 * np.pi * 440 * t) * (0.6 + 0.4 * np.sin(2 * np.pi * t / 8))  # a held A4 pad
    st = lambda x: np.stack([x, x * 0.97]).astype(np.float32)
    stems = {"drums": st(kick), "bass": st(bass), "vocals": st(voice), "other": st(other)}
    return stems, sum(stems.values())


@pytest.fixture(scope="module")
def song(tmp_path_factory):
    d = tmp_path_factory.mktemp("lib")
    stems, mix = make_song()
    src = str(d / "Test Artist - Test Song.flac")
    wav = str(d / "src.wav")
    sf.write(wav, mix.T, SR, subtype="PCM_24")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-metadata", "title=Test Song", "-metadata", "artist=Test Artist",
                    "-metadata", "album=Test Album", "-metadata", "date=2024", src], check=True)
    os.remove(wav)
    return {"src": src, "stems": stems, "mix": mix, "dir": str(d)}


def run(song, style, preview=False):
    out = remix.make(song["src"], style, out_dir=song["dir"], stems=song["stems"], preview=preview)
    audio, sr = sf.read(out["path"], always_2d=True)
    return out, audio.T.astype(np.float32), sr


@pytest.mark.parametrize("style,ratio", [("slowed", 0.85), ("deeper", 0.85), ("sped", 1.25), ("bass", 1.0)])
def test_length_follows_the_tempo(song, style, ratio):
    _, audio, sr = run(song, style)
    want = DUR / ratio
    assert sr == SR
    assert abs(audio.shape[1] / sr - want) < 0.25, (audio.shape[1] / sr, want)


@pytest.mark.parametrize("style", ["slowed", "deeper", "sped", "bass"])
def test_no_clipping(song, style):
    _, audio, sr = run(song, style)
    assert remix.true_peak_db(audio, sr) <= -1.0 + 0.05


def test_bass_boosted_keeps_the_loudness(song):
    out, audio, sr = run(song, "bass")
    before = remix.lufs(song["mix"], SR)
    after = remix.lufs(audio, sr)
    assert abs(after - before) <= 1.0, (before, after)
    assert out["lufs"] == pytest.approx(after, abs=0.2)


def test_bass_boosted_adds_a_sub_and_more_low_end(song):
    _, audio, sr = run(song, "bass")
    low = lambda x: remix.band_energy(x.mean(axis=0), SR, 20, 120) / remix.band_energy(x.mean(axis=0), SR, 120, 8000)
    assert low(audio) > low(song["mix"]) * 1.4
    # the sub: the octave below A1 (27.5 Hz) is too low, so A1 gets its own octave; C2 (65 Hz) gets 32.7 Hz under it
    bar = int(4 * 0.5 * SR)
    c2 = audio[:, bar + 2000: 2 * bar - 2000].mean(axis=0)
    assert remix.band_energy(c2, SR, 28, 38) > 4 * remix.band_energy(song["mix"][:, bar + 2000: 2 * bar - 2000].mean(axis=0), SR, 28, 38)


def voice_alone(song, style, tmp_path):
    """The style on the sung vowel alone (the other stems silent), so the formants are the voice's and nothing else's."""
    stems = {k: (v if k == "vocals" else np.zeros_like(v)) for k, v in song["stems"].items()}
    out = remix.make(song["src"], style, out_dir=str(tmp_path), stems=stems)
    audio, sr = sf.read(out["path"], always_2d=True)
    return remix.formants(audio.T.mean(axis=0), sr)


def test_slowed_keeps_pitch_and_formants(song, tmp_path):
    _, audio, sr = run(song, "slowed")
    assert remix.pitch_hz(audio.mean(axis=0), sr, 300, 600) == pytest.approx(440, rel=0.02)   # the pad's A4 stays A4
    peaks = voice_alone(song, "slowed", tmp_path)
    assert any(abs(p - 700) < 90 for p in peaks) and any(abs(p - 1200) < 140 for p in peaks), peaks


def test_slowed_deeper_drops_pitch_and_formants(song, tmp_path):
    _, audio, sr = run(song, "deeper")
    assert remix.pitch_hz(audio.mean(axis=0), sr, 300, 600) == pytest.approx(440 * 0.85, rel=0.02)
    peaks = voice_alone(song, "deeper", tmp_path)
    # both formants moved down with the pitch (700 -> 595, 1200 -> 1020): the classic "slowed" voice
    assert min(peaks) < 640 and any(abs(p - 1200 * 0.85) < 90 for p in peaks) and not any(abs(p - 1200) < 60 for p in peaks), peaks


def test_slowed_deeper_is_the_song_at_a_lower_speed_and_nothing_else(song, monkeypatch):
    """Turned down like a record: no stretching program at all, and turned up again it is the same sound (each kick as sharp as it was)."""
    monkeypatch.setattr(subprocess, "run", None)
    semis = remix.STYLES["deeper"]["semis"]
    x = song["mix"][:, : SR * 10]
    y = remix.stretch(x, SR, 0.85, semis, formant=False)
    assert abs(y.shape[1] - x.shape[1] / 0.85) < 2
    back = remix.stretch(y, SR, 1 / 0.85, -semis, formant=False)
    n = min(back.shape[1], x.shape[1]) - 2000
    left = x[:, 1000:n] - back[:, 1000:n]
    assert 10 * np.log10(np.mean(left ** 2) / np.mean(x[:, 1000:n] ** 2)) < -40


def test_sped_up_keeps_pitch(song):
    _, audio, sr = run(song, "sped")
    assert remix.pitch_hz(audio.mean(axis=0), sr, 300, 600) == pytest.approx(440, rel=0.02)


@pytest.mark.parametrize("style", ["slowed", "bass"])
def test_tags_are_written(song, style):
    out, _, _ = run(song, style)
    name = remix.STYLES[style]["name"]
    assert os.path.basename(out["path"]) == f"Test Artist - Test Song (FLACie {name}).flac"
    tags = mutagen.File(out["path"])
    assert tags["title"] == [f"Test Song (FLACie {name})"]
    assert tags["artist"] == ["Test Artist"] and tags["album"] == ["Test Album"]
    assert tags["flacie_remix"] == [name]


def test_preview_is_ten_seconds_of_the_loudest_part(song, tmp_path):
    out = remix.make(song["src"], "slowed", out_dir=str(tmp_path), stems=song["stems"], preview=True)
    info = sf.info(out["path"])
    assert 9.5 <= info.duration <= 10.5
    assert out["path"].startswith(str(tmp_path)) and "preview" in os.path.basename(out["path"])


def test_out_of_the_library_is_refused(tmp_path):
    with pytest.raises(ValueError):
        remix.resolve("../etc/passwd", root=str(tmp_path))
    with pytest.raises(ValueError):
        remix.resolve("/etc/passwd", root=str(tmp_path))
    with pytest.raises(ValueError):
        remix.make(str(tmp_path / "x.flac"), "nightcore", out_dir=str(tmp_path))


def test_loudest_window_finds_the_loud_part():
    x = np.zeros((2, SR * 40), dtype=np.float32)
    x[:, SR * 22: SR * 32] = 0.5
    start = remix.loudest_window(x, SR, 10.0)
    assert 20.0 <= start <= 23.0


@pytest.mark.skipif(not os.environ.get("REMIX_SLOW"), reason="Demucs on 30 s takes a minute; REMIX_SLOW=1 runs it")
def test_demucs_splits_the_song(song, tmp_path):
    stems = remix.separate(song["src"], cache_dir=str(tmp_path))
    assert set(stems) == {"drums", "bass", "vocals", "other"}
    n = song["mix"].shape[1]
    assert abs(stems["bass"].shape[1] - n) < SR // 10
    # the bass stem holds the bass tone more than the drums stem does
    b = remix.band_energy(stems["bass"].mean(axis=0), SR, 40, 90)
    assert b > remix.band_energy(stems["vocals"].mean(axis=0), SR, 40, 90)
    again = remix.separate(song["src"], cache_dir=str(tmp_path))  # cached the second time
    assert np.allclose(again["bass"], stems["bass"], atol=1e-3)


def test_best_bits_runs_and_stays_clean(song, tmp_path):
    out = remix.make(song["src"], "best", out_dir=str(tmp_path), stems=song["stems"])
    audio, sr = sf.read(out["path"], always_2d=True)
    assert 8 <= audio.shape[0] / sr <= DUR + 0.5
    assert remix.true_peak_db(audio.T, sr) <= -1.0 + 0.05


def test_a_second_preview_of_a_song_splits_nothing(song, tmp_path, monkeypatch):
    calls = []

    def fake(audio, progress=None, *a, **k):
        calls.append(audio.shape[1])
        return {s: audio * 0.25 for s in remix.STEMS}
    monkeypatch.setattr(remix, "separate_audio", fake)
    for style in ("bass", "slowed", "sped"):
        r = remix.make(song["src"], style, out_dir=str(tmp_path), preview=True, cache_dir=str(tmp_path / "c"))
        assert abs(sf.info(r["path"]).duration - 10.0) < 0.1, style
    assert len(calls) == 1


def test_parts_are_worked_on_side_by_side():
    import time
    t = time.time()
    assert remix.together(lambda x: (time.sleep(0.4), x * 2)[1], 1, 2, 3) == [2, 4, 6]
    assert time.time() - t < 0.9


def test_the_limiter_with_its_peaks_given_is_the_same_limiter(song):
    x, k = song["mix"], np.float32(1.9)
    peak = remix.oversampled_peaks(x)
    assert np.allclose(remix.tp_limit(x * k, SR), remix.tp_limit(x * k, SR, peak=peak * k), atol=1e-5)
    one = np.concatenate([remix.oversampled_peaks(x[:, a:a + SR * 10])[64:-64] for a in (0, SR * 10)])
    assert len(peak) == x.shape[1] and np.allclose(one[: SR * 10 - 128], peak[64: SR * 10 - 64], atol=1e-5)
