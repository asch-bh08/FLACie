using FLACie.Core;
using FLACie.Server;
using FLACie.Server.Components;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;

Patterns.Keep();   // before anything uses one
var builder = WebApplication.CreateBuilder(args);
// no request body this server takes is anywhere near 2 MB (a listening batch of 500 is about 200 KB); the playlist import raises its own to 20 MB, Alexa's
// stays at 1 MB. Kestrel's default would read 30 MB from anyone before a handler could say no.
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = MaxBody.Bytes);

// Everything the server keeps (sign-in key ring, cover cache) lives in one folder: mount it as a volume in Docker.
var dataDir = Directory.CreateDirectory(builder.Configuration["FLACIE_DATA"] ?? Path.Combine(AppContext.BaseDirectory, "data")).FullName;
FLACie.Server.TapTimingLog.File = Path.Combine(dataDir, "tap-timing.log");
builder.Logging.AddProvider(new FLACie.Server.PageErrorLog(Path.Combine(dataDir, "page-errors.log")));   // what ended a page, kept across deploys (2b0)
// a signed-in person's download helpers are used only when they are an admin's (security review, queue 1q5)
FLACie.Core.UserSession.Helpers = new FLACie.Core.HelperHosts(Path.Combine(dataDir, "helper-hosts.txt"));
FLACie.Core.UserSession.AdminCheck = s => FLACie.Server.AdminAccess.Is(s, builder.Configuration);

builder.Services.AddDataProtection().PersistKeysToFileSystem(Directory.CreateDirectory(Path.Combine(dataDir, "keys"))).SetApplicationName("FLACie");
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(o =>
{
    o.LoginPath = "/login";
    o.Cookie.Name = "flacie";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.SlidingExpiration = true;
    o.ExpireTimeSpan = TimeSpan.FromDays(30);
    // a cookie whose Jellyfin token Jellyfin has dropped is useless: sign it out, so the person lands on the sign-in page instead of an empty, non-admin page
    o.Events.OnValidatePrincipal = async ctx =>
    {
        if (ctx.Principal is { } p && ctx.HttpContext.RequestServices.GetRequiredService<SessionStore>().IsDead(p))
        {
            ctx.RejectPrincipal();
            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
    };
});
builder.Services.AddAuthorization();
builder.Services.AddCascadingAuthenticationState();
// FLACIE_SERVICE_ROUTES: "public=>internal" pairs, so this server reaches a download service on its own machine without going through the public name
var serviceRoutes = ServiceRouteHandler.Parse(builder.Configuration["FLACIE_SERVICE_ROUTES"]);
builder.Services.AddHttpClient("jellyfin", c => c.Timeout = TimeSpan.FromSeconds(60));
builder.Services.AddHttpClient("media", c => { c.Timeout = Timeout.InfiniteTimeSpan; c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); }).AddHttpMessageHandler(() => new ServiceRouteHandler(serviceRoutes)).AddHttpMessageHandler(sp => new GatedHandler(sp.GetRequiredService<JellyfinGate>()));
builder.Services.AddSingleton(sp =>
{
    var gate = new JellyfinGate { Streaming = () => sp.GetRequiredService<PlaybackActivity>().OpenStreams > 0 };
    var log = sp.GetRequiredService<ILoggerFactory>().CreateLogger("Jellyfin");
    // the server everyone signs in to, when it is fixed: the one the admin page's figures are about
    if ((builder.Configuration["FLACIE_JELLYFIN_INTERNAL_URL"] is { Length: > 0 } i ? i : builder.Configuration["FLACIE_JELLYFIN_URL"]) is { Length: > 0 } at && Uri.TryCreate(JellyfinClient.Normalise(at), UriKind.Absolute, out var u)) gate.Server = u.Authority;
    gate.Rested += why => log.LogWarning("Jellyfin keeps failing: nothing but the song playing is asked of it for {Seconds} s. The last failure: {Why}", gate.Options.CoolDown.TotalSeconds, why);
    return gate;
});
// (no cookies: NetEase hands one out with its first answer, and whoever sends it back gets other songs than the ones searched for, 3t1)
var catalogClient = builder.Services.AddHttpClient("catalog", c => { c.Timeout = TimeSpan.FromSeconds(12); c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); })
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false });
// test seam (see CatalogRedirectHandler): only with FLACIE_CATALOG_REDIRECT set to a loopback address
if (CatalogRedirectHandler.Parse(builder.Configuration["FLACIE_CATALOG_REDIRECT"]) is { } catalogRedirect) catalogClient.AddHttpMessageHandler(() => new CatalogRedirectHandler(catalogRedirect));
// the yt-dlp call (search, search, download) and the open-source file fetches run for minutes: the call carries its own time limit, so no client one
builder.Services.AddHttpClient("downloads-long", c => { c.Timeout = Timeout.InfiniteTimeSpan; c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); }).AddHttpMessageHandler(() => new ServiceRouteHandler(serviceRoutes));
builder.Services.AddHttpClient("downloads", c => { c.Timeout = TimeSpan.FromSeconds(30); c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); }).AddHttpMessageHandler(() => new ServiceRouteHandler(serviceRoutes));
// MusicBrainz: its own client (no default User-Agent, the app sets a descriptive one), its own 1 request/second gate, a disk cache; asked only when a person presses a button
var mbClient = builder.Services.AddHttpClient("musicbrainz", c => c.Timeout = TimeSpan.FromSeconds(15));
if (CatalogRedirectHandler.Parse(builder.Configuration["FLACIE_CATALOG_REDIRECT"]) is { } mbRedirect) mbClient.AddHttpMessageHandler(() => new CatalogRedirectHandler(mbRedirect));
builder.Services.AddSingleton<MusicBrainzGate>();   // one gate for everything that asks MusicBrainz or the Cover Art Archive
builder.Services.AddSingleton(sp => new MusicBrainzClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("musicbrainz"), MusicBrainzClient.UserAgentFor(AppInfo.Version, builder.Configuration["FLACIE_MB_CONTACT"]), Path.Combine(dataDir, "mb-cache"), sp.GetRequiredService<MusicBrainzGate>()));
builder.Services.AddSingleton(sp => new CoverArtArchiveClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("musicbrainz"), MusicBrainzClient.UserAgentFor(AppInfo.Version, builder.Configuration["FLACIE_MB_CONTACT"]), sp.GetRequiredService<MusicBrainzGate>()));
builder.Services.AddSingleton(_ => CoverOverrides.Current = new CoverOverrides(Path.Combine(dataDir, "art-override")));
// the cover each song was found with in search, kept once it is downloaded (owner, 6 Nov)
DownloadCovers.Current = new DownloadCovers(Path.Combine(dataDir, "download-covers.json"));   // covers a person chose (the original cover and the files are never touched)
builder.Services.AddSingleton(new MbOverlay(Path.Combine(dataDir, "mb-overlay.json")));
builder.Services.AddSingleton(new ShareStore(Path.Combine(dataDir, "shares")));   // shared songs and playlists (/s/{id})
builder.Services.AddSingleton(sp => new DeskDiscPictures(sp.GetRequiredService<CoverArtArchiveClient>()));
builder.Services.AddSingleton(sp => new WebCatalog(sp.GetRequiredService<IHttpClientFactory>().CreateClient("catalog")));
builder.Services.AddSingleton(new DataPaths(dataDir));
// the disk-space rule of the cover cache: nothing is deleted while free space is above max(FLACIE_CACHE_MIN_FREE_MB, FLACIE_CACHE_MIN_FREE_PERCENT of the volume)
builder.Services.AddSingleton(new CoverStore(Path.Combine(dataDir, "art"))
{
    MinFloorBytes = builder.Configuration.GetValue("FLACIE_CACHE_MIN_FREE_MB", 2048L) << 20,
    MinFreePercent = builder.Configuration.GetValue("FLACIE_CACHE_MIN_FREE_PERCENT", 10),
});
builder.Services.AddSingleton<CacheService>();
builder.Services.AddHostedService<CacheJanitor>();
// F1.3: every song's catalog cover fetched and saved once, one lookup every FLACIE_COVER_FILL_PACE_MS (default 1.5 s)
builder.Services.AddSingleton(sp => new CoverFill(sp.GetRequiredService<CoverStore>(),
    (a, al, t, ct) => MediaEndpoints.CatalogCover(sp.GetRequiredService<IHttpClientFactory>().CreateClient("media"), a, al, t, ct),
    TimeSpan.FromMilliseconds(builder.Configuration.GetValue("FLACIE_COVER_FILL_PACE_MS", 1500)), noneFile: Path.Combine(dataDir, "cover-none.json")));
