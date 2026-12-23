package com.budlum.garden

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Starts the service again after a reboot when the switch was left on. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        // Null when the receiver is called and not sent to: a test does that.
        val pending: PendingResult? = goAsync()
        Thread {
            try {
                if (Garden.app(context).startOnBoot()) GardenService.start(context)
            } finally {
                pending?.finish()
            }
        }.start()
    }
}
