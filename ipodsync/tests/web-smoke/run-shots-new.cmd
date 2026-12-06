@echo off
rem the newest build (.pub-smoke) beside the long-running screenshot server, on its own port and a copy of its data (6 Dec: the old one could not be stopped)
cd /d %~dp0.pub-smoke
set ASPNETCORE_URLS=http://127.0.0.1:5301
set ASPNETCORE_ENVIRONMENT=Production
set FLACIE_JELLYFIN_URL=http://127.0.0.1:8199
set FLACIE_JELLYFIN_INTERNAL_URL=http://127.0.0.1:8199
set FLACIE_DATA=%~dp0.data-shots2
set FLACIE_WEB_PLAYLISTS=off
set FLACIE_DOWNLOADS=on
set FLACIE_CACHE_MIN_FREE_MB=1
set FLACIE_CACHE_MIN_FREE_PERCENT=0
dotnet FLACie.Server.dll
