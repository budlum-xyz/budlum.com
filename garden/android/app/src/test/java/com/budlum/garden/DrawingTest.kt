package com.budlum.garden

import com.budlum.garden.drawing.Box
import com.budlum.garden.drawing.Fill
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Ink
import com.budlum.garden.drawing.Living
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.P
import com.budlum.garden.drawing.Person
import com.budlum.garden.drawing.Pose
import com.budlum.garden.drawing.Shape
import com.budlum.garden.drawing.flower
import com.budlum.garden.drawing.hsl
import com.budlum.garden.drawing.laid
import com.budlum.garden.drawing.land
import com.budlum.garden.drawing.meadow
import com.budlum.garden.drawing.spots
import com.budlum.garden.drawing.stands
import com.budlum.garden.drawing.turns
import java.util.Locale
import kotlin.math.abs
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
        assertEquals("as many shapes", page.size, app.size)
        for ((there, here) in page.zip(app)) assertTrue("the page:\n$there\nthe app:\n$here", same(there, here))
    }

    /** Every look the page writes is read, and what nobody writes is the phone's own ground. */
    @Test
    fun garden_app_wears_what_the_page_says() {
        assertEquals(Look(Ground.LIGHT, 96, Ground.DARK), Look.read("light", true))
        assertEquals(Look(Ground.COLORED, 276, Ground.LIGHT), Look.read("colored-276", false))
        assertEquals(Look(Ground.DARK, 348, Ground.COLORED), Look.read("dark-348-c", false))
        assertEquals(Look(Ground.COLORED, 96, Ground.DARK), Look.read("colored-k", false))
        for (word in listOf(null, "", "red", "light-12345", "dark-96-x")) {
            assertEquals(Look(Ground.DARK), Look.read(word, true))
            assertEquals(Look(Ground.LIGHT), Look.read(word, false))
        }
    }

    /** The first round has most of the flowers of a ground, and in all of them each opens once. */
    @Test
    fun garden_ground_opens_every_flower_once() {
        val edges = spots(16, 36)
        val (order, round) = turns(edges)
        assertEquals(edges.sumOf { it.size }, order.size)
        assertEquals(order.size, order.map { it.row to it.column }.toSet().size)
        assertTrue(round > order.size / 2 && round < order.size)
    }

    private fun sheet(): List<String> {
        val out = mutableListOf<String>()
        fun say(what: String, shapes: List<Shape>) = shapes.forEach { one ->
            val line = one.line?.let { "$it ${n(one.wide)}" } ?: "-"
            val ways = one.ways.joinToString("") { way -> all(way.points) + if (way.open) "" else "Z" }
            out += listOf(what, one.name, one.fill?.let(::wash) ?: "-", line, n(one.alpha), ways).joinToString("|")
        }
        fun some(count: Int) = List(count) { Person("p$it", it % 3 != 2) }
        say("land", land())
        say("land growing", land(laid(700.0)))
        val stood = Pose(1000.0, 900.0, 260.0)
        say("flower open 1", flower(stood))
        say("flower open 1 grown 0.3", flower(stood.copy(grown = 0.3)))
        say("flower open 1 grown 0.62", flower(stood.copy(grown = 0.62)))
        say("flower open 0.5 side 20", flower(stood.copy(open = 0.5, side = 20.0)))
        say("flower open 0 turn 12", flower(stood.copy(open = 0.0, turn = 12.0)))
        say("flower open 0.86 side -38 nod 14 lean 0.09 tall 1.8", flower(stood.copy(open = 0.86, side = -38.0, nod = 14.0, lean = 0.09, tall = 1.8)))
        for (count in listOf(0, 1, 2, 3, 4, 5, 9, 18)) for (one in stands(count)) {
            out += "stand $count|" + listOf(one.x, one.y, one.size, one.tall, one.side, one.nod, one.turn).joinToString(" ", transform = ::n)
        }
        val living = Living()
        fun told(now: Int) = living.beings(now.toDouble()).forEach { one ->
            out += "living $now|" + listOf(one.x, one.y, one.size, one.tall, one.lean, one.side, one.nod, one.turn, one.open, one.grown).joinToString(" ", transform = ::n)
        }
        living.set(some(4), 0.0, false, 740.0)
        for (now in listOf(400, 900, 1500, 2200, 3000)) told(now)
        living.set(some(4).map { it.copy(here = it.id != "p1") }, 3100.0, false)
        for (now in 3200 until 24000 step 800) told(now)
        living.set(some(3), 24000.0, false)
        for (now in listOf(24300, 25000, 25600, 26200)) told(now)
        say("meadow", meadow(living.beings(26300.0)))
        spots(16, 36, listOf(Box(1, 2, 15, 32))).forEachIndexed { i, edge -> edge.forEach { out += "spot $i|${it.column} ${it.row} ${n(it.near)}" } }
        for (ground in Ground.entries) for (hue in listOf(96, 276)) for (ink in Ink.entries.sortedBy { "$it," }) {
            out += "paint ${ground.name.lowercase()} $hue $ink|${hex(Look(ground, hue).of(ink))}"
        }
        for ((h, s, l) in listOf(Triple(96, 18.6, 61.0), Triple(272, 18.6, 61.0), Triple(-14, 26.0, 10.0), Triple(348, 30.0, 86.0))) out += "hsl $h ${n(s)} ${n(l)}|${hex(hsl(h.toDouble(), s, l))}"
        return out
    }

    private fun wash(fill: Fill): String {
        if (fill.stops.size == 1) return "${fill.stops[0].second}"
        return fill.stops.joinToString(" ") { (at, ink) -> "$ink@${n(at)}" } + " " + all(listOf(fill.from, fill.to))
    }

    private fun all(points: List<P>) = points.joinToString(" ") { "${n(it.x)} ${n(it.y)}" }

    private fun hex(colour: Int) = "#%06x".format(Locale.ROOT, colour and 0xFFFFFF)

    private fun n(value: Double) = "%.3f".format(Locale.ROOT, value)

    /** Numbers may differ by what the page's rounding does to them, and nothing else may. */
    private fun same(there: String, here: String): Boolean {
        val number = Regex("-?\\d+(\\.\\d+)?")
        if (there.startsWith("paint") || there.startsWith("hsl")) return there.substringAfter('|') == here.substringAfter('|')
        if (number.replace(there, "#") != number.replace(here, "#")) return false
        return number.findAll(there).zip(number.findAll(here)).all { (a, b) -> abs(a.value.toDouble() - b.value.toDouble()) < 0.1 }
    }
}
