import AppKit
import Foundation
import SwiftUI

// MARK: - IPC Protocol Models

enum PetState: String, Codable {
    case idle
    case listening
    case thinking
    case toolCalling = "tool_calling"
    case responding
    case done
    case error
    case sleeping
}

struct IncomingMessage: Decodable {
    let kind: String
    let state: String?
    let title: String?
    let detail: String?
    let toolName: String?
    let toolCategory: String?
    let turn: Int?
    let step: Int?
    let thoughtChars: Int?
    let activeTools: Int?
    let showBubble: Bool?
    let alwaysOnTop: Bool?
    let scale: Double?
}

// MARK: - Observable State Store

@MainActor
final class PetViewModel: ObservableObject {
    @Published var state: PetState = .idle
    @Published var title: String = ""
    @Published var detail: String = ""
    @Published var toolName: String = ""
    @Published var toolCategory: String = ""
    @Published var turn: Int = 0
    @Published var step: Int = 0
    @Published var thoughtChars: Int = 0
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

    var effectiveDisplayState: String {
        if isPetted { return "Purring~" }
        switch state {
        case .idle: return "Idle"
        case .listening: return "Listening"
        case .thinking: return "Thinking"
        case .toolCalling: return toolName.isEmpty ? "Calling Tool" : "Tool: \(toolName)"
        case .responding: return "Responding"
        case .done: return "Done"
        case .error: return "Error"
        case .sleeping: return "Sleeping"
        }
    }

    func apply(_ msg: IncomingMessage) {
        switch msg.kind {
        case "state":
            previewTask?.cancel()
            if let raw = msg.state, let parsed = PetState(rawValue: raw) {
                state = parsed
            }
            title = msg.title ?? ""
            detail = msg.detail ?? ""
            toolName = msg.toolName ?? ""
            toolCategory = msg.toolCategory ?? ""
            if let t = msg.turn { turn = t }
            if let s = msg.step { step = s }
            if let chars = msg.thoughtChars { thoughtChars = chars }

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
            let steps: [(PetState, String, String, String, String, UInt64)] = [
                (.listening, "Got a task!", "Analyzing prompt...", "", "", 1_200_000_000),
                (.thinking, "DeepSeek Thinking...", "Tracing AST & planning patch strategy...", "", "", 2_600_000_000),
                (.toolCalling, "Running bash", "npm test -- --watch=false", "bash", "terminal", 2_600_000_000),
                (.toolCalling, "Running edit_file", "src/state-machine.js", "edit_file", "edit", 2_200_000_000),
                (.responding, "Writing reply...", "All checks passed! Ready to ship.", "", "", 2_000_000_000),
                (.done, "All done!", "Thought 1,420 chars · Ready!", "", "", 2_600_000_000),
                (.idle, "", "", "", "", 100_000_000),
            ]
            for (st, ttl, det, tool, cat, ns) in steps {
                if Task.isCancelled { return }
                state = st
                title = ttl
                detail = det
                toolName = tool
                toolCategory = cat
                try? await Task.sleep(nanoseconds: ns)
            }
        }
    }
}

// MARK: - Neon Theme Helpers

extension PetState {
    var accentColor: Color {
        switch self {
        case .idle: return Color(red: 0.22, green: 0.74, blue: 0.97)         // DeepSeek Cyan
        case .listening: return Color(red: 0.38, green: 0.85, blue: 0.98)    // Bright Sky
        case .thinking: return Color(red: 0.98, green: 0.80, blue: 0.18)     // Lightbulb Gold
        case .toolCalling: return Color(red: 0.65, green: 0.55, blue: 0.98)  // Cyber Violet
        case .responding: return Color(red: 0.20, green: 0.83, blue: 0.60)   // Mint Emerald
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
        case .toolCalling: return "terminal.fill"
        case .responding: return "bubble.left.and.text.bubble.right.fill"
        case .done: return "checkmark.seal.fill"
        case .error: return "exclamationmark.triangle.fill"
        case .sleeping: return "moon.zzz.fill"
        }
    }
}

// MARK: - SwiftUI Cyber Cat View

struct CyberCatRootView: View {
    @ObservedObject var vm: PetViewModel

