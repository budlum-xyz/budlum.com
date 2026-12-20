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
 * which no server ever receives, and only to a browser: the one that opened
 * the link when it is a browser, otherwise the phone's default browser. An
 * app that claims only budlum.com addresses is not a browser and never
 * receives the secret.
 */
class PairActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = Garden.app(this)
        val browser = browser()
        val url = if (app.isOn() && browser != null) runCatching { app.pair() }.getOrNull() else null
        if (url == null || browser == null || !url.startsWith(BuildConfig.SITE_ORIGIN + "/garden/#paired=")) {
            Toast.makeText(this, if (browser == null) R.string.pair_no_browser else R.string.pair_off, Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java))
        } else {
            startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    .addCategory(Intent.CATEGORY_BROWSABLE)
                    .setPackage(browser),
            )
        }
        finish()
    }

    /** The package to answer: the calling browser, else the default browser, else any browser, else none. */
    private fun browser(): String? {
        // Any https address: a browser opens it, an app claiming one site does not.
        val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://127.0.0.1/")).addCategory(Intent.CATEGORY_BROWSABLE)
        val browsers = packageManager.queryIntentActivities(probe, PackageManager.MATCH_ALL)
            .map { it.activityInfo.packageName }
            .toSet()
        val caller = referrer?.takeIf { it.scheme == "android-app" }?.host
        if (caller != null && caller in browsers) return caller
        val default = packageManager.resolveActivity(probe, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
        return default?.takeIf { it in browsers } ?: browsers.minOrNull()
    }
}
