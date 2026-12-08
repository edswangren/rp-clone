// The state file in a folder the user picks (iCloud Drive, Google Drive, ...), kept as one dataset with the
// phone's copy, so the data outlives the app. Free signing has no iCloud container, so this uses the system
// folder picker and a security-scoped bookmark instead (no entitlement needed).
//
// - Documents/lift-data.json stays the synchronous local copy (the fallback, and what `npm run phone` backs up).
// - Writes go to <folder>/lift-data.json on a background serial queue with NSFileCoordinator, coalesced
//   (only the latest pending state is written).
// - Which copy wins is decided by the state's top-level `changedAt` (stamped by the web app on every saved
//   change; missing = oldest). The folder copy wins only when strictly newer; otherwise the phone wins.
//   Nothing is deleted: the losing copy, when it differs, is kept in the folder as
//   lift-data-backup-YYYYMMDD-HHMMSS.json. The same rule applies at launch and when a folder is picked.
// - At launch the folder copy is read (a coordinated read, which makes iCloud download it). If that takes
//   longer than `launchTimeout`, the launch uses the phone's copy and holds folder writes until the read
//   finishes, then applies the rule (reloading the page if the folder copy wins).

import Foundation

nonisolated final class FolderSync: @unchecked Sendable {
    struct Info: Sendable {
        var folder: String?
        var lastSync: Date?
        var error: String?
    }

    static let fileName = "lift-data.json"
    private static let bookmarkKey = "lift.folderBookmark"
    private static let launchTimeout: TimeInterval = 2

    private enum ReadResult {
        case missing
        case file(String)
        case failed(String)
    }

    private enum Outcome {
        case hold                 // undecided (error set): folder writes stay held
        case usePhone             // phone's copy stands; `pending` holds what to write, if anything
        case useFolder(String)    // folder's copy wins; the phone's copy is already backed up in the folder
    }

    /// Called on an arbitrary thread after every change to `info`.
    var onChange: (@Sendable (Info) -> Void)?
    /// Called on an arbitrary thread when the folder's copy wins after the page has loaded (a pick, or a launch
    /// read that finished late): the caller writes it to the local file and reloads the page.
    var onAdopt: (@Sendable (String) -> Void)?
    private let localFile: URL
    private let queue = DispatchQueue(label: "lift.folder-sync")
    private let lock = NSLock()
    // Guarded by `lock`.
    private var folder: URL?
    private var scoped = false              // folder came from startAccessingSecurityScopedResource
    private var info = Info()
    private var pending: String?            // latest state not yet written to the folder
    private var held = false                // folder writes held until the copies are compared
    private var launchText: String?         // the phone's copy the page loaded at launch

    init(localFile: URL) { self.localFile = localFile }

    var current: Info { lock.withLock { info } }

    // MARK: Launch

    /// Resolves the saved folder and compares its copy with the phone's. Returns the folder's text when it wins
    /// (the caller writes it locally and loads it); nil to keep the phone's text. Blocks at most `launchTimeout`.
    func launch(localText: String?) -> String? {
        guard let url = restore() else { return nil }
        lock.withLock { held = true; launchText = localText }
        guard (try? url.checkResourceIsReachable()) == true else {
            change { $0.error = "Folder not reachable; using this phone's copy" }
            return nil
        }
        let handoff = Handoff<ReadResult>()
        let done = DispatchSemaphore(value: 0)
        queue.async {
            let read = self.read(url)
            if handoff.deliver(read) { done.signal() } else { self.resolveLate(read) }
        }
        _ = done.wait(timeout: .now() + Self.launchTimeout)
        guard let read = handoff.take() else {
            change { $0.error = "iCloud file not available yet" }
            return nil
        }
        switch settle(read, in: url, phone: localText, baseline: localText) {
        case .hold: return nil
        case .usePhone: queue.async { self.flush() }; return nil
        case .useFolder(let text): return text
        }
    }

    /// The launch read finished after the timeout (on `queue`). Compare against what the page loaded; the
    /// phone's current copy (with any edits since) is what gets backed up or written.
    private func resolveLate(_ read: ReadResult) {
        guard let url = lock.withLock({ folder }) else { return }
        let launched = lock.withLock { launchText }
        switch settle(read, in: url, phone: localText(), baseline: launched) {
        case .hold: break
        case .usePhone: flush()
        case .useFolder(let text): onAdopt?(text)
        }
    }

    // MARK: Writes

    /// Queue `text` for the folder (latest wins). The caller has already written the local file.
    func write(_ text: String) {
        let go = lock.withLock { () -> Bool in
            pending = text
            return folder != nil && !held
        }
        if go { queue.async { self.flush() } }
    }

    /// On `queue`: write the pending state, if any.
    private func flush() {
        let job = lock.withLock { () -> (String, URL)? in
            guard !held, let folder, let text = pending else { return nil }
            pending = nil
            return (text, folder)
        }
        guard let (text, folder) = job else { return }
        if let error = writeFile(text, to: folder.appendingPathComponent(Self.fileName)) {
            change { $0.error = "Could not save to the folder (\(error)); saved on this phone" }
        } else {
            synced()
        }
    }

    // MARK: Picking and forgetting

    /// Adopt a folder the user picked: remember it, then keep the newer of its lift-data.json and the phone's
    /// copy (the other becomes a backup file in the folder).
    func adopt(_ url: URL) {
        queue.async { self.adoptNow(url) }
    }

    private func adoptNow(_ url: URL) {
        let isScoped = url.startAccessingSecurityScopedResource()
        var bookmarkError: String?
        do {
            UserDefaults.standard.set(try url.bookmarkData(), forKey: Self.bookmarkKey)
        } catch {
            bookmarkError = "Could not remember the folder (\(error.localizedDescription)); pick it again next launch"
        }
        let old = lock.withLock { () -> (URL, Bool)? in
            let old = folder.map { ($0, scoped) }
            folder = url
            scoped = isScoped
            held = true
            pending = nil
            info = Info(folder: Self.display(url), lastSync: nil, error: nil)
            return old
        }
        if let (oldURL, wasScoped) = old, wasScoped, oldURL != url { oldURL.stopAccessingSecurityScopedResource() }
        let phone = localText()
        switch settle(read(url), in: url, phone: phone, baseline: phone) {
        case .hold: break
        case .usePhone: flush()
        case .useFolder(let text): onAdopt?(text)
        }
        if let bookmarkError { change { $0.error = bookmarkError } } else { notify() }
    }

    /// Stop using the folder; the local copy carries on.
    func forget() {
        UserDefaults.standard.removeObject(forKey: Self.bookmarkKey)
        let old = lock.withLock { () -> (URL, Bool)? in
            let old = folder.map { ($0, scoped) }
            folder = nil
            scoped = false
            pending = nil
            held = false
            info = Info()
            return old
        }
        if let (url, wasScoped) = old, wasScoped { url.stopAccessingSecurityScopedResource() }
        notify()
    }

    // MARK: The rule

    /// Compare the folder's copy (`read`) with the phone's: the folder wins only if its changedAt is strictly
    /// newer than `baseline`'s. Backs up the losing copy in the folder when the two differ, and only then
    /// releases folder writes. On any failure nothing is overwritten and writes stay held.
    private func settle(_ read: ReadResult, in folder: URL, phone: String?, baseline: String?) -> Outcome {
        switch read {
        case .failed(let message):
            change { $0.error = "Could not read the folder copy (\(message)); using this phone's copy" }
            return .hold
        case .missing:
            lock.withLock { held = false; pending = phone }
            return .usePhone
        case .file(let text) where text == phone:
            lock.withLock { held = false; pending = nil }
            synced()
            return .usePhone
        case .file(let text) where Self.isNewer(text, than: baseline):
            if let phone, let error = writeFile(phone, to: backupURL(in: folder)) {
                change { $0.error = "Could not back up this phone's copy (\(error)); using it for now" }
                return .hold
            }
            lock.withLock { held = false; pending = nil }
            synced()
            return .useFolder(text)
        case .file:
            if let error = moveAside(in: folder) {
                change { $0.error = "Could not keep the folder's older copy (\(error)); not overwriting it" }
                return .hold
            }
            lock.withLock { held = false; pending = phone }
            return .usePhone
        }
    }

    /// True if `text`'s changedAt is strictly newer than `other`'s (a missing or unreadable stamp is oldest).
    static func isNewer(_ text: String, than other: String?) -> Bool {
        guard let mine = stamp(text) else { return false }
        guard let theirs = other.flatMap(stamp) else { return true }
        return mine > theirs
    }

    static func stamp(_ text: String) -> Date? {
        guard let object = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
              let value = object["changedAt"] as? String else { return nil }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = iso.date(from: value) { return date }
        iso.formatOptions = [.withInternetDateTime]
        return iso.date(from: value)
    }

    // MARK: Files

    private func restore() -> URL? {
        guard let data = UserDefaults.standard.data(forKey: Self.bookmarkKey) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale) else {
            lock.withLock { info = Info(folder: nil, lastSync: nil, error: "Lost access to the data folder: pick it again") }
            return nil
        }
        let isScoped = url.startAccessingSecurityScopedResource()
        if stale, let fresh = try? url.bookmarkData() { UserDefaults.standard.set(fresh, forKey: Self.bookmarkKey) }
        lock.withLock {
            folder = url
            scoped = isScoped
            info = Info(folder: Self.display(url), lastSync: nil, error: nil)
        }
        return url
    }

    private func read(_ folder: URL) -> ReadResult {
        let file = folder.appendingPathComponent(Self.fileName)
        var result = ReadResult.missing
        var coordinationError: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &coordinationError) { url in
            #if DEBUG
            if let delay = ProcessInfo.processInfo.environment["LIFT_TEST_READ_DELAY"].flatMap(Double.init) {
                Thread.sleep(forTimeInterval: delay)
            }
            #endif
            do {
                result = .file(try String(contentsOf: url, encoding: .utf8))
            } catch CocoaError.fileReadNoSuchFile, CocoaError.fileNoSuchFile {
                result = .missing
            } catch {
                result = .failed(error.localizedDescription)
            }
        }
        if let coordinationError { return .failed(coordinationError.localizedDescription) }
        return result
    }

    /// Coordinated write of `text` to `file`. Returns an error message.
    private func writeFile(_ text: String, to file: URL) -> String? {
        var failure: String?
        var coordinationError: NSError?
        NSFileCoordinator().coordinate(writingItemAt: file, options: .forReplacing, error: &coordinationError) { url in
            do { try Data(text.utf8).write(to: url, options: .atomic) } catch { failure = error.localizedDescription }
        }
        return coordinationError?.localizedDescription ?? failure
    }

    /// Rename the folder's lift-data.json to a backup name. Returns an error message.
    private func moveAside(in folder: URL) -> String? {
        let file = folder.appendingPathComponent(Self.fileName)
        let backup = backupURL(in: folder)
        let coordinator = NSFileCoordinator()
        var failure: String?
        var coordinationError: NSError?
        coordinator.coordinate(writingItemAt: file, options: .forMoving, writingItemAt: backup, options: .forReplacing,
                               error: &coordinationError) { from, to in
            do {
                try FileManager.default.moveItem(at: from, to: to)
                coordinator.item(at: from, didMoveTo: to)
            } catch CocoaError.fileNoSuchFile, CocoaError.fileReadNoSuchFile {
                // Nothing to move aside.
            } catch {
                failure = error.localizedDescription
            }
        }
        return coordinationError?.localizedDescription ?? failure
    }

    /// lift-data-backup-YYYYMMDD-HHMMSS.json (with -2, -3, ... if that name is taken).
    private func backupURL(in folder: URL) -> URL {
        let stamp = DateFormatter()
        stamp.locale = Locale(identifier: "en_US_POSIX")
        stamp.dateFormat = "yyyyMMdd-HHmmss"
        let base = "lift-data-backup-\(stamp.string(from: Date()))"
        var url = folder.appendingPathComponent(base + ".json")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(base)-\(n).json")
            n += 1
        }
        return url
    }

    private func localText() -> String? { try? String(contentsOf: localFile, encoding: .utf8) }

    // MARK: Info

    private func synced() { change { $0.lastSync = Date(); $0.error = nil } }

    private func change(_ edit: (inout Info) -> Void) {
        lock.withLock { edit(&info) }
        notify()
    }

    private func notify() { onChange?(current) }

    /// "iCloud Drive › Lift" for iCloud Drive; the folder's name elsewhere.
    static func display(_ url: URL) -> String {
        let parts = url.standardizedFileURL.pathComponents
        if let i = parts.firstIndex(of: "com~apple~CloudDocs") {
            return (["iCloud Drive"] + parts[(i + 1)...]).joined(separator: " › ")
        }
        return (try? url.resourceValues(forKeys: [.localizedNameKey]).localizedName) ?? url.lastPathComponent
    }

    /// The bridge's `LiftNative.storage` object as JSON.
    static func json(_ info: Info) -> String {
        let iso = ISO8601DateFormatter()
        let object: [String: Any] = [
            "folder": info.folder ?? NSNull(),
            "lastSync": info.lastSync.map { iso.string(from: $0) } ?? NSNull(),
            "error": info.error ?? NSNull(),
        ]
        return (try? JSONSerialization.data(withJSONObject: object)).flatMap { String(data: $0, encoding: .utf8) } ?? "null"
    }
}

/// One value passed from a background read to a waiter that may have given up.
private nonisolated final class Handoff<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Value?
    private var abandoned = false

    /// From the producer: false if the waiter already gave up.
    func deliver(_ v: Value) -> Bool {
        lock.withLock {
            if abandoned { return false }
            value = v
            return true
        }
    }

    /// From the waiter: the value if it arrived; otherwise marks the handoff abandoned.
    func take() -> Value? {
        lock.withLock {
            if value == nil { abandoned = true }
            return value
        }
    }
}