    var shouldShowBubble: Bool {
        guard vm.showBubble else { return false }
        if vm.isPetted { return true }
        if vm.state == .idle && vm.title.isEmpty && vm.detail.isEmpty {
            return false
        }
        return true
    }

    var bubbleTitle: String {
        if vm.isPetted { return "Purr~ ♥" }
        if !vm.title.isEmpty { return vm.title }
        return vm.effectiveDisplayState
    }

    var bubbleDetail: String {
        if vm.isPetted { return "DeepSeek Cyber Cat feels loved!" }
        return vm.detail
    }

    var bubbleAccent: Color {
        if vm.isPetted { return Color(red: 0.96, green: 0.45, blue: 0.71) }
        return vm.state.accentColor
    }

    var body: some View {
        VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                if shouldShowBubble {
                    ThoughtBubbleView(
                        title: bubbleTitle,
                        detail: bubbleDetail,
                        symbol: vm.isPetted ? "heart.fill" : vm.state.badgeSymbol,
                        accent: bubbleAccent,
                        isAnimated: vm.state == .thinking || vm.state == .toolCalling || vm.state == .responding
                    )
                    .transition(.scale(scale: 0.88, anchor: .bottom).combined(with: .opacity))
                }
            }
            .frame(height: 76, alignment: .bottom)
            .animation(.spring(response: 0.32, dampingFraction: 0.76), value: shouldShowBubble)

            TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { timeline in
                CyberCatCanvas(
                    time: timeline.date.timeIntervalSinceReferenceDate,
                    state: vm.state,
                    toolCategory: vm.toolCategory,
                    isPetted: vm.isPetted,
                    isHovered: vm.isHovered
                )
            }
            .frame(width: 170, height: 144)
        }
        .frame(width: 244, height: 226)
        .scaleEffect(vm.scale)
        .onHover { hovering in
            vm.isHovered = hovering
        }
    }
}

struct ThoughtBubbleView: View {
    let title: String
    let detail: String
    let symbol: String
    let accent: Color
    let isAnimated: Bool

    var body: some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 5) {
                    Image(systemName: symbol)
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(accent)

                    Text(title)
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .foregroundStyle(.white)
                        .lineLimit(1)

                    Spacer(minLength: 2)

                    if isAnimated {
                        PulsingDotsView(color: accent)
                    }
                }

                if !detail.isEmpty {
                    Text(detail)
                        .font(.system(size: 10, weight: .regular, design: .monospaced))
                        .foregroundStyle(Color.white.opacity(0.84))
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .frame(maxWidth: 226, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.90))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(accent.opacity(0.75), lineWidth: 1.2)
            )
            .shadow(color: accent.opacity(0.28), radius: 8, x: 0, y: 3)

            // Speech bubble pointer
            BubblePointer()
                .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.90))
                .overlay(
                    BubblePointer()
                        .stroke(accent.opacity(0.75), lineWidth: 1.0)
                )
                .frame(width: 12, height: 6)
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

struct PulsingDotsView: View {
    let color: Color

    var body: some View {
        TimelineView(.animation(minimumInterval: 0.12)) { ctx in
            let t = ctx.date.timeIntervalSinceReferenceDate
            HStack(spacing: 2.5) {
                ForEach(0..<3, id: \.self) { idx in
                    let phase = sin(t * 6.0 - Double(idx) * 0.9)
                    Circle()
                        .fill(color.opacity(0.4 + 0.6 * max(0, phase)))
                        .frame(width: 4, height: 4)
                }
            }
        }
    }
}

// MARK: - Procedural 60fps Cyber Cat Renderer

struct CyberCatCanvas: View {
    let time: TimeInterval
    let state: PetState
    let toolCategory: String
    let isPetted: Bool
    let isHovered: Bool

