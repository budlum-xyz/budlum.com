package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * The garden: a sparkle of earth that floats, three layers of it, and the
 * flowers of the people in it. src/drawing/island.ts of the page.
 */

/** From the middle to a tip. */
const val REACH = 60.0
private const val PITCH = 37.0
private const val FLOOR = -13.0
private const val TURF = -2.4

/** Whether a place lies on the sparkle, `room` away from its edge. */
private fun inside(x: Double, z: Double, room: Double): Boolean {
    val s = REACH / 12
    val (a, b) = abs(x) to abs(z)
    if (a > REACH - room || b > REACH - room) return false
    val (dx, dz) = 11 * s - a to 11 * s - b
    if (dx < 0) return b < s - room
    if (dz < 0) return a < s - room
    return hypot(dx, dz) > 10 * s + room
}

/** A single blade, one outline of it: grass, and the leaves of what hangs down. */
private fun sprig(eye: Eye, foot: V, out: V, long: Double, wide: Double, rise: Double, bend: Double): Outline {
    val step = long * Petal.LENGTH / 6
    val side = V(out.z, 0.0, -out.x).unit()
    val points = ArrayList<V>(7)
    var p = foot
    for (i in 0..6) {
        points += p
        val a = (rise + bend * (i + 0.5) / 6) * RAD
        p = V(p.x + out.x * cos(a) * step, p.y + sin(a) * step, p.z + out.z * cos(a) * step)
    }
    fun edge(s: Int) = through(
        listOf(0, 2, 4, 6).map { i ->
            val w = sin(i / 6.0 * PI).pow(0.8) * Petal.HALF * wide * long * s
            eye.put(points[i].plus(side, w))
        },
    )
    return edge(1) + edge(-1).back()
}

private fun heap(name: String, all: List<Outline>, tone: Tone, glow: Double = 1.0) =
    if (all.isEmpty()) emptyList() else listOf(Face(name, all.map { Run(it) }, Fill(tone), glow = glow))

/** What the garden is made of on each ground: green on white and on black, white on the coloured one. */
private class Earth(look: Ground) {
    private val white = look == Ground.COLORED
    val grass = if (white) Stuff('i', 5.4, 8.2) else Stuff('m', 3.6, 7.0)
    val soil = if (white) Stuff('s', 2.0, 6.0) else Stuff('s', 2.4, 6.6)
    val base = if (white) Stuff('n', 6.0, 9.4) else Stuff('n', if (look == Ground.DARK) 5.0 else 5.6, 9.4)
    val blades = if (white) listOf(Tone('i', 5), Tone('i', 7), Tone('i', 9)) else listOf(Tone('m', 4), Tone('m', 5), Tone('m', 8))
    val seams = if (white) Tone('s', 2) else Tone('s', 3)
    val pebble = Tone('s', 7)
    val vine = if (white) Tone('s', 3) else Tone('s', 4)
    val leaf = if (white) Tone('i', 6) to Tone('i', 5) else Tone('m', 5) to Tone('m', 4)
}

/** The rim one sees, as places in space with the way out of it there. */
private fun rim(outline: Outline, every: Double): List<Pair<P, P>> {
    val found = mutableListOf<Pair<P, P>>()
    var left = 0.0
    for (c in outline) {
        var was = c.a
        for (i in 1..24) {
            val p = c.at(i / 24.0)
            left -= far(was, p)
            was = p
            if (left <= 0) {
                val d = c.tangent(min(0.98, i / 24.0))
                val l = hypot(d.x, d.y).let { if (it == 0.0) 1.0 else it }
                found += p to P(d.y / l, -d.x / l)
                left += every
            }
        }
    }
    return found
}

/** How much of the soil and of the grass is there: at nothing they have not grown yet, and between they rise. */
class Layers(val soil: Double = 1.0, val grass: Double = 1.0)

