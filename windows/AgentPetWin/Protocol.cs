using System.Text.Json.Serialization;
using System.Windows.Media;

namespace AgentPetWin;

public enum PetAction
{
    Idle,
    Listening,
    Thinking,
    WaitingApproval,
    Reading,
    Searching,
    Coding,
    RunningCmd,
    Delegating,
    UsingTool,
    Responding,
    Done,
    Error,
    Sleeping
}

public static class PetActionMetadata
{
    public static PetAction Parse(string? raw) => raw?.Trim().ToLowerInvariant() switch
    {
        "listening" => PetAction.Listening,
        "thinking" => PetAction.Thinking,
        "waiting_approval" => PetAction.WaitingApproval,
        "reading" => PetAction.Reading,
        "searching" => PetAction.Searching,
        "coding" => PetAction.Coding,
        "running_cmd" => PetAction.RunningCmd,
        "delegating" => PetAction.Delegating,
        "using_tool" => PetAction.UsingTool,
        "responding" => PetAction.Responding,
        "done" => PetAction.Done,
        "error" => PetAction.Error,
        "sleeping" => PetAction.Sleeping,
        _ => PetAction.Idle,
    };

    public static string DefaultCaption(PetAction action) => action switch
    {
        PetAction.Listening => "收到指令！",
        PetAction.Thinking => "烧脑思考中...",
        PetAction.WaitingApproval => "等你授权哦~",
        PetAction.Reading => "翻阅资料中...",
        PetAction.Searching => "雷达检索中...",
        PetAction.Coding => "疯狂敲代码中...",
        PetAction.RunningCmd => "执行命令中...",
        PetAction.Delegating => "召唤分身协作...",
        PetAction.UsingTool => "调用工具中...",
        PetAction.Responding => "整理回复中...",
        PetAction.Done => "搞定啦！",
        PetAction.Error => "哎呀，卡壳了！",
        _ => "",
    };

    public static (double R, double G, double B) AccentRgb(PetAction action) => action switch
    {
        PetAction.Listening => (0.38, 0.86, 0.99),
        PetAction.Thinking => (0.99, 0.80, 0.18),
        PetAction.WaitingApproval => (0.99, 0.58, 0.18),
        PetAction.Reading => (0.34, 0.82, 0.99),
        PetAction.Searching => (0.20, 0.86, 0.82),
        PetAction.Coding => (0.68, 0.55, 0.99),
        PetAction.RunningCmd => (0.22, 0.88, 0.58),
        PetAction.Delegating => (0.96, 0.52, 0.82),
        PetAction.UsingTool => (0.98, 0.64, 0.26),
        PetAction.Responding => (0.20, 0.84, 0.62),
        PetAction.Done => (0.29, 0.88, 0.50),
        PetAction.Error => (0.98, 0.44, 0.52),
        PetAction.Sleeping => (0.58, 0.64, 0.74),
        _ => (0.22, 0.74, 0.97),
    };

    public static Color ColorFromHex(string? hex, Color fallback)
    {
        if (string.IsNullOrWhiteSpace(hex)) return fallback;
        var clean = hex.Trim().TrimStart('#');
        if (clean.Length != 6) return fallback;
        if (byte.TryParse(clean[..2], System.Globalization.NumberStyles.HexNumber, null, out var r) &&
            byte.TryParse(clean[2..4], System.Globalization.NumberStyles.HexNumber, null, out var g) &&
            byte.TryParse(clean[4..6], System.Globalization.NumberStyles.HexNumber, null, out var b))
        {
            return Color.FromRgb(r, g, b);
        }
        return fallback;
    }
}

public sealed class IncomingPetSlot
{
    [JsonPropertyName("id")] public string Id { get; set; } = "deepseek-harness";
    [JsonPropertyName("source")] public string? Source { get; set; }
    [JsonPropertyName("label")] public string? Label { get; set; }
    [JsonPropertyName("badge")] public string? Badge { get; set; }
    [JsonPropertyName("colorHex")] public string? ColorHex { get; set; }
    [JsonPropertyName("state")] public string? State { get; set; }
    [JsonPropertyName("caption")] public string? Caption { get; set; }
    [JsonPropertyName("slotX")] public double? SlotX { get; set; }
    [JsonPropertyName("slotY")] public double? SlotY { get; set; }
}

public sealed class IncomingMessage
{
    [JsonPropertyName("kind")] public string Kind { get; set; } = "";
    [JsonPropertyName("state")] public string? State { get; set; }
    [JsonPropertyName("caption")] public string? Caption { get; set; }
    [JsonPropertyName("formationScale")] public double? FormationScale { get; set; }
    [JsonPropertyName("pets")] public List<IncomingPetSlot>? Pets { get; set; }
    [JsonPropertyName("showBubble")] public bool? ShowBubble { get; set; }
    [JsonPropertyName("alwaysShowBadge")] public bool? AlwaysShowBadge { get; set; }
    [JsonPropertyName("alwaysOnTop")] public bool? AlwaysOnTop { get; set; }
    [JsonPropertyName("scale")] public double? Scale { get; set; }
}
