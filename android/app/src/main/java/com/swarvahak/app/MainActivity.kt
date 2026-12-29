package com.swarvahak.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.swarvahak.app.data.*
import com.swarvahak.app.notifications.TaskReminderReceiver
import com.swarvahak.app.services.*
import com.swarvahak.app.ui.*
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

class MainActivity : ComponentActivity() {
    private lateinit var tts: NativeTtsSpeaker
    private lateinit var securePrefs: SecurePrefs

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = NativeTtsSpeaker(this)
        securePrefs = SecurePrefs(this)

        setContent {
            SwarVahakTheme {
                SwarVahakRoot(tts = tts, securePrefs = securePrefs)
            }
        }
    }

    override fun onDestroy() {
        tts.shutdown()
        super.onDestroy()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwarVahakRoot(tts: NativeTtsSpeaker, securePrefs: SecurePrefs) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val apiClient = remember { BridgeAndGeminiClient() }

    var selectedTab by remember { mutableIntStateOf(0) }
    var ownerName by remember { mutableStateOf(securePrefs.getString("owner_name", "Ankit Gupta")) }
    var defaultLang by remember { mutableStateOf(securePrefs.getString("default_lang", "en-IN")) }
    var bridgeUrl by remember { mutableStateOf(securePrefs.getString("bridge_url", "")) }
    var geminiKey by remember { mutableStateOf(securePrefs.getSecret("gemini_key")) }
    var bridgeToken by remember { mutableStateOf(securePrefs.getSecret("bridge_token")) }
    var awayEnabled by remember { mutableStateOf(securePrefs.getBoolean("away_enabled", false)) }
    var awayStatus by remember {
        mutableStateOf(
            securePrefs.getString(
                "away_status",
                "I am currently away in a meeting. Please leave your message or confirm if you can join at Starbucks at 6pm."
            )
        )
    }
    var bridgeStatusText by remember { mutableStateOf("Standalone Free Mode") }
    var snackMessage by remember { mutableStateOf<String?>(null) }

    val tasks = remember {
        mutableStateListOf(
            ScheduledTask(
                title = "Starbucks Meeting Reminder",
                instruction = "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks",
                script = "Hello Rahul! I am Ankit Gupta's AI call assistant. Ankit requested you to come to Starbucks at 6pm onwards for a meeting. Please let me know your response.",
                whatsappMessage = "Hi Rahul (this is Ankit Gupta's AI assistant). Please confirm if you can join the meeting at Starbucks at 6pm onwards!",
                recipients = listOf(Recipient("Rahul Sharma", "+919876543210")),
                languageCode = "en-IN",
                channel = TaskChannel.CALL_THEN_WHATSAPP
            )
        )
    }
    val callHistory = remember {
        mutableStateListOf(
            CallRecord(
                recipientName = "Priya Nair",
                recipientPhone = "+919820011223",
                languageCode = "en-IN",
                outcome = "Confirmed (Demo)",
                summary = "Priya confirmed she will arrive by 4:30pm with the documents.",
                transcript = listOf(
                    TranscriptLine("assistant", "Hello Priya! I am Ankit Gupta's AI call assistant confirming 4:30pm."),
                    TranscriptLine("recipient", "Yes, I will be there at 4:30pm!")
                )
            )
        )
    }

    var activeSimTask by remember { mutableStateOf<ScheduledTask?>(null) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(snackMessage) {
        snackMessage?.let {
            snackbarHostState.showSnackbar(it)
            snackMessage = null
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = when (selectedTab) {
                            0 -> "SwarVahak"
                            1 -> "Calls & Transcripts"
                            2 -> "WhatsApp Assistant"
                            else -> "Settings"
                        },
                        fontWeight = FontWeight.Bold
                    )
                }
            )
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Default.Star, contentDescription = "Schedule") },
                    label = { Text("Schedule") }
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Default.Phone, contentDescription = "Calls") },
                    label = { Text("Calls") }
                )
                NavigationBarItem(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    icon = { Icon(Icons.Default.Email, contentDescription = "WhatsApp") },
                    label = { Text("WhatsApp") }
                )
                NavigationBarItem(
                    selected = selectedTab == 3,
                    onClick = { selectedTab = 3 },
                    icon = { Icon(Icons.Default.Settings, contentDescription = "Settings") },
                    label = { Text("Settings") }
                )
            }
        }
    ) { padding ->
        Box(modifier = Modifier.padding(padding).fillMaxSize()) {
            when (selectedTab) {
                0 -> ScheduleTab(
                    ownerName = ownerName,
                    defaultLang = defaultLang,
                    awayEnabled = awayEnabled,
                    onToggleAway = {
                        awayEnabled = it
                        securePrefs.putBoolean("away_enabled", it)
                    },
                    bridgeStatusText = bridgeStatusText,
                    tasks = tasks,
                    onSchedule = { prompt, phone ->
                        val parsed = SmartParser.parse(prompt, ownerName, defaultLang)
                        val rec = Recipient(parsed.recipientName.ifBlank { "Contact" }, phone)
                        val task = ScheduledTask(
                            title = parsed.title,
                            instruction = prompt,
                            script = parsed.script,
                            whatsappMessage = parsed.whatsappMessage,
                            recipients = listOf(rec),
                            languageCode = parsed.languageCode,
                            channel = parsed.channel,
                            scheduledEpochMs = parsed.scheduledEpochMs
                        )
                        tasks.add(0, task)
                        scheduleLocalAlarm(context, task)
                        snackMessage = "Scheduled '${task.title}' (${LanguageOption.find(task.languageCode).shortTag})"
                    },
                    onSpeak = { text, lang -> tts.speak(text, lang) },
                    onSimulate = { activeSimTask = it },
                    onWhatsApp = { phone, msg -> openWhatsAppDeepLink(context, phone, msg) },
                    onDial = { phone -> openNativeDialer(context, phone) }
                )

                1 -> CallsTab(
                    records = callHistory,
                    onQuickTest = { activeSimTask = tasks.firstOrNull() }
                )

                2 -> WhatsAppTab(
                    awayEnabled = awayEnabled,
                    awayStatus = awayStatus,
                    onSaveAway = { en, msg ->
                        awayEnabled = en
                        awayStatus = msg
                        securePrefs.putBoolean("away_enabled", en)
                        securePrefs.putString("away_status", msg)
                        snackMessage = "Away auto-reply preference saved."
                    },
                    onSendQuick = { phone, msg ->
                        openWhatsAppDeepLink(context, phone, msg)
                    }
                )

                3 -> SettingsTab(
                    ownerName = ownerName,
                    defaultLang = defaultLang,
                    geminiKey = geminiKey,
                    bridgeUrl = bridgeUrl,
                    bridgeToken = bridgeToken,
                    onSave = { name, lang, gKey, bUrl, bTok ->
                        ownerName = name
                        defaultLang = lang
                        geminiKey = gKey
                        bridgeUrl = bUrl
                        bridgeToken = bTok
                        securePrefs.putString("owner_name", name)
                        securePrefs.putString("default_lang", lang)
                        securePrefs.putString("bridge_url", bUrl)
                        securePrefs.putSecret("gemini_key", gKey)
                        securePrefs.putSecret("bridge_token", bTok)
                        snackMessage = "Saved securely in Android Keystore."
                    },
                    onTestBridge = { url, tok ->
                        scope.launch {
                            val res = apiClient.checkBridgeHealth(url, tok)
                            bridgeStatusText = res.fold(
                                onSuccess = { "Connected: $it" },
                                onFailure = { "Offline (${it.message})" }
                            )
                            snackMessage = bridgeStatusText
                        }
                    },
                    onTestVoice = {
                        val sample = SmartParser.buildScript(
                            ownerName, "Rahul",
                            "come to Starbucks at 6pm onwards for a meeting",
                            defaultLang, true
                        )
                        tts.speak(sample, defaultLang)
                    },
                    onOpenLink = { url ->
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    }
                )
            }
        }
    }

    activeSimTask?.let { task ->
        LiveSimulatorDialog(
            task = task,
            ownerName = ownerName,
            tts = tts,
            onDismiss = { activeSimTask = null },
            onSaveAndClose = { summary, transcript ->
                callHistory.add(
                    0,
                    CallRecord(
                        recipientName = task.recipients.firstOrNull()?.name ?: "Contact",
                        recipientPhone = task.recipients.firstOrNull()?.normalizedPhone ?: "",
                        languageCode = task.languageCode,
                        outcome = "Completed",
                        summary = summary,
                        transcript = transcript
                    )
                )
                activeSimTask = null
                snackMessage = "Call summary saved."
            }
        )
    }
}

