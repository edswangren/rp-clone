// The lap stopwatch as a Live Activity: "LAP n" above the big time since the lap began, then "Total" and the
// time since the stopwatch started, both to the hundredth (the compact island: whole seconds). Colors match
// the web app (app/src/styles/base.css).

import ActivityKit
import SwiftUI
import WidgetKit

private let accent = Color(red: 0x10 / 255, green: 0xB9 / 255, blue: 0x81 / 255)   // --accent #10b981
private let background = Color(red: 0x13 / 255, green: 0x14 / 255, blue: 0x16 / 255)   // --bg #131416, the app's page background
private let dim = Color.white.opacity(0.55)

/// Counts up from `start`, stopping at the activity's stale date.
private func elapsed(_ start: Date, _ state: RestActivityAttributes.ContentState) -> Text {
    Text(timerInterval: start...max(start, state.staleDate), countsDown: false)
}

/// Counts up from `start` to the hundredth of a second, like the app's drawer ("01:23.45"). The system
/// redraws it on its own; for the lock screen and the expanded island (the compact island has no room).
private func precise(_ start: Date) -> Text {
    Text(.currentDate, format: .stopwatch(startingAt: start))
}

private func lapLabel(_ state: RestActivityAttributes.ContentState) -> Text {
    Text("LAP \(state.lap)")
}

struct RestLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestActivityAttributes.self) { context in
            LockScreenView(state: context.state)
                .activityBackgroundTint(background)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let state = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        lapLabel(state).font(.caption.weight(.semibold)).foregroundStyle(dim)
                        precise(state.lapStart).font(.title2.weight(.semibold)).monospacedDigit()
                            .foregroundStyle(accent)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Image(systemName: "stopwatch").font(.title3).foregroundStyle(accent)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 6) {
                        Text("Total")
                        precise(state.start).monospacedDigit()
                        Spacer(minLength: 0)
                    }
                    .font(.subheadline).foregroundStyle(dim)
                    .padding(.leading, 4)
                }
            } compactLeading: {
                Image(systemName: "stopwatch").foregroundStyle(accent)
            } compactTrailing: {
                elapsed(state.lapStart, state).monospacedDigit().multilineTextAlignment(.trailing)
                    .frame(maxWidth: 48).foregroundStyle(accent)
            } minimal: {
                elapsed(state.lapStart, state).font(.system(size: 11, weight: .semibold)).monospacedDigit()
                    .multilineTextAlignment(.center).frame(maxWidth: 36).foregroundStyle(accent)
            }
        }
    }
}

private struct LockScreenView: View {
    let state: RestActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            lapLabel(state).font(.caption.weight(.semibold)).foregroundStyle(dim)
            precise(state.lapStart).font(.system(size: 34, weight: .semibold)).monospacedDigit()
                .foregroundStyle(accent)
            HStack(spacing: 6) {
                Text("Total")
                precise(state.start).monospacedDigit()
                Spacer(minLength: 0)
            }
            .font(.subheadline).foregroundStyle(dim)
            .padding(.top, 4)
        }
        .foregroundStyle(.white)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

#if DEBUG
private let previewState = RestActivityAttributes.ContentState(
    start: .now.addingTimeInterval(-1500), lapStart: .now.addingTimeInterval(-75), lap: 3)

#Preview("Lock screen", as: .content, using: RestActivityAttributes()) {
    RestLiveActivity()
} contentStates: {
    previewState
}

#Preview("Island compact", as: .dynamicIsland(.compact), using: RestActivityAttributes()) {
    RestLiveActivity()
} contentStates: {
    previewState
}

#Preview("Island minimal", as: .dynamicIsland(.minimal), using: RestActivityAttributes()) {
    RestLiveActivity()
} contentStates: {
    previewState
}

#Preview("Island expanded", as: .dynamicIsland(.expanded), using: RestActivityAttributes()) {
    RestLiveActivity()
} contentStates: {
    previewState
}
#endif
