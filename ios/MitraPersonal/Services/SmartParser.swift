import Foundation

enum SmartParser {

    static func parseOffline(instruction: String, ownerName: String, defaultLanguageCode: String) -> ParsedCallDraft {
        let trimmed = instruction.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = trimmed.lowercased()

        let languageCode = detectLanguage(lower: lower, fallback: defaultLanguageCode)
        let channel = detectChannel(lower: lower)
        let scheduledDate = detectScheduledDate(lower: lower) ?? defaultNextSlot()
        let names = detectRecipientNames(original: trimmed)
        let coreMessage = extractCoreMessage(original: trimmed)
        let script = buildScript(
            ownerName: ownerName,
            recipientName: names.first,
            message: coreMessage,
            languageCode: languageCode,
            discloseAI: true
        )
        let waMessage = buildWhatsAppMessage(
            ownerName: ownerName,
            recipientName: names.first,
            message: coreMessage,
            languageCode: languageCode,
            discloseAI: true
        )

        let titleSource = coreMessage.isEmpty ? trimmed : coreMessage
        let title = String(titleSource.prefix(38)).trimmingCharacters(in: .whitespacesAndNewlines).capitalized

        return ParsedCallDraft(
            title: title.isEmpty ? "Scheduled AI Task" : title,
            recipientNames: names,
            scheduledDate: scheduledDate,
            languageCode: languageCode,
            coreMessage: coreMessage,
            channel: channel,
            script: script,
            whatsappMessage: waMessage
        )
    }

    static func buildScript(
        ownerName: String,
        recipientName: String?,
        message: String,
        languageCode: String,
        discloseAI: Bool
    ) -> String {
        let cleanMsg = message.trimmingCharacters(in: .whitespacesAndNewlines)
        let greetingName = (recipientName?.isEmpty == false) ? " \(recipientName!)" : ""
        let who = ownerName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "my owner" : ownerName

        switch languageCode {
        case "hi-IN":
            let intro = discloseAI ? "नमस्ते\(greetingName)! मैं \(who) का AI कॉल असिस्टेंट बोल रहा हूँ।" : "नमस्ते\(greetingName)!"
            return "\(intro) \(who) ने आपको संदेश देने को कहा है कि: \(cleanMsg). कृपया अपना जवाब बताएं।"
        case "hi-Latn":
            let intro = discloseAI ? "Namaste\(greetingName)! Main \(who) ka AI call assistant bol raha hoon." : "Namaste\(greetingName)!"
            return "\(intro) \(who) ne aapko batane ko kaha hai: \(cleanMsg). Please apna response bataiye."
        case "ta-IN":
            let intro = discloseAI ? "வணக்கம்\(greetingName)! நான் \(who) அவர்களின் AI அழைப்பு உதவியாளர் பேசுகிறேன்." : "வணக்கம்\(greetingName)!"
            return "\(intro) \(who) உங்களுக்குத் தெரிவிக்கச் சொன்ன தகவல்: \(cleanMsg). தயவுசெய்து உங்கள் பதிலைச் சொல்லுங்கள்."
        case "te-IN":
            let intro = discloseAI ? "నమస్కారం\(greetingName)! నేను \(who) యొక్క AI కాల్ అసిస్టెంట్ మాట్లాడుతున్నాను." : "నమస్కారం\(greetingName)!"
            return "\(intro) \(who) మీకు తెలియజేయమన్న విషయం: \(cleanMsg). దయచేసి మీ సమాధానం చెప్పండి."
        case "mr-IN":
            let intro = discloseAI ? "नमस्कार\(greetingName)! मी \(who) चा AI कॉल असिस्टंट बोलत आहे." : "नमस्कार\(greetingName)!"
            return "\(intro) \(who) यांनी तुम्हाला निरोप दिला आहे: \(cleanMsg). कृपया तुमचा प्रतिसाद कळवा."
        case "es-ES":
            let intro = discloseAI ? "¡Hola\(greetingName)! Soy el asistente de llamadas de IA de \(who)." : "¡Hola\(greetingName)!"
            return "\(intro) \(who) me pidió que te informara lo siguiente: \(cleanMsg). Por favor dime tu respuesta."
        case "fr-FR":
            let intro = discloseAI ? "Bonjour\(greetingName) ! Je suis l'assistant d'appel IA de \(who)." : "Bonjour\(greetingName) !"
            return "\(intro) \(who) m'a demandé de vous informer : \(cleanMsg). Merci de me donner votre réponse."
        case "de-DE":
            let intro = discloseAI ? "Hallo\(greetingName)! Ich bin der KI-Telefonassistent von \(who)." : "Hallo\(greetingName)!"
            return "\(intro) \(who) hat mich gebeten, Ihnen Folgendes mitzuteilen: \(cleanMsg). Bitte teilen Sie mir Ihre Antwort mit."
        default:
            let intro = discloseAI ? "Hello\(greetingName)! I am \(who)'s AI call assistant." : "Hello\(greetingName)!"
            return "\(intro) I wanted to inform you that \(who) has requested: \(cleanMsg). Please let me know your response."
        }
    }

