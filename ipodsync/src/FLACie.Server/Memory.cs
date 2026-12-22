namespace FLACie.Server;

/// <summary>
/// Memory given back to the machine once a big piece of work is over. .NET keeps what it freed for later use, and a server with nobody on it makes so
/// little new that it never looks at it again: a job's few hundred MB stayed taken for days (3u5, 22 Dec).
/// </summary>
public static class Memory
{
    public static void GiveBack() => GC.Collect(2, GCCollectionMode.Aggressive, blocking: true, compacting: true);
}
