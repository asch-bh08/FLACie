using System.Globalization;

namespace FLACie.Core;

/// <summary>Which on-screen UI family a model uses (the Android emulator's families): the 2001-2004 mono screens, the colour "video" menus, and the later nano/classic menus. Touch models have no wheel.</summary>
public enum IpodFamily { Mono, Video, Nano, Touch }

/// <summary>How a wheel iPod's controls are laid out, as on the real one: the 1st generation's scroll wheel turned (a mechanical wheel) and the 2nd's was touch
/// sensitive, both inside a ring of four buttons (MENU at the top, previous on the left, next on the right, play/pause at the bottom); the 3rd generation's
/// touch wheel has nothing printed on it, its four buttons are a row of round touch buttons between the screen and the wheel (previous, MENU, play/pause,
/// next); from the 4th generation on the buttons are the click wheel itself.</summary>
public enum IpodControls { ClickWheel, ScrollWheel, TouchWheel, TouchRow }

/// <summary>The colours of a click wheel (CSS colours).</summary>
public sealed record IpodWheelStyle(string RingLight, string RingDark, string Edge, string CenterLight, string CenterDark, string CenterEdge, string Label);

/// <summary>One colour of one model: body gradient, rim, wheel, bezel and the page behind the device.</summary>
public sealed record IpodColor(string Name, string Top, string Bottom, string Edge, IpodWheelStyle Wheel, bool DarkUi, string Bezel, string Backdrop)
{
    /// <summary>Dark body: the highlight on it is lighter and the wheel labels need to be light.</summary>
    public bool Dark => DarkUi || Luma(Top) < 0.38;
    /// <summary>A white front around the screen (the touch 6 and 7 and the nano 7 in every colour but the grey one).</summary>
    public bool LightFace => Luma(Bezel) > 0.6;
    static double Luma(string css) { var (r, g, b) = Rgb(css); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0; }
    public static (int R, int G, int B) Rgb(string css) => (int.Parse(css[1..3], NumberStyles.HexNumber), int.Parse(css[3..5], NumberStyles.HexNumber), int.Parse(css[5..7], NumberStyles.HexNumber));
}

/// <summary>Screen rectangle as fractions of the body (left, top, right, bottom).</summary>
public readonly record struct IpodRect(double L, double T, double R, double B)
{
    public double W => R - L;
    public double H => B - T;
}

/// <summary>One iPod: its UI family, proportions (fractions of the body) and colours. Ported from the Android emulator's model list.</summary>
public sealed record IpodModel(
    string Id, string Name, IpodFamily Family, double Aspect, IpodRect Screen, double WheelCx, double WheelCy, double WheelR, double Radius, double BezelInset,
    IReadOnlyList<IpodColor> Colors, bool Portrait, IpodControls Controls, int Year, string Blurb, bool Touch, string Group, int Gen, bool Home)
{
    public string GenLabel => Gen switch { 1 => "1st", 2 => "2nd", 3 => "3rd", _ => Gen + "th" };
    /// <summary>Four separate buttons on a ring around the wheel (the 1st and 2nd generations).</summary>
    public bool Buttons => Controls is IpodControls.ScrollWheel or IpodControls.TouchWheel;
    /// <summary>A row of four round touch buttons between the screen and the wheel (the 3rd generation).</summary>
    public bool KeyRow => Controls == IpodControls.TouchRow;
    /// <summary>The first three generations and the first mini: Playlists and Browse in the main menu. From the 4th generation on both are under Music (23 Dec, 3t9).</summary>
    public bool BrowseMenu => Family == IpodFamily.Mono && (Group == IpodModels.Mini ? Gen == 1 : Gen <= 3);
    /// <summary>The 2007 system and later (the last classics, nano 3 to 5): the middle button held opens a small menu. Before it, a held song went straight to the On-The-Go list (23 Dec, 3t9).</summary>
    public bool HoldMenu => Family == IpodFamily.Nano;
    /// <summary>A very fast spin through a long list goes letter by letter: from the last firmware of the 5th generation on.</summary>
    public bool LetterJump => Family == IpodFamily.Nano || Id is "video5" or "nano2";
}

/// <summary>The logical screen of a model in a look: the pixels the real device had (160x128, 320x240, or 240x320 for the tall nanos), later scaled to the screen.</summary>
public readonly record struct IpodScreenSize(int W, int H);

