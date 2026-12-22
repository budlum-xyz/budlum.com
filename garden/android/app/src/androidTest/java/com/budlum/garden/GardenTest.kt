package com.budlum.garden

import android.os.Bundle
import android.os.Debug
import android.os.Process
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import java.net.Socket
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * A garden on this device, asked the way the page asks: over 127.0.0.1, from
 * the site's origin, with the secret of the pairing address.
 */
@RunWith(AndroidJUnit4::class)
class GardenTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private lateinit var secret: String

    private fun turnOn() {
        Garden.app(context).switchOn()
        GardenService.start(context)
        secret = Garden.app(context).pair().substringAfter("#paired=")
    }

    private fun turnOff() {
        Garden.app(context).switchOff()
        GardenService.stop(context)
    }

    @After
    fun off() = turnOff()

    private fun http(method: String, path: String, body: ByteArray): Pair<Int, ByteArray> =
        Socket("127.0.0.1", 47613).use { socket ->
            socket.soTimeout = 90_000
            val head = "$method $path HTTP/1.1\r\nHost: 127.0.0.1:47613\r\nOrigin: https://budlum.com\r\n" +
                "Authorization: Bearer $secret\r\nContent-Type: application/json\r\n" +
                "Content-Length: ${body.size}\r\nConnection: close\r\n\r\n"
            socket.getOutputStream().apply {
                write(head.toByteArray())
                write(body)
                flush()
            }
            val raw = ByteArrayOutputStream().also { socket.getInputStream().copyTo(it) }.toByteArray()
            val split = (0..raw.size - 4).first { i -> raw[i] == 13.toByte() && raw[i + 1] == 10.toByte() && raw[i + 2] == 13.toByte() && raw[i + 3] == 10.toByte() }
            String(raw, 0, split).split(" ")[1].toInt() to raw.copyOfRange(split + 4, raw.size)
        }

    private fun ask(method: String, params: JSONObject = JSONObject()): JSONObject {
        val (status, body) = http("POST", "/v1/call", JSONObject().put("method", method).put("params", params).toString().toByteArray())
        assertEquals("$method: ${String(body)}", 200, status)
        return JSONObject(String(body)).getJSONObject("result")
    }

    private fun seconds(what: String, atMost: Long, check: () -> Boolean): Double {
        val start = SystemClock.elapsedRealtime()
        while (SystemClock.elapsedRealtime() - start < atMost * 1000) {
            if (check()) return (SystemClock.elapsedRealtime() - start) / 1000.0
            Thread.sleep(300)
        }
        throw AssertionError("not within $atMost s: $what\n${ask("status")}")
    }

    private fun isOpen() = ask("status").optJSONObject("garden")?.optString("state") == "open"

    private fun posts(): JSONArray = ask("feed").getJSONArray("posts")

    @Test
    fun garden_lives_on_this_phone() {
        val report = Bundle()
        turnOn()
        ask("garden.found", JSONObject().put("name", "The garden"))
        report.putString("garden_open_s", seconds("the garden is open", 90, ::isOpen).toString())

        ask("profile.set", JSONObject().put("name", "Rosa").put("about", "Tomatoes"))
        ask("post", JSONObject().put("text", "The first tomatoes are ripe"))
        report.putString("garden_post_s", seconds("the first post is in the garden", 120) { posts().length() == 1 }.toString())

        val picture = ByteArray(300_000) { (it * 31 % 251).toByte() }
        val (status, body) = http("POST", "/v1/upload", picture)
        assertEquals(200, status)
        val upload = JSONObject(String(body)).getJSONObject("result")
        val media = JSONObject().put("upload", upload.getString("upload")).put("type", "image/webp")
            .put("width", 100).put("height", 80).put("bytes", upload.getLong("bytes"))
        ask("post", JSONObject().put("text", "With a picture").put("media", JSONArray().put(media)))
        report.putString("garden_picture_s", seconds("the picture is in the garden", 120) { posts().length() == 2 }.toString())
        val shared = posts().getJSONObject(0).getJSONArray("media").getJSONObject(0)
        val (found, bytes) = http("GET", "/v1/object/" + shared.getString("object"), ByteArray(0))
        assertEquals(200, found)
        assertArrayEquals(picture, bytes)

        // Off, nothing answers. On again, everything is where it was.
        turnOff()
        assertTrue("nothing listens", runCatching { Socket("127.0.0.1", 47613).close() }.isFailure)
        turnOn()
        report.putString("garden_again_s", seconds("the garden is open again", 90, ::isOpen).toString())
        assertEquals(2, posts().length())

        // What an open garden costs while nobody touches the phone.
        val window = 3 * 60 * 1000L
        val before = Process.getElapsedCpuTime()
        SystemClock.sleep(window)
        val share = (Process.getElapsedCpuTime() - before).toDouble() / window
        report.putString("garden_idle_cpu_share", "%.4f".format(share))
        report.putString("garden_idle_pss_kb", Debug.getPss().toString())
        instrumentation.sendStatus(0, report)
        assertTrue("an idle garden takes $share of a core", share < 0.05)
    }
}
