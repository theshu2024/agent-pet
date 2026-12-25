using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;

namespace AgentPetWin;

public partial class MainWindow : Window
{
    private const int GwlExStyle = -20;
    private const int WsExToolWindow = 0x00000080;

    [DllImport("user32.dll")]
    private static extern int GetWindowLong(IntPtr hwnd, int index);

    [DllImport("user32.dll")]
    private static extern int SetWindowLong(IntPtr hwnd, int index, int newStyle);

    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private readonly Dictionary<string, PetEntity> _cache = new();
    private readonly bool _standalone;
    private readonly bool _startHidden;
    private Point? _mouseDownScreen;
    private bool _didDrag;
    private CancellationTokenSource? _previewCts;

    public MainWindow()
    {
        InitializeComponent();
        var cmdArgs = Environment.GetCommandLineArgs();
        _standalone = cmdArgs.Contains("--standalone");
        _startHidden = cmdArgs.Contains("--start-hidden") && !_standalone;

        if (!_startHidden)
        {
            var primary = new PetEntity("deepseek-harness", "DS", Color.FromRgb(56, 189, 248), 0);
            _cache[primary.Id] = primary;
            PetCanvas.Pets = new List<PetEntity> { primary };
        }
        else
        {
            PetCanvas.Pets = new List<PetEntity>();
            Visibility = Visibility.Hidden;
        }

        SourceInitialized += (_, _) =>
        {
            // Keep out of Alt+Tab / taskbar while staying floating on desktop
            var hwnd = new WindowInteropHelper(this).Handle;
            var style = GetWindowLong(hwnd, GwlExStyle);
            SetWindowLong(hwnd, GwlExStyle, style | WsExToolWindow);

            var area = SystemParameters.WorkArea;
            Left = area.Right - Width - 20;
            Top = area.Bottom - Height - 18;
        };

        ContextMenu = BuildContextMenu();
        MouseLeftButtonDown += OnMouseDown;
        MouseMove += OnMouseMove;
        MouseLeftButtonUp += OnMouseUp;

        CompositionTarget.Rendering += (_, _) =>
        {
            if (IsVisible && PetCanvas.Pets.Count > 0)
            {
                PetCanvas.Tick(_clock.Elapsed.TotalSeconds);
            }
        };
        Task.Run(ReadStdinLoop);
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        _mouseDownScreen = PointToScreen(e.GetPosition(this));
        _didDrag = false;
        CaptureMouse();
    }

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (e.LeftButton != MouseButtonState.Pressed || !_mouseDownScreen.HasValue) return;
        var current = PointToScreen(e.GetPosition(this));
        var dx = current.X - _mouseDownScreen.Value.X;
        var dy = current.Y - _mouseDownScreen.Value.Y;
        if (Math.Sqrt(dx * dx + dy * dy) > 4.0) _didDrag = true;
        if (_didDrag)
        {
            Left += dx;
            Top += dy;
            _mouseDownScreen = current;
        }
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        ReleaseMouseCapture();
        if (!_didDrag)
        {
            TriggerPetted();
        }
        _mouseDownScreen = null;
        _didDrag = false;
    }

    private void TriggerPetted()
    {
        PetCanvas.PettedUntil = DateTime.UtcNow.AddSeconds(2.4);
        var ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        try
        {
            Console.Out.WriteLine($"{{\"kind\":\"petted\",\"timestamp\":{ts}}}");
            Console.Out.Flush();
        }
        catch
        {
            // ignore broken stdout pipe
        }
    }

    private ContextMenu BuildContextMenu()
    {
        var menu = new ContextMenu();

        var petItem = new MenuItem { Header = "摸摸小猫 (Pet)" };
        petItem.Click += (_, _) => TriggerPetted();
        menu.Items.Add(petItem);

        var previewMulti = new MenuItem { Header = "多宠品字型编队演示 (Preview Multi-Pet)" };
        previewMulti.Click += (_, _) => PlayMultiPreview();
        menu.Items.Add(previewMulti);

        menu.Items.Add(new Separator());

        var bubbleItem = new MenuItem { Header = "显示状态文案标签", IsCheckable = true, IsChecked = PetCanvas.ShowBubble };
        bubbleItem.Click += (_, _) => PetCanvas.ShowBubble = bubbleItem.IsChecked;
        menu.Items.Add(bubbleItem);

        var badgeItem = new MenuItem { Header = "显示工位身份标识", IsCheckable = true, IsChecked = PetCanvas.AlwaysShowBadge };
        badgeItem.Click += (_, _) => PetCanvas.AlwaysShowBadge = badgeItem.IsChecked;
        menu.Items.Add(badgeItem);

        var topItem = new MenuItem { Header = "窗口始终置顶", IsCheckable = true, IsChecked = Topmost };
        topItem.Click += (_, _) => Topmost = topItem.IsChecked;
        menu.Items.Add(topItem);

        menu.Items.Add(new Separator());

        var quitItem = new MenuItem { Header = "退出小宠物 (Quit)" };
        quitItem.Click += (_, _) => Application.Current.Shutdown();
        menu.Items.Add(quitItem);

        return menu;
    }

    private void ApplyMessage(IncomingMessage msg)
    {
        switch (msg.Kind)
        {
            case "roster":
                _previewCts?.Cancel();
                if (msg.Pets == null || msg.Pets.Count == 0)
                {
                    PetCanvas.Pets = new List<PetEntity>();
                    Hide();
                    return;
                }
                PetCanvas.FormationScale = msg.FormationScale ?? 1.0;
                var next = new List<PetEntity>();
                for (var i = 0; i < msg.Pets.Count; i++)
                {
                    var item = msg.Pets[i];
                    var action = PetActionMetadata.Parse(item.State);
                    if (!_cache.TryGetValue(item.Id, out var entity))
                    {
                        entity = new PetEntity(
                            item.Id,
                            item.Badge ?? item.Id[..Math.Min(2, item.Id.Length)].ToUpperInvariant(),
                            PetActionMetadata.ColorFromHex(item.ColorHex, Color.FromRgb(56, 189, 248)),
                            i * 1.37);
                        _cache[item.Id] = entity;
                    }
                    entity.Badge = item.Badge ?? entity.Badge;
                    if (!string.IsNullOrEmpty(item.ColorHex))
                        entity.BrandColor = PetActionMetadata.ColorFromHex(item.ColorHex, entity.BrandColor);
                    entity.Action = action;
                    entity.Caption = item.Caption ?? PetActionMetadata.DefaultCaption(action);
                    entity.TargetX = item.SlotX ?? 0;
                    entity.TargetY = item.SlotY ?? 0;
                    next.Add(entity);
                }
                PetCanvas.Pets = next;
                if (!IsVisible) Show();
                break;

            case "state":
                _previewCts?.Cancel();
                if (!_cache.TryGetValue("deepseek-harness", out var primary))
                {
                    primary = new PetEntity("deepseek-harness", "DS", Color.FromRgb(56, 189, 248), 0);
                    _cache[primary.Id] = primary;
                }
                var parsed = PetActionMetadata.Parse(msg.State);
                primary.Action = parsed;
                primary.Caption = msg.Caption ?? PetActionMetadata.DefaultCaption(parsed);
                primary.TargetX = 0;
                primary.TargetY = 0;
                PetCanvas.FormationScale = 1.0;
                PetCanvas.Pets = new List<PetEntity> { primary };
                if (!IsVisible) Show();
                break;

            case "hide":
                _previewCts?.Cancel();
                PetCanvas.Pets = new List<PetEntity>();
                Hide();
                break;

            case "config":
                if (msg.ShowBubble.HasValue) PetCanvas.ShowBubble = msg.ShowBubble.Value;
                if (msg.AlwaysShowBadge.HasValue) PetCanvas.AlwaysShowBadge = msg.AlwaysShowBadge.Value;
                if (msg.AlwaysOnTop.HasValue) Topmost = msg.AlwaysOnTop.Value;
                if (msg.Scale.HasValue) PetCanvas.UserScale = Math.Clamp(msg.Scale.Value, 0.7, 1.5);
                break;

            case "pet":
                TriggerPetted();
                break;

            case "quit":
                Application.Current.Shutdown();
                break;
        }
    }

    private async void PlayMultiPreview()
    {
        _previewCts?.Cancel();
        _previewCts = new CancellationTokenSource();
        var ct = _previewCts.Token;

        try
        {
            ApplyMessage(new IncomingMessage
            {
                Kind = "roster",
                FormationScale = 0.60,
                Pets = new List<IncomingPetSlot>
                {
                    new() { Id = "workbuddy", Badge = "WB", ColorHex = "#8B5CF6", State = "waiting_approval", SlotX = 0, SlotY = -40 },
                    new() { Id = "deepseek-harness", Badge = "DS", ColorHex = "#3B82F6", State = "thinking", SlotX = -48, SlotY = 34 },
                    new() { Id = "doubao-work", Badge = "豆包", ColorHex = "#0EA5E9", State = "searching", SlotX = 48, SlotY = 34 },
                }
            });
            await Task.Delay(3500, ct);

            ApplyMessage(new IncomingMessage
            {
                Kind = "roster",
                FormationScale = 1.0,
                Pets = new List<IncomingPetSlot>
                {
                    new() { Id = "deepseek-harness", Badge = "DS", ColorHex = "#38BDF8", State = "idle", SlotX = 0, SlotY = 0 },
                }
            });
        }
        catch (TaskCanceledException)
        {
        }
    }

    private void ReadStdinLoop()
    {
        try
        {
            string? line;
            while ((line = Console.In.ReadLine()) != null)
            {
                var trimmed = line.Trim();
                if (string.IsNullOrEmpty(trimmed)) continue;
                try
                {
                    var msg = JsonSerializer.Deserialize<IncomingMessage>(trimmed);
                    if (msg != null)
                    {
                        Dispatcher.BeginInvoke(() => ApplyMessage(msg));
                    }
                }
                catch
                {
                    // ignore malformed line
                }
            }
        }
        catch (IOException)
        {
        }

        if (!_standalone)
        {
            Dispatcher.BeginInvoke(() => Application.Current.Shutdown());
        }
    }
}
