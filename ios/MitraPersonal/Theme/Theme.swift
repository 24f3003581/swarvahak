import SwiftUI

enum MitraTheme {
    // Signature calm emerald palette
    static let emerald = Color(red: 0.059, green: 0.616, blue: 0.420)       // #0F9D6B
    static let emeraldBright = Color(red: 0.141, green: 0.773, blue: 0.545) // #24C58B
    static let emeraldDeep = Color(red: 0.043, green: 0.412, blue: 0.286)   // #0B6949
    static let whatsappGreen = Color(red: 0.145, green: 0.827, blue: 0.400) // #25D366
    static let amber = Color(red: 0.910, green: 0.592, blue: 0.118)         // #E8971E
    static let coral = Color(red: 0.886, green: 0.314, blue: 0.302)         // #E2504D
    static let slateBlue = Color(red: 0.200, green: 0.467, blue: 0.824)     // #3377D2

    static let surface = Color(uiColor: .secondarySystemGroupedBackground)
    static let canvas = Color(uiColor: .systemGroupedBackground)
    static let elevated = Color(uiColor: .tertiarySystemGroupedBackground)
    static let hairline = Color(uiColor: .separator).opacity(0.35)

    static let heroGradient = LinearGradient(
        colors: [
            Color(red: 0.039, green: 0.278, blue: 0.204),
            Color(red: 0.059, green: 0.478, blue: 0.333),
            Color(red: 0.047, green: 0.357, blue: 0.267)
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let orbGradient = RadialGradient(
        colors: [
            emeraldBright.opacity(0.95),
            emerald.opacity(0.75),
            emeraldDeep.opacity(0.30),
            Color.clear
        ],
        center: .center,
        startRadius: 8,
        endRadius: 96
    )
}

struct MitraCardModifier: ViewModifier {
    var padding: CGFloat = 16

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        if #available(iOS 26.0, *) {
            content
                .padding(padding)
                .glassEffect(.regular, in: shape)
        } else {
            content
                .padding(padding)
                .background(.ultraThinMaterial, in: shape)
                .overlay(
                    shape.stroke(MitraTheme.hairline, lineWidth: 0.75)
                )
        }
    }
}

struct MitraLiquidGlassPillModifier: ViewModifier {
    var tint: Color = MitraTheme.emerald

    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content
                .glassEffect(.regular.tint(tint.opacity(0.22)).interactive(), in: .capsule)
        } else {
            content
                .background(tint.opacity(0.14), in: Capsule())
        }
    }
}

extension View {
    func mitraCard(padding: CGFloat = 16) -> some View {
        modifier(MitraCardModifier(padding: padding))
    }

    func liquidGlassPill(tint: Color = MitraTheme.emerald) -> some View {
        modifier(MitraLiquidGlassPillModifier(tint: tint))
    }
}

struct StatusPill: View {
    let text: String
    let icon: String?
    let color: Color

    init(_ text: String, icon: String? = nil, color: Color = MitraTheme.emerald) {
        self.text = text
        self.icon = icon
        self.color = color
    }

    var body: some View {
        HStack(spacing: 4) {
            if let icon {
                Image(systemName: icon)
                    .font(.caption2.weight(.semibold))
            }
            Text(text)
                .font(.caption2.weight(.semibold))
                .lineLimit(1)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .foregroundStyle(color)
        .background(color.opacity(0.14))
        .clipShape(Capsule())
    }
}
