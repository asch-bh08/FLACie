"""FLACie's own versions of a song (docs/PLAN-2026-12-10-remix-studio.md): made from the song's stems, not by turning the bass up or changing the rate.

python remix.py <file> <style> [--out DIR] [--preview]      styles: bass, slowed, deeper, sped (and best, the best bits)

1. Stems: Demucs htdemucs splits the song into drums / bass / vocals / other, in 30 s pieces (so the memory stays flat), kept per song in the cache.
2. Bass boosted: the bass stem's notes tracked a beat at a time, a clean sine an octave under each one (the note itself when the octave would be below
   30 Hz) shaped to the note's own envelope, the kick's low end lifted only on its hits, the bass ducked under the kick, then a three-band glue.
3. Slowed + reverb: Rubber Band R3 (the "fine" engine) to 0.85x; the voice keeps its pitch and formants. A plate (2.5 s) on the vocals and other
   stems, the drums kept nearly dry, a gentle low-pass sweep into the intro and out of the outro. Slowed (deeper) is the song at a
   lower speed, pitch and all, as on a record: nothing is stretched.
4. Sped up: Rubber Band to 1.25x keeping pitch and formants, the drums' hits sharpened for the new tempo, a touch of air on top.
Every style ends at the original's loudness (within 1 LU) under a true-peak limiter at -1 dBTP, and is written as FLAC beside the original with its
tags, "(FLACie <Style>)" on the title and a FLACIE_REMIX tag, so the apps never take it for a duplicate or an upgrade.
"""
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from fractions import Fraction

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 44100
ROOT = "/data"
CEILING_DB = -1.0
# one model, not the four of htdemucs_ft: a quarter of the work for very nearly the same stems (owner, 16 Dec: "…")
MODEL = os.environ.get("REMIX_MODEL", "htdemucs")
AUDIO_EXT = {".flac", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".aiff", ".aif", ".wma", ".alac", ".ape", ".wv"}
LOSSLESS = {"flac", "alac", "wavpack", "ape", "tta"}

# name: what the title and file get ("Song (FLACie Slowed + Reverb)"); tempo: the new speed; semis: the pitch change (None = keep pitch and formants)
STYLES = {
    "bass": {"name": "Bass Boosted", "tempo": 1.0, "semis": None},
    "slowed": {"name": "Slowed + Reverb", "tempo": 0.85, "semis": None},
    "deeper": {"name": "Slowed Deeper", "tempo": 0.85, "semis": 12 * math.log2(0.85)},
    "sped": {"name": "Sped Up", "tempo": 1.25, "semis": None},
    "best": {"name": "Best Bits", "tempo": 1.0, "semis": None},
}
STEMS = ("drums", "bass", "vocals", "other")


def say(progress, stage, pct):
    if progress:
        progress(stage, max(0, min(100, int(pct))))


# ---------------------------------------------------------------------------------------------------------------------------------------- files

def resolve(rel, root=ROOT):
    """A library path (relative to the music disk's root) as a real file path; anything that would leave the root is refused."""
    if not rel or rel.startswith(("/", "\\")) or "\x00" in rel or re.match(r"^[A-Za-z]:", rel):
        raise ValueError("not a library path")
    full = os.path.realpath(os.path.join(root, rel))
    base = os.path.realpath(root)
    if not full.startswith(base + os.sep):
        raise ValueError("path escapes the library")
    if os.path.splitext(full)[1].lower() not in AUDIO_EXT:
        raise ValueError("not an audio file")
    return full


def probe(path):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                        "stream=codec_name,sample_rate,bits_per_raw_sample,sample_fmt:format=duration:format_tags",
                        "-of", "json", path], capture_output=True, text=True, timeout=60)
    j = json.loads(p.stdout or "{}")
    s = (j.get("streams") or [{}])[0]
    tags = {k.lower(): v for k, v in ((j.get("format") or {}).get("tags") or {}).items()}
    bits = int(s.get("bits_per_raw_sample") or 0) or (24 if s.get("sample_fmt") in ("s32", "s32p", "flt", "fltp") and s.get("codec_name") in LOSSLESS else 16)
    return {"codec": s.get("codec_name", ""), "sr": int(s.get("sample_rate") or SR), "bits": bits,
            "lossless": s.get("codec_name", "") in LOSSLESS or s.get("codec_name", "").startswith("pcm_"),
            "duration": float((j.get("format") or {}).get("duration") or 0), "tags": tags}


def decode(path, start=None, dur=None):
    """The song (or a part of it) as float32 stereo at 44.1 kHz, shape (2, n)."""
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    if start is not None:
        cmd += ["-ss", f"{max(0.0, start):.3f}"]
    if dur is not None:
        cmd += ["-t", f"{dur:.3f}"]
    cmd += ["-i", path, "-map", "0:a:0", "-ac", "2", "-ar", str(SR), "-af", "aresample=resampler=soxr", "-f", "f32le", "-"]
    p = subprocess.run(cmd, capture_output=True, timeout=600)
    if p.returncode != 0:
        raise RuntimeError("ffmpeg could not read the song: " + p.stderr.decode(errors="replace")[-300:])
    return np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, 2).T.copy()


