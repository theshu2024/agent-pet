using System.Globalization;
using System.Windows;
using System.Windows.Media;

namespace AgentPetWin;

public sealed class PetEntity
{
    public string Id { get; }
    public string Badge { get; set; }
    public Color BrandColor { get; set; }
    public PetAction Action { get; set; } = PetAction.Idle;
    public string Caption { get; set; } = "";
    public double TargetX { get; set; }
    public double TargetY { get; set; }
    public double PhaseOffset { get; set; }
    public CatRigAnimator Rig { get; } = new();

    public PetEntity(string id, string badge, Color brandColor, double phaseOffset)
    {
        Id = id;
        Badge = badge;
        BrandColor = brandColor;
        PhaseOffset = phaseOffset;
    }
}

public sealed class CyberCatCanvas : FrameworkElement
{
    private static readonly Color FurDark = Color.FromRgb(28, 36, 61);
    private static readonly Color FurMid = Color.FromRgb(41, 51, 84);
    private static readonly Color OutlineColor = Color.FromRgb(10, 15, 31);
    private static readonly Color NeonCyan = Color.FromRgb(56, 199, 252);
    private static readonly Color NeonPink = Color.FromRgb(245, 115, 181);
    private static readonly Color NeonViolet = Color.FromRgb(166, 140, 250);
    private static readonly Color NeonEmerald = Color.FromRgb(56, 224, 148);
    private static readonly Color NeonGold = Color.FromRgb(252, 214, 61);
    private static readonly Color NeonOrange = Color.FromRgb(252, 148, 46);
    private static readonly Color PillBg = Color.FromArgb(234, 15, 23, 43);

    public List<PetEntity> Pets { get; set; } = new();
    public double FormationScale { get; set; } = 1.0;
    public double UserScale { get; set; } = 1.0;
    public bool ShowBubble { get; set; } = true;
    public bool AlwaysShowBadge { get; set; }
    public DateTime PettedUntil { get; set; } = DateTime.MinValue;

    private double _currentTime;

    public bool IsPetted => DateTime.UtcNow < PettedUntil;

    public void Tick(double seconds)
    {
        _currentTime = seconds;
        var petted = IsPetted;
        foreach (var pet in Pets)
        {
            pet.Rig.Step(seconds, pet.Action, petted, pet.TargetX, pet.TargetY, FormationScale, pet.PhaseOffset);
        }
        InvalidateVisual();
    }

    protected override void OnRender(DrawingContext dc)
    {
        base.OnRender(dc);
        var centerX = ActualWidth * 0.5;
        var centerY = ActualHeight * 0.52;
        var showBadge = Pets.Count > 1 || AlwaysShowBadge;
        var petted = IsPetted;
        var dpi = VisualTreeHelper.GetDpi(this).PixelsPerDip;

        dc.PushTransform(new ScaleTransform(UserScale, UserScale, centerX, centerY));
        foreach (var pet in Pets)
        {
            var rig = pet.Rig;
            var px = centerX + rig.PosX;
            var py = centerY + rig.PosY;

            dc.PushOpacity(Math.Clamp(rig.SlotOpacity, 0, 1));
            dc.PushTransform(new TranslateTransform(px, py));
            dc.PushTransform(new ScaleTransform(rig.SlotScale, rig.SlotScale));

            DrawSingleCyberCat(dc, pet, _currentTime + pet.PhaseOffset, petted, showBadge, dpi);

            dc.Pop();
            dc.Pop();
            dc.Pop();
        }
        dc.Pop();
    }

