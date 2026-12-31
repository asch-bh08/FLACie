using System.Globalization;
using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>
/// One small script over the DJ's tools (4r4): calls, names for what they gave, if/else, and a short loop over found songs. It is read whole before anything is done, and
/// a line it does not know refuses all of it. It is not a programming language: it reaches the tools and nothing else, runs no other code, and stops after
/// <see cref="MostCalls"/> calls.
/// </summary>
public sealed partial class DjScript
{
    public const int MostCalls = 20, MostLines = 40, MostChars = 3000;

    abstract record Node;
    sealed record Lit(object Value) : Node;
    sealed record Name(string Id) : Node;
    sealed record At(Node Of, int Index) : Node;
    sealed record Head(Node Of, int Count) : Node;
    sealed record Part(Node Of, string Field) : Node;
    sealed record Len(Node Of) : Node;
    sealed record Not(Node Of) : Node;
    sealed record Cmp(Node A, string Op, Node B) : Node;
    sealed record Call(string Tool, List<(string? Name, Node Value)> Args) : Node;
    abstract record Line;
    sealed record Do(string? Into, Node Value) : Line;
    sealed record If(Node Test, List<Line> Then, List<Line> Else) : Line;
    sealed record For(string Id, Node In, List<Line> Body) : Line;

    readonly List<Line> lines;
    DjScript(List<Line> lines) => this.lines = lines;

    [GeneratedRegex("""\G\s*(?:(?<s>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(?<n>-?\d+(?:\.\d+)?)|(?<i>[A-Za-z_]\w*)|(?<o>==|!=|<=|>=|[()\[\],=<>.:]))""")] private static partial Regex Token();

    sealed class Bad : Exception;

    /// <summary>The script in a model's reply, or null when any of it is not one.</summary>
    public static DjScript? Parse(string? reply)
    {
        if (string.IsNullOrWhiteSpace(reply) || reply.Length > MostChars) return null;
        reply = reply.Replace("\r", "");
        if (Regex.Match(reply, @"```\w*\n(.*?)```", RegexOptions.Singleline) is { Success: true } fence) reply = fence.Groups[1].Value;
        try
        {
            var rows = new List<(int Indent, List<(char Kind, string Text)> Words)>();
            foreach (var raw in reply.Replace("\t", "    ").Split('\n'))
                if (Words(raw) is { Count: > 0 } w) rows.Add((raw.Length - raw.TrimStart().Length, w));
            if (rows.Count is 0 or > MostLines) return null;
            var i = 0; var all = Block(rows, ref i, rows[0].Indent, 0);
            return i == rows.Count ? new(all) : null;
        }
        catch (Bad) { return null; }
    }

    static List<(char, string)> Words(string row)
    {
        var res = new List<(char, string)>(); var at = 0;
        while (at < row.Length)
        {
            if (row.AsSpan(at).TrimStart() is { Length: 0 } || row[at..].TrimStart().StartsWith('#')) break;
            if (Token().Match(row, at) is not { Success: true, Length: > 0 } m) throw new Bad();
            var k = m.Groups["s"].Success ? 's' : m.Groups["n"].Success ? 'n' : m.Groups["i"].Success ? 'i' : 'o';
            var t = m.Groups[k.ToString()].Value;
            res.Add((k, k == 's' ? Regex.Replace(t[1..^1], @"\\(.)", "$1") : t)); at = m.Index + m.Length;
        }
        return res;
    }

