# FLACie remix studio (docs/PLAN-2026-12-10-remix-studio.md): FLACie's own versions of a song, made on frank from the song's stems.
# Demucs htdemucs (CPU) for the stems, Rubber Band R3 for time and pitch, pedalboard + numpy for the rest. One job at a time, at low priority.
# Build and run on frank (frank ran out of memory once with Whisper, so it is capped at 4 GB and 4 CPUs):
#   docker build -t flacie-remix:local /home/hms/docker/flacie-remix/src
#   docker run -d --name flacie-remix --restart unless-stopped --memory 4g --memory-swap 4g --cpus 4 --cpu-shares 256 \
#     -p 172.17.0.1:8093:8093 -v /media/Movies:/data -v /home/hms/docker/filemove/apikey.txt:/key:ro \
#     -v /home/hms/docker/flacie-remix-cache:/cache flacie-remix:local
# Tests, in the image: docker run --rm --memory 4g --cpus 4 flacie-remix:local python -m pytest -q /app
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg rubberband-cli libsndfile1 ca-certificates && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --root-user-action=ignore torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir --root-user-action=ignore demucs==4.0.1 librosa==0.10.2.post1 pedalboard pyloudnorm mutagen soundfile scipy "numpy<2.1" pytest
ENV TORCH_HOME=/opt/torch OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 NUMBA_CACHE_DIR=/tmp/numba PYTHONUNBUFFERED=1
# the model is baked in (about 80 MB), so a job never waits on a download
RUN python -c "from demucs.pretrained import get_model; get_model('htdemucs')"
WORKDIR /app
COPY remix.py server.py test_remix.py test_server.py /app/
# librosa compiles its beat, note and key finding the first time each is used, half a minute in all: done here, once, not while someone waits
RUN python -c "import numpy as np, remix; sr=44100; t=np.arange(sr*20)/sr; x=np.stack([np.sin(2*np.pi*60*t)*(t%0.5<0.1)]*2).astype('f4'); st={k: x for k in remix.STEMS}; [remix.render(s, dict(st), sr, -14.0) for s in ('bass', 'sped', 'best')]"
# nice: the remix is the least important thing on frank (the web, Jellyfin and the DJ come first)
CMD ["nice", "-n", "15", "python", "/app/server.py"]
