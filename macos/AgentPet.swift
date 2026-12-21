import AppKit
import Foundation
import SwiftUI

// MARK: - IPC Protocol Models

enum PetAction: String, Codable {
    case idle
    case listening
    case thinking
    case reading
    case searching
    case coding
    case runningCmd = "running_cmd"
    case delegating
    case usingTool = "using_tool"
    case responding
    case done
    case error
    case sleeping

    var defaultCaption: String {
        switch self {
        case .idle: return ""
        case .listening: return "收到指令！"
        case .thinking: return "烧脑思考中..."
        case .reading: return "翻阅资料中..."
        case .searching: return "雷达检索中..."
        case .coding: return "疯狂敲代码中..."
        case .runningCmd: return "执行命令中..."
        case .delegating: return "召唤分身协作..."
        case .usingTool: return "调用工具中..."
        case .responding: return "整理回复中..."
        case .done: return "搞定啦！"
        case .error: return "哎呀，卡壳了！"
        case .sleeping: return ""
        }
    }

    var menuLabel: String {
        switch self {
        case .idle: return "摸鱼待机中"
        case .sleeping: return "打盹中 Zzz"
        default: return defaultCaption
        }
    }

    var isBusyWork: Bool {
        switch self {
        case .thinking, .reading, .searching, .coding, .runningCmd, .delegating, .usingTool, .responding:
            return true
        default:
            return false
        }
    }

    var accentColor: Color {
        switch self {
        case .idle: return Color(red: 0.22, green: 0.74, blue: 0.97)         // DeepSeek Cyan
        case .listening: return Color(red: 0.38, green: 0.85, blue: 0.98)    // Bright Sky
        case .thinking: return Color(red: 0.99, green: 0.80, blue: 0.18)     // Lightbulb Gold
        case .reading: return Color(red: 0.34, green: 0.82, blue: 0.99)      // Hologram Blue
        case .searching: return Color(red: 0.20, green: 0.86, blue: 0.82)    // Radar Teal
        case .coding: return Color(red: 0.68, green: 0.55, blue: 0.99)       // Cyber Violet
        case .runningCmd: return Color(red: 0.22, green: 0.88, blue: 0.58)   // Matrix Emerald
        case .delegating: return Color(red: 0.96, green: 0.52, blue: 0.82)   // Holo Pink
        case .usingTool: return Color(red: 0.98, green: 0.64, blue: 0.26)    // Cyber Amber
        case .responding: return Color(red: 0.20, green: 0.83, blue: 0.60)   // Mint Green
        case .done: return Color(red: 0.29, green: 0.87, blue: 0.50)         // Success Green
        case .error: return Color(red: 0.98, green: 0.44, blue: 0.52)        // Alert Rose
        case .sleeping: return Color(red: 0.58, green: 0.64, blue: 0.72)     // Soft Slate
        }
    }

    var badgeSymbol: String {
        switch self {
        case .idle: return "sparkles"
        case .listening: return "ear"
        case .thinking: return "lightbulb.fill"
        case .reading: return "doc.text.magnifyingglass"
        case .searching: return "antenna.radiowaves.left.and.right"
        case .coding: return "keyboard.fill"
        case .runningCmd: return "terminal.fill"
        case .delegating: return "person.2.wave.2.fill"
        case .usingTool: return "wrench.and.screwdriver.fill"
        case .responding: return "bubble.left.and.bubble.right.fill"
        case .done: return "checkmark.seal.fill"
        case .error: return "exclamationmark.triangle.fill"
        case .sleeping: return "moon.zzz.fill"
        }
    }
}

struct IncomingMessage: Decodable {
    let kind: String
    let state: String?
    let caption: String?
    let turn: Int?
    let step: Int?
    let activeTools: Int?
    let showBubble: Bool?
    let alwaysOnTop: Bool?
    let scale: Double?
}

// MARK: - Observable State Store

@MainActor
final class PetViewModel: ObservableObject {
    @Published var action: PetAction = .idle
    @Published var caption: String = ""
    @Published var showBubble: Bool = true
    @Published var alwaysOnTop: Bool = true
    @Published var scale: CGFloat = 1.0
    @Published var pettedUntil: Date = .distantPast
    @Published var isHovered: Bool = false

    var onConfigChanged: (() -> Void)?
    private var previewTask: Task<Void, Never>?

    var isPetted: Bool {
        Date() < pettedUntil
    }

    var effectiveMenuStatus: String {
        if isPetted { return "呼噜呼噜~ ♥" }
        return action.menuLabel
    }

    func apply(_ msg: IncomingMessage) {
        switch msg.kind {
        case "state":
            previewTask?.cancel()
            if let raw = msg.state, let parsed = PetAction(rawValue: raw) {
                action = parsed
                caption = msg.caption ?? parsed.defaultCaption
            } else if let cap = msg.caption {
                caption = cap
            }

        case "config":
            if let bubble = msg.showBubble { showBubble = bubble }
            if let top = msg.alwaysOnTop { alwaysOnTop = top }
            if let sc = msg.scale { scale = CGFloat(min(1.5, max(0.7, sc))) }
            onConfigChanged?()

        case "pet":
            triggerPetted()

        case "quit":
            NSApp.terminate(nil)

        default:
            break
        }
    }

    func triggerPetted() {
        pettedUntil = Date().addingTimeInterval(2.4)
        let ts = Int(Date().timeIntervalSince1970 * 1000)
        let line = "{\"kind\":\"petted\",\"timestamp\":\(ts)}\n"
        if let data = line.data(using: .utf8) {
            FileHandle.standardOutput.write(data)
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
            self?.objectWillChange.send()
        }
    }

    func playBuiltInPreview() {
        previewTask?.cancel()
        previewTask = Task { @MainActor in
            let sequence: [(PetAction, UInt64)] = [
                (.listening, 1_300_000_000),
                (.thinking, 2_200_000_000),
                (.reading, 2_200_000_000),
                (.searching, 2_200_000_000),
                (.coding, 2_400_000_000),
                (.runningCmd, 2_200_000_000),
                (.delegating, 2_000_000_000),
                (.responding, 1_800_000_000),
                (.done, 2_400_000_000),
                (.idle, 100_000_000),
            ]
            for (nextAction, ns) in sequence {
                if Task.isCancelled { return }
                action = nextAction
                caption = nextAction.defaultCaption
                try? await Task.sleep(nanoseconds: ns)
            }
        }
    }
}

