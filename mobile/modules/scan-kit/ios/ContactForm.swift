import Contacts
import ContactsUI

/// Apple's own "new contact" form, filled in from a contact file. Nothing is saved until the person taps Done there.
@MainActor
final class ContactForm: NSObject, CNContactViewControllerDelegate {
  private let finish: (Bool) -> Void

  init(finish: @escaping (Bool) -> Void) {
    self.finish = finish
  }

  static func contact(from file: String) throws -> CNContact {
    guard let contact = try CNContactVCardSerialization.contacts(with: Data(file.utf8)).first else { throw ScanKitError("This contact can't be read.") }
    return contact
  }

  func show(_ contact: CNContact, over screen: UIViewController) {
    let form = CNContactViewController(forNewContact: contact)
    form.contactStore = CNContactStore()
    form.delegate = self
    screen.present(UINavigationController(rootViewController: form), animated: true)
  }

  func contactViewController(_ controller: CNContactViewController, didCompleteWith contact: CNContact?) {
    controller.dismiss(animated: true) { self.finish(contact != nil) }
  }
}
