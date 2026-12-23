import AppKit
import Foundation
import SwiftUI

// MARK: - IPC Protocol Models

enum PetAction: String, Codable, CaseIterable {
    case idle
    case listening
    case thinking
    case waitingApproval = "waiting_approval"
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
        case .waitingApproval: return "等你授权哦~"
        case .reading: return "翻阅资料中..."
        case .searching: return "查找线索中..."
        case .coding: return "疯狂敲代码中..."
        case .runningCmd: return "执行命令中..."
        case .delegating: return "派小帮手去了~"
        case .usingTool: return "动手处理中..."
        case .responding: return "整理回复中..."
        case .done: return "搞定啦！"
        case .error: return "哎呀，卡壳了！"
        case .sleeping: return ""
        }
    }

    var menuLabel: String {
        switch self {
        case .idle: return "工位摸鱼中"
        case .sleeping: return "趴桌打盹中 Zzz"
        default: return defaultCaption
        }
    }

    /// Warm, illustration-friendly accent colors (not cold sci-fi neon)
    var accentRGB: (Double, Double, Double) {
        switch self {
        case .idle: return (0.92, 0.64, 0.34)             // Warm Honey
        case .listening: return (0.34, 0.68, 0.92)        // Sky Blue
        case .thinking: return (0.96, 0.74, 0.22)         // Warm Bulb Gold
        case .waitingApproval: return (0.96, 0.52, 0.20)  // Warm Tangerine
        case .reading: return (0.36, 0.66, 0.88)          // Notebook Blue
        case .searching: return (0.24, 0.72, 0.64)        // Sage Teal
        case .coding: return (0.58, 0.48, 0.92)           // Cozy Lavender
        case .runningCmd: return (0.24, 0.74, 0.48)       // Mint Leaf
        case .delegating: return (0.92, 0.48, 0.66)       // Blossom Pink
        case .usingTool: return (0.90, 0.58, 0.26)        // Brass Amber
        case .responding: return (0.28, 0.74, 0.56)       // Fresh Mint
        case .done: return (0.30, 0.78, 0.44)             // Happy Leaf Green
        case .error: return (0.90, 0.38, 0.42)            // Soft Coral Red
        case .sleeping: return (0.64, 0.62, 0.68)         // Cozy Dusk
        }
    }

    var accentColor: Color {
        let (r, g, b) = accentRGB
        return Color(red: r, green: g, blue: b)
    }

    var badgeSymbol: String {
        switch self {
        case .idle: return "cup.and.saucer.fill"
        case .listening: return "ear"
        case .thinking: return "lightbulb.fill"
        case .waitingApproval: return "hand.raised.fill"
        case .reading: return "book.fill"
        case .searching: return "magnifyingglass"
        case .coding: return "keyboard.fill"
        case .runningCmd: return "terminal.fill"
        case .delegating: return "paperplane.fill"
        case .usingTool: return "wrench.and.screwdriver.fill"
        case .responding: return "bubble.left.and.bubble.right.fill"
        case .done: return "checkmark.seal.fill"
        case .error: return "exclamationmark.triangle.fill"
        case .sleeping: return "moon.zzz.fill"
        }
    }
}

enum PropKind: CaseIterable {
    case lightbulb
    case approvalCard
    case codingSparks
    case terminalGlow
    case openBook
    case magnifyingGlass
    case helperPlane
    case toolsGears
    case chatBubbles
    case sparkles
    case hearts
    case zzz
    case errorSteam
    case listeningNote
}

/// Distinct cute real-cat coat palettes so each Agent feels like its own furry office buddy!
struct CatCoatPalette {
    let furPrimary: Color
    let furBelly: Color
    let furStripe: Color
    let earInner: Color
    let pawColor: Color

    static func forAgent(id: String) -> CatCoatPalette {
        let lower = id.lowercased()
        if lower.contains("deepseek") || lower == "ds" {
            // Warm Cream-Ginger Tabby (奶橘猫)
            return CatCoatPalette(
                furPrimary: Color(red: 0.98, green: 0.85, blue: 0.66),
                furBelly: Color(red: 1.00, green: 0.96, blue: 0.89),
                furStripe: Color(red: 0.87, green: 0.60, blue: 0.34),
                earInner: Color(red: 0.98, green: 0.72, blue: 0.74),
                pawColor: Color(red: 1.00, green: 0.95, blue: 0.87)
            )
        }
        if lower.contains("codex") || lower == "cx" {
            // Cozy Tuxedo Kitty (奶牛黑猫)
            return CatCoatPalette(
                furPrimary: Color(red: 0.28, green: 0.29, blue: 0.34),
                furBelly: Color(red: 0.98, green: 0.97, blue: 0.95),
                furStripe: Color(red: 0.19, green: 0.20, blue: 0.24),
                earInner: Color(red: 0.96, green: 0.72, blue: 0.75),
                pawColor: Color(red: 0.98, green: 0.97, blue: 0.95)
            )
        }
        if lower.contains("workbuddy") || lower == "wb" {
            // British Shorthair Silver-Gray (蓝猫/银渐层)
            return CatCoatPalette(
                furPrimary: Color(red: 0.76, green: 0.80, blue: 0.86),
                furBelly: Color(red: 0.96, green: 0.97, blue: 0.99),
                furStripe: Color(red: 0.56, green: 0.61, blue: 0.69),
                earInner: Color(red: 0.97, green: 0.74, blue: 0.77),
                pawColor: Color(red: 0.95, green: 0.96, blue: 0.98)
            )
        }
        if lower.contains("doubao") || lower.contains("豆") {
            // Creamy Milk-Tea Ragdoll (布丁布偶猫)
            return CatCoatPalette(
                furPrimary: Color(red: 0.96, green: 0.92, blue: 0.86),
                furBelly: Color(red: 1.00, green: 0.99, blue: 0.96),
                furStripe: Color(red: 0.68, green: 0.55, blue: 0.44),
                earInner: Color(red: 0.98, green: 0.75, blue: 0.76),
                pawColor: Color(red: 1.00, green: 0.98, blue: 0.95)
            )
        }
        if lower.contains("claude") || lower == "cc" {
            // Cinnamon Ginger Kitty (肉桂小橘)
            return CatCoatPalette(
                furPrimary: Color(red: 0.94, green: 0.70, blue: 0.48),
                furBelly: Color(red: 1.00, green: 0.94, blue: 0.86),
                furStripe: Color(red: 0.78, green: 0.45, blue: 0.24),
                earInner: Color(red: 0.98, green: 0.70, blue: 0.72),
                pawColor: Color(red: 1.00, green: 0.93, blue: 0.84)
            )
        }
        // Calico / Milk-Caramel Kitty (三花/焦糖布丁猫)
        return CatCoatPalette(
            furPrimary: Color(red: 0.99, green: 0.94, blue: 0.86),
            furBelly: Color(red: 1.00, green: 0.98, blue: 0.94),
            furStripe: Color(red: 0.86, green: 0.58, blue: 0.36),
            earInner: Color(red: 0.98, green: 0.72, blue: 0.75),
            pawColor: Color(red: 1.00, green: 0.97, blue: 0.92)
        )
    }
}

struct IncomingPetSlot: Decodable {
    let id: String
    let source: String?
    let label: String?
    let badge: String?
    let colorHex: String?
    let state: String?
    let caption: String?
    let slotX: Double?
    let slotY: Double?
}

struct IncomingMessage: Decodable {
    let kind: String
    let state: String?
    let caption: String?
    let formationScale: Double?
    let pets: [IncomingPetSlot]?
    let showBubble: Bool?
    let alwaysShowBadge: Bool?
    let alwaysOnTop: Bool?
    let scale: Double?
}

func colorFromHex(_ hex: String?, fallback: Color = Color(red: 0.23, green: 0.51, blue: 0.96)) -> Color {
    guard let raw = hex?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
        return fallback
    }
    let cleaned = raw.hasPrefix("#") ? String(raw.dropFirst()) : raw
    guard cleaned.count == 6, let val = UInt64(cleaned, radix: 16) else {
        return fallback
    }
    let r = Double((val >> 16) & 0xFF) / 255.0
    let g = Double((val >> 8) & 0xFF) / 255.0
    let b = Double(val & 0xFF) / 255.0
    return Color(red: r, green: g, blue: b)
}

// MARK: - 60fps Smoothly Interpolated Desk-Kitten Skeletal Rig

@MainActor
final class CatRigAnimator {
    private var lastTime: TimeInterval?
    private var lastAction: PetAction = .idle
    private var lastPetted: Bool = false

    var transitionPulse: Double = 0.0

    // Formation position & scale interpolation
    var posX: Double = 0
    var posY: Double = 0
    var slotScale: Double = 1.0
    var slotOpacity: Double = 1.0

    // Skeletal pose (cat sitting on wooden stool behind wooden desk + laptop)
    var bodyX: Double = 0
    var bodyY: Double = 0
    var bodyScaleX: Double = 1.0
    var bodyScaleY: Double = 1.0
    var bodyTilt: Double = 0

    var headX: Double = 0
    var headY: Double = 0
    var headTilt: Double = 0
    var earLeftDeg: Double = 0
    var earRightDeg: Double = 0

    // Paws relative to desk surface center (0, 0 = right on the desk edge / keyboard!)
    var leftPawX: Double = -22
    var leftPawY: Double = 2
    var rightPawX: Double = 22
    var rightPawY: Double = 2

    var accentR: Double = 0.92
    var accentG: Double = 0.64
    var accentB: Double = 0.34

    var propWeight: [PropKind: Double] = Dictionary(uniqueKeysWithValues: PropKind.allCases.map { ($0, 0.0) })

    func step(
        now: TimeInterval,
        action: PetAction,
        isPetted: Bool,
        targetX: Double,
        targetY: Double,
        targetScale: Double,
        phaseOffset: Double
    ) {
        let dt: Double
        if let prev = lastTime {
            dt = min(0.05, max(0.001, now - prev))
        } else {
            dt = 1.0 / 60.0
            posX = targetX
            posY = targetY
            slotScale = targetScale * 0.78
            slotOpacity = 0.25
        }
        lastTime = now

        if action != lastAction || isPetted != lastPetted {
            transitionPulse = 1.0
            lastAction = action
            lastPetted = isPetted
        } else {
            transitionPulse *= exp(-dt * 7.2)
            if transitionPulse < 0.002 { transitionPulse = 0 }
        }

        let layoutBlend = 1.0 - exp(-dt * 7.5)
        posX += (targetX - posX) * layoutBlend
        posY += (targetY - posY) * layoutBlend
        slotScale += (targetScale - slotScale) * layoutBlend
        slotOpacity += (1.0 - slotOpacity) * layoutBlend

        let t = now + phaseOffset
        let target = computeTargetPose(t: t, action: action, isPetted: isPetted)

        let poseBlend = 1.0 - exp(-dt * 9.0)
        let pawBlend = 1.0 - exp(-dt * 15.0)
        let colorBlend = 1.0 - exp(-dt * 6.5)
        let propBlend = 1.0 - exp(-dt * 8.5)

        bodyX += (target.bodyX - bodyX) * poseBlend
        bodyY += (target.bodyY - bodyY) * poseBlend
        bodyScaleX += (target.bodyScaleX - bodyScaleX) * poseBlend
        bodyScaleY += (target.bodyScaleY - bodyScaleY) * poseBlend
        bodyTilt += (target.bodyTilt - bodyTilt) * poseBlend

        headX += (target.headX - headX) * poseBlend
        headY += (target.headY - headY) * poseBlend
        headTilt += (target.headTilt - headTilt) * poseBlend
        earLeftDeg += (target.earLeftDeg - earLeftDeg) * poseBlend
        earRightDeg += (target.earRightDeg - earRightDeg) * poseBlend

        leftPawX += (target.leftPawX - leftPawX) * pawBlend
        leftPawY += (target.leftPawY - leftPawY) * pawBlend
        rightPawX += (target.rightPawX - rightPawX) * pawBlend
        rightPawY += (target.rightPawY - rightPawY) * pawBlend

        let rgb = isPetted ? (0.95, 0.45, 0.65) : action.accentRGB
        accentR += (rgb.0 - accentR) * colorBlend
        accentG += (rgb.1 - accentG) * colorBlend
        accentB += (rgb.2 - accentB) * colorBlend

        let activeProp = activePropFor(action: action, isPetted: isPetted)
        for kind in PropKind.allCases {
            let goal = (kind == activeProp) ? 1.0 : 0.0
            let current = propWeight[kind] ?? 0.0
            let next = current + (goal - current) * propBlend
            propWeight[kind] = next < 0.004 ? 0.0 : (next > 0.996 ? 1.0 : next)
        }
    }

