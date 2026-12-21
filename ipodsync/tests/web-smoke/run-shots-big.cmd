@echo off
rem Lag measuring (3g1): the web app against a mock library the size of the owner's (BIG_SONGS=14000 on port 8299). Never the real Jellyfin.
cd /d %~dp0
rem the mock library runs on its own (node mock-jellyfin.mjs --shots, PORT=8299), so restarting this server keeps its playlists
rem its own copy of the tests' build, so a test run can publish over .pub-smoke while this one runs
robocopy "%~dp0.pub-smoke" "%~dp0.pub-big" /MIR /NFL /NDL /NJH /NJS /NP >nul
cd /d %~dp0.pub-big
set ASPNETCORE_URLS=http://127.0.0.1:5302
set ASPNETCORE_ENVIRONMENT=Production
set FLACIE_JELLYFIN_URL=http://127.0.0.1:8299
set FLACIE_JELLYFIN_INTERNAL_URL=http://127.0.0.1:8299
set FLACIE_DATA=%~dp0.data-big
set FLACIE_WEB_PLAYLISTS=off
set FLACIE_DOWNLOADS=on
set FLACIE_CACHE_MIN_FREE_MB=1
set FLACIE_CACHE_MIN_FREE_PERCENT=0
dotnet FLACie.Server.dll