// MARK: - SwiftUI Root View & Compact Action Pill

struct CyberCatRootView: View {
    @ObservedObject var vm: PetViewModel

    var activeCaption: String {
        if vm.isPetted { return "呼噜呼噜~ ♥" }
        return vm.caption
    }

    var shouldShowPill: Bool {
        guard vm.showBubble else { return false }
        return !activeCaption.isEmpty
    }

    var pillAccent: Color {
        if vm.isPetted { return Color(red: 0.96, green: 0.45, blue: 0.71) }
        return vm.action.accentColor
    }

    var body: some View {
        VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                if shouldShowPill {
                    ActionPillView(
                        caption: activeCaption,
                        symbol: vm.isPetted ? "heart.fill" : vm.action.badgeSymbol,
                        accent: pillAccent
                    )
                    .transition(.scale(scale: 0.86, anchor: .bottom).combined(with: .opacity))
                }
            }
            .frame(height: 36, alignment: .bottom)
            .animation(.spring(response: 0.28, dampingFraction: 0.78), value: shouldShowPill)
            .animation(.easeInOut(duration: 0.18), value: activeCaption)

            TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { timeline in
                CyberCatCanvas(
                    time: timeline.date.timeIntervalSinceReferenceDate,
                    action: vm.action,
                    isPetted: vm.isPetted,
                    isHovered: vm.isHovered
                )
            }
            .frame(width: 176, height: 146)
        }
        .frame(width: 210, height: 192)
        .scaleEffect(vm.scale)
        .onHover { hovering in
            vm.isHovered = hovering
        }
    }
}

struct ActionPillView: View {
    let caption: String
    let symbol: String
    let accent: Color

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Image(systemName: symbol)
                    .font(.system(size: 10.5, weight: .bold))
                    .foregroundStyle(accent)

                Text(caption)
                    .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                    .foregroundStyle(.white)
                    .lineLimit(1)
            }
            .padding(.horizontal, 11)
            .padding(.vertical, 5.5)
            .background(
                Capsule(style: .continuous)
                    .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.90))
            )
            .overlay(
                Capsule(style: .continuous)
                    .stroke(accent.opacity(0.78), lineWidth: 1.2)
            )
            .shadow(color: accent.opacity(0.28), radius: 7, x: 0, y: 2)

            BubblePointer()
                .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.90))
                .overlay(
                    BubblePointer()
                        .stroke(accent.opacity(0.78), lineWidth: 1.0)
                )
                .frame(width: 10, height: 5)
                .offset(y: -1)
        }
    }
}

struct BubblePointer: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: rect.minX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        p.closeSubpath()
        return p
    }
}

// MARK: - Procedural 60fps Cyber Cat Renderer

struct CyberCatCanvas: View {
    let time: TimeInterval
    let action: PetAction
    let isPetted: Bool
    let isHovered: Bool