    static List<Line> Block(List<(int Indent, List<(char Kind, string Text)> Words)> rows, ref int i, int indent, int depth)
    {
        if (depth > 4) throw new Bad();
        var res = new List<Line>();
        while (i < rows.Count && rows[i].Indent == indent)
        {
            var r = new Reader(rows[i].Words); i++;
            if (r.Take('i', "if"))
            {
                var test = r.Test(); r.Need(":"); var then = Under(rows, ref i, indent, r, depth); var other = new List<Line>();
                if (i < rows.Count && rows[i].Indent == indent && rows[i].Words is [('i', "else"), ('o', ":"), ..] e) { var er = new Reader(e); er.Any(); er.Any(); i++; other = Under(rows, ref i, indent, er, depth); }
                res.Add(new If(test, then, other));
            }
            else if (r.Take('i', "for"))
            {
                var id = r.Id(); if (!r.Take('i', "in")) throw new Bad();
                var of = r.Value(); r.Need(":"); res.Add(new For(id, of, Under(rows, ref i, indent, r, depth)));
            }
            else if (r.Take('i', "pass")) r.End();
            else if (r.IsAssign) { var id = r.Id(); r.Need("="); var v = r.Test(); r.End(); res.Add(new Do(id, v)); }
            else { var v = r.Value(); r.End(); if (v is not Call) throw new Bad(); res.Add(new Do(null, v)); }
        }
        if (i < rows.Count && rows[i].Indent > indent) throw new Bad();
        return res;
    }

    /// <summary>What an if or a for holds: the lines further in, or one on the same line.</summary>
    static List<Line> Under(List<(int Indent, List<(char, string)> Words)> rows, ref int i, int indent, Reader r, int depth)
    {
        if (!r.AtEnd) { var v = r.Value(); r.End(); return v is Call ? [new Do(null, v)] : throw new Bad(); }
        if (i >= rows.Count || rows[i].Indent <= indent) throw new Bad();
        return Block(rows, ref i, rows[i].Indent, depth + 1);
    }

    sealed class Reader(List<(char Kind, string Text)> w)
    {
        int p;
        public bool AtEnd => p >= w.Count;
        public bool IsAssign => w.Count > 2 && w[0].Kind == 'i' && w[1] == ('o', "=");
        public void Any() => p++;
        public bool Take(char kind, string text) { if (AtEnd || w[p] != (kind, text)) return false; p++; return true; }
        public void Need(string op) { if (!Take('o', op)) throw new Bad(); }
        public void End() { if (!AtEnd) throw new Bad(); }
        public string Id() => !AtEnd && w[p].Kind == 'i' ? w[p++].Text : throw new Bad();
        int Int() => !AtEnd && w[p].Kind == 'n' && int.TryParse(w[p].Text, out var n) && n is >= 0 and <= 50 ? (p++, n).n : throw new Bad();

        public Node Test()
        {
            if (Take('i', "not")) return new Not(Test());
            var a = Value();
            if (!AtEnd && w[p] is ('o', "==" or "!=" or "<" or ">" or "<=" or ">=")) { var op = w[p++].Text; return new Cmp(a, op, Value()); }
            return a;
        }

        public Node Value()
        {
            if (AtEnd) throw new Bad();
            var (k, t) = w[p++]; Node v;
            if (k == 's') v = new Lit(t);
            else if (k == 'n') v = new Lit(double.Parse(t, CultureInfo.InvariantCulture));
            else if (k == 'i' && t is "True" or "true" or "yes") v = new Lit(true);
            else if (k == 'i' && t is "False" or "false" or "no" or "None" or "null") v = new Lit(false);
            else if (k != 'i') throw new Bad();
            else if (Take('o', "("))
            {
                if (t == "len") { v = new Len(Value()); Need(")"); return v; }
                if (t is not ("ask" or "answer") && DjAskEngine.Tools.All(x => x.Name != t)) throw new Bad();   // no such thing: none of it is carried out
                var args = new List<(string?, Node)>();
                while (!Take('o', ")"))
                {
                    if (args.Count > 0) { Need(","); if (Take('o', ")")) break; }
                    var named = p + 1 < w.Count && w[p].Kind == 'i' && w[p + 1] == ('o', "=") ? Id() : null;
                    if (named is not null) Need("=");
                    args.Add((named, Value()));
                }
                v = new Call(t, args);
            }
            else v = new Name(t);
            while (!AtEnd)
                if (Take('o', "[")) { if (Take('o', ":")) { v = new Head(v, Int()); Need("]"); } else { v = new At(v, Int()); Need("]"); } }
                else if (Take('o', ".")) { var f = Id(); v = f is "title" or "artist" ? new Part(v, f) : throw new Bad(); }
                else break;
            return v;
        }
    }

