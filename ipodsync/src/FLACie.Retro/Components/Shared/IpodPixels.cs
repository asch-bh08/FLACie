using System.Text;
using Microsoft.AspNetCore.Components;

namespace FLACie.Server.Components.Shared;

/// <summary>
/// The small signs on the black-and-white iPods' screens (play, pause, the menu arrow, speakers, shuffle, repeat, stars, the place marker), drawn here one pixel at a
/// time as those screens were: a picture of "#" and "." becomes a crisp SVG whose units are the screen's own pixels (23 Dec, 3t9). FLACie's own drawings.
/// </summary>
public static class IpodPixels
{
    static readonly Dictionary<string, MarkupString> Made = new()
    {
        ["play"] = Draw("#.....|###...|#####.|######|#####.|###...|#....."),
        ["pause"] = Draw("##.##|##.##|##.##|##.##|##.##|##.##|##.##"),
        ["arrow"] = Draw("##...|.##..|..##.|...##|..##.|.##..|##..."),
        ["mark"] = Draw("#...|##..|###.|####|###.|##..|#..."),
        ["quiet"] = Draw("...#|..##|####|####|####|..##|...#"),
        ["loud"] = Draw("...#..#..|..##...#.|####.#..#|####..#.#|####.#..#|..##...#.|...#..#.."),
        ["shuffle"] = Draw(".........#..|###.....####|...#...#.#..|....#.#.....|.....#......|....#.#.....|...#...#.#..|###.....####|.........#.."),
        ["repeat"] = Draw("...#........|..#########.|.##........#|..#........#|...........#|#........#..|#........##.|.#########..|........#..."),
        ["repeat1"] = Draw("...#.......#.|..######..##.|.##........#.|..#........#.|...........#.|#..........#.|#.........###|.#######.....|............."),
        ["star"] = Draw(".....#.....|.....#.....|....###....|###########|.#########.|..#######..|...#####...|..#######..|..###.###..|.##.....##."),
        ["dot"] = Draw("...........|...........|...........|...........|....##.....|....##.....|...........|...........|...........|..........."),
        ["diamond"] = Draw("....#....|...###...|..#####..|.#######.|#########|.#######.|..#####..|...###...|....#...."),
        ["tick"] = Draw(".......#|......##|#....##.|##..##..|.####...|..##...."),
        ["bolt"] = Draw("...##|..##.|.##..|#####|..##.|.##..|##..."),
    };

    /// <summary>A sign by its name; nothing for a name that is not there.</summary>
    public static MarkupString Get(string name) => Made.GetValueOrDefault(name);

    static MarkupString Draw(string picture)
    {
        var rows = picture.Split('|'); var d = new StringBuilder();
        for (var y = 0; y < rows.Length; y++)
            for (var x = 0; x < rows[y].Length; x++)
            {
                if (rows[y][x] != '#') continue;
                var from = x; while (x + 1 < rows[y].Length && rows[y][x + 1] == '#') x++;
                d.Append($"M{from} {y}h{x - from + 1}v1h-{x - from + 1}z");
            }
        return new($"<svg class=\"px\" width=\"{rows[0].Length}\" height=\"{rows.Length}\" viewBox=\"0 0 {rows[0].Length} {rows.Length}\" shape-rendering=\"crispEdges\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"{d}\"/></svg>");
    }
}