    var body: some View {
        Canvas { ctx, size in
            let cx = size.width * 0.5
            let baseY = size.height * 0.84

            // Motion parameters per state
            let breathe = sin(time * (state == .sleeping ? 1.5 : 3.2)) * (state == .sleeping ? 1.4 : 2.0)
            let hop: CGFloat = {
                if state == .done {
                    return -abs(sin(time * 7.5)) * 11.0
                }
                if state == .error {
                    return -abs(sin(time * 14.0)) * 4.0
                }
                if isPetted {
                    return -abs(sin(time * 8.0)) * 4.5
                }
                if state == .responding {
                    return -abs(sin(time * 6.0)) * 3.5
                }
                return 0
            }()

            let headTiltDegrees: Double = {
                if isPetted { return sin(time * 9.0) * 8.0 }
                switch state {
                case .thinking: return sin(time * 2.4) * 10.5
                case .listening: return -6.0 + sin(time * 3.0) * 2.0
                case .toolCalling: return sin(time * 14.0) * 2.8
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
            let neonGold = Color(red: 0.99, green: 0.84, blue: 0.24)
            let stateGlow = isPetted ? neonPink : state.accentColor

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
                if isPetted || state == .done { return 8.0 }
                if state == .toolCalling { return 10.5 }
                if state == .sleeping { return 1.1 }
                return 2.8
            }()
            let tailSwing = CGFloat(sin(time * tailSpeed)) * (state == .sleeping ? 4.0 : 11.0)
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
            // Glowing tail tip node
            let tipRect = CGRect(x: tailTip.x - 4.5, y: tailTip.y - 4.5, width: 9, height: 9)
            ctx.fill(Path(ellipseIn: tipRect), with: .color(stateGlow))

            // 3. Sitting Cat Body
            let bodyY = baseY - 34 + hop + breathe * 0.45
            let bodyRect = CGRect(x: cx - 31, y: bodyY - 10, width: 62, height: 48)
            let bodyPath = Path(roundedRect: bodyRect, cornerRadius: 24)
            ctx.fill(bodyPath, with: .color(furDark))
            ctx.stroke(bodyPath, with: .color(outline), lineWidth: 2.2)

            // Belly cyber-panel highlight
            let bellyRect = CGRect(x: cx - 17, y: bodyY + 2, width: 34, height: 28)
            ctx.fill(Path(roundedRect: bellyRect, cornerRadius: 14), with: .color(furMid))

            // Glowing Cyber Chest Core (diamond)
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
            ctx.fill(Path(ellipseIn: CGRect(x: cx - 4, y: bodyY - 4, width: 8, height: 8)), with: .color(neonCyan))

            // 4. Head Group (with tilt transform!)
            let headCenter = CGPoint(x: cx, y: bodyY - 26 + breathe * 0.5)
            ctx.drawLayer { headCtx in
                headCtx.translateBy(x: headCenter.x, y: headCenter.y)
                headCtx.rotate(by: Angle(degrees: headTiltDegrees))

                // Ears (with occasional twitch)
                let twitchPhase = sin(time * 2.1)
                let leftEarTwitch: CGFloat = (twitchPhase > 0.94 && state != .sleeping) ? -4.0 : 0.0
                let rightEarTwitch: CGFloat = (sin(time * 1.7 + 1.4) > 0.95 && state != .sleeping) ? 4.0 : 0.0
                let earDroop: CGFloat = state == .sleeping ? 5.0 : (state == .error ? 4.0 : 0.0)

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
                headCtx.fill(leftInner, with: .color(stateGlow.opacity(0.75)))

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
                headCtx.fill(rightInner, with: .color(stateGlow.opacity(0.75)))

                // Head Rounded Silhouette
                let headRect = CGRect(x: -35, y: -28, width: 70, height: 54)
                let headPath = Path(roundedRect: headRect, cornerRadius: 24)
                headCtx.fill(headPath, with: .color(furMid))
                headCtx.stroke(headPath, with: .color(outline), lineWidth: 2.2)

                // Cyber forehead pixel stripe (DeepSeek accent)
                let stripeRect = CGRect(x: -8, y: -24, width: 16, height: 3.5)
                headCtx.fill(Path(roundedRect: stripeRect, cornerRadius: 2), with: .color(neonCyan.opacity(0.85)))

                // Subtle visor glass frame around eyes
                let visorRect = CGRect(x: -27, y: -12, width: 54, height: 22)
                headCtx.fill(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(Color(red: 0.05, green: 0.08, blue: 0.16)))
                headCtx.stroke(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(stateGlow.opacity(0.45)), lineWidth: 1.1)

                // Eyes
                drawEyes(in: &headCtx, state: state, isPetted: isPetted, time: time, glow: stateGlow, neonCyan: neonCyan, neonGold: neonGold)

                // Cyber Whiskers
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
                let blushAlpha = (isPetted || state == .done) ? 0.65 : 0.30
                headCtx.fill(Path(ellipseIn: CGRect(x: -27, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))
                headCtx.fill(Path(ellipseIn: CGRect(x: 18, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))

                // Cute Nose & Mouth
                var nose = Path()
                nose.move(to: CGPoint(x: -3, y: 9))
                nose.addLine(to: CGPoint(x: 3, y: 9))
                nose.addLine(to: CGPoint(x: 0, y: 12))
                nose.closeSubpath()
                headCtx.fill(nose, with: .color(neonPink))

                var mouth = Path()
                if state == .responding {
                    let open = CGFloat(abs(sin(time * 12.0))) * 4.5 + 1.5
                    let mRect = CGRect(x: -4, y: 12, width: 8, height: open)
                    headCtx.fill(Path(ellipseIn: mRect), with: .color(neonPink.opacity(0.85)))
                } else if state == .error {
                    mouth.move(to: CGPoint(x: -5, y: 16))
                    mouth.addQuadCurve(to: CGPoint(x: 5, y: 16), control: CGPoint(x: 0, y: 12))
                    headCtx.stroke(mouth, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                } else {
                    // Classic cat "w" mouth
                    mouth.move(to: CGPoint(x: -6, y: 13.5))
                    mouth.addQuadCurve(to: CGPoint(x: 0, y: 13.5), control: CGPoint(x: -3, y: 17))
                    mouth.addQuadCurve(to: CGPoint(x: 6, y: 13.5), control: CGPoint(x: 3, y: 17))
                    headCtx.stroke(mouth, with: .color(.white.opacity(0.88)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                }
            }

            // 5. Paws & State Props (Holographic Keyboard / Lightbulb / Hearts / Zzz / Sparkles)
            if state == .toolCalling && !isPetted {
                drawCyberKeyboardAndTypingPaws(
                    in: &ctx,
                    cx: cx,
                    baseY: baseY + hop,
                    time: time,
                    furMid: furMid,
                    outline: outline,
                    neonCyan: neonCyan,
                    neonViolet: neonViolet,
                    neonPink: neonPink
                )
            } else {
                // Resting cute paws
                let pawY = baseY - 2 + hop
                let leftPaw = CGRect(x: cx - 22, y: pawY - 8, width: 15, height: 11)
                let rightPaw = CGRect(x: cx + 7, y: pawY - 8, width: 15, height: 11)
                ctx.fill(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(furMid))
                ctx.stroke(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
                ctx.fill(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(furMid))
                ctx.stroke(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
            }

            // State-specific floating overlays above/around head
            if isPetted {
                drawFloatingHearts(in: &ctx, cx: cx, topY: headCenter.y - 34, time: time, color: neonPink)
            } else {
                switch state {
                case .thinking:
                    drawThinkingLightbulb(in: &ctx, cx: cx + 38, topY: headCenter.y - 30, time: time, gold: neonGold, cyan: neonCyan)
                case .done:
                    drawCelebrationSparkles(in: &ctx, cx: cx, topY: headCenter.y - 18, time: time, cyan: neonCyan, gold: neonGold)
                case .sleeping:
                    drawSleepingZzz(in: &ctx, cx: cx + 32, topY: headCenter.y - 26, time: time, color: neonCyan.opacity(0.85))
                case .error:
                    drawErrorAlert(in: &ctx, cx: cx + 38, topY: headCenter.y - 28, time: time)
                case .listening:
                    drawListeningPulse(in: &ctx, cx: cx, cy: headCenter.y - 22, time: time, cyan: neonCyan)
                default:
                    break
                }
            }
        }
    }

    // MARK: - Eyes Helper

    private func drawEyes(
        in ctx: inout GraphicsContext,
        state: PetState,
        isPetted: Bool,
        time: TimeInterval,
        glow: Color,
        neonCyan: Color,
        neonGold: Color
    ) {
        if isPetted || state == .done {
            // Happy "^ ^" arcs
            for x in [-13.0, 13.0] {
                var arc = Path()
                arc.move(to: CGPoint(x: x - 6, y: 1))
                arc.addQuadCurve(to: CGPoint(x: x + 6, y: 1), control: CGPoint(x: x, y: -8))
                ctx.stroke(arc, with: .color(glow), style: StrokeStyle(lineWidth: 2.8, lineCap: .round))
            }
            return
        }

        if state == .sleeping {
            // Closed peaceful "- -" eyes
            for x in [-13.0, 13.0] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: 0))
                line.addQuadCurve(to: CGPoint(x: x + 6, y: 0), control: CGPoint(x: x, y: 3))
                ctx.stroke(line, with: .color(neonCyan.opacity(0.65)), style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
            return
        }

        if state == .error {
            // Dizzy "X X" eyes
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

        if state == .toolCalling {
            // Intense focused glowing "> <" / laser coder eyes
            var left = Path()
            left.move(to: CGPoint(x: -18, y: -5))
            left.addLine(to: CGPoint(x: -9, y: -1))
            left.addLine(to: CGPoint(x: -18, y: 3))
            ctx.stroke(left, with: .color(neonCyan), style: StrokeStyle(lineWidth: 2.8, lineCap: .round, lineJoin: .round))

            var right = Path()
            right.move(to: CGPoint(x: 18, y: -5))
            right.addLine(to: CGPoint(x: 9, y: -1))
            right.addLine(to: CGPoint(x: 18, y: 3))
            ctx.stroke(right, with: .color(neonCyan), style: StrokeStyle(lineWidth: 2.8, lineCap: .round, lineJoin: .round))
            return
        }

        // Periodic natural blink every ~3.8s
        let blinkCycle = time.truncatingRemainder(dividingBy: 3.8)
        let isBlinking = blinkCycle > 3.65 && state != .listening

        if isBlinking {
            for x in [-13.0, 13.0] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: -1))
                line.addLine(to: CGPoint(x: x + 6, y: -1))
                ctx.stroke(line, with: .color(neonCyan), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
            }
            return
        }

        // Bright glowing cyber pixel-vector eyes
        let eyeColor = state == .thinking ? neonGold : neonCyan
        let lookX: CGFloat = state == .thinking ? CGFloat(sin(time * 2.2) * 3.0) : 0
        let lookY: CGFloat = state == .thinking ? -2.2 : 0

        for x in [-13.0, 13.0] {
            let eyeRect = CGRect(x: x - 5.5 + lookX * 0.4, y: -7 + lookY * 0.3, width: 11, height: 12)
            ctx.fill(Path(roundedRect: eyeRect, cornerRadius: 4.5), with: .color(eyeColor))
            // Crisp white pixel sparkle inside eye
            let specRect = CGRect(x: x - 3 + lookX * 0.6, y: -5 + lookY * 0.5, width: 3.5, height: 3.5)
            ctx.fill(Path(roundedRect: specRect, cornerRadius: 1), with: .color(.white))
        }
    }

    // MARK: - Holographic Keyboard & Rapid Typing Paws

    private func drawCyberKeyboardAndTypingPaws(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        time: TimeInterval,
        furMid: Color,
        outline: Color,
        neonCyan: Color,
        neonViolet: Color,
        neonPink: Color
    ) {
        // Holographic tilted mini-keyboard
        let kbRect = CGRect(x: cx - 36, y: baseY - 12, width: 72, height: 18)
        let kbPath = Path(roundedRect: kbRect, cornerRadius: 5)
        ctx.fill(kbPath, with: .color(Color(red: 0.05, green: 0.09, blue: 0.20).opacity(0.92)))
        ctx.stroke(kbPath, with: .color(neonCyan), lineWidth: 1.5)

        // Glowing animated keycaps
        let activeKey = Int(time * 18.0) % 10
        for row in 0..<2 {
            for col in 0..<5 {
                let idx = row * 5 + col
                let kx = cx - 30 + CGFloat(col) * 12.5
                let ky = baseY - 8.5 + CGFloat(row) * 6.5
                let keyColor: Color = (idx == activeKey || (idx + 3) % 10 == activeKey)
                    ? neonPink
                    : neonViolet.opacity(0.55)
                ctx.fill(
                    Path(roundedRect: CGRect(x: kx, y: ky, width: 9.5, height: 4), cornerRadius: 1.2),
                    with: .color(keyColor)
                )
            }
        }

        // Rapid alternating paws hammering the keyboard!
        let tap = sin(time * 28.0)
        let leftLift: CGFloat = tap > 0 ? -7.5 : 0.0
        let rightLift: CGFloat = tap <= 0 ? -7.5 : 0.0

        let leftPaw = CGRect(x: cx - 24, y: baseY - 15 + leftLift, width: 15, height: 11)
        let rightPaw = CGRect(x: cx + 9, y: baseY - 15 + rightLift, width: 15, height: 11)
        ctx.fill(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: leftPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
        ctx.fill(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(furMid))
        ctx.stroke(Path(roundedRect: rightPaw, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)

        // Flying cyber keystroke sparks
        for i in 0..<4 {
            let phase = (time * 2.6 + Double(i) * 0.25).truncatingRemainder(dividingBy: 1.0)
            let sx = cx + CGFloat(sin(Double(i) * 2.1 + time * 4.0) * 28.0)
            let sy = baseY - 14 - CGFloat(phase) * 28.0
            let alpha = 1.0 - phase
            let sparkColor = i % 2 == 0 ? neonCyan : neonPink
            ctx.fill(
                Path(roundedRect: CGRect(x: sx - 2, y: sy - 2, width: 4, height: 4), cornerRadius: 1),
                with: .color(sparkColor.opacity(alpha))
            )
        }
    }

    // MARK: - State Floating Effects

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

        // Soft glow halo
        ctx.fill(
            Path(ellipseIn: CGRect(x: cx - 15, y: by - 15, width: 30, height: 30)),
            with: .color(gold.opacity(0.24 * pulse))
        )

        // Radiating light rays
        for idx in 0..<6 {
            let angle = Double(idx) * (.pi / 3.0) + time * 0.8
            let r1: CGFloat = 11.5
            let r2: CGFloat = 15.5 + CGFloat(pulse * 2.0)
            var ray = Path()
            ray.move(to: CGPoint(x: cx + cos(angle) * r1, y: by + sin(angle) * r1))
            ray.addLine(to: CGPoint(x: cx + cos(angle) * r2, y: by + sin(angle) * r2))
            ctx.stroke(ray, with: .color(gold.opacity(0.85)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        }

        // Lightbulb glass + base
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 8.5, y: by - 9, width: 17, height: 17)), with: .color(gold))
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 4, y: by - 5.5, width: 5, height: 5)), with: .color(.white.opacity(0.85)))
        ctx.fill(
            Path(roundedRect: CGRect(x: cx - 4.5, y: by + 7, width: 9, height: 5), cornerRadius: 2),
            with: .color(cyan)
        )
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
        let panelSize = NSSize(width: 260, height: 244)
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

        let header = NSMenuItem(title: "DeepSeek Cyber Cat · \(viewModel.effectiveDisplayState)", action: nil, keyEquivalent: "")
        header.isEnabled = false
        menu.addItem(header)
        menu.addItem(.separator())

        let petItem = NSMenuItem(title: "摸摸小猫 (Pet Cyber Cat)", action: #selector(petCatAction), keyEquivalent: "")
        petItem.target = self
        menu.addItem(petItem)

        let previewItem = NSMenuItem(title: "播放状态演示 (Play Preview)", action: #selector(previewAction), keyEquivalent: "")
        previewItem.target = self
        menu.addItem(previewItem)

        menu.addItem(.separator())

        let bubbleItem = NSMenuItem(title: "显示思考/工具气泡 (Show Bubble)", action: #selector(toggleBubbleAction), keyEquivalent: "")
        bubbleItem.state = viewModel.showBubble ? .on : .off
        bubbleItem.target = self
        menu.addItem(bubbleItem)

        let topItem = NSMenuItem(title: "窗口始终置顶 (Always on Top)", action: #selector(toggleTopAction), keyEquivalent: "")
        topItem.state = viewModel.alwaysOnTop ? .on : .off
        topItem.target = self
        menu.addItem(topItem)

        // Size submenu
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
