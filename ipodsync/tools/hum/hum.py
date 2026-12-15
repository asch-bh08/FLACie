"""Hum to search (queue 1b5; docs/hum-design.md): the tune of a hum or a song as the steps between its notes, and the songs whose tune
holds the hummed steps. Key and speed don't matter: only the steps (in semitones) between one note and the next are kept."""
import numpy as np

FPS = 10            # melody frames a second
MAX_STEP = 12       # a step bigger than an octave counts as an octave
SHORTLIST = 300     # songs kept by the quick three-step count before the careful alignment


def notes(midi):
    """Frames (midi pitch, nan when silent) -> one pitch per held note: a frame within a semitone of the note so far joins it. Every note is
    kept, even one frame long: pitch taken from a full mix wobbles, and dropping short notes left a 15 s clip with about 11 notes (right
    song first 11 times in 25 on frank, 15 Dec); keeping them, 23 in 25."""
    out, cur = [], []
    for v in midi:
        if not np.isfinite(v) or (cur and abs(v - np.median(cur)) > 1.0):
            if cur: out.append(float(np.median(cur)))
            cur = [v] if np.isfinite(v) else []
            continue
        cur.append(v)
    if cur: out.append(float(np.median(cur)))
    return out


def steps(midi):
    """The steps between notes, whole semitones; the same note twice is a step of 0 (sung words break a held note into repeats, and a
    tune's repeated notes are much of what tells it apart: dropping them left Twinkle with seven steps)."""
    n = notes(midi)
    s = np.rint(np.diff(np.array(n, dtype=float))).astype(int) if len(n) > 1 else np.zeros(0, int)
    return np.clip(s, -MAX_STEP, MAX_STEP)


def grams(s, k=3):
    return {tuple(s[i:i + k]) for i in range(len(s) - k + 1)}


def align(q, t):
    """How well the hummed steps q sit somewhere inside the song's steps t (local alignment): a step matched exactly +2, a semitone out +1,
    a wrong step -1, a step skipped on either side -1. Returns the best score over q's own best (2 per step): 1.0 is a perfect match."""
    if len(q) == 0 or len(t) == 0: return 0.0
    t = np.asarray(t); idx = np.arange(len(t) + 1)
    prev = np.zeros(len(t) + 1)
    best = 0.0
    for a in q:
        d = np.abs(t - a)
        sc = np.where(d == 0, 2.0, np.where(d == 1, 1.0, -1.0))
        cur = np.zeros(len(t) + 1)
        cur[1:] = np.maximum(0, np.maximum(prev[:-1] + sc, prev[1:] - 1))
        # a step skipped in the song: the left neighbour less one, as a running maximum (no loop)
        cur = np.maximum(cur, np.maximum.accumulate(cur + idx) - idx - 1)
        cur = np.maximum(cur, 0)
        best = max(best, float(cur.max()))
        prev = cur
    return best / (2.0 * len(q))


def match(q, index, top=5):
    """index: {song key: steps}. The best few songs for the hummed steps q, as (key, score), best first."""
    q = np.asarray(q, int)
    if len(q) < 4: return []
    qg = grams(q)
    counted = sorted(index.items(), key=lambda kv: -len(qg & grams(kv[1])))[:SHORTLIST] if len(index) > SHORTLIST else list(index.items())
    # equal alignments: the song sharing more of the hum's three-step runs first
    scored = sorted(((k, align(q, s), len(qg & grams(s))) for k, s in counted), key=lambda x: (-x[1], -x[2]))
    return [(k, round(sc, 3)) for k, sc, _ in scored[:top] if sc > 0]


def decode(path, sr=8000, seconds=None):
    """Any audio file -> mono samples at [sr], by ffmpeg (librosa's own loading took 18 s a song on frank; ffmpeg well under one)."""
    import subprocess
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-ac", "1", "-ar", str(sr), "-f", "f32le"]
    if seconds: cmd[4:4] = ["-t", str(seconds)]   # before -i: a limit on the input
    out = subprocess.run(cmd + ["-"], capture_output=True, timeout=120).stdout
    return np.frombuffer(out, dtype=np.float32)


def melody(path, sr=8000, seconds=None):
    """A recording or a song file -> its melody frames (midi, nan when quiet), FPS a second. librosa is only in the helper's image.
    YIN over the singing range (150-800 Hz, above most bass lines), the quietest third of frames counted as silent: pyin took 48 s a
    song on frank (15 days for the library), this about 2."""
    import librosa
    y = decode(path, sr, seconds)
    if len(y) < sr: return np.zeros(0)
    hop = sr // FPS
    f0 = librosa.yin(y, fmin=150, fmax=800, sr=sr, hop_length=hop, frame_length=1024)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=hop)[0][:len(f0)]
    f0 = f0[:len(rms)]
    return np.where(rms > np.percentile(rms, 33), librosa.hz_to_midi(f0), np.nan)
