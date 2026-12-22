using System.Net;
using System.Net.Sockets;
using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// 3v2: a sign-in that met a connection the server was just closing said "Can't reach the server" (seen as sign-ins failing now and then)
public class SignInAgainTests
{
    /// <summary>A Jellyfin that hangs up on the first [drops] requests after reading them, then signs people in.</summary>
    static (string Url, Func<int> Asked, IDisposable Stop) Server(int drops)
    {
        var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); var asked = 0;
        _ = Task.Run(async () =>
        {
            while (true)
            {
                TcpClient c; try { c = await l.AcceptTcpClientAsync(); } catch (Exception) { return; }
                using (c)
                {
                    var buf = new byte[8192]; var got = "";
                    while (!got.Contains("\"Pw\"")) { var n = await c.GetStream().ReadAsync(buf); if (n == 0) break; got += Encoding.UTF8.GetString(buf, 0, n); }
                    if (++asked <= drops) continue;
                    var body = "{\"User\":{\"Id\":\"u1\",\"Name\":\"Dad\"},\"AccessToken\":\"t\"}";
                    await c.GetStream().WriteAsync(Encoding.UTF8.GetBytes($"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n{body}"));
                }
            }
        });
        return ($"http://127.0.0.1:{((IPEndPoint)l.LocalEndpoint).Port}", () => asked, l);
    }

    [Fact]
    public async Task A_sign_in_that_met_a_closing_connection_is_asked_again_once()
    {
        var (url, asked, stop) = Server(1); using var _ = stop;
        Assert.Equal("Dad", (await new JellyfinClient(new HttpClient(), "dev").SignInAsync(url, "Dad", "pw")).UserName);
        Assert.Equal(2, asked());
    }

    [Fact]
    public async Task One_that_never_answers_is_said_after_the_second_try()
    {
        var (url, asked, stop) = Server(99); using var _ = stop;
        await Assert.ThrowsAsync<HttpRequestException>(() => new JellyfinClient(new HttpClient(), "dev").SignInAsync(url, "Dad", "pw"));
        Assert.Equal(2, asked());
    }
}
