using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>The hub reads the project's own notes (owner, 16 Dec, queue 1r7).</summary>
public class HubPageTests
{
    [Fact] public void The_work_order_says_what_is_done_begun_and_to_do()
    {
        var w = HubPage.WorkOrder("""
            | # | Item | Watch for | Model | Size |
            |---|---|---|---|---|
            | 2 | Ad break: short name (3; 1t0) | **DONE with item 1, LIVE 15:10** | S | 1.5% (inside item 1's) |
            | 7 | Web motion (11; 1u1) | Look first **16 Dec: menus DONE; left: the mockup** | O | 5.5% |
            | 18 | Hub (1r7) + setup guide (1q2) | The owner asked for it FIRST | S | 3% |
            """);
        Assert.Equal([(2, "done"), (7, "part"), (18, "todo")], w.Select(x => (x.No, x.State)));
        Assert.Equal("Ad break: short name", w[0].Title);
        Assert.Equal(1.5, w[0].Size);
    }

    [Fact] public void An_ask_keeps_its_own_words_and_what_was_taken_from_them()
    {
        var q = HubPage.Queue("""
            ## Queue
            - [ ] **1v6** (owner, 16 Dec ~18:59): "is the hbu been buitl?". So: has the hub been built?
            - [~] **1q3 BUG+ASK** [LIVE] (owner, 15 Dec ~22:00 phone time): "Why no results". So: go straight in.
            - [x] **1u7** (owner, 16 Dec ~13:11): "A". So: [DECISION] A.
            - [?] **1p8** (owner, 15 Dec ~23:10): "save it". So: built, for you to check.
            """);
        Assert.Equal(["1v6", "1q3", "1u7", "1p8"], q.Select(x => x.Id));
        Assert.Equal(["open", "part", "done", "check"], q.Select(x => x.State));
        Assert.Equal("is the hbu been buitl?", q[0].Words);
        Assert.Equal("has the hub been built?", q[0].Meaning);
        Assert.Contains("16 Dec", q[0].When);
    }

    [Fact] public void Checks_and_workers_are_read_and_anything_else_is_left_out()
    {
        Assert.Equal(new HubPage.Check("1u7", "web", "Pull the chip", "It bounces."), Assert.Single(HubPage.Checks("# For the owner\n- [ ] **1u7** web | Pull the chip | It bounces.\n- [x] **old** web | Gone | x\r\n")));
        Assert.Equal(new HubPage.Worker("Account A", "Item 1", "web", "14:22"), Assert.Single(HubPage.Now("# Who is working\n\nAccount A | Item 1 | web | since 14:22\n")));
    }
}
