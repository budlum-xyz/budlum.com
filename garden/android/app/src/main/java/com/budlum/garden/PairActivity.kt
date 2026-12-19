package com.budlum.garden

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast

/**
 * Opened by the site's pairing link, an intent named for this package. The
 * one-time secret goes back only inside the fragment of the site's address,
 * which no server ever receives.
 */
class PairActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = Garden.app(this)
        val url = if (app.isOn()) runCatching { app.pair() }.getOrNull() else null
        if (url == null || !url.startsWith(BuildConfig.SITE_ORIGIN + "/garden/#paired=")) {
            Toast.makeText(this, R.string.pair_off, Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java))
        } else {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE))
        }
        finish()
    }
}
