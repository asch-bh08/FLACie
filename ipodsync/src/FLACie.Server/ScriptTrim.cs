using System.Text;

namespace FLACie.Server;

/// <summary>
/// A script without its comments, indents and needless blanks (4i2, 24 Dec), for the joined script of <see cref="LookBundles"/>. It only leaves out what stands
/// between two words of the code; the words themselves, their order and every line's end are kept, so the browser reads the same program. A "/" can begin a
/// regular expression or divide: where that is not certain it throws, and the page uses the separate files. 4i2-script-bundle.spec.ts reads the result and the
/// files with a real parser and compares them word for word.
/// </summary>
public static class ScriptTrim
{
    // a "/" after one of these words begins a regular expression; after any other word it divides
    static readonly HashSet<string> BeforeValue = ["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "instanceof", "yield", "await"];
    static readonly HashSet<string> BeforeTest = ["if", "while", "for", "with"];
    enum Last { Start, Value, Operator, BlockEnd, Unsure }

    public static string Trim(string js, string name)
    {
        var b = new StringBuilder(js.Length); var i = js.Length > 0 && js[0] == '\uFEFF' ? 1 : 0;
        var open = new Stack<(char Kind, bool Test)>();   // '(' '[' '{', and '$' for a value inside a template; Test: the round bracket of an if, while, for or with
        var last = Last.Start; var word = ""; var dot = false; var blank = false; var line = false;
        Exception Bad(string why) => new FormatException($"{name}: {why} at {js[..Math.Min(i, js.Length)].Count(c => c == '\n') + 1}");

        // what stood between the last word and the next: a line's end stays one (it can end a statement), a blank only where the two could run together
        void Gap(char next)
        {
            if (b.Length == 0) { }
            else if (line) b.Append('\n');
            else if (blank && !Apart(b[^1]) && !Apart(next)) b.Append(' ');
            blank = line = false;
        }
        void Template()   // from after the ` or the } to the closing ` or the next ${
        {
            for (; i < js.Length; i++)
            {
                b.Append(js[i]);
                if (js[i] == '\\' && i + 1 < js.Length) b.Append(js[++i]);
                else if (js[i] == '`') { i++; last = Last.Value; return; }
                else if (js[i] == '$' && i + 1 < js.Length && js[i + 1] == '{') { b.Append('{'); i += 2; open.Push(('$', false)); last = Last.Operator; return; }
            }
            throw Bad("a template is never closed");
        }

        while (i < js.Length)
        {
            var c = js[i]; var after = i + 1 < js.Length ? js[i + 1] : '\0';
            if (char.IsWhiteSpace(c) || c == '\uFEFF') { if (c is '\n' or '\r' or '\u2028' or '\u2029') line = true; else blank = true; i++; continue; }
            if (c == '/' && after == '/') { while (i < js.Length && js[i] is not ('\n' or '\r' or '\u2028' or '\u2029')) i++; blank = true; continue; }
            if (c == '/' && after == '*')
            {
                var end = js.IndexOf("*/", i + 2, StringComparison.Ordinal); if (end < 0) throw Bad("a comment is never closed");
                if (js.AsSpan(i, end - i).IndexOfAny("\n\r\u2028\u2029") >= 0) line = true; else blank = true;
                i = end + 2; continue;
            }
            if (c == '<' && string.CompareOrdinal(js, i, "<!--", 0, 4) == 0 || c == '-' && string.CompareOrdinal(js, i, "-->", 0, 3) == 0) throw Bad("an HTML comment");   // (a browser skips those too)
            Gap(c);
            var wasDot = dot; dot = false; var before = word; word = "";
            if (c is '"' or '\'')
            {
                if (last == Last.Start) throw Bad("a setting for the whole script");   // ("use strict": joined, it would count for the files after it as well)
                b.Append(c);
                for (i++; ; i++)
                {
                    if (i >= js.Length || js[i] is '\n' or '\r') throw Bad("a quote is never closed");
                    b.Append(js[i]);
                    if (js[i] == '\\' && i + 1 < js.Length) { b.Append(js[++i]); if (js[i] == '\r' && i + 1 < js.Length && js[i + 1] == '\n') b.Append(js[++i]); }
                    else if (js[i] == c) break;
                }
                i++; last = Last.Value; continue;
            }
            if (c == '`') { b.Append(c); i++; Template(); continue; }
            if (c == '_' || c == '$' || char.IsLetterOrDigit(c) || c == '.' && char.IsAsciiDigit(after))
            {
                var from = i; var number = char.IsAsciiDigit(c) || c == '.';
                while (i < js.Length && (js[i] is '_' or '$' || char.IsLetterOrDigit(js[i]) || js[i] is '\u200c' or '\u200d' || number && js[i] == '.')) i++;
                word = js[from..i]; b.Append(word);
                last = !number && !wasDot && BeforeValue.Contains(word) ? Last.Operator : Last.Value;
                if (wasDot) word = "";   // (x.if(...) is a call)
                continue;
            }
            if (c == '/')
            {
                if (last is Last.BlockEnd or Last.Unsure) throw Bad("a / that may divide or begin a regular expression");
                if (last == Last.Value) { b.Append(c); i++; last = Last.Operator; continue; }
                b.Append(c); var set = false;
                for (i++; ; i++)
                {
                    if (i >= js.Length || js[i] is '\n' or '\r') throw Bad("a regular expression is never closed");
                    b.Append(js[i]);
                    if (js[i] == '\\' && i + 1 < js.Length && js[i + 1] is not ('\n' or '\r')) b.Append(js[++i]);
                    else if (js[i] == '[') set = true;
                    else if (js[i] == ']') set = false;
                    else if (js[i] == '/' && !set) break;
                }
                for (i++; i < js.Length && char.IsAsciiLetter(js[i]); i++) b.Append(js[i]);
                last = Last.Value; continue;
            }
            switch (c)
            {
                case '(': open.Push(('(', BeforeTest.Contains(before))); last = Last.Operator; break;
                case '[' or '{': open.Push((c, false)); last = Last.Operator; break;
                case ')' or ']' or '}':
                    var o = open.Count > 0 ? open.Pop() : throw Bad($"a {c} too many");
                    if (o.Kind == '$' && c == '}') { b.Append(c); i++; Template(); continue; }
                    if ((o.Kind, c) is not (('(', ')') or ('[', ']') or ('{', '}'))) throw Bad($"a {c} closes a {o.Kind}");
                    last = c == '}' ? Last.BlockEnd : o.Test ? Last.Operator : Last.Value; break;
                case '+' or '-' when after == c: b.Append(c); i++; last = Last.Unsure; break;
                case '\\' or '@': throw Bad($"a {c} here");
                default: dot = c == '.' && after != '.' && !(b.Length > 0 && b[^1] == '.'); last = Last.Operator; break;
            }
            b.Append(c); i++;
        }
        if (open.Count != 0) throw Bad($"{open.Count} brackets never closed");
        return b.ToString();
    }

    static bool Apart(char c) => c is '(' or ')' or '{' or '}' or '[' or ']' or ';' or ',' or ':' or '=' or '&' or '|';
}
