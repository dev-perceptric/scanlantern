// A button for the Home Screen and the Lock Screen that opens the camera. It shows nothing about the scans.
import SwiftUI
import WidgetKit

private struct Moment: TimelineEntry {
  let date: Date
}

private struct Moments: TimelineProvider {
  func placeholder(in context: Context) -> Moment { Moment(date: .now) }
  func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) { completion(Moment(date: .now)) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) { completion(Timeline(entries: [Moment(date: .now)], policy: .never)) }
}

private struct ScanButton: View {
  @Environment(\.widgetFamily) private var family
  private let green = Color(red: 0x0c / 255, green: 0x82 / 255, blue: 0x66 / 255)

  var body: some View {
    content.widgetURL(URL(string: "scanlantern://do/camera"))
  }

  @ViewBuilder private var content: some View {
    if family == .accessoryCircular {
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "camera.viewfinder").font(.title2)
      }
      .accessibilityElement()
      .accessibilityLabel("Scan a document")
      .background(for: .clear)
    } else {
      VStack(alignment: .leading) {
        Image(systemName: "camera.viewfinder").font(.system(size: 34, weight: .medium))
        Spacer()
        Text("Scan a document").font(.headline)
      }
      .foregroundStyle(.white)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      .background(for: green)
    }
  }
}

private extension View {
  /// iOS 17 wants to know which part is the background. Before that, the view draws it and keeps its own distance from the edge.
  @ViewBuilder func background(for color: Color) -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(color, for: .widget)
    } else {
      padding(color == .clear ? 0 : 16).background(color)
    }
  }
}

@main
struct ScanWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "scan", provider: Moments()) { _ in ScanButton() }
      .configurationDisplayName("Scan")
      .description("Opens the camera in ScanLantern.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
  }
}
