// The lap stopwatch outside the page: LiftNative.timer(t) keeps the screen awake and shows a Live Activity
// (lock screen + Dynamic Island, drawn by ios/LiftWidget) while the stopwatch runs; timer(null) (reset)
// ends both. The page drives it by hand: start, lap, reset. Nothing here starts or ends it on its own.

import ActivityKit
import Foundation
import UIKit

enum RestTimer {
    typealias RestActivity = Activity<RestActivityAttributes>

    /// `t` is the bridge payload: nil (reset), or {start: epoch ms, lapStart: epoch ms, lap: 1-based number}.
    static func set(_ t: [String: Any]?) {
        guard let t, let state = state(t) else {
            UIApplication.shared.isIdleTimerDisabled = false
            let running = RestActivity.activities
            Task { for activity in running { await activity.end(nil, dismissalPolicy: .immediate) } }
            return
        }
        UIApplication.shared.isIdleTimerDisabled = true
        let content = ActivityContent(state: state, staleDate: state.staleDate)
        let running = RestActivity.activities
        if let current = running.first {
            Task {
                await current.update(content)
                for extra in running.dropFirst() { await extra.end(nil, dismissalPolicy: .immediate) }
            }
        } else if ActivityAuthorizationInfo().areActivitiesEnabled {
            do { _ = try RestActivity.request(attributes: RestActivityAttributes(), content: content) }
            catch { NSLog("Lift: could not start the stopwatch Live Activity: \(error)") }
        }
    }

    /// After launch: end activities left over from an earlier run that are past their stale date.
    static func endStale() {
        let now = Date()
        let stale = RestActivity.activities.filter { $0.content.state.staleDate <= now }
        Task { for activity in stale { await activity.end(nil, dismissalPolicy: .immediate) } }
    }

    #if DEBUG
    /// Tests: one line per activity: its state, lap number, start and lap start (epoch seconds).
    static func debugList() -> String {
        RestActivity.activities.map {
            let s = $0.content.state
            return "\($0.activityState) lap=\(s.lap) start=\(s.start.timeIntervalSince1970) lapStart=\(s.lapStart.timeIntervalSince1970)"
        }
        .joined(separator: "\n")
    }
    #endif

    private static func state(_ t: [String: Any]) -> RestActivityAttributes.ContentState? {
        guard let lapStart = (t["lapStart"] as? NSNumber)?.doubleValue else { return nil }
        let start = (t["start"] as? NSNumber)?.doubleValue ?? lapStart
        return .init(start: Date(timeIntervalSince1970: start / 1000),
                     lapStart: Date(timeIntervalSince1970: lapStart / 1000),
                     lap: max(1, (t["lap"] as? NSNumber)?.intValue ?? 1))
    }
}
