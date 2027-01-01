import AppleArchive
import CryptoKit
import Foundation
import System

/// A folder as one file that only opens with its password, in Apple's own archive format.
enum Backup {
  private static let fields = ArchiveHeader.FieldKeySet("TYP,PAT,DAT,SIZ,CTM,MTM")!

  /// Apple only takes long, random passwords here. This turns any password into one, always the same way.
  /// Guessing stays slow, because Apple's lock adds its own random salt and a slow key (scrypt) on top.
  private static func key(for password: String) -> String {
    SHA256.hash(data: Data("ScanLantern backup \(password)".utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
  }

  static func write(_ folder: URL, to output: URL, password: String) throws {
    let lock = ArchiveEncryptionContext(profile: .hkdf_sha256_aesctr_hmac__scrypt__none, compressionAlgorithm: .none)
    try lock.setPassword(key(for: password))
    guard let from = FilePath(folder), let to = FilePath(output),
      let file = ArchiveByteStream.fileStream(path: to, mode: .writeOnly, options: [.create, .truncate], permissions: FilePermissions(rawValue: 0o600))
    else { throw ScanKitError("The backup can't be saved.") }
    defer { try? file.close() }
    guard let locked = ArchiveByteStream.encryptionStream(writingTo: file, encryptionContext: lock) else { throw ScanKitError("The backup can't be locked.") }
    guard let entries = ArchiveStream.encodeStream(writingTo: locked) else {
      try? locked.close()
      throw ScanKitError("The backup can't be written.")
    }
    do {
      try entries.writeDirectoryContents(archiveFrom: from, keySet: fields)
      // Closing writes the last part, so a full phone shows up here.
      try entries.close()
      try locked.close()
    } catch { throw ScanKitError("The backup can't be written. Check that your iPhone has enough free space.") }
  }

  static func read(_ source: URL, into folder: URL, password: String) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    guard let from = FilePath(source), let to = FilePath(folder), let file = ArchiveByteStream.fileStream(path: from, mode: .readOnly, options: [], permissions: FilePermissions(rawValue: 0o400)) else { throw ScanKitError("This file can't be opened.") }
    defer { try? file.close() }
    guard let lock = ArchiveEncryptionContext(from: file) else { throw ScanKitError("This isn't a ScanLantern backup.") }
    do {
      try lock.setPassword(key(for: password))
      guard let open = ArchiveByteStream.decryptionStream(readingFrom: file, encryptionContext: lock) else { throw ScanKitError("") }
      defer { try? open.close() }
      guard let entries = ArchiveStream.decodeStream(readingFrom: open) else { throw ScanKitError("") }
      defer { try? entries.close() }
      guard let target = ArchiveStream.extractStream(extractingTo: to) else { throw ScanKitError("") }
      defer { try? target.close() }
      _ = try ArchiveStream.process(readingFrom: entries, writingTo: target)
    } catch { throw ScanKitError("That password didn't open this backup. Check it and try again.") }
  }
}