    var body: some View {
        Canvas { ctx, size in
            let cx = size.width * 0.5
            let baseY = size.height * 0.84

            let breathe = sin(time * (action == .sleeping ? 1.5 : 3.2)) * (action == .sleeping ? 1.4 : 2.0)
            let hop: CGFloat = {
                if action == .done { return -abs(sin(time * 7.5)) * 11.0 }
                if action == .error { return -abs(sin(time * 14.0)) * 4.0 }
                if isPetted { return -abs(sin(time * 8.0)) * 4.5 }
                if action == .responding { return -abs(sin(time * 6.0)) * 3.5 }
                return 0
            }()

            let headTiltDegrees: Double = {
                if isPetted { return sin(time * 9.0) * 8.0 }
                switch action {
                case .thinking: return sin(time * 2.4) * 10.5
                case .listening: return -6.5 + sin(time * 3.0) * 2.0
                case .reading: return 4.5 + sin(time * 1.8) * 3.0
                case .searching: return sin(time * 3.6) * 7.0
                case .coding, .runningCmd: return sin(time * 14.0) * 2.8
                case .delegating, .usingTool: return sin(time * 4.5) * 4.5
                case .error: return sin(time * 22.0) * 6.5
                case .sleeping: return 9.0
                default: return sin(time * 1.4) * 2.0
                }
            }()

            let furDark = Color(red: 0.11, green: 0.14, blue: 0.24)
            let furMid = Color(red: 0.16, green: 0.20, blue: 0.33)
            let outline = Color(red: 0.04, green: 0.06, blue: 0.12)
            let neonCyan = Color(red: 0.22, green: 0.78, blue: 0.99)
            let neonPink = Color(red: 0.96, green: 0.45, blue: 0.71)
            let neonViolet = Color(red: 0.65, green: 0.55, blue: 0.98)
            let neonEmerald = Color(red: 0.22, green: 0.88, blue: 0.58)
            let neonGold = Color(red: 0.99, green: 0.84, blue: 0.24)
            let neonAmber = Color(red: 0.98, green: 0.64, blue: 0.26)
            let stateGlow = isPetted ? neonPink : action.accentColor

            // 1. Soft Neon Ground Shadow
            let shadowScale = max(0.72, 1.0 + hop / 40.0)
            let shadowRect = CGRect(
                x: cx - 44 * shadowScale,
                y: baseY + 6,
                width: 88 * shadowScale,
                height: 14 * shadowScale
            )
            ctx.fill(Path(ellipseIn: shadowRect), with: .color(Color.black.opacity(0.32)))
            ctx.stroke(Path(ellipseIn: shadowRect), with: .color(stateGlow.opacity(isHovered ? 0.55 : 0.28)), lineWidth: 1.4)

            // 2. Animated Cyber Tail
            let tailSpeed: Double = {
                if isPetted || action == .done { return 8.0 }
                if action == .coding || action == .runningCmd { return 10.5 }
                if action == .searching || action == .delegating { return 6.0 }
                if action == .sleeping { return 1.1 }
                return 2.8
            }()
            let tailSwing = CGFloat(sin(time * tailSpeed)) * (action == .sleeping ? 4.0 : 11.0)
            var tailPath = Path()
            let tailStart = CGPoint(x: cx + 26, y: baseY - 12 + hop)
            let tailTip = CGPoint(x: cx + 52 + tailSwing, y: baseY - 46 + hop + breathe * 0.5)
            tailPath.move(to: tailStart)
            tailPath.addCurve(
                to: tailTip,
                control1: CGPoint(x: cx + 50, y: baseY - 10 + hop),
                control2: CGPoint(x: cx + 56 + tailSwing * 0.6, y: baseY - 28 + hop)
            )
            ctx.stroke(tailPath, with: .color(outline), style: StrokeStyle(lineWidth: 11, lineCap: .round))
            ctx.stroke(tailPath, with: .color(furDark), style: StrokeStyle(lineWidth: 7.5, lineCap: .round))
            ctx.fill(Path(ellipseIn: CGRect(x: tailTip.x - 4.5, y: tailTip.y - 4.5, width: 9, height: 9)), with: .color(stateGlow))

            // 3. Sitting Cat Body
            let bodyY = baseY - 34 + hop + breathe * 0.45
            let bodyRect = CGRect(x: cx - 31, y: bodyY - 10, width: 62, height: 48)
            let bodyPath = Path(roundedRect: bodyRect, cornerRadius: 24)
            ctx.fill(bodyPath, with: .color(furDark))
            ctx.stroke(bodyPath, with: .color(outline), lineWidth: 2.2)

            let bellyRect = CGRect(x: cx - 17, y: bodyY + 2, width: 34, height: 28)
            ctx.fill(Path(roundedRect: bellyRect, cornerRadius: 14), with: .color(furMid))

            // Glowing Cyber Chest Core
            let corePulse = 0.72 + 0.28 * sin(time * 4.5)
            var corePath = Path()
            let coreY = bodyY + 15
            corePath.move(to: CGPoint(x: cx, y: coreY - 6))
            corePath.addLine(to: CGPoint(x: cx + 6, y: coreY))
            corePath.addLine(to: CGPoint(x: cx, y: coreY + 6))
            corePath.addLine(to: CGPoint(x: cx - 6, y: coreY))
            corePath.closeSubpath()
            ctx.fill(corePath, with: .color(stateGlow.opacity(corePulse)))

            // Cyber Collar
            let collarRect = CGRect(x: cx - 23, y: bodyY - 8, width: 46, height: 7)
            ctx.fill(Path(roundedRect: collarRect, cornerRadius: 3.5), with: .color(neonViolet.opacity(0.85)))
            ctx.fill(Path(ellipseIn: CGRect(x: cx - 4, y: bodyY - 4, width: 8, height: 8)), with: .color(stateGlow))

            // 4. Head Group
            let headCenter = CGPoint(x: cx, y: bodyY - 26 + breathe * 0.5)
            ctx.drawLayer { headCtx in
                headCtx.translateBy(x: headCenter.x, y: headCenter.y)
                headCtx.rotate(by: Angle(degrees: headTiltDegrees))

                let leftEarTwitch: CGFloat = (sin(time * 2.1) > 0.94 && action != .sleeping) ? -4.0 : 0.0
                let rightEarTwitch: CGFloat = (sin(time * 1.7 + 1.4) > 0.95 && action != .sleeping) ? 4.0 : 0.0
                let earDroop: CGFloat = action == .sleeping ? 5.0 : (action == .error ? 4.0 : 0.0)

                // Left Ear
                var leftEar = Path()
                leftEar.move(to: CGPoint(x: -28, y: -10))
                leftEar.addLine(to: CGPoint(x: -33 + leftEarTwitch, y: -42 + earDroop))
                leftEar.addLine(to: CGPoint(x: -8, y: -24))
                leftEar.closeSubpath()
                headCtx.fill(leftEar, with: .color(furDark))
                headCtx.stroke(leftEar, with: .color(outline), lineWidth: 2.2)

                var leftInner = Path()
                leftInner.move(to: CGPoint(x: -25, y: -14))
                leftInner.addLine(to: CGPoint(x: -29 + leftEarTwitch * 0.7, y: -34 + earDroop))
                leftInner.addLine(to: CGPoint(x: -13, y: -23))
                leftInner.closeSubpath()
                headCtx.fill(leftInner, with: .color(stateGlow.opacity(0.78)))

                // Right Ear
                var rightEar = Path()
                rightEar.move(to: CGPoint(x: 28, y: -10))
                rightEar.addLine(to: CGPoint(x: 33 + rightEarTwitch, y: -42 + earDroop))
                rightEar.addLine(to: CGPoint(x: 8, y: -24))
                rightEar.closeSubpath()
                headCtx.fill(rightEar, with: .color(furDark))
                headCtx.stroke(rightEar, with: .color(outline), lineWidth: 2.2)

                var rightInner = Path()
                rightInner.move(to: CGPoint(x: 25, y: -14))
                rightInner.addLine(to: CGPoint(x: 29 + rightEarTwitch * 0.7, y: -34 + earDroop))
                rightInner.addLine(to: CGPoint(x: 13, y: -23))
                rightInner.closeSubpath()
                headCtx.fill(rightInner, with: .color(stateGlow.opacity(0.78)))

                // Head Rounded Silhouette
                let headRect = CGRect(x: -35, y: -28, width: 70, height: 54)
                let headPath = Path(roundedRect: headRect, cornerRadius: 24)
                headCtx.fill(headPath, with: .color(furMid))
                headCtx.stroke(headPath, with: .color(outline), lineWidth: 2.2)

                // Cyber forehead stripe
                headCtx.fill(Path(roundedRect: CGRect(x: -8, y: -24, width: 16, height: 3.5), cornerRadius: 2), with: .color(stateGlow.opacity(0.88)))

                // Visor Glass Frame
                let visorRect = CGRect(x: -27, y: -12, width: 54, height: 22)
                headCtx.fill(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(Color(red: 0.05, green: 0.08, blue: 0.16)))
                headCtx.stroke(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(stateGlow.opacity(0.48)), lineWidth: 1.1)

                // Eyes
                drawEyes(in: &headCtx, action: action, isPetted: isPetted, time: time, glow: stateGlow, neonCyan: neonCyan, neonGold: neonGold)

                // Whiskers
                let whiskerColor = neonCyan.opacity(0.65)
                for side in [-1.0, 1.0] {
                    let s = CGFloat(side)
                    var w1 = Path()
                    w1.move(to: CGPoint(x: s * 30, y: 2))
                    w1.addLine(to: CGPoint(x: s * 42, y: -1))
                    headCtx.stroke(w1, with: .color(whiskerColor), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))

                    var w2 = Path()
                    w2.move(to: CGPoint(x: s * 30, y: 7))
                    w2.addLine(to: CGPoint(x: s * 41, y: 9))
                    headCtx.stroke(w2, with: .color(whiskerColor), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                }

                // Cheek blush
                let blushAlpha = (isPetted || action == .done) ? 0.65 : 0.30
                headCtx.fill(Path(ellipseIn: CGRect(x: -27, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))
                headCtx.fill(Path(ellipseIn: CGRect(x: 18, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))

                // Nose & Mouth
                var nose = Path()
                nose.move(to: CGPoint(x: -3, y: 9))
                nose.addLine(to: CGPoint(x: 3, y: 9))
                nose.addLine(to: CGPoint(x: 0, y: 12))
                nose.closeSubpath()
                headCtx.fill(nose, with: .color(neonPink))

                var mouth = Path()
                if action == .responding {
                    let open = CGFloat(abs(sin(time * 12.0))) * 4.5 + 1.5
                    headCtx.fill(Path(ellipseIn: CGRect(x: -4, y: 12, width: 8, height: open)), with: .color(neonPink.opacity(0.85)))
                } else if action == .error {
                    mouth.move(to: CGPoint(x: -5, y: 16))
                    mouth.addQuadCurve(to: CGPoint(x: 5, y: 16), control: CGPoint(x: 0, y: 12))
                    headCtx.stroke(mouth, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                } else {
                    mouth.move(to: CGPoint(x: -6, y: 13.5))
                    mouth.addQuadCurve(to: CGPoint(x: 0, y: 13.5), control: CGPoint(x: -3, y: 17))
                    mouth.addQuadCurve(to: CGPoint(x: 6, y: 13.5), control: CGPoint(x: 3, y: 17))
                    headCtx.stroke(mouth, with: .color(.white.opacity(0.88)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                }
            }

            // 5. Action-Specific Paws & Props
            if isPetted {
                drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                drawFloatingHearts(in: &ctx, cx: cx, topY: headCenter.y - 34, time: time, color: neonPink)
            } else {
                switch action {
                case .coding:
                    drawCyberKeyboardAndTypingPaws(
                        in: &ctx, cx: cx, baseY: baseY + hop, time: time,
                        furMid: furMid, outline: outline,
                        primary: neonCyan, secondary: neonViolet, accent: neonPink, isTerminal: false
                    )
                case .runningCmd:
                    drawCyberKeyboardAndTypingPaws(
                        in: &ctx, cx: cx, baseY: baseY + hop, time: time,
                        furMid: furMid, outline: outline,
                        primary: neonEmerald, secondary: neonCyan, accent: neonGold, isTerminal: true
                    )
                case .reading:
                    drawReadingHoloDoc(
                        in: &ctx, cx: cx, baseY: baseY + hop, time: time,
                        furMid: furMid, outline: outline, cyan: neonCyan
                    )
                case .searching:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawSearchRadar(in: &ctx, cx: cx - 42, cy: headCenter.y - 4, time: time, teal: Color(red: 0.20, green: 0.86, blue: 0.82))
                case .delegating:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawHoloMiniDrone(in: &ctx, cx: cx - 48, cy: headCenter.y - 16, time: time, pink: neonPink, cyan: neonCyan)
                case .usingTool:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawSpinningGear(in: &ctx, cx: cx + 40, cy: headCenter.y - 26, time: time, amber: neonAmber)
                case .thinking:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawThinkingLightbulb(in: &ctx, cx: cx + 38, topY: headCenter.y - 28, time: time, gold: neonGold, cyan: neonCyan)
                case .done:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawCelebrationSparkles(in: &ctx, cx: cx, topY: headCenter.y - 18, time: time, cyan: neonCyan, gold: neonGold)
                case .sleeping:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawSleepingZzz(in: &ctx, cx: cx + 32, topY: headCenter.y - 26, time: time, color: neonCyan.opacity(0.85))
                case .error:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawErrorAlert(in: &ctx, cx: cx + 38, topY: headCenter.y - 26, time: time)
                case .listening:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawListeningPulse(in: &ctx, cx: cx, cy: headCenter.y - 22, time: time, cyan: neonCyan)
                case .responding:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                    drawRespondingSparkles(in: &ctx, cx: cx + 40, cy: headCenter.y - 12, time: time, color: neonEmerald)
                case .idle:
                    drawRestingPaws(in: &ctx, cx: cx, baseY: baseY + hop, furMid: furMid, outline: outline)
                }
            }
        }
    }

    // MARK: - Eyes Helper

    private func drawEyes(
        in ctx: inout GraphicsContext,
        action: PetAction,
        isPetted: Bool,
        time: TimeInterval,
        glow: Color,
        neonCyan: Color,
        neonGold: Color
    ) {
        if isPetted || action == .done {
            for x in [-13.0, 13.0] {
                var arc = Path()
                arc.move(to: CGPoint(x: x - 6, y: 1))
                arc.addQuadCurve(to: CGPoint(x: x + 6, y: 1), control: CGPoint(x: x, y: -8))
                ctx.stroke(arc, with: .color(glow), style: StrokeStyle(lineWidth: 2.8, lineCap: .round))
            }
            return
        }

        if action == .sleeping {
            for x in [-13.0, 13.0] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: 0))
                line.addQuadCurve(to: CGPoint(x: x + 6, y: 0), control: CGPoint(x: x, y: 3))
                ctx.stroke(line, with: .color(neonCyan.opacity(0.65)), style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
            return
        }

        if action == .error {
            let errColor = Color(red: 0.98, green: 0.44, blue: 0.52)
            for x in [-13.0, 13.0] {
                var x1 = Path()
                x1.move(to: CGPoint(x: x - 4.5, y: -5))
                x1.addLine(to: CGPoint(x: x + 4.5, y: 4))
                ctx.stroke(x1, with: .color(errColor), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))

                var x2 = Path()
                x2.move(to: CGPoint(x: x + 4.5, y: -5))
                x2.addLine(to: CGPoint(x: x - 4.5, y: 4))
                ctx.stroke(x2, with: .color(errColor), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
            }
            return
        }

        if action == .coding || action == .runningCmd {
            var left = Path()
            left.move(to: CGPoint(x: -18, y: -5))
            left.addLine(to: CGPoint(x: -9, y: -1))
            left.addLine(to: CGPoint(x: -18, y: 3))
            ctx.stroke(left, with: .color(glow), style: StrokeStyle(lineWidth: 2.8, lineCap: .round, lineJoin: .round))

            var right = Path()
            right.move(to: CGPoint(x: 18, y: -5))
            right.addLine(to: CGPoint(x: 9, y: -1))
            right.addLine(to: CGPoint(x: 18, y: 3))
            ctx.stroke(right, with: .color(glow), style: StrokeStyle(lineWidth: 2.8, lineCap: .round, lineJoin: .round))
            return
        }

        let blinkCycle = time.truncatingRemainder(dividingBy: 3.8)
        let isBlinking = blinkCycle > 3.65 && action != .listening && action != .reading

        if isBlinking {
            for x in [-13.0, 13.0] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: -1))
                line.addLine(to: CGPoint(x: x + 6, y: -1))
                ctx.stroke(line, with: .color(neonCyan), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
            }
            return
        }

        let eyeColor = action == .thinking ? neonGold : glow
        let lookX: CGFloat = {
            if action == .reading { return CGFloat(sin(time * 4.5) * 4.2) }
            if action == .searching { return CGFloat(sin(time * 3.4) * 3.8) }
            if action == .thinking { return CGFloat(sin(time * 2.2) * 3.0) }
            return 0
        }()
        let lookY: CGFloat = {
            if action == .reading { return 2.2 }
            if action == .thinking { return -2.2 }
            return 0
        }()

        for x in [-13.0, 13.0] {
            let eyeRect = CGRect(x: x - 5.5 + lookX * 0.4, y: -7 + lookY * 0.35, width: 11, height: 12)
            ctx.fill(Path(roundedRect: eyeRect, cornerRadius: 4.5), with: .color(eyeColor))
            let specRect = CGRect(x: x - 3 + lookX * 0.6, y: -5 + lookY * 0.5, width: 3.5, height: 3.5)
            ctx.fill(Path(roundedRect: specRect, cornerRadius: 1), with: .color(.white))
        }
    }

    // MARK: - Paws & Action Props

    private func drawRestingPaws(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        furMid: Color,
        outline: Color
    ) {
        let leftPaw = CGRect(x: cx - 22, y: baseY - 10, width: 15, height: 11)
        let rightPaw = CGRect(x: cx + 7, y: baseY - 10, width: 15, height: 11)
        ctx.fill(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
        ctx.fill(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
    }

    private func drawCyberKeyboardAndTypingPaws(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        time: TimeInterval,
        furMid: Color,
        outline: Color,
        primary: Color,
        secondary: Color,
        accent: Color,
        isTerminal: Bool
    ) {
        let kbRect = CGRect(x: cx - 37, y: baseY - 13, width: 74, height: 19)
        let kbPath = Path(roundedRect: kbRect, cornerRadius: 5)
        ctx.fill(kbPath, with: .color(Color(red: 0.04, green: 0.09, blue: 0.18).opacity(0.94)))
        ctx.stroke(kbPath, with: .color(primary), lineWidth: 1.5)

        if isTerminal {
            // Terminal prompt ">_" on mini holographic deck
            let prompt = Text(">_")
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(primary)
            ctx.draw(prompt, at: CGPoint(x: cx - 20, y: baseY - 3.5))

            // Animated command bars
            let activeBar = Int(time * 10.0) % 3
            for i in 0..<3 {
                let w: CGFloat = i == activeBar ? 26 : 16
                ctx.fill(
                    Path(roundedRect: CGRect(x: cx - 4, y: baseY - 9 + CGFloat(i) * 4.5, width: w, height: 2.5), cornerRadius: 1),
                    with: .color(i == activeBar ? primary : secondary.opacity(0.5))
                )
            }
        } else {
            let activeKey = Int(time * 18.0) % 10
            for row in 0..<2 {
                for col in 0..<5 {
                    let idx = row * 5 + col
                    let kx = cx - 31 + CGFloat(col) * 12.5
                    let ky = baseY - 9 + CGFloat(row) * 6.5
                    let keyColor: Color = (idx == activeKey || (idx + 3) % 10 == activeKey)
                        ? accent
                        : secondary.opacity(0.55)
                    ctx.fill(
                        Path(roundedRect: CGRect(x: kx, y: ky, width: 9.5, height: 4), cornerRadius: 1.2),
                        with: .color(keyColor)
                    )
                }
            }
        }

        // Rapid alternating paws hammering the deck
        let tap = sin(time * 28.0)
        let leftLift: CGFloat = tap > 0 ? -7.5 : 0.0
        let rightLift: CGFloat = tap <= 0 ? -7.5 : 0.0

        let leftPaw = CGRect(x: cx - 24, y: baseY - 16 + leftLift, width: 15, height: 11)
        let rightPaw = CGRect(x: cx + 9, y: baseY - 16 + rightLift, width: 15, height: 11)
        ctx.fill(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
        ctx.fill(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)

        // Flying cyber sparks
        for i in 0..<4 {
            let phase = (time * 2.6 + Double(i) * 0.25).truncatingRemainder(dividingBy: 1.0)
            let sx = cx + CGFloat(sin(Double(i) * 2.1 + time * 4.0) * 28.0)
            let sy = baseY - 14 - CGFloat(phase) * 28.0
            let alpha = 1.0 - phase
            ctx.fill(
                Path(roundedRect: CGRect(x: sx - 2, y: sy - 2, width: 4, height: 4), cornerRadius: 1),
                with: .color((i % 2 == 0 ? primary : accent).opacity(alpha))
            )
        }
    }

    private func drawReadingHoloDoc(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        time: TimeInterval,
        furMid: Color,
        outline: Color,
        cyan: Color
    ) {
        let bob = CGFloat(sin(time * 3.0) * 2.0)
        let docRect = CGRect(x: cx - 26, y: baseY - 24 + bob, width: 52, height: 28)
        let docPath = Path(roundedRect: docRect, cornerRadius: 6)
        ctx.fill(docPath, with: .color(Color(red: 0.05, green: 0.11, blue: 0.22).opacity(0.92)))
        ctx.stroke(docPath, with: .color(cyan), lineWidth: 1.4)

        // Document text lines with scanning highlight bar
        let scanLine = Int(time * 3.2) % 4
        for row in 0..<4 {
            let w: CGFloat = row == 3 ? 24 : 36
            let y = baseY - 19 + bob + CGFloat(row) * 5.2
            ctx.fill(
                Path(roundedRect: CGRect(x: cx - 18, y: y, width: w, height: 2.2), cornerRadius: 1),
                with: .color(row == scanLine ? .white : cyan.opacity(0.55))
            )
        }

        // Paws holding sides of the holographic tablet/doc
        let leftPaw = CGRect(x: cx - 32, y: baseY - 14 + bob, width: 13, height: 10)
        let rightPaw = CGRect(x: cx + 19, y: baseY - 14 + bob, width: 13, height: 10)
        ctx.fill(Path(roundedRect: leftPaw, cornerRadius: 5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: leftPaw, cornerRadius: 5), with: .color(outline), lineWidth: 1.6)
        ctx.fill(Path(roundedRect: rightPaw, cornerRadius: 5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: rightPaw, cornerRadius: 5), with: .color(outline), lineWidth: 1.6)
    }

    private func drawSearchRadar(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        teal: Color
    ) {
        let sweepX = cx + CGFloat(sin(time * 3.2) * 5.0)
        let sweepY = cy + CGFloat(cos(time * 2.5) * 4.0)

        // Pulsing sonar wave
        let phase = time.truncatingRemainder(dividingBy: 1.1) / 1.1
        let r = 10.0 + phase * 14.0
        ctx.stroke(
            Path(ellipseIn: CGRect(x: sweepX - r, y: sweepY - r, width: r * 2, height: r * 2)),
            with: .color(teal.opacity((1.0 - phase) * 0.65)),
            lineWidth: 1.4
        )

        // Neon magnifying glass lens + handle
        let lens = CGRect(x: sweepX - 9, y: sweepY - 9, width: 18, height: 18)
        ctx.fill(Path(ellipseIn: lens), with: .color(teal.opacity(0.22)))
        ctx.stroke(Path(ellipseIn: lens), with: .color(teal), lineWidth: 2.2)

        var handle = Path()
        handle.move(to: CGPoint(x: sweepX + 6.5, y: sweepY + 6.5))
        handle.addLine(to: CGPoint(x: sweepX + 14, y: sweepY + 14))
        ctx.stroke(handle, with: .color(teal), style: StrokeStyle(lineWidth: 3.0, lineCap: .round))
    }

    private func drawHoloMiniDrone(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        pink: Color,
        cyan: Color
    ) {
        let hoverY = cy + CGFloat(sin(time * 5.0) * 5.0)
        let hoverX = cx + CGFloat(cos(time * 2.5) * 3.0)

        // Mini cyber-cat hologram drone
        let body = CGRect(x: hoverX - 11, y: hoverY - 9, width: 22, height: 18)
        ctx.fill(Path(roundedRect: body, cornerRadius: 7), with: .color(pink.opacity(0.26)))
        ctx.stroke(Path(roundedRect: body, cornerRadius: 7), with: .color(pink), lineWidth: 1.5)

        // Mini ears
        var earL = Path()
        earL.move(to: CGPoint(x: hoverX - 9, y: hoverY - 7))
        earL.addLine(to: CGPoint(x: hoverX - 10, y: hoverY - 15))
        earL.addLine(to: CGPoint(x: hoverX - 3, y: hoverY - 9))
        earL.closeSubpath()
        ctx.fill(earL, with: .color(pink.opacity(0.75)))

        var earR = Path()
        earR.move(to: CGPoint(x: hoverX + 9, y: hoverY - 7))
        earR.addLine(to: CGPoint(x: hoverX + 10, y: hoverY - 15))
        earR.addLine(to: CGPoint(x: hoverX + 3, y: hoverY - 9))
        earR.closeSubpath()
        ctx.fill(earR, with: .color(pink.opacity(0.75)))

        // Glowing mini eyes
        ctx.fill(Path(ellipseIn: CGRect(x: hoverX - 6, y: hoverY - 2, width: 3.5, height: 3.5)), with: .color(cyan))
        ctx.fill(Path(ellipseIn: CGRect(x: hoverX + 2.5, y: hoverY - 2, width: 3.5, height: 3.5)), with: .color(cyan))
    }

    private func drawSpinningGear(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        amber: Color
    ) {
        let angle = time * 2.8
        let outerR: CGFloat = 11.5
        let innerR: CGFloat = 7.5
        for i in 0..<6 {
            let a = angle + Double(i) * (.pi / 3.0)
            var tooth = Path()
            tooth.move(to: CGPoint(x: cx + cos(a) * innerR, y: cy + sin(a) * innerR))
            tooth.addLine(to: CGPoint(x: cx + cos(a) * outerR, y: cy + sin(a) * outerR))
            ctx.stroke(tooth, with: .color(amber), style: StrokeStyle(lineWidth: 3.2, lineCap: .round))
        }
        ctx.stroke(Path(ellipseIn: CGRect(x: cx - 7, y: cy - 7, width: 14, height: 14)), with: .color(amber), lineWidth: 2.6)
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 2.5, y: cy - 2.5, width: 5, height: 5)), with: .color(.white))
    }

    private func drawThinkingLightbulb(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        gold: Color,
        cyan: Color
    ) {
        let bob = CGFloat(sin(time * 4.0) * 3.0)
        let pulse = 0.75 + 0.25 * sin(time * 6.5)
        let by = topY + bob

        ctx.fill(Path(ellipseIn: CGRect(x: cx - 15, y: by - 15, width: 30, height: 30)), with: .color(gold.opacity(0.24 * pulse)))
        for idx in 0..<6 {
            let angle = Double(idx) * (.pi / 3.0) + time * 0.8
            let r1: CGFloat = 11.5
            let r2: CGFloat = 15.5 + CGFloat(pulse * 2.0)
            var ray = Path()
            ray.move(to: CGPoint(x: cx + cos(angle) * r1, y: by + sin(angle) * r1))
            ray.addLine(to: CGPoint(x: cx + cos(angle) * r2, y: by + sin(angle) * r2))
            ctx.stroke(ray, with: .color(gold.opacity(0.85)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        }
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 8.5, y: by - 9, width: 17, height: 17)), with: .color(gold))
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 4, y: by - 5.5, width: 5, height: 5)), with: .color(.white.opacity(0.85)))
        ctx.fill(Path(roundedRect: CGRect(x: cx - 4.5, y: by + 7, width: 9, height: 5), cornerRadius: 2), with: .color(cyan))
    }

    private func drawRespondingSparkles(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        color: Color
    ) {
        for i in 0..<3 {
            let phase = (time * 1.4 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
            let x = cx + CGFloat(i) * 4.0
            let y = cy - CGFloat(phase) * 20.0
            let alpha = sin(phase * .pi)
            ctx.fill(Path(ellipseIn: CGRect(x: x - 3, y: y - 3, width: 6, height: 6)), with: .color(color.opacity(alpha)))
        }
    }

    private func drawFloatingHearts(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        color: Color
    ) {
        for i in 0..<3 {
            let phase = (time * 1.1 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
            let x = cx + CGFloat([-22, 0, 22][i]) + CGFloat(sin(time * 4.0 + Double(i)) * 4.0)
            let y = topY - CGFloat(phase) * 26.0
            let alpha = 1.0 - phase
            let heart = Text("♥")
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(color.opacity(alpha))
            ctx.draw(heart, at: CGPoint(x: x, y: y))
        }
    }

    private func drawCelebrationSparkles(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        cyan: Color,
        gold: Color
    ) {
        for i in 0..<5 {
            let phase = (time * 1.6 + Double(i) * 0.2).truncatingRemainder(dividingBy: 1.0)
            let angle = Double(i) * 0.72 - 1.44
            let dist = CGFloat(24.0 + phase * 26.0)
            let sx = cx + CGFloat(sin(angle)) * dist
            let sy = topY - CGFloat(cos(angle)) * dist * 0.7
            let alpha = 1.0 - phase
            let star = Text("✦")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle((i % 2 == 0 ? gold : cyan).opacity(alpha))
            ctx.draw(star, at: CGPoint(x: sx, y: sy))
        }
    }

    private func drawSleepingZzz(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        color: Color
    ) {
        let letters = ["z", "Z", "Z"]
        for i in 0..<3 {
            let phase = (time * 0.45 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
            let x = cx + CGFloat(phase * 16.0) + CGFloat(sin(time * 2.0 + Double(i)) * 3.0)
            let y = topY - CGFloat(phase * 28.0)
            let alpha = sin(phase * .pi)
            let sz = 10.0 + phase * 5.0
            let txt = Text(letters[i])
                .font(.system(size: sz, weight: .bold, design: .rounded))
                .foregroundStyle(color.opacity(alpha))
            ctx.draw(txt, at: CGPoint(x: x, y: y))
        }
    }

    private func drawErrorAlert(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval
    ) {
        let shake = CGFloat(sin(time * 24.0) * 2.0)
        let badge = CGRect(x: cx - 9 + shake, y: topY - 9, width: 18, height: 18)
        ctx.fill(Path(ellipseIn: badge), with: .color(Color(red: 0.98, green: 0.44, blue: 0.52)))
        let bang = Text("!")
            .font(.system(size: 13, weight: .heavy, design: .rounded))
            .foregroundStyle(.white)
        ctx.draw(bang, at: CGPoint(x: cx + shake, y: topY))
    }

    private func drawListeningPulse(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        cyan: Color
    ) {
        let phase = time.truncatingRemainder(dividingBy: 1.2) / 1.2
        let r = 24.0 + phase * 24.0
        let rect = CGRect(x: cx - r, y: cy - r * 0.6, width: r * 2, height: r * 1.2)
        ctx.stroke(Path(ellipseIn: rect), with: .color(cyan.opacity((1.0 - phase) * 0.55)), lineWidth: 1.6)
    }
}

// MARK: - Native Floating Window & Mouse Interaction Layer

final class PetPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class DraggablePetHostingView<Content: View>: NSHostingView<Content> {
    var onPetClicked: (() -> Void)?
    var menuProvider: (() -> NSMenu)?

    private var dragStartScreenPoint: NSPoint?
    private var windowStartOrigin: NSPoint?
    private var didDrag: Bool = false

    override func mouseDown(with event: NSEvent) {
        guard let win = window else { return }
        dragStartScreenPoint = NSEvent.mouseLocation
        windowStartOrigin = win.frame.origin
        didDrag = false
    }

    override func mouseDragged(with event: NSEvent) {
        guard let win = window,
              let startMouse = dragStartScreenPoint,
              let startOrigin = windowStartOrigin else { return }
        let current = NSEvent.mouseLocation
        let dx = current.x - startMouse.x
        let dy = current.y - startMouse.y
        if hypot(dx, dy) > 4.0 {
            didDrag = true
        }
        if didDrag {
            win.setFrameOrigin(NSPoint(x: startOrigin.x + dx, y: startOrigin.y + dy))
        }
    }

    override func mouseUp(with event: NSEvent) {
        if !didDrag {
            onPetClicked?()
        }
        dragStartScreenPoint = nil
        windowStartOrigin = nil
        didDrag = false
    }

    override func rightMouseDown(with event: NSEvent) {
        if let menu = menuProvider?() {
            NSMenu.popUpContextMenu(menu, with: event, for: self)
        }
    }
}

// MARK: - AppDelegate & Menu Bar Controller

@MainActor
final class PetAppDelegate: NSObject, NSApplicationDelegate {
    let viewModel = PetViewModel()
    var panel: PetPanel!
    var statusItem: NSStatusItem!
    var standaloneMode: Bool = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        standaloneMode = CommandLine.arguments.contains("--standalone")

        setupFloatingPanel()
        setupStatusBar()
        viewModel.onConfigChanged = { [weak self] in
            self?.syncWindowSettings()
        }

        startStdinReader()
    }

    private func setupFloatingPanel() {
        let panelSize = NSSize(width: 224, height: 204)
        let screenFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let initialOrigin = NSPoint(
            x: screenFrame.maxX - panelSize.width - 28,
            y: screenFrame.minY + 24
        )

        let p = PetPanel(
            contentRect: NSRect(origin: initialOrigin, size: panelSize),
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isOpaque = false
        p.backgroundColor = .clear
        p.hasShadow = false
        p.level = .floating
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.ignoresMouseEvents = false

        let hosting = DraggablePetHostingView(rootView: CyberCatRootView(vm: viewModel))
        hosting.onPetClicked = { [weak self] in
            self?.viewModel.triggerPetted()
        }
        hosting.menuProvider = { [weak self] in
            self?.buildContextMenu() ?? NSMenu()
        }
        p.contentView = hosting
        p.orderFrontRegardless()
        self.panel = p
    }

    private func setupStatusBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let btn = statusItem.button {
            if let img = NSImage(systemSymbolName: "cat.fill", accessibilityDescription: "DeepSeek Cyber Cat") {
                img.isTemplate = true
                btn.image = img
            } else {
                btn.title = "🐱"
            }
            btn.toolTip = "DeepSeek Harness Cyber Cat"
        }
        statusItem.menu = buildContextMenu()
    }

    private func buildContextMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false

        let header = NSMenuItem(title: "赛博小猫 · \(viewModel.effectiveMenuStatus)", action: nil, keyEquivalent: "")
        header.isEnabled = false
        menu.addItem(header)
        menu.addItem(.separator())

        let petItem = NSMenuItem(title: "摸摸小猫 (Pet)", action: #selector(petCatAction), keyEquivalent: "")
        petItem.target = self
        menu.addItem(petItem)

        let previewItem = NSMenuItem(title: "播放全动作演示 (Preview)", action: #selector(previewAction), keyEquivalent: "")
        previewItem.target = self
        menu.addItem(previewItem)

        menu.addItem(.separator())

        let bubbleItem = NSMenuItem(title: "显示状态文案标签 (Show Caption)", action: #selector(toggleBubbleAction), keyEquivalent: "")
        bubbleItem.state = viewModel.showBubble ? .on : .off
        bubbleItem.target = self
        menu.addItem(bubbleItem)

        let topItem = NSMenuItem(title: "窗口始终置顶 (Always on Top)", action: #selector(toggleTopAction), keyEquivalent: "")
        topItem.state = viewModel.alwaysOnTop ? .on : .off
        topItem.target = self
        menu.addItem(topItem)

        let sizeMenu = NSMenu()
        for (label, value) in [("小 (0.8x)", 0.8), ("标准 (1.0x)", 1.0), ("大 (1.25x)", 1.25)] {
            let item = NSMenuItem(title: label, action: #selector(setScaleAction(_:)), keyEquivalent: "")
            item.representedObject = value
            item.state = abs(Double(viewModel.scale) - value) < 0.05 ? .on : .off
            item.target = self
            sizeMenu.addItem(item)
        }
        let sizeRoot = NSMenuItem(title: "宠物大小 (Size)", action: nil, keyEquivalent: "")
        sizeRoot.submenu = sizeMenu
        menu.addItem(sizeRoot)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "退出小宠物 (Quit)", action: #selector(quitAction), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        return menu
    }

    private func syncWindowSettings() {
        panel.level = viewModel.alwaysOnTop ? .floating : .normal
        statusItem.menu = buildContextMenu()
    }

    @objc private func petCatAction() {
        viewModel.triggerPetted()
    }

    @objc private func previewAction() {
        viewModel.playBuiltInPreview()
    }

    @objc private func toggleBubbleAction() {
        viewModel.showBubble.toggle()
        syncWindowSettings()
    }

    @objc private func toggleTopAction() {
        viewModel.alwaysOnTop.toggle()
        syncWindowSettings()
    }

    @objc private func setScaleAction(_ sender: NSMenuItem) {
        if let val = sender.representedObject as? Double {
            viewModel.scale = CGFloat(val)
            syncWindowSettings()
        }
    }

    @objc private func quitAction() {
        NSApp.terminate(nil)
    }

    private func startStdinReader() {
        let isStandalone = standaloneMode
        let vm = viewModel
        DispatchQueue.global(qos: .userInitiated).async {
            let decoder = JSONDecoder()
            while let line = readLine(strippingNewline: true) {
                let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if trimmed.isEmpty { continue }
                guard let data = trimmed.data(using: .utf8),
                      let msg = try? decoder.decode(IncomingMessage.self, from: data) else {
                    continue
                }
                Task { @MainActor in
                    vm.apply(msg)
                }
            }
            if !isStandalone {
                Task { @MainActor in
                    NSApp.terminate(nil)
                }
            }
        }
    }
}

@main
struct AgentPetApp {
    static func main() {
        let app = NSApplication.shared
        let delegate = PetAppDelegate()
        app.delegate = delegate
        app.run()
    }
}
