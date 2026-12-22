using System.Diagnostics;
using Xunit;

namespace FLACie.Tests;

/// <summary>docs/FEATURES.md must keep up with the code (owner, 21 Dec: every action found from the code): a new page, phone screen, background job or
/// server address has to be put in a feature in ipodsync/tools/inventory/features.mjs, and a feature whose code is gone has to go.</summary>
public class InventoryTests
{
    [Fact]
    public async Task Every_page_screen_job_and_address_is_in_the_feature_list()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !File.Exists(Path.Combine(d.FullName, "ipodsync", "tools", "inventory", "inventory.mjs"))) d = d.Parent;
        Assert.NotNull(d);
        using var p = Process.Start(new ProcessStartInfo("node", ["ipodsync/tools/inventory/inventory.mjs", "--check"])
        { WorkingDirectory = d!.FullName, RedirectStandardOutput = true, RedirectStandardError = true })!;
        var err = p.StandardError.ReadToEndAsync();
        var said = await p.StandardOutput.ReadToEndAsync();
        await p.WaitForExitAsync();
        Assert.True(p.ExitCode == 0, said + await err);
    }
}
