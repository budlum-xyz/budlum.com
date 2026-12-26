package com.budlum.garden

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import com.budlum.garden.drawing.Tone
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Keeps the switch's work alive: the listener and the nodes run while this
 * foreground service runs, and stop with it. The mobile core's own policy
 * holds here: storage pauses on low battery, on heat and, while the user
 * keeps "only on Wi-Fi", on a metered network. The notification says which.
 */
class GardenService : Service() {
    private var ticker: ScheduledExecutorService? = null

    /**
     * Without it Android drops the multicast packets the phones of a garden
     * find each other by on one Wi-Fi.
     */
    private var multicast: WifiManager.MulticastLock? = null

    /**
     * The phone moves between Wi-Fi and mobile data: the ways to the others
     * are made anew on the network it is on now, which is also asked for names.
     */
    private var moves: ConnectivityManager.NetworkCallback? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val app = Garden.app(this)
        when (intent?.action) {
            ACTION_PAUSE -> userPaused = true
            ACTION_RESUME -> userPaused = false
        }
        startForeground(NOTIFICATION_ID, notification(null), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        if (multicast == null) {
            multicast = applicationContext.getSystemService(WifiManager::class.java)
                ?.createMulticastLock("garden")
                ?.apply { setReferenceCounted(false) }
        }
        val worker = ticker ?: Executors.newSingleThreadScheduledExecutor().also { ticker = it }
        if (moves == null) moves = follow(worker)
        // Only a press in the app turns the switch. After a reboot, or when
        // Android took the app away, the service brings back what the switch
        // says, and it may have been turned off since it was called.
        when (intent?.action) {
            ACTION_ON -> worker.execute { runCatching { app.switchOn() }.onFailure { stopSelf() } }
            null -> worker.execute { runCatching { app.wake() }.onFailure { stopSelf() } }
        }
        worker.execute { step() }
        if (!scheduled) {
            worker.scheduleWithFixedDelay({ step() }, TICK_SECONDS, TICK_SECONDS, TimeUnit.SECONDS)
            scheduled = true
        }
        running = true
        return START_STICKY
    }

    /** Tell the native half of every network the phone comes to, once. */
    private fun follow(worker: ScheduledExecutorService): ConnectivityManager.NetworkCallback {
        val callback = object : ConnectivityManager.NetworkCallback() {
            /** The network it was told of, and this phone's addresses there. */
            private var told: Any? = null

            override fun onLinkPropertiesChanged(network: Network, link: LinkProperties) {
                // Android repeats itself for every small change of a network.
                val names = link.dnsServers.mapNotNull { it.hostAddress }
                val here = Triple(network, link.linkAddresses.map { it.address }.toSet(), names)
                if (here != told) tell(here, names)
            }

            override fun onLost(network: Network) = tell(null, emptyList())

            private fun tell(here: Any?, names: List<String>) {
                told = here
                if (worker.isShutdown) return
                worker.execute {
                    runCatching { Garden.app(this@GardenService).networkChanged(names) }
                    step()
                }
            }
        }
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(callback)
        return callback
    }

    /** One minute of work: the pause policy, then the native tick. */
    private fun step() {
        val app = Garden.app(this)
        val reason = pauseReason(app.wifiOnly())
        runCatching { app.setPaused(reason) }
        // Only while the nodes run: it costs battery.
        runCatching { if (reason == null) multicast?.acquire() else multicast?.release() }
        runCatching { app.tick() }
        // The switch alone ends the service: a testnet the user left is off
        // while the garden goes on.
        if (!app.isOn()) {
            stopSelf()
            return
        }
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(reason))
    }

    /** Why the nodes should pause now, or null to run. */
    private fun pauseReason(wifiOnly: Boolean): String? {
        if (userPaused) return "user"
        val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        // A sticky broadcast read once, with no receiver kept.
        val battery = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(null, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(null, filter)
        }
        val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val plugged = (battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0
        if (!plugged && level >= 0 && scale > 0 && level * 100 / scale < LOW_BATTERY_PERCENT) return "battery"
        val power = getSystemService(PowerManager::class.java)
        if (power.currentThermalStatus >= PowerManager.THERMAL_STATUS_SEVERE) return "heat"
        val connectivity = getSystemService(ConnectivityManager::class.java)
        if (wifiOnly && connectivity.isActiveNetworkMetered) return "metered"
        return null
    }

    override fun onDestroy() {
        running = false
        scheduled = false
        moves?.let { runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it) } }
        moves = null
        ticker?.shutdownNow()
        ticker = null
        runCatching { multicast?.release() }
        multicast = null
        super.onDestroy()
    }

    /** That it runs, and when it is paused, why. A tap leads to the page. */
    private fun notification(paused: String?): Notification {
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, PairActivity.own(this), PendingIntent.FLAG_IMMUTABLE)
        val toggle = Intent(this, GardenService::class.java).setAction(if (paused == "user") ACTION_RESUME else ACTION_PAUSE)
        val action = PendingIntent.getService(this, 1, toggle, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val shown = runCatching { Garden.app(this).shown() }.getOrNull()
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(look(shown?.look).of(Tone.MAIN))
            .setContentTitle(getString(R.string.switch_label))
            .setContentText(paused?.let { getString(pausedText(it)) } ?: shown?.here?.toInt()?.takeIf { it > 0 }?.let { resources.getQuantityString(R.plurals.here, it, it) })
            .setContentIntent(open)
            .setOngoing(true)
            .setShowWhen(false)
            .addAction(Notification.Action.Builder(null, getString(if (paused == "user") R.string.resume else R.string.pause), action).build())
            .build()
    }

    companion object {
        /** Why the nodes are paused, in a word or two. */
        fun pausedText(reason: String): Int = when (reason) {
            "battery" -> R.string.paused_battery
            "heat" -> R.string.paused_heat
            "metered" -> R.string.paused_metered
            else -> R.string.paused_user
        }

        private const val CHANNEL = "garden"
        private const val NOTIFICATION_ID = 1
        private const val TICK_SECONDS = 60L
        private const val LOW_BATTERY_PERCENT = 20
        private const val ACTION_ON = "com.budlum.garden.ON"
        private const val ACTION_PAUSE = "com.budlum.garden.PAUSE"
        private const val ACTION_RESUME = "com.budlum.garden.RESUME"

        @Volatile
        var running: Boolean = false
            private set

        @Volatile
        private var scheduled: Boolean = false

        @Volatile
        private var userPaused: Boolean = false

        /** `pressed` where its user turns the switch on now, and not where it is on already. */
        fun start(context: Context, pressed: Boolean = false) {
            context.startForegroundService(Intent(context, GardenService::class.java).setAction(if (pressed) ACTION_ON else null))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, GardenService::class.java))
        }
    }
}
