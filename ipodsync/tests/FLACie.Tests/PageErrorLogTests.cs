using Xunit;
using FLACie.Server;
using Microsoft.Extensions.Logging;

namespace FLACie.Tests;

/// <summary>An error that ends a page's live connection leaves the sound playing and every button dead (owner, 17 Dec, 2b0). What it was is kept in
/// the data folder: the container's own log goes with every deploy, and with it went the cause of the first one.</summary>
public class PageErrorLogTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-pageerr").FullName;
    public void Dispose() => Directory.Delete(dir, true);
    string FileName => Path.Combine(dir, "page-errors.log");
    static Exception Thrown() { try { throw new InvalidOperationException("two rows with one key"); } catch (Exception e) { return e; } }

    [Fact]
    public void A_page_that_died_leaves_its_error_and_where_it_was_thrown()
    {
        using var p = new PageErrorLog(FileName);
        p.CreateLogger("Microsoft.AspNetCore.Components.Server.Circuits.CircuitHost").LogError(Thrown(), "Unhandled exception in circuit");
        var s = File.ReadAllText(FileName);
        Assert.Contains("two rows with one key", s);
        Assert.Contains(nameof(Thrown), s);
    }

    [Fact]
    public void Only_errors_of_pages_are_kept()
    {
        using var p = new PageErrorLog(FileName);
        p.CreateLogger("Microsoft.AspNetCore.Components.Server.Circuits.CircuitHost").LogWarning("slow");
        p.CreateLogger("FLACie.Server.UpgradeWorker").LogError(Thrown(), "a search failed");
        Assert.False(File.Exists(FileName));
    }

    [Fact]
    public void The_file_starts_again_when_it_is_big_and_the_old_one_is_kept()
    {
        File.WriteAllText(FileName, new string('x', (int)PageErrorLog.MaxBytes + 1));
        using var p = new PageErrorLog(FileName);
        p.CreateLogger("Microsoft.AspNetCore.Components.Web.Renderer").LogError(Thrown(), "render");
        Assert.True(new FileInfo(FileName).Length < 20_000);
        Assert.True(File.Exists(FileName + ".old"));
    }

    [Fact]
    public void A_file_that_cannot_be_written_never_throws_into_the_page()
    {
        using var p = new PageErrorLog(dir);   // a folder, not a file
        p.CreateLogger("Microsoft.AspNetCore.Components.Web.Renderer").LogError(Thrown(), "render");
    }
}
