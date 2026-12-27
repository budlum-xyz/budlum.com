package com.budlum.garden

import com.budlum.garden.drawing.Cells
import com.budlum.garden.drawing.Cubes
import com.budlum.garden.drawing.Curve
import com.budlum.garden.drawing.Dye
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Ink
import com.budlum.garden.drawing.Kind
import com.budlum.garden.drawing.Line
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.P
import com.budlum.garden.drawing.Pose
import com.budlum.garden.drawing.Rig
import com.budlum.garden.drawing.Shape
import com.budlum.garden.drawing.Stand
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.Track
import com.budlum.garden.drawing.Wash
import com.budlum.garden.drawing.flower
import com.budlum.garden.drawing.numberOf
import com.budlum.garden.drawing.opened
import com.budlum.garden.drawing.shine
import com.budlum.garden.drawing.steps
import java.util.Locale
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The app and the page have one ground, one set of colours and one kind of
 * flower, each with its own code. What the page's draws stands in drawing.txt
 * (scripts/garden-drawing.mjs); here the app's draws the same and is held
 * against it, number by number.
 */
class DrawingTest {
    @Test
    fun garden_app_draws_what_the_page_draws() {
        val page = checkNotNull(javaClass.getResource("/drawing.txt")).readText().trim().lines()
        val app = sheet(page.map { it.substringBefore('|') })
        for ((there, here) in page.zip(app)) assertTrue("the page:\n$there\nthe app:\n$here", same(there, here))
        assertEquals("as many of them", page.size, app.size)
    }

    /** Every look the page writes is read, and what nobody writes is the phone's own ground. */
    @Test
    fun garden_app_wears_what_the_page_says() {
        assertEquals(Look(Ground.LIGHT, Ground.DARK, 96), Look.read("light", true))
        assertEquals(Look(Ground.COLORED, Ground.DARK, 276), Look.read("colored-276", false))
        assertEquals(Look(Ground.DARK, Ground.COLORED, 348), Look.read("dark-348-c", false))
        assertEquals(Look(Ground.COLORED, Ground.LIGHT, 96), Look.read("colored-w", false))
        for (word in listOf(null, "", "red", "light-12345", "light-w", "dark-96-x")) {
            assertEquals(Look(Ground.DARK), Look.read(word, true))
            assertEquals(Look(Ground.LIGHT), Look.read(word, false))
        }
    }

    /** As many cubes as fit, none cut: eighteen beside each other on a phone, whatever its size. */
    @Test
    fun garden_cubes_fit_every_screen() {
        for ((width, height, dot) in listOf(Triple(1080, 2340, 2.77f), Triple(720, 1600, 2f), Triple(1440, 3120, 3.5f), Triple(720, 1280, 2f))) {
            val cells = Cells.of(width, height, dot)
            assertEquals(18, cells.columns)
            assertEquals(height.toFloat(), cells.rows * cells.row, 0.01f)
            assertTrue("$width $height: ${cells.cell} ${cells.row}", abs(cells.row / cells.cell - 1) < 0.02)
        }
        assertEquals(39, Cells.of(1080, 2340, 2.77f).rows)
        assertTrue(Cells.of(2560, 1600, 2f).columns >= 32)
    }

    /** Turkish bends a name to say to whom, and leaves alone what is no name. */
    @Test
    fun garden_app_says_to_whom() {
        val names = listOf("Kerem", "Defne", "Umut", "Ay\u015fe", "Ali", "\u00d6yk\u00fc", "Ilg\u0131n", "Kayra", "G\u00fcl")
        assertEquals("Kerem\u2019e Defne\u2019ye Umut\u2019a Ay\u015fe\u2019ye Ali\u2019ye \u00d6yk\u00fc\u2019ye Ilg\u0131n\u2019a Kayra\u2019ya G\u00fcl\u2019e", names.joinToString(" ") { toWhom(it).orEmpty() })
        for (nobody in listOf("", "0xababab...ababab", "Kerem, 0xababab...ababab", "B4", "Krk")) assertEquals(nobody, null, toWhom(nobody))
    }

