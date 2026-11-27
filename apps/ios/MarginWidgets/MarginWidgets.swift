import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct MarginWidgets: WidgetBundle {
    var body: some Widget {
        RecordingLiveActivity()
        RecordControl()
    }
}

/// Control Center, the Lock Screen and the Action Button: start a recording in one press.
struct RecordControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "app.margin.Margin.record") {
            ControlWidgetButton(action: StartRecordingIntent()) {
                Label("Record in Margin", systemImage: "record.circle")
            }
        }
        .displayName("Record in Margin")
        .description("Starts recording a conversation.")
    }
}

struct RecordingLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RecordingAttributes.self) { context in
            HStack(spacing: 14) {
                Image(systemName: context.attributes.symbol)
                    .font(.title2).foregroundStyle(Color.signal)
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.attributes.title).font(.headline)
                    Elapsed(state: context.state).font(.title2.monospacedDigit())
                }
                Spacer()
                Controls(state: context.state)
            }
            .padding()
            .activityBackgroundTint(Color(red: 0.06, green: 0.067, blue: 0.082))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.attributes.title, systemImage: context.attributes.symbol).foregroundStyle(Color.signal)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Elapsed(state: context.state).monospacedDigit()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Controls(state: context.state)
                }
            } compactLeading: {
                Image(systemName: context.state.pausedSeconds == nil ? "record.circle" : "pause.circle").foregroundStyle(Color.signal)
            } compactTrailing: {
                Elapsed(state: context.state).monospacedDigit().frame(maxWidth: 52)
            } minimal: {
                Image(systemName: "record.circle").foregroundStyle(Color.signal)
            }
        }
    }
}

private struct Elapsed: View {
    let state: RecordingAttributes.ContentState
    var body: some View {
        if let paused = state.pausedSeconds {
            Text(Duration.seconds(paused).formatted(.time(pattern: .minuteSecond)))
        } else {
            Text(timerInterval: state.countingFrom...Date.distantFuture, countsDown: false)
        }
    }
}

private struct Controls: View {
    let state: RecordingAttributes.ContentState
    var body: some View {
        HStack(spacing: 10) {
            if state.pausedSeconds == nil {
                Button(intent: PauseRecordingIntent()) { Image(systemName: "pause.fill") }
            } else {
                Button(intent: ResumeRecordingIntent()) { Image(systemName: "play.fill") }
            }
            Button(intent: StopRecordingIntent()) { Image(systemName: "stop.fill") }
                .tint(Color.signal)
        }
        .buttonStyle(.borderedProminent)
    }
}

extension Color {
    /// design system: signal, live audio
    static let signal = Color(red: 0.976, green: 0.451, blue: 0.086)
}
