package com.budlum.garden

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Keeps the switch's work alive: the listener and the nodes run while this
 * foreground service runs, and stop with it.
 */
class GardenService : Service() {
    private var ticker: ScheduledExecutorService? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTIFICATION_ID, notification(getString(R.string.testnet_not_open)), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        val app = Garden.app(this)
        val worker = ticker ?: Executors.newSingleThreadScheduledExecutor().also { ticker = it }
        worker.execute {
            runCatching { app.switchOn() }.onFailure { stopSelf() }
        }
        worker.scheduleWithFixedDelay({
            val code = runCatching { app.tick() }.getOrDefault("error")
            if (code == "off") {
                stopSelf()
            } else {
                getSystemService(NotificationManager::class.java)
                    .notify(NOTIFICATION_ID, notification(Garden.testnetLabel(this, code)))
            }
        }, TICK_SECONDS, TICK_SECONDS, TimeUnit.SECONDS)
        running = true
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        ticker?.shutdownNow()
        ticker = null
        super.onDestroy()
    }

    private fun notification(testnet: String): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.notification_on))
            .setContentText(getString(R.string.notification_testnet, testnet))
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    companion object {
        private const val CHANNEL = "garden"
        private const val NOTIFICATION_ID = 1
        private const val TICK_SECONDS = 60L

        @Volatile
        var running: Boolean = false
            private set

        fun start(context: Context) {
            context.startForegroundService(Intent(context, GardenService::class.java))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, GardenService::class.java))
        }
    }
}
