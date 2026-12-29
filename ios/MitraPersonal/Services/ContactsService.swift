import Foundation
import Contacts

@MainActor
final class ContactsService: ObservableObject {
    @Published var contacts: [ContactRecipient] = []
    @Published var authorizationState: CNAuthorizationStatus = CNContactStore.authorizationStatus(for: .contacts)
    @Published var errorMessage: String?

    private let store = CNContactStore()

    func requestAndLoad() async {
        errorMessage = nil
        let status = CNContactStore.authorizationStatus(for: .contacts)
        authorizationState = status

        if status == .notDetermined {
            do {
                let granted = try await store.requestAccess(for: .contacts)
                authorizationState = granted ? .authorized : .denied
            } catch {
                errorMessage = error.localizedDescription
                return
            }
        }

        let hasAccess: Bool
        if #available(iOS 18.0, *) {
            hasAccess = authorizationState == .authorized || authorizationState == .limited
        } else {
            hasAccess = authorizationState == .authorized
        }
        guard hasAccess else {
            // Provide quick editable demo contacts if permission denied or simulator is empty
            return
        }

        let keys: [CNKeyDescriptor] = [
            CNContactGivenNameKey as CNKeyDescriptor,
            CNContactFamilyNameKey as CNKeyDescriptor,
            CNContactPhoneNumbersKey as CNKeyDescriptor
        ]

        var loaded: [ContactRecipient] = []
        let request = CNContactFetchRequest(keysToFetch: keys)
        request.sortOrder = .givenName

        do {
            try store.enumerateContacts(with: request) { contact, _ in
                let fullName = [contact.givenName, contact.familyName]
                    .filter { !$0.isEmpty }
                    .joined(separator: " ")
                    .trimmingCharacters(in: .whitespaces)
                guard let firstPhone = contact.phoneNumbers.first?.value.stringValue else { return }
                let displayName = fullName.isEmpty ? firstPhone : fullName
                loaded.append(ContactRecipient(name: displayName, phone: firstPhone))
            }
            contacts = loaded
        } catch {
            errorMessage = "Could not read contacts: \(error.localizedDescription)"
        }
    }
}