    var accentColor: Color {
        Color(red: accentR, green: accentG, blue: accentB)
    }

    private func activePropFor(action: PetAction, isPetted: Bool) -> PropKind? {
        if isPetted { return .hearts }
        switch action {
        case .idle: return nil
        case .listening: return .listeningNote
        case .thinking: return .lightbulb
        case .waitingApproval: return .approvalCard
        case .reading: return .openBook
        case .searching: return .magnifyingGlass
        case .coding: return .codingSparks
        case .runningCmd: return .terminalGlow
        case .delegating: return .helperPlane
        case .usingTool: return .toolsGears
        case .responding: return .chatBubbles
        case .done: return .sparkles
        case .error: return .errorSteam
        case .sleeping: return .zzz
        }
    }

    private struct TargetPose {
        var bodyX: Double = 0
        var bodyY: Double = 0
        var bodyScaleX: Double = 1.0
        var bodyScaleY: Double = 1.0
        var bodyTilt: Double = 0
        var headX: Double = 0
        var headY: Double = 0
        var headTilt: Double = 0
        var earLeftDeg: Double = 0
        var earRightDeg: Double = 0
        var leftPawX: Double = -22
        var leftPawY: Double = 2
        var rightPawX: Double = 22
        var rightPawY: Double = 2
    }

    private func computeTargetPose(t: TimeInterval, action: PetAction, isPetted: Bool) -> TargetPose {
        var p = TargetPose()
        let breathe = sin(t * (action == .sleeping ? 1.5 : 2.6))

        if isPetted {
            p.bodyY = -abs(sin(t * 7.0)) * 4.5
            p.headTilt = sin(t * 8.0) * 10.0
            p.earLeftDeg = -5.0
            p.earRightDeg = 5.0
            p.leftPawX = -20
            p.leftPawY = -8 + sin(t * 8.0) * 3.0
            p.rightPawX = 20
            p.rightPawY = -8 - sin(t * 8.0) * 3.0
            return p
        }

        switch action {
        case .idle:
            // Natural cozy desk cat: resting on desk, occasional look-around, face-groom, or stretch!
            let cycle = t.truncatingRemainder(dividingBy: 12.0)
            p.bodyY = breathe * 1.2
            p.bodyScaleY = 1.0 + breathe * 0.015
            p.headY = breathe * 1.0
            if cycle > 3.0 && cycle < 5.5 {
                let phase = sin((cycle - 3.0) / 2.5 * .pi)
                p.headTilt = phase * 8.0
                p.headX = phase * 3.0
            } else if cycle > 7.2 && cycle < 9.5 {
                // Cute paw lift to groom cheek
                let phase = sin((cycle - 7.2) / 2.3 * .pi)
                p.rightPawX = 14 - phase * 4.0
                p.rightPawY = 2 - phase * 22.0 + sin(t * 9.0) * 2.5 * phase
                p.headTilt = -phase * 6.5
            } else if cycle > 10.2 && cycle < 11.7 {
                // Happy little desk stretch
                let phase = sin((cycle - 10.2) / 1.5 * .pi)
                p.bodyY = -phase * 3.0
                p.bodyScaleY = 1.0 + phase * 0.06
                p.leftPawX = -26
                p.leftPawY = 2 - phase * 12.0
                p.rightPawX = 26
                p.rightPawY = 2 - phase * 12.0
            } else {
                p.headTilt = sin(t * 1.1) * 2.2
            }

        case .listening:
            p.bodyY = -3.0 + breathe * 1.0
            p.bodyScaleY = 1.04
            p.headY = -2.5
            p.headTilt = -6.5 + sin(t * 2.5) * 2.0
            p.earLeftDeg = 7.0
            p.earRightDeg = -7.0
            p.leftPawX = -20
            p.leftPawY = 0
            p.rightPawX = 20
            p.rightPawY = 0

        case .thinking:
            // Elbow propped on desk, right paw resting under chin (托腮思考!)
            let sway = sin(t * 1.8)
            p.bodyY = breathe * 1.2
            p.bodyTilt = sway * 2.2
            p.headTilt = sway * 10.0
            p.headX = sway * 2.5
            p.earLeftDeg = -3.0 + sway * 3.0
            p.earRightDeg = 3.0 + sway * 3.0
            p.leftPawX = -22
            p.leftPawY = 2
            p.rightPawX = 10
            p.rightPawY = -20 + sin(t * 3.0) * 1.8

        case .waitingApproval:
            // Leans forward above the laptop, waving BOTH fluffy paws eagerly at you!
            let bounce = abs(sin(t * 4.5))
            p.bodyY = -3.5 - bounce * 4.0
            p.headY = -3.0 - bounce * 2.0
            p.headTilt = sin(t * 3.6) * 7.0
            p.earLeftDeg = 6.0 + sin(t * 6.0) * 5.0
            p.earRightDeg = -6.0 - sin(t * 6.0) * 5.0
            p.leftPawX = -24
            p.leftPawY = -18 - sin(t * 7.0) * 5.5
            p.rightPawX = 24
            p.rightPawY = -18 + sin(t * 7.0) * 5.5

        case .reading:
            // Slightly leaning toward open paper notebook beside the laptop
            let pageCycle = t.truncatingRemainder(dividingBy: 2.2)
            let flipNod = (pageCycle > 1.85) ? sin((pageCycle - 1.85) / 0.35 * .pi) * 4.0 : 0.0
            p.bodyX = -4.0
            p.bodyY = 1.0 + breathe * 0.8
            p.headX = -4.0
            p.headY = 2.0 + flipNod * 0.5
            p.headTilt = -4.0 + sin(t * 1.8) * 2.5 + flipNod
            p.leftPawX = -28
            p.leftPawY = 1 + (pageCycle > 1.85 ? -5.0 : 0.0)
            p.rightPawX = 14
            p.rightPawY = 2

        case .searching:
            // Leaning side to side holding a brass magnifying glass peering over desk
            let peek = sin(t * 2.2)
            p.bodyX = peek * 5.5
            p.bodyTilt = peek * 4.5
            p.headX = peek * 4.5
            p.headTilt = peek * 8.0
            p.earLeftDeg = 5.0
            p.earRightDeg = -5.0
            p.leftPawX = -26 + peek * 4.0
            p.leftPawY = -14 + cos(t * 2.5) * 3.5
            p.rightPawX = 20
            p.rightPawY = 2

        case .coding, .runningCmd:
            // Leaning into the laptop, paws hammering the keyboard in realistic bursts!
            let isBurst = t.truncatingRemainder(dividingBy: 2.6) < 2.15
            let speed = action == .coding ? 24.0 : 20.0
            let tap = isBurst ? sin(t * speed) : 0.0
            p.bodyY = 2.0 + (isBurst ? abs(tap) * 1.3 : breathe * 0.8)
            p.bodyTilt = isBurst ? sin(t * 8.0) * 2.2 : 0
            p.headY = 3.0
            p.headTilt = isBurst ? sin(t * 10.0) * 3.0 : -3.0
            p.earLeftDeg = -6.0
            p.earRightDeg = 6.0
            p.leftPawX = -15
            p.leftPawY = -1 + (tap > 0 ? -7.5 : 0.5)
            p.rightPawX = 15
            p.rightPawY = -1 + (tap <= 0 ? -7.5 : 0.5)

        case .delegating:
            // Right paw waving off a cute little paper airplane helper
            p.bodyY = -2.0 + breathe * 1.2
            p.headTilt = -4.0 + sin(t * 2.4) * 4.5
            p.leftPawX = -20
            p.leftPawY = 2
            p.rightPawX = 26
            p.rightPawY = -18 + sin(t * 4.5) * 4.5

        case .usingTool:
            p.bodyY = breathe * 1.2
            p.headTilt = sin(t * 3.5) * 5.5
            p.leftPawX = -18 + sin(t * 6.0) * 3.0
            p.leftPawY = -4 + cos(t * 6.0) * 2.5
            p.rightPawX = 20 + cos(t * 6.0) * 3.0
            p.rightPawY = -8 + sin(t * 6.0) * 2.5

        case .responding:
            let bounce = abs(sin(t * 5.4))
            p.bodyY = -bounce * 3.5
            p.headY = -bounce * 2.0
            p.headTilt = sin(t * 4.0) * 5.0
            p.leftPawX = -20
            p.leftPawY = 1
            p.rightPawX = 22
            p.rightPawY = -12 - bounce * 5.5

        case .done:
            // Joyful hop off the stool with BOTH paws raised high cheering!
            let hop = abs(sin(t * 6.5))
            p.bodyY = -4.0 - hop * 10.0
            p.bodyScaleX = 1.0 - hop * 0.05
            p.bodyScaleY = 1.0 + hop * 0.07
            p.headY = -hop * 3.0
            p.headTilt = sin(t * 6.5) * 7.0
            p.earLeftDeg = 7.0
            p.earRightDeg = -7.0
            p.leftPawX = -26
            p.leftPawY = -24 - hop * 5.0
            p.rightPawX = 26
            p.rightPawY = -24 - hop * 5.0

        case .error:
            // Startled recoil back on stool + flattened ears!
            let shake = sin(t * 22.0)
            p.bodyX = shake * 2.5
            p.bodyY = 2.0
            p.headTilt = shake * 6.5
            p.earLeftDeg = -22.0
            p.earRightDeg = 22.0
            p.leftPawX = -26
            p.leftPawY = -10
            p.rightPawX = 26
            p.rightPawY = -10

        case .sleeping:
            // Flops forward cozily onto the wooden desk, chin resting on tucked paws next to the laptop!
            p.bodyY = 12.0 + breathe * 1.1
            p.bodyScaleX = 1.10 + breathe * 0.02
            p.bodyScaleY = 0.84 - breathe * 0.015
            p.headY = 16.0 + breathe * 1.0
            p.headX = -6.0
            p.headTilt = 11.0
            p.earLeftDeg = -14.0
            p.earRightDeg = 14.0
            p.leftPawX = -18
            p.leftPawY = 3.0
            p.rightPawX = 6
            p.rightPawY = 3.0
        }

        return p
    }
}

// MARK: - Multi-Pet Roster Store

@MainActor
final class PetEntity: Identifiable {
    let id: String
    var source: String
    var label: String
    var badge: String
    var brandColor: Color
    var coat: CatCoatPalette
    var action: PetAction
    var caption: String
    var targetX: Double
    var targetY: Double
    var phaseOffset: Double
    let rig = CatRigAnimator()