private fun soil(eye: Eye, look: Ground, layers: Layers): Pair<List<Face>, List<Face>> {
    val made = Earth(look)
    val outline = sparkle(REACH)
    val chance = Chance(41)
    fun small(k: Double) = outline.moved { p -> P(p.x * k, p.y * k) }
    val below = mutableListOf<Face>()
    val top = mutableListOf<Face>()
    below += body(eye, "base", small(1.0), Plane.ground(FLOOR), 4.0, made.base, 0.965)
    val deep = layers.soil
    if (deep > 0) {
        val up = FLOOR + (TURF - FLOOR) * deep
        below += body(eye, "soil", small(0.99), Plane.ground(up), up - FLOOR + 0.6, made.soil, 0.955)
        // Seams in the earth, and what lies in it.
        val seen = rim(small(0.985), 1.2).filter { (_, out) -> eye.see(V(out.x, 0.0, out.y)).z > 0.12 }
        fun seam(y: Double, k: Double): List<Run> {
            val runs = mutableListOf(mutableListOf<P>())
            seen.forEachIndexed { i, (p, _) ->
                if (i > 0 && far(seen[i - 1].first, p) > 4) runs += mutableListOf<P>()
                if (i % 4 == 0) runs.last() += eye.put(V(p.x * k, y + sin(i * 0.9) * 0.45, p.y * k))
            }
            return runs.filter { it.size > 2 }.map { Run(through(it), open = true) }
        }
        if (deep > 0.6) {
            listOf(0.36 to 0.982, 0.68 to 0.97).forEachIndexed { i, (part, k) ->
                below += Face("soil seam ${i + 1}", seam(up - (up - FLOOR) * part, k), line = made.seams to 0.32 * eye.zoom, glow = 0.7)
            }
            val stones = seen.filter { chance.next() < 0.085 }.map { (p, out) ->
                val y = up - (up - FLOOR) * (0.2 + chance.next() * 0.66)
                val s = 0.5 + chance.next() * 0.75
                val k = 0.99 - 0.035 * ((up - y) / (up - FLOOR)) + 0.004
                val c = V(p.x * k, y, p.y * k)
                val t = V(-out.y, 0.0, out.x)
                fun put(q: P) = eye.put(V(c.x + t.x * q.x, c.y + q.y, c.z + t.z * q.x))
                val corners = listOf(P(-s, 0.0), P(0.0, s * 0.8), P(s, 0.0), P(0.0, -s * 0.8))
                corners.mapIndexed { i, a ->
                    val b = corners[(i + 1) % 4]
                    val (m, n) = put(a) to put(b)
                    val bend = put(P((a.x + b.x) * 0.78, (a.y + b.y) * 0.78))
                    Curve(m, P(m.x + (bend.x - m.x) * 0.75, m.y + (bend.y - m.y) * 0.75), P(n.x + (bend.x - n.x) * 0.75, n.y + (bend.y - n.y) * 0.75), n)
                }
            }
            below += heap("pebbles", stones, made.pebble, 0.55)
        }
    }
    val grass = layers.grass
    if (grass > 0) {
        val y = TURF + 2.4 * grass
        val turf = body(eye, "grass", outline, Plane.ground(y), 2.6 * grass, made.grass, 0.992)
        top += turf.dropLast(1)
        // The light lies on the turf from behind on the left and thins out towards the front.
        val f = made.grass
        val light = between(eye.put(V(-REACH * 0.62, y, -REACH * 0.5)), eye.put(V(REACH * 0.5, y, REACH * 0.66)), f.ramp, listOf(f.to + 0.9, f.to + 0.35, f.to - 0.3, f.to - 1.1))
        top += Face("grass", turf.last().runs, light)
        val blades = List(3) { mutableListOf<Outline>() }
        // The turf hangs over the edge of the earth.
        for ((p, out) in rim(outline, 2.1)) {
            if (eye.see(V(out.x, 0.0, out.y)).z < 0.02) continue
            val a = (chance.next() - 0.5) * 0.9
            val way = V(out.x - out.y * a, 0.0, out.y + out.x * a).unit()
            val long = (0.2 + chance.next() * 0.2) * grass
            blades[if (chance.next() < 0.55) 1 else 0] += sprig(eye, V(p.x * 0.985, y + 0.1, p.y * 0.985), way, long, 1.25, 4.0, -104.0)
        }
        // Tufts of three, thicker towards the arms.
        var (count, tries) = 0 to 0
        while (count < 74 && tries < 900) {
            tries++
            val x = (chance.next() * 2 - 1) * REACH
            val z = (chance.next() * 2 - 1) * REACH
            if (!inside(x, z, 2.2)) continue
            count++
            val first = chance.next() * 360
            val size = (0.14 + chance.next() * 0.13) * grass
            for (j in 0 until 3) {
                val a = (first + j * 120 + chance.next() * 40) * RAD
                blades[2 - j] += sprig(eye, V(x, y, z), V(cos(a), 0.0, sin(a)), size * (1 - j * 0.12), 1.1, 58.0, -46.0)
            }
        }
        top += heap("grass dark", blades[0], made.blades[0]) + heap("grass middle", blades[1], made.blades[1]) + heap("grass light", blades[2], made.blades[2], 0.8)
    }
    return below to top
}

