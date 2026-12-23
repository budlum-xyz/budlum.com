package com.budlum.garden

import java.io.ByteArrayOutputStream
import java.net.Socket
import org.json.JSONObject
import org.junit.Assert.assertEquals

/** The app asked the way the page asks it: over 127.0.0.1, from the site's origin, with the secret of the pairing address. */
class Door(paired: String) {
    private val secret = paired.substringAfter("#paired=")

    fun http(method: String, path: String, body: ByteArray): Pair<Int, ByteArray> =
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

    fun ask(method: String, params: JSONObject = JSONObject()): JSONObject {
        val (status, body) = http("POST", "/v1/call", JSONObject().put("method", method).put("params", params).toString().toByteArray())
        assertEquals("$method: ${String(body)}", 200, status)
        return JSONObject(String(body)).getJSONObject("result")
    }
}