    static func buildWhatsAppMessage(
        ownerName: String,
        recipientName: String?,
        message: String,
        languageCode: String,
        discloseAI: Bool
    ) -> String {
        let greeting = (recipientName?.isEmpty == false) ? recipientName! : "there"
        let who = ownerName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Ankit" : ownerName
        let cleanMsg = message.trimmingCharacters(in: .whitespacesAndNewlines)

        switch languageCode {
        case "hi-IN":
            let tag = discloseAI ? " (\(who) का AI असिस्टेंट)" : ""
            return "नमस्ते \(greeting)\(tag), \(who) का संदेश: \(cleanMsg)। कृपया रिप्लाई करके कन्फर्म करें।"
        case "hi-Latn":
            let tag = discloseAI ? " (\(who) ka AI assistant)" : ""
            return "Hi \(greeting)\(tag), \(who) ne message bheja hai: \(cleanMsg). Please reply karke confirm karein."
        case "es-ES":
            let tag = discloseAI ? " (asistente IA de \(who))" : ""
            return "Hola \(greeting)\(tag), mensaje de \(who): \(cleanMsg). Por favor confirma por aquí."
        default:
            let tag = discloseAI ? " (this is \(who)'s AI assistant)" : ""
            return "Hi \(greeting)\(tag). \(who) wanted to let you know: \(cleanMsg). Please reply to confirm!"
        }
    }

    static func offlineAssistantReply(
        recipientSaid: String,
        originalMessage: String,
        ownerName: String,
        languageCode: String,
        whisperNote: String?
    ) -> String {
        let lower = recipientSaid.lowercased()
        let isHindi = languageCode == "hi-IN"
        let isHinglish = languageCode == "hi-Latn"

        if let whisperNote, !whisperNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            if isHindi {
                return "जी धन्यवाद। \(ownerName) ने अभी एक अपडेट दिया है: \(whisperNote)। क्या यह आपके लिए ठीक रहेगा?"
            }
            if isHinglish {
                return "Ji thanks! \(ownerName) ne abhi ek update diya hai: \(whisperNote). Kya ye theek rahega?"
            }
            return "Thank you. \(ownerName) just added an update: \(whisperNote). Does that work for you?"
        }

        if lower.contains("yes") || lower.contains("ok") || lower.contains("sure") || lower.contains("confirm") || lower.contains("come") || lower.contains("haan") || lower.contains("ji") || lower.contains("theek") {
            if isHindi { return "बहुत धन्यवाद! मैं \(ownerName) को आपकी कन्फर्मेशन तुरंत बता दूँगा। आपका दिन शुभ हो।" }
            if isHinglish { return "Thank you! Main \(ownerName) ko aapka confirmation abhi update kar dunga. Have a great day!" }
            return "Perfect, thank you so much! I'll let \(ownerName) know you've confirmed. Have a wonderful day!"
        }

        if lower.contains("no") || lower.contains("busy") || lower.contains("can't") || lower.contains("cannot") || lower.contains("nahi") || lower.contains("late") || lower.contains("reschedule") {
            if isHindi { return "समझ गया, मैं \(ownerName) को यह बता दूँगा। क्या आप कोई दूसरा समय सुझाना चाहेंगे?" }
            if isHinglish { return "Samajh gaya, main \(ownerName) ko bata dunga. Kya koi dusra time suggest karna chahenge?" }
            return "Understood, I'll inform \(ownerName) right away. Would you like me to pass along a preferred alternate time?"
        }

