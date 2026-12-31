package com.budlum.garden

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Person
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.wifi.WifiManager
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Tone
import com.budlum.garden.ffi.AppHost
import com.budlum.garden.ffi.Deed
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

    /** What the page asks the user to confirm, in words. */
    fun deedText(context: Context, deed: Deed): String = when (deed.kind) {
        "send" -> {
            // Turkish bends the name, and an address cannot be bent.
            val turkish = context.resources.configuration.locales[0].language == "tr"
            val whom = if (turkish) toWhom(deed.name) else deed.name.takeUnless { ',' in it }
            if (whom == null) context.getString(R.string.deed_send_plain, deed.amount, deed.name) else context.getString(R.string.deed_send, deed.amount, whom)
        }
        "restore" -> context.getString(R.string.deed_restore)
        "exit" -> context.getString(R.string.deed_exit)
        else -> context.getString(R.string.deed_words)
    }

    /** What the native half asks of Android: the user's yes, a notification and HTTPS. */
    private class Host(private val context: Context) : AppHost {
        private val manager get() = context.getSystemService(NotificationManager::class.java)

        /**
         * Without it Android drops the multicast packets the phones of a
         * garden find each other by on one Wi-Fi. With it the phone wakes for
         * those of every television and speaker there, so it is held only
         * while the native half asks for it.
         */
        private val multicast: WifiManager.MulticastLock? by lazy {
            context.getSystemService(WifiManager::class.java)
                ?.createMulticastLock("garden")
                ?.apply { setReferenceCounted(false) }
        }

        override fun near(listens: Boolean) {
            runCatching { if (listens) multicast?.acquire() else multicast?.release() }
        }

        private fun channel(id: String, name: Int, importance: Int) {
            manager.createNotificationChannel(NotificationChannel(id, context.getString(name), importance))
        }

        /**
         * Something waits for the user. Android lets no app come to the front
         * by itself, so a notification says it, over whatever is on the
         * screen, and a tap on it leads to the confirmation. Where this app is
         * in front already the way is shorter.
         */
        override fun authenticate(deed: Deed) {
            channel(CONFIRM, R.string.channel_confirm, NotificationManager.IMPORTANCE_HIGH)
            val open = PendingIntent.getActivity(context, 0, AuthActivity.of(context), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val notification = Notification.Builder(context, CONFIRM)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(look().of(Tone.MAIN))
                .setContentTitle(deedText(context, deed))
                .setContentText(context.getString(R.string.confirm_tap))
                .setContentIntent(open)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setTimeoutAfter(CONFIRM_MS)
                .build()
            manager.notify(CONFIRM, CONFIRM_ID, notification)
            if (MainActivity.front) context.startActivity(AuthActivity.of(context))
        }

        override fun settled() {
            manager.cancel(CONFIRM, CONFIRM_ID)
            AuthActivity.close()
        }

        /** The look the user chose on the page. */
        private fun look(): Look = context.look(runCatching { app(context).shown().look }.getOrNull())

        /** A message or a call while no page is open. A tap opens the page at that chat. */
        override fun notify(session: String, who: String, from: String, kind: String, text: String) {
            val call = kind == "call"
            val channel = if (call) "calls" else "messages"
            channel(channel, if (call) R.string.channel_calls else R.string.channel_messages, if (call) NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_DEFAULT)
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
                "later" -> context.getString(R.string.message_later)
                else -> context.getString(R.string.message_file)
            }
            val look = look()
            val face = Icon.createWithBitmap(Face(context, who, from, group = false).picture(look, (FACE_DP * context.resources.displayMetrics.density).toInt()))
            val person = Person.Builder().setKey(who).setName(from).setIcon(face).build()
            val me = Person.Builder().setName(context.getString(R.string.app_name)).build()
            manager.notify(
                session,
                MESSAGE_ID,
                Notification.Builder(context, channel)
                    .setSmallIcon(R.drawable.ic_notification)
                    .setColor(look.of(Tone.MAIN))
                    .setLargeIcon(face)
                    .setContentTitle(from)
                    .setContentText(body)
                    .setStyle(Notification.MessagingStyle(me).addMessage(body, System.currentTimeMillis(), person))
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
    private const val CONFIRM_ID = 3
    private const val CONFIRM = "confirm"
    private const val CONFIRM_MS = 300_000L
    private const val FACE_DP = 48
    private const val CALL_MS = 45_000L
    private const val TIMEOUT_MS = 15_000
    private const val MAX_BODY = 64 * 1024
}
