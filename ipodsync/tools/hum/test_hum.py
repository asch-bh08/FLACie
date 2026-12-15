# Hum to search's matching on made-up tunes (no audio needed): a tune hummed in another key and at another speed still finds its song.
import numpy as np
import hum

def frames(tune, per_note=4, key=0.0, wobble=0.0, seed=0):
    r = np.random.default_rng(seed); out = []
    for n in tune:
        out += list(n + key + r.normal(0, wobble, per_note)); out.append(np.nan)
    return np.array(out)

TWINKLE = [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60]
ODE = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62]

def songs(n=400, seed=1):
    r = np.random.default_rng(seed)
    idx = {f"other{i}": hum.steps(frames(list(60 + np.cumsum(r.integers(-4, 5, 120))))) for i in range(n)}
    idx["twinkle"] = hum.steps(frames([55, 57, 59] * 10 + TWINKLE + [50, 52, 54] * 10))
    idx["ode"] = hum.steps(frames([48, 53] * 12 + ODE + [57, 50] * 12))
    return idx

def test_steps_are_key_free():
    assert list(hum.steps(frames(TWINKLE))) == list(hum.steps(frames(TWINKLE, key=5.3)))

def test_a_hum_in_another_key_and_speed_finds_its_song():
    idx = songs()
    q = hum.steps(frames(TWINKLE[:10], per_note=9, key=-7.2, wobble=0.15, seed=3))
    assert hum.match(q, idx)[0][0] == "twinkle"
    q2 = hum.steps(frames(ODE[2:13], per_note=3, key=3.6, wobble=0.15, seed=4))
    assert hum.match(q2, idx)[0][0] == "ode"

def test_one_wrong_note_still_finds_it():
    idx = songs()
    bad = list(TWINKLE); bad[4] += 1
    assert hum.match(hum.steps(frames(bad, key=2.0)), idx)[0][0] == "twinkle"

def test_too_short_a_hum_finds_nothing():
    assert hum.match(hum.steps(frames([60, 62])), songs(10)) == []

def test_a_recording_decodes_with_and_without_a_time_limit(tmp_path):
    # (needs ffmpeg, as the helper's image has: "-t" once landed between "-i" and the file, and every hum decoded to nothing)
    import shutil, subprocess
    if not shutil.which("ffmpeg"): return
    w = str(tmp_path / "tone.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-y", w], check=True)
    assert len(hum.decode(w)) == 3 * 8000
    assert len(hum.decode(w, seconds=1)) == 8000
