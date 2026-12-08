// The stopwatch Live Activity's data, compiled into both the app (which starts, updates and ends it) and
// the widget extension (which draws it). Both count-ups (current lap, total) run from their start dates on
// their own, so the app sends nothing per second, only on start, each new lap and reset. Nothing ends it
// automatically: it goes stale (frozen, dimmed) `staleAfter` past the lap start, only so a forgotten
// stopwatch does not run forever, and the app ends stale ones on its next launch.

import ActivityKit
import Foundation

nonisolated struct RestActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date      // when the stopwatch was started
        var lapStart: Date   // when the current lap began
        var lap: Int         // current lap number, 1-based
    }

    /// How long after the lap start a forgotten stopwatch stays live.
    static let staleAfter: TimeInterval = 4 * 60 * 60
}

nonisolated extension RestActivityAttributes.ContentState {
    var staleDate: Date { lapStart.addingTimeInterval(RestActivityAttributes.staleAfter) }
}
