"""Test songs for the clean install: a few tunes of plain sine notes and one spoken "song", tagged, as Artist/Album/NN Title.flac. python songs.py <folder>"""
import math, os, random, struct, subprocess, sys, tempfile, wave

ROOT, RATE = sys.argv[1], 22050
WORDS = ("The morning train is leaving from the station. ... I packed my bag and wrote a letter home. ... The river runs beside the yellow houses. ... "
         "My brother keeps a garden full of roses. ... We danced until the kitchen lights were fading. ... Tomorrow I will call you from the harbour. ... "
         "The summer rain is falling on the window. ... And every road is leading back to you.")


def tune(path, seed):
    rnd, note, out, phase = random.Random(seed), 60, bytearray(), 0.0
    for _ in range(110):   # 55 seconds, half a second a note, between 200 and 600 Hz
        note += rnd.choice([-5, -4, -3, -2, 2, 3, 4, 5])
        note = min(max(note, 56), 73)
        f, n = 440 * 2 ** ((note - 69) / 12), RATE // 2
        for i in range(n):
            phase += 2 * math.pi * f / RATE
            out += struct.pack("<h", int(12000 * math.sin(phase) * min(1, i / 400, (n - i) / 400)))
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(bytes(out))


def add(wav, artist, album, no, title):
    d = os.path.join(ROOT, artist, album); os.makedirs(d, exist_ok=True)
    tags = [x for k, v in dict(title=title, artist=artist, album_artist=artist, album=album, track=no).items() for x in ("-metadata", f"{k}={v}")]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-ar", "44100", "-ac", "2", *tags, os.path.join(d, f"{no:02} {title}.flac")], check=True)


with tempfile.TemporaryDirectory() as t:
    wav = os.path.join(t, "a.wav")
    for i, title in enumerate(["Copper Lantern", "Quiet Harbour", "Paper Kites", "Winter Orchard", "Seven Bridges"]):
        tune(wav, i + 1); add(wav, "The Test Tones", "Clean Machine", i + 1, title)
    subprocess.run(["espeak-ng", "-s", "130", "-w", wav, WORDS], check=True)
    add(wav, "Spoken Example", "Words Only", 1, "Zebra Crossing Sentences")
