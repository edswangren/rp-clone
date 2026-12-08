// The rest timer outside the page: LiftNative.timer(t) keeps the screen awake and shows a Live Activity
// (lock screen + Dynamic Island, drawn by ios/LiftWidget) while a rest is running; timer(null) ends both.

import ActivityKit
import Foundation
import UIKit

enum RestTimer {
    typealias RestActivity = Activity<RestActivityAttributes>

    /// `t` is the bridge payload: nil, or {restStart: epoch ms, exercise, exerciseStart: epoch ms}.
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
            catch { NSLog("Lift: could not start the rest Live Activity: \(error)") }
        }
    }

    /// After launch: end activities left over from an earlier run whose rest is past its stale date.
    static func endStale() {
        let now = Date()
        let stale = RestActivity.activities.filter { $0.content.state.staleDate <= now }
        Task { for activity in stale { await activity.end(nil, dismissalPolicy: .immediate) } }
    }

    #if DEBUG
    /// Tests: one line per activity: its state, exercise and rest start.
    static func debugList() -> String {
        RestActivity.activities.map { "\($0.activityState) \($0.content.state.exercise) \($0.content.state.restStart.timeIntervalSince1970)" }
            .joined(separator: "\n")
    }
    #endif

    private static func state(_ t: [String: Any]) -> RestActivityAttributes.ContentState? {
        guard let rest = (t["restStart"] as? NSNumber)?.doubleValue else { return nil }
        let exerciseStart = (t["exerciseStart"] as? NSNumber)?.doubleValue ?? rest
        return .init(restStart: Date(timeIntervalSince1970: rest / 1000),
                     exercise: t["exercise"] as? String ?? "",
                     exerciseStart: Date(timeIntervalSince1970: exerciseStart / 1000))
    }
}