    private void DrawSingleCyberCat(DrawingContext dc, PetEntity pet, double time, bool isPetted, bool showBadge, double dpi)
    {
        var rig = pet.Rig;
        var glow = rig.GlowColor;
        var baseY = 58.0;
        var cx = rig.BodyX;

        var pulse = rig.TransitionPulse;
        var squashX = rig.BodyScaleX * (1.0 + 0.09 * Math.Sin(pulse * Math.PI));
        var squashY = rig.BodyScaleY * (1.0 - 0.08 * Math.Sin(pulse * Math.PI));

        // 1. Ground Shadow
        var lift = Math.Max(0.68, 1.0 + rig.BodyY / 42.0);
        var shW = 44.0 * lift * Math.Max(1.0, squashX * 0.98);
        var shH = 7.0 * lift;
        dc.DrawEllipse(
            new SolidColorBrush(Color.FromArgb(84, 0, 0, 0)),
            new Pen(new SolidColorBrush(Color.FromArgb(95, glow.R, glow.G, glow.B)), 1.4),
            new Point(cx, baseY + 12), shW, shH);

        // Attention ring on waiting_approval
        var aprW = rig.PropWeight[PropKind.ApprovalShield];
        if (aprW > 0.01)
        {
            var phase = (time % 1.5) / 1.5;
            var alpha = (byte)Math.Clamp((1.0 - phase) * 165 * aprW, 0, 255);
            dc.DrawEllipse(
                null,
                new Pen(new SolidColorBrush(Color.FromArgb(alpha, NeonOrange.R, NeonOrange.G, NeonOrange.B)), 1.8),
                new Point(cx, baseY + 12), 42 + phase * 22, 7 + phase * 5);
        }

        // 2. Animated Tail
        var tailSpeed = (isPetted || pet.Action == PetAction.Done) ? 8.2 : (pet.Action == PetAction.Sleeping ? 1.0 : 3.2);
        var tailSwing = Math.Sin(time * tailSpeed) * (pet.Action == PetAction.Sleeping ? 3.5 : 10.5);
        var tailStart = new Point(cx + 25 * squashX, baseY - 12 + rig.BodyY * 0.75);
        var tailTip = new Point(cx + 52 + tailSwing, baseY - (pet.Action == PetAction.Sleeping ? 24 : 46) + rig.BodyY * 0.6);
        var tailGeo = new PathGeometry(new[]
        {
            new PathFigure(tailStart, new[]
            {
                new BezierSegment(
                    new Point(cx + 49, tailStart.Y + 2),
                    new Point(cx + 56 + tailSwing * 0.55, (tailStart.Y + tailTip.Y) * 0.5),
                    tailTip, true)
            }, false)
        });
        dc.DrawGeometry(null, new Pen(new SolidColorBrush(OutlineColor), 11) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, tailGeo);
        dc.DrawGeometry(null, new Pen(new SolidColorBrush(FurDark), 7.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, tailGeo);
        dc.DrawEllipse(new SolidColorBrush(glow), null, tailTip, 4.5, 4.5);

        // 3. Body Group
        dc.PushTransform(new TranslateTransform(cx, baseY - 10 + rig.BodyY));
        dc.PushTransform(new RotateTransform(rig.BodyTilt));
        dc.PushTransform(new ScaleTransform(squashX, squashY));

        dc.DrawRoundedRectangle(new SolidColorBrush(FurDark), new Pen(new SolidColorBrush(OutlineColor), 2.2), new Rect(-31, -34, 62, 48), 24, 24);
        dc.DrawRoundedRectangle(new SolidColorBrush(FurMid), null, new Rect(-17, -22, 34, 28), 14, 14);
        dc.DrawRoundedRectangle(new SolidColorBrush(pet.BrandColor), null, new Rect(-23, -32, 46, 7), 3.5, 3.5);
        dc.DrawEllipse(Brushes.White, null, new Point(0, -24), 4, 4);

        dc.Pop();
        dc.Pop();
        dc.Pop();

        // 4. Head Group
        var headCenter = new Point(cx + rig.HeadX, baseY - 60 + rig.BodyY * 0.72 + rig.HeadY);
        dc.PushTransform(new TranslateTransform(headCenter.X, headCenter.Y));
        dc.PushTransform(new RotateTransform(rig.HeadTilt));

        DrawEar(dc, -20, -18, rig.EarLeftDeg, false, glow);
        DrawEar(dc, 20, -18, rig.EarRightDeg, true, glow);

        dc.DrawRoundedRectangle(new SolidColorBrush(FurMid), new Pen(new SolidColorBrush(OutlineColor), 2.2), new Rect(-35, -28, 70, 54), 24, 24);
        dc.DrawRoundedRectangle(new SolidColorBrush(pet.BrandColor), null, new Rect(-8, -24, 16, 3.5), 2, 2);
        dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(12, 20, 41)), new Pen(new SolidColorBrush(Color.FromArgb(140, glow.R, glow.G, glow.B)), 1.1), new Rect(-27, -12, 54, 22), 10, 10);

