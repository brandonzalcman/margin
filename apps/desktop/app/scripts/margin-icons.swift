// Margin: draws every app and menu-bar icon from the D1 "voice to lines" mark (design/README.md, design/assets/Logos),
// for the Mac app and the iPhone app. Run from apps/desktop/app:  swift scripts/margin-icons.swift
import AppKit

func hex(_ v: UInt32) -> NSColor {
    NSColor(srgbRed: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
}
let tileInk = hex(0x0F1115), signal = hex(0xF97316), white = hex(0xFFFFFF), aiLine = hex(0x7D8590), critical = hex(0xF97316)

/// A stroke with round caps, in the 100-unit tile (y down), as the SVGs draw it
struct Stroke { var x1, y1, x2, y2: CGFloat; var color: NSColor }

/// margin-icon-dark: bars at x 22/32/42, lines from x 54
let full: [Stroke] = [
    .init(x1: 22, y1: 43, x2: 22, y2: 57, color: signal), .init(x1: 32, y1: 36, x2: 32, y2: 64, color: signal), .init(x1: 42, y1: 43, x2: 42, y2: 57, color: signal),
    .init(x1: 54, y1: 36, x2: 78, y2: 36, color: white), .init(x1: 54, y1: 50, x2: 74, y2: 50, color: white), .init(x1: 54, y1: 64, x2: 68, y2: 64, color: aiLine),
]
/// margin-icon-small: 29 px and below, stroke 9, two lines
let small: [Stroke] = [
    .init(x1: 20, y1: 42, x2: 20, y2: 58, color: signal), .init(x1: 32, y1: 32, x2: 32, y2: 68, color: signal), .init(x1: 44, y1: 42, x2: 44, y2: 58, color: signal),
    .init(x1: 58, y1: 38, x2: 80, y2: 38, color: white), .init(x1: 58, y1: 62, x2: 74, y2: 62, color: aiLine),
]
/// margin-glyph-mono: no tile, one ink, stroke 11 (menu bar, Lock Screen)
let glyph: [Stroke] = [
    .init(x1: 14, y1: 42, x2: 14, y2: 58, color: tileInk), .init(x1: 28, y1: 28, x2: 28, y2: 72, color: tileInk), .init(x1: 42, y1: 42, x2: 42, y2: 58, color: tileInk),
    .init(x1: 58, y1: 36, x2: 86, y2: 36, color: tileInk), .init(x1: 58, y1: 64, x2: 78, y2: 64, color: tileInk),
]

func draw(_ strokes: [Stroke], width: CGFloat, in r: CGRect, color: NSColor? = nil) {
    let s = r.width / 100
    for st in strokes {
        let p = NSBezierPath()
        p.move(to: CGPoint(x: r.minX + st.x1 * s, y: r.maxY - st.y1 * s))
        p.line(to: CGPoint(x: r.minX + st.x2 * s, y: r.maxY - st.y2 * s))
        p.lineWidth = width * s
        p.lineCapStyle = .round
        (color ?? st.color).setStroke()
        p.stroke()
    }
}

func png(_ w: Int, _ h: Int, _ body: (CGRect) -> Void) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    body(CGRect(x: 0, y: 0, width: w, height: h))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

func write(_ path: String, _ data: Data) {
    try! FileManager.default.createDirectory(atPath: (path as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
    try! data.write(to: URL(fileURLWithPath: path))
    print("wrote", path)
}

/// The app tile (margin-icon-dark). `inset`: the Mac's icon grid leaves a margin round the tile; iOS fills the square.
func tile(_ size: Int, inset: Bool) -> Data {
    png(size, size) { r in
        let t = inset ? r.insetBy(dx: r.width * 0.098, dy: r.width * 0.098) : r
        tileInk.setFill()
        NSBezierPath(roundedRect: t, xRadius: t.width * 0.224, yRadius: t.width * 0.224).fill()
        if size <= 32 { draw(small, width: 9, in: t) } else { draw(full, width: 6, in: t) }
    }
}

/// Menu-bar glyph: a template image on the Mac (only alpha counts); white on dark elsewhere
func tray(_ w: Int, _ h: Int, color: NSColor, recording: Bool) -> Data {
    png(w, h) { r in
        let side = min(r.width, r.height)
        let box = CGRect(x: (r.width - side) / 2, y: (r.height - side) / 2, width: side, height: side)
        draw(glyph, width: 11, in: box, color: color)
        if recording {
            let d = side * 0.42, dot = CGRect(x: box.maxX - d, y: box.minY, width: d, height: d)
            NSGraphicsContext.current?.compositingOperation = .clear
            NSBezierPath(ovalIn: dot.insetBy(dx: -side * 0.08, dy: -side * 0.08)).fill()
            NSGraphicsContext.current?.compositingOperation = .sourceOver
            critical.setFill()
            NSBezierPath(ovalIn: dot).fill()
        }
    }
}

let fm = FileManager.default
// Mac app
write("build/icon.png", tile(1024, inset: true))
for s in [16, 24, 32, 48, 64, 128, 256, 512, 1024] { write("build/icons/\(s)x\(s).png", tile(s, inset: true)) }
let set = NSTemporaryDirectory() + "margin.iconset"
try? fm.removeItem(atPath: set)
try! fm.createDirectory(atPath: set, withIntermediateDirectories: true)
for s in [16, 32, 128, 256, 512] {
    write("\(set)/icon_\(s)x\(s).png", tile(s, inset: true))
    write("\(set)/icon_\(s)x\(s)@2x.png", tile(s * 2, inset: true))
}
let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", set, "-o", "build/icon.icns"]
try! iconutil.run(); iconutil.waitUntilExit()
print("wrote build/icon.icns", iconutil.terminationStatus == 0 ? "" : "(iconutil failed)")
for (name, w, h, recording) in [("tray", 22, 22, false), ("tray-titled", 23, 22, false), ("tray-color", 16, 16, false), ("tray-recording", 16, 16, true)] {
    write("resources/\(name).png", tray(w, h, color: tileInk, recording: recording))
    write("resources/\(name)@2x.png", tray(w * 2, h * 2, color: tileInk, recording: recording))
    if name != "tray" && name != "tray-titled" {
        write("resources/\(name)-dark.png", tray(w, h, color: white, recording: recording))
        write("resources/\(name)-dark@2x.png", tray(w * 2, h * 2, color: white, recording: recording))
    }
}
for file in ["favicon.png", "favicon-dark.png"] { write("src/renderer/public/\(file)", tile(64, inset: false)) }

// iPhone app: one 1024 icon (Xcode makes the rest)
let ios = "../../ios/Margin/Assets.xcassets"
write("\(ios)/AppIcon.appiconset/AppIcon.png", tile(1024, inset: false))
write("\(ios)/AppIcon.appiconset/Contents.json", Data("""
{"images":[{"filename":"AppIcon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}
""".utf8))
write("\(ios)/Contents.json", Data(#"{"info":{"author":"xcode","version":1}}"#.utf8))
