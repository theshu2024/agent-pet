using System.Windows.Media;

namespace AgentPetWin;

public enum PropKind
{
    Lightbulb,
    ApprovalShield,
    Keyboard,
    Terminal,
    HoloBook,
    RadarGlass,
    MiniDrones,
    Gears,
    ChatBubbles,
    Sparkles,
    Hearts,
    Zzz,
    ErrorBadge,
    SonarRing
}

public sealed class CatRigAnimator
{
    private double? _lastTime;
    private PetAction _lastAction = PetAction.Idle;
    private bool _lastPetted;

    public double TransitionPulse { get; private set; }
    public double PosX { get; private set; }
    public double PosY { get; private set; }
    public double SlotScale { get; private set; } = 1.0;
    public double SlotOpacity { get; private set; } = 1.0;

    public double BodyX { get; private set; }
    public double BodyY { get; private set; }
    public double BodyScaleX { get; private set; } = 1.0;
    public double BodyScaleY { get; private set; } = 1.0;
    public double BodyTilt { get; private set; }

    public double HeadX { get; private set; }
    public double HeadY { get; private set; }
    public double HeadTilt { get; private set; }
    public double EarLeftDeg { get; private set; }
    public double EarRightDeg { get; private set; }

    public double LeftPawX { get; private set; } = -16;
    public double LeftPawY { get; private set; } = -4;
    public double RightPawX { get; private set; } = 16;
    public double RightPawY { get; private set; } = -4;

    public double GlowR { get; private set; } = 0.22;
    public double GlowG { get; private set; } = 0.74;
    public double GlowB { get; private set; } = 0.97;

    public Dictionary<PropKind, double> PropWeight { get; } = new();

    public CatRigAnimator()
    {
        foreach (var kind in Enum.GetValues<PropKind>())
        {
            PropWeight[kind] = 0.0;
        }
    }

    public Color GlowColor => Color.FromRgb(
        (byte)Math.Clamp(GlowR * 255.0, 0, 255),
        (byte)Math.Clamp(GlowG * 255.0, 0, 255),
        (byte)Math.Clamp(GlowB * 255.0, 0, 255)
    );

    public void Step(double now, PetAction action, bool isPetted, double targetX, double targetY, double targetScale, double phaseOffset)
    {
        double dt;
        if (_lastTime.HasValue)
        {
            dt = Math.Clamp(now - _lastTime.Value, 0.001, 0.05);
        }
        else
        {
            dt = 1.0 / 60.0;
            PosX = targetX;
            PosY = targetY;
            SlotScale = targetScale * 0.7;
            SlotOpacity = 0.2;
        }
        _lastTime = now;

        if (action != _lastAction || isPetted != _lastPetted)
        {
            TransitionPulse = 1.0;
            _lastAction = action;
            _lastPetted = isPetted;
        }
        else
        {
            TransitionPulse *= Math.Exp(-dt * 7.2);
            if (TransitionPulse < 0.002) TransitionPulse = 0;
        }

        var layoutBlend = 1.0 - Math.Exp(-dt * 7.5);
        PosX += (targetX - PosX) * layoutBlend;
        PosY += (targetY - PosY) * layoutBlend;
        SlotScale += (targetScale - SlotScale) * layoutBlend;
        SlotOpacity += (1.0 - SlotOpacity) * layoutBlend;

        var t = now + phaseOffset;
        ComputeTarget(t, action, isPetted, out var tp);

        var poseBlend = 1.0 - Math.Exp(-dt * 9.0);
        var pawBlend = 1.0 - Math.Exp(-dt * 15.0);
        var colorBlend = 1.0 - Math.Exp(-dt * 6.5);
        var propBlend = 1.0 - Math.Exp(-dt * 8.5);

        BodyX += (tp.BodyX - BodyX) * poseBlend;
        BodyY += (tp.BodyY - BodyY) * poseBlend;
        BodyScaleX += (tp.BodyScaleX - BodyScaleX) * poseBlend;
        BodyScaleY += (tp.BodyScaleY - BodyScaleY) * poseBlend;
        BodyTilt += (tp.BodyTilt - BodyTilt) * poseBlend;

        HeadX += (tp.HeadX - HeadX) * poseBlend;
        HeadY += (tp.HeadY - HeadY) * poseBlend;
        HeadTilt += (tp.HeadTilt - HeadTilt) * poseBlend;
        EarLeftDeg += (tp.EarLeftDeg - EarLeftDeg) * poseBlend;
        EarRightDeg += (tp.EarRightDeg - EarRightDeg) * poseBlend;

        LeftPawX += (tp.LeftPawX - LeftPawX) * pawBlend;
        LeftPawY += (tp.LeftPawY - LeftPawY) * pawBlend;
        RightPawX += (tp.RightPawX - RightPawX) * pawBlend;
        RightPawY += (tp.RightPawY - RightPawY) * pawBlend;

        var rgb = isPetted ? (0.96, 0.45, 0.71) : PetActionMetadata.AccentRgb(action);
        GlowR += (rgb.Item1 - GlowR) * colorBlend;
        GlowG += (rgb.Item2 - GlowG) * colorBlend;
        GlowB += (rgb.Item3 - GlowB) * colorBlend;

        var activeProp = ActivePropFor(action, isPetted);
        foreach (var kind in Enum.GetValues<PropKind>())
        {
            var goal = (activeProp.HasValue && activeProp.Value == kind) ? 1.0 : 0.0;
            var next = PropWeight[kind] + (goal - PropWeight[kind]) * propBlend;
            PropWeight[kind] = next < 0.004 ? 0.0 : (next > 0.996 ? 1.0 : next);
        }
    }