@Composable
private fun ScheduleTab(
    ownerName: String,
    defaultLang: String,
    awayEnabled: Boolean,
    onToggleAway: (Boolean) -> Unit,
    bridgeStatusText: String,
    tasks: List<ScheduledTask>,
    onSchedule: (String, String) -> Unit,
    onSpeak: (String, String) -> Unit,
    onSimulate: (ScheduledTask) -> Unit,
    onWhatsApp: (String, String) -> Unit,
    onDial: (String) -> Unit
) {
    var prompt by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("+919876543210") }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(
                        Brush.linearGradient(
                            listOf(Color(0xFF0A4734), Color(0xFF0F7A55), Color(0xFF0C5B44))
                        )
                    )
                    .padding(18.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Namaste,", color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
                            Text(ownerName, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        }
                        Surface(color = Color.White.copy(alpha = 0.16f), shape = RoundedCornerShape(50)) {
                            Text(
                                bridgeStatusText,
                                color = Color.White,
                                fontSize = 11.sp,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.White.copy(alpha = 0.12f))
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Away Mode", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                            Text(
                                if (awayEnabled) "WhatsApp auto-reply rule active" else "Tap to turn on away handling",
                                color = Color.White.copy(alpha = 0.78f),
                                fontSize = 11.sp
                            )
                        }
                        Switch(checked = awayEnabled, onCheckedChange = onToggleAway)
                    }
                }
            }
        }

        item {
            ElevatedCard(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Tell SwarVahak what to say", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    OutlinedTextField(
                        value = prompt,
                        onValueChange = { prompt = it },
                        placeholder = { Text("Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2
                    )
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Recipient Phone") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true
                    )
                    Button(
                        onClick = {
                            val text = prompt.ifBlank { "Tell tomorrow morning 10am Rahul to come to meeting at 6pm at Starbucks" }
                            onSchedule(text, phone)
                            prompt = ""
                        },
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Icon(Icons.Default.DateRange, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Draft & Schedule (${LanguageOption.find(defaultLang).shortTag})")
                    }
                }
            }
        }

        item {
            Text("Upcoming Schedule", fontWeight = FontWeight.Bold, fontSize = 16.sp)
        }

        items(tasks, key = { it.id }) { task ->
            ElevatedCard(shape = RoundedCornerShape(18.dp)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(Modifier.weight(1f)) {
                            Text(task.title, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${task.recipients.joinToString { it.name }} • ${DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(task.scheduledEpochMs))}",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        AssistChip(onClick = {}, label = { Text(LanguageOption.find(task.languageCode).shortTag, fontSize = 11.sp) })
                    }
                    Text("\"${task.script}\"", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { onSimulate(task) }, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)) {
                            Text("Test AI Call", fontSize = 12.sp)
                        }
                        OutlinedButton(onClick = { onSpeak(task.script, task.languageCode) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)) {
                            Text("Speak", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { onWhatsApp(task.recipients.firstOrNull()?.normalizedPhone.orEmpty(), task.whatsappMessage) },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text("WA", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { onDial(task.recipients.firstOrNull()?.normalizedPhone.orEmpty()) },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                        ) {
                            Text("SIM", fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CallsTab(records: List<CallRecord>, onQuickTest: () -> Unit) {
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Button(onClick = onQuickTest, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
                Icon(Icons.Default.PlayArrow, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text("Start Free TTS AI Call Simulator")
            }
        }
        items(records, key = { it.id }) { rec ->
            ElevatedCard(shape = RoundedCornerShape(18.dp)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(rec.recipientName, fontWeight = FontWeight.SemiBold)
                        Text(rec.outcome, color = Emerald, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Text(rec.summary, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("${rec.recipientPhone} • ${LanguageOption.find(rec.languageCode).shortTag}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun WhatsAppTab(
    awayEnabled: Boolean,
    awayStatus: String,
    onSaveAway: (Boolean, String) -> Unit,
    onSendQuick: (String, String) -> Unit
) {
    var enabled by remember { mutableStateOf(awayEnabled) }
    var status by remember { mutableStateOf(awayStatus) }
    var phone by remember { mutableStateOf("+919876543210") }
    var msg by remember { mutableStateOf("Hi, this is Ankit Gupta's AI assistant. Please confirm if you can join at Starbucks at 6pm onwards!") }

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            ElevatedCard(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Away Auto-Reply", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Switch(checked = enabled, onCheckedChange = { enabled = it })
                    }
                    OutlinedTextField(
                        value = status,
                        onValueChange = { status = it },
                        label = { Text("Reply instruction when away") },
                        modifier = Modifier.fillMaxWidth(),
                        minLines = 2
                    )
                    Button(onClick = { onSaveAway(enabled, status) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Save Away Rule")
                    }
                }
            }
        }
        item {
            ElevatedCard(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Send Quick WhatsApp", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = msg, onValueChange = { msg = it }, label = { Text("Message") }, modifier = Modifier.fillMaxWidth(), minLines = 2)
                    Button(
                        onClick = { onSendQuick(phone, msg) },
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = WhatsAppGreen, contentColor = Color.Black)
                    ) {
                        Text("Open in WhatsApp")
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsTab(
    ownerName: String,
    defaultLang: String,
    geminiKey: String,
    bridgeUrl: String,
    bridgeToken: String,
    onSave: (String, String, String, String, String) -> Unit,
    onTestBridge: (String, String) -> Unit,
    onTestVoice: () -> Unit,
    onOpenLink: (String) -> Unit
) {
    var name by remember { mutableStateOf(ownerName) }
    var lang by remember { mutableStateOf(defaultLang) }
    var gKey by remember { mutableStateOf(geminiKey) }
    var bUrl by remember { mutableStateOf(bridgeUrl) }
    var bTok by remember { mutableStateOf(bridgeToken) }

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            ElevatedCard(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Profile & Keys (Android Keystore)", fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Your Name") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = lang, onValueChange = { lang = it }, label = { Text("Default Language Code (e.g. en-IN, hi-IN, hi-Latn)") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(
                        value = gKey, onValueChange = { gKey = it },
                        label = { Text("Gemini API Key (Free Google AI Studio)") },
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(value = bUrl, onValueChange = { bUrl = it }, label = { Text("ESP32 / Pi HFP / Mac Bridge URL") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(
                        value = bTok, onValueChange = { bTok = it },
                        label = { Text("Bridge Bearer Token") },
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { onSave(name, lang, gKey, bUrl, bTok) }, modifier = Modifier.weight(1f)) {
                            Text("Save")
                        }
                        OutlinedButton(onClick = { onTestBridge(bUrl, bTok) }, modifier = Modifier.weight(1f)) {
                            Text("Test Bridge")
                        }
                    }
                    OutlinedButton(onClick = onTestVoice, modifier = Modifier.fillMaxWidth()) {
                        Text("Test Free Android TTS Voice")
                    }
                }
            }
        }
        item {
            ElevatedCard(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Docs & Legal", fontWeight = FontWeight.Bold)
                    TextButton(onClick = { onOpenLink("https://swarvahak.udaan-visuals.workers.dev/docs") }) { Text("Setup Guides (ESP32 HFP & Mac Bridge)") }
                    TextButton(onClick = { onOpenLink("https://swarvahak.udaan-visuals.workers.dev/privacy") }) { Text("Privacy Policy") }
                    TextButton(onClick = { onOpenLink("https://swarvahak.udaan-visuals.workers.dev/terms") }) { Text("Terms & Conditions") }
                }
            }
        }
    }
}

@Composable
private fun LiveSimulatorDialog(
    task: ScheduledTask,
    ownerName: String,
    tts: NativeTtsSpeaker,
    onDismiss: () -> Unit,
    onSaveAndClose: (String, List<TranscriptLine>) -> Unit
) {
    val lines = remember { mutableStateListOf(TranscriptLine("assistant", task.script)) }
    var replyText by remember { mutableStateOf("") }
    var whisperText by remember { mutableStateOf("") }
    var pendingWhisper by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(task.id) { tts.speak(task.script, task.languageCode) }

    AlertDialog(
        onDismissRequest = {
            tts.stop()
            onDismiss()
        },
        title = { Text("Live Call Simulator • ${task.recipients.firstOrNull()?.name ?: "Contact"}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                LazyColumn(Modifier.heightIn(max = 220.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(lines) { l ->
                        Text(
                            "${l.speaker.uppercase()}: ${l.text}",
                            fontSize = 12.sp,
                            color = when (l.speaker) {
                                "assistant" -> Emerald
                                "whisper" -> AmberWarn
                                else -> MaterialTheme.colorScheme.onSurface
                            }
                        )
                    }
                }
                OutlinedTextField(
                    value = replyText,
                    onValueChange = { replyText = it },
                    label = { Text("Simulate contact reply") },
                    singleLine = true
                )
                OutlinedTextField(
                    value = whisperText,
                    onValueChange = { whisperText = it },
                    label = { Text("Whisper instruction (silent)") },
                    singleLine = true
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = {
                        if (whisperText.isNotBlank()) {
                            pendingWhisper = whisperText
                            lines.add(TranscriptLine("whisper", whisperText))
                            whisperText = ""
                        }
                        if (replyText.isNotBlank()) {
                            lines.add(TranscriptLine("recipient", replyText))
                            val ai = SmartParser.offlineReply(replyText, ownerName, pendingWhisper)
                            pendingWhisper = null
                            replyText = ""
                            lines.add(TranscriptLine("assistant", ai))
                            tts.speak(ai, task.languageCode)
                        }
                    }) { Text("Send Turn") }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                tts.stop()
                val recLines = lines.filter { it.speaker == "recipient" }.joinToString(" ") { it.text }
                val summary = if (recLines.isBlank()) "Message delivered." else "Contact responded: \"$recLines\""
                onSaveAndClose(summary, lines.toList())
            }) { Text("End & Save") }
        },
        dismissButton = {
            TextButton(onClick = {
                tts.stop()
                onDismiss()
            }) { Text("Cancel") }
        }
    )
}

private fun scheduleLocalAlarm(context: android.content.Context, task: ScheduledTask) {
    val intent = Intent(context, TaskReminderReceiver::class.java).apply {
        putExtra(TaskReminderReceiver.EXTRA_TITLE, "SwarVahak: ${task.title}")
        putExtra(TaskReminderReceiver.EXTRA_SCRIPT, task.script)
        putExtra(TaskReminderReceiver.EXTRA_PHONE, task.recipients.firstOrNull()?.normalizedPhone.orEmpty())
        putExtra(TaskReminderReceiver.EXTRA_WA_TEXT, task.whatsappMessage)
    }
    val pi = PendingIntent.getBroadcast(
        context, task.id.hashCode(), intent,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    val am = context.getSystemService(AlarmManager::class.java)
    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, maxOf(System.currentTimeMillis() + 5000L, task.scheduledEpochMs), pi)
}