def out_name(src, style, tags):
    """'<Artist> - <Title> (FLACie <Style>).flac' and the new title, from the original's tags (or its file name)."""
    stem = os.path.splitext(os.path.basename(src))[0]
    artist = (tags.get("artist") or tags.get("album_artist") or "").strip()
    title = (tags.get("title") or "").strip()
    if not title:
        artist2, _, t2 = stem.partition(" - ")
        title, artist = (t2, artist or artist2) if t2 else (stem, artist)
    name = STYLES[style]["name"]
    new_title = f"{title} (FLACie {name})"
    base = f"{artist} - {new_title}" if artist else new_title
    base = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", base).strip(" .")[:200]
    return base + ".flac", new_title


def encode(x, out_path, src, info, title, style):
    """FLAC at the original's sample rate (24-bit when the original is more than 16-bit), its tags and cover carried, the new title and FLACIE_REMIX."""
    name = STYLES[style]["name"]
    fd, wav = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    tmp = os.path.join(os.path.dirname(out_path), ".flacie-remix-" + os.path.basename(out_path))
    try:
        sf.write(wav, x.T, SR, subtype="FLOAT")
        sr = info["sr"] if info["lossless"] else max(SR, info["sr"])
        sr = min(sr, 192000)
        deep = info["lossless"] and info["bits"] > 16
        af = [f"aresample={sr}:resampler=soxr:precision=28" + ("" if deep else ":dither_method=triangular")]
        meta = ["-map_metadata", "1", "-metadata", f"title={title}", "-metadata", f"FLACIE_REMIX={name}",
                "-metadata", "comment=Made by FLACie", "-metadata", "encoder=FLACie remix studio"]
        fmt = ["-sample_fmt", "s32", "-bits_per_raw_sample", "24"] if deep else ["-sample_fmt", "s16"]

        def attempt(cover):
            cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", wav, "-i", src, "-map", "0:a"]
            if cover:
                cmd += ["-map", "1:v:0?", "-c:v", "copy", "-disposition:v", "attached_pic"]
            cmd += meta + ["-af", ",".join(af), "-c:a", "flac", "-compression_level", "8"] + fmt + ["-f", "flac", tmp]
            return subprocess.run(cmd, capture_output=True, text=True, timeout=900)

        p = attempt(True)
        if p.returncode != 0:
            p = attempt(False)  # a cover FLAC can't hold as it is: the tags matter more than the picture
        if p.returncode != 0:
            raise RuntimeError("ffmpeg could not write the FLAC: " + p.stderr[-300:])
        os.replace(tmp, out_path)
        try:
            st = os.stat(src)
            os.chown(out_path, st.st_uid, st.st_gid)
        except OSError:
            pass
    finally:
        for f in (wav, tmp):
            if os.path.exists(f):
                os.remove(f)


# -------------------------------------------------------------------------------------------------------------------------------- measuring

def lufs(x, sr=SR):
    import pyloudnorm
    v = pyloudnorm.Meter(sr).integrated_loudness(np.asarray(x, dtype=np.float64).T)
    return float(v) if np.isfinite(v) else -70.0