    init(
        id: String,
        source: String = "deepseek-harness",
        label: String = "DeepSeek Harness",
        badge: String = "DS",
        brandColor: Color = Color(red: 0.23, green: 0.51, blue: 0.96),
        action: PetAction = .idle,
        caption: String = "",
        targetX: Double = 0,
        targetY: Double = 4,
        phaseOffset: Double = 0
    ) {
        self.id = id
        self.source = source
        self.label = label
        self.badge = badge
        self.brandColor = brandColor
        self.coat = CatCoatPalette.forAgent(id: source)
        self.action = action
        self.caption = caption
        self.targetX = targetX
        self.targetY = targetY
        self.phaseOffset = phaseOffset
    }
}

@MainActor
final class PetViewModel: ObservableObject {
    @Published var pets: [PetEntity]
    @Published var formationScale: Double = 1.0
    @Published var showBubble: Bool = true
    @Published var alwaysShowBadge: Bool = true
    @Published var alwaysOnTop: Bool = true
    @Published var scale: CGFloat = 1.0
    @Published var pettedUntil: Date = .distantPast
    @Published var isHovered: Bool = false

    private var entityCache: [String: PetEntity] = [:]
    var onConfigChanged: (() -> Void)?
    var onVisibilityChanged: ((Bool) -> Void)?
    private var previewTask: Task<Void, Never>?

    init(startEmpty: Bool = false) {
        if startEmpty {
            self.pets = []
        } else {
            let primary = PetEntity(id: "deepseek-harness", source: "deepseek-harness", label: "DeepSeek Harness", badge: "DS")
            self.pets = [primary]
            self.entityCache[primary.id] = primary
        }
    }

    var isPetted: Bool {
        Date() < pettedUntil
    }

    var effectiveMenuStatus: String {
        if pets.isEmpty { return "待机中（等待 Agent 启动）" }
        if isPetted { return "呼噜呼噜~ ♥" }
        if pets.count > 1 {
            return "\(pets.count) 只小猫同桌办公中"
        }
        return pets.first?.action.menuLabel ?? "工位摸鱼中"
    }

    func apply(_ msg: IncomingMessage) {
        switch msg.kind {
        case "roster":
            previewTask?.cancel()
            let incomingPets = msg.pets ?? []
            if incomingPets.isEmpty {
                pets = []
                objectWillChange.send()
                onVisibilityChanged?(false)
                return
            }
            formationScale = msg.formationScale ?? 1.0
            var nextList: [PetEntity] = []
            for (idx, item) in incomingPets.enumerated() {
                let parsedAction = item.state.flatMap { PetAction(rawValue: $0) } ?? .idle
                let src = item.source ?? item.id
                let entity: PetEntity
                if let existing = entityCache[item.id] {
                    entity = existing
                } else {
                    entity = PetEntity(
                        id: item.id,
                        source: src,
                        label: item.label ?? item.id,
                        badge: item.badge ?? String(item.id.prefix(2)).uppercased(),
                        brandColor: colorFromHex(item.colorHex),
                        action: parsedAction,
                        caption: item.caption ?? parsedAction.defaultCaption,
                        targetX: item.slotX ?? 0,
                        targetY: item.slotY ?? 4,
                        phaseOffset: Double(idx) * 1.37
                    )
                    entityCache[item.id] = entity
                }
                entity.source = src
                entity.coat = CatCoatPalette.forAgent(id: src)
                entity.label = item.label ?? entity.label
                entity.badge = item.badge ?? entity.badge
                if let hex = item.colorHex {
                    entity.brandColor = colorFromHex(hex)
                }
                entity.action = parsedAction
                entity.caption = item.caption ?? parsedAction.defaultCaption
                entity.targetX = item.slotX ?? 0
                entity.targetY = item.slotY ?? 4
                nextList.append(entity)
            }
            pets = nextList
            objectWillChange.send()
            onVisibilityChanged?(true)

        case "state":
            previewTask?.cancel()
            let primary = entityCache["deepseek-harness"] ?? pets.first ?? PetEntity(id: "deepseek-harness")
            entityCache[primary.id] = primary
            if let raw = msg.state, let parsed = PetAction(rawValue: raw) {
                primary.action = parsed
                primary.caption = msg.caption ?? parsed.defaultCaption
            } else if let cap = msg.caption {
                primary.caption = cap
            }
            primary.targetX = 0
            primary.targetY = 4
            formationScale = 1.0
            pets = [primary]
            objectWillChange.send()
            onVisibilityChanged?(true)

        case "hide":
            previewTask?.cancel()
            pets = []
            objectWillChange.send()
            onVisibilityChanged?(false)

        case "config":
            if let bubble = msg.showBubble { showBubble = bubble }
            if let badge = msg.alwaysShowBadge { alwaysShowBadge = badge }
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

    func playSoloPreview() {
        previewTask?.cancel()
        previewTask = Task { @MainActor in
            let primary = entityCache["deepseek-harness"] ?? PetEntity(id: "deepseek-harness")
            entityCache[primary.id] = primary
            primary.targetX = 0
            primary.targetY = 4
            formationScale = 1.0
            pets = [primary]
            onVisibilityChanged?(true)

            let sequence: [(PetAction, UInt64)] = [
                (.listening, 1_500_000_000),
                (.thinking, 2_400_000_000),
                (.reading, 2_400_000_000),
                (.searching, 2_400_000_000),
                (.waitingApproval, 2_800_000_000),
                (.runningCmd, 2_400_000_000),
                (.coding, 2_500_000_000),
                (.delegating, 2_300_000_000),
                (.responding, 1_900_000_000),
                (.done, 2_500_000_000),
                (.sleeping, 2_800_000_000),
                (.idle, 100_000_000),
            ]
            for (nextAction, ns) in sequence {
                if Task.isCancelled { return }
                primary.action = nextAction
                primary.caption = nextAction.defaultCaption
                objectWillChange.send()
                try? await Task.sleep(nanoseconds: ns)
            }
        }
    }

    func playMultiPetFormationPreview() {
        previewTask?.cancel()
        previewTask = Task { @MainActor in
            func makeSlot(_ id: String, _ badge: String, _ hex: String, _ act: PetAction, _ x: Double, _ y: Double) -> IncomingPetSlot {
                IncomingPetSlot(id: id, source: id, label: badge, badge: badge, colorHex: hex, state: act.rawValue, caption: act.defaultCaption, slotX: x, slotY: y)
            }

            // 1 Pet: Solo DeepSeek at wooden desk
            applyRoster(scale: 1.0, slots: [
                makeSlot("deepseek-harness", "DS", "#3B82F6", .thinking, 0, 4)
            ])
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if Task.isCancelled { return }

            // 2 Pets: Tight cohesive dual studio desks (DS + Codex)
            applyRoster(scale: 0.72, slots: [
                makeSlot("deepseek-harness", "DS", "#3B82F6", .thinking, -49, 12),
                makeSlot("codex", "CX", "#10B981", .coding, 49, 12),
            ])
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if Task.isCancelled { return }

            // 3 Pets: Tight cohesive 品字型 studio! (WorkBuddy top needing approval, DS & Codex below)
            applyRoster(scale: 0.60, slots: [
                makeSlot("workbuddy", "WB", "#8B5CF6", .waitingApproval, 0, -40),
                makeSlot("deepseek-harness", "DS", "#3B82F6", .reading, -48, 34),
                makeSlot("codex", "CX", "#10B981", .runningCmd, 48, 34),
            ])
            try? await Task.sleep(nanoseconds: 3_400_000_000)
            if Task.isCancelled { return }

            // 4 Pets: Compact 田字型 studio (+ 豆包工作)
            applyRoster(scale: 0.54, slots: [
                makeSlot("deepseek-harness", "DS", "#3B82F6", .thinking, -46, -38),
                makeSlot("codex", "CX", "#10B981", .coding, 46, -38),
                makeSlot("workbuddy", "WB", "#8B5CF6", .reading, -46, 36),
                makeSlot("doubao-work", "豆包", "#0EA5E9", .searching, 46, 36),
            ])
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            if Task.isCancelled { return }

            // Celebrate together -> smoothly settle back to solo DS
            applyRoster(scale: 0.60, slots: [
                makeSlot("deepseek-harness", "DS", "#3B82F6", .done, 0, -40),
                makeSlot("codex", "CX", "#10B981", .done, -48, 34),
                makeSlot("workbuddy", "WB", "#8B5CF6", .done, 48, 34),
            ])
            try? await Task.sleep(nanoseconds: 2_400_000_000)
            if Task.isCancelled { return }

            applyRoster(scale: 1.0, slots: [
                makeSlot("deepseek-harness", "DS", "#3B82F6", .idle, 0, 4)
            ])
        }
    }

    private func applyRoster(scale: Double, slots: [IncomingPetSlot]) {
        let msg = IncomingMessage(
            kind: "roster",
            state: nil,
            caption: nil,
            formationScale: scale,
            pets: slots,
            showBubble: nil,
            alwaysShowBadge: nil,
            alwaysOnTop: nil,
            scale: nil
        )
        apply(msg)
    }
}

// MARK: - SwiftUI Multi-Pet Cozy Studio Root View

struct CyberCatRootView: View {
    @ObservedObject var vm: PetViewModel

    var body: some View {
        Group {
            if vm.pets.isEmpty {
                Color.clear
            } else {
                TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { timeline in
                    let t = timeline.date.timeIntervalSinceReferenceDate
                    let isMulti = vm.pets.count > 1
                    let showBadge = isMulti || vm.alwaysShowBadge

                    ZStack {
                        // Unified cozy studio rug binding multiple pets into ONE cohesive scene!
                        if isMulti {
                            CozyStudioMatView(petCount: vm.pets.count, isHovered: vm.isHovered)
                                .transition(.scale(scale: 0.85).combined(with: .opacity))
                        }

                        // Render top-row pets behind bottom-row pets for natural 2.5D depth
                        ForEach(vm.pets.sorted { $0.targetY < $1.targetY }) { pet in
                            let _ = pet.rig.step(
                                now: t,
                                action: pet.action,
                                isPetted: vm.isPetted,
                                targetX: pet.targetX,
                                targetY: pet.targetY,
                                targetScale: vm.formationScale,
                                phaseOffset: pet.phaseOffset
                            )

                            SingleDeskCatSlotView(
                                time: t + pet.phaseOffset,
                                pet: pet,
                                isPetted: vm.isPetted,
                                isHovered: vm.isHovered,
                                showBubble: vm.showBubble,
                                showDeskBadge: showBadge
                            )
                            .scaleEffect(pet.rig.slotScale)
                            .opacity(pet.rig.slotOpacity)
                            .offset(x: pet.rig.posX, y: pet.rig.posY)
                        }
                    }
                    .animation(.spring(response: 0.42, dampingFraction: 0.82), value: isMulti)
                }
            }
        }
        .frame(width: 280, height: 256)
        .scaleEffect(vm.scale)
        .onHover { hovering in
            vm.isHovered = hovering
        }
    }
}

/// Soft warm studio rug & border unifying 2–6 pets into one cozy mini-office!
struct CozyStudioMatView: View {
    let petCount: Int
    let isHovered: Bool

    var matSize: CGSize {
        switch petCount {
        case 2: return CGSize(width: 214, height: 112)
        case 3: return CGSize(width: 216, height: 174)
        case 4: return CGSize(width: 214, height: 176)
        default: return CGSize(width: 252, height: 180)
        }
    }

    var matOffsetY: CGFloat {
        petCount == 2 ? 26 : 16
    }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 34, style: .continuous)
                .fill(Color(red: 0.99, green: 0.95, blue: 0.88).opacity(0.84))
                .overlay(
                    RoundedRectangle(cornerRadius: 34, style: .continuous)
                        .stroke(Color(red: 0.78, green: 0.62, blue: 0.44).opacity(isHovered ? 0.85 : 0.62), lineWidth: 2.0)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .stroke(Color(red: 0.86, green: 0.74, blue: 0.58).opacity(0.55), style: StrokeStyle(lineWidth: 1.2, dash: [5, 4]))
                        .padding(6)
                )
                .shadow(color: Color(red: 0.25, green: 0.16, blue: 0.08).opacity(0.18), radius: 10, x: 0, y: 4)
        }
        .frame(width: matSize.width, height: matSize.height)
        .offset(y: matOffsetY)
    }
}