/** What hangs down from the garden: a vine from a place of the rim, its leaves in pairs. */
private fun vine(eye: Eye, name: String, look: Ground, from: V, long: Double, sway: Double, seed: Int): List<Face> {
    val made = Earth(look)
    val chance = Chance(seed)
    val points = (0..7).map { i ->
        val u = i / 7.0
        V(from.x + sway * sin(u * 2.5) * (0.5 + u * 0.5), from.y - long * u * (1 - 0.16 * u), from.z + 3 * sin(u * 2 + seed))
    }
    val leaves = List(2) { mutableListOf<Outline>() }
    points.forEachIndexed { i, p ->
        if (i > 0) for (s in 0..1) {
            if (chance.next() < 0.12) continue
            val a = ((if (s == 0) 20 else 160) + (chance.next() - 0.5) * 60) * RAD
            leaves[s] += sprig(eye, p, V(cos(a), 0.0, sin(a)), (0.24 + chance.next() * 0.12) * (1 - i / 7.0 / 2.6), 1.05, 24.0, -72.0)
        }
    }
    return listOf(Face("$name / twig", listOf(Run(through(points.map(eye::put)), open = true)), line = made.vine to 0.95 * eye.zoom)) +
        heap("$name / leaf", leaves[1], made.leaf.second) + heap("$name / leaf light", leaves[0], made.leaf.first)
}

/** Somebody in the garden: `here` is how open their flower is. */
data class Person(val id: String, val here: Double)

/** Which kind of flower somebody is, and in which colour: theirs alone, and the same on every phone and on the page. */
class Kind(id: String) {
    val petals: Int
    val colour: Int
    val turn: Int

    init {
        var h = 2166136261.toInt()
        for (c in id) h = (h xor c.code) * 16777619
        h = h xor (h ushr 13)
        petals = intArrayOf(8, 4, 16, 8)[h and 3]
        colour = (h ushr 4) % 3
        turn = (h ushr 8) % 45
    }
}

/** The colours a flower comes in, each with its line and its heart, as they stand out from each ground. */
class Petals(look: Ground, colour: Int) {
    private val white = look == Ground.COLORED
    val leaf = if (white) Stuff('m', 2.0, 5.0) else Stuff('m', 3.0, 7.0)
    val leafEdge = if (white) Tone('m', 1) else Tone('m', 2)
    val stuff = when (colour) {
        0 -> Stuff('n', 6.4, 9.4)
        1 -> Stuff('s', 4.4, 9.0)
        else -> if (white) Stuff('m', 6.0, 9.4) else Stuff('m', 4.6, 9.2)
    }
    val edge = when (colour) {
        0 -> if (look == Ground.DARK) Tone('n', 3) else Tone('n', 4)
        1 -> Tone('s', 4)
        else -> if (white) Tone('m', 3) else Tone('m', 4)
    }
    val heart = when (colour) {
        0 -> Stuff('s', 4.0, 8.0)
        1 -> Stuff('m', 5.0, 9.0)
        else -> if (white) Stuff('s', 3.0, 7.0) else Stuff('s', 4.0, 8.0)
    }
}

private class Place(val x: Double, val z: Double, val tall: Double, val side: Double, val nod: Double, val lean: Double)

/** Most that are drawn. */
const val MOST = 24

/** Where the flowers stand, how tall and which way each looks. The first is whoever looks. */
private fun places(count: Int): Pair<Double, List<Place>> = when {
    count <= 1 -> 1.5 to listOf(Place(0.0, 3.0, 49.0, 8.0, 54.0, 3.0))
    count == 2 -> 1.3 to listOf(Place(-20.0, 3.0, 45.0, -28.0, 56.0, -5.0), Place(20.0, 3.0, 45.0, 28.0, 56.0, 5.0))
    count == 3 -> 1.16 to listOf(Place(0.0, 17.0, 33.0, 6.0, 58.0, 1.0), Place(-29.0, -3.0, 45.0, -38.0, 56.0, -6.0), Place(29.0, -3.0, 45.0, 38.0, 56.0, 6.0))
    count == 4 -> 1.06 to listOf(Place(0.0, 25.0, 29.0, -8.0, 58.0, -1.0), Place(-34.0, 0.0, 40.0, -46.0, 58.0, -6.0), Place(34.0, 0.0, 40.0, 46.0, 58.0, 6.0), Place(0.0, -20.0, 52.0, 10.0, 50.0, 2.0))
    else -> {
        // More: along the four arms and round the middle, those behind taller, each looking out from where it stands.
        val spots = intArrayOf(
            -3, 27, -36, 1, 36, 1, 2, -27, 5, 3, -18, 13, 18, 13, -17, -11, 17, -11, -49, 0, 49, 0, 2, 41, -2, -41, -29, -4, 29, -4, -9, 21, 9, 21, -10, -22, 10, -22,
            -26, 6, 26, 6, -6, -13, -43, 3, 43, -3,
        )
        val chance = Chance(count * 7 + 3)
        val size = (1.02 * sqrt(5.4 / count)).coerceIn(0.52, 0.98)
        size to List(count) { i ->
            val (x, z) = spots[2 * i].toDouble() to spots[2 * i + 1].toDouble()
            val tall = (35 - z * 0.42) * (0.62 + size * 0.42) * (0.9 + chance.next() * 0.2)
            val side = x / REACH * 104 + (chance.next() - 0.5) * 34
            Place(x, z, tall, side, 46 + chance.next() * 20, x / REACH * 9 + (chance.next() - 0.5) * 5)
        }
    }
}