builder.Services.AddHostedService<CoverFillService>();
builder.Services.AddHostedService<LyricsRetimeService>();   // queue item 9: the by-ear lyric timings come back for saved lyrics, once a day
// the real names of a song's other versions ("Voodoo People (05 Edit)"), from the catalog, by album (owner, 13 Nov)
builder.Services.AddHostedService<VersionNameService>();
// songs filed under a playlist's name get their own album and cover (owner, 13 Nov: "Grenade" on "Pop Megahits")
builder.Services.AddSingleton<AlbumFixService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<AlbumFixService>());
// F23.4: under 100 GB free on the music disk, duplicates, worse copies and undecodable files go to the holding folder (emptied after 30 days).
// FLACIE_CLEANUP_ROOT: Jellyfin's path for the music folder the file mover serves (without it only files FLACie filed itself are cleaned)
builder.Services.AddSingleton(sp => new LibraryCleanupRun(s => sp.GetRequiredService<StorageGuard>().Space(s),
    s => new FileMoverClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey),
    builder.Configuration["FLACIE_CLEANUP_ROOT"], Path.Combine(dataDir, "cleanup.json"), () => DateTime.UtcNow));
builder.Services.AddHostedService<LibraryCleanupService>();
// F24: artist names fixed in Jellyfin from a dry-run list the owner approves in Server admin (backed up, undoable)
builder.Services.AddSingleton(new ArtistResolveService(Path.Combine(dataDir, "artist-fixes.json"), () => DateTime.UtcNow));
builder.Services.AddHostedService<ArtistResolveSyncService>();
builder.Services.AddHostedService<ImportSweepService>();   // finished imports re-checked: missing songs and clips fetched again
// F23: outside playlists for Search (Spotify's embed pages, Deezer's editors, FLACie's own), downloaded as interest shows
builder.Services.AddSingleton(new WebPlaylistStore(Path.Combine(dataDir, "web-playlists.json"), () => DateTime.UtcNow));
builder.Services.AddSingleton(new WebSourceGate(() => DateTime.UtcNow) { File = Path.Combine(dataDir, "web-sources.json") });
builder.Services.AddSingleton(sp => new SpotifyPlaylists(sp.GetRequiredService<IHttpClientFactory>().CreateClient("catalog"), sp.GetRequiredService<WebPlaylistStore>(),
    sp.GetRequiredService<WebSourceGate>(), sp.GetRequiredService<DownloadManager>(), s => sp.GetRequiredService<StorageGuard>().Space(s)?.Free,
    s => MadePlaylists.Cached(s, () => AppHost.ListenLog(s), DateTime.UtcNow), () => DateTime.UtcNow));
