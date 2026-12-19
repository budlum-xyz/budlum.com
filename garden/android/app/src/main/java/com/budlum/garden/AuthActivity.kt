package com.budlum.garden

import android.app.Activity
import android.app.KeyguardManager
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal

/**
 * Shows Android's own confirmation window, the fingerprint or the screen
 * lock, and nothing of its own. The page's guarded calls (the backup words,
 * a transfer, leaving the testnet, a restore) open for a minute after it.
 * Not exported: only the app's own service starts it.
 */
class AuthActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (!keyguard.isDeviceSecure) {
            // No screen lock: nothing can be checked, and the page says so.
            Thread { runCatching { Garden.app(this).authenticated(true) } }.start()
            finish()
            return
        }
        val builder = BiometricPrompt.Builder(this)
            .setTitle(getString(R.string.auth_title))
            .setDescription(getString(R.string.auth_description))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            builder.setDeviceCredentialAllowed(true)
        }
        builder.build().authenticate(
            CancellationSignal(),
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    Thread { runCatching { Garden.app(this@AuthActivity).authenticated(false) } }.start()
                    finish()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    finish()
                }
            },
        )
    }
}
