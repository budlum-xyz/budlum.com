package com.budlum.garden

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.widget.Toast

/**
 * Opened by the site's pairing link, an intent named for this package. The
 * one-time secret goes back only inside the fragment of the site's address,
 * which no server ever receives. Android's system chooser asks the user which
 * HTTPS app should receive it; no package is trusted just because it claims a
 * generic HTTPS intent filter.
 */
class PairActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = Garden.app(this)
        val hasHttpsHandler = canOpenHttps()
        val url = if (app.isOn() && hasHttpsHandler) runCatching { app.pair() }.getOrNull() else null
        if (url == null || !hasHttpsHandler || !url.startsWith(BuildConfig.SITE_ORIGIN + "/garden/#paired=")) {
            Toast.makeText(this, if (!hasHttpsHandler) R.string.pair_no_browser else R.string.pair_off, Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java))
        } else {
            val pairingLink = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                .addCategory(Intent.CATEGORY_BROWSABLE)
            startActivity(Intent.createChooser(pairingLink, null))
        }
        finish()
    }

    /** Check that Android has a visible HTTPS handler; the chooser still lets the user choose. */
    private fun canOpenHttps(): Boolean {
        val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://127.0.0.1/"))
            .addCategory(Intent.CATEGORY_BROWSABLE)
        return packageManager.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty()
    }
}
