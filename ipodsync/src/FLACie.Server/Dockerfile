# FLACie Web. Build from ipodsync/src:  docker build -f FLACie.Server/Dockerfile -t flacie-web .
FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src
COPY FLACie.Core/FLACie.Core.csproj FLACie.Core/
COPY FLACie.Retro/FLACie.Retro.csproj FLACie.Retro/
COPY FLACie.App/FLACie.App.csproj FLACie.App/
COPY FLACie.Server/FLACie.Server.csproj FLACie.Server/
# (for this machine, compiled ahead: a server that has just started answers its first pages without compiling them first, 3y8)
RUN dotnet restore FLACie.Server/FLACie.Server.csproj --ucr -p:PublishReadyToRun=true
COPY FLACie.Core/ FLACie.Core/
COPY FLACie.Retro/ FLACie.Retro/
COPY FLACie.App/ FLACie.App/
COPY FLACie.Server/ FLACie.Server/
RUN dotnet publish FLACie.Server/FLACie.Server.csproj -c Release --ucr --self-contained false -p:PublishReadyToRun=true -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:11.0
LABEL org.opencontainers.image.licenses="MIT"
LABEL org.opencontainers.image.source="https://github.com/asch-bh08/FLACie"
LABEL org.opencontainers.image.description="FLACie Web: a self-hosted music player for Jellyfin or a NAS"
WORKDIR /app
COPY --from=build /app .
# ffmpeg decodes MP3, M4A, AAC, OGG, Opus and WMA songs for the vibe pass and the DJ's intros (item 13; FLAC needs no decoding)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
# sign-in keys and the cover cache live in /data: mount a volume there so restarts keep everyone signed in
RUN mkdir -p /data
ENV ASPNETCORE_URLS=http://+:8080 \
    FLACIE_DATA=/data
VOLUME /data
EXPOSE 8080

COPY FLACie.Server/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
# starts as root only to fix /data ownership, then runs the app as an unprivileged user (see entrypoint.sh)
ENTRYPOINT ["/entrypoint.sh"]
