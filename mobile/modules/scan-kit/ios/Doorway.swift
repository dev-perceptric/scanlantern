import CoreSpotlight
import ExpoModulesCore
import UIKit

/// Keeps what someone asked for outside the app, until the app is ready to do it. Shortcuts, Siri, the widget, iPhone search and other apps all come in here.
public enum Doorway {
  private static let lock = NSLock()
  private static var waiting: [String] = []
  static let opened = Notification.Name("ScanKitDoorOpened")

  /// "camera", "photos", "codes", "scan:" with an id, or the address of a file.
  public static func open(_ door: String) {
    lock.withLock { waiting.append(door) }
    NotificationCenter.default.post(name: opened, object: nil)
  }

  static func take() -> [String] {
    lock.withLock {
      defer { waiting = [] }
      return waiting
    }
  }
}

public final class DoorwaySubscriber: ExpoAppDelegateSubscriber {
  public func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    if url.isFileURL {
      Doorway.open(url.absoluteString)
      return true
    }
    guard url.scheme == "scanlantern", url.host == "do" else { return false }
    Doorway.open(url.lastPathComponent)
    return true
  }

  public func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    Doorway.open(shortcutItem.type)
    completionHandler(true)
  }

  public func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([any UIUserActivityRestoring]?) -> Void) -> Bool {
    guard userActivity.activityType == CSSearchableItemActionType, let id = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return false }
    Doorway.open("scan:\(id)")
    return true
  }
}