struct SingleDeskCatSlotView: View {
    let time: TimeInterval
    let pet: PetEntity
    let isPetted: Bool
    let isHovered: Bool
    let showBubble: Bool
    let showDeskBadge: Bool

    var activeCaption: String {
        if isPetted { return "呼噜呼噜~ ♥" }
        return pet.caption
    }

    var shouldShowPill: Bool {
        guard showBubble else { return false }
        return !activeCaption.isEmpty
    }

    var pillAccent: Color {
        if isPetted { return Color(red: 0.95, green: 0.45, blue: 0.65) }
        return pet.action.accentColor
    }

    var body: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .bottom) {
                if shouldShowPill {
                    ActionPillView(
                        caption: activeCaption,
                        symbol: isPetted ? "heart.fill" : pet.action.badgeSymbol,
                        accent: pillAccent,
                        isAttention: pet.action == .waitingApproval && !isPetted
                    )
                }
            }
            .frame(height: 36, alignment: .bottom)

            CozyDeskCatCanvas(
                time: time,
                action: pet.action,
                rig: pet.rig,
                coat: pet.coat,
                brandColor: pet.brandColor,
                badgeText: showDeskBadge ? pet.badge : nil,
                isPetted: isPetted,
                isHovered: isHovered
            )
            .frame(width: 204, height: 162)
        }
    }
}

struct ActionPillView: View {
    let caption: String
    let symbol: String
    let accent: Color
    let isAttention: Bool

    private let tailWidth: CGFloat = 16
    private let tailHeight: CGFloat = 6

    var body: some View {
        let bubbleShape = SpeechBubbleShape(tailWidth: tailWidth, tailHeight: tailHeight)

        HStack(spacing: 5) {
            Image(systemName: symbol)
                .font(.system(size: 10.5, weight: .bold))
                .foregroundStyle(accent)

            Text(caption)
                .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                .foregroundStyle(Color(red: 1.0, green: 0.98, blue: 0.95))
                .lineLimit(1)
        }
        .padding(.horizontal, 11)
        .padding(.top, 5)
        .padding(.bottom, 5 + tailHeight)
        .background(
            bubbleShape
                .fill(Color(red: 0.21, green: 0.15, blue: 0.12).opacity(0.94))
                .shadow(
                    color: accent.opacity(isAttention ? 0.42 : 0.22),
                    radius: isAttention ? 8 : 4.5,
                    x: 0,
                    y: 2
                )
        )
        .overlay(
            bubbleShape
                .stroke(
                    accent.opacity(isAttention ? 0.96 : 0.82),
                    style: StrokeStyle(
                        lineWidth: isAttention ? 1.8 : 1.3,
                        lineCap: .round,
                        lineJoin: .round
                    )
                )
        )
    }
}

/// Single continuous speech bubble path (pill body + smoothly filleted pointer tail)
/// so fill, stroke, and shadow render seamlessly without any internal seam.
struct SpeechBubbleShape: Shape {
    var tailWidth: CGFloat = 16
    var tailHeight: CGFloat = 6

    func path(in rect: CGRect) -> Path {
        let th = min(tailHeight, rect.height * 0.4)
        let bodyBottom = rect.maxY - th
        let bodyHeight = max(0, bodyBottom - rect.minY)
        let r = min(bodyHeight * 0.5, rect.width * 0.5)
        let midX = rect.midX
        let maxHalfW = max(0, (rect.width - 2 * r) * 0.46)
        let hw = min(tailWidth * 0.5, maxHalfW)

        var p = Path()
        p.move(to: CGPoint(x: rect.minX + r, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX - r, y: rect.minY))
        p.addArc(
            center: CGPoint(x: rect.maxX - r, y: rect.minY + r),
            radius: r,
            startAngle: .degrees(-90),
            endAngle: .degrees(0),
            clockwise: false
        )
        if bodyBottom - r > rect.minY + r {
            p.addLine(to: CGPoint(x: rect.maxX, y: bodyBottom - r))
        }
        p.addArc(
            center: CGPoint(x: rect.maxX - r, y: bodyBottom - r),
            radius: r,
            startAngle: .degrees(0),
            endAngle: .degrees(90),
            clockwise: false
        )

        if hw > 1.0 && th > 0.5 {
            p.addLine(to: CGPoint(x: midX + hw, y: bodyBottom))
            p.addCurve(
                to: CGPoint(x: midX, y: rect.maxY),
                control1: CGPoint(x: midX + hw * 0.48, y: bodyBottom),
                control2: CGPoint(x: midX + hw * 0.14, y: rect.maxY)
            )
            p.addCurve(
                to: CGPoint(x: midX - hw, y: bodyBottom),
                control1: CGPoint(x: midX - hw * 0.14, y: rect.maxY),
                control2: CGPoint(x: midX - hw * 0.48, y: bodyBottom)
            )
        }

        p.addLine(to: CGPoint(x: rect.minX + r, y: bodyBottom))
        p.addArc(
            center: CGPoint(x: rect.minX + r, y: bodyBottom - r),
            radius: r,
            startAngle: .degrees(90),
            endAngle: .degrees(180),
            clockwise: false
        )
        if bodyBottom - r > rect.minY + r {
            p.addLine(to: CGPoint(x: rect.minX, y: rect.minY + r))
        }
        p.addArc(
            center: CGPoint(x: rect.minX + r, y: rect.minY + r),
            radius: r,
            startAngle: .degrees(180),
            endAngle: .degrees(270),
            clockwise: false
        )
        p.closeSubpath()
        return p
    }
}

// MARK: - Cozy Illustrated Office Kitten (Stool + Desk + Laptop + Mug + Plant)

struct CozyDeskCatCanvas: View {
    let time: TimeInterval
    let action: PetAction
    let rig: CatRigAnimator
    let coat: CatCoatPalette
    let brandColor: Color
    let badgeText: String?
    let isPetted: Bool
    let isHovered: Bool