def oversampled_peaks(x, block=SR * 10, pad=64):
    """Each sample's true peak (the highest of its 4x oversampled points, over the channels), a block at a time so a whole song never needs
    four times its size in memory (frank's remix container has 4 GB)."""
    x = np.atleast_2d(np.asarray(x, dtype=np.float32))
    n = x.shape[1]
    out = np.zeros(n, dtype=np.float32)

    def one(a):
        lo, hi = max(0, a - pad), min(n, a + block + pad)
        up = np.abs(signal.resample_poly(x[:, lo:hi], 4, 1, axis=-1)).max(axis=0)
        up = up[: (len(up) // 4) * 4].reshape(-1, 4).max(axis=1)
        b = min(n, a + block)
        seg = up[a - lo: a - lo + (b - a)]
        out[a: a + len(seg)] = seg
    if n:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(4) as pool:  # the blocks are separate sums: four at once, with the same answer
            list(pool.map(one, range(0, n, block)))
    return out


def true_peak_db(x, sr=SR):
    """ITU-R BS.1770 true peak: the highest sample after 4x oversampling (the peaks between samples a DAC will make)."""
    x = np.atleast_2d(np.asarray(x, dtype=np.float32))
    p = float(oversampled_peaks(x).max()) if x.size else 0.0
    return 20 * math.log10(p) if p > 0 else -120.0


def band_energy(x, sr, lo, hi):
    f, p = signal.welch(np.asarray(x, dtype=np.float64), sr, nperseg=1 << 15)
    return float(p[(f >= lo) & (f < hi)].sum())


def pitch_hz(x, sr, lo, hi):
    """The strongest frequency between lo and hi, from the whole clip's spectrum (with parabolic interpolation)."""
    n = 1 << 18
    seg = np.asarray(x[: n * 4], dtype=np.float64)
    f, p = signal.welch(seg, sr, nperseg=min(n, len(seg)))
    m = (f >= lo) & (f <= hi)
    i = int(np.argmax(np.where(m, p, 0)))
    if 0 < i < len(p) - 1:
        a, b, c = np.log(p[i - 1] + 1e-30), np.log(p[i] + 1e-30), np.log(p[i + 1] + 1e-30)
        d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
        return float(f[i] + d * (f[1] - f[0]))
    return float(f[i])


def formants(x, sr, lo=450, hi=1700):
    """The spectral envelope's peaks (cepstrally smoothed, so the harmonics don't count), highest first."""
    f, p = signal.welch(np.asarray(x, dtype=np.float64), sr, nperseg=8192)
    logp = np.log(p + 1e-20)
    c = np.fft.irfft(logp)
    lifter = int(sr / 2 / 450 * 2)  # keeps the shape, drops the comb of the harmonics (pitch at 100-200 Hz)
    c[lifter:-lifter] = 0
    env = np.fft.rfft(c, n=len(c)).real[: len(f)]
    idx = signal.argrelmax(env)[0]
    idx = [i for i in idx if lo <= f[i] <= hi]
    idx.sort(key=lambda i: -env[i])
    return [float(f[i]) for i in idx[:4]]


def formant_filter(x, sr, freqs, q=6.0):
    """A buzz through resonances at freqs (a sung vowel); used by the tests' made-up song."""
    out = np.zeros_like(x, dtype=np.float64)
    for fc in freqs:
        b, a = signal.iirpeak(fc, q, fs=sr)
        out += signal.lfilter(b, a, x)
    return out


def loudest_window(x, sr, secs):
    """Where the loudest `secs` of the song start (the chorus, usually), in seconds."""
    mono = np.asarray(x, dtype=np.float64).mean(axis=0)
    hop = sr // 2
    n = len(mono) // hop
    if n * hop < secs * sr:
        return 0.0
    e = (mono[: n * hop].reshape(n, hop) ** 2).mean(axis=1)
    w = int(round(secs * sr / hop))
    run = np.convolve(e, np.ones(w), mode="valid")
    return float(np.argmax(run) * hop / sr)


# ---------------------------------------------------------------------------------------------------------------------------------- helpers

def follower(x, sr, ms):
    """A smooth envelope (one-pole on |x|)."""
    a = 1 - math.exp(-1.0 / (sr * ms / 1000.0))
    return signal.lfilter([a], [1, a - 1], np.abs(x))


def lowpass(x, sr, hz, order=4):
    return signal.sosfiltfilt(signal.butter(order, hz, "lowpass", fs=sr, output="sos"), x, axis=-1)


def highpass(x, sr, hz, order=4):
    return signal.sosfiltfilt(signal.butter(order, hz, "highpass", fs=sr, output="sos"), x, axis=-1)


def tp_limit(x, sr, ceiling_db=CEILING_DB - 0.2, look_ms=3.0, peak=None):
    """A look-ahead true-peak limiter: the gain each moment needs (from the 4x oversampled peaks), held over the look-ahead and smoothed so it is
    never above what any sample near it needs. `peak`: x's oversampled peaks, when they are known."""
    x = np.asarray(x, dtype=np.float32)
    peak = oversampled_peaks(x) if peak is None else peak
    ceil = 10 ** (ceiling_db / 20)
    need = np.minimum(1.0, ceil / np.maximum(peak, 1e-9)).astype(np.float32)
    L = max(1, int(sr * look_ms / 1000))
    held = minimum_filter1d(need, size=2 * L + 1, mode="nearest")
    gain = uniform_filter1d(held, size=L | 1, mode="nearest")
    gain = np.minimum(gain, held)  # the average can only be lower than the hold; this keeps the edges honest
    return (x * gain).astype(np.float32)


def finish(x, sr, target_lufs):
    """To the original's loudness, under the true-peak ceiling; a few rounds, since limiting takes a little loudness back."""
    src = np.asarray(x, dtype=np.float32)
    now = lufs(src, sr)
    if now <= -69:
        return src
    # the gain before the limiter is searched for (halving the range each time) until the limited result is at the target: a hot master (Levitating:
    # -6.9 LUFS at +2.3 dBTP) needs 3-4 dB of limiting to get there under -1 dBTP, and each dB in gives only a fraction of a dB out
    lo, hi = target_lufs - now - 1.0, target_lufs - now + 12.0
    best = None
    peak = oversampled_peaks(src)  # louder by a gain, its peaks are higher by just that: measured once, not every round
    for _ in range(9):
        g = (lo + hi) / 2
        k = np.float32(10 ** (g / 20))
        y = tp_limit(src * k, sr, peak=peak * k)
        err = target_lufs - lufs(y, sr)
        if best is None or abs(err) < abs(best[0]):
            best = (err, y)
        if abs(err) < 0.2:
            break
        lo, hi = (g, hi) if err > 0 else (lo, g)
    x = best[1]
    over = true_peak_db(x, sr) - CEILING_DB
    if over > -0.05:  # what is left between the samples after the gain moved: a hair of trim
        x = x * np.float32(10 ** (-(over + 0.08) / 20))
    return x


def stretch(x, sr, tempo, semis=None, formant=True, crisp=False):
    """Rubber Band R3 ("--fine"): tempo is the new speed (0.85 = slower); semis the pitch change. Keeps the pitch and formants unless asked."""
    if abs(tempo - 1) < 1e-6 and not semis:
        return x
    # pitched down by just as much as it is slowed (or up, faster): what a record does when its speed is turned, and nothing has to be worked out: every
    # sound keeps its shape, where a stretch smears the hits a little. Also a fraction of the work
    if semis and abs(semis - 12 * math.log2(tempo)) < 1e-3:
        r = Fraction(tempo).limit_denominator(200)
        return signal.resample_poly(np.asarray(x, dtype=np.float32), r.denominator, r.numerator, axis=-1, window=("kaiser", 9.0)).astype(np.float32)
    d = tempfile.mkdtemp()
    try:
        a, b = os.path.join(d, "in.wav"), os.path.join(d, "out.wav")
        sf.write(a, np.asarray(x, dtype=np.float32).T, sr, subtype="FLOAT")
        cmd = ["rubberband", "--fine", "-q", "-T", f"{tempo:.6f}"]
        if semis:
            cmd += ["-p", f"{semis:.4f}"]
        if formant and semis:
            cmd += ["--formant"]
        if crisp:
            cmd += ["--window-short"]
        p = subprocess.run(["nice", "-n", "5"] + cmd + [a, b], capture_output=True, text=True, timeout=1800)
        if p.returncode != 0:
            raise RuntimeError("rubberband: " + (p.stderr or p.stdout)[-300:])
        y, _ = sf.read(b, dtype="float32", always_2d=True)
        return y.T.copy()
    finally:
        shutil.rmtree(d, ignore_errors=True)


def together(f, *xs):
    """f on each of xs side by side: Rubber Band is a program of its own with one thread, so three parts take as long as the longest, not all three."""
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(len(xs)) as pool:
        return list(pool.map(f, xs))


def fit(x, n):
    return x[:, :n] if x.shape[1] >= n else np.pad(x, ((0, 0), (0, n - x.shape[1])))


def beats(drums, sr):
    """Beat times (s) and the tempo from the drums stem."""
    import librosa
    y = signal.resample_poly(drums.mean(axis=0), 1, 4).astype(np.float32)
    tempo, frames = librosa.beat.beat_track(y=y, sr=sr // 4, hop_length=256)
    t = librosa.frames_to_time(frames, sr=sr // 4, hop_length=256)
    bpm = float(np.atleast_1d(tempo)[0]) if np.size(tempo) else 0.0
    if len(t) < 4 or not bpm:
        bpm = 120.0
        t = np.arange(0, drums.shape[1] / sr, 0.5)
    return np.asarray(t), bpm


# ------------------------------------------------------------------------------------------------------------------------------------ stems

_MODEL = None


def _model():
    global _MODEL
    if _MODEL is None:
        import torch
        from demucs.pretrained import get_model
        torch.set_num_threads(int(os.environ.get("REMIX_THREADS", "4")))
        _MODEL = get_model(MODEL)
        _MODEL.eval()
    return _MODEL


def separate_audio(audio, progress=None, lo=0, hi=60, piece=30.0, overlap=2.0):
    """Demucs on the song in `piece`-second pieces (crossfaded over `overlap` s), so a long song never needs more memory than a short one."""
    import torch
    from demucs.apply import apply_model
    model = _model()
    n = audio.shape[1]
    ref = audio.mean(axis=0)
    mean, std = float(ref.mean()), float(ref.std()) or 1.0
    out = np.zeros((len(model.sources), 2, n), dtype=np.float32)
    weight = np.zeros(n, dtype=np.float32)
    step = int((piece - overlap) * SR)
    size = int(piece * SR)
    fade = int(overlap * SR)
    starts = list(range(0, max(1, n - fade), step)) or [0]
    for k, s in enumerate(starts):
        e = min(n, s + size)
        chunk = torch.from_numpy((audio[:, s:e] - mean) / std)
        with torch.no_grad():
            y = apply_model(model, chunk[None], shifts=0, split=True, overlap=0.1, progress=False, num_workers=0)[0].numpy()
        y = y * std + mean
        w = np.ones(e - s, dtype=np.float32)
        if s > 0:
            w[:fade] = np.linspace(0, 1, min(fade, e - s), dtype=np.float32)
        if e < n:
            w[-fade:] = np.minimum(w[-fade:], np.linspace(1, 0, fade, dtype=np.float32))
        out[:, :, s:e] += y * w
        weight[s:e] += w
        say(progress, "stems", lo + (hi - lo) * (k + 1) / len(starts))
        if e >= n:
            break
    out /= np.maximum(weight, 1e-6)
    return {name: out[i] for i, name in enumerate(model.sources)}


def all_stems(d):
    return all(os.path.exists(os.path.join(d, s + ".flac")) for s in STEMS)


def stems_dir(path, cache_dir):
    return os.path.join(cache_dir, "stems", cache_key(path))


def preview_part(src, whole, cache_dir, preview_secs, progress=None):
    """The loudest part of the song and its stems: cut from the whole song's when it is split already, else split on its own and kept, so a second style
    tried on the same song has nothing to split. One length for every style (the fastest one's), so they all share it."""
    need = preview_secs * max(s["tempo"] for s in STYLES.values()) + 4.0
    start = loudest_window(whole, SR, need)
    a, b = int(start * SR), int(min(whole.shape[1], (start + need) * SR))
    part = whole[:, a:b]
    if all_stems(stems_dir(src, cache_dir)):
        return part, {k: v[:, a:b] for k, v in separate(src, cache_dir, progress).items()}
    f = os.path.join(cache_dir, "parts", f"{cache_key(src)}-{preview_secs:g}.npz")
    if os.path.exists(f):
        os.utime(f)
        with np.load(f) as z:
            return part, {k: z[k] for k in STEMS}
    stems = separate_audio(part, progress, 5, 70)
    release_model()
    os.makedirs(os.path.dirname(f), exist_ok=True)
    np.savez(f + ".part.npz", **stems)
    os.replace(f + ".part.npz", f)
    prune(os.path.dirname(f), 10)
    return part, stems


def release_model():
    """The model's memory back before the style is made (the style needs room of its own; the container has 4 GB)."""
    global _MODEL
    _MODEL = None
    import gc
    gc.collect()


def cache_key(path):
    st = os.stat(path)
    return hashlib.sha1(f"{os.path.realpath(path)}|{st.st_size}|{st.st_mtime_ns}".encode()).hexdigest()[:20]


def separate(path, cache_dir="/cache", progress=None, keep=40):
    """The song's four stems, from the cache when it was split before (24-bit FLAC at half level, so nothing clips)."""
    d = stems_dir(path, cache_dir)
    if all_stems(d):
        os.utime(d)
        say(progress, "stems", 60)
        return {s: sf.read(os.path.join(d, s + ".flac"), dtype="float32", always_2d=True)[0].T * 2 for s in STEMS}
    # Demucs runs in a process of its own: all of its memory is given back before the style is made (frank's 4 GB cap: 11 Dec, a bass boost
    # after a fresh split went over it). Its progress lines go to the same place as ours.
    p = subprocess.run([sys.executable, os.path.abspath(__file__), path, "--split", "--cache", cache_dir], timeout=7200,
                       stdout=subprocess.DEVNULL, stderr=None if progress else subprocess.DEVNULL)
    if p.returncode != 0:
        raise RuntimeError("Demucs stopped" + (" (out of memory)" if p.returncode in (-9, 137) else f" ({p.returncode})"))
    prune(os.path.join(cache_dir, "stems"), keep)
    return separate(path, cache_dir, progress, keep)


def split_to_cache(path, cache_dir, progress=None):
    """The --split step: the stems into the cache (24-bit FLAC at half level, so nothing clips)."""
    d = os.path.join(cache_dir, "stems", cache_key(path))
    stems = separate_audio(decode(path), progress)
    os.makedirs(d + ".part", exist_ok=True)
    for s in STEMS:
        sf.write(os.path.join(d + ".part", s + ".flac"), np.clip(stems[s] * 0.5, -1, 1).T, SR, subtype="PCM_24")
    shutil.rmtree(d, ignore_errors=True)
    os.replace(d + ".part", d)


def prune(folder, keep):
    try:
        dirs = sorted((os.path.join(folder, x) for x in os.listdir(folder)), key=os.path.getmtime, reverse=True)
        for old in dirs[keep:]:
            shutil.rmtree(old, ignore_errors=True) if os.path.isdir(old) else os.remove(old)
    except OSError:
        pass


# ----------------------------------------------------------------------------------------------------------------------------------- styles

def bass_notes(bass, drums, sr):
    """The bass line's note per beat (Hz, 0 where it is silent), as a frame track at 11025 Hz / 256 hop, and the stem's envelope."""
    import librosa
    sr2, hop = sr // 4, 256
    y = signal.resample_poly(bass.mean(axis=0), 1, 4).astype(np.float32)
    f0 = librosa.yin(y, fmin=30, fmax=300, sr=sr2, frame_length=2048, hop_length=hop)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=hop)[0]
    m = min(len(f0), len(rms))
    f0, rms = f0[:m], rms[:m]
    voiced = rms > max(1e-5, rms.max() * 10 ** (-30 / 20))
    t, _ = beats(drums, sr)
    edges = np.unique(np.concatenate([[0], np.round(t * sr2 / hop).astype(int), [m]]))
    notes = np.zeros(m)
    for a, b in zip(edges[:-1], edges[1:]):
        if b <= a:
            continue
        v = voiced[a:b]
        if v.mean() < 0.3:
            continue
        hz = float(np.median(f0[a:b][v]))
        notes[a:b] = librosa.midi_to_hz(round(float(librosa.hz_to_midi(hz))))  # on the nearest note, so the sub never beats against the bass
    notes[~voiced] = 0
    return notes, rms, hop * 4  # hop in samples at sr


def sub_layer(bass, drums, sr):
    """A clean sine under each bass note, the octave below (or the note itself when that would be under 30 Hz), shaped like the note."""
    notes, rms, hop = bass_notes(bass, drums, sr)
    n = bass.shape[1]
    tt = np.arange(n)
    frames = np.arange(len(notes)) * hop + hop // 2
    f = notes[np.clip(tt // hop, 0, len(notes) - 1)]
    f = np.where(f / 2 >= 30, f / 2, f)
    f = uniform_filter1d(f, size=int(sr * 0.004) | 1)  # 4 ms glide between notes: no clicks
    env = np.interp(tt, frames, rms * math.sqrt(2) * (notes > 0))
    env = signal.lfilter([0.002], [1, -0.998], env)  # ~10 ms, the note's own swell and decay
    sub = np.sin(2 * np.pi * np.cumsum(f) / sr) * env
    sub = lowpass(sub, sr, 140)
    return np.stack([sub, sub]).astype(np.float32)


def style_bass(st, sr, target):
    import pedalboard as pb
    drums, bass, vocals, other = (st[k] for k in STEMS)
    sub = sub_layer(bass, drums, sr) * 0.9
    # the kick: its low end lifted only while it hits (a shelf that opens with the transient), so the drums' rumble between hits stays as it was
    low = lowpass(drums, sr, 110)
    lm = low.mean(axis=0)
    hit = follower(lm, sr, 6) - follower(lm, sr, 60)   # the transient: the fast envelope over the slow one
    hit = np.clip(hit / (np.percentile(np.abs(hit), 99.5) + 1e-9), 0, 1)
    body = follower(lm, sr, 25)
    kick_env = np.clip(body / (np.percentile(body, 99.5) + 1e-9), 0, 1)
    gate = follower(np.clip(np.maximum(hit * 1.6, kick_env), 0, 1), sr, 3)  # ~3 ms ease so the shelf never clicks
    drums_out = drums + (10 ** (6 / 20) - 1) * low * gate
    # the bass and its sub ducked under the kick (-5 dB at most, back over ~120 ms), so they don't fight for the same room
    duck = 1 - 0.45 * np.clip(follower(kick_env, sr, 40), 0, 1)
    low_bus = (bass * 1.15 + sub) * duck
    mix = drums_out + low_bus + vocals + other
    # glue: three bands (under 120 Hz, the middle, over 2.5 kHz), each gently compressed against its own level
    lows = lowpass(mix, sr, 120)
    highs = highpass(mix, sr, 2500)
    mids = mix - lows - highs
    out = np.zeros_like(mix)
    for band, ratio, att, rel in ((lows, 3.0, 15, 160), (mids, 2.0, 10, 120), (highs, 1.5, 5, 80)):
        rms_db = 10 * math.log10(float(np.mean(band ** 2)) + 1e-12)
        comp = pb.Compressor(threshold_db=rms_db + 4, ratio=ratio, attack_ms=att, release_ms=rel)
        out += comp(band.astype(np.float32), sr)
    return finish(out, sr, target)


def plate_ir(sr, rt60=2.5, predelay=0.03, seed=3):
    """A plate: dense, bright noise whose highs die away faster than its body; stereo from two different noises."""
    rng = np.random.default_rng(seed)
    n = int(sr * (rt60 * 1.2))
    t = np.arange(n) / sr
    ir = np.zeros((2, n))
    for ch in range(2):
        noise = rng.standard_normal(n)
        lows = lowpass(noise, sr, 700, 2)
        highs = highpass(noise, sr, 4000, 2)
        mids = noise - lows - highs
        ir[ch] = (lows * 10 ** (-3 * t / rt60) + mids * 10 ** (-3 * t / (rt60 * 0.9)) + highs * 10 ** (-3 * t / (rt60 * 0.5)))
    ir = highpass(ir, sr, 120, 2)  # no mud from the plate
    ir *= np.minimum(1, t / 0.005)  # a soft start
    ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    return np.pad(ir, ((0, 0), (int(predelay * sr), 0)))


def reverb(x, sr, ir, wet):
    y = np.stack([signal.oaconvolve(x[c], ir[c], mode="full")[: x.shape[1]] for c in range(2)])
    dry_rms, wet_rms = np.sqrt(np.mean(x ** 2)) + 1e-12, np.sqrt(np.mean(y ** 2)) + 1e-12
    return (x * (1 - wet) + y * (dry_rms / wet_rms) * wet).astype(np.float32)


def sweep(x, sr, secs=6.0, cut=700):
    """A gentle low-pass sweep: opens over the intro, closes a little over the outro."""
    n = x.shape[1]
    k = min(int(secs * sr), n // 4)
    if k < sr:
        return x
    dark = lowpass(x, sr, cut, 2)
    w = np.zeros(n)
    w[:k] = (np.cos(np.linspace(0, np.pi, k)) + 1) / 2
    w[n - k:] = np.maximum(w[n - k:], 0.6 * (1 - np.cos(np.linspace(0, np.pi, k))) / 2)
    return (x * (1 - w) + dark * w).astype(np.float32)


def style_slowed(st, sr, target, tempo, semis, edges=True):
    drums, bass, vocals, other = (st[k] for k in STEMS)
    formant = semis is None
    _, bpm = beats(drums, sr)
    d, b, m = together(lambda x: stretch(x, sr, tempo, semis, formant=formant), drums, bass, vocals + other)
    n = min(d.shape[1], b.shape[1], m.shape[1])
    d, b, m = d[:, :n], b[:, :n], m[:, :n]
    beat = 60.0 / (bpm * tempo)
    ir = plate_ir(sr, 2.5, predelay=float(np.clip(beat / 16, 0.015, 0.06)))
    mix = reverb(m, sr, ir, 0.25) + reverb(d, sr, ir, 0.06) + b
    if edges:
        mix = sweep(mix, sr)
    return finish(mix, sr, target)


def transient_shape(x, sr, amount=0.6):
    mono = x.mean(axis=0)
    fast, slow = follower(mono, sr, 1.5), follower(mono, sr, 40)
    g = 1 + amount * np.clip((fast - slow) / (slow + 1e-6), 0, 2)
    g = signal.lfilter([0.05], [1, -0.95], g)
    return (x * g).astype(np.float32)


def style_sped(st, sr, target, tempo):
    import pedalboard as pb
    drums, bass, vocals, other = (st[k] for k in STEMS)
    d, rest = together(lambda a: stretch(a[0], sr, tempo, crisp=a[1]), (drums, True), (bass + vocals + other, False))
    d = transient_shape(d, sr)
    n = min(d.shape[1], rest.shape[1])
    mix = d[:, :n] + rest[:, :n]
    mix = pb.Pedalboard([pb.HighShelfFilter(cutoff_frequency_hz=9000, gain_db=2.5)])(mix.astype(np.float32), sr)
    return finish(mix, sr, target)


def style_best(st, sr, target, secs=(60, 90)):
    """The best bits: sections from the song's self-similarity (chroma, loudness and how much voice), the hooks ranked by how often they come back,
    their energy and their voice; cut on downbeats and joined with one-bar equal-power crossfades, starting on the strongest hook."""
    import librosa
    drums, bass, vocals, other = (st[k] for k in STEMS)
    mix = drums + bass + vocals + other
    t, bpm = beats(drums, sr)
    bar = 4 * 60.0 / bpm
    downs = t[::4] if len(t) >= 8 else np.arange(0, mix.shape[1] / sr, bar)
    sr2, hop = sr // 4, 512
    y = signal.resample_poly(mix.mean(axis=0), 1, 4).astype(np.float32)
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr2, hop_length=hop)
    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    voc = librosa.feature.rms(y=signal.resample_poly(vocals.mean(axis=0), 1, 4).astype(np.float32), hop_length=hop)[0]
    m = min(chroma.shape[1], len(rms), len(voc))
    # one feature vector a bar
    fb = np.clip(np.round(downs * sr2 / hop).astype(int), 0, m - 1)
    fb = np.unique(np.concatenate([fb, [m]]))
    feats, energy, voice = [], [], []
    for a, b in zip(fb[:-1], fb[1:]):
        if b <= a:
            continue
        feats.append(chroma[:, a:b].mean(axis=1))
        energy.append(rms[a:b].mean())
        voice.append(voc[a:b].mean())
    if len(feats) < 8:
        return finish(mix, sr, target)
    F = np.array(feats)
    F = F / (np.linalg.norm(F, axis=1, keepdims=True) + 1e-9)
    S = F @ F.T
    nb = len(F)
    # 4-bar phrases; a phrase scores by how often something like it comes back, how loud it is and how much it is sung
    L = 4
    scores = []
    for i in range(0, nb - L + 1):
        rep = sum(np.mean([S[i + k, j + k] for k in range(L)]) > 0.9 for j in range(0, nb - L + 1) if abs(j - i) >= L)
        e = np.mean(energy[i:i + L]) / (max(energy) + 1e-9)
        v = np.mean(voice[i:i + L]) / (max(voice) + 1e-9)
        scores.append((rep / max(1, nb / L)) * 1.0 + e * 1.2 + v * 0.6)
    scores = np.array(scores)
    want = secs[0] + (secs[1] - secs[0]) / 2
    phrase = L * bar
    chosen = []
    for i in np.argsort(-scores):
        if any(abs(i - j) < L for j in chosen):
            continue
        # a phrase whose start is like one taken already is the same hook again
        if any(np.mean([S[i + k, j + k] for k in range(L) if i + k < nb and j + k < nb]) > 0.93 for j in chosen):
            continue
        chosen.append(int(i))
        if len(chosen) * phrase >= want:
            break
    first = chosen[0]
    rest = sorted(chosen[1:])
    order = [first] + rest
    # the pieces, each a phrase plus a bar's tail for the crossfade
    bars = [int(round(downs[min(i, len(downs) - 1)] * sr)) for i in range(len(downs))] + [mix.shape[1]]
    xf = int(bar * sr)
    pieces = []
    for i in order:
        a = bars[min(i, len(bars) - 1)]
        b = min(mix.shape[1], bars[min(i + L, len(bars) - 1)] + xf)
        pieces.append(mix[:, a:b])
    out = pieces[0]
    for p in pieces[1:]:
        k = min(xf, out.shape[1], p.shape[1])
        th = np.linspace(0, np.pi / 2, k)
        out = np.concatenate([out[:, :-k], out[:, -k:] * np.cos(th) + p[:, :k] * np.sin(th), p[:, k:]], axis=1)
    fade = int(min(2.0, out.shape[1] / sr / 10) * sr)
    out[:, -fade:] *= np.linspace(1, 0, fade)
    return finish(out, sr, target)


def render(style, stems, sr, target):
    s = STYLES[style]
    if style == "bass":
        return style_bass(stems, sr, target)
    if style in ("slowed", "deeper"):
        return style_slowed(stems, sr, target, s["tempo"], s["semis"])
    if style == "sped":
        return style_sped(stems, sr, target, s["tempo"])
    if style == "best":
        return style_best(stems, sr, target)
    raise ValueError("no such style")


# ------------------------------------------------------------------------------------------------------------------------------------- make

def make(src, style, out_dir=None, stems=None, preview=False, progress=None, cache_dir="/cache", preview_secs=10.0):
    """Makes one version. Returns {path, seconds, lufs, truePeak, source_lufs}. A preview is `preview_secs` of the loudest part, written to out_dir."""
    if style not in STYLES:
        raise ValueError("no such style: " + str(style))
    if not os.path.isfile(src):
        raise FileNotFoundError("no such song")
    t0 = time.time()
    info = probe(src)
    name, title = out_name(src, style, info["tags"])
    tempo = STYLES[style]["tempo"]
    say(progress, "reading", 2)
    if preview:
        whole = decode(src)
        if stems is None and style != "best":
            part, stems = preview_part(src, whole, cache_dir, preview_secs, progress)
        else:
            if stems is None:
                stems = separate(src, cache_dir, progress)
            need = preview_secs * tempo + 4.0
            start = loudest_window(whole, SR, need)
            a, b = int(start * SR), int(min(whole.shape[1], (start + need) * SR))
            part = whole[:, a:b]
            stems = {k: v[:, a:b] for k, v in stems.items()}
        target = lufs(part, SR)
        say(progress, "styling", 75)
        if style == "best":
            y = render(style, stems, SR, target)
        elif style == "bass":
            y = style_bass(stems, SR, target)
        else:
            s = STYLES[style]
            y = style_slowed(stems, SR, target, tempo, s["semis"], edges=False) if style in ("slowed", "deeper") else style_sped(stems, SR, target, tempo)
        lead = int(2.0 / tempo * SR) if y.shape[1] > (preview_secs + 2.0 / tempo) * SR else 0
        y = y[:, lead: lead + int(preview_secs * SR)].copy()
        f = int(0.3 * SR)
        y[:, :f] *= np.linspace(0, 1, f)
        y[:, -f:] *= np.linspace(1, 0, f)
        out_dir = out_dir or os.path.join(cache_dir, "previews")
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, f"preview-{style}-{cache_key(src)}.flac")
        sf.write(path, y.T, SR, subtype="PCM_16")
        say(progress, "done", 100)
        return {"path": path, "seconds": round(time.time() - t0, 1), "lufs": round(lufs(y, SR), 2), "truePeak": round(true_peak_db(y, SR), 2),
                "sourceLufs": round(target, 2), "title": title, "preview": True}
    if stems is None:
        stems = separate(src, cache_dir, progress)
        whole = decode(src)
    else:
        whole = sum(stems.values())
    target = lufs(whole, SR)
    say(progress, "styling", 70)
    y = render(style, stems, SR, target)
    if style == "bass":
        y = fit(y, whole.shape[1])
    say(progress, "writing", 90)
    out_dir = out_dir or os.path.dirname(src)
    path = os.path.join(out_dir, name)
    encode(y, path, src, info, title, style)
    say(progress, "done", 100)
    return {"path": path, "seconds": round(time.time() - t0, 1), "lufs": round(lufs(y, SR), 2), "truePeak": round(true_peak_db(y, SR), 2),
            "sourceLufs": round(target, 2), "title": title, "preview": False}


def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description="FLACie remix studio: one version of a song")
    ap.add_argument("file")
    ap.add_argument("style", nargs="?", choices=sorted(STYLES))
    ap.add_argument("--split", action="store_true", help="only split the song into its stems (into the cache)")
    ap.add_argument("--out", help="folder for the made file (default: beside the original)")
    ap.add_argument("--preview", action="store_true", help="only 10 s of the loudest part")
    ap.add_argument("--cache", default=os.environ.get("REMIX_CACHE", "/cache"))
    a = ap.parse_args(argv)
    if a.split:
        split_to_cache(a.file, a.cache, progress=lambda s, p: print(f"{s} {p}%", file=sys.stderr, flush=True))
        return
    if not a.style:
        ap.error("say which style")
    r = make(a.file, a.style, out_dir=a.out, preview=a.preview, cache_dir=a.cache,
             progress=lambda s, p: print(f"{s} {p}%", file=sys.stderr, flush=True))
    print(json.dumps(r))


if __name__ == "__main__":
    main(sys.argv[1:])