builder.Services.AddSingleton<UserStateStore>();
builder.Services.AddSingleton<StorageGuard>();
builder.Services.AddSingleton<ActivityLog>();
builder.Services.AddSingleton<ClientRegistry>();
builder.Services.AddSingleton<Notifier>();
builder.Services.AddSingleton(sp => new DiskHealth(sp.GetRequiredService<DataPaths>().Root));
builder.Services.AddSingleton(sp => new HeardHealth(Path.Combine(sp.GetRequiredService<DataPaths>().Root, "heard.json")));
// "music played": only plays that Jellyfin does not announce itself (NAS, the direct fallback) reach it; see PlayTracker
builder.Services.AddSingleton(sp => { var n = sp.GetRequiredService<Notifier>(); return new PlayTracker((title, msg) => _ = n.NotifyAsync("plays", title, msg, 2, "musical_note"), null, () => n.Current is { Enabled: true, Plays: true }); });
builder.Services.AddSingleton(sp => { var n = sp.GetRequiredService<Notifier>(); return new DownloadDigest((title, msg) => _ = n.NotifyAsync("downloads", title, msg, 2, "inbox_tray"), null, () => n.Current is { Enabled: true, Downloads: true }); });
builder.Services.AddHostedService<PlayTrackerSweeper>();
builder.Services.AddSingleton<StorageService>();
builder.Services.AddSingleton<DownloadLog>();
builder.Services.AddSingleton<PublicAddress>();   // the one address the phone uses for this server (Server admin, FLACIE_PUBLIC_URL, or the first tailnet address seen)
builder.Services.AddSingleton<DownloadPolicy>();   // the server-wide "Allow downloads" switch (off on a fresh install), checked by DownloadManager
// smart downloads: songs that arrived below Hi-Res (data/upgrades.json), and the one worker that swaps them for verified Hi-Res copies in the background
builder.Services.AddSingleton<UpgradeStore>();
builder.Services.AddSingleton(sp => new UpgradeBudget(sp.GetRequiredService<DataPaths>()));   // how much of it a day, set in Server admin (3w4)
builder.Services.AddSingleton(sp => LibraryScans.For(sp.GetRequiredService<JellyfinClient>()));
builder.Services.AddSingleton<DownloadManager>();
builder.Services.AddHostedService(sp =>
{
    var sessions = sp.GetRequiredService<SessionStore>(); var hf = sp.GetRequiredService<IHttpClientFactory>(); var policy = sp.GetRequiredService<DownloadPolicy>();
    var guard = sp.GetRequiredService<StorageGuard>(); var jf = sp.GetRequiredService<JellyfinClient>(); var clients = sp.GetRequiredService<ClientRegistry>(); var catalog = sp.GetRequiredService<WebCatalog>();
    var store = sp.GetRequiredService<UpgradeStore>();
    return new UpgradeWorker(store, sp.GetRequiredService<DownloadLog>(), () => policy.Allowed,
        id => sessions.Active.FirstOrDefault(s => s.Id == id), guard.Ok,
        s => new FileMoverClient(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey),
        (s, e, lossless, ct) => new DownloadCoordinator(hf.CreateClient("downloads"), catalog, s.Services, hf.CreateClient("downloads-long")).UpgradeAsync(e.Artist, e.Title, e.Album, e.DurationMs, e.File, lossless, ct, betterLossy: lossless && UpgradeWorker.MayTakeBetterLossy(e), bad: f => store.IsFake(f.Username, f.Filename)),
        // Jellyfin looks again; the profile is saved, as the swap points the playlists at the new copy
        async (s, file) => { if (s.Jellyfin is { } a) { sp.GetRequiredService<LibraryScans>().Ask(a, file, soon: true); try { await s.SaveAsync(jf); } catch (Exception) { } } },
        // what is still to play in this person's open players (a song about to be heard is upgraded first)
        s =>
        {
            try { return clients.All.Where(c => c.Session.Id == s.Id).SelectMany(c => c.Player.Queue.ToList().Skip(Math.Max(0, c.Player.Index))).Select(t => Matching.MatchKey(t)).ToHashSet(); }
            catch (InvalidOperationException) { return new HashSet<string>(); }   // a queue changing under us: the next pass reads it again
        },
        sp.GetRequiredService<ILogger<UpgradeWorker>>(), UpgradeQuiet(sp),
        // songs of one album on the list: one album search (owner, 10 Dec)
        (s, group, ct) => new DownloadCoordinator(hf.CreateClient("downloads"), catalog, s.Services, hf.CreateClient("downloads-long"))
            .UpgradeAlbumAsync(group[0].Artist, group[0].Album, group.Select(e => (e.Title, e.DurationMs, e.File)).ToList(), ct, f => store.IsFake(f.Username, f.Filename)),
        sp.GetRequiredService<UpgradeBudget>(), guard.RoomToSpare);
});
// the library pass: lossy songs of the library's own (old rips, copies from before the upgrade list) go on the list, a day's number at a time
builder.Services.AddHostedService(sp =>
{
    var sessions = sp.GetRequiredService<SessionStore>(); var policy = sp.GetRequiredService<DownloadPolicy>(); var cleanup = sp.GetRequiredService<LibraryCleanupRun>();
    return new LibraryUpgradePass(sp.GetRequiredService<UpgradeStore>(), () => sessions.Active, s => s.Library.Songs, cleanup.MoverPath, () => policy.Allowed,
        sp.GetRequiredService<UpgradeBudget>(), sp.GetRequiredService<ILogger<LibraryUpgradePass>>());
});
// nobody is playing, nothing is downloading, and nobody searched Soulseek for a song in the last ten minutes: background upgrades only run then, so they
// never take anything from someone listening
static Func<bool> UpgradeQuiet(IServiceProvider sp)
{
    var activity = sp.GetRequiredService<PlaybackActivity>(); var sessions = sp.GetRequiredService<SessionStore>(); var downloads = sp.GetRequiredService<DownloadManager>();
    return () => !activity.Busy && !SlskdClient.TappedWithin(TimeSpan.FromMinutes(10)) && sessions.Active.All(s => downloads.RunningSongs(s).Count == 0);
}
builder.Services.AddSingleton<AutoplayPlanner>();
builder.Services.AddSingleton<ImportManager>();
// "Paste a link" on the Import page: Spotify's embed page wants a browser's name, Deezer's API doesn't mind
var linkClient = builder.Services.AddHttpClient("playlistlinks", c => { c.Timeout = TimeSpan.FromSeconds(20); c.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"); });
if (CatalogRedirectHandler.Parse(builder.Configuration["FLACIE_CATALOG_REDIRECT"]) is { } linkRedirect) linkClient.AddHttpMessageHandler(() => new CatalogRedirectHandler(linkRedirect, links: true));
builder.Services.AddHttpClient("linkhops", c => c.Timeout = TimeSpan.FromSeconds(6)).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });
builder.Services.AddSingleton<PlaylistLinkReader>();
builder.Services.AddSingleton<ILinkReader, LinkReader>();
builder.Services.AddSingleton<ChartsService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ChartsService>());
// recommended songs fetched on their own, a few a day (owner, 1 Dec)
builder.Services.AddSingleton<ForYouService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<ForYouService>());
// the songs Home recommends, matched to a video overnight so their first tap skips the search (9 Dec)
builder.Services.AddHostedService<PreMatchService>();
builder.Services.AddSingleton(sp => InfoService.Current = new InfoService(sp.GetRequiredService<JellyfinClient>(), sp.GetRequiredService<IHttpClientFactory>(), sp.GetRequiredService<DownloadLog>()));
builder.Services.AddSingleton<FormatIndex>();
builder.Services.AddSingleton<PlaybackActivity>();
builder.Services.AddHostedService<ListenWatch>();   // music playing straight from Jellyfin counts too (4w9)
// the start of the next few songs, so Next starts at once (SongHeadCache)
builder.Services.AddSingleton<SongHeadCache>();
builder.Services.AddHostedService<MemoryKeeper>();
// the songs Jellyfin just did not answer for in time, so the player can say why it stopped (GET /api/stream/why)
builder.Services.AddSingleton(_ => new StreamStalls());
builder.Services.AddSingleton<TokenCache>();
builder.Services.AddSingleton<ListenLogStore>();   // each account's listening log (recommendations)
builder.Services.AddSingleton<DiagLogStore>();   // each account's playback problems from its devices (stalls, errors, what the mic heard)
builder.Services.AddSingleton<WhereStore>();   // where each device was over the last day, so the person can carry on from there (owner, 25 Nov)
builder.Services.AddHostedService<WhereSampler>();   // records where each open browser is
builder.Services.AddSingleton<FormatProbeService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<FormatProbeService>());
builder.Services.AddSingleton<VibeIndex>();   // how each song feels (recommendations), filled in the background
builder.Services.AddHostedService<VibeFillService>();
builder.Services.AddSingleton<SongFactsCache>();
builder.Services.AddSingleton(sp => new RelatedCache(sp.GetRequiredService<DataPaths>(), sp.GetRequiredService<WebCatalog>()));   // songs that go with a song, kept a week
builder.Services.AddHostedService<ProfileSyncService>();
builder.Services.AddHostedService<LibrarySyncService>();
// lyrics lined up with each song's own recording, once per song (6 Dec)
builder.Services.AddSingleton<LyricsSyncService>();
builder.Services.AddSingleton<LyricsAhead>();
// "What's this song?" against the library's own fingerprints (6 Dec)
builder.Services.AddSingleton<RecogniseService>();
builder.Services.AddSingleton<StreamLinks>(_ => new StreamLinks());
builder.Services.AddSingleton<SaveLinks>(_ => new SaveLinks());   // 2e5: a page's songs saved in one go
// radio (owner, 12 Dec): live stations from radio-browser.info and themed stations; the directory is asked gently (a generic name, a short wait)
builder.Services.AddSingleton<RadioService>();
builder.Services.AddHttpClient("radio", c => { c.Timeout = TimeSpan.FromSeconds(12); c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); });
builder.Services.AddHttpClient("radiostream", c => { c.Timeout = Timeout.InfiniteTimeSpan; c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); });
builder.Services.AddSingleton<ITapToEar, WebTapToEar>();
// tap-to-ear's proxied bytes: a whole song can take minutes to pass through, so no overall timeout (the caller hanging up ends it)
builder.Services.AddHttpClient("tapstream", c => { c.Timeout = Timeout.InfiniteTimeSpan; c.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0"); });
builder.Services.AddHostedService<RecogniseStarter>();   // fingerprinting starts without waiting for a song to play (7 Dec)
builder.Services.AddSingleton<RemixSearch>();
builder.Services.AddSingleton<IRemixSearch>(sp => sp.GetRequiredService<RemixSearch>());
builder.Services.AddSingleton<ILyricsTiming>(sp => sp.GetRequiredService<LyricsSyncService>());
builder.Services.AddSingleton(sp => new LyricsService(sp.GetRequiredService<IHttpClientFactory>().CreateClient("catalog"), sp.GetRequiredService<JellyfinClient>(), Path.Combine(dataDir, "lyrics")));
// one device id per server install, so Jellyfin lists FLACie Web as one device
var deviceId = ServerDeviceId.Read(Path.Combine(dataDir, "device-id"));
builder.Services.AddSingleton(sp =>
{
    var client = new JellyfinClient(sp.GetRequiredService<IHttpClientFactory>().CreateClient("jellyfin"), deviceId, gate: sp.GetRequiredService<JellyfinGate>())
    {
        // FLACIE_JELLYFIN_INTERNAL_URL: where this server reaches Jellyfin when that differs from FLACIE_JELLYFIN_URL (e.g. http://127.0.0.1:8096)
        PublicBase = builder.Configuration["FLACIE_JELLYFIN_URL"] is { Length: > 0 } pub ? JellyfinClient.Normalise(pub) : null,
        InternalBase = builder.Configuration["FLACIE_JELLYFIN_INTERNAL_URL"] is { Length: > 0 } inner ? JellyfinClient.Normalise(inner) : null,
    };
    // any 401 Jellyfin gives for a token drops it from the "who is this token" cache at once (see TokenCache)
    var tokens = sp.GetRequiredService<TokenCache>();
    client.TokenRefused += tokens.Invalidate;
    client.TokenRefused += t => sp.GetRequiredService<SessionStore>().TokenRefused(t);
    return client;
});
builder.Services.AddSingleton<SessionStore>();
builder.Services.AddSingleton<ISessionStore>(sp => sp.GetRequiredService<SessionStore>());
builder.Services.AddSingleton<IAutoplayPlanner>(sp => sp.GetRequiredService<AutoplayPlanner>());
builder.Services.AddSingleton<ITrackInfo>(sp => sp.GetRequiredService<InfoService>());
// the Retro page (FLACie.Retro) reaches these without injection
RetroHost.Version = AppInfo.Version;
RetroHost.Heartbeat = () => PlaybackActivity.Current?.Heartbeat();
RetroHost.KnownCodec = t => FormatIndex.Current?.Get(t)?.Codec;
builder.Services.AddSingleton<IDownloads>(sp => sp.GetRequiredService<DownloadManager>());
// the remix studio (docs/PLAN-2026-12-10-remix-studio.md): versions of a song made by the flacie-remix helper on frank
builder.Services.AddHttpClient("helpers");
builder.Services.AddSingleton<HelperWatch>();   // which of the optional helpers are there
builder.Services.AddHostedService(sp => sp.GetRequiredService<HelperWatch>());
builder.Services.AddSingleton<RemixService>();
builder.Services.AddSingleton<HumService>();
builder.Services.AddSingleton<IHum>(sp => sp.GetRequiredService<HumService>());
builder.Services.AddSingleton<IRemix>(sp => sp.GetRequiredService<RemixService>());
builder.Services.AddSingleton<IPlayerClients>(sp => sp.GetRequiredService<ClientRegistry>());
// each page's connection, so the dashboard lists only the pages open now
builder.Services.AddScoped<CircuitPresence>();
builder.Services.AddScoped<Microsoft.AspNetCore.Components.Server.Circuits.CircuitHandler, PresenceHandler>();
AppHost.Server = true;
AppHost.DevicePicker = typeof(FLACie.Server.Components.Shared.DevicePicker);
builder.Services.AddScoped<PlayerState>();
builder.Services.AddScoped<Toasts>(); builder.Services.AddScoped<MakeVersion>();
builder.Services.AddScoped<PageFrame>();   // the one frame: what the page on screen has declared (ONE APP 1k)
builder.Services.AddScoped<Sharing>();
builder.Services.AddScoped<ExploreState>();
// the live page connection: a phone that slept or lost signal for a while picks its page up again (30 minutes) instead of getting "connection was reset"
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents(o => { o.DisconnectedCircuitRetentionPeriod = TimeSpan.FromMinutes(30); o.DisconnectedCircuitMaxRetained = 300; })
    .AddHubOptions(o => { o.KeepAliveInterval = TimeSpan.FromSeconds(10); o.ClientTimeoutInterval = TimeSpan.FromSeconds(90); o.HandshakeTimeout = TimeSpan.FromSeconds(30); });

// behind a reverse proxy (Caddy, Nginx, Traefik, Tailscale Funnel) the browser talks HTTPS to the proxy, not to us
// ... but only a configured proxy is believed (FLACIE_TRUSTED_PROXIES; by default loopback and private networks, never the public internet)
builder.Services.Configure<Microsoft.AspNetCore.Builder.ForwardedHeadersOptions>(o => ProxyTrust.Configure(o, builder.Configuration));
builder.Services.AddSingleton<LoginThrottle>();
builder.Services.AddSingleton<SignInDevices>();   // the known-device cookie: a browser that signed in as a name before is not held up by others guessing at it
// the rate limits at every door (RateLimiting; FLACIE_RATE_* in docs/SELF-HOSTING.md): one table of limits, also used inside the DJ and the Search page
builder.Services.AddSingleton(new RateLimits(k => builder.Configuration[k]));
builder.Services.AddSingleton<AlacCache>();
builder.Services.AddSingleton<ConvertedSongs>();
// Blazor's own script (_framework/blazor.web.js, 188 KB) comes from inside the framework, not from wwwroot, so it is not among the files published
// already compressed: it is compressed as it is sent instead (about 50 KB), so a phone on mobile data starts the page sooner. Only that script:
// pages and API answers stay as they are (a compressed answer that carries private data could leak it, BREACH).
builder.Services.AddSingleton<LookBundles>();
builder.Services.AddResponseCompression(o =>
{
    o.EnableForHttps = true;
    o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProvider>();
    o.Providers.Add<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProvider>();
    o.MimeTypes = ["text/javascript", "application/javascript"];
});
builder.Services.Configure<Microsoft.AspNetCore.ResponseCompression.BrotliCompressionProviderOptions>(o => o.Level = System.IO.Compression.CompressionLevel.Optimal);
builder.Services.Configure<Microsoft.AspNetCore.ResponseCompression.GzipCompressionProviderOptions>(o => o.Level = System.IO.Compression.CompressionLevel.Optimal);
builder.Services.AddSingleton<HitsService>();
// Alexa (off until switched on in Settings): the skill endpoint, signed stream links, pairing
builder.Services.AddAlexa(dataDir);
// the AI DJ (off for each person until they turn it on): the lines, the Cloudflare voice set up on the dashboard, the clips
var cloudflareClient = builder.Services.AddHttpClient("cloudflare", c => { c.Timeout = TimeSpan.FromSeconds(30); c.DefaultRequestHeaders.UserAgent.ParseAdd("FLACie/1.0"); });
if (CatalogRedirectHandler.Parse(builder.Configuration["FLACIE_CATALOG_REDIRECT"]) is { } cfRedirect) cloudflareClient.AddHttpMessageHandler(() => new CatalogRedirectHandler(cfRedirect));
builder.Services.AddDj();
builder.Services.AddDjAsk();

var app = builder.Build();
// the web Home's picks learn from each account's listening log and the songs' vibes
{
    var listens = app.Services.GetRequiredService<ListenLogStore>();
    var vibes = app.Services.GetRequiredService<VibeIndex>();
    AppHost.ListenLog = s => listens.Exists(s) ? listens.Read(s) : null;
    RetroHost.ListenLog = AppHost.ListenLog;
    // the shuffle button follows the shuffle rules told to the DJ (queue item 14)
    var djEngine = app.Services.GetService<FLACie.Server.Dj.DjAskEngine>();
    RetroHost.ShuffleRules = s => djEngine?.ShuffleBook.For(s.Id) ?? new();
    AppHost.Vibe = vibes.Of;
    { var goesWith = app.Services.GetRequiredService<RelatedCache>(); AppHost.Related = t => goesWith.Peek(t.Artist, t.Title); }
    AppHost.Imports = new ServerImports(app.Services.GetRequiredService<UserStateStore>());
    // FLACIE_WEB_PLAYLISTS=off: only FLACie's own lists (the web-smoke tests set it, so they never reach Spotify or Deezer)
    if (!string.Equals(app.Configuration["FLACIE_WEB_PLAYLISTS"], "off", StringComparison.OrdinalIgnoreCase)) AppHost.WebPlaylists = app.Services.GetRequiredService<SpotifyPlaylists>();
    { var rs = app.Services.GetRequiredService<RadioService>(); var ear = app.Services.GetRequiredService<RecogniseService>();
      // live lyrics lined up by the station's sound (LiveSound): the library's own match, else the one "What's this song?" falls back to
      RetroHost.LiveDry = (name, at, behind) => { app.Services.GetRequiredService<ILogger<RadioService>>().LogInformation("Radio: {Name} ran dry in the browser, {At:0} s in, {Behind:0.0} s behind", name, at, behind); (AppHost.Radio as RadioService)?.Notes?.Add($"{name} ran dry in the browser, {at:0} s in, {behind:0.0} s behind"); };
      RetroHost.LiveKeep = rs.Cushion;
      rs.Matcher = async (who, clip) => await ear.Recognise(who, clip, 25) is var r && r.Found is { } f ? (f.Song.Artist, f.Song.Title, f.From, FLACie.Core.Art.KeyFor(f.Song)) : r.Elsewhere is { } o ? (o.Artist, o.Title, o.AtSeconds, o.Cover.Length > 0 ? FLACie.Core.Art.ExternalKey(o.Cover) : null) : null;
      rs.Made = new StationCache(Path.Combine(dataDir, "radio-stations.json")); rs.Saved = new SavedStations(Path.Combine(dataDir, "radio-saved")); rs.Plays = new StationPlays(Path.Combine(dataDir, "radio-plays")); rs.Notes = new FLACie.Core.RollingNotes(Path.Combine(dataDir, "radio-log.txt")); rs.Quiets = new FLACie.Core.QuietHabit(Path.Combine(dataDir, "radio-quiets.json")); rs.Catalog = app.Services.GetRequiredService<WebCatalog>(); AppHost.Radio = rs; }
    { var clips = app.Services.GetService<FLACie.Server.Dj.DjClips>(); if (clips is not null) AppHost.DjLine = text => clips.Request(text) is { } id ? FLACie.Server.Dj.DjClips.UrlOf(id) : null; }
    var related = app.Services.GetRequiredService<RelatedCache>();
    // what the person does in the web player goes into their listening log, started from what they have played and liked so far (as /api/listen does)
    // the web player's DJ asks that fail go into the server log (the listener only hears no line)
    var djLog = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("FLACie.Dj");
    RetroHost.DjFailed = e => djLog.LogWarning("DJ ask failed: {Kind} {Message}", e.GetType().Name, e.Message);
    RetroHost.Listen = (s, e) => ListenApi.Accept(listens, s, [e with { Surface = e.Surface ?? "web" }]);
    // web Autoplay asks the engine first (songs in the library only; the player keeps its own list when this fails or is empty)
    // "talk to the DJ" from the web player's mic button, in process
    var djAsk = app.Services.GetRequiredService<FLACie.Server.Dj.DjAskService>();
    RetroHost.DjAsk = (s, text, current, recent, place, ct) => djAsk.AskAsync(s, text, current, recent, ct, place.Hour, place.Surface, place.Scene);
    RetroHost.DjVoice = (s, a) => djAsk.Voice(s, a with { Clip = null });
    RetroHost.DjLanded = (s, artist, title) => djAsk.Landed(s, artist, title);
    RetroHost.DjIsRequest = text => DjQueueWords.IsUndo(text) || StationAsks.Read(text) is not null || DjControls.Read(text) is not null || FLACie.Server.Dj.DjAskRules.Parse(text) is not null;
    RetroHost.Station = StationPlayer.Tune;
    StationPlayer.Stations.Made = new MadeStations(Path.Combine(dataDir, "stations-made.json"));
    RetroHost.VibeOf = vibes.Of;
    RetroHost.RecommendNext = (s, played, n) =>
        RecommendApi.InputsOf(s, listens, vibes, related) is { } inputs
            ? RecommendApi.Picks(inputs, played, n, DateTime.UtcNow, Environment.TickCount64).Where(p => p.Track is not null).Select(p => (p.Track!, p.Why)).ToList()
            : null;
}
{
    var probe = app.Services.GetRequiredService<FormatProbeService>();
    var media = app.Services.GetRequiredService<IHttpClientFactory>();
    AppHost.ProbePending = () => probe.Pending;
    var factsOf = app.Services.GetRequiredService<SongFactsCache>(); AppHost.SongFacts = factsOf.OfAsync;
    AppHost.OnlineAlbum = async (artist, title, ct) => (await MediaEndpoints.OnlineAlbum(media.CreateClient("media"), artist, "", title, ct))?.Album;
}
// hosted by the Windows app: stop when that app does, so closing it never leaves a server running
if (int.TryParse(builder.Configuration["FLACIE_PARENT_PID"], out var parentPid))
{
    _ = Task.Run(async () =>
    {
        try { using var parent = System.Diagnostics.Process.GetProcessById(parentPid); await parent.WaitForExitAsync(); } catch (Exception) { }
        app.Lifetime.StopApplication();
    });
}
app.Use((ctx, next) => { ctx.Items["viaProxy"] = ProxyTrust.IsTrusted(ctx.Connection.RemoteIpAddress); return next(); });
app.UseForwardedHeaders();
// a Tailscale name (*.ts.net) is only ever reached over https (Tailscale ends the TLS itself and hands the request on as plain http, and a second proxy in between
// may not pass that on), so redirects, cookies and links must say https. Only when the request came through a configured proxy: the Host header alone proves nothing.
app.Use((ctx, next) =>
{
    if (ctx.Items["viaProxy"] is true && ctx.Request.Host.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase)) ctx.Request.Scheme = "https";
    return next();
});
// a request line with "." or ".." path segments (browsers fold these away before sending) is a path trick: Kestrel would quietly turn "/art/.." into "/"
app.Use((ctx, next) =>
{
    var raw = ctx.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpRequestFeature>()?.RawTarget ?? "";
    var q = raw.IndexOfAny(['?', '#']); var p = q < 0 ? raw : raw[..q];
    if (p.Length > 0 && Uri.UnescapeDataString(p).Split('/', '\\').Any(seg => seg is "." or ".."))
    {
        ctx.Response.StatusCode = 400;
        return Task.CompletedTask;
    }
    return next();
});
// no indexing, no framing by other sites, no sniffing, the Content-Security-Policy (SecurityHeaders): on every answer, before anything else can answer
app.Use((ctx, next) => { SecurityHeaders.Apply(ctx); if (ctx.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase)) PageUse.Touch(); return next(); });   // (a page opened, not a health check: Memory.cs)
if (!app.Environment.IsDevelopment()) app.UseExceptionHandler("/error", createScopeForErrors: true);
// an address nothing answers (and not a file or an API call) gets the FLACie "page not found" page instead of the browser's bare 404
app.UseWhen(c => HttpMethods.IsGet(c.Request.Method) && c.Request.Headers.Accept.ToString().Contains("text/html", StringComparison.OrdinalIgnoreCase)
        && !new[] { "/api", "/art", "/stream", "/auth", "/debug", "/_framework", "/_blazor", "/licenses", "/privacy" }.Any(p => c.Request.Path.StartsWithSegments(p)),
    b => b.UseStatusCodePagesWithReExecute("/not-found"));
