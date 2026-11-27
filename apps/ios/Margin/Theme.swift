import SwiftUI
import UIKit

// Margin's design system (design/README.md, design/tokens.css), in SwiftUI.
// The one rule: your words are `ink`, the AI's are `inkAI`; metadata is `inkMuted`. Orange (`signal`) means live
// audio and nothing else. Manrope for titles and headings, the system font for the rest. Flat, with `line` hairlines;
// one shadow, for things that float.

extension Color {
    private static func token(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }

    /// the canvas
    static let surface = token(0xFFFFFF, 0x0F1115)
    /// cards, sheets, the transcript panel
    static let surfaceRaised = token(0xF4F5F7, 0x181B21)
    /// a pressed row or a field, a step past raised
    static let wash = token(0xECEEF1, 0x20242B)
    /// hairlines and control borders
    static let line = token(0xE3E5E8, 0x2A2E36)

    /// your words
    static let ink = token(0x0F1115, 0xF2F3F5)
    /// the AI's words, and only those
    static let inkAI = token(0x6B7280, 0x9AA1AC)
    /// metadata: timestamps, attendees, captions
    static let inkMuted = token(0x5F6670, 0xB4BAC4)

    static let brandInk = token(0x0F1115, 0x23272F)
    static let onBrand = Color.white

    /// live audio: a fill only
    static let signal = token(0xF97316, 0xFB8A3C)
    /// text and icons on a signal fill
    static let onSignal = Color(UIColor(hex: 0x0F1115))
    /// orange text on a ground (a Recording label, a live timer)
    static let signalText = token(0xC2410C, 0xFB923C)
    static let signalSoft = token(0xFFF1E6, 0x3A2213)

    /// done, synced, merged
    static let positive = token(0x15803D, 0x4ADE80)
    /// errors and destructive actions
    static let critical = token(0xB91C1C, 0xF87171)

    /// action types are told apart by their word, not colour: one quiet tone for all
    static func actionType(_ type: String) -> Color { .inkMuted }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

// MARK: type

extension UIFont {
    /// Manrope at a point on its weight axis (it's a variable font: 800 ExtraBold, 700 Bold), scaled for Dynamic Type
    static func manrope(_ size: CGFloat, weight: Int, style: UIFont.TextStyle) -> UIFont {
        let wght = 0x77676874 // 'wght'
        let base = UIFontDescriptor(fontAttributes: [.family: "Manrope",
            UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String): [wght: weight]])
        return UIFontMetrics(forTextStyle: style).scaledFont(for: UIFont(descriptor: base, size: size))
    }
}

extension Font {
    /// title-1: a note's title (Manrope ExtraBold 34, Large Title for Dynamic Type)
    static let noteTitle = Font(UIFont.manrope(34, weight: 800, style: .largeTitle))
    /// title-2: section headings and screen titles (Manrope Bold 22)
    static let title2 = Font(UIFont.manrope(22, weight: 700, style: .title2))
    /// a smaller Manrope heading inside notes
    static let title3 = Font(UIFont.manrope(18, weight: 700, style: .title3))
    /// note: 17/26, iOS Body
    static let noteBody = Font.body
    /// UI copy and list rows
    static let uiBody = Font.subheadline
    /// buttons and emphasised row titles
    static let callout = Font.subheadline.weight(.semibold)
    /// metadata, in inkMuted
    static let meta = Font.footnote.weight(.medium)
    /// status chips and section eyebrows (uppercase allowed)
    static let label = Font.caption.weight(.semibold)
    static let sectionHeader = Font.caption.weight(.semibold)
    /// transcript timestamps and the live timer
    static let timestamp = Font.caption.monospacedDigit().weight(.medium)
}

/// note body line spacing: 17 on 26
let noteLineSpacing: CGFloat = 5

// MARK: components

/// Button: primary (ink fill) for the one thing a screen is for, secondary (outline) for the rest, record (signal
/// fill, leading dot) only to start recording. 44 tall, radius-md.
struct MarginButtonStyle: ButtonStyle {
    enum Kind { case primary, secondary, record }
    var kind: Kind = .secondary
    var compact = false

    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 8) {
            if kind == .record { Circle().fill(Color.onSignal).frame(width: 10, height: 10) }
            configuration.label
        }
        .font(.callout)
        .foregroundStyle(kind == .primary ? Color.surface : kind == .record ? Color.onSignal : Color.ink)
        .padding(.horizontal, compact ? 12 : 16)
        .frame(minHeight: compact ? 34 : 44)
        .background(kind == .primary ? Color.ink : kind == .record ? Color.signal : Color.surface, in: .rect(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(kind == .secondary ? Color.line : .clear, lineWidth: 1))
        .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

extension ButtonStyle where Self == MarginButtonStyle {
    static var primary: MarginButtonStyle { .init(kind: .primary) }
    static var secondary: MarginButtonStyle { .init(kind: .secondary) }
    static var record: MarginButtonStyle { .init(kind: .record) }
    static func margin(_ kind: MarginButtonStyle.Kind, compact: Bool = false) -> MarginButtonStyle { .init(kind: kind, compact: compact) }
}

/// A status chip: uppercase label, radius-sm, a hairline border. `tint` colours the word and border (ink for In PR,
/// positive for Done, signalText for live); `filled` is a quiet tinted ground.
struct Chip: View {
    let text: String
    var symbol: String? = nil
    var tint: Color = .inkMuted
    var filled = false

    var body: some View {
        HStack(spacing: 4) {
            if let symbol { Image(systemName: symbol).imageScale(.small) }
            Text(text.uppercased()).tracking(0.24)
        }
        .font(.label)
        .foregroundStyle(tint)
        .padding(.horizontal, 8).padding(.vertical, 3)
        .background(filled ? tint.opacity(0.1) : .clear, in: .rect(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(tint == .inkMuted ? Color.line : tint, lineWidth: 1))
    }
}

/// A card: surface-raised, radius-lg, flat
struct Card: ViewModifier {
    var padding: CGFloat = 16
    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surfaceRaised, in: .rect(cornerRadius: 16))
    }
}

