package com.swarvahak.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class SwarVahakApp : Application() {
    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_REMINDERS,
                    "Scheduled AI Calls & WhatsApp",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply { description = "Fires when a scheduled call or WhatsApp message is due." }
            )
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_BRIDGE,
                    "Live Call & HFP Bridge",
                    NotificationManager.IMPORTANCE_LOW
                ).apply { description = "Keeps low-latency audio routing alive during active calls." }
            )
        }
    }

    companion object {
        const val CHANNEL_REMINDERS = "swarvahak_reminders"
        const val CHANNEL_BRIDGE = "swarvahak_bridge"
    }
}