app.UseWhen(c => c.Request.Path.StartsWithSegments("/_framework") && c.Request.Path.Value!.EndsWith(".js", StringComparison.Ordinal), b => b.UseResponseCompression());
app.UseRouting();   // after the status pages, so a re-executed request is routed again
app.UseAuthentication();
// after sign-in is read (a signed-in person is counted by account, not by an address their whole household shares), before anything is done for the request
app.UseRateLimits();
app.UseAuthorization();
app.UseAntiforgery();
app.MapStaticAssets();
LookBundles.Map(app);
app.MapAuth();
app.MapMedia(dataDir);
StreamLinks.Map(app);
RadioService.Map(app);
StationsApi.Map(app);
app.MapApi();
app.MapInvites();
ListOwners.Shared = new(Path.Combine(app.Services.GetRequiredService<DataPaths>().Root, "list-owners.json"));
{ var st = app.Services.GetRequiredService<UserStateStore>(); var ss = app.Services.GetRequiredService<SessionStore>(); People.Of = u => InvitesApi.PeopleOf(u, st, ss.Active);
  var jfc = app.Services.GetRequiredService<JellyfinClient>(); People.ToShare = u => InvitesApi.ShareListAsync(u, st, ss.Active, jfc);
  UserSession.ListsShared = (from, people) => InvitesApi.LookAgain(from, people, ss.Active, jfc);
  UserSession.ListLinked = (s, id, jfId) => { if (app.Services.GetService<IDjService>() is { } dj && DjSwitches.Linked(dj.Settings(s), id, jfId) is { } now) dj.Save(s, now); }; }