        DrawEyes(dc, pet.Action, isPetted, time, glow);

        // Whiskers & Nose
        var wPen = new Pen(new SolidColorBrush(Color.FromArgb(155, glow.R, glow.G, glow.B)), 1.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
        foreach (var s in new[] { -1.0, 1.0 })
        {
            dc.DrawLine(wPen, new Point(s * 30, 2), new Point(s * 42, -1));
            dc.DrawLine(wPen, new Point(s * 30, 7), new Point(s * 41, 9));
        }
        dc.DrawEllipse(new SolidColorBrush(NeonPink), null, new Point(0, 10.5), 3, 2);

        dc.Pop();
        dc.Pop();

        // 5. Desk Props (Keyboard / Terminal / HoloBook)
        if (rig.PropWeight[PropKind.Keyboard] > 0.02)
            DrawDeck(dc, cx, baseY - 3 + rig.BodyY * 0.4, rig.PropWeight[PropKind.Keyboard], NeonCyan, NeonViolet, false, dpi);
        if (rig.PropWeight[PropKind.Terminal] > 0.02)
            DrawDeck(dc, cx, baseY - 3 + rig.BodyY * 0.4, rig.PropWeight[PropKind.Terminal], NeonEmerald, NeonCyan, true, dpi);
        if (rig.PropWeight[PropKind.HoloBook] > 0.02)
            DrawHoloBook(dc, cx, baseY - 12 + rig.BodyY * 0.5, rig.PropWeight[PropKind.HoloBook]);

        // 6. Articulated Paws
        var pawY = baseY + rig.BodyY * 0.65;
        var lp = new Rect(cx + rig.LeftPawX - 7.5, pawY + rig.LeftPawY - 5.5, 15, 11);
        var rp = new Rect(cx + rig.RightPawX - 7.5, pawY + rig.RightPawY - 5.5, 15, 11);
        var pawBrush = new SolidColorBrush(FurMid);
        var pawPen = new Pen(new SolidColorBrush(OutlineColor), 1.8);
        dc.DrawRoundedRectangle(pawBrush, pawPen, lp, 5.5, 5.5);
        dc.DrawRoundedRectangle(pawBrush, pawPen, rp, 5.5, 5.5);

        // 7. Floating Overlay Props (Lightbulb / Approval Shield / Hearts / Zzz / Error)
        if (rig.PropWeight[PropKind.Lightbulb] > 0.02)
            DrawFloatingGlyphBadge(dc, cx + 44, headCenter.Y - 26 + Math.Sin(time * 3.6) * 3, "💡", NeonGold, rig.PropWeight[PropKind.Lightbulb], dpi);
        if (rig.PropWeight[PropKind.ApprovalShield] > 0.02)
            DrawFloatingGlyphBadge(dc, cx + 46, headCenter.Y - 18 + Math.Sin(time * 4.5) * 3.5, "?", NeonOrange, rig.PropWeight[PropKind.ApprovalShield], dpi);
        if (rig.PropWeight[PropKind.RadarGlass] > 0.02)
            DrawFloatingGlyphBadge(dc, cx - 44, headCenter.Y - 6 + Math.Sin(time * 3.0) * 4, "🔍", Color.FromRgb(51, 219, 209), rig.PropWeight[PropKind.RadarGlass], dpi);
        if (rig.PropWeight[PropKind.Hearts] > 0.02)
            DrawFloatingGlyphBadge(dc, cx, headCenter.Y - 40 - ((time * 24) % 16), "♥", NeonPink, rig.PropWeight[PropKind.Hearts], dpi);
        if (rig.PropWeight[PropKind.Sparkles] > 0.02)
            DrawFloatingGlyphBadge(dc, cx + 38, headCenter.Y - 28, "✦", NeonGold, rig.PropWeight[PropKind.Sparkles], dpi);
        if (rig.PropWeight[PropKind.Zzz] > 0.02)
            DrawFloatingGlyphBadge(dc, cx + 34, headCenter.Y - 24 - ((time * 12) % 14), "Zzz", NeonCyan, rig.PropWeight[PropKind.Zzz], dpi);
        if (rig.PropWeight[PropKind.ErrorBadge] > 0.02)
            DrawFloatingGlyphBadge(dc, cx + 42, headCenter.Y - 24, "!", Color.FromRgb(250, 112, 133), rig.PropWeight[PropKind.ErrorBadge], dpi);

        // 8. Top Caption Pill
        var caption = isPetted ? "呼噜呼噜~ ♥" : pet.Caption;
        if (ShowBubble && !string.IsNullOrEmpty(caption))
        {
            DrawPill(dc, 0, -64, caption, isPetted ? NeonPink : glow, 11.5, dpi);
        }

        // 9. Bottom Identity Badge
        if (showBadge && !string.IsNullOrEmpty(pet.Badge))
        {
            DrawPill(dc, 0, baseY + 26, $"● {pet.Badge}", pet.BrandColor, 11.0, dpi);
        }
    }

