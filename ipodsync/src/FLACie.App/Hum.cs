using FLACie.Core;

namespace FLACie.Server;

/// <summary>Hum to search, for "What's this song?" (HumService on the server). Without a helper that answers there is no "Hum it".</summary>
public interface IHum
{
    bool Ready(UserSession s);
}
