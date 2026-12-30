package com.swarvahak.app.services

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.speech.tts.TextToSpeech
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.TimeUnit

class NativeTtsSpeaker(context: Context) {
    private var tts: TextToSpeech? = null
    private var ready = false

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
        }
    }

    fun speak(text: String, localeTag: String = "en-IN") {
        if (!ready) return
        val locale = Locale.forLanguageTag(if (localeTag == "hi-Latn") "en-IN" else localeTag)
        tts?.language = locale
        tts?.setSpeechRate(0.94f)
        tts?.speak(normalizeSpeechText(text, localeTag), TextToSpeech.QUEUE_FLUSH, null, "swarvahak_utt_${System.currentTimeMillis()}")
    }

    private fun normalizeSpeechText(text: String, localeTag: String): String {
        var out = text
            .replace(Regex("""\b(\d{1,2})\s*pm\b""", RegexOption.IGNORE_CASE), "$1 PM")
            .replace(Regex("""\b(\d{1,2})\s*am\b""", RegexOption.IGNORE_CASE), "$1 AM")
        out = if (localeTag == "hi-IN") {
            out.replace(Regex("""\bAI\b"""), "ए आई")
        } else {
            out.replace(Regex("""'s\s+AI\b"""), "'s, A. I.")
                .replace(Regex("""\bAI\b"""), "A. I.")
        }
        return out
    }

    fun stop() {
        tts?.stop()
    }

    fun shutdown() {
        tts?.shutdown()
        tts = null
    }
}

class BridgeAndGeminiClient {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    suspend fun checkBridgeHealth(baseUrl: String, token: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/health")
                .apply { if (token.isNotBlank()) header("Authorization", "Bearer $token") }
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val json = JSONObject(resp.body?.string().orEmpty())
                json.optString("telephonyProvider", "bridge_online")
            }
        }
    }

    suspend fun generateGeminiReply(
        apiKey: String,
        model: String,
        prompt: String
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val url = "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent?key=${URLEncoder.encode(apiKey.trim(), "UTF-8")}"
            val body = JSONObject().put(
                "contents", JSONArray().put(
                    JSONObject().put("parts", JSONArray().put(JSONObject().put("text", prompt)))
                )
            )
            val req = Request.Builder()
                .url(url)
                .post(body.toString().toRequestBody("application/json".toMediaType()))
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Gemini HTTP ${resp.code}")
                val root = JSONObject(resp.body?.string().orEmpty())
                root.getJSONArray("candidates")
                    .getJSONObject(0)
                    .getJSONObject("content")
                    .getJSONArray("parts")
                    .getJSONObject(0)
                    .getString("text")
                    .trim()
            }
        }
    }

    suspend fun sendBridgeCall(
        baseUrl: String,
        token: String,
        ownerName: String,
        recipientName: String,
        phone: String,
        languageCode: String,
        script: String
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val payload = JSONObject()
                .put("ownerName", ownerName)
                .put("recipientName", recipientName)
                .put("recipientPhone", phone)
                .put("languageCode", languageCode)
                .put("script", script)
                .put("instruction", script)
                .put("discloseAI", true)
            val req = Request.Builder()
                .url("$clean/api/calls/start")
                .apply { if (token.isNotBlank()) header("Authorization", "Bearer $token") }
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Bridge HTTP ${resp.code}")
                JSONObject(resp.body?.string().orEmpty()).optString("id", "ok")
            }
        }
    }
}

fun openWhatsAppDeepLink(context: Context, phone: String, message: String) {
    val digits = phone.filter { it.isDigit() }
    val encoded = URLEncoder.encode(message, "UTF-8")
    val url = if (digits.isEmpty()) "https://wa.me/?text=$encoded" else "https://wa.me/$digits?text=$encoded"
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
}

fun openNativeDialer(context: Context, phone: String) {
    val digits = phone.filter { it.isDigit() || it == '+' }
    val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$digits")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
}
