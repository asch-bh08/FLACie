@echo off
rem A long-running copy of the web app against the mock library, for quick screenshots in the browser pane (owner, 1 Dec: "why does it take 10
rem mins for ss"). The tests' last build (.pub-smoke), its own data and ports, so it never meets a test run. Never the real Jellyfin.
cd /d %~dp0
start "" /b cmd /c "set PORT=8199&& node mock-jellyfin.mjs"
cd /d %~dp0.pub-smoke
set ASPNETCORE_URLS=http://127.0.0.1:5298
set ASPNETCORE_ENVIRONMENT=Production
set FLACIE_JELLYFIN_URL=http://127.0.0.1:8199
set FLACIE_JELLYFIN_INTERNAL_URL=http://127.0.0.1:8199
set FLACIE_DATA=%~dp0.data-shots
set FLACIE_WEB_PLAYLISTS=off
set FLACIE_DOWNLOADS=on
set FLACIE_CACHE_MIN_FREE_MB=1
set FLACIE_CACHE_MIN_FREE_PERCENT=0
dotnet FLACie.Server.dll
