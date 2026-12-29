package com.budlum.garden

import android.net.ConnectivityManager
import android.os.Bundle
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.budlum.garden.ffi.AppHost
import com.budlum.garden.ffi.Deed
import com.budlum.garden.ffi.GardenApp
import com.budlum.garden.ffi.HttpAnswer
import java.io.File
import org.json.JSONObject
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The way to phones on other networks, from inside Android: its name servers
 * and what it lets an app do with sockets. The network out there is other
 * people's, so a day on which nobody answers skips the test and fails nothing.
 */
@RunWith(AndroidJUnit4::class)
class OpenNetworkTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext

    /** A phone that shows nothing and confirms nothing. */
    private class Quiet : AppHost {
        override fun authenticate(deed: Deed) = Unit
        override fun near(listens: Boolean) = Unit
        override fun settled() = Unit
        override fun get(url: String) = HttpAnswer(0.toUShort(), "")
        override fun notify(session: String, who: String, from: String, kind: String, text: String) = Unit
        override fun post(url: String, body: String) = HttpAnswer(0.toUShort(), "")
    }

    @Test
    fun garden_is_met_in_the_open_network() {
        fun asset(name: String) = instrumentation.context.assets.open(name).bufferedReader().use { it.readText() }
        val app = GardenApp(
            File(context.noBackupFilesDir, "away").absolutePath, "the-secret-of-a-phone-that-is-only-a-test",
            BuildConfig.VERSION_NAME, asset("testnet.json"), asset("meeting.json"), Quiet(),
        )
        app.switchOn()
        try {
            val door = Door(app.pair())
            // Not into the testnet: what is there is people's.
            door.ask("testnet.set", JSONObject().put("serve", false))
            val network = context.getSystemService(ConnectivityManager::class.java)
            val names = network.getLinkProperties(network.activeNetwork)?.dnsServers.orEmpty().mapNotNull { it.hostAddress }
            app.networkChanged(names)
            door.ask("garden.found", JSONObject().put("name", "Away"))
            val began = SystemClock.elapsedRealtime()
            var relays = 0
            while (relays == 0 && SystemClock.elapsedRealtime() - began < 240_000) {
                Thread.sleep(1_000)
                relays = door.ask("status").optJSONObject("wide")?.optInt("relays") ?: 0
            }
            val report = Bundle()
            report.putString("garden_open_network_relays", relays.toString())
            report.putString("garden_open_network_s", ((SystemClock.elapsedRealtime() - began) / 1000).toString())
            report.putString("garden_open_network_names", names.joinToString(" "))
            instrumentation.sendStatus(0, report)
            assumeTrue("nobody in the open network answered", relays > 0)
        } finally {
            app.switchOff()
            app.close()
        }
    }
}
