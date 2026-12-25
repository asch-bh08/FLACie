using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;
var b = WebAssemblyHostBuilder.CreateDefault(args);
b.RootComponents.Add<BrowserPages.App>("#app");
b.Services.AddSingleton(new HttpClient { BaseAddress = new Uri(b.HostEnvironment.BaseAddress) });
b.Services.AddSingleton<BrowserPages.Songs>();
var host = b.Build();
await host.RunAsync();
