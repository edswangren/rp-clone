// Widget extension: only the lap-stopwatch Live Activity (lock screen + Dynamic Island).

import SwiftUI
import WidgetKit

@main
struct LiftWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestLiveActivity()
    }
}