        if isHindi {
            return "मैंने आपका जवाब नोट कर लिया है। बस कन्फर्म करने के लिए, संदेश था: \(originalMessage)। क्या मैं \(ownerName) को कुछ और बताऊँ?"
        }
        if isHinglish {
            return "Maine aapka response note kar liya hai. Message tha: \(originalMessage). Kya \(ownerName) ko kuch aur batana hai?"
        }
        return "Got it, I've noted your response. Just to confirm for \(ownerName), the note was: \(originalMessage). Anything else I should pass along?"
    }

    // MARK: - Helpers

    private static func detectLanguage(lower: String, fallback: String) -> String {
        if lower.contains("in hindi") || lower.contains("hindi mein") || lower.contains("हिन्दी") { return "hi-IN" }
        if lower.contains("hinglish") { return "hi-Latn" }
        if lower.contains("in tamil") || lower.contains("தமிழ்") { return "ta-IN" }
        if lower.contains("in telugu") || lower.contains("తెలుగు") { return "te-IN" }
        if lower.contains("in marathi") || lower.contains("मराठी") { return "mr-IN" }
        if lower.contains("in bengali") || lower.contains("bangla") { return "bn-IN" }
        if lower.contains("in gujarati") { return "gu-IN" }
        if lower.contains("in kannada") { return "kn-IN" }
        if lower.contains("in punjabi") { return "pa-IN" }
        if lower.contains("in spanish") || lower.contains("español") { return "es-ES" }
        if lower.contains("in french") || lower.contains("français") { return "fr-FR" }
        if lower.contains("in german") { return "de-DE" }
        if lower.contains("in arabic") { return "ar-SA" }
        if lower.contains("in japanese") { return "ja-JP" }
        return fallback
    }

    private static func detectChannel(lower: String) -> TaskChannel {
        let mentionsWA = lower.contains("whatsapp") || lower.contains("wa ") || lower.hasSuffix("wa")
        let mentionsCall = lower.contains("call") || lower.contains("phone") || lower.contains("tell") || lower.contains("ring")
        if mentionsWA && (lower.contains("call") || lower.contains("both") || lower.contains("also")) {
            return .callThenWhatsApp
        }
        if mentionsWA && !mentionsCall {
            return .whatsapp
        }
        if mentionsWA && (lower.contains("message") || lower.contains("send") || lower.contains("text")) && !lower.contains("call") {
            return .whatsapp
        }
        return .callThenWhatsApp
    }

    private static func detectScheduledDate(lower: String) -> Date? {
        let cal = Calendar.current
        var baseDay = Date()

        if lower.contains("tomorrow") || lower.contains("kal ") {
            baseDay = cal.date(byAdding: .day, value: 1, to: baseDay) ?? baseDay
        } else if lower.contains("day after") {
            baseDay = cal.date(byAdding: .day, value: 2, to: baseDay) ?? baseDay
        }

        // First match explicit call-scheduling phrases like "morning 10am", "at 10:30 am", "10am"
        let timePattern = #"(\d{1,2})(?::(\d{2}))?\s*(am|pm)"#
        if let regex = try? NSRegularExpression(pattern: timePattern, options: .caseInsensitive) {
            let matches = regex.matches(in: lower, range: NSRange(lower.startIndex..., in: lower))
            if let first = matches.first,
               let hRange = Range(first.range(at: 1), in: lower),
               let ampmRange = Range(first.range(at: 3), in: lower) {
                var hour = Int(lower[hRange]) ?? 10
                let minute: Int
                if first.range(at: 2).location != NSNotFound,
                   let mRange = Range(first.range(at: 2), in: lower) {
                    minute = Int(lower[mRange]) ?? 0
                } else {
                    minute = 0
                }
                let ampm = lower[ampmRange].lowercased()
                if ampm == "pm" && hour < 12 { hour += 12 }
                if ampm == "am" && hour == 12 { hour = 0 }

                if var candidate = cal.date(bySettingHour: hour, minute: minute, second: 0, of: baseDay) {
                    if candidate < Date() && !lower.contains("tomorrow") {
                        candidate = cal.date(byAdding: .day, value: 1, to: candidate) ?? candidate
                    }
                    return candidate
                }
            }
        }

        if lower.contains("tomorrow morning") {
            return cal.date(bySettingHour: 10, minute: 0, second: 0, of: baseDay)
        }
        if lower.contains("tomorrow evening") {
            return cal.date(bySettingHour: 18, minute: 0, second: 0, of: baseDay)
        }
        if lower.contains("tonight") {
            return cal.date(bySettingHour: 20, minute: 0, second: 0, of: baseDay)
        }
        return nil
    }

    private static func defaultNextSlot() -> Date {
        let cal = Calendar.current
        let next = cal.date(byAdding: .hour, value: 1, to: Date()) ?? Date()
        return cal.date(bySetting: .minute, value: 0, of: next) ?? next
    }

    private static func detectRecipientNames(original: String) -> [String] {
        // Look for capitalized name tokens after "call", "tell", "message", "remind", "to" or before "to come/meet"
        let patterns = [
            #"(?i:call|tell|ask|remind|message|text)\s+(?:(?i:tomorrow)\s+(?:(?i:morning|evening)\s+)?\d{0,2}:?\d{0,2}\s*(?:(?i:am|pm))?\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)"#,
            #"\d{1,2}(?::\d{2})?\s*(?i:am|pm)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)"#
        ]
        let stopWords: Set<String> = ["I", "Today", "Tomorrow", "Morning", "Evening", "Night", "Call", "Tell", "WhatsApp", "Starbucks", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Hindi", "English", "Tamil"]

        for pattern in patterns {
            if let regex = try? NSRegularExpression(pattern: pattern, options: []) {
                if let match = regex.firstMatch(in: original, range: NSRange(original.startIndex..., in: original)),
                   let range = Range(match.range(at: 1), in: original) {
                    let candidate = String(original[range]).trimmingCharacters(in: .whitespaces)
                    if !stopWords.contains(candidate) && candidate.count >= 2 {
                        return [candidate]
                    }
                }
            }
        }
        return []
    }

    private static func extractCoreMessage(original: String) -> String {
        // Extract everything after " to " when phrased like "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks"
        let markers = [" to come ", " to meet ", " to join ", " to reach ", " to bring ", " that ", " about ", " to "]
        for marker in markers {
            if let range = original.range(of: marker, options: .caseInsensitive) {
                let tail = String(original[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
                if marker.hasPrefix(" to ") && marker != " to " {
                    let verb = marker.trimmingCharacters(in: .whitespaces)
                    return "\(verb) \(tail)".replacingOccurrences(of: "to to ", with: "to ")
                }
                if tail.count >= 4 {
                    return tail
                }
            }
        }
        return original
    }
}
