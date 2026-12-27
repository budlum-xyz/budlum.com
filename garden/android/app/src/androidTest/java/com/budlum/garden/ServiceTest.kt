package com.budlum.garden

import android.content.Intent
import android.os.Bundle
import android.os.Debug
import android.os.Process
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ServiceTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    private fun waitFor(ms: Long, check: () -> Boolean): Boolean {
        val end = SystemClock.elapsedRealtime() + ms
        while (SystemClock.elapsedRealtime() < end) {
            if (check()) return true
            Thread.sleep(200)
        }
        return check()
    }

    @Test
    fun garden_service_returns_after_reboot() {
        val app = Garden.app(context)
        app.switchOn()
        GardenService.stop(context)
        assertTrue("the service is gone", waitFor(5_000) { !GardenService.running })
        // The system's boot broadcast, delivered to the receiver as the
        // system delivers it after a reboot.
        BootReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
        assertTrue("the service is back", waitFor(15_000) { GardenService.running })
        // Switched off, a reboot brings nothing back.
        app.switchOff()
        GardenService.stop(context)
        assertTrue("the service is gone again", waitFor(5_000) { !GardenService.running })
        BootReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
        Thread.sleep(3_000)
        assertFalse("a reboot brings nothing back", GardenService.running)
        // Nor does a service that Android starts again by itself: it ends, and
        // the switch stays as its user left it.
        GardenService.start(context)
        Thread.sleep(3_000)
        assertFalse("the service ends", GardenService.running)
        assertFalse("the switch stays off", app.isOn())
    }

    /**
     * The phone's duty with the switch on, measured on this device: the
     * process's CPU time over a three minute window, reported to the runner.
     * The budget is a tenth of one core.
     */
    @Test
    fun garden_testnet_duty_stays_in_budget() {
        val app = Garden.app(context)
        app.switchOn()
        GardenService.start(context)
        assertTrue(waitFor(15_000) { GardenService.running })
        val window = 3 * 60 * 1000L
        val cpuStart = Process.getElapsedCpuTime()
        val memStart = Debug.getPss()
        SystemClock.sleep(window)
        val cpuMs = Process.getElapsedCpuTime() - cpuStart
        val memEnd = Debug.getPss()
        val share = cpuMs.toDouble() / window
        val report = Bundle().apply {
            putString("garden_duty_cpu_ms", cpuMs.toString())
            putString("garden_duty_window_ms", window.toString())
            putString("garden_duty_cpu_share", "%.4f".format(share))
            putString("garden_duty_pss_kb_start", memStart.toString())
            putString("garden_duty_pss_kb_end", memEnd.toString())
        }
        InstrumentationRegistry.getInstrumentation().sendStatus(0, report)
        app.switchOff()
        GardenService.stop(context)
        assertTrue("cpu share $share over the window", share < 0.10)
    }
}
