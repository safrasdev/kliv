// swift-tools-version: 6.0
// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.

import PackageDescription

let package = Package(
    name: "KlivHelper",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "KlivHelperCore",
            targets: ["KlivHelperCore"]
        ),
        .executable(
            name: "kliv-helper",
            targets: ["KlivHelper"]
        )
    ],
    targets: [
        .target(
            name: "KlivHelperCore",
            path: "Sources/KlivHelperCore"
        ),
        .executableTarget(
            name: "KlivHelper",
            dependencies: ["KlivHelperCore"],
            path: "Sources/KlivHelper"
        ),
        .testTarget(
            name: "KlivHelperTests",
            dependencies: ["KlivHelperCore"],
            path: "Tests/KlivHelperTests"
        )
    ]
)
