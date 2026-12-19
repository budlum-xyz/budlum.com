package com.budlum.garden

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
        // The testnet as this APK describes it; no endpoint is written in code.
        val network = context.assets.open("testnet.json").bufferedReader().use { it.readText() }
        val made = GardenApp(dir.absolutePath, Keys.deviceSecret(context), BuildConfig.VERSION_NAME, network, Host(context.applicationContext))
        app = made
        return made
    }

    /** The label for a testnet step code from the native half. */
    fun testnetLabel(context: Context, code: String): String = context.getString(
        when (code) {
            "unreachable" -> R.string.testnet_unreachable
            "waiting_faucet" -> R.string.testnet_waiting_faucet
            "registering" -> R.string.testnet_registering
            "validator" -> R.string.testnet_validator
            "suspended" -> R.string.testnet_suspended
            "exiting" -> R.string.testnet_exiting
            "exited" -> R.string.testnet_exited
            else -> R.string.testnet_not_open
        },
    )

    /** What the native half asks of Android: the confirmation window and HTTPS. */
    private class Host(private val context: Context) : AppHost {
        override fun authenticate() {
            context.startActivity(Intent(context, AuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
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

    private const val TIMEOUT_MS = 15_000
    private const val MAX_BODY = 64 * 1024
}