    // ---- carrying it out ----

    public async Task RunAsync(DjAskEngine e, DjToolRun run)
    {
        var names = new Dictionary<string, object?>(StringComparer.Ordinal); var calls = 0;
        await Lines(lines);

        async Task Lines(List<Line> of)
        {
            foreach (var l in of)
            {
                if (calls >= MostCalls) return;
                switch (l)
                {
                    case Do d: var v = await Eval(d.Value, d.Into is not null); if (d.Into is not null) names[d.Into] = v; break;
                    case If f: await Lines(True(await Eval(f.Test, true)) ? f.Then : f.Else); break;
                    case For f:
                        if (await Eval(f.In, true) is List<Track> songs) foreach (var s in songs.Take(10)) { names[f.Id] = s; await Lines(f.Body); }
                        break;
                }
            }
        }

        // [asked]: the script looks at whether it worked, so a failure it then deals with is not said as well
        async Task<object?> Eval(Node n, bool asked)
        {
            switch (n)
            {
                case Lit l: return l.Value;
                case Name m: return names.GetValueOrDefault(m.Id);
                case At a: return await Eval(a.Of, asked) is List<Track> l1 && a.Index < l1.Count ? l1[a.Index] : null;
                case Head h: return await Eval(h.Of, asked) is List<Track> l2 ? l2.Take(h.Count).ToList() : null;
                case Part f: return await Eval(f.Of, asked) is Track t ? f.Field == "title" ? t.Title : t.Artist : null;
                case Len l: return await Eval(l.Of, asked) is List<Track> l3 ? (double)l3.Count : 0.0;
                case Not x: return !True(await Eval(x.Of, true));
                case Cmp c: return Compare(await Eval(c.A, true), c.Op, await Eval(c.B, true));
                case Call c:
                    if (++calls > MostCalls) return false;
                    var given = new Dictionary<string, object?>(StringComparer.Ordinal); var place = 0;
                    var takes = DjAskEngine.Tools.FirstOrDefault(x => x.Name == c.Tool)?.Args ?? [];
                    foreach (var (name, value) in c.Args)
                    {
                        var v = await Eval(value, true);
                        // a name that holds nothing (an empty find) must not turn into "any song"
                        if (v is null or List<Track>) return false;
                        given[name ?? (c.Tool is "ask" or "answer" ? "words" : place < takes.Length ? takes[place].Name : "?")] = v is Track t2 ? DjToolRun.NameOf(t2) : v; place++;
                    }
                    if (c.Tool is "ask" or "answer") { var said = given.Values.OfType<string>().FirstOrDefault(); return DjAskEngine.Speak(run, c.Tool == "ask" ? said : null, c.Tool == "answer" ? said : null); }
                    var r = await e.UseAsync(run, c.Tool, given);
                    if (asked && !r.Ok) run.Handle(r);
                    return r.Found is not null ? r.Found.ToList() : r.Look && !r.Ok ? new List<Track>() : r.Ok;
                default: return null;
            }
        }
    }

    static bool True(object? v) => v switch { bool b => b, double d => d != 0, string s => s.Length > 0, List<Track> l => l.Count > 0, Track => true, _ => false };
    static bool Compare(object? a, string op, object? b)
    {
        if (a is double x && b is double y) return op switch { "==" => x == y, "!=" => x != y, "<" => x < y, ">" => x > y, "<=" => x <= y, _ => x >= y };
        var same = a is string s && b is string t ? s.Equals(t, StringComparison.OrdinalIgnoreCase) : Equals(a, b);
        return op == "==" ? same : op == "!=" && !same;
    }
}
