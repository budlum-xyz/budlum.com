package com.budlum.garden

import com.budlum.garden.drawing.Curve
import com.budlum.garden.drawing.Face
import com.budlum.garden.drawing.Garden
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Layers
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.P
import com.budlum.garden.drawing.Person
import com.budlum.garden.drawing.Run
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.face
import com.budlum.garden.drawing.gem
import com.budlum.garden.drawing.petals
import com.budlum.garden.drawing.spots
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToLong
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The app and the page draw one garden, each with its own code. What the
 * page's draws stands in drawing.txt (scripts/garden-drawing.mjs); here the
 * app's draws the same and is held against it, point by point.
 */
class DrawingTest {
    @Test
    fun garden_app_draws_what_the_page_draws() {
        val page = checkNotNull(javaClass.getResource("/drawing.txt")).readText().trim().lines()
        val app = sheet()
        assertEquals("as many faces", page.size, app.size)
        for ((there, here) in page.zip(app)) assertTrue("the page:\n$there\nthe app:\n$here", same(there, here))
    }

    private fun sheet(): List<String> {
        val out = mutableListOf<String>()
        fun say(what: String, faces: List<Face>) = faces.forEach { face ->
            val fill = face.fill?.let { wash -> if (wash.stops.size == 1) "${wash.stops[0].tone}" else wash.stops.joinToString(" ") { "${it.tone}@${n(it.at)}" } }
            out += listOf(what, face.name, fill ?: "-", face.line?.let { "${it.first} ${n(it.second)}" } ?: "-", n(face.glow), face.runs.joinToString("", transform = ::path)).joinToString("|")
        }
        fun some(count: Int) = List(count) { Person("p$it", if (it % 3 == 2) 0.0 else 1.0) }
        say("land growing", Garden(Ground.LIGHT).land(Layers(grass = 0.4)))
        say("crowd light 1", Garden(Ground.LIGHT).crowd(some(1), 0.6))
        say("crowd colored 3", Garden(Ground.COLORED).crowd(some(3)))
        say("crowd dark 14", Garden(Ground.DARK).crowd(some(14)))
        say("face", face("ab5"))
        say("gem", gem(2.5, 0.0, 0.0))
        petals(41.2).forEachIndexed { i, one -> out += "petal ${i + 1}|${path(Run(one))}" }
        val cell = 41.2
        out += spots(412.0, 915.0, cell, listOf(Hole(cell, 6 * cell, 9 * cell, 15 * cell))).map { "spot|${n(it.x)} ${n(it.y)} ${n(it.near)}" }.sorted()
        for (look in listOf(Look(Ground.LIGHT, 96), Look(Ground.DARK, 276), Look(Ground.COLORED, 348))) for (ramp in "msni") {
            out += "tones ${look.ground.name.lowercase()} ${look.hue} $ramp|" + (1..9).joinToString(" ") { "%06x".format(look.of(Tone(ramp, it)) and 0xFFFFFF) }
        }
        return out
    }

    /** The numbers of both may differ by what rounding does to them, and nothing else may. */
    private fun same(there: String, here: String): Boolean {
        if (there == here) return true
        val number = Regex("-?\\d+(\\.\\d+)?")
        if (there.startsWith("tones") || number.replace(there, "#") != number.replace(here, "#")) return false
        return number.findAll(there).zip(number.findAll(here)).all { (a, b) -> abs(a.value.toDouble() - b.value.toDouble()) < 0.015 }
    }

    /** A number as the page writes it. */
    private fun n(value: Double): String {
        val r = (value * 100).roundToLong()
        return if (r % 100 == 0L) "${r / 100}" else "${r / 100.0}"
    }

    private fun flat(c: Curve): Boolean {
        val wide = hypot(c.d.x - c.a.x, c.d.y - c.a.y)
        if (wide < 1e-9) return true
        val off = { p: P -> abs((c.d.x - c.a.x) * (p.y - c.a.y) - (c.d.y - c.a.y) * (p.x - c.a.x)) / wide }
        return off(c.b) < 0.004 && off(c.c) < 0.004
    }

    private fun path(run: Run): String {
        var at = run.curves.firstOrNull()?.a ?: return ""
        val out = StringBuilder("M${n(at.x)} ${n(at.y)}")
        for (c in run.curves) {
            if (hypot(c.a.x - at.x, c.a.y - at.y) > 0.01) out.append("L${n(c.a.x)} ${n(c.a.y)}")
            out.append(if (flat(c)) "L${n(c.d.x)} ${n(c.d.y)}" else "C${n(c.b.x)} ${n(c.b.y)} ${n(c.c.x)} ${n(c.c.y)} ${n(c.d.x)} ${n(c.d.y)}")
            at = c.d
        }
        return out.append(if (run.open) "" else "Z").toString()
    }
}
