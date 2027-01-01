import Foundation

/// The app's folder in the person's own iCloud. It sits outside "Documents", so the Files app doesn't show it.
struct CloudFolder {
  static let container = "iCloud.com.scanlantern.app"
  let url: URL

  /// Nil without an iCloud account, or with iCloud Drive turned off. Apple says to call this off the main thread, since the first call can be slow.
  static func open() throws -> CloudFolder? {
    guard let root = FileManager.default.url(forUbiquityContainerIdentifier: container) else { return nil }
    return try CloudFolder(url: root.appendingPathComponent("scans", isDirectory: true))
  }

  init(url: URL) throws {
    try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    self.url = url
  }

  /// Older iOS versions show a file that isn't downloaded yet as ".name.icloud".
  static func realName(_ name: String) -> String {
    name.hasPrefix(".") && name.hasSuffix(".icloud") ? String(name.dropFirst().dropLast(".icloud".count)) : name
  }

  func list() throws -> [String] {
    try FileManager.default.contentsOfDirectory(atPath: url.path).map(Self.realName)
  }

  func read(_ name: String) throws -> Data {
    let file = try arrived(name)
    var result = Result<Data, Error>.failure(ScanKitError("iCloud didn't open the file."))
    try coordinate { NSFileCoordinator().coordinate(readingItemAt: file, error: $0) { place in result = Result { try Data(contentsOf: place) } } }
    return try result.get()
  }

  func write(_ data: Data, to name: String) throws {
    var result = Result<Void, Error>.failure(ScanKitError("iCloud didn't save the file."))
    try coordinate { NSFileCoordinator().coordinate(writingItemAt: url.appendingPathComponent(name), options: .forReplacing, error: $0) { place in result = Result { try data.write(to: place, options: .atomic) } } }
    try result.get()
  }

  func remove(_ names: [String]) throws {
    for name in names {
      var result = Result<Void, Error>.success(())
      try coordinate {
        NSFileCoordinator().coordinate(writingItemAt: url.appendingPathComponent(name), options: .forDeleting, error: $0) { place in
          result = Result { try FileManager.default.removeItem(at: place) }
        }
      }
      // Another phone may have removed it first.
      if case .failure(let error as CocoaError) = result, error.code == .fileNoSuchFile { continue }
      try result.get()
    }
  }

  /// The file's place once it's on this phone. Otherwise asks iCloud for it and throws, so nobody waits on a slow connection.
  private func arrived(_ name: String) throws -> URL {
    let file = url.appendingPathComponent(name)
    let state = try? file.resourceValues(forKeys: [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey])
    let inCloudOnly = state?.isUbiquitousItem == true && state?.ubiquitousItemDownloadingStatus == .notDownloaded
    if !inCloudOnly && FileManager.default.fileExists(atPath: file.path) { return file }
    try? FileManager.default.startDownloadingUbiquitousItem(at: file)
    throw ScanKitError("This file is still on its way from iCloud.")
  }

  private func coordinate(_ work: (NSErrorPointer) -> Void) throws {
    var problem: NSError?
    work(&problem)
    if let problem { throw problem }
  }
}

/// Tells the app when anything in its iCloud folder changes.
@MainActor
final class CloudWatcher {
  private let query = NSMetadataQuery()
  private var observers: [NSObjectProtocol] = []

  init(changed: @escaping @Sendable () -> Void) {
    query.searchScopes = [NSMetadataQueryUbiquitousDataScope]
    query.predicate = NSPredicate(format: "%K LIKE '*'", NSMetadataItemFSNameKey)
    observers = [Notification.Name.NSMetadataQueryDidFinishGathering, .NSMetadataQueryDidUpdate].map { name in
      NotificationCenter.default.addObserver(forName: name, object: query, queue: .main) { _ in changed() }
    }
    query.start()
  }

  func stop() {
    query.stop()
    observers.forEach(NotificationCenter.default.removeObserver)
  }
}
