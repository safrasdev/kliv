// Adapted from Orca (MIT License, Copyright (c) 2026 Lovecast Inc.); see LICENSE at the repository root.

/// Who may drive this helper. Kliv ships ad-hoc signed (no Apple team), so a team id cannot be the
/// proof. Instead the helper trusts only a peer that, all at once:
///   - holds the one-time token Kliv wrote into a 0700 temp folder (checked by the request loop),
///   - is the very process that launched this helper (its parent, resolved by audit token),
///   - carries a valid, still-sealed code signature with Kliv's identifier, and
///   - lives where this helper lives: the same Kliv.app (packaged) or the same checkout (development).
public enum TrustedKlivApplication {
    /// Kliv's own bundle id, which electron-builder and ad-hoc codesign put in its signature.
    public static let appBundleId = "dev.kliv.app"
    /// `electron .` in a checkout runs the stock Electron binary from node_modules.
    /// npm's Electron is ad-hoc signed as "Electron"; older builds used "com.github.Electron".
    public static let developmentElectronIds: Set<String> = ["Electron", "com.github.Electron"]
    public static let helperBundleName = "Kliv Cursor.app"

    /// Where this helper sits, which decides the one place its caller may live.
    public enum HelperHome: Equatable, Sendable {
        /// <Kliv.app>/Contents/Resources/Kliv Cursor.app: only that Kliv.app may call.
        case packaged(appBundlePath: String)
        /// <checkout>/native/kliv-helper/.build/Kliv Cursor.app: only Electron from that checkout's node_modules.
        case development(checkoutPath: String)
    }

    /// True for Kliv itself (an Electron app whose accessibility tree needs the manual mode).
    public static func isKlivApp(bundleId: String) -> Bool {
        bundleId == appBundleId
    }

    /// The helper's home from its own resolved bundle path, or nil when it was copied anywhere else.
    public static func home(ofHelperBundlePath rawPath: String) -> HelperHome? {
        let path = trimmed(rawPath)
        let packagedSuffix = "/Contents/Resources/" + helperBundleName
        if path.hasSuffix(packagedSuffix) {
            let app = String(path.dropLast(packagedSuffix.count))
            return app.hasSuffix(".app") ? .packaged(appBundlePath: app) : nil
        }
        let developmentSuffix = "/native/kliv-helper/.build/" + helperBundleName
        if path.hasSuffix(developmentSuffix) {
            let checkout = String(path.dropLast(developmentSuffix.count))
            return checkout.isEmpty ? nil : .development(checkoutPath: checkout)
        }
        return nil
    }

    /// Decides trust from a peer's *validated* code signature (SecCodeCheckValidity already passed).
    /// - identifier: the signing identifier (kSecCodeInfoIdentifier); bundle ids and command lines alone
    ///   are spoofable, the sealed signature is not.
    /// - peerPath: where that signed code lives on disk (SecCodeCopyPath, symlinks resolved).
    /// - requiredTeamId: this helper's own team id. Nil for ad-hoc builds; when the helper is signed by
    ///   a team, a packaged peer must carry the same team.
    public static func isTrustedPeer(
        identifier: String?,
        teamId: String?,
        peerPath: String?,
        requiredTeamId: String?,
        home: HelperHome?
    ) -> Bool {
        guard let identifier, let peerPath, let home else {
            return false
        }
        let peer = trimmed(peerPath)
        switch home {
        case let .packaged(appBundlePath):
            guard identifier == appBundleId, peer == appBundlePath else {
                return false
            }
            if let requiredTeamId, !requiredTeamId.isEmpty {
                return teamId == requiredTeamId
            }
            return true
        case let .development(checkoutPath):
            guard identifier == appBundleId || developmentElectronIds.contains(identifier) else {
                return false
            }
            return peer.hasPrefix(checkoutPath + "/node_modules/")
        }
    }

    private static func trimmed(_ path: String) -> String {
        var path = path
        while path.count > 1 && path.hasSuffix("/") {
            path.removeLast()
        }
        return path
    }
}
