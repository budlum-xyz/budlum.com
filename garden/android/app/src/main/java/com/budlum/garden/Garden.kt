package com.budlum.garden

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.budlum.garden.ffi.AppHost
import com.budlum.garden.ffi.GardenApp
import com.budlum.garden.ffi.HttpAnswer
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** The one native app object of this process. */
object Garden {
    @Volatile
    private var app: GardenApp? = null

    @Synchronized
    fun app(context: Context): GardenApp {
        app?.let { return it }
        val dir = File(context.noBackupFilesDir, "garden")
        // What this APK knows of the world stands in two files, and no address
        // is written in code: a public testnet, once there is one to name, and
        // the first peers of the open network phones find each other in.
        fun asset(name: String) = context.assets.open(name).bufferedReader().use { it.readText() }
        val made = GardenApp(
            dir.absolutePath, Keys.deviceSecret(context), BuildConfig.VERSION_NAME,
            asset("testnet.json"), asset("meeting.json"), Host(context.applicationContext),
        )
        app = made
        return made
    }

    /** The label for a testnet step code from the native half. */
    fun testnetLabel(context: Context, code: String): String = context.getString(
        when (code) {
            "joining" -> R.string.testnet_joining
            "full" -> R.string.testnet_full
            "off", "exited" -> R.string.testnet_off
            "unreachable" -> R.string.testnet_unreachable
            "waiting_faucet" -> R.string.testnet_waiting_faucet
            "registering" -> R.string.testnet_registering
            "validator" -> R.string.testnet_validator
            "suspended" -> R.string.testnet_suspended
            "exiting" -> R.string.testnet_exiting
            else -> R.string.testnet_looking
        },
    )

    /** What the native half asks of Android: the confirmation window, a notification and HTTPS. */
    private class Host(private val context: Context) : AppHost {
        override fun authenticate() {
            context.startActivity(Intent(context, AuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }

        /** A message or a call while no page is open. A tap opens the page at that chat. */
        override fun notify(session: String, from: String, kind: String, text: String) {
            val manager = context.getSystemService(NotificationManager::class.java)
            val call = kind == "call"
            val channel = if (call) "calls" else "messages"
            manager.createNotificationChannel(
                NotificationChannel(
                    channel,
                    context.getString(if (call) R.string.channel_calls else R.string.channel_messages),
                    if (call) NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_DEFAULT,
                ),
            )
            val open = PendingIntent.getActivity(
                context,
                session.hashCode(),
                PairActivity.own(context, session).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val body = when (kind) {
                "text" -> text
                "voice" -> context.getString(R.string.message_voice)
                "image" -> context.getString(R.string.message_image)
                "call" -> context.getString(R.string.message_call)
                else -> context.getString(R.string.message_file)
            }
            manager.notify(
                session,
                MESSAGE_ID,
                Notification.Builder(context, channel)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle(from)
                    .setContentText(body)
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    // On a locked phone only that something came is shown.
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setCategory(if (call) Notification.CATEGORY_CALL else Notification.CATEGORY_MESSAGE)
                    .apply { if (call) setTimeoutAfter(CALL_MS) }
                    .build(),
            )
        }

        override fun get(url: String): HttpAnswer = request(url, null)

        override fun post(url: String, body: String): HttpAnswer = request(url, body)

        private fun request(url: String, body: String?): HttpAnswer {
            // HTTPS only: the faucet and nothing else, never in clear text.
            if (!url.startsWith("https://")) return HttpAnswer(0.toUShort(), "")
            return runCatching {
                val connection = URL(url).openConnection() as HttpsURLConnection
                connection.connectTimeout = TIMEOUT_MS
                connection.readTimeout = TIMEOUT_MS
                connection.instanceFollowRedirects = false
                if (body != null) {
                    connection.requestMethod = "POST"
                    connection.doOutput = true
                    connection.setRequestProperty("Content-Type", "application/json")
                    connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                }
                val status = connection.responseCode
                val stream = if (status in 200..399) connection.inputStream else connection.errorStream
                val text = stream?.bufferedReader()?.use { it.readText().take(MAX_BODY) } ?: ""
                connection.disconnect()
                HttpAnswer(status.toUShort(), text)
            }.getOrDefault(HttpAnswer(0.toUShort(), ""))
        }
    }

    private const val MESSAGE_ID = 2
    private const val CALL_MS = 45_000L
    private const val TIMEOUT_MS = 15_000
    private const val MAX_BODY = 64 * 1024
}
