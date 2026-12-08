// The rest-timer Live Activity's data, compiled into both the app (which starts, updates and ends it) and
// the widget extension (which draws it). Both timers count up from their start dates on their own, so the
// app sends nothing per second; they stop at `staleAfter` past the rest start.

import ActivityKit
import Foundation

nonisolated struct RestActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var restStart: Date
        var exercise: String
        var exerciseStart: Date
    }

    /// How long a rest timer stays live: after this it is stale (frozen), and the app ends it on its next launch.
    static let staleAfter: TimeInterval = 30 * 60
}

nonisolated extension RestActivityAttributes.ContentState {
    var staleDate: Date { restStart.addingTimeInterval(RestActivityAttributes.staleAfter) }
}
