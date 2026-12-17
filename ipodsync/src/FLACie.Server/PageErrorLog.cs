namespace FLACie.Server;

/// <summary>
/// Errors that end a page's live connection, kept in the data folder (page-errors.log) so they outlive a deploy: the sound plays on and no button works
/// until the page is put back (owner, 17 Dec, 2b0), and the container's own log, where the cause was, goes with the container. Bounded: 6000 characters an
/// error, and the file is started again (the old one kept as .old) past 1 MB.
/// </summary>
public sealed class PageErrorLog(string file) : ILoggerProvider
{
    public const long MaxBytes = 1024 * 1024;
    const int MaxText = 6000;
    readonly object gate = new();

    public ILogger CreateLogger(string category) =>
        category.StartsWith("Microsoft.AspNetCore.Components", StringComparison.Ordinal) ? new PageLogger(this, category) : Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance;
    public void Dispose() { }

    void Add(string category, string text)
    {
        if (text.Length > MaxText) text = text[..MaxText];
        try
        {
            lock (gate)
            {
                if (File.Exists(file) && new FileInfo(file).Length > MaxBytes) File.Move(file, file + ".old", overwrite: true);
                File.AppendAllText(file, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {AppInfo.Version} {category}\n{text}\n\n");
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }   // a full disk must not end another page
    }

    sealed class PageLogger(PageErrorLog to, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level is LogLevel.Error or LogLevel.Critical;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> say)
        {
            if (IsEnabled(level)) to.Add(category, say(state, error) + (error is null ? "" : "\n" + error));
        }
    }
}