    var body: some View {
        Canvas { ctx, size in
            let cx = size.width * 0.5
            let floorY = size.height * 0.88
            let deskTopY = floorY - 36.0
            let catX = cx + rig.bodyX

            // Warm illustration palette
            let ink = Color(red: 0.29, green: 0.20, blue: 0.15)           // Soft espresso outline
            let woodLight = Color(red: 0.88, green: 0.72, blue: 0.53)     // Oak desktop surface
            let woodMid = Color(red: 0.78, green: 0.59, blue: 0.40)       // Desk front apron
            let woodDark = Color(red: 0.62, green: 0.44, blue: 0.28)      // Stool / table legs
            let cushionColor = Color(red: 0.96, green: 0.91, blue: 0.83)  // Cozy stool cushion
            let blushPink = Color(red: 0.98, green: 0.60, blue: 0.64)
            let accent = rig.accentColor

            let pulse = rig.transitionPulse
            let squashX = rig.bodyScaleX * (1.0 + 0.08 * sin(pulse * .pi))
            let squashY = rig.bodyScaleY * (1.0 - 0.07 * sin(pulse * .pi))

            // 1. Soft Floor Shadow under Stool & Desk
            let floorShadow = CGRect(x: cx - 72, y: floorY - 4, width: 144, height: 14)
            ctx.fill(Path(ellipseIn: floorShadow), with: .color(Color(red: 0.24, green: 0.16, blue: 0.10).opacity(0.18)))

            // Warm floor ripple when waiting for approval!
            let aprW = rig.propWeight[.approvalCard] ?? 0
            if aprW > 0.01 {
                let phase = time.truncatingRemainder(dividingBy: 1.5) / 1.5
                let rw = 136.0 + phase * 34.0
                let rh = 16.0 + phase * 8.0
                ctx.stroke(
                    Path(ellipseIn: CGRect(x: cx - rw * 0.5, y: floorY + 3 - rh * 0.5, width: rw, height: rh)),
                    with: .color(Color(red: 0.96, green: 0.52, blue: 0.20).opacity((1.0 - phase) * 0.65 * aprW)),
                    lineWidth: 1.8
                )
            }

            // 2. Wooden Stool Behind Desk (凳子：木圆凳 + 坐垫 + 四条木凳腿)
            let stoolY = deskTopY + 6
            // Stool back legs peeking below desk
            for lx in [-24.0, 24.0] {
                var leg = Path()
                leg.move(to: CGPoint(x: cx + lx, y: stoolY + 4))
                leg.addLine(to: CGPoint(x: cx + lx * 1.18, y: floorY + 2))
                ctx.stroke(leg, with: .color(ink), style: StrokeStyle(lineWidth: 7.5, lineCap: .round))
                ctx.stroke(leg, with: .color(woodDark), style: StrokeStyle(lineWidth: 4.5, lineCap: .round))
            }
            // Stool wooden seat & soft cushion peeking on left/right of cat
            let stoolSeat = CGRect(x: cx - 35, y: stoolY - 5, width: 70, height: 13)
            ctx.fill(Path(roundedRect: stoolSeat, cornerRadius: 6), with: .color(woodMid))
            ctx.stroke(Path(roundedRect: stoolSeat, cornerRadius: 6), with: .color(ink), lineWidth: 1.8)
            let cushion = CGRect(x: cx - 31, y: stoolY - 8, width: 62, height: 8)
            ctx.fill(Path(roundedRect: cushion, cornerRadius: 4), with: .color(cushionColor))
            ctx.stroke(Path(roundedRect: cushion, cornerRadius: 4), with: .color(ink), lineWidth: 1.4)

            // 3. Fluffy Animated Cat Tail curling playfully beside the stool!
            let tailSpeed: Double = {
                if isPetted || action == .done { return 8.0 }
                if action == .waitingApproval { return 6.5 }
                if action == .coding || action == .runningCmd { return 8.8 }
                if action == .sleeping { return 1.0 }
                return 2.4
            }()
            let tailAmp: Double = action == .sleeping ? 3.0 : 10.0
            let tailSwing = CGFloat(sin(time * tailSpeed) * tailAmp)
            let tailStart = CGPoint(x: catX + 22, y: stoolY - 6 + rig.bodyY * 0.5)
            let tailTip = CGPoint(x: catX + 54 + tailSwing, y: stoolY - 38 + rig.bodyY * 0.4)
            var tailPath = Path()
            tailPath.move(to: tailStart)
            tailPath.addCurve(
                to: tailTip,
                control1: CGPoint(x: catX + 46, y: stoolY - 4),
                control2: CGPoint(x: catX + 56 + tailSwing * 0.5, y: stoolY - 22)
            )
            ctx.stroke(tailPath, with: .color(ink), style: StrokeStyle(lineWidth: 11.5, lineCap: .round))
            ctx.stroke(tailPath, with: .color(coat.furPrimary), style: StrokeStyle(lineWidth: 8.0, lineCap: .round))
            // Cute fluffy striped tail tip
            ctx.fill(Path(ellipseIn: CGRect(x: tailTip.x - 4.5, y: tailTip.y - 4.5, width: 9, height: 9)), with: .color(coat.furStripe))

            // 4. Fluffy Kitten Body sitting on Stool (behind the desk!)
            let bodyCenterY = deskTopY - 8 + rig.bodyY
            ctx.drawLayer { bodyCtx in
                bodyCtx.translateBy(x: catX, y: bodyCenterY)
                bodyCtx.rotate(by: Angle(degrees: rig.bodyTilt))
                bodyCtx.scaleBy(x: squashX, y: squashY)

                let bodyRect = CGRect(x: -29, y: -26, width: 58, height: 44)
                let bodyPath = Path(roundedRect: bodyRect, cornerRadius: 22)
                bodyCtx.fill(bodyPath, with: .color(coat.furPrimary))
                bodyCtx.stroke(bodyPath, with: .color(ink), lineWidth: 2.0)

                // Soft cream belly patch
                let bellyRect = CGRect(x: -16, y: -15, width: 32, height: 28)
                bodyCtx.fill(Path(roundedRect: bellyRect, cornerRadius: 14), with: .color(coat.furBelly))

                // Cute cozy fabric collar ribbon + little golden bell (agent brand color!)
                let ribbonRect = CGRect(x: -21, y: -24, width: 42, height: 6.5)
                bodyCtx.fill(Path(roundedRect: ribbonRect, cornerRadius: 3.2), with: .color(brandColor))
                bodyCtx.stroke(Path(roundedRect: ribbonRect, cornerRadius: 3.2), with: .color(ink), lineWidth: 1.3)

                // Little golden bell on collar
                let bell = CGRect(x: -4.5, y: -20, width: 9, height: 9)
                bodyCtx.fill(Path(ellipseIn: bell), with: .color(Color(red: 0.99, green: 0.84, blue: 0.34)))
                bodyCtx.stroke(Path(ellipseIn: bell), with: .color(ink), lineWidth: 1.2)
            }

            // 5. Fluffy Illustrated Kitten Head (Expressive & Alive — NO Sci-Fi Visor!)
            let headCenter = CGPoint(
                x: catX + rig.headX,
                y: deskTopY - 50 + rig.bodyY * 0.72 + rig.headY
            )
            ctx.drawLayer { headCtx in
                headCtx.translateBy(x: headCenter.x, y: headCenter.y)
                headCtx.rotate(by: Angle(degrees: rig.headTilt))

                let twitchL: Double = (sin(time * 2.1) > 0.95 && action != .sleeping) ? -7.0 : 0.0
                let twitchR: Double = (sin(time * 1.7 + 1.4) > 0.95 && action != .sleeping) ? 7.0 : 0.0

                // Left Ear (soft rounded cat ear)
                headCtx.drawLayer { eCtx in
                    eCtx.translateBy(x: -19, y: -17)
                    eCtx.rotate(by: Angle(degrees: rig.earLeftDeg + twitchL))
                    var ear = Path()
                    ear.move(to: CGPoint(x: -9, y: 8))
                    ear.addQuadCurve(to: CGPoint(x: -11, y: -21), control: CGPoint(x: -14, y: -10))
                    ear.addQuadCurve(to: CGPoint(x: 11, y: -5), control: CGPoint(x: 2, y: -18))
                    ear.closeSubpath()
                    eCtx.fill(ear, with: .color(coat.furPrimary))
                    eCtx.stroke(ear, with: .color(ink), lineWidth: 2.0)

                    var inner = Path()
                    inner.move(to: CGPoint(x: -5, y: 3))
                    inner.addQuadCurve(to: CGPoint(x: -7, y: -13), control: CGPoint(x: -9, y: -6))
                    inner.addQuadCurve(to: CGPoint(x: 6, y: -4), control: CGPoint(x: 1, y: -11))
                    inner.closeSubpath()
                    eCtx.fill(inner, with: .color(coat.earInner))
                }

                // Right Ear
                headCtx.drawLayer { eCtx in
                    eCtx.translateBy(x: 19, y: -17)
                    eCtx.rotate(by: Angle(degrees: rig.earRightDeg + twitchR))
                    var ear = Path()
                    ear.move(to: CGPoint(x: 9, y: 8))
                    ear.addQuadCurve(to: CGPoint(x: 11, y: -21), control: CGPoint(x: 14, y: -10))
                    ear.addQuadCurve(to: CGPoint(x: -11, y: -5), control: CGPoint(x: -2, y: -18))
                    ear.closeSubpath()
                    eCtx.fill(ear, with: .color(coat.furPrimary))
                    eCtx.stroke(ear, with: .color(ink), lineWidth: 2.0)

                    var inner = Path()
                    inner.move(to: CGPoint(x: 5, y: 3))
                    inner.addQuadCurve(to: CGPoint(x: 7, y: -13), control: CGPoint(x: 9, y: -6))
                    inner.addQuadCurve(to: CGPoint(x: -6, y: -4), control: CGPoint(x: -1, y: -11))
                    inner.closeSubpath()
                    eCtx.fill(inner, with: .color(coat.earInner))
                }

                // Chubby Fluffy Cat Head
                let headRect = CGRect(x: -33, y: -26, width: 66, height: 50)
                let headPath = Path(roundedRect: headRect, cornerRadius: 23)
                headCtx.fill(headPath, with: .color(coat.furPrimary))
                headCtx.stroke(headPath, with: .color(ink), lineWidth: 2.0)

                // Soft cream muzzle/lower cheek glow
                headCtx.fill(Path(ellipseIn: CGRect(x: -18, y: 3, width: 36, height: 19)), with: .color(coat.furBelly.opacity(0.85)))

                // Cute Forehead Tabby Stripes (3 little fur marks!)
                for (sx, sh) in [(-6.5, 6.5), (0.0, 8.5), (6.5, 6.5)] {
                    let stripe = CGRect(x: sx - 1.6, y: -24.5, width: 3.2, height: sh)
                    headCtx.fill(Path(roundedRect: stripe, cornerRadius: 1.6), with: .color(coat.furStripe))
                }

                // Cute Cheek Stripes / Tufts
                for side in [-1.0, 1.0] {
                    let s = CGFloat(side)
                    var tuft1 = Path()
                    tuft1.move(to: CGPoint(x: s * 28, y: 1))
                    tuft1.addLine(to: CGPoint(x: s * 39, y: -1))
                    headCtx.stroke(tuft1, with: .color(ink.opacity(0.65)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))

                    var tuft2 = Path()
                    tuft2.move(to: CGPoint(x: s * 28, y: 6))
                    tuft2.addLine(to: CGPoint(x: s * 39, y: 8))
                    headCtx.stroke(tuft2, with: .color(ink.opacity(0.65)), style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                }

                // Rosy Peach Blush
                let blushAlpha = (isPetted || action == .done || action == .waitingApproval) ? 0.72 : 0.42
                headCtx.fill(Path(ellipseIn: CGRect(x: -25, y: 5, width: 10, height: 5.5)), with: .color(blushPink.opacity(blushAlpha)))
                headCtx.fill(Path(ellipseIn: CGRect(x: 15, y: 5, width: 10, height: 5.5)), with: .color(blushPink.opacity(blushAlpha)))

                // Expressive Warm Cat Eyes!
                drawWarmCatEyes(in: &headCtx, action: action, isPetted: isPetted, time: time, ink: ink)

                // Cute Sweat Drop on Error
                let errW = rig.propWeight[.errorSteam] ?? 0
                if errW > 0.05 {
                    let dropY = -14.0 + (time * 13.0).truncatingRemainder(dividingBy: 11.0)
                    var drop = Path()
                    drop.move(to: CGPoint(x: 24, y: dropY - 4))
                    drop.addQuadCurve(to: CGPoint(x: 24, y: dropY + 4), control: CGPoint(x: 28, y: dropY + 2))
                    drop.addQuadCurve(to: CGPoint(x: 24, y: dropY - 4), control: CGPoint(x: 20, y: dropY + 2))
                    headCtx.fill(drop, with: .color(Color(red: 0.40, green: 0.78, blue: 0.98).opacity(0.9 * errW)))
                }

                // Cute Pink Nose & Mouth
                var nose = Path()
                nose.move(to: CGPoint(x: -3.2, y: 6.5))
                nose.addLine(to: CGPoint(x: 3.2, y: 6.5))
                nose.addLine(to: CGPoint(x: 0, y: 9.8))
                nose.closeSubpath()
                headCtx.fill(nose, with: .color(Color(red: 0.96, green: 0.54, blue: 0.58)))

                var mouth = Path()
                if action == .responding {
                    let open = CGFloat(abs(sin(time * 11.0))) * 4.5 + 1.5
                    headCtx.fill(Path(ellipseIn: CGRect(x: -3.8, y: 10, width: 7.6, height: open)), with: .color(Color(red: 0.92, green: 0.48, blue: 0.52)))
                    headCtx.stroke(Path(ellipseIn: CGRect(x: -3.8, y: 10, width: 7.6, height: open)), with: .color(ink), lineWidth: 1.2)
                } else if action == .waitingApproval {
                    headCtx.fill(Path(ellipseIn: CGRect(x: -3.0, y: 11, width: 6.0, height: 4.0)), with: .color(Color(red: 0.94, green: 0.52, blue: 0.56)))
                } else if action == .error {
                    mouth.move(to: CGPoint(x: -5, y: 14))
                    mouth.addQuadCurve(to: CGPoint(x: 5, y: 14), control: CGPoint(x: 0, y: 10))
                    headCtx.stroke(mouth, with: .color(ink), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                } else {
                    mouth.move(to: CGPoint(x: -6, y: 11.5))
                    mouth.addQuadCurve(to: CGPoint(x: 0, y: 11.2), control: CGPoint(x: -3, y: 15.2))
                    mouth.addQuadCurve(to: CGPoint(x: 6, y: 11.5), control: CGPoint(x: 3, y: 15.2))
                    headCtx.stroke(mouth, with: .color(ink), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
                }
            }

            // 6. Cozy Wooden Desk in Front of the Kitten (面前的小木桌！)
            // Desk legs
            for dx in [-56.0, 56.0] {
                let legRect = CGRect(x: cx + dx - 3.5, y: deskTopY + 12, width: 7, height: floorY - deskTopY - 10)
                ctx.fill(Path(roundedRect: legRect, cornerRadius: 2.5), with: .color(woodDark))
                ctx.stroke(Path(roundedRect: legRect, cornerRadius: 2.5), with: .color(ink), lineWidth: 1.6)
            }
            // Desk front apron / drawer panel
            let apronRect = CGRect(x: cx - 64, y: deskTopY + 7, width: 128, height: 17)
            ctx.fill(Path(roundedRect: apronRect, cornerRadius: 4), with: .color(woodMid))
            ctx.stroke(Path(roundedRect: apronRect, cornerRadius: 4), with: .color(ink), lineWidth: 1.8)
            // Desk top wooden plank
            let topRect = CGRect(x: cx - 72, y: deskTopY - 2, width: 144, height: 11)
            ctx.fill(Path(roundedRect: topRect, cornerRadius: 4.5), with: .color(woodLight))
            ctx.stroke(Path(roundedRect: topRect, cornerRadius: 4.5), with: .color(ink), lineWidth: 1.8)
            // Subtle warm top highlight strip
            ctx.fill(Path(roundedRect: CGRect(x: cx - 66, y: deskTopY, width: 132, height: 2.5), cornerRadius: 1.2), with: .color(.white.opacity(0.35)))

            // 7. Desk Props: Tiny Potted Succulent (left) + Steaming Coffee Mug (right) + Open Paper Book (reading)!
            drawDeskSucculent(in: &ctx, x: cx - 56, deskY: deskTopY - 2, ink: ink)
            drawSteamingMug(in: &ctx, x: cx + 54, deskY: deskTopY - 2, time: time, ink: ink, accent: brandColor)

            if let bookW = rig.propWeight[.openBook], bookW > 0.02 {
                drawOpenPaperBook(in: &ctx, x: cx - 36, deskY: deskTopY - 2, time: time, weight: bookW, ink: ink)
            }

            // 8. Fluffy Paws (behind or resting on desk & laptop keyboard!)
            let pawBaseY = deskTopY - 3
            let lp = CGRect(x: catX + rig.leftPawX - 7.5, y: pawBaseY + rig.leftPawY - 5.5, width: 15, height: 11)
            let rp = CGRect(x: catX + rig.rightPawX - 7.5, y: pawBaseY + rig.rightPawY - 5.5, width: 15, height: 11)
            ctx.fill(Path(roundedRect: lp, cornerRadius: 5.5), with: .color(coat.pawColor))
            ctx.stroke(Path(roundedRect: lp, cornerRadius: 5.5), with: .color(ink), lineWidth: 1.7)
            ctx.fill(Path(roundedRect: rp, cornerRadius: 5.5), with: .color(coat.pawColor))
            ctx.stroke(Path(roundedRect: rp, cornerRadius: 5.5), with: .color(ink), lineWidth: 1.7)
            // Cute pink toe-beans when paws are raised high (waving / cheering / thinking)!
            if rig.leftPawY < -10 {
                ctx.fill(Path(ellipseIn: CGRect(x: lp.midX - 2.6, y: lp.midY - 2, width: 5.2, height: 4.0)), with: .color(blushPink.opacity(0.85)))
            }
            if rig.rightPawY < -10 {
                ctx.fill(Path(ellipseIn: CGRect(x: rp.midX - 2.6, y: rp.midY - 2, width: 5.2, height: 4.0)), with: .color(blushPink.opacity(0.85)))
            }

            // 9. Cute Open Laptop on the Desk (桌子上的笔记本电脑!)
            drawDeskLaptop(
                in: &ctx,
                cx: cx,
                deskY: deskTopY - 2,
                time: time,
                action: action,
                accent: accent,
                brandColor: brandColor,
                ink: ink
            )

            // 10. Desk-Mounted Identity Nameplate (直接镶嵌在木桌正面的身份铭牌，整体感拉满!)
            if let badge = badgeText, !badge.isEmpty {
                drawDeskNameplate(in: &ctx, cx: cx, y: deskTopY + 15.5, badge: badge, brandColor: brandColor, ink: ink)
            }

            // 11. Floating Story Props (Lightbulb / Approval Card / Magnifying Glass / Paper Plane / Gears / Sparkles / Hearts / Zzz)
            if let w = rig.propWeight[.lightbulb], w > 0.01 {
                drawThinkingLightbulb(in: &ctx, cx: headCenter.x + 42, topY: headCenter.y - 24, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.approvalCard], w > 0.01 {
                drawApprovalSign(in: &ctx, cx: headCenter.x + 44, cy: headCenter.y - 16, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.magnifyingGlass], w > 0.01 {
                drawMagnifyingGlass(in: &ctx, cx: catX + rig.leftPawX - 8, cy: pawBaseY + rig.leftPawY - 10, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.codingSparks], w > 0.01 {
                drawCodingNotes(in: &ctx, cx: cx, topY: deskTopY - 24, time: time, weight: w, color: accent)
            }
            if let w = rig.propWeight[.terminalGlow], w > 0.01 {
                drawTerminalBubbles(in: &ctx, cx: cx, topY: deskTopY - 24, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.helperPlane], w > 0.01 {
                drawPaperAirplaneHelper(in: &ctx, cx: headCenter.x + 42, cy: headCenter.y - 18, time: time, weight: w, brandColor: brandColor, ink: ink)
            }
            if let w = rig.propWeight[.toolsGears], w > 0.01 {
                drawCozyGears(in: &ctx, cx: headCenter.x + 44, cy: headCenter.y - 20, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.chatBubbles], w > 0.01 {
                drawWarmChatDots(in: &ctx, cx: headCenter.x + 42, cy: headCenter.y - 12, time: time, weight: w, color: accent)
            }
            if let w = rig.propWeight[.sparkles], w > 0.01 {
                drawCelebrationSparkles(in: &ctx, cx: headCenter.x, topY: headCenter.y - 18, time: time, weight: w)
            }
            if let w = rig.propWeight[.hearts], w > 0.01 {
                drawFloatingHearts(in: &ctx, cx: headCenter.x, topY: headCenter.y - 30, time: time, weight: w)
            }
            if let w = rig.propWeight[.zzz], w > 0.01 {
                drawSleepingZzz(in: &ctx, cx: headCenter.x + 28, topY: headCenter.y - 18, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.errorSteam], w > 0.01 {
                drawErrorBadge(in: &ctx, cx: headCenter.x + 42, topY: headCenter.y - 22, time: time, weight: w, ink: ink)
            }
            if let w = rig.propWeight[.listeningNote], w > 0.01 {
                drawListeningAlert(in: &ctx, cx: headCenter.x + 36, topY: headCenter.y - 26, time: time, weight: w, accent: accent)
            }
        }
    }

    // MARK: - Warm Expressive Eyes (No Visor!)

    private func drawWarmCatEyes(
        in ctx: inout GraphicsContext,
        action: PetAction,
        isPetted: Bool,
        time: TimeInterval,
        ink: Color
    ) {
        if isPetted || action == .done {
            for x in [-13.5, 13.5] {
                var arc = Path()
                arc.move(to: CGPoint(x: x - 6, y: 1))
                arc.addQuadCurve(to: CGPoint(x: x + 6, y: 1), control: CGPoint(x: x, y: -7.5))
                ctx.stroke(arc, with: .color(ink), style: StrokeStyle(lineWidth: 2.6, lineCap: .round))
            }
            return
        }

        if action == .sleeping {
            for x in [-13.5, 13.5] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: 0))
                line.addQuadCurve(to: CGPoint(x: x + 6, y: 0), control: CGPoint(x: x, y: 3.5))
                ctx.stroke(line, with: .color(ink), style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
            return
        }

        if action == .error {
            for x in [-13.5, 13.5] {
                var x1 = Path()
                x1.move(to: CGPoint(x: x - 4.5, y: -4.5))
                x1.addLine(to: CGPoint(x: x + 4.5, y: 4.5))
                ctx.stroke(x1, with: .color(ink), style: StrokeStyle(lineWidth: 2.3, lineCap: .round))
                var x2 = Path()
                x2.move(to: CGPoint(x: x + 4.5, y: -4.5))
                x2.addLine(to: CGPoint(x: x - 4.5, y: 4.5))
                ctx.stroke(x2, with: .color(ink), style: StrokeStyle(lineWidth: 2.3, lineCap: .round))
            }
            return
        }

        if action == .coding || action == .runningCmd {
            // Focused cute "> <" concentrating coder eyes
            var left = Path()
            left.move(to: CGPoint(x: -18, y: -4.5))
            left.addLine(to: CGPoint(x: -9.5, y: -0.5))
            left.addLine(to: CGPoint(x: -18, y: 3.5))
            ctx.stroke(left, with: .color(ink), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))

            var right = Path()
            right.move(to: CGPoint(x: 18, y: -4.5))
            right.addLine(to: CGPoint(x: 9.5, y: -0.5))
            right.addLine(to: CGPoint(x: 18, y: 3.5))
            ctx.stroke(right, with: .color(ink), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
            return
        }

        if action == .waitingApproval {
            // Big glossy starry puppy eyes begging for approval!
            let shimmer = 0.85 + 0.15 * sin(time * 8.0)
            for x in [-13.5, 13.5] {
                ctx.fill(Path(ellipseIn: CGRect(x: x - 6.2, y: -7.0, width: 12.4, height: 13.5)), with: .color(ink))
                ctx.fill(Path(ellipseIn: CGRect(x: x - 3.6, y: -5.2, width: 5.0 * shimmer, height: 5.0 * shimmer)), with: .color(.white))
                ctx.fill(Path(ellipseIn: CGRect(x: x + 1.2, y: 1.2, width: 2.5, height: 2.5)), with: .color(.white))
            }
            return
        }

        // Natural blink
        let blinkCycle = time.truncatingRemainder(dividingBy: 3.9)
        let isBlinking = blinkCycle > 3.75 && action != .listening && action != .reading
        if isBlinking {
            for x in [-13.5, 13.5] {
                var line = Path()
                line.move(to: CGPoint(x: x - 5.5, y: -0.5))
                line.addLine(to: CGPoint(x: x + 5.5, y: -0.5))
                ctx.stroke(line, with: .color(ink), style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
            return
        }

        let lookX: CGFloat = {
            if action == .reading { return CGFloat(sin(time * 4.0) * 3.8) }
            if action == .searching { return CGFloat(sin(time * 2.2) * 3.8) }
            if action == .thinking { return CGFloat(sin(time * 1.8) * 3.0) }
            if action == .idle {
                let cycle = time.truncatingRemainder(dividingBy: 12.0)
                if cycle > 3.0 && cycle < 5.5 {
                    return CGFloat(sin((cycle - 3.0) / 2.5 * .pi) * 3.2)
                }
            }
            return 0
        }()
        let lookY: CGFloat = {
            if action == .reading { return 2.4 }
            if action == .thinking { return -2.2 }
            return 0
        }()

        // Warm glossy dark espresso eyes with big cute highlights
        for x in [-13.5, 13.5] {
            let eyeRect = CGRect(x: x - 5.4 + lookX * 0.4, y: -6.2 + lookY * 0.35, width: 10.8, height: 11.6)
            ctx.fill(Path(ellipseIn: eyeRect), with: .color(ink))
            ctx.fill(Path(ellipseIn: CGRect(x: x - 2.8 + lookX * 0.55, y: -4.4 + lookY * 0.45, width: 4.0, height: 4.0)), with: .color(.white))
            ctx.fill(Path(ellipseIn: CGRect(x: x + 1.0 + lookX * 0.55, y: 1.0 + lookY * 0.45, width: 1.8, height: 1.8)), with: .color(.white.opacity(0.85)))
        }
    }

    // MARK: - Desk Objects (Laptop, Steaming Mug, Succulent, Book, Nameplate)

    private func drawDeskLaptop(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        deskY: CGFloat,
        time: TimeInterval,
        action: PetAction,
        accent: Color,
        brandColor: Color,
        ink: Color
    ) {
        let isSleeping = action == .sleeping
        let baseRect = CGRect(x: cx - 29, y: deskY - 3.5, width: 58, height: 4.5)
        ctx.fill(Path(roundedRect: baseRect, cornerRadius: 2), with: .color(Color(red: 0.78, green: 0.80, blue: 0.84)))
        ctx.stroke(Path(roundedRect: baseRect, cornerRadius: 2), with: .color(ink), lineWidth: 1.5)

        if isSleeping {
            // Laptop closed neatly while kitty naps on the desk!
            let closedLid = CGRect(x: cx - 26, y: deskY - 7.5, width: 52, height: 4.5)
            ctx.fill(Path(roundedRect: closedLid, cornerRadius: 2), with: .color(Color(red: 0.90, green: 0.91, blue: 0.94)))
            ctx.stroke(Path(roundedRect: closedLid, cornerRadius: 2), with: .color(ink), lineWidth: 1.5)
            return
        }

        // Open laptop lid (back shell facing viewer, cute cream-silver laptop!)
        let lidTilt: CGFloat = (action == .coding || action == .runningCmd) ? CGFloat(sin(time * 24.0) * 0.6) : 0
        let lidRect = CGRect(x: cx - 24, y: deskY - 26 + lidTilt, width: 48, height: 24)
        let lidPath = Path(roundedRect: lidRect, cornerRadius: 4.5)

        // Soft warm screen glow spilling behind the top of the laptop when busy!
        if action != .idle {
            let glowPulse = 0.22 + 0.12 * sin(time * 4.5)
            ctx.fill(
                Path(ellipseIn: CGRect(x: cx - 32, y: deskY - 34, width: 64, height: 18)),
                with: .color(accent.opacity(glowPulse))
            )
        }

        ctx.fill(lidPath, with: .color(Color(red: 0.94, green: 0.94, blue: 0.96)))
        ctx.stroke(lidPath, with: .color(ink), lineWidth: 1.7)

        // Subtle metallic bevel highlight on lid
        ctx.fill(
            Path(roundedRect: CGRect(x: cx - 21, y: deskY - 24 + lidTilt, width: 42, height: 3), cornerRadius: 1.5),
            with: .color(.white.opacity(0.65))
        )

        // Cute Paw-Print Laptop Sticker (tinted with agent brandColor!)
        let stickerY = deskY - 14 + lidTilt
        ctx.fill(Path(ellipseIn: CGRect(x: cx - 4.2, y: stickerY - 2.0, width: 8.4, height: 6.4)), with: .color(brandColor.opacity(0.88)))
        for (tx, ty) in [(-4.2, -4.6), (0.0, -5.8), (4.2, -4.6)] {
            ctx.fill(Path(ellipseIn: CGRect(x: cx + tx - 1.6, y: stickerY + ty - 1.6, width: 3.2, height: 3.2)), with: .color(brandColor.opacity(0.88)))
        }
    }

    private func drawSteamingMug(in ctx: inout GraphicsContext, x: CGFloat, deskY: CGFloat, time: TimeInterval, ink: Color, accent: Color) {
        // Handle
        let handleRect = CGRect(x: x + 4, y: deskY - 11, width: 7, height: 7)
        ctx.stroke(Path(ellipseIn: handleRect), with: .color(ink), lineWidth: 1.6)
        // Ceramic mug body
        let mugRect = CGRect(x: x - 6, y: deskY - 14, width: 12, height: 14)
        ctx.fill(Path(roundedRect: mugRect, cornerRadius: 3), with: .color(Color(red: 1.0, green: 0.98, blue: 0.94)))
        ctx.stroke(Path(roundedRect: mugRect, cornerRadius: 3), with: .color(ink), lineWidth: 1.5)
        // Cute colored stripe on mug
        ctx.fill(Path(roundedRect: CGRect(x: x - 5, y: deskY - 9, width: 10, height: 3), cornerRadius: 1), with: .color(accent.opacity(0.75)))

        // Gentle rising coffee steam wisps
        for i in 0..<2 {
            let phase = (time * 0.55 + Double(i) * 0.5).truncatingRemainder(dividingBy: 1.0)
            let sx = x - 2 + CGFloat(i) * 4 + CGFloat(sin(time * 2.5 + Double(i)) * 1.8)
            let sy = deskY - 17 - CGFloat(phase * 12.0)
            let alpha = sin(phase * .pi) * 0.45
            ctx.fill(Path(ellipseIn: CGRect(x: sx - 2, y: sy - 2, width: 4, height: 4)), with: .color(Color(red: 0.95, green: 0.93, blue: 0.90).opacity(alpha)))
        }
    }

    private func drawDeskSucculent(in ctx: inout GraphicsContext, x: CGFloat, deskY: CGFloat, ink: Color) {
        // Little terracotta pot
        var pot = Path()
        pot.move(to: CGPoint(x: x - 6.5, y: deskY - 10))
        pot.addLine(to: CGPoint(x: x + 6.5, y: deskY - 10))
        pot.addLine(to: CGPoint(x: x + 5.0, y: deskY))
        pot.addLine(to: CGPoint(x: x - 5.0, y: deskY))
        pot.closeSubpath()
        ctx.fill(pot, with: .color(Color(red: 0.85, green: 0.52, blue: 0.36)))
        ctx.stroke(pot, with: .color(ink), lineWidth: 1.4)

        // Cute green succulent leaves
        let leafGreen = Color(red: 0.42, green: 0.74, blue: 0.46)
        for (dx, dy, rw, rh) in [(-4.0, -14.0, 6.0, 8.0), (4.0, -14.0, 6.0, 8.0), (0.0, -16.5, 6.5, 9.5)] {
            let leaf = CGRect(x: x + dx - rw * 0.5, y: deskY + dy - rh * 0.5, width: rw, height: rh)
            ctx.fill(Path(ellipseIn: leaf), with: .color(leafGreen))
            ctx.stroke(Path(ellipseIn: leaf), with: .color(ink), lineWidth: 1.2)
        }
    }

    private func drawOpenPaperBook(in ctx: inout GraphicsContext, x: CGFloat, deskY: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let leftPage = CGRect(x: x - 16, y: deskY - 9, width: 16, height: 9)
            let rightPage = CGRect(x: x, y: deskY - 9, width: 16, height: 9)
            layer.fill(Path(roundedRect: leftPage, cornerRadius: 2), with: .color(Color(red: 1.0, green: 0.98, blue: 0.93)))
            layer.stroke(Path(roundedRect: leftPage, cornerRadius: 2), with: .color(ink), lineWidth: 1.3)
            layer.fill(Path(roundedRect: rightPage, cornerRadius: 2), with: .color(Color(red: 1.0, green: 0.98, blue: 0.93)))
            layer.stroke(Path(roundedRect: rightPage, cornerRadius: 2), with: .color(ink), lineWidth: 1.3)

            // Flipping page arc every 2.2s
            let cycle = time.truncatingRemainder(dividingBy: 2.2)
            if cycle > 1.85 {
                let frac = (cycle - 1.85) / 0.35
                let tipX = x + 13 - CGFloat(frac * 26.0)
                let tipY = deskY - 9 - CGFloat(sin(frac * .pi) * 9.0)
                var flip = Path()
                flip.move(to: CGPoint(x: x, y: deskY - 3))
                flip.addLine(to: CGPoint(x: tipX, y: tipY))
                layer.stroke(flip, with: .color(ink), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
            }
        }
    }

    private func drawDeskNameplate(in ctx: inout GraphicsContext, cx: CGFloat, y: CGFloat, badge: String, brandColor: Color, ink: Color) {
        let plateW: CGFloat = max(48, CGFloat(badge.count) * 12.0 + 24)
        let plateH: CGFloat = 17.0
        let rect = CGRect(x: cx - plateW * 0.5, y: y - plateH * 0.5, width: plateW, height: plateH)
        ctx.fill(Path(roundedRect: rect, cornerRadius: plateH * 0.5), with: .color(Color(red: 0.21, green: 0.15, blue: 0.12).opacity(0.96)))
        ctx.stroke(Path(roundedRect: rect, cornerRadius: plateH * 0.5), with: .color(brandColor), lineWidth: 1.5)

        // Colored dot + crisp label mounted on desk front
        ctx.fill(Path(ellipseIn: CGRect(x: rect.minX + 7, y: y - 3.2, width: 6.4, height: 6.4)), with: .color(brandColor))
        let txt = Text(badge)
            .font(.system(size: 10.5, weight: .heavy, design: .rounded))
            .foregroundStyle(.white)
        ctx.draw(txt, at: CGPoint(x: cx + 4.5, y: y))
    }

    // MARK: - Story Floating Props (Warm Illustrated Style)

    private func drawThinkingLightbulb(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 3.4) * 3.0)
            let pulse = 0.78 + 0.22 * sin(time * 5.2)
            let gold = Color(red: 0.99, green: 0.82, blue: 0.24)
            layer.translateBy(x: cx, y: topY + bob)
            layer.scaleBy(x: 0.72 + 0.28 * weight, y: 0.72 + 0.28 * weight)

            layer.fill(Path(ellipseIn: CGRect(x: -18, y: 14, width: 4.5, height: 4.5)), with: .color(Color(red: 1.0, green: 0.97, blue: 0.90)))
            layer.stroke(Path(ellipseIn: CGRect(x: -18, y: 14, width: 4.5, height: 4.5)), with: .color(ink), lineWidth: 1.0)
            layer.fill(Path(ellipseIn: CGRect(x: -12, y: 9, width: 6, height: 6)), with: .color(Color(red: 1.0, green: 0.97, blue: 0.90)))
            layer.stroke(Path(ellipseIn: CGRect(x: -12, y: 9, width: 6, height: 6)), with: .color(ink), lineWidth: 1.0)

            layer.fill(Path(ellipseIn: CGRect(x: -15, y: -15, width: 30, height: 30)), with: .color(gold.opacity(0.28 * pulse)))
            for idx in 0..<6 {
                let a = Double(idx) * (.pi / 3.0) + time * 0.5
                var ray = Path()
                ray.move(to: CGPoint(x: cos(a) * 11.5, y: sin(a) * 11.5))
                ray.addLine(to: CGPoint(x: cos(a) * (15.0 + CGFloat(pulse * 2.0)), y: sin(a) * (15.0 + CGFloat(pulse * 2.0))))
                layer.stroke(ray, with: .color(gold), style: StrokeStyle(lineWidth: 1.8, lineCap: .round))
            }
            layer.fill(Path(ellipseIn: CGRect(x: -8.5, y: -9, width: 17, height: 17)), with: .color(gold))
            layer.stroke(Path(ellipseIn: CGRect(x: -8.5, y: -9, width: 17, height: 17)), with: .color(ink), lineWidth: 1.5)
            layer.fill(Path(roundedRect: CGRect(x: -4.5, y: 7, width: 9, height: 5), cornerRadius: 2), with: .color(Color(red: 0.72, green: 0.74, blue: 0.78)))
            layer.stroke(Path(roundedRect: CGRect(x: -4.5, y: 7, width: 9, height: 5), cornerRadius: 2), with: .color(ink), lineWidth: 1.2)
        }
    }

    private func drawApprovalSign(in ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 4.6) * 3.5)
            let orange = Color(red: 0.97, green: 0.54, blue: 0.20)
            layer.translateBy(x: cx, y: cy + bob)
            layer.scaleBy(x: 0.72 + 0.28 * weight, y: 0.72 + 0.28 * weight)

            let card = CGRect(x: -11, y: -11, width: 22, height: 22)
            layer.fill(Path(roundedRect: card, cornerRadius: 7), with: .color(Color(red: 1.0, green: 0.96, blue: 0.90)))
            layer.stroke(Path(roundedRect: card, cornerRadius: 7), with: .color(orange), lineWidth: 2.0)
            let q = Text("?").font(.system(size: 13, weight: .heavy, design: .rounded)).foregroundStyle(orange)
            layer.draw(q, at: .zero)
        }
    }

    private func drawMagnifyingGlass(in ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let brass = Color(red: 0.84, green: 0.62, blue: 0.30)
            layer.translateBy(x: cx, y: cy)
            layer.scaleBy(x: 0.75 + 0.25 * weight, y: 0.75 + 0.25 * weight)

            var handle = Path()
            handle.move(to: CGPoint(x: 6, y: 6))
            handle.addLine(to: CGPoint(x: 14, y: 14))
            layer.stroke(handle, with: .color(ink), style: StrokeStyle(lineWidth: 4.8, lineCap: .round))
            layer.stroke(handle, with: .color(brass), style: StrokeStyle(lineWidth: 2.6, lineCap: .round))

            let lens = CGRect(x: -9, y: -9, width: 18, height: 18)
            layer.fill(Path(ellipseIn: lens), with: .color(Color(red: 0.82, green: 0.95, blue: 0.99).opacity(0.65)))
            layer.stroke(Path(ellipseIn: lens), with: .color(brass), lineWidth: 2.5)
            layer.stroke(Path(ellipseIn: lens), with: .color(ink), lineWidth: 1.0)
        }
    }

    private func drawCodingNotes(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, color: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let glyphs = ["{ }", "</>", "fn", "✓"]
            for i in 0..<4 {
                let phase = (time * 1.9 + Double(i) * 0.25).truncatingRemainder(dividingBy: 1.0)
                let sx = cx + CGFloat(sin(Double(i) * 2.1 + time * 2.6) * 26.0)
                let sy = topY - CGFloat(phase) * 24.0
                let alpha = (1.0 - phase) * 0.9
                let t = Text(glyphs[i]).font(.system(size: 8.5, weight: .bold, design: .monospaced)).foregroundStyle(color.opacity(alpha))
                layer.draw(t, at: CGPoint(x: sx, y: sy))
            }
        }
    }

    private func drawTerminalBubbles(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 4.0) * 2.5)
            let box = CGRect(x: cx - 14, y: topY - 12 + bob, width: 28, height: 16)
            layer.fill(Path(roundedRect: box, cornerRadius: 4), with: .color(Color(red: 0.16, green: 0.22, blue: 0.19)))
            layer.stroke(Path(roundedRect: box, cornerRadius: 4), with: .color(ink), lineWidth: 1.4)
            let t = Text(">_").font(.system(size: 9, weight: .bold, design: .monospaced)).foregroundStyle(Color(red: 0.36, green: 0.88, blue: 0.56))
            layer.draw(t, at: CGPoint(x: cx, y: topY - 4 + bob))
        }
    }

    private func drawPaperAirplaneHelper(in ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, time: TimeInterval, weight: Double, brandColor: Color, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let fx = cx + CGFloat(cos(time * 2.4) * 8.0)
            let fy = cy + CGFloat(sin(time * 3.8) * 6.0)
            var plane = Path()
            plane.move(to: CGPoint(x: fx - 9, y: fy + 2))
            plane.addLine(to: CGPoint(x: fx + 10, y: fy - 5))
            plane.addLine(to: CGPoint(x: fx - 2, y: fy + 8))
            plane.closeSubpath()
            layer.fill(plane, with: .color(Color(red: 1.0, green: 0.98, blue: 0.94)))
            layer.stroke(plane, with: .color(ink), lineWidth: 1.4)
            var trail = Path()
            trail.move(to: CGPoint(x: fx - 12, y: fy + 5))
            trail.addLine(to: CGPoint(x: fx - 22, y: fy + 10))
            layer.stroke(trail, with: .color(brandColor.opacity(0.65)), style: StrokeStyle(lineWidth: 1.4, dash: [3, 3]))
        }
    }

    private func drawCozyGears(in ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let brass = Color(red: 0.90, green: 0.62, blue: 0.28)
            layer.translateBy(x: cx, y: cy)
            for i in 0..<6 {
                let a = time * 2.4 + Double(i) * (.pi / 3.0)
                var tooth = Path()
                tooth.move(to: CGPoint(x: cos(a) * 6.5, y: sin(a) * 6.5))
                tooth.addLine(to: CGPoint(x: cos(a) * 10.5, y: sin(a) * 10.5))
                layer.stroke(tooth, with: .color(brass), style: StrokeStyle(lineWidth: 3.0, lineCap: .round))
            }
            layer.fill(Path(ellipseIn: CGRect(x: -7, y: -7, width: 14, height: 14)), with: .color(brass))
            layer.stroke(Path(ellipseIn: CGRect(x: -7, y: -7, width: 14, height: 14)), with: .color(ink), lineWidth: 1.4)
            layer.fill(Path(ellipseIn: CGRect(x: -2.5, y: -2.5, width: 5, height: 5)), with: .color(.white))
        }
    }

    private func drawWarmChatDots(in ctx: inout GraphicsContext, cx: CGFloat, cy: CGFloat, time: TimeInterval, weight: Double, color: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            for i in 0..<3 {
                let phase = (time * 1.2 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat(i) * 4.5
                let y = cy - CGFloat(phase) * 20.0
                layer.fill(Path(ellipseIn: CGRect(x: x - 3, y: y - 3, width: 6, height: 6)), with: .color(color.opacity(sin(phase * .pi))))
            }
        }
    }

    private func drawCelebrationSparkles(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let gold = Color(red: 0.99, green: 0.78, blue: 0.22)
            let pink = Color(red: 0.96, green: 0.52, blue: 0.64)
            for i in 0..<6 {
                let phase = (time * 1.5 + Double(i) * 0.16).truncatingRemainder(dividingBy: 1.0)
                let angle = Double(i) * 0.62 - 1.55
                let dist = CGFloat(24.0 + phase * 26.0)
                let sx = cx + CGFloat(sin(angle)) * dist
                let sy = topY - CGFloat(cos(angle)) * dist * 0.7
                let star = Text(i % 2 == 0 ? "✦" : "★").font(.system(size: 12, weight: .bold)).foregroundStyle((i % 2 == 0 ? gold : pink).opacity(1.0 - phase))
                layer.draw(star, at: CGPoint(x: sx, y: sy))
            }
        }
    }

    private func drawFloatingHearts(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let pink = Color(red: 0.96, green: 0.45, blue: 0.60)
            for i in 0..<3 {
                let phase = (time * 1.1 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat([-22, 0, 22][i]) + CGFloat(sin(time * 4.0 + Double(i)) * 4.0)
                let y = topY - CGFloat(phase) * 24.0
                let heart = Text("♥").font(.system(size: 13, weight: .bold)).foregroundStyle(pink.opacity(1.0 - phase))
                layer.draw(heart, at: CGPoint(x: x, y: y))
            }
        }
    }

    private func drawSleepingZzz(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let letters = ["z", "Z", "Z"]
            for i in 0..<3 {
                let phase = (time * 0.42 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat(phase * 16.0) + CGFloat(sin(time * 2.0 + Double(i)) * 3.0)
                let y = topY - CGFloat(phase * 26.0)
                let txt = Text(letters[i]).font(.system(size: 10 + phase * 5, weight: .bold, design: .rounded)).foregroundStyle(ink.opacity(sin(phase * .pi) * 0.85))
                layer.draw(txt, at: CGPoint(x: x, y: y))
            }
        }
    }

    private func drawErrorBadge(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, ink: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let shake = CGFloat(sin(time * 24.0) * 2.0)
            let badge = CGRect(x: cx - 9 + shake, y: topY - 9, width: 18, height: 18)
            layer.fill(Path(ellipseIn: badge), with: .color(Color(red: 0.92, green: 0.38, blue: 0.42)))
            layer.stroke(Path(ellipseIn: badge), with: .color(ink), lineWidth: 1.4)
            let bang = Text("!").font(.system(size: 13, weight: .heavy, design: .rounded)).foregroundStyle(.white)
            layer.draw(bang, at: CGPoint(x: cx + shake, y: topY))
        }
    }

    private func drawListeningAlert(in ctx: inout GraphicsContext, cx: CGFloat, topY: CGFloat, time: TimeInterval, weight: Double, accent: Color) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 6.0) * 2.5)
            let txt = Text("♪").font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(accent)
            layer.draw(txt, at: CGPoint(x: cx, y: topY + bob))
        }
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
    var viewModel: PetViewModel!
    var panel: PetPanel!
    var statusItem: NSStatusItem!
    var standaloneMode: Bool = false
    var startHidden: Bool = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        standaloneMode = CommandLine.arguments.contains("--standalone")
        startHidden = CommandLine.arguments.contains("--start-hidden") && !standaloneMode
        viewModel = PetViewModel(startEmpty: startHidden)

        setupFloatingPanel()
        setupStatusBar()
        viewModel.onConfigChanged = { [weak self] in
            self?.syncWindowSettings()
        }
        viewModel.onVisibilityChanged = { [weak self] visible in
            guard let self else { return }
            if visible {
                self.panel.orderFrontRegardless()
            } else {
                self.panel.orderOut(nil)
            }
            self.statusItem.menu = self.buildContextMenu()
        }

        startStdinReader()
    }

    private func setupFloatingPanel() {
        let panelSize = NSSize(width: 292, height: 268)
        let screenFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 800)
        let initialOrigin = NSPoint(
            x: screenFrame.maxX - panelSize.width - 20,
            y: screenFrame.minY + 18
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
        if !startHidden {
            p.orderFrontRegardless()
        }
        self.panel = p
    }

    private func setupStatusBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let btn = statusItem.button {
            if let img = NSImage(systemSymbolName: "cat.fill", accessibilityDescription: "AgentPet Desk Kitty") {
                img.isTemplate = true
                btn.image = img
            } else {
                btn.title = "🐱"
            }
            btn.toolTip = "AgentPet 工位小猫"
        }
        statusItem.menu = buildContextMenu()
    }

    private func buildContextMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false

        let header = NSMenuItem(title: "工位小猫 · \(viewModel.effectiveMenuStatus)", action: nil, keyEquivalent: "")
        header.isEnabled = false
        menu.addItem(header)
        menu.addItem(.separator())

        let petItem = NSMenuItem(title: "摸摸小猫 (Pet)", action: #selector(petCatAction), keyEquivalent: "")
        petItem.target = self
        menu.addItem(petItem)

        let previewSolo = NSMenuItem(title: "单宠全动作演示 (Preview Solo)", action: #selector(previewSoloAction), keyEquivalent: "")
        previewSolo.target = self
        menu.addItem(previewSolo)

        let previewMulti = NSMenuItem(title: "多宠同桌编队演示 (Preview Multi-Pet)", action: #selector(previewMultiAction), keyEquivalent: "")
        previewMulti.target = self
        menu.addItem(previewMulti)

        menu.addItem(.separator())

        let bubbleItem = NSMenuItem(title: "显示状态文案标签 (Show Caption)", action: #selector(toggleBubbleAction), keyEquivalent: "")
        bubbleItem.state = viewModel.showBubble ? .on : .off
        bubbleItem.target = self
        menu.addItem(bubbleItem)

        let badgeItem = NSMenuItem(title: "显示工位身份标识 (Show Agent Badge)", action: #selector(toggleBadgeAction), keyEquivalent: "")
        badgeItem.state = viewModel.alwaysShowBadge ? .on : .off
        badgeItem.target = self
        menu.addItem(badgeItem)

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

    @objc private func previewSoloAction() {
        viewModel.playSoloPreview()
    }

    @objc private func previewMultiAction() {
        viewModel.playMultiPetFormationPreview()
    }

    @objc private func toggleBubbleAction() {
        viewModel.showBubble.toggle()
        syncWindowSettings()
    }

    @objc private func toggleBadgeAction() {
        viewModel.alwaysShowBadge.toggle()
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
        guard let vm = viewModel else { return }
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
