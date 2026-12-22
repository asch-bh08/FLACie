using FLACie.Server.Components.Layout;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.Web.HtmlRendering;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

// 3v2: a page that breaks is put back by itself, once, and said when it breaks again; nothing outside it notices
public class PageGuardTests
{
    sealed class Js : IJSRuntime
    {
        public readonly List<string> Calls = [];
        public ValueTask<T> InvokeAsync<T>(string id, object?[]? args) { Calls.Add(id + " " + string.Join(',', args ?? [])); return default; }
        public ValueTask<T> InvokeAsync<T>(string id, CancellationToken ct, object?[]? args) => InvokeAsync<T>(id, args);
    }
    sealed class Nav : NavigationManager { public Nav() => Initialize("http://x/", "http://x/songs"); protected override void NavigateToCore(string uri, bool force) { Uri = ToAbsoluteUri(uri).ToString(); NotifyLocationChanged(false); } }
    sealed class Quiet : IErrorBoundaryLogger { public int Logged; public ValueTask LogErrorAsync(Exception e) { Logged++; return default; } }
    /// <summary>A page that breaks the first [Breaks] times it is made.</summary>
    sealed class Page : ComponentBase
    {
        [Parameter] public Func<bool> Breaks { get; set; } = () => false;
        protected override void OnInitialized() { if (Breaks()) throw new InvalidOperationException("broke"); }
        protected override void BuildRenderTree(RenderTreeBuilder b) => b.AddContent(0, "the page");
    }

    static async Task<(Func<string, Task<string>> Until, Js Js, Quiet Log, Nav Nav, HtmlRenderer R)> Show(Func<bool> breaks)
    {
        var (js, log, nav) = (new Js(), new Quiet(), new Nav());
        var sp = new ServiceCollection().AddSingleton<IJSRuntime>(js).AddSingleton<IErrorBoundaryLogger>(log).AddSingleton<NavigationManager>(nav).BuildServiceProvider();
        var r = new HtmlRenderer(sp, NullLoggerFactory.Instance);
        RenderFragment child = b => { b.OpenComponent<Page>(0); b.AddComponentParameter(1, "Breaks", breaks); b.CloseComponent(); };
        var root = await r.Dispatcher.InvokeAsync(() => r.BeginRenderingComponent<PageGuard>(ParameterView.FromDictionary(new Dictionary<string, object?> { ["ChildContent"] = child })));
        async Task<string> Until(string text)
        {
            var html = "";
            for (var i = 0; i < 100 && !html.Contains(text); i++) { html = await r.Dispatcher.InvokeAsync(root.ToHtmlString); await Task.Delay(20); }
            return html;
        }
        return (Until, js, log, nav, r);
    }

    [Fact]
    public async Task A_page_that_breaks_once_is_put_back()
    {
        var n = 0; var (until, js, log, _, r) = await Show(() => n++ == 0); await using var _r = r;
        Assert.Contains("the page", await until("the page"));
        Assert.Equal(1, log.Logged); Assert.Equal(["flacie.pageProblem False"], js.Calls);
    }

    [Fact]
    public async Task One_that_breaks_again_says_so_and_another_page_opens_as_usual()
    {
        var broken = true; var (until, js, log, nav, r) = await Show(() => broken); await using var _r = r;
        Assert.Contains("Your music isn’t affected", System.Net.WebUtility.HtmlDecode(await until("page-problem")));
        await Task.Delay(100); Assert.Equal(2, log.Logged);   // not over and over
        broken = false; await r.Dispatcher.InvokeAsync(() => nav.NavigateTo("/albums"));
        Assert.Contains("the page", await until("the page"));
    }
}
