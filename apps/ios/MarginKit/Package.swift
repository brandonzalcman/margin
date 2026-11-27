// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "MarginKit",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [.library(name: "MarginKit", targets: ["MarginKit"])],
    targets: [
        .target(name: "MarginKit"),
        .testTarget(name: "MarginKitTests", dependencies: ["MarginKit"]),
    ]
)