    private static PropKind? ActivePropFor(PetAction action, bool isPetted)
    {
        if (isPetted) return PropKind.Hearts;
        return action switch
        {
            PetAction.Listening => PropKind.SonarRing,
            PetAction.Thinking => PropKind.Lightbulb,
            PetAction.WaitingApproval => PropKind.ApprovalShield,
            PetAction.Reading => PropKind.HoloBook,
            PetAction.Searching => PropKind.RadarGlass,
            PetAction.Coding => PropKind.Keyboard,
            PetAction.RunningCmd => PropKind.Terminal,
            PetAction.Delegating => PropKind.MiniDrones,
            PetAction.UsingTool => PropKind.Gears,
            PetAction.Responding => PropKind.ChatBubbles,
            PetAction.Done => PropKind.Sparkles,
            PetAction.Error => PropKind.ErrorBadge,
            PetAction.Sleeping => PropKind.Zzz,
            _ => null,
        };
    }

    private struct TargetPose
    {
        public double BodyX, BodyY, BodyTilt, HeadX, HeadY, HeadTilt, EarLeftDeg, EarRightDeg;
        public double BodyScaleX, BodyScaleY;
        public double LeftPawX, LeftPawY, RightPawX, RightPawY;
    }

    private static void ComputeTarget(double t, PetAction action, bool isPetted, out TargetPose p)
    {
        p = new TargetPose
        {
            BodyScaleX = 1.0,
            BodyScaleY = 1.0,
            LeftPawX = -16,
            LeftPawY = -4,
            RightPawX = 16,
            RightPawY = -4,
        };

        var breathe = Math.Sin(t * (action == PetAction.Sleeping ? 1.5 : 2.8));

        if (isPetted)
        {
            p.BodyY = -Math.Abs(Math.Sin(t * 7.0)) * 5.0;
            p.BodyScaleX = 1.0 + Math.Sin(t * 7.0) * 0.04;
            p.BodyScaleY = 1.0 - Math.Sin(t * 7.0) * 0.03;
            p.HeadTilt = Math.Sin(t * 8.0) * 10.0;
            p.LeftPawX = -15; p.LeftPawY = -12 + Math.Sin(t * 8.0) * 3.0;
            p.RightPawX = 15; p.RightPawY = -12 - Math.Sin(t * 8.0) * 3.0;
            return;
        }

        switch (action)
        {
            case PetAction.Idle:
            {
                var cycle = t % 12.0;
                p.BodyY = breathe * 1.4;
                p.BodyScaleY = 1.0 + breathe * 0.018;
                p.HeadY = breathe * 1.2;
                if (cycle is > 3.2 and < 5.6)
                {
                    var ph = Math.Sin((cycle - 3.2) / 2.4 * Math.PI);
                    p.HeadTilt = ph * 7.5;
                    p.HeadX = ph * 3.0;
                }
                else if (cycle is > 7.4 and < 9.6)
                {
                    var ph = Math.Sin((cycle - 7.4) / 2.2 * Math.PI);
                    p.RightPawX = 12 - ph * 4.0;
                    p.RightPawY = -4 - ph * 22.0 + Math.Sin(t * 9.0) * 2.5 * ph;
                    p.HeadTilt = -ph * 6.0;
                }
                else if (cycle is > 10.2 and < 11.7)
                {
                    var ph = Math.Sin((cycle - 10.2) / 1.5 * Math.PI);
                    p.BodyScaleX = 1.0 + ph * 0.07;
                    p.BodyScaleY = 1.0 - ph * 0.06;
                    p.BodyY = ph * 2.5;
                }
                else
                {
                    p.HeadTilt = Math.Sin(t * 1.2) * 2.0;
                }
                break;
            }
            case PetAction.Listening:
                p.BodyY = -3.0 + breathe * 1.2;
                p.BodyScaleX = 0.96; p.BodyScaleY = 1.05;
                p.HeadY = -3.0; p.HeadTilt = -6.0 + Math.Sin(t * 2.6) * 2.2;
                p.EarLeftDeg = 6.0; p.EarRightDeg = -6.0;
                break;

            case PetAction.Thinking:
            {
                var sway = Math.Sin(t * 1.9);
                p.BodyY = breathe * 1.5; p.BodyTilt = sway * 2.0;
                p.HeadTilt = sway * 10.5; p.HeadX = sway * 2.5;
                p.RightPawX = 8; p.RightPawY = -28 + Math.Sin(t * 3.2) * 2.0;
                break;
            }
            case PetAction.WaitingApproval:
            {
                var bounce = Math.Abs(Math.Sin(t * 4.6));
                p.BodyY = -bounce * 4.5;
                p.HeadY = -2.0 - bounce * 2.0;
                p.HeadTilt = Math.Sin(t * 3.6) * 6.5;
                p.EarLeftDeg = 5.0 + Math.Sin(t * 6.0) * 5.0;
                p.EarRightDeg = -5.0 - Math.Sin(t * 6.0) * 5.0;
                p.LeftPawX = -15; p.LeftPawY = -26 - Math.Sin(t * 7.0) * 5.0;
                p.RightPawX = 15; p.RightPawY = -26 + Math.Sin(t * 7.0) * 5.0;
                break;
            }
            case PetAction.Reading:
                p.BodyY = 1.5; p.BodyTilt = -2.5; p.HeadY = 2.0;
                p.HeadTilt = 3.5 + Math.Sin(t * 1.8) * 2.5;
                p.LeftPawX = -25; p.LeftPawY = -12 + Math.Sin(t * 2.8) * 1.5;
                p.RightPawX = 25; p.RightPawY = -12 + Math.Sin(t * 2.8) * 1.5;
                break;

            case PetAction.Searching:
            {
                var peek = Math.Sin(t * 2.3);
                p.BodyX = peek * 6.0; p.BodyTilt = peek * 5.0;
                p.HeadX = peek * 4.5; p.HeadTilt = peek * 8.5;
                p.LeftPawX = -24 + peek * 5.0; p.LeftPawY = -22 + Math.Cos(t * 2.5) * 4.0;
                break;
            }
            case PetAction.Coding:
            case PetAction.RunningCmd:
            {
                var isBurst = (t % 2.6) < 2.1;
                var tap = isBurst ? Math.Sin(t * (action == PetAction.Coding ? 24.0 : 20.0)) : 0.0;
                p.BodyY = 1.0 + (isBurst ? Math.Abs(tap) * 1.4 : breathe);
                p.BodyScaleX = 1.03; p.BodyScaleY = 0.97;
                p.HeadY = 2.5; p.HeadTilt = isBurst ? Math.Sin(t * 10.0) * 3.0 : -3.0;
                p.EarLeftDeg = -7.0; p.EarRightDeg = 7.0;
                p.LeftPawX = -17; p.LeftPawY = -12 + (tap > 0 ? -7.5 : 0.0);
                p.RightPawX = 17; p.RightPawY = -12 + (tap <= 0 ? -7.5 : 0.0);
                break;
            }
            case PetAction.Delegating:
                p.BodyY = -2.0 + breathe * 1.4;
                p.HeadTilt = Math.Sin(t * 2.4) * 5.0;
                p.RightPawX = 22; p.RightPawY = -26 + Math.Sin(t * 4.5) * 5.0;
                break;

            case PetAction.UsingTool:
                p.HeadTilt = Math.Sin(t * 3.5) * 5.5;
                p.LeftPawX = -14 + Math.Sin(t * 6.0) * 3.0; p.LeftPawY = -14;
                p.RightPawX = 18 + Math.Cos(t * 6.0) * 3.0; p.RightPawY = -18;
                break;

            case PetAction.Responding:
            {
                var bounce = Math.Abs(Math.Sin(t * 5.6));
                p.BodyY = -bounce * 4.0; p.HeadY = -bounce * 2.0;
                p.HeadTilt = Math.Sin(t * 4.2) * 5.0;
                p.RightPawX = 20; p.RightPawY = -18 - bounce * 6.0;
                break;
            }
            case PetAction.Done:
            {
                var hop = Math.Abs(Math.Sin(t * 6.8));
                p.BodyY = -hop * 12.0;
                p.BodyScaleX = 1.0 - hop * 0.06; p.BodyScaleY = 1.0 + hop * 0.08;
                p.HeadY = -hop * 3.0; p.HeadTilt = Math.Sin(t * 6.8) * 7.5;
                p.LeftPawX = -22; p.LeftPawY = -32 - hop * 5.0;
                p.RightPawX = 22; p.RightPawY = -32 - hop * 5.0;
                break;
            }
            case PetAction.Error:
            {
                var shake = Math.Sin(t * 22.0);
                p.BodyX = shake * 2.8; p.BodyY = 2.0;
                p.BodyScaleX = 1.07; p.BodyScaleY = 0.93;
                p.HeadTilt = shake * 6.5;
                p.EarLeftDeg = -22.0; p.EarRightDeg = 22.0;
                p.LeftPawX = -22; p.LeftPawY = -16;
                p.RightPawX = 22; p.RightPawY = -16;
                break;
            }
            case PetAction.Sleeping:
                p.BodyY = 13.0 + breathe * 1.2;
                p.BodyScaleX = 1.18 + breathe * 0.025; p.BodyScaleY = 0.74 - breathe * 0.015;
                p.HeadY = 18.0 + breathe; p.HeadX = -4.0; p.HeadTilt = 10.0;
                p.EarLeftDeg = -14.0; p.EarRightDeg = 14.0;
                p.LeftPawX = -13; p.LeftPawY = 2.0;
                p.RightPawX = 10; p.RightPawY = 2.0;
                break;
        }
    }
}
