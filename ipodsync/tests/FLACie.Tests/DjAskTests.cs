using FLACie.Core;
using FLACie.Server;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>"Talk to the DJ": the quick rules, the text model behind them, and the answers carried out on a fake player.</summary>
public class DjAskTests
{
    sealed class AskUser : IDjAskUser
    {
        public string Account { get; set; } = "ash";
        public bool Ready { get; set; } = true;
        public List<Track> Library = [];
        public List<Playlist> Lists = [];
        public IReadOnlyList<Track> Songs => Library;
        public IReadOnlyList<Playlist> Playlists => Lists;
        public List<Track> Favs = [];
        public List<Track> Top = [];
        public HashSet<string> HeardPaths = [];
        public List<Track> Picks = [];
        public Dictionary<string, Vibe> Vibes = [];
        public List<(string, int)> Ratings = [];
        public List<string> Requests = [];
        public AlexaRequested? NextRequest = new("Akon", "Smack That");
        public Track? Find(string path) => Library.FirstOrDefault(t => t.Path == path);
        public Track? FindSong(string artist, string title) => Library.FirstOrDefault(s => Matching.MatchKey(s) == Matching.MatchKey(title, artist));
        public IReadOnlyList<Track> Favourites => Favs;
        public IReadOnlyList<Track> MostPlayed(int take) => Top.Take(take).ToList();
        public bool Heard(Track t) => HeardPaths.Contains(t.Path);
        public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n) => Picks.Take(n).ToList();
        public Vibe? VibeOf(Track t) => Vibes.GetValueOrDefault(t.Path);
        public Task RateAsync(Track t, int stars) { Ratings.Add((t.Title, stars)); return Task.CompletedTask; }
        public Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct) { Requests.Add(words); return Task.FromResult(NextRequest); }
        public List<ListenEvent> Log = [];
        public IReadOnlyList<ListenEvent> Listens => Log;
    }

    sealed class FakeModel(Func<string, CancellationToken, Task<string?>> answer) : IDjAskModel
    {
        public int Calls;
        public Task<string?> AskAsync(string system, string user, CancellationToken ct) { Calls++; return answer(user, ct); }
    }

    sealed class FakePlayer : IDjAskPlayer
    {
        public List<string> Log = [];
        public IReadOnlyList<string> Queue = [];
        public double Volume = 0.5; public bool? Dj;
        public Task PlayAsync(IReadOnlyList<string> paths, string title, bool shuffle) { Queue = paths; Log.Add($"play {title}"); return Task.CompletedTask; }
        public Task UpNextAsync(IReadOnlyList<string> paths, bool replace) { Log.Add($"upnext {paths.Count} {replace}"); return Task.CompletedTask; }
        public Task NextAsync() { Log.Add("next"); return Task.CompletedTask; }
        public Task PauseAsync() { Log.Add("pause"); return Task.CompletedTask; }
        public Task ResumeAsync() { Log.Add("resume"); return Task.CompletedTask; }
        public Task NudgeVolumeAsync(double delta) { Volume = Math.Clamp(Volume + delta, 0, 1); return Task.CompletedTask; }
        public Task SetDjAsync(bool on) { Dj = on; return Task.CompletedTask; }
    }

    static Track T(string title, string artist, string genre = "", string album = "A") =>
        new($"/p/{artist}/{title}", title, artist, album, artist, 1, 1, 200000, 2006, null, 1, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"), Genre: genre);

    static AskUser Standard()
    {
        var u = new AskUser();
        u.Library.AddRange([T("Smack That", "Akon", "Hip-Hop", "Konvicted"), T("Lonely", "Akon", "Hip-Hop", "Trouble"), T("Creep", "Radiohead", "Alternative", "Pablo Honey"),
            T("Karma Police", "Radiohead", "Alternative", "OK Computer"), T("Weightless", "Marconi Union", "Ambient"), T("Teardrop", "Massive Attack", "Trip Hop"),
            T("One More Time", "Daft Punk", "House"), T("Levels", "Avicii", "EDM"), T("So What", "Miles Davis", "Jazz")]);
        u.Lists.Add(new("pl-pop", "Pop", 1, null, [new(u.Library[0].Path, "Smack That", "Akon"), new(u.Library[6].Path, "One More Time", "Daft Punk")]));
        u.Lists.Add(new("pl-run", "Running", 1, null, [new(u.Library[7].Path, "Levels", "Avicii")]));
        return u;
    }

    // ---- "Never pick this song" (3v1) ----

    [Theory]
    [InlineData("shuffle my library")]
    [InlineData("play something i haven't heard")]
    [InlineData("play some hip hop")]
    [InlineData("play some 2000s music")]
    [InlineData("play my most played")]
    public async Task What_the_DJ_chooses_leaves_out_a_song_never_to_be_picked(string said)
    {
        var u = Standard(); u.Top = [.. u.Library]; u.Picks = [.. u.Library];
        var no = u.Library[0]; var e = new DjAskEngine(null);
        var before = await e.AnswerAsync(u, said, null, []);
        Assert.Contains(no.Path, before.Paths!);
        u.Log = [new("x", ListenKind.ThumbDown, 1000, no.Path, no.Title, no.Artist)];
        var after = await e.AnswerAsync(u, said, null, []);
        Assert.NotEmpty(after.Paths!); Assert.DoesNotContain(no.Path, after.Paths!);
        // asked for by name it still plays
        Assert.Contains(no.Path, (await e.AnswerAsync(u, "play smack that", null, [])).Paths!);
    }

    [Theory]
    [InlineData("Hip-Hop", "hip hop", true)]
    [InlineData("Contemporary R&B", "rnb", true)]
    [InlineData("Drum & Bass", "drum and bass", true)]
    [InlineData("Lo-Fi", "lofi", true)]
    [InlineData("House", "hip hop", false)]
    public void A_genre_is_found_as_it_is_said(string tag, string said, bool yes) => Assert.Equal(yes, GenreParts.Says(tag, said));

    // ---- the quick rules ----

    [Theory]
    [InlineData("play Smack That", AskIntent.Play, "smack that")]
    [InlineData("Play Smack That by Akon", AskIntent.Play, "smack that by akon")]
    [InlineData("hey DJ, play Radiohead please", AskIntent.Play, "radiohead")]
    [InlineData("put on OK Computer", AskIntent.Play, "ok computer")]
    [InlineData("play my pop playlist", AskIntent.Playlist, "pop")]
    [InlineData("play the running playlist", AskIntent.Playlist, "running")]
    [InlineData("play playlist called road trip", AskIntent.Playlist, "road trip")]
    [InlineData("play my favourites", AskIntent.Favourites, null)]
    [InlineData("Play my favorites", AskIntent.Favourites, null)]
    [InlineData("play my favs", AskIntent.Favourites, null)]
    // owner, 15 Dec: "…": as heard on the web (a full stop, "please",
    // the singular, "…")
    [InlineData("Play my favourites.", AskIntent.Favourites, null)]
    [InlineData("play my favourite", AskIntent.Favourites, null)]
    [InlineData("play my favourites please", AskIntent.Favourites, null)]
    [InlineData("can you play my favourites", AskIntent.Favourites, null)]
    [InlineData("put my favourites on", AskIntent.Favourites, null)]
    [InlineData("shuffle my faves", AskIntent.Favourites, null)]
    [InlineData("play songs i love", AskIntent.Loved, null)]
    [InlineData("play my liked songs", AskIntent.Favourites, null)]
    [InlineData("play my most played", AskIntent.MostPlayed, null)]
    [InlineData("play my frequently played songs", AskIntent.MostPlayed, null)]
    [InlineData("frequently played", AskIntent.MostPlayed, null)]
    [InlineData("play something I haven't heard", AskIntent.Unheard, null)]
    [InlineData("play something I've never heard before", AskIntent.Unheard, null)]
    [InlineData("shuffle my library", AskIntent.ShuffleLibrary, null)]
    [InlineData("shuffle everything", AskIntent.ShuffleLibrary, null)]
    [InlineData("next", AskIntent.Next, null)]
    [InlineData("Skip.", AskIntent.Next, null)]
    [InlineData("skip this song", AskIntent.Next, null)]
    [InlineData("next song please", AskIntent.Next, null)]
    [InlineData("pause", AskIntent.Pause, null)]
    [InlineData("stop the music", AskIntent.Pause, null)]
    [InlineData("resume", AskIntent.Resume, null)]
    [InlineData("play", AskIntent.Resume, null)]
    [InlineData("carry on", AskIntent.Resume, null)]
    [InlineData("turn it up", AskIntent.VolumeUp, null)]
    [InlineData("louder", AskIntent.VolumeUp, null)]
    [InlineData("turn the volume up", AskIntent.VolumeUp, null)]
    [InlineData("turn it down", AskIntent.VolumeDown, null)]
    [InlineData("quieter please", AskIntent.VolumeDown, null)]
    [InlineData("what's this song?", AskIntent.WhatsThis, null)]
    [InlineData("What’s playing", AskIntent.WhatsThis, null)]
    [InlineData("what song is this", AskIntent.WhatsThis, null)]
    [InlineData("who sings this?", AskIntent.WhoSings, null)]
    [InlineData("who is this", AskIntent.WhoSings, null)]
    [InlineData("more like this", AskIntent.MoreLike, null)]
    [InlineData("play more like this", AskIntent.MoreLike, null)]
    [InlineData("less like this", AskIntent.LessLike, null)]
    [InlineData("play something different", AskIntent.LessLike, null)]
    [InlineData("thumbs down", AskIntent.ThumbsDown, null)]
    [InlineData("I don't like this", AskIntent.ThumbsDown, null)]
    [InlineData("DJ on", AskIntent.DjOn, null)]
    [InlineData("turn on the DJ", AskIntent.DjOn, null)]
    [InlineData("DJ off", AskIntent.DjOff, null)]
    [InlineData("turn the DJ off", AskIntent.DjOff, null)]
    [InlineData("stop talking", AskIntent.DjOff, null)]
    [InlineData("play something chill", AskIntent.Mood, "chill")]
    [InlineData("play some jazz", AskIntent.Mood, "jazz")]
    [InlineData("something upbeat for the gym", AskIntent.Mood, "upbeat for the gym")]
    [InlineData("play jazz", AskIntent.Mood, "jazz")]
    [InlineData("play upbeat music", AskIntent.Mood, "upbeat music")]
    public void TheRulesKnowEachPhrase(string said, AskIntent intent, string? what)
    {
        var p = DjAskRules.Parse(said);
        Assert.NotNull(p);
        Assert.Equal(intent, p!.Intent);
        Assert.Equal(what, p.What);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("what's the weather like")]
    [InlineData("skipping rope")]
    [InlineData("next week")]
    [InlineData("pause for thought")]
    [InlineData("who won the football")]
    [InlineData("play something")]
    [InlineData("play something good")]
    [InlineData("a playlist")]
    [InlineData("turn it upside down")]
    public void NearMissesAreLeftToTheModel(string said) => Assert.Null(DjAskRules.Parse(said));

    // owner, 2 Nov (car mic): "…" and "…" both got "sorry"; the phone's speech recognition writes swear words as "b****"
    [Theory]
    [InlineData("play smack my b**** up", "smack my bitch up")]
    [InlineData("play Smack My B**** Up by the prodigy", "smack my bitch up by the prodigy")]
    [InlineData("play f*** the pain away", "fuck the pain away")]
    [InlineData("play no s***", "no shit")]
    public void ACensoredTitleIsHeardAsSung(string said, string what)
    {
        var p = DjAskRules.Parse(DjAskRules.Uncensor(said))!;
        Assert.Equal(AskIntent.Play, p.Intent); Assert.Equal(what, p.What);
    }
    [Fact] public void UncensorLeavesOrdinaryWordsAlone() => Assert.Equal("play 5 star hotel", DjAskRules.Uncensor("play 5 star hotel"));

    [Theory]
    [InlineData("play some prodigy", "prodigy")]
    [InlineData("can you play some prodigy", "prodigy")]
    [InlineData("put on a bit of the prodigy", "the prodigy")]
    [InlineData("play some prodigy and play smack my b**** up", "prodigy")]
    [InlineData("play some prodigy and then play firestarter", "prodigy")]
    public void SomeOfAnArtistIsAPlayAndTheFirstOfTwoAsksIsDone(string said, string what)
    {
        var p = DjAskRules.Parse(DjAskRules.Uncensor(said))!;
        Assert.Equal(AskIntent.Play, p.Intent); Assert.Equal(what, p.What);
    }
    [Theory]
    [InlineData("play some jazz")]
    [InlineData("play something chill")]
    public void SomeOfAGenreOrMoodIsStillAMood(string said) => Assert.Equal(AskIntent.Mood, DjAskRules.Parse(said)!.Intent);

    [Fact] public void ThumbsDownIsNotAPlay() => Assert.Equal(AskIntent.ThumbsDown, DjAskRules.Parse("dislike this")!.Intent);
    [Fact] public void ASongCalledPlaylistIsStillAPlaylistAsk() => Assert.Equal(AskIntent.Play, DjAskRules.Parse("play next to me")!.Intent);

    // ---- the text model behind the rules ----

    [Fact] public async Task AValidModelAnswerIsUsed()
    {
        var u = Standard();
        var model = new FakeModel((_, _) => Task.FromResult<string?>("Sure! {\"action\": \"playlist\", \"query\": \"pop\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(u, "I fancy that pop list of mine", null, []);
        Assert.Equal(1, model.Calls);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal("Here's your Pop playlist.", a.Say);
        Assert.Equal(2, a.Paths!.Count);
    }

    [Fact] public async Task PastTheAccountsAskLimitTheModelIsLeftOutAndTheQuickRulesAnswer()
    {
        // talking to the DJ twenty times a minute is far past anyone's use; past it the text model (a paid call) is not asked, as when it is not set up
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"action\": \"playlist\", \"query\": \"pop\"}"));
        var e = new DjAskEngine(model) { Limits = new RateLimits(n => n == "FLACIE_RATE_DJ_ASK" ? "2" : null) };
        var u = Standard();
        for (var i = 0; i < 2; i++) await e.AnswerAsync(u, "I fancy that pop list of mine", null, []);
        Assert.Equal(2, model.Calls);
        await e.AnswerAsync(u, "I fancy that pop list of mine", null, []);
        Assert.Equal(2, model.Calls);
        Assert.Equal(DjAskDo.Next, (await e.AnswerAsync(u, "next", null, [])).Do);   // a plain control still works
        var other = Standard(); other.Account = "kim";
        await e.AnswerAsync(other, "I fancy that pop list of mine", null, []);
        Assert.Equal(3, model.Calls);   // another account is not held up
    }

    [Fact] public async Task TheModelIsNotAskedWhenARuleFits()
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"action\":\"pause\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(Standard(), "next", null, []);
        Assert.Equal(0, model.Calls); Assert.Equal(DjAskDo.Next, a.Do);
    }

    [Fact] public async Task AMoodFromTheModelGoesToTheEnginesPicks()
    {
        var u = Standard();
        u.Picks = [u.Library[7], u.Library[0], u.Library[4]];   // Levels (EDM), Smack That (hip-hop), Weightless (ambient)
        u.Vibes[u.Library[7].Path] = new(0.8, 0.8, 128, 0.9); u.Vibes[u.Library[4].Path] = new(0.1, 0.2, 0, 0.1);
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"action\":\"mood\",\"query\":\"upbeat gym\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(u, "get me pumped for my run", null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal(u.Library[7].Path, a.Paths![0]);   // the engine's pick that fits comes first
        Assert.DoesNotContain(u.Library[4].Path, a.Paths);   // a quiet ambient song never
    }

    [Theory]
    [InlineData("not json at all")]
    [InlineData("{\"action\": \"launch_rocket\"}")]
    [InlineData("{\"action\": \"play\"}")]
    [InlineData("{\"action\": \"play\", \"query\": \"\"}")]
    [InlineData("{\"action\": 5}")]
    [InlineData("{\"action\": \"unknown\"}")]
    [InlineData("")]
    public async Task AnInvalidModelAnswerIsSorry(string answer)
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>(answer));
        var a = await new DjAskEngine(model).AnswerAsync(Standard(), "flibble the wobble", null, []);
        Assert.Equal(DjAskDo.None, a.Do);
        Assert.Equal(answer.Contains("unknown") ? DjAskDo.None : DjAskDo.None, a.Do);
        if (!answer.Contains("unknown")) Assert.Equal(DjAskEngine.DidntCatch, a.Say);
    }

    [Fact] public async Task ASlowModelIsSorryInTime()
    {
        var model = new FakeModel(async (_, ct) => { await Task.Delay(TimeSpan.FromSeconds(30), ct); return "{\"action\":\"next\"}"; });
        // "do the thing ..." reads as a question ("do ..."), so both limits are short: the question one is 4 s, which left this 5 s check no room
        var e = new DjAskEngine(model) { AiTimeout = TimeSpan.FromMilliseconds(100), QuestionTimeout = TimeSpan.FromMilliseconds(100) };
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var a = await e.AnswerAsync(Standard(), "do the thing with the music", null, []);
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(5));
        Assert.Equal(DjAskEngine.DidntCatch, a.Say);
    }

    [Fact] public async Task AModelThatIgnoresCancellationIsStillLeftBehind()
    {
        var never = new TaskCompletionSource<string?>();
        var e = new DjAskEngine(new FakeModel((_, _) => never.Task)) { AiTimeout = TimeSpan.FromMilliseconds(100) };
        Assert.Equal(DjAskEngine.DidntCatch, (await e.AnswerAsync(Standard(), "hmm hmm", null, [])).Say);
    }

    // owner, 31 Oct: "thanks", "bye", "that's all" end a conversation with a quick fixed "Anytime." (made ahead in the voice, so it is instant)
    [Theory]
    [InlineData("thanks")] [InlineData("Thank you")] [InlineData("cheers")] [InlineData("bye")] [InlineData("that's all")] [InlineData("never mind")] [InlineData("nothing")]
    public async Task A_goodbye_is_answered_anytime_without_asking_the_model(string said)
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"say\":\"should not be asked\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(Standard(), said, null, []);
        Assert.Equal("Anytime.", a.Say); Assert.Equal(DjAskDo.None, a.Do); Assert.Equal("Goodbye", a.Intent); Assert.Equal(0, model.Calls);
    }

    [Fact] public void Anytime_is_made_ahead_in_the_voice() => Assert.Contains("Anytime.", DjAskEngine.FixedReplies);

    [Fact] public async Task NoModelIsSorry() => Assert.Equal(DjAskEngine.DidntCatch, (await new DjAskEngine().AnswerAsync(Standard(), "the weather", null, [])).Say);

    [Fact] public void TheModelsDefaultTimeoutIsTwoAndAHalfSeconds() => Assert.Equal(TimeSpan.FromSeconds(2.5), DjAskAi.Timeout);

    // ---- answers, not just commands ----

    static AskUser WithProdigy() { var u = Standard(); u.Library.Add(T("Breathe", "The Prodigy", "Electronic", "The Fat of the Land")); return u; }

    [Fact] public async Task AQuestionIsAnsweredFromWhatFlacieHolds()
    {
        var u = WithProdigy(); string? prompt = null;
        var model = new FakeModel((p, _) => { prompt = p; return Task.FromResult<string?>("{\"answer\": \"**The Prodigy** are an electronic act. You've got one of theirs, Breathe.\"}"); });
        var a = await new DjAskEngine(model).AnswerAsync(u, "who are the prodigy?", u.Library[2].Path, []);
        Assert.Equal(DjAskDo.None, a.Do); Assert.Equal("Answer", a.Intent);
        Assert.Equal("The Prodigy are an electronic act. You've got one of theirs, Breathe.", a.Say);
        Assert.Contains("In their library by The Prodigy: 1 songs, albums: The Fat of the Land", prompt);
        Assert.Contains("Playing now: Creep by Radiohead, from the album Pablo Honey, 2006", prompt);
    }

    [Theory]
    [InlineData("{\"answer\": \"See https://example.com for more.\"}")]
    [InlineData("{\"answer\": \"\"}")]
    [InlineData("{\"answer\": \"one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven twenty-eight twenty-nine thirty thirty-one thirty-two thirty-three thirty-four thirty-five thirty-six thirty-seven thirty-eight thirty-nine forty forty-one\"}")]
    public async Task AnUnfitAnswerIsSorry(string reply)
    {
        var a = await new DjAskEngine(new FakeModel((_, _) => Task.FromResult<string?>(reply))).AnswerAsync(Standard(), "where are this band from?", null, []);
        Assert.Equal(DjAskEngine.DidntCatch, a.Say);
    }

    [Fact] public void ALongAnswerKeepsWholeSentencesUnderTheCap()
    {
        var s = DjAskAi.CleanAnswer("Short one. " + string.Join(' ', Enumerable.Repeat("word", 39)) + ".");
        Assert.Equal("Short one.", s);
    }

    [Fact] public async Task AQuestionGetsLongerThanACommand()
    {
        var model = new FakeModel(async (_, ct) => { await Task.Delay(400, ct); return "{\"answer\": \"Not sure, to be honest.\"}"; });
        var e = new DjAskEngine(model) { AiTimeout = TimeSpan.FromMilliseconds(100), QuestionTimeout = TimeSpan.FromSeconds(3) };
        Assert.Equal("Not sure, to be honest.", (await e.AnswerAsync(Standard(), "where are this band from?", null, [])).Say);
        Assert.Equal(DjAskEngine.DidntCatch, (await e.AnswerAsync(Standard(), "sort the music thing out", null, [])).Say);
        Assert.Equal(TimeSpan.FromSeconds(4), DjAskAi.QuestionTimeout);
    }

    [Fact] public async Task AFollowUpPlaysMoreFromThem()
    {
        var u = WithProdigy();
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"answer\": \"An electronic act from Essex, I believe.\"}"));
        var e = new DjAskEngine(model);
        await e.AnswerAsync(u, "who are the prodigy?", null, []);
        var a = await e.AnswerAsync(u, "play more from them", null, []);
        Assert.Equal(1, model.Calls);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.All(a.Paths!, p => Assert.Contains("The Prodigy", p));
        // and the next question to the model carries the conversation
        string? prompt = null;
        var e2 = new DjAskEngine(new FakeModel((p, _) => { prompt = p; return Task.FromResult<string?>("{\"answer\": \"Not sure.\"}"); }), e.Contexts);
        await e2.AnswerAsync(u, "what else have they done?", null, []);
        Assert.Contains("The listener said: who are the prodigy?", prompt);
        Assert.Contains("Talking about: The Prodigy", prompt);
    }

    [Fact] public async Task AFollowUpIsKeptPerAccount()
    {
        var e = new DjAskEngine(new FakeModel((_, _) => Task.FromResult<string?>("{\"answer\": \"Not sure.\"}")));
        await e.AnswerAsync(WithProdigy(), "who are the prodigy?", null, []);
        var sam = WithProdigy(); sam.Account = "sam"; sam.NextRequest = null;
        var a = await e.AnswerAsync(sam, "play more from them", null, []);
        Assert.NotEqual(DjAskDo.Play, a.Do);
    }

    [Fact] public async Task LikeThisButSlowerKeepsCalmerPicks()
    {
        var u = Standard(); var cur = u.Library[6];   // One More Time
        u.Picks = [u.Library[7], u.Library[4]];
        u.Vibes[cur.Path] = new(0.7, 0.7, 120, 0.8); u.Vibes[u.Library[7].Path] = new(0.9, 0.9, 128, 0.9); u.Vibes[u.Library[4].Path] = new(0.2, 0.2, 60, 0.1);
        var a = await new DjAskEngine(new FakeModel((_, _) => Task.FromResult<string?>("{\"action\":\"more_like\",\"query\":\"slower\"}"))).AnswerAsync(u, "something like this but slower", cur.Path, []);
        Assert.Equal(DjAskDo.UpNext, a.Do); Assert.Equal([u.Library[4].Path], a.Paths);
    }

    [Fact] public async Task WhyDidYouPickThisUsesTheEnginesReason()
    {
        var u = Standard(); string? prompt = null;
        var e = new DjAskEngine(new FakeModel((p, _) => { prompt = p; return Task.FromResult<string?>("{\"answer\": \"Because you play Akon.\"}"); }));
        e.Contexts.For("ash").Picked(u.Library[1].Path, "Because you play Akon");
        await e.AnswerAsync(u, "why did you pick this?", u.Library[1].Path, []);
        Assert.Contains("Why you picked it: Because you play Akon", prompt);
    }

    // ---- answers ----

    [Fact] public async Task ASongIsPlayedAndNamedInCharacter()
    {
        var a = await new DjAskEngine().AnswerAsync(Standard(), "play Smack That", null, []);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal("Smack That, by Akon.", a.Say);
        Assert.Equal("/p/Akon/Smack That", a.Paths![0]);
    }

    [Fact] public async Task WhatsThisAndWhoSingsNameTheSongPlaying()
    {
        var u = Standard(); var e = new DjAskEngine();
        Assert.Equal("This is Creep, by Radiohead.", (await e.AnswerAsync(u, "what's this song?", u.Library[2].Path, [])).Say);
        Assert.Equal("That's Radiohead.", (await e.AnswerAsync(u, "who sings this?", u.Library[2].Path, [])).Say);
        Assert.Equal("Nothing's playing right now.", (await e.AnswerAsync(u, "who sings this?", null, [])).Say);
    }

    [Fact] public async Task ThumbsDownRatesAndSkips()
    {
        var u = Standard();
        var a = await new DjAskEngine().AnswerAsync(u, "thumbs down", u.Library[2].Path, []);
        Assert.Equal(DjAskDo.Next, a.Do); Assert.Equal([("Creep", 1)], u.Ratings);
    }

    [Fact] public async Task MoreLikeThisQueuesTheEnginesPicks()
    {
        var u = Standard(); u.Picks = [u.Library[3], u.Library[2]];
        var a = await new DjAskEngine().AnswerAsync(u, "more like this", u.Library[2].Path, [u.Library[2].Path]);
        Assert.Equal(DjAskDo.UpNext, a.Do); Assert.True(a.Replace);
        Assert.Equal([u.Library[3].Path], a.Paths);   // never the song playing
    }

    [Fact] public async Task LessLikeThisMovesAwayFromTheArtist()
    {
        var u = Standard();
        var a = await new DjAskEngine().AnswerAsync(u, "less like this", u.Library[2].Path, []);
        Assert.Equal(DjAskDo.UpNext, a.Do);
        Assert.DoesNotContain(a.Paths!, p => p.Contains("Radiohead"));
    }

    [Fact] public async Task AMissingSongIsDownloadedAndWaitedFor()
    {
        var u = Standard(); u.NextRequest = new("Outkast", "Hey Ya!");
        var a = await new DjAskEngine().AnswerAsync(u, "play Hey Ya by Outkast", null, []);
        Assert.Equal(DjAskDo.None, a.Do);
        Assert.Equal("Can't find that one, getting it now.", a.Say);
        Assert.Equal(new DjAskWait("Outkast", "Hey Ya!"), a.Wait);
        Assert.Equal(["hey ya outkast"], u.Requests);
        Assert.Null(DjAskEngine.Landed(u, "Outkast", "Hey Ya!"));
        var landed = T("Hey Ya!", "Outkast"); u.Library.Add(landed);
        Assert.Equal(landed.Path, DjAskEngine.Landed(u, "Outkast", "Hey Ya!"));
    }

    [Fact] public async Task ASongNowhereToBeFoundIsSaidSo()
    {
        var u = Standard(); u.NextRequest = null;
        var a = await new DjAskEngine().AnswerAsync(u, "play zzzqqq blorp", null, []);
        Assert.Equal("Can't find that one anywhere, sorry.", a.Say); Assert.Null(a.Wait);
    }

    [Fact] public async Task FavouritesMostPlayedAndUnheard()
    {
        var u = Standard(); u.Favs = [u.Library[0], u.Library[2]]; u.Top = [u.Library[5]];
        foreach (var t in u.Library.Skip(1)) u.HeardPaths.Add(t.Path);
        var e = new DjAskEngine();
        var fav = await e.AnswerAsync(u, "play my hearted songs", null, []);
        Assert.Equal(DjAskDo.Play, fav.Do); Assert.Equal(2, fav.Paths!.Count); Assert.True(fav.Shuffle);
        var top = await e.AnswerAsync(u, "play my most played", null, []);
        Assert.Equal([u.Library[5].Path], top.Paths);
        var fresh = await e.AnswerAsync(u, "play something I haven't heard", null, []);
        Assert.Equal([u.Library[0].Path], fresh.Paths);
        var empty = await e.AnswerAsync(new AskUser(), "play my favourites", null, []);
        Assert.Equal(DjAskDo.None, empty.Do);
    }

    [Fact] public async Task AnUnknownPlaylistIsSaidSo()
    {
        var a = await new DjAskEngine().AnswerAsync(Standard(), "play my wedding playlist", null, []);
        Assert.Equal(DjAskDo.None, a.Do); Assert.Contains("wedding", a.Say);
    }

    [Fact] public async Task EachAccountOnlyReachesItsOwnLibrary()
    {
        var e = new DjAskEngine();
        var ash = Standard();
        var sam = new AskUser { Account = "sam" }; sam.Library.Add(T("Yellow", "Coldplay")); sam.Lists.Add(new("pl-sam", "Sleep", 1, null, [new(sam.Library[0].Path, "Yellow", "Coldplay")]));
        var mine = await e.AnswerAsync(ash, "play my pop playlist", null, []);
        var theirs = await e.AnswerAsync(sam, "play my pop playlist", null, []);
        Assert.Equal(DjAskDo.Play, mine.Do);
        Assert.Equal(DjAskDo.None, theirs.Do);
        var sleep = await e.AnswerAsync(ash, "play my sleep playlist", null, []);
        Assert.Equal(DjAskDo.None, sleep.Do);
        var samSleep = await e.AnswerAsync(sam, "play my sleep playlist", null, []);
        Assert.All(samSleep.Paths!, p => Assert.Contains("Coldplay", p));
    }

    // ---- carried out on a player ----

    [Fact] public async Task AnswersRunOnThePlayer()
    {
        var u = Standard(); u.Favs = [u.Library[0]]; u.Top = [u.Library[1]];
        var e = new DjAskEngine(); var p = new FakePlayer();
        async Task Say(string words) => await DjAskRunner.RunAsync(p, await e.AnswerAsync(u, words, u.Library[2].Path, []));
        await Say("play my pop playlist"); Assert.Equal("play Pop", p.Log[^1]); Assert.Equal(2, p.Queue.Count);
        await Say("play my favourites"); Assert.Equal("play Liked songs", p.Log[^1]);   // the Favourites list itself (owner, 5 Dec)
        await Say("play songs i love"); Assert.Equal("play Songs you love", p.Log[^1]);
        await Say("play my most played"); Assert.Equal("play Most played", p.Log[^1]); Assert.Equal([u.Library[1].Path], p.Queue);
        await Say("next"); Assert.Equal("next", p.Log[^1]);
        await Say("pause"); Assert.Equal("pause", p.Log[^1]);
        await Say("resume"); Assert.Equal("resume", p.Log[^1]);
        await Say("turn it up"); Assert.Equal(0.5 + DjAskRunner.VolumeStep, p.Volume, 3);
        await Say("turn it down"); await Say("turn it down"); Assert.Equal(0.5 - DjAskRunner.VolumeStep, p.Volume, 3);
        await Say("DJ off"); Assert.False(p.Dj);
        await Say("DJ on"); Assert.True(p.Dj);
        var count = p.Log.Count;
        u.NextRequest = new("Outkast", "Hey Ya!");
        await Say("play Hey Ya by Outkast");   // a download: nothing changes until it lands
        Assert.Equal(count, p.Log.Count);
    }

    [Fact] public void TheAnswerAsJsonCarriesWhatThePhoneNeeds()
    {
        var j = DjAskService.Json(new DjAskAnswer(DjAskDo.Play, "Here's your Pop playlist.", ["/a", "/b"], "Pop", Shuffle: true, Wait: null, Intent: "Playlist") { Clip = "/api/dj/clip/x.mp3" });
        Assert.Equal("play", (string?)j["do"]); Assert.Equal("/api/dj/clip/x.mp3", (string?)j["clip"]); Assert.Equal(2, j["paths"]!.AsArray().Count);
        Assert.True((bool?)j["shuffle"]);
        var w = DjAskService.Json(new DjAskAnswer(DjAskDo.None, "Can't find that one, getting it now.", Wait: new("Akon", "Smack That")));
        Assert.Equal("Akon", (string?)w["wait"]!["artist"]);
    }

    // ---- the brain (owner, 27 Oct): the model understands every request (only instant controls skip it), asks when it isn't sure, and
    // "my favs" means the songs they love (played through, played again, not skipped, hearted), not only the hearted ones ----

    static ListenEvent Heard(Track t, double heard, int n) => new($"e{n}{t.Path}", ListenKind.Play, 1_790_000_000_000L + n * 60_000L, t.Path, t.Title, t.Artist, heard, 200);

    [Fact] public async Task MyFavsGoesToTheModelAndPlaysWhatTheyLove()
    {
        var u = Standard(); u.Favs = [u.Library[4]];
        // Creep played through four times, never hearted; Levels skipped every time
        for (var i = 0; i < 4; i++) u.Log.Add(Heard(u.Library[2], 195, i));
        for (var i = 0; i < 4; i++) u.Log.Add(Heard(u.Library[7], 6, 10 + i));
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"action\": \"loved\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(u, "play my favs", null, []);
        Assert.Equal(1, model.Calls);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Contains(u.Library[2].Path, a.Paths!);      // loved by listening
        Assert.Contains(u.Library[4].Path, a.Paths!);      // hearted
        Assert.DoesNotContain(u.Library[7].Path, a.Paths!); // always skipped
        Assert.Equal(u.Library[2].Path, a.Paths![0]);       // the most loved first
    }

    [Fact] public async Task WhenUnsureTheModelAsksAQuestion()
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"ask\": \"Do you mean your hearted songs, or the ones you play most?\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(Standard(), "play my stuff", null, []);
        Assert.Equal(DjAskDo.None, a.Do);
        Assert.Equal("Do you mean your hearted songs, or the ones you play most?", a.Say);
        Assert.Equal("Clarify", a.Intent);
    }

    [Fact] public async Task ARequestByNameGoesToTheModelToo()
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>("{\"action\": \"play\", \"query\": \"karma police\"}"));
        var a = await new DjAskEngine(model).AnswerAsync(Standard(), "put on that radiohead one about the police", null, []);
        Assert.Equal(1, model.Calls);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal("Karma Police", Standard().Find(a.Paths![0])?.Title);
    }

    [Fact] public async Task WithoutAnAnswerFromTheModelTheRulesStillWork()
    {
        var model = new FakeModel((_, _) => Task.FromResult<string?>(null));
        var u = Standard(); u.Favs = [u.Library[0], u.Library[2]];
        var a = await new DjAskEngine(model).AnswerAsync(u, "play my hearted songs", null, []);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal(2, a.Paths!.Count);
        var b = await new DjAskEngine(model).AnswerAsync(u, "play Smack That", null, []);
        Assert.Equal(DjAskDo.Play, b.Do);
    }

    [Fact] public async Task TheModelSeesTheirPlaylistsAndTopArtists()
    {
        string? seen = null;
        var model = new FakeModel((user, _) => { seen = user; return Task.FromResult<string?>("{\"action\": \"unknown\"}"); });
        var u = Standard(); u.Top = [u.Library[2], u.Library[3], u.Library[0]];
        await new DjAskEngine(model).AnswerAsync(u, "something for the drive home", null, []);
        Assert.Contains("Their playlists: Pop, Running", seen);
        Assert.Contains("Their top artists: Radiohead, Akon", seen);
    }

    [Fact] public void ThePromptOffersLovedAndAQuestion()
    {
        Assert.Contains("loved", DjAskAi.System);
        Assert.Contains("\"ask\"", DjAskAi.System);
    }

    // ---- the owner's playlist asks (9 Dec): name before style, matched loosely; favourites first ----

    static AskUser Rally()
    {
        var u = new AskUser();
        Track Y(string title, string artist, int year) => T(title, artist) with { Year = year };
        u.Library.AddRange([Y("Take On Me", "a-ha", 1985), Y("Livin' On A Prayer", "Bon Jovi", 1986), Y("Wannabe", "Spice Girls", 1996),
            Y("Africa", "Toto", 1982), Y("Levels", "Avicii", 2011), Y("Billie Jean", "Michael Jackson", 1982)]);
        // the playlist: Take On Me, Livin' On A Prayer, Wannabe, Levels (2011!); Africa and Billie Jean are 80s songs NOT in it
        u.Lists.Add(new("pl-rally", "80s 90s rally music", 1, null, [.. new[] { 0, 1, 2, 4 }.Select(i => new PlaylistEntry(u.Library[i].Path, u.Library[i].Title, u.Library[i].Artist))]));
        u.Lists.Add(new("pl-pop", "Pop", 1, null, [new(u.Library[2].Path, "Wannabe", "Spice Girls")]));
        u.Favs.AddRange([u.Library[1], u.Library[4], u.Library[3]]);   // Prayer and Levels are in the playlist; Africa isn't
        return u;
    }

    [Theory]
    [InlineData("play my 80s 90s playlist")]
    [InlineData("play 80s 90s rally")]
    [InlineData("play my 80s 90s rally music")]
    public async Task A_playlist_is_found_by_most_of_its_name(string said)
    {
        var u = Rally();
        var a = await new DjAskEngine(null).AnswerAsync(u, said, null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal(4, a.Paths!.Count);
        Assert.Contains(u.Library[4].Path, a.Paths);   // Levels (2011) is in the playlist: it's the playlist, not the decades
    }

    [Fact]
    public async Task My_favs_from_a_playlist_are_the_favourites_in_it_not_the_decade()
    {
        var u = Rally();
        var a = await new DjAskEngine(null).AnswerAsync(u, "play my favs from 80s 90s playlist", null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal(new[] { u.Library[1].Path, u.Library[4].Path }.OrderBy(x => x), a.Paths!.OrderBy(x => x));
    }

    [Fact]
    public async Task A_playlist_starting_with_my_favs_plays_them_first_then_the_rest()
    {
        var u = Rally();
        var a = await new DjAskEngine(null).AnswerAsync(u, "play 80s 90s playlist starting with my favs", null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal(4, a.Paths!.Count);
        Assert.Equal(new[] { u.Library[1].Path, u.Library[4].Path }.OrderBy(x => x), a.Paths.Take(2).OrderBy(x => x));
    }

    // ---- layered asks (owner, 9 Dec): "…" ----

    [Theory]
    [InlineData("play africa then shuffle my 80s 90s playlist")]
    [InlineData("play africa and then later shuffle 80s 90s rally music")]
    [InlineData("play africa then later shuffle my rally music")]
    public async Task Play_one_song_then_shuffle_a_playlist_after_it(string said)
    {
        var u = Rally();
        var a = await new DjAskEngine(null).AnswerAsync(u, said, null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal([u.Library[3].Path], a.Steps![0].Paths!);                    // Africa now
        var after = Assert.Single(a.Steps, x => x.Do == DjAskDo.UpNext);
        // the whole playlist after it, every song once (no cap), shuffled
        Assert.Equal(new[] { 0, 1, 2, 4 }.Select(i => u.Library[i].Path).OrderBy(x => x), after.Paths!.OrderBy(x => x));
    }

    [Fact]
    public async Task With_no_playlist_by_that_name_it_is_the_decade()
    {
        var u = Rally();
        var a = await new DjAskEngine(null).AnswerAsync(u, "play my favs from the 80s", null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.DoesNotContain(u.Library[4].Path, a.Paths!);   // Levels is 2011
    }

    // ---- shuffle as an ask (9 Dec) ----

    [Theory]
    [InlineData("play songs i love and shuffle them")]
    [InlineData("shuffle songs i love")]
    [InlineData("shuffle songs from my 80s 90s rally music")]
    [InlineData("play 80s 90s rally and shuffle it")]
    public async Task Shuffle_asks_come_back_shuffled(string said)
    {
        var u = Rally(); u.Top.AddRange(u.Library);
        var a = await new DjAskEngine(null).AnswerAsync(u, said, null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.True(a.Shuffle, $"{said}: not shuffled");
    }

    [Theory]
    [InlineData("shuffle again")]
    [InlineData("shuffle them from the start")]
    [InlineData("i don't like this queue, shuffle again")]
    public async Task Shuffle_again_reshuffles_what_is_queued(string said)
    {
        var a = await new DjAskEngine(null).AnswerAsync(Rally(), said, null, []);
        Assert.Equal(DjAskDo.Reshuffle, a.Do);
        Assert.Equal(said.Contains("start"), a.Replace);   // only "from the start" begins again; "again" keeps the song playing
    }
}
