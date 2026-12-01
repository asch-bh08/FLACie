@echo off
rem A long-running copy of the web app against the mock library, for quick screenshots in the browser pane (owner, 1 Dec: "why does it take 10
rem mins for ss"). A copy of the tests' last build (.pub-shots), its own data and ports, so it never meets a test run. Never the real Jellyfin.
cd /d %~dp0
rem the mock library runs on its own (node mock-jellyfin.mjs --shots, PORT=8199), so restarting this server keeps its playlists
rem its own copy of the tests' build, so a test run can publish over .pub-smoke while this one runs
robocopy "%~dp0.pub-smoke" "%~dp0.pub-shots" /MIR /NFL /NDL /NJH /NJS /NP >nul
cd /d %~dp0.pub-shots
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