app.MapRemix();
HumService.Map(app);
HelperWatch.Map(app);
app.MapWhere();
app.MapRecommend();
RemixSearch.Map(app);
app.MapMade();
app.MapAlexa();
app.MapDj();
app.MapDjAsk();
// local diagnostics only (FLACIE_DEBUG=1): the signed-in user's own Jellyfin, GET or POST, so a session problem can be looked at directly
if (builder.Configuration["FLACIE_DEBUG"] == "1")
{
    app.Logger.LogWarning("FLACIE_DEBUG=1: the /debug endpoints are on (loopback only). Never leave this on a server other people can reach.");
    // local testing only: sign the browser in as an account this server already remembers (it was approved through Quick Connect earlier)
    app.MapGet("/debug/login", async (HttpContext ctx, UserStateStore states) =>
    {
        if (!System.Net.IPAddress.IsLoopback(ctx.Connection.RemoteIpAddress!)) return Results.NotFound();
        var j = states.Remembered().FirstOrDefault();
        if (j is null) return Results.NotFound();
        await Microsoft.AspNetCore.Authentication.AuthenticationHttpContextExtensions.SignInAsync(ctx, Microsoft.AspNetCore.Authentication.Cookies.CookieAuthenticationDefaults.AuthenticationScheme, SessionStore.Principal(j, null),
            new Microsoft.AspNetCore.Authentication.AuthenticationProperties { IsPersistent = true, ExpiresUtc = DateTimeOffset.UtcNow.AddDays(30) });
        return Results.Redirect("/");
    });
    // local testing of /api/*: the signed-in account's own token, loopback only (never printed or stored anywhere)
    app.MapGet("/debug/token", (HttpContext ctx, SessionStore store) =>
        !System.Net.IPAddress.IsLoopback(ctx.Connection.RemoteIpAddress!) || store.For(ctx.User).Jellyfin is not { } a ? Results.NotFound() : Results.Text(a.Token)).RequireAuthorization();
    // the signed-in user's library as JSON (title, artist, album), to compare another folder against it
    app.MapGet("/debug/library", (HttpContext ctx, SessionStore store) => !System.Net.IPAddress.IsLoopback(ctx.Connection.RemoteIpAddress!) ? Results.NotFound() :
        Results.Json(store.For(ctx.User).Library.Songs.Select(t => new { t = t.Title, a = t.Artist, al = t.Album, p = t.Path }))).RequireAuthorization();
    app.MapMethods("/debug/jf", ["GET", "POST", "DELETE"], async (HttpContext ctx, string path, SessionStore store, JellyfinClient jf) =>
    {
        if (!System.Net.IPAddress.IsLoopback(ctx.Connection.RemoteIpAddress!)) return Results.NotFound();
        var a = store.For(ctx.User).Jellyfin; if (a is null) return Results.NotFound();
        System.Text.Json.Nodes.JsonNode? body = null;
        if (ctx.Request.Method == "POST" && ctx.Request.ContentLength > 0) body = System.Text.Json.Nodes.JsonNode.Parse(await new StreamReader(ctx.Request.Body).ReadToEndAsync());
        try { var r = ctx.Request.Method == "POST" ? await jf.PostAsync(a, path, body) : ctx.Request.Method == "DELETE" ? await jf.DeleteAsync(a, path) : await jf.GetAsync(a, path); return Results.Text(r?.ToJsonString() ?? "(empty)", "application/json"); }
        catch (Exception e) { return Results.Text(e.Message, "text/plain", statusCode: 500); }
    }).RequireAuthorization();
}
// who and what is asking, for the admin dashboard (the address as the server sees it)
app.MapGet("/api/whoami", (HttpContext ctx) => Results.Json(new { ip = ctx.Connection.RemoteIpAddress?.MapToIPv4().ToString() ?? "", ua = ctx.Request.Headers.UserAgent.ToString() })).RequireAuthorization();
// what this server asks of Jellyfin, for the administrators: calls in the last minute by kind, so an overload can be traced next time
app.MapGet("/api/admin/load", (HttpContext ctx, SessionStore store, JellyfinClient jf, PlaybackActivity act, FormatProbeService probe, FormatIndex idx, IConfiguration conf, JellyfinGate gate, CacheService cache, RateLimits limits, ClientRegistry pages) =>
    !AdminAccess.Is(store.For(ctx.User), conf) ? Results.StatusCode(403)
    : Results.Json(new { jellyfinCallsLastMinute = jf.Stats.LastMinute(), jellyfinCallsSinceStart = jf.Stats.Totals(), openStreams = act.OpenStreams, busy = act.Busy, probePending = probe.Pending, indexed = idx.Count, backingOff = idx.MissCount, unread = FormatProbeService.Unread(store.For(ctx.User), idx), desktopShell = ChartsService.InDesktopShell, gate = gate.Metrics(), cache = cache.Report(),
        pagesOpen = pages.Open.Count, pagesHeld = pages.All.Count,   // (held: open ones, and ones whose line was lost, kept a while in case they come back)
        rateLimitKeys = limits.KeyCounts() })).RequireAuthorization();   // (addresses and accounts each limit is counting right now: bounded, see RateLimits)
