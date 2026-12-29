package com.swarvahak.app.notifications

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import com.swarvahak.app.MainActivity
import com.swarvahak.app.SwarVahakApp
import java.net.URLEncoder

class TaskReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "SwarVahak Reminder"
        val script = intent.getStringExtra(EXTRA_SCRIPT).orEmpty()
        val phone = intent.getStringExtra(EXTRA_PHONE).orEmpty()
        val waText = intent.getStringExtra(EXTRA_WA_TEXT).ifNullOrBlank(script)

        val openApp = PendingIntent.getActivity(
            context, 0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))
        val dialPending = PendingIntent.getActivity(
            context, 1, dialIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val digits = phone.filter { it.isDigit() }
        val encoded = URLEncoder.encode(waText, "UTF-8")
        val waIntent = Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$digits?text=$encoded"))
        val waPending = PendingIntent.getActivity(
            context, 2, waIntent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val notif = NotificationCompat.Builder(context, SwarVahakApp.CHANNEL_REMINDERS)
            .setSmallIcon(android.R.drawable.ic_menu_call)
            .setContentTitle(title)
            .setContentText(script)
            .setStyle(NotificationCompat.BigTextStyle().bigText(script))
            .setContentIntent(openApp)
            .setAutoCancel(true)
            .addAction(android.R.drawable.ic_menu_call, "Call SIM", dialPending)
            .addAction(android.R.drawable.ic_menu_send, "WhatsApp", waPending)
            .build()

        context.getSystemService(NotificationManager::class.java)
            .notify((System.currentTimeMillis() and 0xFFFF).toInt(), notif)
    }

    private fun String?.ifNullOrBlank(fallback: String): String =
        if (this.isNullOrBlank()) fallback else this

    companion object {
        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_SCRIPT = "extra_script"
        const val EXTRA_PHONE = "extra_phone"
        const val EXTRA_WA_TEXT = "extra_wa_text"
    }
}