    private static void DrawEar(DrawingContext dc, double x, double y, double deg, bool right, Color glow)
    {
        var s = right ? 1.0 : -1.0;
        dc.PushTransform(new TranslateTransform(x, y));
        dc.PushTransform(new RotateTransform(deg));
        var ear = new PathGeometry(new[]
        {
            new PathFigure(new Point(s * 8, 8), new[] { new LineSegment(new Point(s * 13, -24), true), new LineSegment(new Point(-s * 12, -6), true) }, true)
        });
        dc.DrawGeometry(new SolidColorBrush(FurDark), new Pen(new SolidColorBrush(OutlineColor), 2.2), ear);

        var inner = new PathGeometry(new[]
        {
            new PathFigure(new Point(s * 5, 4), new[] { new LineSegment(new Point(s * 9, -16), true), new LineSegment(new Point(-s * 7, -5), true) }, true)
        });
        dc.DrawGeometry(new SolidColorBrush(Color.FromArgb(200, glow.R, glow.G, glow.B)), null, inner);
        dc.Pop();
        dc.Pop();
    }

    private static void DrawEyes(DrawingContext dc, PetAction action, bool isPetted, double time, Color glow)
    {
        if (isPetted || action == PetAction.Done)
        {
            var pen = new Pen(new SolidColorBrush(glow), 2.8) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.0, 13.0 })
            {
                var geo = new PathGeometry(new[] { new PathFigure(new Point(x - 6, 1), new[] { new QuadraticBezierSegment(new Point(x, -8), new Point(x + 6, 1), true) }, false) });
                dc.DrawGeometry(null, pen, geo);
            }
            return;
        }
        if (action == PetAction.Sleeping)
        {
            var pen = new Pen(new SolidColorBrush(Color.FromArgb(170, NeonCyan.R, NeonCyan.G, NeonCyan.B)), 2.2) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.0, 13.0 })
                dc.DrawLine(pen, new Point(x - 6, 0), new Point(x + 6, 0));
            return;
        }
        if (action == PetAction.Error)
        {
            var pen = new Pen(new SolidColorBrush(Color.FromRgb(250, 112, 133)), 2.4) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.0, 13.0 })
            {
                dc.DrawLine(pen, new Point(x - 4.5, -5), new Point(x + 4.5, 4));
                dc.DrawLine(pen, new Point(x + 4.5, -5), new Point(x - 4.5, 4));
            }
            return;
        }

        var eyeColor = action == PetAction.WaitingApproval ? NeonOrange : (action == PetAction.Thinking ? NeonGold : glow);
        var brush = new SolidColorBrush(eyeColor);
        foreach (var x in new[] { -13.0, 13.0 })
        {
            dc.DrawRoundedRectangle(brush, null, new Rect(x - 5.5, -7, 11, 12), 4.5, 4.5);
            dc.DrawEllipse(Brushes.White, null, new Point(x - 1.5, -3.5), 2.2, 2.2);
        }
    }

    private static void DrawDeck(DrawingContext dc, double cx, double y, double weight, Color primary, Color secondary, bool isTerminal, double dpi)
    {
        dc.PushOpacity(weight);
        dc.DrawRoundedRectangle(new SolidColorBrush(PillBg), new Pen(new SolidColorBrush(primary), 1.5), new Rect(cx - 38, y - 10, 76, 20), 5, 5);
        if (isTerminal)
        {
            var ft = new FormattedText(">_", CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface("Consolas"), 10, new SolidColorBrush(primary), dpi);
            dc.DrawText(ft, new Point(cx - 30, y - 6));
        }
        else
        {
            for (var r = 0; r < 2; r++)
                for (var c = 0; c < 5; c++)
                    dc.DrawRoundedRectangle(new SolidColorBrush(secondary), null, new Rect(cx - 32 + c * 13, y - 6 + r * 7, 9.5, 4), 1, 1);
        }
        dc.Pop();
    }

    private static void DrawHoloBook(DrawingContext dc, double cx, double y, double weight)
    {
        dc.PushOpacity(weight);
        dc.DrawRoundedRectangle(new SolidColorBrush(PillBg), new Pen(new SolidColorBrush(NeonCyan), 1.4), new Rect(cx - 27, y - 15, 54, 30), 6, 6);
        for (var r = 0; r < 4; r++)
            dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromArgb(165, NeonCyan.R, NeonCyan.G, NeonCyan.B)), null, new Rect(cx - 19, y - 10 + r * 5.6, r == 3 ? 24 : 38, 2.2), 1, 1);
        dc.Pop();
    }

    private static void DrawFloatingGlyphBadge(DrawingContext dc, double x, double y, string glyph, Color color, double weight, double dpi)
    {
        dc.PushOpacity(weight);
        dc.DrawEllipse(new SolidColorBrush(Color.FromArgb(65, color.R, color.G, color.B)), new Pen(new SolidColorBrush(color), 1.5), new Point(x, y), 12, 12);
        var ft = new FormattedText(glyph, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface("Segoe UI"), 12, new SolidColorBrush(color), dpi);
        dc.DrawText(ft, new Point(x - ft.Width * 0.5, y - ft.Height * 0.5));
        dc.Pop();
    }

    private static void DrawPill(DrawingContext dc, double cx, double cy, string text, Color border, double fontSize, double dpi)
    {
        var ft = new FormattedText(text, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface(new FontFamily("Microsoft YaHei UI, Segoe UI"), FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal), fontSize, Brushes.White, dpi);
        var w = ft.Width + 20;
        var h = ft.Height + 8;
        dc.DrawRoundedRectangle(new SolidColorBrush(PillBg), new Pen(new SolidColorBrush(border), 1.3), new Rect(cx - w * 0.5, cy - h * 0.5, w, h), h * 0.5, h * 0.5);
        dc.DrawText(ft, new Point(cx - ft.Width * 0.5, cy - ft.Height * 0.5));
    }
}
