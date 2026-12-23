// A pretend emulator.exe / qemu-system-x86_64-headless.exe / adb.exe in one program (its name decides), for run-android.test.mjs. FAKE_STATE = its folder.
using System; using System.Diagnostics; using System.IO; using System.Linq; using System.Net; using System.Net.Sockets; using System.Threading;
static class Fake {
  static string State = Environment.GetEnvironmentVariable("FAKE_STATE");
  static string Arg(string[] a, string n) { int i = Array.IndexOf(a, n); return i >= 0 && i + 1 < a.Length ? a[i + 1] : ""; }
  static string Ask(int port, string what) { try { using (var c = new TcpClient("127.0.0.1", port)) { var w = new StreamWriter(c.GetStream()) { AutoFlush = true }; w.WriteLine(what); return new StreamReader(c.GetStream()).ReadLine(); } } catch { return null; } }
  static int Main(string[] a) {
    var me = Process.GetCurrentProcess().MainModule.FileName; var name = Path.GetFileNameWithoutExtension(me);
    if (name == "adb") return Adb(a);
    var avd = Arg(a, "-avd"); var dir = Path.Combine(Environment.GetEnvironmentVariable("ANDROID_AVD_HOME"), avd + ".avd"); var lk = Path.Combine(dir, "hardware-qemu.ini.lock");
    if (name == "emulator") {   // the starter: quits at once on a lock left behind, as the real one
      if (!Directory.Exists(dir) || Directory.Exists(lk)) return 1; Directory.CreateDirectory(lk);
      var p = Process.Start(new ProcessStartInfo(Path.Combine(Path.GetDirectoryName(me), "qemu-system-x86_64-headless.exe"), string.Join(" ", a)) { UseShellExecute = false }); p.WaitForExit(); return p.ExitCode;
    }
    int port = int.Parse(Arg(a, "-port")); var l = new TcpListener(IPAddress.Loopback, port); l.Start(); var l2 = new TcpListener(IPAddress.Loopback, port + 1); l2.Start();
    File.WriteAllText(Path.Combine(State, "emulator-" + port), avd);
    new Thread(() => { Thread.Sleep(180000); Environment.Exit(9); }) { IsBackground = true }.Start();
    while (true) using (var c = l.AcceptTcpClient()) { try {
      var q = new StreamReader(c.GetStream()).ReadLine(); var w = new StreamWriter(c.GetStream()) { AutoFlush = true }; w.WriteLine(avd);
      if (q == "kill") { Directory.Delete(lk, true); return 0; } } catch (IOException) { } }
  }
  static int Adb(string[] a) {
    var serial = Environment.GetEnvironmentVariable("ANDROID_SERIAL") ?? ""; if (a.Length > 1 && a[0] == "-s") { serial = a[1]; a = a.Skip(2).ToArray(); }
    var on = Directory.GetFiles(State, "emulator-*").Select(Path.GetFileName).Where(f => Ask(int.Parse(f.Substring(9)), "avd") != null).OrderBy(f => f).ToArray(); var said = string.Join(" ", a);
    if (said == "devices") { Console.WriteLine("List of devices attached"); foreach (var o in on) Console.WriteLine(o + "\tdevice"); return 0; }
    if (serial == "") { if (on.Length != 1) { Console.Error.WriteLine("error: more than one device/emulator"); return 1; } serial = on[0]; }
    using (var m = new Mutex(false, "FakeAdbLog")) { m.WaitOne(); File.AppendAllText(Path.Combine(State, "adb.log"), serial + " " + said + "\n"); m.ReleaseMutex(); }
    if (!on.Contains(serial)) { Console.Error.WriteLine("error: device '" + serial + "' not found"); return 1; }
    int port = int.Parse(serial.Substring(9));
    if (said == "emu kill") Ask(port, "kill"); else if (said == "emu avd name") { Console.WriteLine(Ask(port, "avd")); Console.WriteLine("OK"); }
    else if (said == "get-serialno") Console.WriteLine(serial); else if (said.Contains("getprop")) Console.WriteLine("1"); else if (said == "shell svc wifi disable") File.WriteAllText(Path.Combine(State, "net-" + port), "");   // the network starts all over
    else if (said.Contains("ping")) { var f = Path.Combine(State, "net-" + port); if (!File.Exists(f)) f = Path.Combine(State, "emulator-" + port); int ms; int.TryParse(Environment.GetEnvironmentVariable("FAKE_NET_MS"), out ms); Console.WriteLine((DateTime.UtcNow - File.GetLastWriteTimeUtc(f)).TotalMilliseconds >= ms ? "up" : "down"); } else if (said.StartsWith("install")) Console.WriteLine("Success");
    return 0;
  }
}
