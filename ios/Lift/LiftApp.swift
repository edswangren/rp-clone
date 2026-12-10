// Native shell for the web app in app/: a full-screen WKWebView over the bundled site (Web/), with the
// app's state stored as JSON files in Documents (visible in Files > On My iPhone > Lift) instead of
// WebView storage. tools/ios-install.sh fills Web/ (site + optional seed.json) before building.
// Also: an optional data folder the user picks (FolderSync.swift) and the lap-stopwatch Live Activity (RestTimer.swift).

import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

@main
struct LiftApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .background(Color(red: 0x13 / 255, green: 0x14 / 255, blue: 0x16 / 255))   // --bg #131416
        }
    }
}

struct WebAppView: UIViewRepresentable {
    func makeCoordinator() -> NativeStore { NativeStore() }

    func makeUIView(context: Context) -> WKWebView {
        let store = context.coordinator
        let config = WKWebViewConfiguration()
        let content = WKUserContentController()
        content.add(store, name: "lift")
        content.addUserScript(store.bootstrap(store.load()))
        config.userContentController = content
        store.userContent = content
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        // the page background (--bg #131416) exactly: a pull-down past the top shows this color above the page
        let pageBackground = UIColor(red: 0x13 / 255.0, green: 0x14 / 255.0, blue: 0x16 / 255.0, alpha: 1)
        web.backgroundColor = pageBackground
        web.underPageBackgroundColor = pageBackground
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isInspectable = true
        web.navigationDelegate = store
        store.webView = web
        if let index = NativeStore.resource("index", "html") {
            web.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// The page's storage (window.LiftNative): keys map to files in Documents; writes arrive as messages.
/// The state key is also kept in the user's data folder, if one is picked (FolderSync).
final class NativeStore: NSObject, WKScriptMessageHandler, WKNavigationDelegate, UIDocumentPickerDelegate {
    static let stateKey = "rpclone.state.v1"
    static let files = [stateKey: "lift-data.json", metaKey: "lift-meta.json"]
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    lazy var folder: FolderSync = {
        let sync = FolderSync(localFile: documents.appendingPathComponent(Self.files[Self.stateKey]!))
        sync.onChange = { [weak self] info in DispatchQueue.main.async { self?.publish(info) } }
        sync.onAdopt = { [weak self] text in DispatchQueue.main.async { self?.adoptFolderCopy(text) } }
        return sync
    }()
    weak var webView: WKWebView?
    weak var userContent: WKUserContentController?
    /// Between adopting the folder's copy and the reloaded page: writes from the old page are dropped.
    var reloading = false

    static let metaKey = "rpclone.meta.v1"

    override init() {
        super.init()
        let center = NotificationCenter.default
        // queue nil: runs on the posting (main) thread before the call returns, as quitting needs
        center.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: nil) { [weak self] _ in
            MainActor.assumeIsolated { self?.quit() }
        }
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { _ in
            MainActor.assumeIsolated { RestTimer.enteredBackground() }
        }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil) { _ in
            MainActor.assumeIsolated { RestTimer.endGrace() }
        }
    }

    /// The user quit the app: the stopwatch stops with it. Reset it in the page's meta store (the next launch
    /// shows it stopped) and end its Live Activity.
    func quit() {
        if let url = fileURL(Self.metaKey), let data = try? Data(contentsOf: url),
           var meta = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], meta["stopwatch"] != nil {
            meta.removeValue(forKey: "stopwatch")
            if let out = try? JSONSerialization.data(withJSONObject: meta) { try? out.write(to: url, options: .atomic) }
        }
        RestTimer.endOnQuit()
    }

    static func resource(_ name: String, _ ext: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Web") ?? Bundle.main.url(forResource: name, withExtension: ext)
    }

    func fileURL(_ key: String) -> URL? { Self.files[key].map { documents.appendingPathComponent($0) } }

    func readFiles() -> [String: String] {
        var data: [String: String] = [:]
        for key in Self.files.keys {
            if let url = fileURL(key), let text = try? String(contentsOf: url, encoding: .utf8) { data[key] = text }
        }
        return data
    }

    /// Current values at launch; on first launch the bundled seed (the imported history) becomes the state.
    /// With a data folder, the newer copy by changedAt wins (FolderSync.launch).
    func load() -> [String: String] {
        var data = readFiles()
        if data[Self.stateKey] == nil, let seed = Self.resource("seed", "json"), let text = try? String(contentsOf: seed, encoding: .utf8) {
            data[Self.stateKey] = text
            writeLocal(Self.stateKey, text)
        }
        if let newer = folder.launch(localText: data[Self.stateKey]) {
            data[Self.stateKey] = newer
            writeLocal(Self.stateKey, newer)
        }
        return data
    }

    /// Local file first (synchronous: the fallback copy), then the data folder in the background.
    func write(_ key: String, _ value: String) {
        writeLocal(key, value)
        if key == Self.stateKey { folder.write(value) }
    }

    func writeLocal(_ key: String, _ value: String) {
        guard let url = fileURL(key) else { return }
        try? value.write(to: url, atomically: true, encoding: .utf8)
    }

