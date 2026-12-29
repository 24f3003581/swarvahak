package com.swarvahak.app.telecom

import android.app.Notification
import android.app.Service
import android.content.Intent
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.swarvahak.app.SwarVahakApp

/**
 * Native Foreground Service keeping low-latency audio routing (Bluetooth HFP/SCO or Speaker)
 * alive during active SwarVahak AI bridge calls.
 */
class CallBridgeForegroundService : Service() {
    private var audioManager: AudioManager? = null

    override fun onCreate() {
        super.onCreate()
        audioManager = getSystemService(AudioManager::class.java)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val label = intent?.getStringExtra(EXTRA_LABEL) ?: "SwarVahak call bridge active"
        val notification: Notification = NotificationCompat.Builder(this, SwarVahakApp.CHANNEL_BRIDGE)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("SwarVahak")
            .setContentText(label)
            .setOngoing(true)
            .build()

        startForeground(NOTIFICATION_ID, notification)
        routeAudioToBluetoothScoIfAvailable()
        return START_NOT_STICKY
    }

    private fun routeAudioToBluetoothScoIfAvailable() {
        val am = audioManager ?: return
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val btSco = am.availableCommunicationDevices.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
            }
            if (btSco != null) am.setCommunicationDevice(btSco)
        } else {
            @Suppress("DEPRECATION")
            am.startBluetoothSco()
        }
    }

    override fun onDestroy() {
        val am = audioManager
        if (am != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                am.clearCommunicationDevice()
            } else {
                @Suppress("DEPRECATION")
                am.stopBluetoothSco()
            }
            am.mode = AudioManager.MODE_NORMAL
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val EXTRA_LABEL = "extra_label"
        private const val NOTIFICATION_ID = 4102
    }
}
