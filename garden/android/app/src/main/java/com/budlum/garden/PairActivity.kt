package com.budlum.garden

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.widget.Toast

/**
 * Opens the user's page, paired: from the switch, from a notification, and
 * from the site's own "connect" link, an intent named for this package. The
 * one-time secret travels only inside the fragment of the site's address,
 * which no server ever receives. The page's "confirm" link comes here too,
 * and goes on to what waits for the user, if anything does.
 *
 * It goes straight to the browser the user made their default. When another
 * browser asked, or there is no default, Android's own chooser asks which one
 * should have it: no package is trusted because it claims an address.
 */
class PairActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val browsers = browsers()
        val asked = intent
        val confirms = asked.data?.host == CONFIRM
        Thread {
            val app = Garden.app(this)
            if (confirms) {
                val waits = app.asked() != null
                runOnUiThread {
                    if (waits) startActivity(AuthActivity.of(this))
                    finish()
                }
                return@Thread
            }
            val url = if (browsers.isEmpty() || !app.isOn()) null else runCatching { app.pair() }.getOrNull()
            runOnUiThread { answer(url, browsers, asked) }
        }.start()
    }

    private fun answer(url: String?, browsers: Set<String>, asked: Intent) {
        if (url == null || !url.startsWith(BuildConfig.SITE_ORIGIN + "/garden/#paired=")) {
            Toast.makeText(this, if (browsers.isEmpty()) R.string.pair_no_browser else R.string.pair_off, Toast.LENGTH_LONG).show()
            startActivity(Intent(this, MainActivity::class.java))
        } else {
            val link = Intent(Intent.ACTION_VIEW, Uri.parse(url + carried(asked))).addCategory(Intent.CATEGORY_BROWSABLE)
            val browser = defaultBrowser(browsers)
            val from = referrer?.takeIf { it.scheme == "android-app" }?.host
            val theirs = from == null || from == packageName || from == browser || from !in browsers
            if (browser != null && theirs) startActivity(link.setPackage(browser)) else startActivity(Intent.createChooser(link, null))
        }
        finish()
    }

    /**
     * What the page is to open with: a chat of a notification, or the invite
     * the "connect" link was pressed on. Both are only names to the page: it
     * shows the invite and the user decides there.
     */
    private fun carried(asked: Intent): String {
        val chat = asked.getStringExtra(CHAT)?.takeIf { it.matches(Regex("(0x)?[0-9a-f]{64}")) }
        if (chat != null) return "&chat=$chat"
        val invite = asked.data?.takeIf { it.isHierarchical }?.getQueryParameter("invite")
            ?.takeIf { it.length <= MAX_INVITE && it.matches(Regex("[A-Za-z0-9_-]+")) }
        return if (invite != null) "&invite=$invite" else ""
    }

    /** Every app that opens any https address, not only this site's. */
    private fun browsers(): Set<String> =
        packageManager.queryIntentActivities(anyAddress(), PackageManager.MATCH_ALL).map { it.activityInfo.packageName }.toSet()

    private fun defaultBrowser(browsers: Set<String>): String? =
        packageManager.resolveActivity(anyAddress(), PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName?.takeIf { it in browsers }

    private fun anyAddress() = Intent(Intent.ACTION_VIEW, Uri.parse("https://127.0.0.1/")).addCategory(Intent.CATEGORY_BROWSABLE)

    companion object {
        private const val CHAT = "chat"
        private const val CONFIRM = "yes"
        private const val MAX_INVITE = 16 * 1024

        /** The page of this phone's user, at `chat` when one is named. */
        fun own(context: Context, chat: String? = null): Intent =
            Intent(context, PairActivity::class.java).setAction(Intent.ACTION_MAIN).putExtra(CHAT, chat)
    }
}
