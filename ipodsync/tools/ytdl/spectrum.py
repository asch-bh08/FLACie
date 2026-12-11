"""The fake-lossless check (owner, 10 Dec: "spectral fake check"): an MP3 re-encoded to FLAC keeps the MP3's low-pass, a hard cliff in the
spectrum around 16 kHz for 128 kbps and 19-20 kHz for 256-320 kbps. A real CD rip fades out gently, or only falls off at the very top
(its own anti-alias filter, above 20.5 kHz). measure() finds the steepest cliff below 20.6 kHz; looks_fake() says whether it is one."""
import subprocess

import numpy as np

FRAME = 4096
# a cliff this deep over about a kilohertz is an encoder's low-pass, not music fading out
CLIFF_DB = 25.0
# a real recording's own anti-alias filter sits above this; an MP3's low-pass at or below it
HIGHEST_FAKE_HZ = 20_600


def _band_db(p, freqs, lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    return float(10 * np.log10(p[m].mean() + 1e-30)) if m.any() else -300.0


def measure(samples, sr):
    """{"cutoffHz", "cliffDb", "high16Db", "high19Db"} for mono float samples, or None when there are too few of them.
    high16Db / high19Db: the energy from 16 (19) kHz up to 20.5 kHz against 1-16 kHz, in dB (very negative = nearly nothing up there)."""
    x = np.asarray(samples, dtype=np.float64)
    frames = len(x) // FRAME
    if frames < 4 or sr < 32_000:
        return None
    win = np.hanning(FRAME)
    p = (np.abs(np.fft.rfft(x[:frames * FRAME].reshape(frames, FRAME) * win, axis=1)) ** 2).mean(axis=0) + 1e-30
    freqs = np.fft.rfftfreq(FRAME, 1 / sr)
    db = 10 * np.log10(p)
    step = sr / FRAME
    best_f, best_cliff = 0.0, 0.0
    top = min(HIGHEST_FAKE_HZ, sr / 2 - 800)
    f = 12_000.0
    while f <= top:
        below = db[(freqs >= f - 700) & (freqs < f - 100)].mean()
        above = db[(freqs > f + 100) & (freqs <= f + 700)].mean()
        if below - above > best_cliff:
            best_f, best_cliff = f, below - above
        f += max(step, 50.0)
    low = _band_db(p, freqs, 1_000, 16_000)
    return {
        "cutoffHz": int(best_f),
        "cliffDb": round(float(best_cliff), 1),
        "high16Db": round(_band_db(p, freqs, 16_000, 20_500) - low, 1),
        "high19Db": round(_band_db(p, freqs, 19_000, 20_500) - low, 1),
    }


def looks_fake(m):
    """A cliff of 25 dB or more at or below 20.6 kHz: an encoder's low-pass. None (too short, too low a rate) is never a fake."""
    return bool(m) and m["cliffDb"] >= CLIFF_DB and 0 < m["cutoffHz"] <= HIGHEST_FAKE_HZ


def decode(full, start=30, seconds=40):
    """[seconds] of the file from [start] as mono float samples at its own rate, through ffmpeg; from the top when the song is shorter."""
    rate = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "csv=p=0", full],
                          capture_output=True, text=True, timeout=30).stdout.strip()
    sr = int(rate or 0)
    for ss in (start, 0):
        p = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(ss), "-t", str(seconds), "-i", full, "-ac", "1", "-f", "f32le", "-"],
                           capture_output=True, timeout=120)
        x = np.frombuffer(p.stdout, dtype=np.float32)
        if len(x) >= FRAME * 4 * 8:
            return x, sr
    return x, sr


def check(full):
    """The measurement plus "fake" for one file."""
    x, sr = decode(full)
    m = measure(x, sr)
    if m is None:
        return {"fake": False}
    m["fake"] = looks_fake(m)
    return m