public static class IpodModels
{
    public const string Classic = "Classic", Mini = "mini", Nano = "nano", TouchGroup = "touch";
    public static readonly IReadOnlyList<string> Groups = [Classic, Mini, Nano, TouchGroup];
    public const string DefaultId = "ipod4";

    // ---- colour helpers (the Android ones) ----
    static (int R, int G, int B) P(string c) => IpodColor.Rgb(c);
    static string Hex(int r, int g, int b) => $"#{Math.Clamp(r, 0, 255):X2}{Math.Clamp(g, 0, 255):X2}{Math.Clamp(b, 0, 255):X2}";
    static string Mix(string a, string b, double t)
    {
        var (ar, ag, ab) = P(a); var (br, bg, bb) = P(b);
        return Hex((int)(ar + (br - ar) * t), (int)(ag + (bg - ag) * t), (int)(ab + (bb - ab) * t));
    }
    public static string Lighten(string c, double t) => Mix(c, "#FFFFFF", t);
    public static string Darken(string c, double t) => Mix(c, "#000000", t);

    static readonly IpodWheelStyle WhiteWheel = new("#FFFFFF", "#D9DBE0", "#B4B7BE", "#F7F8FA", "#CDD0D6", "#A9ACB4", "#7C8087");
    /// <summary>The white iPods from the 4th generation to the video and the first nano: a grey wheel lettered in white, a white button in it (24 Dec, 4h4, against photographs:
    /// it was white lettered in grey, which is the metal ones').</summary>
    static readonly IpodWheelStyle GreyWheel = new("#BDC0C7", "#ACAFB8", "#9A9DA6", "#FFFFFF", "#ECECEF", "#A4A7AF", "#FFFFFF");
    /// <summary>The minis' wheel: off-white whatever the body's colour (24 Dec, 4h4).</summary>
    static IpodWheelStyle MiniWheel(string label) => new("#F5F5F3", "#E2E2E2", "#B2B3B6", "#F7F7F5", "#E6E6E5", "#B4B5B8", label);
    /// <summary>A white wheel round a button of the body's own metal: the 2nd to 5th nanos and the last classics (24 Dec, 4h4).</summary>
    static IpodWheelStyle BodyButton(IpodWheelStyle wheel, string light, string dark) => wheel with { CenterLight = light, CenterDark = dark, CenterEdge = Darken(dark, 0.3) };
    static readonly IpodWheelStyle DarkWheel = new("#3D3F46", "#1B1C20", "#08080A", "#34363C", "#131417", "#050506", "#B7BAC2");

    const string DefaultBezel = "#050506", DefaultBackdrop = "#0B0C0E";

    static IpodColor Metal(string name, string baseColor, IpodWheelStyle? wheel = null) =>
        new(name, Lighten(baseColor, 0.38), Darken(baseColor, 0.1), Darken(baseColor, 0.4), wheel ?? BodyButton(WhiteWheel, Lighten(baseColor, 0.3), Darken(baseColor, 0.04)), false, DefaultBezel, DefaultBackdrop);
    /// <summary>An iPod mini: an off-white wheel lettered in the given colour.</summary>
    static IpodColor TintedMetal(string name, string baseColor, string label) => Metal(name, baseColor, MiniWheel(label));
    /// <summary>The 1st generation mini: muted colours, the wheel lettered in grey.</summary>
    static IpodColor Mini1(string name, string baseColor) => TintedMetal(name, baseColor, "#8E9096");
    /// <summary>The 2nd generation mini: saturated colours, the wheel lettered in the colour of the body (the silver one stays grey).</summary>
    static IpodColor Mini2(string name, string baseColor) => TintedMetal(name, baseColor, Darken(baseColor, 0.08));
    static IpodColor Black(bool darkUi) => new("Black", "#44464D", "#17181B", "#000000", darkUi ? BodyButton(DarkWheel, "#5A5C63", "#383A40") : DarkWheel, darkUi, "#000000", "#1A1B1E");   // (the metal ones' button is the body's grey)
    static IpodColor TouchMetal(string name, string baseColor) => new(name, Lighten(baseColor, 0.34), Darken(baseColor, 0.08), Darken(baseColor, 0.4), WhiteWheel, false, DefaultBezel, DefaultBackdrop);

