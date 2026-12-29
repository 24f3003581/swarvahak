package com.swarvahak.app.data

import java.util.UUID

data class LanguageOption(
    val code: String,
    val label: String,
    val nativeName: String,
    val shortTag: String
) {
    val ttsLocale: String get() = if (code == "hi-Latn") "en-IN" else code

    companion object {
        val all = listOf(
            LanguageOption("en-IN", "English (India)", "English (IN)", "EN-IN"),
            LanguageOption("hi-IN", "Hindi", "हिन्दी", "HI"),
            LanguageOption("hi-Latn", "Hinglish", "Hinglish", "HI-EN"),
            LanguageOption("en-US", "English (US)", "English (US)", "EN-US"),
            LanguageOption("ta-IN", "Tamil", "தமிழ்", "TA"),
            LanguageOption("te-IN", "Telugu", "తెలుగు", "TE"),
            LanguageOption("mr-IN", "Marathi", "मराठी", "MR"),
            LanguageOption("bn-IN", "Bengali", "বাংলা", "BN"),
            LanguageOption("gu-IN", "Gujarati", "ગુજરાતી", "GU"),
            LanguageOption("kn-IN", "Kannada", "ಕನ್ನಡ", "KN"),
            LanguageOption("pa-IN", "Punjabi", "ਪੰਜਾਬੀ", "PA"),
            LanguageOption("es-ES", "Spanish", "Español", "ES"),
            LanguageOption("fr-FR", "French", "Français", "FR")
        )

        fun find(code: String): LanguageOption =
            all.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: all.first()
    }
}

enum class TaskChannel(val wire: String, val label: String) {
    CALL("call", "Phone Call"),
    WHATSAPP("whatsapp", "WhatsApp"),
    CALL_THEN_WHATSAPP("call_then_whatsapp", "Call + WA")
}

data class Recipient(
    val name: String,
    val phone: String
) {
    val normalizedPhone: String get() = phone.filter { it.isDigit() || it == '+' }
    val waDigits: String get() = normalizedPhone.filter { it.isDigit() }
}

data class ScheduledTask(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val instruction: String,
    val script: String,
    val whatsappMessage: String,
    val recipients: List<Recipient>,
    val languageCode: String = "en-IN",
    val channel: TaskChannel = TaskChannel.CALL_THEN_WHATSAPP,
    val scheduledEpochMs: Long = System.currentTimeMillis() + 3600_000L,
    val discloseAI: Boolean = true,
    val status: String = "scheduled"
)

data class TranscriptLine(
    val speaker: String, // assistant | recipient | whisper | system
    val text: String,
    val timestampMs: Long = System.currentTimeMillis()
)

data class CallRecord(
    val id: String = UUID.randomUUID().toString(),
    val recipientName: String,
    val recipientPhone: String,
    val languageCode: String,
    val outcome: String,
    val summary: String,
    val transcript: List<TranscriptLine>,
    val timestampMs: Long = System.currentTimeMillis()
)

data class AppSettings(
    val ownerName: String = "Ankit Gupta",
    val defaultLanguageCode: String = "en-IN",
    val geminiModel: String = "gemini-2.5-flash",
    val geminiLiveModel: String = "gemini-live-1",
    val bridgeUrl: String = "",
    val awayEnabled: Boolean = false,
    val awayMessage: String = "I am currently away in a meeting. Please leave your message or confirm if you can join at Starbucks at 6pm.",
    val discloseAI: Boolean = true
)
