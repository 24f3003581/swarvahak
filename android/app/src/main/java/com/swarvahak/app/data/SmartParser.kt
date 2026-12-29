package com.swarvahak.app.data

import java.util.Calendar
import java.util.regex.Pattern

data class ParsedDraft(
    val title: String,
    val recipientName: String,
    val scheduledEpochMs: Long,
    val languageCode: String,
    val channel: TaskChannel,
    val script: String,
    val whatsappMessage: String
)

object SmartParser {
    private val timePattern = Pattern.compile("(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)", Pattern.CASE_INSENSITIVE)
    private val namePattern = Pattern.compile("(?i:call|tell|ask|remind|message|text)\\s+(?:(?i:tomorrow)\\s+(?:(?i:morning|evening)\\s+)?\\d{0,2}:?\\d{0,2}\\s*(?:(?i:am|pm))?\\s+)?([A-Z][a-z]+)")

    fun parse(instruction: String, ownerName: String, defaultLang: String, discloseAI: Boolean = true): ParsedDraft {
        val trimmed = instruction.trim()
        val lower = trimmed.lowercase()

        val lang = when {
            "in hindi" in lower || "hindi mein" in lower -> "hi-IN"
            "hinglish" in lower -> "hi-Latn"
            "in tamil" in lower -> "ta-IN"
            "in telugu" in lower -> "te-IN"
            "in marathi" in lower -> "mr-IN"
            "in spanish" in lower -> "es-ES"
            "in french" in lower -> "fr-FR"
            else -> defaultLang
        }

        val channel = when {
            ("whatsapp" in lower || " wa " in lower) && "call" !in lower && "tell" !in lower -> TaskChannel.WHATSAPP
            "whatsapp" in lower || " wa " in lower -> TaskChannel.CALL_THEN_WHATSAPP
            else -> TaskChannel.CALL_THEN_WHATSAPP
        }

        val cal = Calendar.getInstance()
        if ("tomorrow" in lower || "kal " in lower) cal.add(Calendar.DAY_OF_YEAR, 1)
        val matcher = timePattern.matcher(lower)
        if (matcher.find()) {
            var hour = matcher.group(1)?.toIntOrNull() ?: 10
            val min = matcher.group(2)?.toIntOrNull() ?: 0
            val ampm = matcher.group(3)?.lowercase() ?: "am"
            if (ampm == "pm" && hour < 12) hour += 12
            if (ampm == "am" && hour == 12) hour = 0
            cal.set(Calendar.HOUR_OF_DAY, hour)
            cal.set(Calendar.MINUTE, min)
            cal.set(Calendar.SECOND, 0)
            if (cal.timeInMillis < System.currentTimeMillis() && "tomorrow" !in lower) {
                cal.add(Calendar.DAY_OF_YEAR, 1)
            }
        } else {
            cal.add(Calendar.HOUR_OF_DAY, 1)
            cal.set(Calendar.MINUTE, 0)
            cal.set(Calendar.SECOND, 0)
        }

        val nm = namePattern.matcher(trimmed)
        val candidateName = if (nm.find()) nm.group(1).orEmpty() else ""
        val stopWords = setOf("Tomorrow", "Morning", "Evening", "Today", "Starbucks", "Hindi", "English")
        val name = if (candidateName in stopWords) "" else candidateName

        val core = extractCoreMessage(trimmed)
        val script = buildScript(ownerName, name, core, lang, discloseAI)
        val wa = buildWhatsApp(ownerName, name, core, lang, discloseAI)
        val title = core.take(36).replaceFirstChar { it.uppercase() }.ifBlank { "Scheduled AI Call" }

        return ParsedDraft(
            title = title,
            recipientName = name,
            scheduledEpochMs = cal.timeInMillis,
            languageCode = lang,
            channel = channel,
            script = script,
            whatsappMessage = wa
        )
    }

    fun buildScript(ownerName: String, recipientName: String, message: String, lang: String, discloseAI: Boolean): String {
        val greet = if (recipientName.isNotBlank()) " $recipientName" else ""
        return when (lang) {
            "hi-IN" -> {
                val intro = if (discloseAI) "नमस्ते$greet! मैं $ownerName का AI कॉल असिस्टेंट बोल रहा हूँ।" else "नमस्ते$greet!"
                "$intro $ownerName ने आपको संदेश देने को कहा है कि: $message। कृपया अपना जवाब बताएं।"
            }
            "hi-Latn" -> {
                val intro = if (discloseAI) "Namaste$greet! Main $ownerName ka AI call assistant bol raha hoon." else "Namaste$greet!"
                "$intro $ownerName ne aapko batane ko kaha hai: $message. Please apna response bataiye."
            }
            else -> {
                val intro = if (discloseAI) "Hello$greet! I am $ownerName's AI call assistant." else "Hello$greet!"
                "$intro I wanted to inform you that $ownerName has requested: $message. Please let me know your response."
            }
        }
    }

    fun buildWhatsApp(ownerName: String, recipientName: String, message: String, lang: String, discloseAI: Boolean): String {
        val who = recipientName.ifBlank { "there" }
        return when (lang) {
            "hi-IN" -> "नमस्ते $who${if (discloseAI) " ($ownerName का AI असिस्टेंट)" else ""}, $message। कृपया कन्फर्म करें।"
            "hi-Latn" -> "Hi $who${if (discloseAI) " ($ownerName ka AI assistant)" else ""}, $message. Please reply karke confirm karein."
            else -> "Hi $who${if (discloseAI) " (this is $ownerName's AI assistant)" else ""}. $ownerName wanted to let you know: $message. Please reply to confirm!"
        }
    }

    fun offlineReply(recipientSaid: String, ownerName: String, whisper: String?): String {
        if (!whisper.isNullOrBlank()) {
            return "Thank you. $ownerName just shared an update: $whisper. Does that work for you?"
        }
        val lower = recipientSaid.lowercase()
        return when {
            listOf("yes", "ok", "sure", "confirm", "haan", "ji").any { it in lower } ->
                "Perfect, thank you! I'll let $ownerName know right away. Have a great day!"
            listOf("no", "busy", "late", "nahi", "can't").any { it in lower } ->
                "Understood, I'll inform $ownerName. Would you like me to share another time?"
            else ->
                "Got it, I've noted your response for $ownerName. Anything else I should pass along?"
        }
    }

    private fun extractCoreMessage(original: String): String {
        for (marker in listOf(" to come ", " to meet ", " to join ", " to bring ", " that ", " about ", " to ")) {
            val idx = original.lowercase().indexOf(marker)
            if (idx >= 0) {
                val tail = original.substring(idx + marker.length).trim()
                if (tail.length >= 4) {
                    return if (marker.startsWith(" to ") && marker != " to ") {
                        "${marker.trim()} $tail".removePrefix("to ")
                    } else tail
                }
            }
        }
        return original
    }
}