    static readonly IpodColor Silver = new("Silver", "#E3E4E7", "#BEC0C6", "#8C8F96", BodyButton(WhiteWheel, "#E6E7EA", "#C3C5CA"), false, DefaultBezel, DefaultBackdrop);
    static readonly IpodColor White = new("White", "#FFFFFF", "#DBDBDE", "#9C9CA1", GreyWheel, false, DefaultBezel, DefaultBackdrop);
    static readonly IpodColor Cream = new("White", "#FBFAF5", "#E0DED3", "#A9A79C", WhiteWheel, false, "#3A3B38", DefaultBackdrop);
    /// <summary>The black-and-red edition's wheel and select button: solid red, lettered in near-black.</summary>
    static readonly IpodWheelStyle U2Wheel = new("#C4252B", "#C1272D", "#8A1A1F", "#C6272D", "#BE252B", "#8A1A1F", "#1A1A1C");
    static readonly IpodColor U2 = new("Black & Red", "#3A3B40", "#0E0E10", "#000000", U2Wheel, false, "#000000", "#1A1B1E");
    static readonly IpodColor Blue = Metal("Blue", "#5C97D0"), Green = Metal("Green", "#76B048"), Red = Metal("Red", "#C93A40"), Pink = Metal("Pink", "#E27BAA"), Gold = Metal("Gold", "#C4A24E"),
        Purple = Metal("Purple", "#9367B8"), Orange = Metal("Orange", "#D9772C"), Yellow = Metal("Yellow", "#E2BE2E");
    static readonly IpodColor TouchSilver = new("Silver", "#EDEEF0", "#B9BCC2", "#8B8E95", WhiteWheel, false, "#08080A", DefaultBackdrop);
    static readonly IpodColor TouchBlack = new("Black", "#3C3E44", "#121316", "#000000", DarkWheel, true, "#000000", DefaultBackdrop);
    static readonly IpodColor TouchWhite = new("White", "#FFFFFF", "#DDDEE1", "#9A9CA2", WhiteWheel, false, "#F6F6F8", DefaultBackdrop);
    static readonly IpodColor TSlate = TouchMetal("Space Gray", "#6B6E75"), TGold = TouchMetal("Gold", "#D9BC94"), TPink = TouchMetal("Pink", "#E9A6B4"), TYellow = TouchMetal("Yellow", "#F2D95A"),
        TBlue = TouchMetal("Blue", "#6FA6D8"), TRed = TouchMetal("Red", "#C8323C"), TSilver5 = TouchMetal("Silver", "#C9CCD2");
    // the white fronts of the 2012 nano and the 2015 and 2019 touch (all but the grey ones, whose fronts are black)
    const string WhiteFront = "#F3F3F5";
    static IpodColor Front(IpodColor c) => c with { Bezel = WhiteFront };
    static readonly IpodColor WSilver = Front(TSilver5), WGold = Front(TGold), WPink = Front(TPink), WBlue = Front(TBlue), WRed = Front(TRed), WYellow = Front(TYellow);

    static readonly IpodRect NanoScreen = new(0.1125, 0.088, 0.8875, 0.5245), ClassicScreen = new(0.093, 0.052, 0.907, 0.4166), NanoTall = new(0.105, 0.06, 0.895, 0.51),
        SlimScreen = new(0.125, 0.06, 0.875, 0.317), Mono1 = new(0.15, 0.06, 0.85, 0.396), Mono4 = new(0.171, 0.07, 0.829, 0.384), MiniScreen = new(0.175, 0.06, 0.825, 0.349);

    static IpodModel Click(string id, string name, string group, int gen, int year, IpodFamily fam, double aspect, IpodRect screen, double wcy, double wr, double radius, double bezel,
        IpodColor[] colors, string blurb, bool portrait = false, IpodControls controls = IpodControls.ClickWheel) =>
        new(id, name, fam, aspect, screen, 0.5, wcy, wr, radius, bezel, colors, portrait, controls, year, blurb, false, group, gen, false);

    static IpodModel TouchModel(string id, string name, string group, int gen, int year, double aspect, IpodRect screen, double radius, IpodColor[] colors, string blurb, bool home = true) =>
        new(id, name, IpodFamily.Touch, aspect, screen, 0.5, 0.5, 0, radius, 0.02, colors, true, IpodControls.ClickWheel, year, blurb, true, group, gen, home);

