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

    var accentRGB: (Double, Double, Double) {
        switch self {
        case .idle: return (0.22, 0.74, 0.97)
        case .listening: return (0.38, 0.86, 0.99)
        case .thinking: return (0.99, 0.80, 0.18)
        case .waitingApproval: return (0.99, 0.58, 0.18)
        case .reading: return (0.34, 0.82, 0.99)
        case .searching: return (0.20, 0.86, 0.82)
        case .coding: return (0.68, 0.55, 0.99)
        case .runningCmd: return (0.22, 0.88, 0.58)
        case .delegating: return (0.96, 0.52, 0.82)
        case .usingTool: return (0.98, 0.64, 0.26)
        case .responding: return (0.20, 0.84, 0.62)
        case .done: return (0.29, 0.88, 0.50)
        case .error: return (0.98, 0.44, 0.52)
        case .sleeping: return (0.58, 0.64, 0.74)
        }
    }

    var accentColor: Color {
        let (r, g, b) = accentRGB
        return Color(red: r, green: g, blue: b)
    }

    var badgeSymbol: String {
        switch self {
        case .idle: return "sparkles"
        case .listening: return "ear"
        case .thinking: return "lightbulb.fill"
        case .waitingApproval: return "hand.raised.fill"
        case .reading: return "book.fill"
        case .searching: return "magnifyingglass"
        case .coding: return "keyboard.fill"
        case .runningCmd: return "terminal.fill"
        case .delegating: return "person.2.wave.2.fill"
        case .usingTool: return "gearshape.2.fill"
        case .responding: return "bubble.left.and.bubble.right.fill"
        case .done: return "checkmark.seal.fill"
        case .error: return "exclamationmark.triangle.fill"
        case .sleeping: return "moon.zzz.fill"
        }
    }
}

