// Native shell for the web app in app/: a full-screen WKWebView over the bundled site (Web/), with the
// app's state stored as JSON files in Documents (visible in Files > On My iPhone > Lift) instead of
// WebView storage. tools/ios-install.sh fills Web/ (site + optional seed.json) before building.

import SwiftUI
import UIKit
import WebKit

@main
struct LiftApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .background(Color(red: 0.086, green: 0.094, blue: 0.11))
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
        content.addUserScript(WKUserScript(source: store.bootstrapScript(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = content
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.086, green: 0.094, blue: 0.11, alpha: 1)
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isInspectable = true
        #if DEBUG
        web.navigationDelegate = store   // E2E hook: see NativeStore.webView(_:didFinish:)
        #endif
        if let index = NativeStore.resource("index", "html") {
            web.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// The page's storage (window.LiftNative): keys map to files in Documents; writes arrive as messages.
final class NativeStore: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    static let files = ["rpclone.state.v1": "lift-data.json", "rpclone.meta.v1": "lift-meta.json"]
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]

    static func resource(_ name: String, _ ext: String) -> URL? {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Web") ?? Bundle.main.url(forResource: name, withExtension: ext)
    }

    func fileURL(_ key: String) -> URL? { Self.files[key].map { documents.appendingPathComponent($0) } }

    /// Current values; on first launch the bundled seed (the imported history) becomes the state.
    func load() -> [String: String] {
        var data: [String: String] = [:]
        for key in Self.files.keys {
            if let url = fileURL(key), let text = try? String(contentsOf: url, encoding: .utf8) { data[key] = text }
        }
        if data["rpclone.state.v1"] == nil, let seed = Self.resource("seed", "json"), let text = try? String(contentsOf: seed, encoding: .utf8) {
            data["rpclone.state.v1"] = text
            write("rpclone.state.v1", text)
        }
        return data
    }

    func write(_ key: String, _ value: String) {
        guard let url = fileURL(key) else { return }
        try? value.write(to: url, atomically: true, encoding: .utf8)
    }

    func bootstrapScript() -> String {
        let json = (try? JSONSerialization.data(withJSONObject: load())).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        return """
        window.LiftNative = {
          data: \(json),
          get: function (k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; },
          set: function (k, v) { this.data[k] = String(v); window.webkit.messageHandlers.lift.postMessage({ op: 'set', key: k, value: String(v) }); },
          exportFile: function (name, text) { window.webkit.messageHandlers.lift.postMessage({ op: 'export', name: name, text: text }); },
          where: 'Files › On My iPhone › Lift › lift-data.json'
        };
        """
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        switch op {
        case "set":
            if let key = body["key"] as? String, let value = body["value"] as? String { write(key, value) }
        case "export":
            guard let name = body["name"] as? String, let text = body["text"] as? String else { return }
            let safe = name.replacingOccurrences(of: "/", with: "-")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
            guard (try? text.write(to: url, atomically: true, encoding: .utf8)) != nil else { return }
            share(url, from: message.webView)
        #if DEBUG
        case "e2e":   // tools/sim.sh: the result of LIFT_E2E_JS, read back from Documents/e2e-out.json
            if let value = body["value"] as? String {
                try? value.write(to: documents.appendingPathComponent("e2e-out.json"), atomically: true, encoding: .utf8)
            }
        #endif
        default:
            break
        }
    }

    #if DEBUG
    /// Debug builds only: run the JS in env LIFT_E2E_JS after the page loads (simctl launch with
    /// SIMCTL_CHILD_LIFT_E2E_JS=...), so tests can drive the real UI and native bridge without tap automation.
    /// tools/sim.sh wraps it and posts the result back as {op: 'e2e'}.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let js = ProcessInfo.processInfo.environment["LIFT_E2E_JS"], !js.isEmpty else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { webView.evaluateJavaScript(js) }
    }
    #endif

    private func share(_ url: URL, from view: UIView?) {
        guard let root = view?.window?.rootViewController else { return }
        var top = root
        while let next = top.presentedViewController { top = next }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        top.present(sheet, animated: true)
    }
}
