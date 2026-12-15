# FLACie hum to search (queue 1b5, docs/hum-design.md): the tune of every song, worked out once on frank, and the songs a hum matches.
# Build and run on frank (lowest priority, 1.5 CPUs and 1.5 GB at most: the web, Jellyfin and the DJ come first):
#   docker build -t flacie-hum:local /home/hms/docker/flacie-hum/src
#   docker run -d --name flacie-hum --restart unless-stopped --memory 1500m --memory-swap 1500m --cpus 1.5 --cpu-shares 128 \
#     -p 172.17.0.1:8094:8094 -v /media/Movies:/data:ro -v /home/hms/docker/filemove/apikey.txt:/key:ro \
#     -v /home/hms/docker/flacie-hum/cache:/cache flacie-hum:local
# Tests, in the image: docker run --rm flacie-hum:local python -m pytest -q /app
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --root-user-action=ignore librosa==0.10.2.post1 soundfile "numpy<2.1" pytest
ENV NUMBA_CACHE_DIR=/tmp/numba OMP_NUM_THREADS=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY hum.py server.py test_hum.py test_server.py /app/
CMD ["nice", "-n", "19", "python", "/app/server.py"]
