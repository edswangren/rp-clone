// The rest timer as a Live Activity: line 1 "Rest" and the time since the set was logged, line 2 the
// exercise and the time since it started. Colors match the web app (app/src/styles/base.css).

import ActivityKit
import SwiftUI
import WidgetKit

private let accent = Color(red: 0x10 / 255, green: 0xB9 / 255, blue: 0x81 / 255)   // --accent #10b981
private let background = Color(red: 0.086, green: 0.094, blue: 0.11)              // the app's page background

/// Counts up from `start`, stopping at the activity's stale date.
private func elapsed(_ start: Date, _ state: RestActivityAttributes.ContentState) -> Text {
    Text(timerInterval: start...max(start, state.staleDate), countsDown: false)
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
                    Label("Rest", systemImage: "timer").font(.headline).foregroundStyle(accent)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    elapsed(state.restStart, state).font(.title2.weight(.semibold)).monospacedDigit()
                        .multilineTextAlignment(.trailing).foregroundStyle(accent)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Text(state.exercise).lineLimit(1)
                        Spacer()
                        elapsed(state.exerciseStart, state).monospacedDigit().multilineTextAlignment(.trailing)
                            .frame(maxWidth: 90, alignment: .trailing)
                    }
                    .font(.subheadline).foregroundStyle(.secondary)
                }
            } compactLeading: {
                Image(systemName: "timer").foregroundStyle(accent)
            } compactTrailing: {
                elapsed(state.restStart, state).monospacedDigit().multilineTextAlignment(.trailing)
                    .frame(maxWidth: 48).foregroundStyle(accent)
            } minimal: {
                Image(systemName: "timer").foregroundStyle(accent)
            }
        }
    }
}

private struct LockScreenView: View {
    let state: RestActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text("Rest").font(.headline)
                Spacer()
                elapsed(state.restStart, state).font(.system(size: 34, weight: .semibold)).monospacedDigit()
                    .multilineTextAlignment(.trailing).foregroundStyle(accent)
            }
            HStack(alignment: .firstTextBaseline) {
                Text(state.exercise).lineLimit(1)
                Spacer()
                elapsed(state.exerciseStart, state).monospacedDigit().multilineTextAlignment(.trailing)
                    .frame(maxWidth: 110, alignment: .trailing)
            }
            .font(.subheadline).foregroundStyle(.secondary)
        }
        .foregroundStyle(.white)
        .padding(16)
    }
}

#if DEBUG
private let previewState = RestActivityAttributes.ContentState(
    restStart: .now.addingTimeInterval(-75), exercise: "Bench Press (Medium Grip)", exerciseStart: .now.addingTimeInterval(-600))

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

#Preview("Island expanded", as: .dynamicIsland(.expanded), using: RestActivityAttributes()) {
    RestLiveActivity()
} contentStates: {
    previewState
}
#endif
