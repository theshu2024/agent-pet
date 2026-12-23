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
    private static readonly Color Ink = Color.FromRgb(74, 51, 38);
    private static readonly Color WoodLight = Color.FromRgb(224, 184, 135);
    private static readonly Color WoodMid = Color.FromRgb(199, 150, 102);
    private static readonly Color WoodDark = Color.FromRgb(158, 112, 71);
    private static readonly Color Cushion = Color.FromRgb(245, 232, 212);
    private static readonly Color BlushPink = Color.FromRgb(250, 153, 163);
    private static readonly Color PillBg = Color.FromArgb(238, 54, 38, 30);
    private static readonly Color RugFill = Color.FromArgb(215, 252, 242, 224);
    private static readonly Color RugBorder = Color.FromArgb(180, 199, 158, 112);

    public List<PetEntity> Pets { get; set; } = new();
    public double FormationScale { get; set; } = 1.0;
    public double UserScale { get; set; } = 1.0;
    public bool ShowBubble { get; set; } = true;
    public bool AlwaysShowBadge { get; set; } = true;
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

    private static (Color Primary, Color Belly, Color Stripe, Color EarInner, Color Paw) CoatFor(string id)
    {
        var lower = id.ToLowerInvariant();
        if (lower.Contains("codex") || lower == "cx")
            return (Color.FromRgb(72, 74, 87), Color.FromRgb(250, 247, 242), Color.FromRgb(48, 51, 61), Color.FromRgb(245, 184, 191), Color.FromRgb(250, 247, 242));
        if (lower.Contains("workbuddy") || lower == "wb")
            return (Color.FromRgb(194, 204, 219), Color.FromRgb(245, 247, 252), Color.FromRgb(143, 156, 176), Color.FromRgb(247, 189, 196), Color.FromRgb(242, 245, 250));
        if (lower.Contains("doubao") || lower.Contains("豆"))
            return (Color.FromRgb(245, 235, 219), Color.FromRgb(255, 252, 245), Color.FromRgb(173, 140, 112), Color.FromRgb(250, 191, 194), Color.FromRgb(255, 250, 242));
        // Default warm cream-ginger tabby (奶橘猫)
        return (Color.FromRgb(250, 217, 168), Color.FromRgb(255, 245, 227), Color.FromRgb(222, 153, 87), Color.FromRgb(250, 184, 189), Color.FromRgb(255, 242, 222));
    }

    protected override void OnRender(DrawingContext dc)
    {
        base.OnRender(dc);
        var centerX = ActualWidth * 0.5;
        var centerY = ActualHeight * 0.52;
        var isMulti = Pets.Count > 1;
        var showBadge = isMulti || AlwaysShowBadge;
        var petted = IsPetted;
        var dpi = VisualTreeHelper.GetDpi(this).PixelsPerDip;

        dc.PushTransform(new ScaleTransform(UserScale, UserScale, centerX, centerY));

        // Shared cozy studio rug binding multiple pets into ONE cohesive group!
        if (isMulti)
        {
            var rugW = Pets.Count >= 5 ? 252.0 : 216.0;
            var rugH = Pets.Count == 2 ? 112.0 : 176.0;
            var rugY = centerY + (Pets.Count == 2 ? 26.0 : 16.0);
            dc.DrawRoundedRectangle(
                new SolidColorBrush(RugFill),
                new Pen(new SolidColorBrush(RugBorder), 2.0),
                new Rect(centerX - rugW * 0.5, rugY - rugH * 0.5, rugW, rugH),
                32, 32);
        }

        // Render top-row pets behind bottom-row pets for natural 2.5D depth
        foreach (var pet in Pets.OrderBy(p => p.TargetY))
        {
            var rig = pet.Rig;
            var px = centerX + rig.PosX;
            var py = centerY + rig.PosY;

            dc.PushOpacity(Math.Clamp(rig.SlotOpacity, 0, 1));
            dc.PushTransform(new TranslateTransform(px, py));
            dc.PushTransform(new ScaleTransform(rig.SlotScale, rig.SlotScale));

            DrawCozyDeskCat(dc, pet, _currentTime + pet.PhaseOffset, petted, showBadge, dpi);

            dc.Pop();
            dc.Pop();
            dc.Pop();
        }
        dc.Pop();
    }

    private void DrawCozyDeskCat(DrawingContext dc, PetEntity pet, double time, bool isPetted, bool showBadge, double dpi)
    {
        var rig = pet.Rig;
        var coat = CoatFor(pet.Id);
        var accent = rig.GlowColor;
        var floorY = 62.0;
        var deskTopY = floorY - 36.0;
        var catX = rig.BodyX;

        var pulse = rig.TransitionPulse;
        var squashX = rig.BodyScaleX * (1.0 + 0.08 * Math.Sin(pulse * Math.PI));
        var squashY = rig.BodyScaleY * (1.0 - 0.07 * Math.Sin(pulse * Math.PI));
        var inkBrush = new SolidColorBrush(Ink);

        // 1. Floor Shadow
        dc.DrawEllipse(new SolidColorBrush(Color.FromArgb(46, 61, 41, 25)), null, new Point(0, floorY + 3), 72, 7);

        // 2. Wooden Stool Behind Desk
        var stoolY = deskTopY + 6;
        foreach (var lx in new[] { -24.0, 24.0 })
        {
            dc.DrawLine(new Pen(inkBrush, 7.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, new Point(lx, stoolY + 4), new Point(lx * 1.18, floorY + 2));
            dc.DrawLine(new Pen(new SolidColorBrush(WoodDark), 4.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, new Point(lx, stoolY + 4), new Point(lx * 1.18, floorY + 2));
        }
        dc.DrawRoundedRectangle(new SolidColorBrush(WoodMid), new Pen(inkBrush, 1.8), new Rect(-35, stoolY - 5, 70, 13), 6, 6);
        dc.DrawRoundedRectangle(new SolidColorBrush(Cushion), new Pen(inkBrush, 1.4), new Rect(-31, stoolY - 8, 62, 8), 4, 4);

        // 3. Fluffy Animated Tail
        var tailSpeed = (isPetted || pet.Action == PetAction.Done) ? 8.0 : (pet.Action == PetAction.Sleeping ? 1.0 : 2.6);
        var tailSwing = Math.Sin(time * tailSpeed) * (pet.Action == PetAction.Sleeping ? 3.0 : 10.0);
        var tailStart = new Point(catX + 22, stoolY - 6 + rig.BodyY * 0.5);
        var tailTip = new Point(catX + 54 + tailSwing, stoolY - 38 + rig.BodyY * 0.4);
        var tailGeo = new PathGeometry(new[]
        {
            new PathFigure(tailStart, new[]
            {
                new BezierSegment(new Point(catX + 46, stoolY - 4), new Point(catX + 56 + tailSwing * 0.5, stoolY - 22), tailTip, true)
            }, false)
        });
        dc.DrawGeometry(null, new Pen(inkBrush, 11.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, tailGeo);
        dc.DrawGeometry(null, new Pen(new SolidColorBrush(coat.Primary), 8.0) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, tailGeo);
        dc.DrawEllipse(new SolidColorBrush(coat.Stripe), null, tailTip, 4.5, 4.5);

        // 4. Fluffy Kitten Body on Stool
        dc.PushTransform(new TranslateTransform(catX, deskTopY - 8 + rig.BodyY));
        dc.PushTransform(new RotateTransform(rig.BodyTilt));
        dc.PushTransform(new ScaleTransform(squashX, squashY));

        dc.DrawRoundedRectangle(new SolidColorBrush(coat.Primary), new Pen(inkBrush, 2.0), new Rect(-29, -26, 58, 44), 22, 22);
        dc.DrawRoundedRectangle(new SolidColorBrush(coat.Belly), null, new Rect(-16, -15, 32, 28), 14, 14);
        dc.DrawRoundedRectangle(new SolidColorBrush(pet.BrandColor), new Pen(inkBrush, 1.3), new Rect(-21, -24, 42, 6.5), 3.2, 3.2);
        dc.DrawEllipse(new SolidColorBrush(Color.FromRgb(252, 214, 87)), new Pen(inkBrush, 1.2), new Point(0, -15.5), 4.5, 4.5);

        dc.Pop();
        dc.Pop();
        dc.Pop();

        // 5. Fluffy Illustrated Kitten Head
        var headCenter = new Point(catX + rig.HeadX, deskTopY - 50 + rig.BodyY * 0.72 + rig.HeadY);
        dc.PushTransform(new TranslateTransform(headCenter.X, headCenter.Y));
        dc.PushTransform(new RotateTransform(rig.HeadTilt));

        DrawEar(dc, -19, -17, rig.EarLeftDeg, false, coat.Primary, coat.EarInner, inkBrush);
        DrawEar(dc, 19, -17, rig.EarRightDeg, true, coat.Primary, coat.EarInner, inkBrush);

        dc.DrawRoundedRectangle(new SolidColorBrush(coat.Primary), new Pen(inkBrush, 2.0), new Rect(-33, -26, 66, 50), 23, 23);
        dc.DrawEllipse(new SolidColorBrush(Color.FromArgb(215, coat.Belly.R, coat.Belly.G, coat.Belly.B)), null, new Point(0, 12), 18, 9.5);

        // Forehead tabby stripes
        var stripeBrush = new SolidColorBrush(coat.Stripe);
        dc.DrawRoundedRectangle(stripeBrush, null, new Rect(-8, -24.5, 3.2, 6.5), 1.6, 1.6);
        dc.DrawRoundedRectangle(stripeBrush, null, new Rect(-1.6, -24.5, 3.2, 8.5), 1.6, 1.6);
        dc.DrawRoundedRectangle(stripeBrush, null, new Rect(4.8, -24.5, 3.2, 6.5), 1.6, 1.6);

        // Blush
        var blushBrush = new SolidColorBrush(Color.FromArgb(145, BlushPink.R, BlushPink.G, BlushPink.B));
        dc.DrawEllipse(blushBrush, null, new Point(-20, 7.5), 5, 2.8);
        dc.DrawEllipse(blushBrush, null, new Point(20, 7.5), 5, 2.8);

        // Warm glossy eyes (no sci-fi visor!)
        DrawWarmEyes(dc, pet.Action, isPetted, inkBrush);

        // Whiskers & cute pink nose
        var wPen = new Pen(new SolidColorBrush(Color.FromArgb(165, Ink.R, Ink.G, Ink.B)), 1.5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
        foreach (var s in new[] { -1.0, 1.0 })
        {
            dc.DrawLine(wPen, new Point(s * 28, 1), new Point(s * 39, -1));
            dc.DrawLine(wPen, new Point(s * 28, 6), new Point(s * 39, 8));
        }
        dc.DrawEllipse(new SolidColorBrush(Color.FromRgb(245, 138, 148)), null, new Point(0, 8.2), 3.0, 2.0);

        dc.Pop();
        dc.Pop();

        // 6. Warm Oak Wooden Desk
        foreach (var dx in new[] { -56.0, 56.0 })
            dc.DrawRoundedRectangle(new SolidColorBrush(WoodDark), new Pen(inkBrush, 1.6), new Rect(dx - 3.5, deskTopY + 12, 7, floorY - deskTopY - 10), 2.5, 2.5);
        dc.DrawRoundedRectangle(new SolidColorBrush(WoodMid), new Pen(inkBrush, 1.8), new Rect(-64, deskTopY + 7, 128, 17), 4, 4);
        dc.DrawRoundedRectangle(new SolidColorBrush(WoodLight), new Pen(inkBrush, 1.8), new Rect(-72, deskTopY - 2, 144, 11), 4.5, 4.5);

        // Desk succulent (left) & steaming mug (right)
        dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(217, 133, 92)), new Pen(inkBrush, 1.4), new Rect(-62, deskTopY - 12, 12, 10), 2, 2);
        dc.DrawEllipse(new SolidColorBrush(Color.FromRgb(107, 189, 117)), new Pen(inkBrush, 1.2), new Point(-56, deskTopY - 16), 5, 6);
        dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(255, 250, 240)), new Pen(inkBrush, 1.4), new Rect(48, deskTopY - 15, 12, 13), 3, 3);

        // 7. Fluffy Paws interacting with Desk / Laptop
        var pawY = deskTopY - 3;
        var pawBrush = new SolidColorBrush(coat.Paw);
        var pawPen = new Pen(inkBrush, 1.7);
        dc.DrawRoundedRectangle(pawBrush, pawPen, new Rect(catX + rig.LeftPawX - 7.5, pawY + rig.LeftPawY - 5.5, 15, 11), 5.5, 5.5);
        dc.DrawRoundedRectangle(pawBrush, pawPen, new Rect(catX + rig.RightPawX - 7.5, pawY + rig.RightPawY - 5.5, 15, 11), 5.5, 5.5);

        // 8. Cute Open Laptop on Desk (closes when sleeping!)
        dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(199, 204, 214)), new Pen(inkBrush, 1.5), new Rect(-29, deskTopY - 5.5, 58, 4.5), 2, 2);
        if (pet.Action == PetAction.Sleeping)
        {
            dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(230, 232, 240)), new Pen(inkBrush, 1.5), new Rect(-26, deskTopY - 9.5, 52, 4.5), 2, 2);
        }
        else
        {
            dc.DrawRoundedRectangle(new SolidColorBrush(Color.FromRgb(240, 240, 245)), new Pen(inkBrush, 1.7), new Rect(-24, deskTopY - 28, 48, 24), 4.5, 4.5);
            // Cute paw sticker on laptop lid
            dc.DrawEllipse(new SolidColorBrush(pet.BrandColor), null, new Point(0, deskTopY - 15), 4.2, 3.2);
        }

        // 9. Desk-Mounted Identity Nameplate (mounted directly on desk front!)
        if (showBadge && !string.IsNullOrEmpty(pet.Badge))
        {
            DrawPill(dc, 0, deskTopY + 15.5, $"● {pet.Badge}", pet.BrandColor, 10.0, dpi);
        }

        // 10. Floating Story Props
        if (rig.PropWeight[PropKind.Lightbulb] > 0.02)
            DrawGlyph(dc, headCenter.X + 42, headCenter.Y - 24, "💡", Color.FromRgb(245, 190, 56), rig.PropWeight[PropKind.Lightbulb], dpi);
        if (rig.PropWeight[PropKind.ApprovalShield] > 0.02)
            DrawGlyph(dc, headCenter.X + 44, headCenter.Y - 16, "?", Color.FromRgb(247, 138, 51), rig.PropWeight[PropKind.ApprovalShield], dpi);
        if (rig.PropWeight[PropKind.Hearts] > 0.02)
            DrawGlyph(dc, headCenter.X, headCenter.Y - 34, "♥", Color.FromRgb(245, 115, 153), rig.PropWeight[PropKind.Hearts], dpi);
        if (rig.PropWeight[PropKind.Zzz] > 0.02)
            DrawGlyph(dc, headCenter.X + 30, headCenter.Y - 20, "Zzz", Ink, rig.PropWeight[PropKind.Zzz], dpi);

        // 11. Top Action Speech Bubble (unified pill + smooth tail)
        var caption = isPetted ? "呼噜呼噜~ ♥" : pet.Caption;
        if (ShowBubble && !string.IsNullOrEmpty(caption))
        {
            var isAttention = !isPetted && pet.Action == PetAction.WaitingApproval;
            DrawSpeechBubble(
                dc,
                0,
                headCenter.Y - 49,
                caption,
                isPetted ? Color.FromRgb(242, 115, 166) : accent,
                11.0,
                isAttention ? 1.8 : 1.3,
                dpi);
        }
    }

    private static void DrawEar(DrawingContext dc, double x, double y, double deg, bool right, Color fur, Color inner, Brush ink)
    {
        var s = right ? 1.0 : -1.0;
        dc.PushTransform(new TranslateTransform(x, y));
        dc.PushTransform(new RotateTransform(deg));
        var ear = new PathGeometry(new[]
        {
            new PathFigure(new Point(s * 9, 8), new[] { new LineSegment(new Point(s * 11, -21), true), new LineSegment(new Point(-s * 11, -5), true) }, true)
        });
        dc.DrawGeometry(new SolidColorBrush(fur), new Pen(ink, 2.0), ear);

        var earIn = new PathGeometry(new[]
        {
            new PathFigure(new Point(s * 5, 3), new[] { new LineSegment(new Point(s * 7, -13), true), new LineSegment(new Point(-s * 6, -4), true) }, true)
        });
        dc.DrawGeometry(new SolidColorBrush(inner), null, earIn);
        dc.Pop();
        dc.Pop();
    }

    private static void DrawWarmEyes(DrawingContext dc, PetAction action, bool isPetted, Brush ink)
    {
        if (isPetted || action == PetAction.Done)
        {
            var pen = new Pen(ink, 2.6) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.5, 13.5 })
            {
                var geo = new PathGeometry(new[] { new PathFigure(new Point(x - 6, 1), new[] { new QuadraticBezierSegment(new Point(x, -7.5), new Point(x + 6, 1), true) }, false) });
                dc.DrawGeometry(null, pen, geo);
            }
            return;
        }
        if (action == PetAction.Sleeping)
        {
            var pen = new Pen(ink, 2.2) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.5, 13.5 })
                dc.DrawLine(pen, new Point(x - 6, 0), new Point(x + 6, 0));
            return;
        }
        if (action == PetAction.Error)
        {
            var pen = new Pen(ink, 2.3) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            foreach (var x in new[] { -13.5, 13.5 })
            {
                dc.DrawLine(pen, new Point(x - 4.5, -4.5), new Point(x + 4.5, 4.5));
                dc.DrawLine(pen, new Point(x + 4.5, -4.5), new Point(x - 4.5, 4.5));
            }
            return;
        }
        foreach (var x in new[] { -13.5, 13.5 })
        {
            dc.DrawEllipse(ink, null, new Point(x, -0.5), 5.4, 5.8);
            dc.DrawEllipse(Brushes.White, null, new Point(x - 1.5, -2.5), 2.1, 2.1);
        }
    }

    private static void DrawGlyph(DrawingContext dc, double x, double y, string glyph, Color color, double weight, double dpi)
    {
        dc.PushOpacity(weight);
        dc.DrawEllipse(new SolidColorBrush(Color.FromArgb(230, 255, 248, 236)), new Pen(new SolidColorBrush(color), 1.6), new Point(x, y), 11, 11);
        var ft = new FormattedText(glyph, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface("Segoe UI"), 11.5, new SolidColorBrush(color), dpi);
        dc.DrawText(ft, new Point(x - ft.Width * 0.5, y - ft.Height * 0.5));
        dc.Pop();
    }

    private static void DrawPill(DrawingContext dc, double cx, double cy, string text, Color border, double fontSize, double dpi)
    {
        var ft = new FormattedText(text, CultureInfo.CurrentUICulture, FlowDirection.LeftToRight, new Typeface(new FontFamily("Microsoft YaHei UI, Segoe UI"), FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal), fontSize, Brushes.White, dpi);
        var w = ft.Width + 18;
        var h = ft.Height + 6;
        dc.DrawRoundedRectangle(new SolidColorBrush(PillBg), new Pen(new SolidColorBrush(border), 1.3), new Rect(cx - w * 0.5, cy - h * 0.5, w, h), h * 0.5, h * 0.5);
        dc.DrawText(ft, new Point(cx - ft.Width * 0.5, cy - ft.Height * 0.5));
    }

    private static void DrawSpeechBubble(DrawingContext dc, double cx, double cy, string text, Color border, double fontSize, double strokeWidth, double dpi)
    {
        var ft = new FormattedText(
            text,
            CultureInfo.CurrentUICulture,
            FlowDirection.LeftToRight,
            new Typeface(new FontFamily("Microsoft YaHei UI, Segoe UI"), FontStyles.Normal, FontWeights.SemiBold, FontStretches.Normal),
            fontSize,
            Brushes.White,
            dpi);
        var w = ft.Width + 22;
        var bodyH = ft.Height + 10;
        var r = Math.Min(bodyH * 0.5, w * 0.5);
        var left = cx - w * 0.5;
        var right = cx + w * 0.5;
        var top = cy - bodyH * 0.5;
        var bodyBottom = cy + bodyH * 0.5;

        const double tailW = 16.0;
        const double tailH = 6.0;
        var maxHalfW = Math.Max(0.0, (w - 2.0 * r) * 0.46);
        var hw = Math.Min(tailW * 0.5, maxHalfW);

        var segments = new PathSegmentCollection
        {
            new LineSegment(new Point(right - r, top), true),
            new ArcSegment(new Point(right, top + r), new Size(r, r), 0, false, SweepDirection.Clockwise, true),
        };
        if (bodyBottom - r > top + r)
        {
            segments.Add(new LineSegment(new Point(right, bodyBottom - r), true));
        }
        segments.Add(new ArcSegment(new Point(right - r, bodyBottom), new Size(r, r), 0, false, SweepDirection.Clockwise, true));

        if (hw > 1.0)
        {
            var tipY = bodyBottom + tailH;
            segments.Add(new LineSegment(new Point(cx + hw, bodyBottom), true));
            segments.Add(new BezierSegment(
                new Point(cx + hw * 0.48, bodyBottom),
                new Point(cx + hw * 0.14, tipY),
                new Point(cx, tipY),
                true));
            segments.Add(new BezierSegment(
                new Point(cx - hw * 0.14, tipY),
                new Point(cx - hw * 0.48, bodyBottom),
                new Point(cx - hw, bodyBottom),
                true));
        }

        segments.Add(new LineSegment(new Point(left + r, bodyBottom), true));
        segments.Add(new ArcSegment(new Point(left, bodyBottom - r), new Size(r, r), 0, false, SweepDirection.Clockwise, true));
        if (bodyBottom - r > top + r)
        {
            segments.Add(new LineSegment(new Point(left, top + r), true));
        }
        segments.Add(new ArcSegment(new Point(left + r, top), new Size(r, r), 0, false, SweepDirection.Clockwise, true));

        var geo = new PathGeometry(new[]
        {
            new PathFigure(new Point(left + r, top), segments, true)
        });
        var pen = new Pen(new SolidColorBrush(border), strokeWidth)
        {
            LineJoin = PenLineJoin.Round,
            StartLineCap = PenLineCap.Round,
            EndLineCap = PenLineCap.Round,
        };
        dc.DrawGeometry(new SolidColorBrush(PillBg), pen, geo);
        dc.DrawText(ft, new Point(cx - ft.Width * 0.5, cy - ft.Height * 0.5));
    }
}