enum PropKind: CaseIterable {
    case lightbulb
    case approvalShield
    case keyboard
    case terminal
    case holoBook
    case radarGlass
    case miniDrones
    case gears
    case chatBubbles
    case sparkles
    case hearts
    case zzz
    case errorBadge
    case sonarRing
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

// MARK: - Color Helper

func colorFromHex(_ hex: String?, fallback: Color = Color(red: 0.22, green: 0.74, blue: 0.97)) -> Color {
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

// MARK: - 60fps Smoothly Interpolated Skeletal Rig (Per Pet)

@MainActor
final class CatRigAnimator {
    private var lastTime: TimeInterval?
    private var lastAction: PetAction = .idle
    private var lastPetted: Bool = false

    var transitionPulse: Double = 0.0

    // Formation position & scale interpolation (smoothly slides into 品字型 / 田字型!)
    var posX: Double = 0
    var posY: Double = 0
    var slotScale: Double = 1.0
    var slotOpacity: Double = 1.0

    // Skeletal pose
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

    var leftPawX: Double = -16
    var leftPawY: Double = -4
    var rightPawX: Double = 16
    var rightPawY: Double = -4

    var glowR: Double = 0.22
    var glowG: Double = 0.74
    var glowB: Double = 0.97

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
            slotScale = targetScale * 0.7
            slotOpacity = 0.2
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

        let targetRGB = isPetted ? (0.96, 0.45, 0.71) : action.accentRGB
        glowR += (targetRGB.0 - glowR) * colorBlend
        glowG += (targetRGB.1 - glowG) * colorBlend
        glowB += (targetRGB.2 - glowB) * colorBlend

        let activeProp = activePropFor(action: action, isPetted: isPetted)
        for kind in PropKind.allCases {
            let goal = (kind == activeProp) ? 1.0 : 0.0
            let current = propWeight[kind] ?? 0.0
            let next = current + (goal - current) * propBlend
            propWeight[kind] = next < 0.004 ? 0.0 : (next > 0.996 ? 1.0 : next)
        }
    }

    var glowColor: Color {
        Color(red: glowR, green: glowG, blue: glowB)
    }

    private func activePropFor(action: PetAction, isPetted: Bool) -> PropKind? {
        if isPetted { return .hearts }
        switch action {
        case .idle: return nil
        case .listening: return .sonarRing
        case .thinking: return .lightbulb
        case .waitingApproval: return .approvalShield
        case .reading: return .holoBook
        case .searching: return .radarGlass
        case .coding: return .keyboard
        case .runningCmd: return .terminal
        case .delegating: return .miniDrones
        case .usingTool: return .gears
        case .responding: return .chatBubbles
        case .done: return .sparkles
        case .error: return .errorBadge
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
        var leftPawX: Double = -16
        var leftPawY: Double = -4
        var rightPawX: Double = 16
        var rightPawY: Double = -4
    }

    private func computeTargetPose(t: TimeInterval, action: PetAction, isPetted: Bool) -> TargetPose {
        var p = TargetPose()
        let breathe = sin(t * (action == .sleeping ? 1.5 : 2.8))

        if isPetted {
            p.bodyY = -abs(sin(t * 7.0)) * 5.0
            p.bodyScaleX = 1.0 + sin(t * 7.0) * 0.04
            p.bodyScaleY = 1.0 - sin(t * 7.0) * 0.03
            p.headTilt = sin(t * 8.0) * 10.0
            p.earLeftDeg = -6.0
            p.earRightDeg = 6.0
            p.leftPawX = -15
            p.leftPawY = -12 + sin(t * 8.0) * 3.0
            p.rightPawX = 15
            p.rightPawY = -12 - sin(t * 8.0) * 3.0
            return p
        }

        switch action {
        case .idle:
            let cycle = t.truncatingRemainder(dividingBy: 12.0)
            p.bodyY = breathe * 1.4
            p.bodyScaleY = 1.0 + breathe * 0.018
            p.headY = breathe * 1.2
            if cycle > 3.2 && cycle < 5.6 {
                let phase = sin((cycle - 3.2) / 2.4 * .pi)
                p.headTilt = phase * 7.5
                p.headX = phase * 3.0
                p.earLeftDeg = -phase * 5.0
            } else if cycle > 7.4 && cycle < 9.6 {
                let phase = sin((cycle - 7.4) / 2.2 * .pi)
                p.rightPawX = 12 - phase * 4.0
                p.rightPawY = -4 - phase * 22.0 + sin(t * 9.0) * 2.5 * phase
                p.headTilt = -phase * 6.0
            } else if cycle > 10.2 && cycle < 11.7 {
                let phase = sin((cycle - 10.2) / 1.5 * .pi)
                p.bodyScaleX = 1.0 + phase * 0.07
                p.bodyScaleY = 1.0 - phase * 0.06
                p.bodyY = phase * 2.5
                p.headY = phase * 3.0
            } else {
                p.headTilt = sin(t * 1.2) * 2.0
            }

        case .listening:
            p.bodyY = -3.0 + breathe * 1.2
            p.bodyScaleX = 0.96
            p.bodyScaleY = 1.05
            p.headY = -3.0
            p.headTilt = -6.0 + sin(t * 2.6) * 2.2
            p.earLeftDeg = 6.0
            p.earRightDeg = -6.0
            p.leftPawX = -15
            p.leftPawY = -6
            p.rightPawX = 15
            p.rightPawY = -6

        case .thinking:
            let sway = sin(t * 1.9)
            p.bodyY = breathe * 1.5
            p.bodyTilt = sway * 2.0
            p.headTilt = sway * 10.5
            p.headX = sway * 2.5
            p.headY = breathe * 1.2
            p.earLeftDeg = -4.0 + sway * 3.0
            p.earRightDeg = 4.0 + sway * 3.0
            p.leftPawX = -17
            p.leftPawY = -5
            p.rightPawX = 8
            p.rightPawY = -28 + sin(t * 3.2) * 2.0

        case .waitingApproval:
            let eagerBounce = abs(sin(t * 4.6))
            p.bodyY = -eagerBounce * 4.5
            p.bodyScaleX = 1.02 - eagerBounce * 0.03
            p.bodyScaleY = 0.98 + eagerBounce * 0.04
            p.headY = -2.0 - eagerBounce * 2.0
            p.headTilt = sin(t * 3.6) * 6.5
            p.earLeftDeg = 5.0 + sin(t * 6.0) * 5.0
            p.earRightDeg = -5.0 - sin(t * 6.0) * 5.0
            p.leftPawX = -15
            p.leftPawY = -26 - sin(t * 7.0) * 5.0
            p.rightPawX = 15
            p.rightPawY = -26 + sin(t * 7.0) * 5.0

        case .reading:
            let pageCycle = t.truncatingRemainder(dividingBy: 2.2)
            let flipNod = (pageCycle > 1.85) ? sin((pageCycle - 1.85) / 0.35 * .pi) * 4.0 : 0.0
            p.bodyY = 1.5 + breathe * 1.0
            p.bodyTilt = -2.5
            p.headY = 2.0 + flipNod * 0.5
            p.headTilt = 3.5 + sin(t * 1.8) * 2.5 + flipNod
            p.leftPawX = -25
            p.leftPawY = -12 + sin(t * 2.8) * 1.5
            p.rightPawX = 25
            p.rightPawY = -12 + sin(t * 2.8) * 1.5

        case .searching:
            let peek = sin(t * 2.3)
            p.bodyX = peek * 6.0
            p.bodyTilt = peek * 5.0
            p.bodyY = -1.5 + abs(peek) * 1.5
            p.headX = peek * 4.5
            p.headTilt = peek * 8.5
            p.earLeftDeg = 4.0
            p.earRightDeg = -4.0
            p.leftPawX = -24 + peek * 5.0
            p.leftPawY = -22 + cos(t * 2.5) * 4.0
            p.rightPawX = 16
            p.rightPawY = -5

        case .coding, .runningCmd:
            let burstWindow = t.truncatingRemainder(dividingBy: 2.6)
            let isTypingBurst = burstWindow < 2.1
            let speed = action == .coding ? 24.0 : 20.0
            let tap = isTypingBurst ? sin(t * speed) : 0.0
            p.bodyY = 1.0 + (isTypingBurst ? abs(tap) * 1.4 : breathe * 1.0)
            p.bodyScaleX = 1.03
            p.bodyScaleY = 0.97
            p.bodyTilt = isTypingBurst ? sin(t * 8.0) * 2.2 : 0
            p.headY = 2.5
            p.headTilt = isTypingBurst ? sin(t * 10.0) * 3.0 : -3.0
            p.earLeftDeg = -7.0
            p.earRightDeg = 7.0
            p.leftPawX = -17
            p.leftPawY = -12 + (tap > 0 ? -7.5 : 0.0)
            p.rightPawX = 17
            p.rightPawY = -12 + (tap <= 0 ? -7.5 : 0.0)

        case .delegating:
            p.bodyY = -2.0 + breathe * 1.4
            p.headTilt = sin(t * 2.4) * 5.0
            p.leftPawX = -16
            p.leftPawY = -5
            p.rightPawX = 22
            p.rightPawY = -26 + sin(t * 4.5) * 5.0

        case .usingTool:
            p.bodyY = breathe * 1.4
            p.headTilt = sin(t * 3.5) * 5.5
            p.leftPawX = -14 + sin(t * 6.0) * 3.0
            p.leftPawY = -14 + cos(t * 6.0) * 2.5
            p.rightPawX = 18 + cos(t * 6.0) * 3.0
            p.rightPawY = -18 + sin(t * 6.0) * 2.5

        case .responding:
            let bounce = abs(sin(t * 5.6))
            p.bodyY = -bounce * 4.0
            p.headY = -bounce * 2.0
            p.headTilt = sin(t * 4.2) * 5.0
            p.leftPawX = -16
            p.leftPawY = -6
            p.rightPawX = 20
            p.rightPawY = -18 - bounce * 6.0

        case .done:
            let hop = abs(sin(t * 6.8))
            p.bodyY = -hop * 12.0
            p.bodyScaleX = 1.0 - hop * 0.06
            p.bodyScaleY = 1.0 + hop * 0.08
            p.headY = -hop * 3.0
            p.headTilt = sin(t * 6.8) * 7.5
            p.earLeftDeg = 6.0
            p.earRightDeg = -6.0
            p.leftPawX = -22
            p.leftPawY = -32 - hop * 5.0
            p.rightPawX = 22
            p.rightPawY = -32 - hop * 5.0

        case .error:
            let shake = sin(t * 22.0)
            p.bodyX = shake * 2.8
            p.bodyY = 2.0
            p.bodyScaleX = 1.07
            p.bodyScaleY = 0.93
            p.headTilt = shake * 6.5
            p.earLeftDeg = -22.0
            p.earRightDeg = 22.0
            p.leftPawX = -22
            p.leftPawY = -16
            p.rightPawX = 22
            p.rightPawY = -16

        case .sleeping:
            p.bodyY = 13.0 + breathe * 1.2
            p.bodyScaleX = 1.18 + breathe * 0.025
            p.bodyScaleY = 0.74 - breathe * 0.015
            p.headY = 18.0 + breathe * 1.0
            p.headX = -4.0
            p.headTilt = 10.0
            p.earLeftDeg = -14.0
            p.earRightDeg = 14.0
            p.leftPawX = -13
            p.leftPawY = 2.0
            p.rightPawX = 10
            p.rightPawY = 2.0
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
        brandColor: Color = Color(red: 0.22, green: 0.74, blue: 0.97),
        action: PetAction = .idle,
        caption: String = "",
        targetX: Double = 0,
        targetY: Double = 0,
        phaseOffset: Double = 0
    ) {
        self.id = id
        self.source = source
        self.label = label
        self.badge = badge
        self.brandColor = brandColor
        self.action = action
        self.caption = caption
        self.targetX = targetX
        self.targetY = targetY
        self.phaseOffset = phaseOffset
    }
}

@MainActor
final class PetViewModel: ObservableObject {
    @Published var pets: [PetEntity] = [
        PetEntity(id: "deepseek-harness", source: "deepseek-harness", label: "DeepSeek Harness", badge: "DS")
    ]
    @Published var formationScale: Double = 1.0
    @Published var showBubble: Bool = true
    @Published var alwaysShowBadge: Bool = false
    @Published var alwaysOnTop: Bool = true
    @Published var scale: CGFloat = 1.0
    @Published var pettedUntil: Date = .distantPast
    @Published var isHovered: Bool = false

    private var entityCache: [String: PetEntity] = [:]
    var onConfigChanged: (() -> Void)?
    private var previewTask: Task<Void, Never>?

    init() {
        if let primary = pets.first {
            entityCache[primary.id] = primary
        }
    }

    var isPetted: Bool {
        Date() < pettedUntil
    }

    var effectiveMenuStatus: String {
        if isPetted { return "呼噜呼噜~ ♥" }
        if pets.count > 1 {
            return "\(pets.count) 只小猫协作中"
        }
        return pets.first?.action.menuLabel ?? "摸鱼待机中"
    }

    func apply(_ msg: IncomingMessage) {
        switch msg.kind {
        case "roster":
            previewTask?.cancel()
            guard let incomingPets = msg.pets, !incomingPets.isEmpty else { return }
            formationScale = msg.formationScale ?? 1.0
            var nextList: [PetEntity] = []
            for (idx, item) in incomingPets.enumerated() {
                let parsedAction = item.state.flatMap { PetAction(rawValue: $0) } ?? .idle
                let entity: PetEntity
                if let existing = entityCache[item.id] {
                    entity = existing
                } else {
                    entity = PetEntity(
                        id: item.id,
                        source: item.source ?? item.id,
                        label: item.label ?? item.id,
                        badge: item.badge ?? String(item.id.prefix(2)).uppercased(),
                        brandColor: colorFromHex(item.colorHex),
                        action: parsedAction,
                        caption: item.caption ?? parsedAction.defaultCaption,
                        targetX: item.slotX ?? 0,
                        targetY: item.slotY ?? 0,
                        phaseOffset: Double(idx) * 1.37
                    )
                    entityCache[item.id] = entity
                }
                entity.source = item.source ?? entity.source
                entity.label = item.label ?? entity.label
                entity.badge = item.badge ?? entity.badge
                if let hex = item.colorHex {
                    entity.brandColor = colorFromHex(hex)
                }
                entity.action = parsedAction
                entity.caption = item.caption ?? parsedAction.defaultCaption
                entity.targetX = item.slotX ?? 0
                entity.targetY = item.slotY ?? 0
                nextList.append(entity)
            }
            pets = nextList
            objectWillChange.send()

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
            primary.targetY = 0
            formationScale = 1.0
            pets = [primary]
            objectWillChange.send()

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
            primary.targetY = 0
            formationScale = 1.0
            pets = [primary]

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

            // 1 Pet: Solo DeepSeek
            applyRoster(scale: 1.0, slots: [
                makeSlot("deepseek-harness", "DS", "#38BDF8", .thinking, 0, 0)
            ])
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if Task.isCancelled { return }

            // 2 Pets: Side-by-side (DS + Codex)
            applyRoster(scale: 0.72, slots: [
                makeSlot("deepseek-harness", "DS", "#38BDF8", .thinking, -64, 8),
                makeSlot("codex", "CX", "#10B981", .coding, 64, 8),
            ])
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if Task.isCancelled { return }

            // 3 Pets: 品字型! (Top = WorkBuddy needing approval, Bottom-Left = DS reading, Bottom-Right = Codex coding)
            applyRoster(scale: 0.60, slots: [
                makeSlot("workbuddy", "WB", "#8B5CF6", .waitingApproval, 0, -56),
                makeSlot("deepseek-harness", "DS", "#38BDF8", .reading, -62, 42),
                makeSlot("codex", "CX", "#10B981", .runningCmd, 62, 42),
            ])
            try? await Task.sleep(nanoseconds: 3_400_000_000)
            if Task.isCancelled { return }

            // 4 Pets: 田字型! (+ 豆包工作 searching)
            applyRoster(scale: 0.55, slots: [
                makeSlot("deepseek-harness", "DS", "#38BDF8", .thinking, -58, -52),
                makeSlot("codex", "CX", "#10B981", .coding, 58, -52),
                makeSlot("workbuddy", "WB", "#8B5CF6", .reading, -58, 44),
                makeSlot("doubao-work", "豆包", "#0EA5E9", .searching, 58, 44),
            ])
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            if Task.isCancelled { return }

            // All done -> celebrate -> smoothly settle back to 1 solo DS pet!
            applyRoster(scale: 0.60, slots: [
                makeSlot("deepseek-harness", "DS", "#38BDF8", .done, 0, -56),
                makeSlot("codex", "CX", "#10B981", .done, -62, 42),
                makeSlot("workbuddy", "WB", "#8B5CF6", .done, 62, 42),
            ])
            try? await Task.sleep(nanoseconds: 2_400_000_000)
            if Task.isCancelled { return }

            applyRoster(scale: 1.0, slots: [
                makeSlot("deepseek-harness", "DS", "#38BDF8", .idle, 0, 0)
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

// MARK: - SwiftUI Multi-Pet Huddle Root View

struct CyberCatRootView: View {
    @ObservedObject var vm: PetViewModel

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { timeline in
            let t = timeline.date.timeIntervalSinceReferenceDate
            let isMulti = vm.pets.count > 1
            let showBadge = isMulti || vm.alwaysShowBadge

            ZStack {
                ForEach(vm.pets) { pet in
                    let _ = pet.rig.step(
                        now: t,
                        action: pet.action,
                        isPetted: vm.isPetted,
                        targetX: pet.targetX,
                        targetY: pet.targetY,
                        targetScale: vm.formationScale,
                        phaseOffset: pet.phaseOffset
                    )

                    SinglePetSlotView(
                        time: t + pet.phaseOffset,
                        pet: pet,
                        isPetted: vm.isPetted,
                        isHovered: vm.isHovered,
                        showBubble: vm.showBubble,
                        showIdentityBadge: showBadge,
                        isCompact: isMulti
                    )
                    .scaleEffect(pet.rig.slotScale)
                    .opacity(pet.rig.slotOpacity)
                    .offset(x: pet.rig.posX, y: pet.rig.posY)
                }
            }
        }
        .frame(width: 320, height: 276)
        .scaleEffect(vm.scale)
        .onHover { hovering in
            vm.isHovered = hovering
        }
    }
}

struct SinglePetSlotView: View {
    let time: TimeInterval
    let pet: PetEntity
    let isPetted: Bool
    let isHovered: Bool
    let showBubble: Bool
    let showIdentityBadge: Bool
    let isCompact: Bool

    var activeCaption: String {
        if isPetted { return "呼噜呼噜~ ♥" }
        return pet.caption
    }

    var shouldShowPill: Bool {
        guard showBubble else { return false }
        return !activeCaption.isEmpty
    }

    var pillAccent: Color {
        if isPetted { return Color(red: 0.96, green: 0.45, blue: 0.71) }
        return pet.action.accentColor
    }

    var body: some View {
        VStack(spacing: 2) {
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

            CyberCatCanvas(
                time: time,
                action: pet.action,
                rig: pet.rig,
                brandColor: pet.brandColor,
                isPetted: isPetted,
                isHovered: isHovered
            )
            .frame(width: 196, height: 150)

            ZStack(alignment: .top) {
                if showIdentityBadge {
                    IdentityBadgePill(badge: pet.badge, brandColor: pet.brandColor, isCompact: isCompact)
                }
            }
            .frame(height: 22, alignment: .top)
        }
    }
}

struct IdentityBadgePill: View {
    let badge: String
    let brandColor: Color
    let isCompact: Bool

    var body: some View {
        HStack(spacing: 5) {
            Circle()
                .fill(brandColor)
                .frame(width: isCompact ? 7 : 6, height: isCompact ? 7 : 6)
            Text(badge)
                .font(.system(size: isCompact ? 12 : 10.5, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .padding(.horizontal, isCompact ? 10 : 8)
        .padding(.vertical, 2.5)
        .background(
            Capsule(style: .continuous)
                .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.92))
        )
        .overlay(
            Capsule(style: .continuous)
                .stroke(brandColor.opacity(0.85), lineWidth: 1.3)
        )
        .shadow(color: brandColor.opacity(0.32), radius: 5, x: 0, y: 1)
    }
}

struct ActionPillView: View {
    let caption: String
    let symbol: String
    let accent: Color
    let isAttention: Bool

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 5) {
                Image(systemName: symbol)
                    .font(.system(size: 10.5, weight: .bold))
                    .foregroundStyle(accent)

                Text(caption)
                    .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                    .foregroundStyle(.white)
                    .lineLimit(1)
            }
            .padding(.horizontal, 11)
            .padding(.vertical, 5)
            .background(
                Capsule(style: .continuous)
                    .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.92))
            )
            .overlay(
                Capsule(style: .continuous)
                    .stroke(accent.opacity(isAttention ? 0.95 : 0.76), lineWidth: isAttention ? 1.6 : 1.2)
            )
            .shadow(color: accent.opacity(isAttention ? 0.48 : 0.26), radius: isAttention ? 10 : 7, x: 0, y: 2)

            BubblePointer()
                .fill(Color(red: 0.06, green: 0.09, blue: 0.17).opacity(0.92))
                .overlay(
                    BubblePointer()
                        .stroke(accent.opacity(0.76), lineWidth: 1.0)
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

// MARK: - Procedural 60fps Interpolated Cyber Cat Renderer

struct CyberCatCanvas: View {
    let time: TimeInterval
    let action: PetAction
    let rig: CatRigAnimator
    let brandColor: Color
    let isPetted: Bool
    let isHovered: Bool

    var body: some View {
        Canvas { ctx, size in
            let cx = size.width * 0.5 + rig.bodyX
            let baseY = size.height * 0.84

            let furDark = Color(red: 0.11, green: 0.14, blue: 0.24)
            let furMid = Color(red: 0.16, green: 0.20, blue: 0.33)
            let outline = Color(red: 0.04, green: 0.06, blue: 0.12)
            let neonCyan = Color(red: 0.22, green: 0.78, blue: 0.99)
            let neonPink = Color(red: 0.96, green: 0.45, blue: 0.71)
            let neonViolet = Color(red: 0.65, green: 0.55, blue: 0.98)
            let neonEmerald = Color(red: 0.22, green: 0.88, blue: 0.58)
            let neonGold = Color(red: 0.99, green: 0.84, blue: 0.24)
            let neonOrange = Color(red: 0.99, green: 0.58, blue: 0.18)
            let neonAmber = Color(red: 0.98, green: 0.64, blue: 0.26)
            let stateGlow = rig.glowColor

            let pulse = rig.transitionPulse
            let squashX = rig.bodyScaleX * (1.0 + 0.09 * sin(pulse * .pi))
            let squashY = rig.bodyScaleY * (1.0 - 0.08 * sin(pulse * .pi))

            // 1. Ground Shadow
            let liftFactor = max(0.68, 1.0 + rig.bodyY / 42.0)
            let shadowW = 88.0 * liftFactor * max(1.0, squashX * 0.98)
            let shadowH = 14.0 * liftFactor
            let shadowRect = CGRect(x: cx - shadowW * 0.5, y: baseY + 5, width: shadowW, height: shadowH)
            ctx.fill(Path(ellipseIn: shadowRect), with: .color(Color.black.opacity(0.32)))
            ctx.stroke(Path(ellipseIn: shadowRect), with: .color(stateGlow.opacity(isHovered ? 0.58 : 0.30)), lineWidth: 1.4)

            // Attention ripple on waiting_approval
            let approvalW = rig.propWeight[.approvalShield] ?? 0
            if approvalW > 0.01 {
                let ringPhase = time.truncatingRemainder(dividingBy: 1.5) / 1.5
                let rw = 84.0 + ringPhase * 42.0
                let rh = 14.0 + ringPhase * 9.0
                let ringRect = CGRect(x: cx - rw * 0.5, y: baseY + 12 - rh * 0.5, width: rw, height: rh)
                ctx.stroke(
                    Path(ellipseIn: ringRect),
                    with: .color(neonOrange.opacity((1.0 - ringPhase) * 0.65 * approvalW)),
                    lineWidth: 1.8
                )
            }

            // 2. Tail
            let tailSpeed: Double = {
                if isPetted || action == .done { return 8.2 }
                if action == .waitingApproval { return 6.8 }
                if action == .coding || action == .runningCmd { return 9.5 }
                if action == .sleeping { return 1.0 }
                return 2.6
            }()
            let tailAmp: Double = action == .sleeping ? 3.5 : (action == .waitingApproval ? 13.0 : 10.5)
            let tailSwing = CGFloat(sin(time * tailSpeed) * tailAmp)
            let tailStartY = baseY - 12 + rig.bodyY * 0.75
            let tailTipY = baseY - (action == .sleeping ? 24 : 46) + rig.bodyY * 0.6
            var tailPath = Path()
            let tailStart = CGPoint(x: cx + 25 * squashX, y: tailStartY)
            let tailTip = CGPoint(x: cx + 52 + tailSwing, y: tailTipY)
            tailPath.move(to: tailStart)
            tailPath.addCurve(
                to: tailTip,
                control1: CGPoint(x: cx + 49, y: tailStartY + 2),
                control2: CGPoint(x: cx + 56 + tailSwing * 0.55, y: (tailStartY + tailTipY) * 0.5)
            )
            ctx.stroke(tailPath, with: .color(outline), style: StrokeStyle(lineWidth: 11, lineCap: .round))
            ctx.stroke(tailPath, with: .color(furDark), style: StrokeStyle(lineWidth: 7.5, lineCap: .round))
            ctx.fill(Path(ellipseIn: CGRect(x: tailTip.x - 4.5, y: tailTip.y - 4.5, width: 9, height: 9)), with: .color(stateGlow))

            // 3. Body Group (with agent brand-colored collar!)
            let bodyAnchorY = baseY - 10 + rig.bodyY
            ctx.drawLayer { bodyCtx in
                bodyCtx.translateBy(x: cx, y: bodyAnchorY)
                bodyCtx.rotate(by: Angle(degrees: rig.bodyTilt))
                bodyCtx.scaleBy(x: squashX, y: squashY)

                let bodyRect = CGRect(x: -31, y: -34, width: 62, height: 48)
                let bodyPath = Path(roundedRect: bodyRect, cornerRadius: 24)
                bodyCtx.fill(bodyPath, with: .color(furDark))
                bodyCtx.stroke(bodyPath, with: .color(outline), lineWidth: 2.2)

                let bellyRect = CGRect(x: -17, y: -22, width: 34, height: 28)
                bodyCtx.fill(Path(roundedRect: bellyRect, cornerRadius: 14), with: .color(furMid))

                let corePulse = 0.70 + 0.30 * sin(time * 4.2)
                var corePath = Path()
                corePath.move(to: CGPoint(x: 0, y: -15))
                corePath.addLine(to: CGPoint(x: 6, y: -9))
                corePath.addLine(to: CGPoint(x: 0, y: -3))
                corePath.addLine(to: CGPoint(x: -6, y: -9))
                corePath.closeSubpath()
                bodyCtx.fill(corePath, with: .color(stateGlow.opacity(corePulse)))

                // Agent brand-colored collar for instant identity recognition
                let collarRect = CGRect(x: -23, y: -32, width: 46, height: 7)
                bodyCtx.fill(Path(roundedRect: collarRect, cornerRadius: 3.5), with: .color(brandColor.opacity(0.90)))
                bodyCtx.fill(Path(ellipseIn: CGRect(x: -4, y: -28, width: 8, height: 8)), with: .color(.white.opacity(0.92)))
            }

            // 4. Head Group
            let headCenter = CGPoint(
                x: cx + rig.headX,
                y: baseY - 60 + rig.bodyY * 0.72 + rig.headY
            )
            ctx.drawLayer { headCtx in
                headCtx.translateBy(x: headCenter.x, y: headCenter.y)
                headCtx.rotate(by: Angle(degrees: rig.headTilt))

                let twitchL: Double = (sin(time * 2.1) > 0.95 && action != .sleeping) ? -7.0 : 0.0
                let twitchR: Double = (sin(time * 1.7 + 1.4) > 0.95 && action != .sleeping) ? 7.0 : 0.0

                headCtx.drawLayer { eCtx in
                    eCtx.translateBy(x: -20, y: -18)
                    eCtx.rotate(by: Angle(degrees: rig.earLeftDeg + twitchL))
                    var leftEar = Path()
                    leftEar.move(to: CGPoint(x: -8, y: 8))
                    leftEar.addLine(to: CGPoint(x: -13, y: -24))
                    leftEar.addLine(to: CGPoint(x: 12, y: -6))
                    leftEar.closeSubpath()
                    eCtx.fill(leftEar, with: .color(furDark))
                    eCtx.stroke(leftEar, with: .color(outline), lineWidth: 2.2)

                    var leftInner = Path()
                    leftInner.move(to: CGPoint(x: -5, y: 4))
                    leftInner.addLine(to: CGPoint(x: -9, y: -16))
                    leftInner.addLine(to: CGPoint(x: 7, y: -5))
                    leftInner.closeSubpath()
                    eCtx.fill(leftInner, with: .color(stateGlow.opacity(0.78)))
                }

                headCtx.drawLayer { eCtx in
                    eCtx.translateBy(x: 20, y: -18)
                    eCtx.rotate(by: Angle(degrees: rig.earRightDeg + twitchR))
                    var rightEar = Path()
                    rightEar.move(to: CGPoint(x: 8, y: 8))
                    rightEar.addLine(to: CGPoint(x: 13, y: -24))
                    rightEar.addLine(to: CGPoint(x: -12, y: -6))
                    rightEar.closeSubpath()
                    eCtx.fill(rightEar, with: .color(furDark))
                    eCtx.stroke(rightEar, with: .color(outline), lineWidth: 2.2)

                    var rightInner = Path()
                    rightInner.move(to: CGPoint(x: 5, y: 4))
                    rightInner.addLine(to: CGPoint(x: 9, y: -16))
                    rightInner.addLine(to: CGPoint(x: -7, y: -5))
                    rightInner.closeSubpath()
                    eCtx.fill(rightInner, with: .color(stateGlow.opacity(0.78)))
                }

                let headRect = CGRect(x: -35, y: -28, width: 70, height: 54)
                let headPath = Path(roundedRect: headRect, cornerRadius: 24)
                headCtx.fill(headPath, with: .color(furMid))
                headCtx.stroke(headPath, with: .color(outline), lineWidth: 2.2)

                headCtx.fill(Path(roundedRect: CGRect(x: -8, y: -24, width: 16, height: 3.5), cornerRadius: 2), with: .color(brandColor.opacity(0.92)))

                let visorRect = CGRect(x: -27, y: -12, width: 54, height: 22)
                headCtx.fill(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(Color(red: 0.05, green: 0.08, blue: 0.16)))
                headCtx.stroke(Path(roundedRect: visorRect, cornerRadius: 10), with: .color(stateGlow.opacity(0.50)), lineWidth: 1.1)

                let termW = rig.propWeight[.terminal] ?? 0
                if termW > 0.02 {
                    let scanY = -10.0 + (time * 26.0).truncatingRemainder(dividingBy: 18.0)
                    headCtx.fill(
                        Path(roundedRect: CGRect(x: -25, y: scanY, width: 50, height: 2.0), cornerRadius: 1),
                        with: .color(neonEmerald.opacity(0.32 * termW))
                    )
                }

                drawEyes(in: &headCtx, action: action, isPetted: isPetted, time: time, glow: stateGlow, neonCyan: neonCyan, neonGold: neonGold, neonOrange: neonOrange)

                let whiskerColor = stateGlow.opacity(0.60)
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

                let blushAlpha = (isPetted || action == .done || action == .waitingApproval) ? 0.65 : 0.30
                headCtx.fill(Path(ellipseIn: CGRect(x: -27, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))
                headCtx.fill(Path(ellipseIn: CGRect(x: 18, y: 9, width: 9, height: 5)), with: .color(neonPink.opacity(blushAlpha)))

                let errW = rig.propWeight[.errorBadge] ?? 0
                if errW > 0.05 {
                    let dropY = -16.0 + (time * 14.0).truncatingRemainder(dividingBy: 12.0)
                    var drop = Path()
                    drop.move(to: CGPoint(x: 26, y: dropY - 4))
                    drop.addQuadCurve(to: CGPoint(x: 26, y: dropY + 4), control: CGPoint(x: 30, y: dropY + 2))
                    drop.addQuadCurve(to: CGPoint(x: 26, y: dropY - 4), control: CGPoint(x: 22, y: dropY + 2))
                    headCtx.fill(drop, with: .color(neonCyan.opacity(0.85 * errW)))
                }

                var nose = Path()
                nose.move(to: CGPoint(x: -3, y: 9))
                nose.addLine(to: CGPoint(x: 3, y: 9))
                nose.addLine(to: CGPoint(x: 0, y: 12))
                nose.closeSubpath()
                headCtx.fill(nose, with: .color(neonPink))

                var mouth = Path()
                if action == .responding {
                    let open = CGFloat(abs(sin(time * 11.0))) * 4.5 + 1.5
                    headCtx.fill(Path(ellipseIn: CGRect(x: -4, y: 12, width: 8, height: open)), with: .color(neonPink.opacity(0.85)))
                } else if action == .waitingApproval {
                    headCtx.fill(Path(ellipseIn: CGRect(x: -3.2, y: 13, width: 6.4, height: 4.2)), with: .color(neonPink.opacity(0.82)))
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

            // 5. Foreground Desk Props
            if let kbW = rig.propWeight[.keyboard], kbW > 0.01 {
                drawDeckProp(in: &ctx, cx: cx, baseY: baseY + rig.bodyY * 0.4, time: time, weight: kbW,
                             primary: neonCyan, secondary: neonViolet, accent: neonPink, isTerminal: false)
            }
            if let termWeight = rig.propWeight[.terminal], termWeight > 0.01 {
                drawDeckProp(in: &ctx, cx: cx, baseY: baseY + rig.bodyY * 0.4, time: time, weight: termWeight,
                             primary: neonEmerald, secondary: neonCyan, accent: neonGold, isTerminal: true)
            }
            if let bookW = rig.propWeight[.holoBook], bookW > 0.01 {
                drawReadingHoloDoc(in: &ctx, cx: cx, baseY: baseY + rig.bodyY * 0.5, time: time, weight: bookW, cyan: neonCyan)
            }

            // 6. Articulated Paws
            let pawOriginY = baseY + rig.bodyY * 0.65
            let lp = CGRect(x: cx + rig.leftPawX - 7.5, y: pawOriginY + rig.leftPawY - 5.5, width: 15, height: 11)
            let rp = CGRect(x: cx + rig.rightPawX - 7.5, y: pawOriginY + rig.rightPawY - 5.5, width: 15, height: 11)
            ctx.fill(Path(roundedRect: lp, cornerRadius: 5.5), with: .color(furMid))
            ctx.stroke(Path(roundedRect: lp, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
            ctx.fill(Path(roundedRect: rp, cornerRadius: 5.5), with: .color(furMid))
            ctx.stroke(Path(roundedRect: rp, cornerRadius: 5.5), with: .color(outline), lineWidth: 1.8)
            if rig.leftPawY < -18 {
                ctx.fill(Path(ellipseIn: CGRect(x: lp.midX - 2.5, y: lp.midY - 2, width: 5, height: 4)), with: .color(neonPink.opacity(0.75)))
            }
            if rig.rightPawY < -18 {
                ctx.fill(Path(ellipseIn: CGRect(x: rp.midX - 2.5, y: rp.midY - 2, width: 5, height: 4)), with: .color(neonPink.opacity(0.75)))
            }

            // 7. Floating Overlay Props
            if let w = rig.propWeight[.approvalShield], w > 0.01 {
                drawApprovalShieldBadge(in: &ctx, cx: cx + 48, cy: headCenter.y - 16, time: time, weight: w, orange: neonOrange, gold: neonGold)
            }
            if let w = rig.propWeight[.lightbulb], w > 0.01 {
                drawThinkingLightbulb(in: &ctx, cx: cx + 44, topY: headCenter.y - 26, time: time, weight: w, gold: neonGold, cyan: neonCyan)
            }
            if let w = rig.propWeight[.radarGlass], w > 0.01 {
                let glassX = cx + rig.leftPawX - 10
                let glassY = pawOriginY + rig.leftPawY - 12
                drawSearchRadar(in: &ctx, cx: glassX, cy: glassY, time: time, weight: w, teal: Color(red: 0.20, green: 0.86, blue: 0.82))
            }
            if let w = rig.propWeight[.miniDrones], w > 0.01 {
                drawOrbitingMiniDrones(in: &ctx, cx: cx, cy: headCenter.y - 8, time: time, weight: w, pink: neonPink, cyan: neonCyan)
            }
            if let w = rig.propWeight[.gears], w > 0.01 {
                drawInterlockingGears(in: &ctx, cx: cx + 46, cy: headCenter.y - 22, time: time, weight: w, amber: neonAmber, cyan: neonCyan)
            }
            if let w = rig.propWeight[.chatBubbles], w > 0.01 {
                drawRespondingBubbles(in: &ctx, cx: cx + 44, cy: headCenter.y - 12, time: time, weight: w, color: neonEmerald)
            }
            if let w = rig.propWeight[.sparkles], w > 0.01 {
                drawCelebrationSparkles(in: &ctx, cx: cx, topY: headCenter.y - 18, time: time, weight: w, cyan: neonCyan, gold: neonGold)
            }
            if let w = rig.propWeight[.hearts], w > 0.01 {
                drawFloatingHearts(in: &ctx, cx: cx, topY: headCenter.y - 34, time: time, weight: w, color: neonPink)
            }
            if let w = rig.propWeight[.zzz], w > 0.01 {
                drawSleepingZzz(in: &ctx, cx: cx + 30, topY: headCenter.y - 20, time: time, weight: w, color: neonCyan.opacity(0.88))
            }
            if let w = rig.propWeight[.errorBadge], w > 0.01 {
                drawErrorAlert(in: &ctx, cx: cx + 44, topY: headCenter.y - 24, time: time, weight: w)
            }
            if let w = rig.propWeight[.sonarRing], w > 0.01 {
                drawListeningPulse(in: &ctx, cx: cx, cy: headCenter.y - 20, time: time, weight: w, cyan: neonCyan)
            }
        }
    }

    // MARK: - Eyes

    private func drawEyes(
        in ctx: inout GraphicsContext,
        action: PetAction,
        isPetted: Bool,
        time: TimeInterval,
        glow: Color,
        neonCyan: Color,
        neonGold: Color,
        neonOrange: Color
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

        if action == .waitingApproval {
            let shimmer = 0.8 + 0.2 * sin(time * 8.0)
            for x in [-13.0, 13.0] {
                let eyeRect = CGRect(x: x - 6.2, y: -7.5, width: 12.4, height: 13.5)
                ctx.fill(Path(roundedRect: eyeRect, cornerRadius: 5.5), with: .color(neonOrange))
                ctx.fill(Path(ellipseIn: CGRect(x: x - 3.6, y: -5.5, width: 4.8 * shimmer, height: 4.8 * shimmer)), with: .color(.white))
                ctx.fill(Path(ellipseIn: CGRect(x: x + 1.2, y: 1.0, width: 2.4, height: 2.4)), with: .color(.white.opacity(0.9)))
            }
            return
        }

        let blinkCycle = time.truncatingRemainder(dividingBy: 3.8)
        let isBlinking = blinkCycle > 3.65 && action != .listening && action != .reading

        if isBlinking {
            for x in [-13.0, 13.0] {
                var line = Path()
                line.move(to: CGPoint(x: x - 6, y: -1))
                line.addLine(to: CGPoint(x: x + 6, y: -1))
                ctx.stroke(line, with: .color(glow), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
            }
            return
        }

        let eyeColor = action == .thinking ? neonGold : glow
        let lookX: CGFloat = {
            if action == .reading { return CGFloat(sin(time * 4.2) * 4.4) }
            if action == .searching { return CGFloat(sin(time * 2.3) * 4.5) }
            if action == .thinking { return CGFloat(sin(time * 1.9) * 3.4) }
            if action == .idle {
                let cycle = time.truncatingRemainder(dividingBy: 12.0)
                if cycle > 3.2 && cycle < 5.6 {
                    return CGFloat(sin((cycle - 3.2) / 2.4 * .pi) * 3.5)
                }
            }
            return 0
        }()
        let lookY: CGFloat = {
            if action == .reading { return 2.4 }
            if action == .thinking { return -2.4 }
            return 0
        }()

        for x in [-13.0, 13.0] {
            let eyeRect = CGRect(x: x - 5.5 + lookX * 0.4, y: -7 + lookY * 0.35, width: 11, height: 12)
            ctx.fill(Path(roundedRect: eyeRect, cornerRadius: 4.5), with: .color(eyeColor))
            let specRect = CGRect(x: x - 3 + lookX * 0.6, y: -5 + lookY * 0.5, width: 3.5, height: 3.5)
            ctx.fill(Path(roundedRect: specRect, cornerRadius: 1), with: .color(.white))
        }
    }

    // MARK: - Smoothly Cross-Faded Props

    private func drawDeckProp(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        time: TimeInterval,
        weight: Double,
        primary: Color,
        secondary: Color,
        accent: Color,
        isTerminal: Bool
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let scale = 0.78 + 0.22 * weight
            layer.translateBy(x: cx, y: baseY - 3)
            layer.scaleBy(x: scale, y: scale)

            let kbRect = CGRect(x: -38, y: -10, width: 76, height: 20)
            let kbPath = Path(roundedRect: kbRect, cornerRadius: 5)
            layer.fill(kbPath, with: .color(Color(red: 0.04, green: 0.09, blue: 0.18).opacity(0.94)))
            layer.stroke(kbPath, with: .color(primary), lineWidth: 1.5)

            if isTerminal {
                let prompt = Text(">_")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(primary)
                layer.draw(prompt, at: CGPoint(x: -20, y: 0))

                let activeBar = Int(time * 9.0) % 3
                for i in 0..<3 {
                    let w: CGFloat = i == activeBar ? 28 : 16
                    layer.fill(
                        Path(roundedRect: CGRect(x: -4, y: -6 + CGFloat(i) * 4.8, width: w, height: 2.5), cornerRadius: 1),
                        with: .color(i == activeBar ? primary : secondary.opacity(0.5))
                    )
                }
            } else {
                let activeKey = Int(time * 16.0) % 10
                for row in 0..<2 {
                    for col in 0..<5 {
                        let idx = row * 5 + col
                        let kx = -32 + CGFloat(col) * 13.0
                        let ky = -6 + CGFloat(row) * 7.0
                        let keyColor: Color = (idx == activeKey || (idx + 3) % 10 == activeKey)
                            ? accent
                            : secondary.opacity(0.55)
                        layer.fill(
                            Path(roundedRect: CGRect(x: kx, y: ky, width: 9.8, height: 4.2), cornerRadius: 1.2),
                            with: .color(keyColor)
                        )
                    }
                }
            }

            let glyphs = isTerminal ? ["$", "0", "1", ">"] : ["<", "/", "{", "}"]
            for i in 0..<4 {
                let phase = (time * 2.1 + Double(i) * 0.25).truncatingRemainder(dividingBy: 1.0)
                let sx = CGFloat(sin(Double(i) * 2.1 + time * 3.0) * 30.0)
                let sy = -12 - CGFloat(phase) * 30.0
                let alpha = (1.0 - phase) * 0.9
                let glyph = Text(glyphs[i])
                    .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                    .foregroundStyle((i % 2 == 0 ? primary : accent).opacity(alpha))
                layer.draw(glyph, at: CGPoint(x: sx, y: sy))
            }
        }
    }

    private func drawReadingHoloDoc(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        baseY: CGFloat,
        time: TimeInterval,
        weight: Double,
        cyan: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 2.8) * 2.0)
            let scale = 0.8 + 0.2 * weight
            layer.translateBy(x: cx, y: baseY - 12 + bob)
            layer.scaleBy(x: scale, y: scale)

            let docRect = CGRect(x: -27, y: -15, width: 54, height: 30)
            let docPath = Path(roundedRect: docRect, cornerRadius: 6)
            layer.fill(docPath, with: .color(Color(red: 0.05, green: 0.11, blue: 0.22).opacity(0.93)))
            layer.stroke(docPath, with: .color(cyan), lineWidth: 1.4)

            let pageCycle = time.truncatingRemainder(dividingBy: 2.2)
            if pageCycle > 1.85 {
                let flipFrac = (pageCycle - 1.85) / 0.35
                let sweepX = -24.0 + flipFrac * 48.0
                layer.fill(
                    Path(roundedRect: CGRect(x: sweepX, y: -13, width: 5, height: 26), cornerRadius: 2),
                    with: .color(.white.opacity(0.45 * sin(flipFrac * .pi)))
                )
            }

            let scanLine = Int(time * 3.0) % 4
            for row in 0..<4 {
                let w: CGFloat = row == 3 ? 24 : 38
                let y = -10 + CGFloat(row) * 5.6
                layer.fill(
                    Path(roundedRect: CGRect(x: -19, y: y, width: w, height: 2.2), cornerRadius: 1),
                    with: .color(row == scanLine ? .white : cyan.opacity(0.55))
                )
            }
        }
    }

    private func drawApprovalShieldBadge(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        orange: Color,
        gold: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 4.5) * 3.5)
            let pulse = 0.88 + 0.12 * sin(time * 6.0)
            let scale = (0.7 + 0.3 * weight) * pulse
            layer.translateBy(x: cx, y: cy + bob)
            layer.scaleBy(x: scale, y: scale)

            layer.fill(Path(ellipseIn: CGRect(x: -16, y: -16, width: 32, height: 32)), with: .color(orange.opacity(0.24)))

            var shield = Path()
            shield.move(to: CGPoint(x: 0, y: -12))
            shield.addLine(to: CGPoint(x: 10.5, y: -7.5))
            shield.addLine(to: CGPoint(x: 9, y: 3))
            shield.addQuadCurve(to: CGPoint(x: 0, y: 12), control: CGPoint(x: 6, y: 10))
            shield.addQuadCurve(to: CGPoint(x: -9, y: 3), control: CGPoint(x: -6, y: 10))
            shield.addLine(to: CGPoint(x: -10.5, y: -7.5))
            shield.closeSubpath()

            layer.fill(shield, with: .color(Color(red: 0.14, green: 0.08, blue: 0.04).opacity(0.92)))
            layer.stroke(shield, with: .color(orange), lineWidth: 2.0)

            let q = Text("?")
                .font(.system(size: 13, weight: .heavy, design: .rounded))
                .foregroundStyle(gold)
            layer.draw(q, at: CGPoint(x: 0, y: 0))
        }
    }

    private func drawSearchRadar(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        teal: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let scale = 0.75 + 0.25 * weight
            layer.translateBy(x: cx, y: cy)
            layer.scaleBy(x: scale, y: scale)

            let phase = time.truncatingRemainder(dividingBy: 1.2) / 1.2
            let r = 10.0 + phase * 16.0
            layer.stroke(
                Path(ellipseIn: CGRect(x: -r, y: -r, width: r * 2, height: r * 2)),
                with: .color(teal.opacity((1.0 - phase) * 0.65)),
                lineWidth: 1.4
            )

            let lens = CGRect(x: -9.5, y: -9.5, width: 19, height: 19)
            layer.fill(Path(ellipseIn: lens), with: .color(teal.opacity(0.24)))
            layer.stroke(Path(ellipseIn: lens), with: .color(teal), lineWidth: 2.2)
            layer.fill(Path(ellipseIn: CGRect(x: -5, y: -5.5, width: 4, height: 3)), with: .color(.white.opacity(0.75)))

            var handle = Path()
            handle.move(to: CGPoint(x: 7, y: 7))
            handle.addLine(to: CGPoint(x: 15, y: 15))
            layer.stroke(handle, with: .color(teal), style: StrokeStyle(lineWidth: 3.0, lineCap: .round))
        }
    }

    private func drawOrbitingMiniDrones(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        pink: Color,
        cyan: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            for idx in 0..<2 {
                let phase = time * 1.9 + Double(idx) * .pi
                let ox = cx + CGFloat(cos(phase) * 56.0)
                let oy = cy + CGFloat(sin(phase * 1.2) * 14.0) - 8.0

                var link = Path()
                link.move(to: CGPoint(x: cx, y: cy))
                link.addLine(to: CGPoint(x: ox, y: oy))
                layer.stroke(link, with: .color(cyan.opacity(0.28)), style: StrokeStyle(lineWidth: 1.0, dash: [3, 3]))

                let body = CGRect(x: ox - 10, y: oy - 8, width: 20, height: 16)
                layer.fill(Path(roundedRect: body, cornerRadius: 6), with: .color(pink.opacity(0.28)))
                layer.stroke(Path(roundedRect: body, cornerRadius: 6), with: .color(pink), lineWidth: 1.4)

                layer.fill(Path(ellipseIn: CGRect(x: ox - 5, y: oy - 2, width: 3.2, height: 3.2)), with: .color(cyan))
                layer.fill(Path(ellipseIn: CGRect(x: ox + 2, y: oy - 2, width: 3.2, height: 3.2)), with: .color(cyan))
            }
        }
    }

    private func drawInterlockingGears(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        amber: Color,
        cyan: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let scale = 0.75 + 0.25 * weight
            layer.translateBy(x: cx, y: cy)
            layer.scaleBy(x: scale, y: scale)
            drawSingleGear(in: &layer, x: 0, y: 0, radius: 9.5, angle: time * 2.6, color: amber)
            drawSingleGear(in: &layer, x: 12, y: 10, radius: 6.0, angle: -time * 4.0, color: cyan)
        }
    }

    private func drawSingleGear(in ctx: inout GraphicsContext, x: CGFloat, y: CGFloat, radius: CGFloat, angle: Double, color: Color) {
        let teeth = 6
        for i in 0..<teeth {
            let a = angle + Double(i) * (.pi * 2.0 / Double(teeth))
            var tooth = Path()
            tooth.move(to: CGPoint(x: x + cos(a) * (radius * 0.72), y: y + sin(a) * (radius * 0.72)))
            tooth.addLine(to: CGPoint(x: x + cos(a) * (radius * 1.15), y: y + sin(a) * (radius * 1.15)))
            ctx.stroke(tooth, with: .color(color), style: StrokeStyle(lineWidth: 2.8, lineCap: .round))
        }
        ctx.stroke(Path(ellipseIn: CGRect(x: x - radius * 0.7, y: y - radius * 0.7, width: radius * 1.4, height: radius * 1.4)), with: .color(color), lineWidth: 2.2)
        ctx.fill(Path(ellipseIn: CGRect(x: x - 2, y: y - 2, width: 4, height: 4)), with: .color(.white))
    }

    private func drawThinkingLightbulb(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        weight: Double,
        gold: Color,
        cyan: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let bob = CGFloat(sin(time * 3.6) * 3.0)
            let pulse = 0.78 + 0.22 * sin(time * 5.8)
            let scale = 0.7 + 0.3 * weight
            layer.translateBy(x: cx, y: topY + bob)
            layer.scaleBy(x: scale, y: scale)

            layer.fill(Path(ellipseIn: CGRect(x: -20, y: 15, width: 4, height: 4)), with: .color(gold.opacity(0.65)))
            layer.fill(Path(ellipseIn: CGRect(x: -14, y: 10, width: 5.5, height: 5.5)), with: .color(gold.opacity(0.8)))

            layer.fill(Path(ellipseIn: CGRect(x: -15, y: -15, width: 30, height: 30)), with: .color(gold.opacity(0.24 * pulse)))
            for idx in 0..<6 {
                let angle = Double(idx) * (.pi / 3.0) + time * 0.7
                let r1: CGFloat = 11.5
                let r2: CGFloat = 15.5 + CGFloat(pulse * 2.0)
                var ray = Path()
                ray.move(to: CGPoint(x: cos(angle) * r1, y: sin(angle) * r1))
                ray.addLine(to: CGPoint(x: cos(angle) * r2, y: sin(angle) * r2))
                layer.stroke(ray, with: .color(gold.opacity(0.85)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
            }
            layer.fill(Path(ellipseIn: CGRect(x: -8.5, y: -9, width: 17, height: 17)), with: .color(gold))
            layer.fill(Path(ellipseIn: CGRect(x: -4, y: -5.5, width: 5, height: 5)), with: .color(.white.opacity(0.85)))
            layer.fill(Path(roundedRect: CGRect(x: -4.5, y: 7, width: 9, height: 5), cornerRadius: 2), with: .color(cyan))
        }
    }

    private func drawRespondingBubbles(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        color: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            for i in 0..<3 {
                let phase = (time * 1.2 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat(i) * 4.5
                let y = cy - CGFloat(phase) * 22.0
                let alpha = sin(phase * .pi)
                layer.fill(Path(ellipseIn: CGRect(x: x - 3.2, y: y - 3.2, width: 6.4, height: 6.4)), with: .color(color.opacity(alpha)))
            }
        }
    }

    private func drawFloatingHearts(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        weight: Double,
        color: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            for i in 0..<3 {
                let phase = (time * 1.1 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat([-24, 0, 24][i]) + CGFloat(sin(time * 4.0 + Double(i)) * 4.0)
                let y = topY - CGFloat(phase) * 26.0
                let alpha = 1.0 - phase
                let heart = Text("♥")
                    .font(.system(size: 13, weight: .bold))
                    .foregroundStyle(color.opacity(alpha))
                layer.draw(heart, at: CGPoint(x: x, y: y))
            }
        }
    }

    private func drawCelebrationSparkles(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        weight: Double,
        cyan: Color,
        gold: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            for i in 0..<6 {
                let phase = (time * 1.5 + Double(i) * 0.16).truncatingRemainder(dividingBy: 1.0)
                let angle = Double(i) * 0.62 - 1.55
                let dist = CGFloat(24.0 + phase * 28.0)
                let sx = cx + CGFloat(sin(angle)) * dist
                let sy = topY - CGFloat(cos(angle)) * dist * 0.72
                let alpha = 1.0 - phase
                let star = Text(i % 2 == 0 ? "✦" : "★")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle((i % 2 == 0 ? gold : cyan).opacity(alpha))
                layer.draw(star, at: CGPoint(x: sx, y: sy))
            }
        }
    }

    private func drawSleepingZzz(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        weight: Double,
        color: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let letters = ["z", "Z", "Z"]
            for i in 0..<3 {
                let phase = (time * 0.42 + Double(i) * 0.33).truncatingRemainder(dividingBy: 1.0)
                let x = cx + CGFloat(phase * 18.0) + CGFloat(sin(time * 2.0 + Double(i)) * 3.0)
                let y = topY - CGFloat(phase * 28.0)
                let alpha = sin(phase * .pi)
                let sz = 10.0 + phase * 5.0
                let txt = Text(letters[i])
                    .font(.system(size: sz, weight: .bold, design: .rounded))
                    .foregroundStyle(color.opacity(alpha))
                layer.draw(txt, at: CGPoint(x: x, y: y))
            }
        }
    }

    private func drawErrorAlert(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        topY: CGFloat,
        time: TimeInterval,
        weight: Double
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let shake = CGFloat(sin(time * 24.0) * 2.0)
            let badge = CGRect(x: cx - 9 + shake, y: topY - 9, width: 18, height: 18)
            layer.fill(Path(ellipseIn: badge), with: .color(Color(red: 0.98, green: 0.44, blue: 0.52)))
            let bang = Text("!")
                .font(.system(size: 13, weight: .heavy, design: .rounded))
                .foregroundStyle(.white)
            layer.draw(bang, at: CGPoint(x: cx + shake, y: topY))
        }
    }

    private func drawListeningPulse(
        in ctx: inout GraphicsContext,
        cx: CGFloat,
        cy: CGFloat,
        time: TimeInterval,
        weight: Double,
        cyan: Color
    ) {
        ctx.drawLayer { layer in
            layer.opacity = weight
            let phase = time.truncatingRemainder(dividingBy: 1.2) / 1.2
            let r = 24.0 + phase * 24.0
            let rect = CGRect(x: cx - r, y: cy - r * 0.6, width: r * 2, height: r * 1.2)
            layer.stroke(Path(ellipseIn: rect), with: .color(cyan.opacity((1.0 - phase) * 0.55)), lineWidth: 1.6)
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
        let panelSize = NSSize(width: 332, height: 286)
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
        p.orderFrontRegardless()
        self.panel = p
    }

    private func setupStatusBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let btn = statusItem.button {
            if let img = NSImage(systemSymbolName: "cat.fill", accessibilityDescription: "AgentPet Cyber Cat") {
                img.isTemplate = true
                btn.image = img
            } else {
                btn.title = "🐱"
            }
            btn.toolTip = "AgentPet Cyber Cat"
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

        let previewSolo = NSMenuItem(title: "单宠全动作演示 (Preview Solo)", action: #selector(previewSoloAction), keyEquivalent: "")
        previewSolo.target = self
        menu.addItem(previewSolo)

        let previewMulti = NSMenuItem(title: "多宠品字型编队演示 (Preview Multi-Pet)", action: #selector(previewMultiAction), keyEquivalent: "")
        previewMulti.target = self
        menu.addItem(previewMulti)

        menu.addItem(.separator())

        let bubbleItem = NSMenuItem(title: "显示状态文案标签 (Show Caption)", action: #selector(toggleBubbleAction), keyEquivalent: "")
        bubbleItem.state = viewModel.showBubble ? .on : .off
        bubbleItem.target = self
        menu.addItem(bubbleItem)

        let badgeItem = NSMenuItem(title: "单宠时也显示身份徽章 (Always Show Badge)", action: #selector(toggleBadgeAction), keyEquivalent: "")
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
