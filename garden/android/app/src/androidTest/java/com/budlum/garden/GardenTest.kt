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
import org.junit.Assume.assumeTrue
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

    /** Whether a garden is open that is not the one that was `before`. */
    private fun isAnotherThan(before: Any?) = ask("status").opt("current") != before && isOpen()

    private fun posts(): JSONArray = ask("feed").getJSONArray("posts")

    private fun texts(): List<String> = posts().let { all -> (0 until all.length()).map { all.getJSONObject(it).optString("text") } }

    private fun objectsOf(post: JSONObject) = post.getJSONArray("media").getJSONObject(0).getString("object")

    /** A picture that whoever is on the other side can make too. */
    private val picture = ByteArray(300_000) { (it * 31 % 251).toByte() }

    /**
     * The garden of another phone, by its invite. The computer the emulator
     * runs on is that phone (garden/tests/neighbour.py): two nodes, the second
     * of them inside an Android app, on a network that is not made up.
     */
    @Test
    fun garden_joins_another_phone() {
        val invite = InstrumentationRegistry.getArguments().getString("invite").orEmpty()
        assumeTrue("no other phone is there", invite.isNotEmpty())
        val report = Bundle()
        turnOn()
        val before = ask("status").opt("current")
        ask("garden.join", JSONObject().put("invite", invite))
        report.putString("garden_join_s", seconds("the garden of the invite is open", 240) { isAnotherThan(before) }.toString())
        ask("profile.set", JSONObject().put("name", "Milo"))
        seconds("what was there before", 120) { texts() == listOf("A picture of them", "The first tomatoes are ripe") }
        val path = "/v1/object/" + objectsOf(posts().getJSONObject(0))
        report.putString("garden_fetch_s", seconds("the picture arrives whole", 120) {
            val (found, bytes) = http("GET", path, ByteArray(0))
            found == 200 && bytes.contentEquals(picture)
        }.toString())
        ask("post", JSONObject().put("text", "From a phone"))
        report.putString("garden_joined_post_s", seconds("a post of its own", 180) { "From a phone" in texts() }.toString())

        val members = ask("members").getJSONArray("members")
        val rosa = (0 until members.length()).map(members::getJSONObject).first { it.optString("name") == "Rosa" }.getString("address")
        val chat = ask("chat.open", JSONObject().put("with", JSONArray().put(rosa))).get("session")
        ask("chat.send", JSONObject().put("session", chat).put("text", "Hello Rosa"))
        report.putString("garden_chat_s", seconds("she answers", 120) {
            val chats = ask("chats").getJSONArray("chats")
            (0 until chats.length()).any { chats.getJSONObject(it).optJSONObject("last")?.optString("text") == "Hello Milo" }
        }.toString())
        instrumentation.sendStatus(0, report)
    }

    @Test
    fun garden_lives_on_this_phone() {
        val report = Bundle()
        turnOn()
        val before = ask("status").opt("current")
        ask("garden.found", JSONObject().put("name", "The garden"))
        report.putString("garden_open_s", seconds("the garden is open", 90) { isAnotherThan(before) }.toString())

        ask("profile.set", JSONObject().put("name", "Rosa").put("about", "Tomatoes"))
        ask("post", JSONObject().put("text", "The first tomatoes are ripe"))
        report.putString("garden_post_s", seconds("the first post is in the garden", 120) { posts().length() == 1 }.toString())

        val (status, body) = http("POST", "/v1/upload", picture)
        assertEquals(200, status)
        val upload = JSONObject(String(body)).getJSONObject("result")
        val media = JSONObject().put("upload", upload.getString("upload")).put("type", "image/webp")
            .put("width", 100).put("height", 80).put("bytes", upload.getLong("bytes"))
        ask("post", JSONObject().put("text", "With a picture").put("media", JSONArray().put(media)))
        report.putString("garden_picture_s", seconds("the picture is in the garden", 120) { posts().length() == 2 }.toString())
        val (found, bytes) = http("GET", "/v1/object/" + objectsOf(posts().getJSONObject(0)), ByteArray(0))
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
        val used = Process.getElapsedCpuTime()
        SystemClock.sleep(window)
        val share = (Process.getElapsedCpuTime() - used).toDouble() / window
        report.putString("garden_idle_cpu_share", "%.4f".format(share))
        report.putString("garden_idle_pss_kb", Debug.getPss().toString())
        instrumentation.sendStatus(0, report)
        assertTrue("an idle garden takes $share of a core", share < 0.05)
    }
}
