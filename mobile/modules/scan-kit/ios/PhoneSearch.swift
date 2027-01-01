import CoreSpotlight
import ExpoModulesCore
import UniformTypeIdentifiers

struct SearchRecord: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var text: String = ""
}

/// Lets iPhone search find scans. The list stays on the phone, and iOS locks it together with the phone.
enum PhoneSearch {
  /// Replaces everything iPhone search knows.
  static func set(_ scans: [SearchRecord]) async throws {
    let index = CSSearchableIndex(name: "scans", protectionClass: .complete)
    try await index.deleteAllSearchableItems()
    let items = scans.map { scan in
      let details = CSSearchableItemAttributeSet(contentType: .pdf)
      details.title = scan.title
      details.textContent = scan.text
      return CSSearchableItem(uniqueIdentifier: scan.id, domainIdentifier: "scans", attributeSet: details)
    }
    if !items.isEmpty { try await index.indexSearchableItems(items) }
  }
}