    public static readonly IReadOnlyList<IpodModel> All =
    [
        Click("ipod1", "Classic (1st gen)", Classic, 1, 2001, IpodFamily.Mono, 0.6, Mono1, 0.7, 0.36, 0.07, 0.014, [Cream], "The original: 5 GB, mechanical scroll wheel and a mono screen.", controls: IpodControls.ScrollWheel),
        Click("ipod2", "Classic (2nd gen)", Classic, 2, 2002, IpodFamily.Mono, 0.6, Mono1, 0.7, 0.36, 0.07, 0.014, [Cream], "Up to 20 GB and Windows support, with a touch-sensitive wheel.", controls: IpodControls.TouchWheel),
        // (the 3rd generation's wheel is smaller and lower than the click wheel's: the row of buttons sits between it and the screen)
        Click("ipod3", "Classic (3rd gen)", Classic, 3, 2003, IpodFamily.Mono, 0.605, Mono4, 0.735, 0.275, 0.1, 0.012, [White], "Thinner, with a touch-sensitive wheel and dock connector.", controls: IpodControls.TouchRow),
        Click("ipod4", "Classic (4th gen)", Classic, 4, 2004, IpodFamily.Mono, 0.597, Mono4, 0.70, 0.31, 0.105, 0.012, [White, U2], "The buttons move into the wheel. Mono screen, plus a black-and-red edition."),
        Click("video5", "Video (5th gen)", Classic, 5, 2005, IpodFamily.Video, 0.597, ClassicScreen, 0.703, 0.335, 0.1, 0.014, [White, Black(false)], "Colour 2.5\" screen and video playback."),
        Click("classic6", "Classic (6th gen)", Classic, 6, 2007, IpodFamily.Nano, 0.597, ClassicScreen, 0.703, 0.335, 0.1, 0.014, [Silver, Black(true)], "All-metal 160 GB classic with the modern menus and covers."),
        Click("classic7", "Classic (7th gen)", Classic, 7, 2009, IpodFamily.Nano, 0.597, ClassicScreen, 0.703, 0.335, 0.1, 0.014, [Silver, Black(true)], "The last classic: 160 GB, thinner, same great menus."),
        Click("mini", "Mini (1st gen)", Mini, 1, 2004, IpodFamily.Mono, 0.556, MiniScreen, 0.665, 0.35, 0.06, 0.012,
            [Mini1("Silver", "#B4B7BD"), Mini1("Blue", "#8DB5DA"), Mini1("Green", "#A5C98E"), Mini1("Pink", "#E3A5C3"), Mini1("Gold", "#D2BA7E")], "Small aluminium body in five colours."),
        Click("mini2", "Mini (2nd gen)", Mini, 2, 2005, IpodFamily.Mono, 0.556, MiniScreen, 0.665, 0.35, 0.06, 0.012,
            [Mini2("Silver", "#B4B7BD"), Mini2("Blue", "#3F8FD6"), Mini2("Green", "#5DB83C"), Mini2("Pink", "#E7609F")], "Longer battery life, brighter colours and a wheel lettered to match."),
        Click("nano1", "Nano (1st gen)", Nano, 1, 2005, IpodFamily.Video, 0.457, SlimScreen, 0.66, 0.32, 0.1, 0.02, [White, Black(false)], "Pencil-thin flash player that replaced the mini."),
        Click("nano2", "Nano (2nd gen)", Nano, 2, 2006, IpodFamily.Video, 0.451, SlimScreen, 0.66, 0.32, 0.065, 0.02, [Silver, Blue, Green, Pink, Red, Black(false)], "Anodised aluminium in six colours, black among them."),
        Click("nano3", "Nano (3rd gen)", Nano, 3, 2007, IpodFamily.Nano, 0.751, NanoScreen, 0.777, 0.245, 0.1, 0.03, [Silver, Black(true), Blue, Green, Red], "The squat \"fatty\" nano with the menus and preview pane."),
        Click("nano4", "Nano (4th gen)", Nano, 4, 2008, IpodFamily.Nano, 0.43, NanoTall, 0.745, 0.33, 0.055, 0.02, [Silver, Black(true), Purple, Blue, Green, Yellow, Orange, Red, Pink], "Tall and curved, with a portrait screen.", portrait: true),
        Click("nano5", "Nano (5th gen)", Nano, 5, 2009, IpodFamily.Nano, 0.43, new IpodRect(0.105, 0.055, 0.895, 0.585), 0.775, 0.33, 0.055, 0.02, [Silver, Black(true), Purple, Blue, Green, Yellow, Orange, Red, Pink], "Adds a video camera. Nine colours.", portrait: true),
        TouchModel("nano6", "Nano (6th gen)", Nano, 6, 2010, 0.94, new IpodRect(0.13, 0.1522, 0.87, 0.8478), 0.12,
            [TouchSilver, TouchBlack, TouchMetal("Blue", "#6FA6D8"), TouchMetal("Green", "#83BE62"), TouchMetal("Orange", "#E48A3C"), TouchMetal("Pink", "#E9A6B4"), TouchMetal("Red", "#C8323C")], "A tiny multi-touch clip. No wheel at all.", home: false),
        TouchModel("nano7", "Nano (7th gen)", Nano, 7, 2012, 0.518, new IpodRect(0.119, 0.083, 0.881, 0.79349), 0.13,
            [WSilver, TSlate, Front(TouchMetal("Blue", "#6FA6D8")), Front(TouchMetal("Purple", "#9B7CC3")), WPink, WYellow, WRed], "Tall multi-touch nano with a Home button."),
        TouchModel("touch1", "Touch (1st gen)", TouchGroup, 1, 2007, 0.555, new IpodRect(0.1, 0.125, 0.9, 0.8), 0.1, [TouchSilver], "The first touch model, with multi-touch and Wi-Fi."),
        TouchModel("touch2", "Touch (2nd gen)", TouchGroup, 2, 2008, 0.55, new IpodRect(0.1, 0.125, 0.9, 0.8), 0.11, [TouchSilver], "Built-in speaker and apps."),
        TouchModel("touch3", "Touch (3rd gen)", TouchGroup, 3, 2009, 0.55, new IpodRect(0.1, 0.125, 0.9, 0.8), 0.11, [TouchSilver], "Faster, with voice control."),
        TouchModel("touch4", "Touch (4th gen)", TouchGroup, 4, 2010, 0.53, new IpodRect(0.09, 0.125, 0.91, 0.8), 0.12, [TouchBlack, TouchWhite], "Sharp display and cameras."),
        TouchModel("touch5", "Touch (5th gen)", TouchGroup, 5, 2012, 0.475, new IpodRect(0.06, 0.115, 0.94, 0.855), 0.13, [TSilver5, TSlate, TPink, TYellow, TBlue, TRed], "4-inch screen, colours and a loop."),
        TouchModel("touch6", "Touch (6th gen)", TouchGroup, 6, 2015, 0.475, new IpodRect(0.07425, 0.14104, 0.92575, 0.85896), 0.13, [TSlate, WSilver, WGold, WPink, WBlue, WRed], "A faster chip and streaming."),
        TouchModel("touch7", "Touch (7th gen)", TouchGroup, 7, 2019, 0.475, new IpodRect(0.07425, 0.14104, 0.92575, 0.85896), 0.13, [TSlate, WSilver, WGold, WPink, WBlue, WRed], "The last one: a faster chip and up to 256 GB."),
    ];

    public static IpodModel Get(string? id) => All.FirstOrDefault(m => m.Id == id) ?? All.First(m => m.Id == DefaultId);
    public static IEnumerable<IpodModel> InGroup(string group) => All.Where(m => m.Group == group);

    /// <summary>The logical pixels of the screen: 160x128 for the mono models (the minis 138x110), 176x132 for the first two nanos, 320x240 for the rest, 240x320 for the
    /// tall nanos in the device look (240x376 for the 5th generation, whose 2.2" screen is taller than the 4th's 2").</summary>
    public static IpodScreenSize ScreenSize(IpodModel m, bool deviceLook) =>
        deviceLook && m.Portrait ? new(240, m.Id == "nano5" ? 376 : 320) : m.Group == Mini ? new(138, 110) : m.Family == IpodFamily.Mono ? new(160, 128)
        : m.Id is "nano1" or "nano2" ? new(176, 132) : new(320, 240);
}
