package com.budlum.garden

import android.content.Context
import com.budlum.garden.ffi.GardenApp
import java.io.File

/** The one native app object of this process. */
object Garden {
    @Volatile
    private var app: GardenApp? = null

    @Synchronized
    fun app(context: Context): GardenApp {
        app?.let { return it }
        val dir = File(context.noBackupFilesDir, "garden")
        val made = GardenApp(dir.absolutePath, Keys.deviceSecret(context), BuildConfig.VERSION_NAME)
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
}