LibraryFixesApi.Map(app);   // version names, album fixes and hidden copies for the phone
app.MapGet("/healthz", () => Results.Ok("ok")).RateLimited("public");
// for a website update on this machine only (4r1): does a guest listen right now? Nothing that came through the proxy gets an answer.
app.MapGet("/healthz/guests", (HttpContext ctx, PlaybackActivity act) =>
    ctx.Connection.RemoteIpAddress is { } ip && System.Net.IPAddress.IsLoopback(ip) && !ctx.Request.Headers.Keys.Any(k => k.StartsWith("X-Forwarded", StringComparison.OrdinalIgnoreCase) || k.StartsWith("X-Original", StringComparison.OrdinalIgnoreCase) || k.StartsWith("Tailscale", StringComparison.OrdinalIgnoreCase))
        ? Results.Text(act.GuestListening ? "listening" : "none") : Results.NotFound());
// for the watcher on another machine (squad/watch, 4i9): a real small write, at most one per ten seconds, and only a word and a time as the answer
app.MapGet("/healthz/disk", async (DiskHealth disk) => { var a = await disk.AskAsync(); return Results.Json(new { state = a.State, ms = a.Ms }, statusCode: a.Fine ? 200 : 503); }).RateLimited("public");
// the same for what people hear and keep: "radio" when stations drop again and again, "playlists" when some are gone that nobody deleted (4m7)
app.MapGet("/healthz/heard", (HeardHealth heard) => { var s = heard.State; return Results.Json(new { state = s }, statusCode: s == "ok" ? 200 : 503); }).RateLimited("public");
{ var heard = app.Services.GetRequiredService<HeardHealth>(); UserSession.ListsHeld = heard.Held; app.Services.GetRequiredService<RadioService>().Health = heard; }
// the likes and hearts of an account as they were before the two met for the first time (4u8)
UserSession.HeartsBackup = (s, was) =>
{
    var dir = Path.Combine(app.Services.GetRequiredService<DataPaths>().Root, "backups"); Directory.CreateDirectory(dir);
    File.WriteAllText(Path.Combine(dir, $"likes-{string.Concat(s.DisplayName.Select(c => char.IsLetterOrDigit(c) ? c : '_'))}-{DateTime.UtcNow:yyyyMMdd-HHmmss-fff}.json"), was.ToJsonString());
};
// a self-hosted music server has no place in search results (every answer also says X-Robots-Tag: noindex)
app.MapGet("/robots.txt", () => Results.Text(SecurityHeaders.RobotsTxt, "text/plain; charset=utf-8")).RateLimited("public");
app.MapGet("/licenses", () => Results.Text(AppInfo.Licenses(), "text/plain; charset=utf-8")).RateLimited("public");
app.MapGet("/licenses/{name}", (string name) => AppInfo.LicenseText(name) is { } t ? Results.Text(t, "text/plain; charset=utf-8") : Results.NotFound()).RateLimited("public");
app.MapGet("/privacy", () => Results.Text(AppInfo.Privacy(), "text/plain; charset=utf-8")).RateLimited("public");
app.Lifetime.ApplicationStarted.Register(() => { var a = app.Services.GetRequiredService<ActivityLog>(); a.Add("server", "", "FLACie started"); _ = app.Services.GetRequiredService<Notifier>().NotifyAsync("started", "Server started", "FLACie is up again.", 2, "rocket"); });
{ var slog = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Speed"); FLACie.Core.SlskdClient.Timing = m => slog.LogInformation("Speed: {What}", m); }
// what people waited for Jellyfin, every 5 minutes (9 Dec, "everything is slow"): the gate's limit and each priority's waits for a slot
app.Lifetime.ApplicationStarted.Register(() => _ = Task.Run(async () =>
{
    var gate = app.Services.GetRequiredService<JellyfinGate>(); var log = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Speed");
    using var every = new PeriodicTimer(TimeSpan.FromMinutes(5));
    while (await every.WaitForNextTickAsync()) if (gate.Waits.Report() is { Length: > 0 } r) log.LogInformation("Speed: Jellyfin gate limit {Limit}; waits {Waits}", gate.Limit, r);
}));
app.MapRazorComponents<App>().AddInteractiveServerRenderMode().AddAdditionalAssemblies(typeof(FLACie.Server.Components.Pages.Ipod).Assembly, typeof(FLACie.Server.Components.Pages.Home).Assembly);   // the Retro page lives in FLACie.Retro, the library pages in FLACie.App
app.Run();

/// <summary>The largest request body the server reads, unless an endpoint raises its own (the playlist import).</summary>
static class MaxBody { public const long Bytes = 2L << 20; }
