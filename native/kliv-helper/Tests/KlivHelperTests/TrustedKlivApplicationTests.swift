// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.
import KlivHelperCore
import XCTest

final class TrustedKlivApplicationTests: XCTestCase {
    private let packaged = TrustedKlivApplication.HelperHome.packaged(appBundlePath: "/Applications/Kliv.app")
    private let development = TrustedKlivApplication.HelperHome.development(checkoutPath: "/src/kliv")

    func testFindsItsHome() {
        XCTAssertEqual(
            TrustedKlivApplication.home(ofHelperBundlePath: "/Applications/Kliv.app/Contents/Resources/Kliv Cursor.app/"),
            packaged
        )
        XCTAssertEqual(
            TrustedKlivApplication.home(ofHelperBundlePath: "/src/kliv/native/kliv-helper/.build/Kliv Cursor.app"),
            development
        )
        XCTAssertNil(TrustedKlivApplication.home(ofHelperBundlePath: "/tmp/Kliv Cursor.app"))
        XCTAssertNil(TrustedKlivApplication.home(ofHelperBundlePath: "/opt/Contents/Resources/Kliv Cursor.app"))
    }

    func testPackagedTrustsOnlyItsOwnKlivApp() {
        XCTAssertTrue(trusted("dev.kliv.app", path: "/Applications/Kliv.app", home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app", path: "/Applications/Other.app", home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app.evil", path: "/Applications/Kliv.app", home: packaged))
        XCTAssertFalse(trusted("com.github.Electron", path: "/Applications/Kliv.app", home: packaged))
        XCTAssertFalse(trusted(nil, path: "/Applications/Kliv.app", home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app", path: nil, home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app", path: "/Applications/Kliv.app", home: nil))
    }

    func testDevelopmentTrustsElectronFromTheSameCheckout() {
        let electron = "/src/kliv/node_modules/.pnpm/electron@1.0.0/node_modules/electron/dist/Electron.app"
        XCTAssertTrue(trusted("com.github.Electron", path: electron, home: development))
        XCTAssertTrue(trusted("dev.kliv.app", path: electron, home: development))
        XCTAssertTrue(trusted("Electron", path: electron, home: development))
        XCTAssertFalse(trusted("Electron", path: "/elsewhere/node_modules/electron/dist/Electron.app", home: development))
        XCTAssertFalse(trusted("com.github.Electron", path: "/elsewhere/node_modules/electron/dist/Electron.app", home: development))
        XCTAssertFalse(trusted("com.github.Electron", path: "/src/kliv-other/node_modules/Electron.app", home: development))
        XCTAssertFalse(trusted("node", path: electron, home: development))
    }

    func testTeamSignedHelperDemandsSameTeam() {
        let app = "/Applications/Kliv.app"
        XCTAssertTrue(trusted("dev.kliv.app", team: "ABCDE12345", path: app, required: "ABCDE12345", home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app", team: nil, path: app, required: "ABCDE12345", home: packaged))
        XCTAssertFalse(trusted("dev.kliv.app", team: "OTHER00000", path: app, required: "ABCDE12345", home: packaged))
    }

    private func trusted(
        _ identifier: String?,
        team: String? = nil,
        path: String?,
        required: String? = nil,
        home: TrustedKlivApplication.HelperHome?
    ) -> Bool {
        TrustedKlivApplication.isTrustedPeer(
            identifier: identifier,
            teamId: team,
            peerPath: path,
            requiredTeamId: required,
            home: home
        )
    }
}
