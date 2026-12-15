using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// security review, 15 Dec (queue 1p5 / 1q5): a signed-in user's own profile holds the download helpers' addresses, so anyone signed in could
// point them at any address and make the server fetch it. Now an admin's helper addresses are remembered, and anyone else's are used only
// when they are the same helpers (the owner's dad keeps his downloads); while no admin is known (a one-person setup) nothing changes.
public class HelperHostsTests
{
    static DownloadServices Svc(string mover, string slskd = "") => new(slskd, slskd.Length > 0 ? "k" : "", "downloads", mover, mover.Length > 0 ? "k" : "", "", "", "");

    [Fact]
    public void An_admins_helpers_are_kept_and_remembered()
    {
        var h = new HelperHosts(null);
        var s = h.Check(Svc("http://10.0.0.5:8091", "http://10.0.0.5:5030"), admin: true);
        Assert.Equal("http://10.0.0.5:8091", s.FileMoverUrl);
        Assert.True(h.Allows("http://10.0.0.5:8091/x"));
    }

    [Fact]
    public void Someone_else_with_the_same_helpers_keeps_them()
    {
        var h = new HelperHosts(null);
        h.Check(Svc("http://10.0.0.5:8091", "http://10.0.0.5:5030"), admin: true);
        var s = h.Check(Svc("http://10.0.0.5:8091/", "http://10.0.0.5:5030"), admin: false);
        Assert.True(s.SoulseekReady);
    }

    [Fact]
    public void Someone_else_pointing_a_helper_elsewhere_loses_that_helper()
    {
        var h = new HelperHosts(null);
        h.Check(Svc("http://10.0.0.5:8091"), admin: true);
        var s = h.Check(Svc("http://169.254.169.254:80", "http://10.0.0.5:5030"), admin: false);
        Assert.Equal("", s.FileMoverUrl);
        Assert.Equal("", s.SlskdUrl);
        Assert.False(s.Any);
    }

    [Fact]
    public void With_no_admin_known_yet_nothing_changes()
    {
        var h = new HelperHosts(null);
        Assert.Equal("http://x:1", h.Check(Svc("http://x:1"), admin: false).FileMoverUrl);
    }

    [Fact]
    public void The_remembered_helpers_survive_a_restart()
    {
        var f = Path.Combine(Path.GetTempPath(), "helper-hosts-" + Guid.NewGuid() + ".txt");
        try
        {
            new HelperHosts(f).Check(Svc("http://10.0.0.5:8091"), admin: true);
            Assert.Equal("", new HelperHosts(f).Check(Svc("http://evil:1"), admin: false).FileMoverUrl);
        }
        finally { File.Delete(f); }
    }
}