    /** The same things the page drew, in the same order: what each of them is stands before the line. */
    private fun sheet(asked: List<String>): List<String> {
        val out = mutableListOf<String>()
        val rigs = listOf(Kind(8, Dye.PURPLE), Kind(4, Dye.GREEN), Kind(16, Dye.WHITE)).associate { kind ->
            kind.petals to Rig(kind, Stand(0.95, 170.0)).apply {
                gone()
                grow(0.0)
                blink(2.5)
                nod(3.2)
                leave(5.0)
            }
        }
        val cubes = Cubes(18, 39, 21)
        val sign = Hole(1, 6, 16, 10)
        val open = opened(18, 39, 21)
        cubes.holes(listOf(sign), 0.0)
        for (what in asked.distinct()) {
            val word = what.split(' ')
            fun say(line: String) = out.add("$what|$line")
            when (word[0]) {
                "curve" -> say(TENTHS.joinToString(" ") { n(Curve.valueOf(word[1].uppercase()).at(it), 4) })
                "track" -> {
                    val track = Track(1.0)
                    track.to(0.2, 0.5, 4.0, Curve.B)
                    track.to(0.5, 0.4, -2.0, Curve.IO)
                    track.to(1.4, 0.2, 3.0)
                    say(listOf(0.0, 0.2, 0.3, 0.45, 0.5, 0.6, 0.8, 1.0, 1.45, 2.0).joinToString(" ") { n(track.at(it)) })
                }
                "who" -> {
                    val who = word[1].takeIf { it != "-" }.orEmpty()
                    val kind = Kind.of(who)
                    say("${numberOf(who)} ${kind.petals} ${kind.dye.name.lowercase()} ${numberOf(who) % 6 + 1}")
                }
                "look" -> say(Look.said(word[1].takeIf { it != "-" })?.let { "${it.ground.name.lowercase()} ${it.ink.name.lowercase()} ${it.hue} ${written(it)}" } ?: "-")
                "tone" -> {
                    val colour = Look(Ground.valueOf(word[1].uppercase()), Ground.valueOf(word[2].uppercase()), word[3].toInt()).of(Tone.entries.single { it.says == word[4] })
                    say("${hex(colour)} ${n((colour ushr 24) / 255.0)}")
                }
                "ring" -> say(hex(Look(Ground.LIGHT, Ground.DARK, word[1].toInt()).of(Tone.MAIN)))
                "opened" -> say((0 until 18).joinToString("") { c -> open[word[1].toInt() * 18 + c]?.toString() ?: "." })
                "steps" -> say(steps(what.substringAfter(' ').split(';').map(::hole), 18, 39).joinToString(";") { "${it.column} ${it.row} ${it.columns} ${it.rows}" })
                "cubes" -> {
                    val t = word[1].toDouble()
                    if (word[1] == "1.02") cubes.holes(listOf(sign, Hole(1, 17, 16, 11)), 1.0)
                    if (word[1] == "2.04") cubes.holes(listOf(sign), 2.0)
                    say((0 until 39).joinToString("/") { r -> (0 until 18).joinToString("") { c -> if (cubes.there(r * 18 + c, t)) "#" else "." } })
                }
                "light" -> {
                    if (word[1] == "3.05") cubes.wave(9.4, 20.6, 3.0)
                    say(cubes.light(word[2].toInt(), word[1].toDouble())?.let { "${n(it.alpha)} ${n(it.size)}" } ?: "-")
                }
                "pose" -> say(numbers(rigs.getValue(word[1].toInt()).pose(word[2].toDouble(), 0.7, -1.2)))
                "shine" -> say(shine(rigs.getValue(word[1].toInt()).pose(word[2].toDouble(), 0.7, -1.2), 0.95)?.let { "${point(it.at)} ${n(it.far)}" } ?: "-")
                "flower" -> flower(rigs.getValue(word[1].toInt()).pose(word[2].toDouble(), 0.7, -1.2), 0.95).flatMap(::strokes).forEach(::say)
                else -> error("the app does not know $what")
            }
        }
        return out
    }

    private fun hole(said: String) = said.trim().split(' ').map { it.toInt() }.let { (c, r, w, h) -> Hole(c, r, w, h) }

    private fun written(look: Look): String {
        val own = look.ink == (if (look.ground == Ground.DARK) Ground.LIGHT else Ground.DARK)
        val pen = mapOf(Ground.LIGHT to "w", Ground.DARK to "k", Ground.COLORED to "c")
        return look.ground.name.lowercase() + (if (look.hue == Look.GREEN) "" else "-${look.hue}") + (if (own) "" else "-${pen[look.ink]}")
    }

    private fun numbers(pose: Pose) =
        (listOf(pose.rx, pose.ry, pose.hx, pose.hy, pose.head, pose.there, pose.heart, pose.up, pose.stem, pose.bend, pose.lean) + pose.leaves.flatMap { listOf(it.grown, it.turn) } + pose.bends).joinToString(" ", transform = ::n)

    /** One shape as the strokes the page's canvas gets for it: a line under it, what fills it, and the line inside its edge. */
    private fun strokes(one: Shape): List<String> {
        fun line(kind: String, line: Line) = "$kind|${line.ink.says} ${n(line.wide)}"
        val all = listOfNotNull(one.line?.let { line("line", it) }, "fill|${wash(one.fill)}", one.edge?.let { line("edge", it) })
        return all.map { "$it|${n(one.alpha)}|${one.outline.joinToString(" ", transform = ::point)}" }
    }

    private fun wash(fill: Wash): String {
        fun ink(one: Ink) = one.says
        if (fill.stops.size == 1) return ink(fill.stops[0].second)
        return fill.stops.joinToString(" ") { (at, one) -> "${ink(one)}@${n(at)}" } + " ${point(fill.from)} ${point(fill.to)}"
    }

    private fun point(p: P) = "${n(p.x)} ${n(p.y)}"

    private fun hex(colour: Int) = "#%06x".format(Locale.ROOT, colour and 0xFFFFFF)

    private fun n(value: Double) = n(value, 3)

    private fun n(value: Double, places: Int) = "%.${places}f".format(Locale.ROOT, value)

    /** Numbers may differ by what is lost where they are written down, and nothing else may. */
    private fun same(there: String, here: String): Boolean {
        if (there == here) return true
        // Names and colours are words here, whatever digits they have.
        val (a, b) = there.split(' ', '|') to here.split(' ', '|')
        return a.size == b.size && a.zip(b).all { (one, two) ->
            one == two || run {
                val (x, y) = one.toDoubleOrNull() to two.toDoubleOrNull()
                if (x != null && y != null) abs(x - y) <= 0.03 else one.contains('@') && one.substringBefore('@') == two.substringBefore('@') && abs(one.substringAfter('@').toDouble() - two.substringAfter('@').toDouble()) < 0.001
            }
        }
    }

    private companion object {
        val TENTHS = listOf(0.1, 0.25, 0.4, 0.55, 0.7, 0.85)
    }
}