extension View {
    func card(padding: CGFloat = 16) -> some View { modifier(Card(padding: padding)) }
    /// the canvas behind a screen
    func paperBackground() -> some View { background(Color.surface.ignoresSafeArea()).scrollContentBackground(.hidden) }
    /// the one shadow, for things that float
    func sheetShadow() -> some View { shadow(color: .black.opacity(0.12), radius: 12, y: 8) }
}

/// A section eyebrow (label style; uppercase allowed here)
struct SectionLabel: View {
    let text: String
    var body: some View {
        Text(text.uppercased()).font(.sectionHeader).tracking(0.24).foregroundStyle(Color.inkMuted)
    }
}

/// RecordingPill: the mark's three bars, animated while listening, a state word and a mono timer
struct RecordingPill: View {
    let paused: Bool
    let seconds: TimeInterval
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase = false

    var body: some View {
        HStack(spacing: 8) {
            HStack(alignment: .center, spacing: 3) {
                ForEach(0..<3) { i in
                    Capsule().fill(paused ? Color.inkMuted : Color.signal)
                        .frame(width: 3, height: i == 1 ? 16 : 8)
                        .scaleEffect(y: !paused && !reduceMotion && phase ? (i == 1 ? 0.45 : 1.6) : 1)
                        .animation(paused || reduceMotion ? nil : .easeInOut(duration: 0.45).repeatForever().delay(Double(i) * 0.15), value: phase)
                }
            }
            .frame(height: 16)
            Text(paused ? "Paused" : "Recording")
            Text(Duration.seconds(seconds).formatted(.time(pattern: seconds >= 3600 ? .hourMinuteSecond : .minuteSecond)))
                .font(.system(.subheadline, design: .monospaced).weight(.medium)).monospacedDigit()
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(paused ? Color.inkMuted : Color.signalText)
        .padding(.horizontal, 12).frame(height: 36)
        .background(paused ? Color.surfaceRaised : Color.signalSoft, in: .capsule)
        .onAppear { phase = true }
        .accessibilityElement(children: .combine)
    }
}

/// A round control on the recording screen: pause (outline) and stop (signal, it ends the listening)
struct RoundButton: View {
    let symbol: String
    let label: String
    var size: CGFloat = 64
    var tint: Color = .ink
    var filled = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: size * 0.32, weight: .semibold))
                .foregroundStyle(filled ? Color.onSignal : tint)
                .frame(width: size, height: size)
                .background(filled ? tint : Color.surface, in: .circle)
                .overlay(Circle().strokeBorder(filled ? .clear : Color.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// Live level as soft bars in signal, newest on the right
struct LevelBars: View {
    let level: Float
    let active: Bool
    @State private var history: [CGFloat] = Array(repeating: 0.04, count: 36)

    var body: some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach(history.indices, id: \.self) { i in
                Capsule()
                    .fill(active ? Color.signal.opacity(0.3 + 0.7 * Double(i) / Double(history.count)) : Color.line)
                    .frame(width: 3, height: max(4, history[i] * 56))
            }
        }
        .frame(height: 56)
        .animation(.easeOut(duration: 0.12), value: history)
        .onChange(of: level) { _, new in
            history.removeFirst()
            history.append(active ? min(1, CGFloat(sqrt(max(0, new))) * 1.6) : 0.04)
        }
    }
}

/// The mark (D1): three signal bars becoming lines, the last the AI's
struct MarginMark: View {
    var size: CGFloat = 28
    var body: some View {
        Canvas { ctx, sz in
            let s = sz.width / 100
            func stroke(_ pts: [(CGFloat, CGFloat, CGFloat, CGFloat)], _ color: Color) {
                var p = Path()
                for (x1, y1, x2, y2) in pts { p.move(to: CGPoint(x: x1 * s, y: y1 * s)); p.addLine(to: CGPoint(x: x2 * s, y: y2 * s)) }
                ctx.stroke(p, with: .color(color), style: StrokeStyle(lineWidth: 6 * s, lineCap: .round))
            }
            stroke([(22, 43, 22, 57), (32, 36, 32, 64), (42, 43, 42, 57)], .signal)
            stroke([(54, 36, 78, 36), (54, 50, 74, 50)], .ink)
            stroke([(54, 64, 68, 64)], .inkAI)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
