using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

// 1w7: as near a station's live moment as the line allows, and never at the price of a stop
public class LiveCushionTests(ITestOutputHelper say)
{
    /// <summary>Listens [secs] to a station over a line that is held up at [gaps] (second, length), joining afresh every [each] seconds; all of a hold-up's sound comes at its end.
    /// [rule] null: always the whole cushion, as before. Gives the stops and how far behind the live moment the sound was, on average.</summary>
    static (int Stops, double Behind) Listen(LiveCushion? rule, double secs, double each, IReadOnlyList<(double At, double Secs)> gaps)
    {
        const double tick = 0.5; double hand = 0, behind = 0; int stops = 0, n = 0, g = 0; var dry = false; var join = true; double nextJoin = 0;
        for (double t = 0; t < secs; t += tick)
        {
            while (g < gaps.Count && t >= gaps[g].At + gaps[g].Secs) g++;
            var held = g < gaps.Count && t >= gaps[g].At; if (t >= nextJoin && !held) { join = true; nextJoin = t + each; }
            if (join) { hand = rule?.Keep ?? LiveCushion.Most; join = dry = false; rule?.Rest(); }
            // [hand] is what lies between the sound heard and the live moment; of it, what came since the hold-up began is not here yet
            var here = hand - (held ? t - gaps[g].At : 0);
            if (here <= 0) { if (!dry) { stops++; dry = true; rule?.HeldUp(); } hand += tick; } else dry = false;
            if (!held) rule?.Came(t);
            behind += hand; n++;
        }
        return (stops, behind / n);
    }
    static List<(double, double)> Gaps(int seed, double secs, double near, double far)
    {
        var dice = new Random(seed); var list = new List<(double, double)>();
        for (var t = near + dice.NextDouble() * (far - near); t < secs; t += near + dice.NextDouble() * (far - near)) list.Add((Math.Round(t * 2) / 2, 3 + dice.NextDouble() * 5));
        return list;
    }

    [Fact]
    public void A_weak_line_never_stops_more_often_than_before()
    {
        int before = 0, after = 0;
        for (var seed = 0; seed < 200; seed++)
        {
            var gaps = Gaps(seed, 4 * 3600, 20, 150); var was = Listen(null, 4 * 3600, 600, gaps); var now = Listen(new(), 4 * 3600, 600, gaps);
            Assert.True(now.Stops <= was.Stops, $"seed {seed}: {now.Stops} stops, {was.Stops} before"); before += was.Stops; after += now.Stops;
        }
        say.WriteLine($"gaps of 3 to 8 s every 20 to 150 s, 800 h: {before} stops before, {after} now"); Assert.Equal(0, after);
    }

    [Fact]
    public void A_calm_line_comes_nearer_within_half_an_hour_and_stays_there()
    {
        var was = Listen(null, 8 * 3600, 600, []); var rule = new LiveCushion(); var first = Listen(rule, 1800, 600, []); var then = Listen(rule, 8 * 3600, 600, []);
        say.WriteLine($"behind, calm: {was.Behind:0.0} s before, {first.Behind:0.0} s in the first half hour, {then.Behind:0.0} s after it");
        Assert.Equal(LiveCushion.Least, rule.Keep); Assert.Equal(LiveCushion.Least, then.Behind, 1); Assert.Equal((0, 0, 0), (was.Stops, first.Stops, then.Stops));
    }

    // what the smaller cushion can cost: a line that was calm for an hour and then goes bad. Nothing can know that before it happens
    [Fact]
    public void A_calm_line_that_goes_bad_costs_a_few_stops_and_no_more()
    {
        int most = 0, sum = 0;
        for (var seed = 0; seed < 200; seed++)
        {
            var rule = new LiveCushion(); Listen(rule, 3600, 600, []); var now = Listen(rule, 4 * 3600, 600, Gaps(seed, 4 * 3600, 20, 150));
            most = Math.Max(most, now.Stops); sum += now.Stops;
        }
        say.WriteLine($"calm for an hour, then 4 h of gaps of 3 to 8 s: {sum / 200.0:0.00} stops on average, {most} at the most"); Assert.InRange(most, 0, 3); Assert.InRange(sum / 200.0, 0, 2);
    }

    [Fact]
    public void A_hold_up_now_and_then_is_learned_from()
    {
        // 8 s every 40 minutes for two days, in the middle of listening: calm enough in between to try the smaller cushion again and again
        var gaps = Enumerable.Range(1, 71).Select(i => (i * 2400.0 + 300, 7.9)).ToList(); var now = Listen(new(), 48 * 3600, 600, gaps);
        say.WriteLine($"8 s every 40 min for two days: {now.Stops} stops, {now.Behind:0.0} s behind"); Assert.InRange(now.Stops, 0, 1);
    }

    [Fact]
    public void A_hold_up_puts_it_all_back_and_a_pause_or_a_sleep_does_not()
    {
        var c = new LiveCushion(); double t = 0; void Calm(double secs) { for (var to = t + secs; t < to; t += 0.5) c.Came(t); }
        Calm(3600); Assert.Equal(LiveCushion.Least, c.Keep);
        t += 30; c.Rest(); Calm(10); Assert.Equal(LiveCushion.Least, c.Keep);
        t += 600; Calm(10); Assert.Equal(LiveCushion.Least, c.Keep);
        t += 3.5; Calm(10); Assert.Equal(LiveCushion.Most, c.Keep);
        // a short one is soon forgiven; one of 6 s is allowed for (8 s kept) until two hours of calm take half a second off that
        Calm(3600); Assert.InRange(c.Keep, LiveCushion.Least, LiveCushion.Least + 0.6);
        t += 6; Calm(3600); Assert.InRange(c.Keep, 8, 8.6);
        Calm(3 * 3600); Assert.InRange(c.Keep, 7.5, 8.1);
        var back = LiveCushion.Decode(c.Encode()); Assert.Equal(c.Encode(), back.Encode());
        foreach (var bad in new[] { null, "", "x", "1 2", "5.5", "99 6", "NaN 6", "5.5 99" }) Assert.Equal(LiveCushion.Most, LiveCushion.Decode(bad).Keep);
    }

    [Theory]
    [InlineData(null, null, 16000, false, 10)]      // an older app, a browser nobody knows yet: as before
    [InlineData(5.5, null, 16000, false, 5.5)]      // the phone
    [InlineData(null, 5.5, 16000, false, 7.548)]    // a browser at 128 kbps: 2 s of it is a block it can't play yet
    [InlineData(null, 5.5, 40000, false, 6.3192)]   // at 320
    [InlineData(null, 5.5, 6000, false, 10)]        // at 48: a block is 5.5 s, nothing to win
    [InlineData(5.5, null, 16000, true, 10)]        // the station itself pauses
    [InlineData(0.0, null, 16000, false, 5.5)]
    [InlineData(double.NaN, null, 16000, false, 10)]
    [InlineData(500.0, null, 16000, false, 10)]
    public void What_one_join_keeps(double? phone, double? browser, double perSec, bool pauses, double secs) => Assert.Equal(secs, LiveCushion.For(phone, browser, perSec, pauses), 3);
}
