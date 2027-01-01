# The file mover: files finished downloads into the music folder. Needs API_KEY; the music folder is mounted at /data.
#   docker build -t flacie-filemove ipodsync/tools/filemove
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1
WORKDIR /app
COPY server.py /app/
EXPOSE 8090
CMD ["python", "/app/server.py"]
