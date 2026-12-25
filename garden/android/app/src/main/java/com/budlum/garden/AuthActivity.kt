package com.budlum.garden

import android.app.Activity
import android.app.AlertDialog
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import com.budlum.garden.ffi.Deed
import com.budlum.garden.ffi.GardenApp

/**
 * Shows Android's own confirmation window, the fingerprint or the screen
 * lock, with what the page asks for as its title, and nothing of its own.
 *
 * The user comes here from the notification, whatever was on the screen, and
 * goes back to that when it is done: it is a task of its own. It stays while
 * Android asks for the screen lock on a screen of the system's. Not exported.
 */
class AuthActivity : Activity() {
    private val stop = CancellationSignal()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        shown = this
        Thread {
            val deed = runCatching { Garden.app(this).asked() }.getOrNull()
            runOnUiThread { if (deed == null || isFinishing) leave() else ask(deed) }
        }.start()
    }

    private fun ask(deed: Deed) {
        val what = Garden.deedText(this, deed)
        if (!getSystemService(KeyguardManager::class.java).isDeviceSecure) {
            // No screen lock: nothing can be checked, and the page says so.
            AlertDialog.Builder(this)
                .setTitle(what)
                .setMessage(deed.to)
                .setPositiveButton(R.string.confirm) { _, _ -> answer { it.authenticated(true) } }
                .setNegativeButton(android.R.string.cancel) { _, _ -> answer { it.declined() } }
                .setOnCancelListener { leave() }
                .show()
            return
        }
        val builder = BiometricPrompt.Builder(this).setTitle(what)
        if (deed.to.isNotEmpty()) builder.setSubtitle(deed.to)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            builder.setDeviceCredentialAllowed(true)
        }
        builder.build().authenticate(
            stop,
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = answer { it.authenticated(false) }

                /** The user said no. Anything else that ends the window leaves the notification where it is. */
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) =
                    if (errorCode == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED) answer { it.declined() } else leave()
            },
        )
    }

    private fun answer(say: (GardenApp) -> Unit) {
        Thread { runCatching { say(Garden.app(this)) } }.start()
        leave()
    }

    private fun leave() {
        if (!isFinishing) finishAndRemoveTask()
    }

    override fun onDestroy() {
        if (shown === this) shown = null
        if (isFinishing) stop.cancel()
        super.onDestroy()
    }

    companion object {
        @Volatile
        private var shown: AuthActivity? = null

        fun of(context: Context): Intent = Intent(context, AuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        /** Nothing is asked any longer. */
        fun close() {
            shown?.let { it.runOnUiThread { it.leave() } }
        }
    }
}