/** An ellipse, for the shade something throws. */
private fun oval(a: Double, b: Double): Outline = arc(P(0.0, 0.0), 1.0, 0.0, 2 * PI).moved { p -> P(p.x * a, p.y * b) }

/** How large the paper of a garden is, and where its middle stands on it. */
const val PAPER_WIDTH = 560.0
const val PAPER_HEIGHT = 440.0
private const val MIDDLE_X = 280.0
private const val MIDDLE_Y = 252.0
private const val SEED_Y = 122.0

/** A garden on its paper, as the page draws it. */
class Garden(private val look: Ground) {
    private val eye = Eye(0.0, PITCH, 3.0, MIDDLE_X, MIDDLE_Y)

    /** The earth, and what hangs down from it. */
    fun land(layers: Layers = Layers()): List<Face> {
        val (below, top) = soil(eye, look, layers)
        val hung = if (layers.soil > 0.5) {
            listOf(doubleArrayOf(-57.0, 0.0, 30.0, -7.0, 3.0), doubleArrayOf(57.0, 0.0, 26.0, 8.0, 5.0), doubleArrayOf(-24.0, 21.0, 25.0, -4.0, 9.0), doubleArrayOf(25.0, 20.0, 31.0, 5.0, 12.0), doubleArrayOf(0.0, 57.0, 22.0, 3.0, 15.0))
                .flatMapIndexed { i, v -> vine(eye, "vine ${i + 1}", look, V(v[0] * 0.97, -6.0, v[1] * 0.97), v[2] * min(1.0, layers.soil), v[3], v[4].toInt()) }
        } else {
            emptyList()
        }
        return below + hung + top
    }

    /**
     * The sparkle a garden begins with: over the bare earth while it is
     * closed, and `down` in it, at one altogether, when it opens.
     */
    fun seed(down: Double): List<Face> {
        val y = SEED_Y + (MIDDLE_Y + 14 - SEED_Y) * down
        val shade = oval(9.0 + 5 * down, 5.6 + 3 * down).lay(eye, Plane.ground(TURF + 0.1, 1.5, 0.5))
        return listOf(Face("seed shadow", listOf(Run(shade)), Fill(Tone('s', if (look == Ground.COLORED) 1 else 2)), glow = 0.3 * (1 - down))) + gem(2.5, MIDDLE_X, y)
    }

    /** The flowers of the people in it, from the farthest to the nearest. `grown` is how far they have come up. */
    fun crowd(people: List<Person>, grown: Double = 1.0): List<Face> {
        val shown = people.take(MOST)
        val (size, at) = places(shown.size)
        return shown.indices.sortedBy { eye.depth(V(at[it].x, 0.0, at[it].z)) }.flatMap { i ->
            val p = at[i]
            val own = Kind(shown[i].id)
            val stand = Stand(V(p.x, 0.0, p.z), V(p.lean * grown, p.tall * grown.coerceIn(0.02, 1.0), 2 * grown), p.side, p.nod, size * (0.35 + 0.65 * grown.coerceIn(0.0, 1.0)), own.turn.toDouble())
            val shade = oval(6.5 * size, 4.4 * size).lay(eye, Plane.ground(0.15, p.x + 3 * size, p.z + 1))
            val bloom = Bloom(own.petals, shown[i].here * (grown * 1.6 - 0.6).coerceIn(0.0, 1.0), Petals(look, own.colour))
            listOf(Face("shadow ${i + 1}", listOf(Run(shade)), Fill(Tone('m', if (look == Ground.COLORED) 1 else 3)), glow = 0.34)) + flower(eye, "person ${i + 1}", stand, bloom)
        }
    }
}

/** Somebody's flower from near by, on a paper of forty-eight, as it stands in their cell on the page. */
fun face(id: String): List<Face> {
    val own = Kind(id)
    val eye = Eye(0.0, 18.0, 1.36, 24.0, 24.6)
    return head(eye, "flower", V(0.0, 0.0, 0.0), -18.0, 58.0, own.turn.toDouble(), 1.0, Bloom(own.petals, 1.0, Petals(Ground.LIGHT, own.colour)))
        .map { one -> one.line?.let { one.with(line = it.first to it.second * 1.5) } ?: one }
}

internal fun most(a: Double, b: Double) = max(a, b)
