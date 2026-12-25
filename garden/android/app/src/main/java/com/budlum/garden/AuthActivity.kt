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
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.budlum.garden.drawing.Look
import com.budlum.garden.ffi.Deed
import com.budlum.garden.ffi.GardenApp

/**
 * What the page asks for, on the app's own ground, and over it Android's own
 * confirmation window: the fingerprint or the screen lock.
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
            val app = Garden.app(this)
            val deed = runCatching { app.asked() }.getOrNull()
            val look = look(runCatching { app.shown().look }.getOrNull())
            runOnUiThread { if (deed == null || isFinishing) leave() else ask(deed, look) }
        }.start()
    }

    /** How much and for whom, or in a word what else it is. */
    private fun show(deed: Deed, what: String, look: Look) {
        val words = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }
        fun say(text: String, size: Float, colour: Int, font: Int) = words.addView(
            TextView(this).apply {
                this.text = text
                textSize = size
                gravity = Gravity.CENTER_HORIZONTAL
                typeface = resources.getFont(font)
                setTextColor(colour)
            },
        )
        val sends = deed.kind == "send"
        if (sends) say(deed.amount, 44f, look.ink, R.font.budlum) else say(what, 20f, look.ink, R.font.bricolage)
        if (sends) say("BUD", 13f, look.soft, R.font.bricolage)
        if (deed.to.isNotEmpty()) say(deed.to, 18f, look.ink, R.font.bricolage)
        val room = FrameLayout(this)
        room.addView(FieldView(this).apply { this.look = look }, MATCH_PARENT, MATCH_PARENT)
        val place = FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)
        place.topMargin = resources.displayMetrics.heightPixels / 4
        room.addView(words, place)
        setContentView(room)
        wear(look)
    }

    private fun ask(deed: Deed, look: Look) {
        val what = Garden.deedText(this, deed)
        show(deed, what, look)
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
