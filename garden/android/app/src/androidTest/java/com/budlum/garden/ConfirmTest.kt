package com.budlum.garden

import android.Manifest
import android.app.ActivityOptions
import android.app.Notification
import android.app.NotificationManager
import android.os.Build
import android.os.SystemClock
import android.service.notification.StatusBarNotification
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * What only the user may do, from the page's question to the user's yes, with
 * the app nowhere on the screen: a notification, a tap on it, a confirmation,
 * and the page has its answer.
 */
@RunWith(AndroidJUnit4::class)
class ConfirmTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val manager = context.getSystemService(NotificationManager::class.java)
    private lateinit var door: Door

    @Before
    fun on() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, Manifest.permission.POST_NOTIFICATIONS)
        }
        Garden.app(context).switchOn()
        GardenService.start(context)
        door = Door(Garden.app(context).pair())
    }

    @After
    fun off() {
        Garden.app(context).switchOff()
        GardenService.stop(context)
    }

    private fun <T : Any> wait(what: String, look: () -> T?): T {
        val end = SystemClock.elapsedRealtime() + 20_000
        while (SystemClock.elapsedRealtime() < end) {
            look()?.let { return it }
            Thread.sleep(200)
        }
        throw AssertionError("not within 20 s: $what; on the screen is ${seen()}")
    }

    private fun words(): JSONObject {
        val (_, body) = door.http("POST", "/v1/call", """{"method":"wallet.words","params":{}}""".toByteArray())
        return JSONObject(String(body))
    }

    private fun refusal() = words().optJSONObject("error")?.optString("code")

    private fun asked(): StatusBarNotification? = manager.activeNotifications.firstOrNull { it.tag == "confirm" }

    /** A finger on the notification. It opens the app over whatever is on the screen, and since Android 14 whoever sends it has to allow that, as the phone's own bar does. */
    private fun touch(said: Notification) {
        @Suppress("DEPRECATION")
        val allowed = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) null else ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
        said.contentIntent.send(context, 0, null, null, null, null, allowed)
    }

    /** What is on the screen, for whoever reads why something was not found there. */
    private fun seen(): String {
        val root = instrumentation.uiAutomation.rootInActiveWindow ?: return "nothing"
        fun words(node: AccessibilityNodeInfo): List<String> = listOfNotNull(node.text?.toString()) + (0 until node.childCount).mapNotNull { node.getChild(it) }.flatMap(::words)
        return "${root.packageName}: ${words(root).joinToString(", ")}"
    }

    /** A button of the screen that asks. The emulator has no screen lock, so nothing of the system's follows. Where the screen it was on has left under the finger it is looked for again. */
    private fun press(label: String) {
        wait("the button that says $label") {
            val button = instrumentation.uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText(label)?.firstOrNull { it.isClickable && it.text?.toString().equals(label, ignoreCase = true) }
            if (button?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true) true else null
        }
    }

    @Test
    fun garden_confirms_with_the_app_in_the_background() {
        assertFalse("no screen of the app is there", MainActivity.front)
        assertEquals("auth_required", refusal())
        val said = wait("the phone says what is asked", ::asked).notification
        assertEquals(context.getString(R.string.deed_words), said.extras.getCharSequence(Notification.EXTRA_TITLE).toString())
        assertEquals("the page asks again and the user is not", "auth_required", refusal())
        assertEquals(1, manager.activeNotifications.count { it.tag == "confirm" })
        touch(said)
        press(context.getString(R.string.confirm))
        val answer = wait("the page has its answer") { words().optJSONObject("result") }
        assertEquals(24, answer.getJSONArray("words").length())
        assertFalse("nothing was checked, and the page says so", answer.getBoolean("checked"))
        wait("nothing is asked any longer") { if (asked() == null) true else null }

        // One yes is for one time. The next is asked again, and may be a no.
        assertEquals("auth_required", refusal())
        touch(wait("the phone says it again", ::asked).notification)
        press(context.getString(R.string.decline))
        wait("the page is told") { if (refusal() == "auth_refused") true else null }
        wait("and the notification is gone") { if (asked() == null) true else null }
        assertNull(Garden.app(context).asked())
    }
}