    /// The folder's copy won after the page loaded (FolderSync.onAdopt): make it the local copy and reload.
    func adoptFolderCopy(_ text: String) {
        writeLocal(Self.stateKey, text)
        guard let web = webView, let content = userContent else { return }
        reloading = true
        content.removeAllUserScripts()
        content.addUserScript(bootstrap(readFiles()))
        web.reload()
    }

    /// The window.LiftNative bridge, with `data` as the initial values.
    func bootstrap(_ data: [String: String]) -> WKUserScript {
        WKUserScript(source: bootstrapSource(data), injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func bootstrapSource(_ data: [String: String]) -> String {
        let json = (try? JSONSerialization.data(withJSONObject: data)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        return """
        window.LiftNative = {
          data: \(json),
          get: function (k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; },
          set: function (k, v) { this.data[k] = String(v); window.webkit.messageHandlers.lift.postMessage({ op: 'set', key: k, value: String(v) }); },
          exportFile: function (name, text) { window.webkit.messageHandlers.lift.postMessage({ op: 'export', name: name, text: text }); },
          timer: function (t) { window.webkit.messageHandlers.lift.postMessage({ op: 'timer', value: t || null }); },
          pickFolder: function () { window.webkit.messageHandlers.lift.postMessage({ op: 'pickFolder' }); },
          forgetFolder: function () { window.webkit.messageHandlers.lift.postMessage({ op: 'forgetFolder' }); },
          storage: \(FolderSync.json(folder.current)),
          where: 'Files › On My iPhone › Lift › lift-data.json'
        };
        """
    }

    /// Push the data-folder status to the page: LiftNative.storage plus a 'liftstorage' event.
    func publish(_ info: FolderSync.Info) {
        let json = FolderSync.json(info)
        webView?.evaluateJavaScript("""
        if (window.LiftNative) { window.LiftNative.storage = \(json);
          window.dispatchEvent(new CustomEvent('liftstorage', { detail: window.LiftNative.storage })); }
        """)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "set":
            if reloading { return }
            if let key = body["key"] as? String, let value = body["value"] as? String { write(key, value) }
        case "export":
            guard let name = body["name"] as? String, let text = body["text"] as? String else { return }
            let safe = name.replacingOccurrences(of: "/", with: "-")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
            guard (try? text.write(to: url, atomically: true, encoding: .utf8)) != nil else { return }
            share(url, from: message.webView)
        case "timer":
            RestTimer.set(body["value"] as? [String: Any])
        case "pickFolder":
            #if DEBUG
            // Simulator tests: adopt LIFT_TEST_PICK's path instead of showing the picker (it needs a tap).
            if let path = ProcessInfo.processInfo.environment["LIFT_TEST_PICK"], !path.isEmpty {
                folder.adopt(URL(fileURLWithPath: path, isDirectory: true))
                return
            }
            #endif
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            present(picker, from: message.webView)
        case "forgetFolder":
            folder.forget()
        #if DEBUG
        case "e2e":   // tools/sim.js: the result of LIFT_E2E_JS, read back from Documents/e2e-out.json
            if let value = body["value"] as? String {
                try? value.write(to: documents.appendingPathComponent("e2e-out.json"), atomically: true, encoding: .utf8)
            }
        case "e2eActivities":   // tests: the running Live Activities, written to Documents/e2e-activities.json
            let list = RestTimer.debugList()
            try? list.write(to: documents.appendingPathComponent("e2e-activities.json"), atomically: true, encoding: .utf8)
        case "e2eQuit":   // tests: what quitting the app does (willTerminate needs a swipe in the app switcher)
            quit()
        case "e2eOverscroll":   // tests: hold the page pulled down by `y` points, as a finger drag past the top would
            if let y = body["y"] as? Double {
                message.webView?.scrollView.setContentOffset(CGPoint(x: 0, y: -y), animated: false)
            }
        #endif
        default:
            break
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if let url = urls.first { folder.adopt(url) }
    }

    /// After load: re-send the folder status (a change during page load could have been missed) and end stopwatch
    /// timers left over from an earlier run (ActivityKit's list is not ready at the very start). Debug builds
    /// also run the JS in env LIFT_E2E_JS (simctl launch with SIMCTL_CHILD_LIFT_E2E_JS=...), so tests can drive
    /// the real UI and native bridge without tap automation; tools/sim.js wraps it and posts the result back as
    /// {op: 'e2e'}.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reloading = false
        publish(folder.current)
        RestTimer.endStale()
        #if DEBUG
        guard let js = ProcessInfo.processInfo.environment["LIFT_E2E_JS"], !js.isEmpty else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { webView.evaluateJavaScript(js) }
        #endif
    }

    private func share(_ url: URL, from view: UIView?) {
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        present(sheet, from: view)
    }

    private func present(_ controller: UIViewController, from view: UIView?) {
        guard let root = view?.window?.rootViewController else { return }
        var top = root
        while let next = top.presentedViewController { top = next }
        top.present(controller, animated: true)
    }
}
