// Widget extension: only the rest-timer Live Activity (lock screen + Dynamic Island).

import SwiftUI
import WidgetKit

@main
struct LiftWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestLiveActivity()
    }
}
