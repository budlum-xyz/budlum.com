package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/* Bodies in space, drawn as outlines: src/drawing/solid.ts of the page. */

/** Right, up, and towards the one who looks. */
data class V(val x: Double, val y: Double, val z: Double) {
    fun dot(o: V) = x * o.x + y * o.y + z * o.z
    fun cross(o: V) = V(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    fun plus(o: V, k: Double = 1.0) = V(x + o.x * k, y + o.y * k, z + o.z * k)
    fun times(k: Double) = V(x * k, y * k, z * k)
    val long: Double get() = sqrt(dot(this))
    fun unit(): V = times(1 / long.let { if (it == 0.0) 1.0 else it })
}

data class Stop(val at: Double, val tone: Tone)

/** One tone, or a run of them from one place to another. */
class Fill(val stops: List<Stop>, val from: P = P(0.0, 0.0), val to: P = from) {
    constructor(tone: Tone) : this(listOf(Stop(0.0, tone)))
}

/** Curves that belong together, closed or left open. */
class Run(val curves: Outline, val open: Boolean = false)

/** One face of a drawing. `line` is a stroke and how wide it is, `glow` how much of the face is there. */
class Face(val name: String, val runs: List<Run>, val fill: Fill? = null, val line: Pair<Tone, Double>? = null, val glow: Double = 1.0) {
    fun with(name: String = this.name, line: Pair<Tone, Double>? = this.line) = Face(name, runs, fill, line, glow)
}

/** From which step of a ramp to which a body goes, from its shade to its light, and how much it shines. */
class Stuff(val ramp: Char, val from: Double, val to: Double, private val shine: Double = 0.0) {
    fun step(eye: Eye, normal: V) = (from + (to - from) * eye.light(normal) + shine * eye.shine(normal)).coerceIn(1.0, 9.0)
}

const val RAD = PI / 180

private val LIGHT = V(-0.5, 0.78, 0.62).unit()
private val HALF = V(LIGHT.x, LIGHT.y, LIGHT.z + 1).unit()

class Eye(yaw: Double, pitch: Double, val zoom: Double, val x: Double, val y: Double) {
    private val right: V
    private val up: V
    private val near: V

    init {
        val (cy, sy) = cos(yaw * RAD) to sin(yaw * RAD)
        val (cp, sp) = cos(pitch * RAD) to sin(pitch * RAD)
        right = V(cy, 0.0, sy)
        up = V(sy * sp, cp, -cy * sp)
        near = V(-sy * cp, sp, cy * cp)
    }

    /** A direction as the camera sees it. */
    fun see(v: V) = V(right.dot(v), up.dot(v), near.dot(v))
    fun put(v: V) = P(x + right.dot(v) * zoom, y - up.dot(v) * zoom)
    fun depth(v: V) = near.dot(v)

    /** How much light a face with this normal has, from none to all. */
    fun light(normal: V) = 0.2 + 0.8 * max(0.0, see(normal.unit()).dot(LIGHT))

    /** Whether it throws the light back at the one who looks. */
    fun shine(normal: V) = max(0.0, see(normal.unit()).dot(HALF)).pow(26)
}

/** A gradient whose steps are given at even distances: a stop where each step of the ramp is crossed. */
fun between(from: P, to: P, ramp: Char, steps: List<Double>): Fill {
    val last = steps.size - 1
    val out = mutableListOf(Stop(0.0, Tone(ramp, steps[0].roundToInt())))
    for (i in 0 until last) {
        val (a, b) = steps[i] to steps[i + 1]
        val up = b > a
        var k = if (up) ceil(a + 1e-6) else floor(a - 1e-6)
        while (if (up) k < b else k > b) {
            out += Stop((i + (k - a) / (b - a)) / last, Tone(ramp, k.toInt()))
            k += if (up) 1 else -1
        }
    }
    out += Stop(1.0, Tone(ramp, steps[last].roundToInt()))
    val stops = out.filterIndexed { i, stop -> i == 0 || i == out.size - 1 || stop.tone != out[i - 1].tone || stop.tone != out[i + 1].tone }
    return if (stops.all { it.tone == stops[0].tone }) Fill(stops[0].tone) else Fill(stops, from, to)
}

/** A flat place in space: where it begins, and which way its right and its down go. */
class Plane(val at: V, val right: V, val down: V) {
    fun put(p: P) = V(at.x + right.x * p.x + down.x * p.y, at.y + right.y * p.x + down.y * p.y, at.z + right.z * p.x + down.z * p.y)
    fun to(at: V) = Plane(at, right, down)

    /** Out of the face, towards the one who looks at it from its front. */
    val normal: V get() = down.cross(right).unit()

    companion object {
        fun ground(y: Double, x: Double = 0.0, z: Double = 0.0) = Plane(V(x, y, z), V(1.0, 0.0, 0.0), V(0.0, 0.0, 1.0))
    }
}

fun Outline.lay(eye: Eye, plane: Plane) = moved { p -> eye.put(plane.put(p)) }

private class Part(val curve: Int, val from: Double, val to: Double)
private class Seen(val curves: MutableList<Curve> = mutableListOf(), val of: MutableList<Part> = mutableListOf())

private fun Outline.side() = if (sumOf { it.a.x * it.d.y - it.d.x * it.a.y } >= 0) 1.0 else -1.0

/** The runs of an outline on the paper whose outside looks along `v`: what one sees of the wall that goes that way. */
private fun runs(o: Outline, v: P): List<Seen> {
    val side = o.side()
    fun facing(c: Curve, t: Double) = c.tangent(t).let { side * (it.y * v.x - it.x * v.y) }
    val found = mutableListOf<Seen>()
    var open: Seen? = null
    o.forEachIndexed { i, c ->
        val marks = mutableListOf(0.0)
        var was = facing(c, 0.002)
        for (j in 1..8) {
            val t = if (j == 8) 0.998 else j / 8.0
            val now = facing(c, t)
            if (was * now < 0) {
                var (a, b) = (j - 1) / 8.0 to t
                repeat(24) { val mid = (a + b) / 2; if (facing(c, mid) * was > 0) a = mid else b = mid }
                marks += (a + b) / 2
            }
            was = now
        }
        marks += 1.0
        for (j in 1 until marks.size) {
            val (a, b) = marks[j - 1] to marks[j]
            if (b - a < 1e-6) continue
            if (facing(c, (a + b) / 2) > 1e-7) {
                val run = open ?: Seen().also { open = it; found += it }
                run.curves += if (a == 0.0 && b == 1.0) c else c.cut(a, b)
                run.of += Part(i, a, b)
            } else {
                open = null
            }
        }
    }
    // The first and the last are one where the outline begins in the middle of a wall.
    if (found.size > 1) {
        val (first, last) = found.first() to found.last()
        val (p, q) = first.curves.first().a to last.curves.last().d
        if (abs(p.x - q.x) + abs(p.y - q.y) < 1e-3 && first.of[0].curve == 0 && first.of[0].from == 0.0) {
            found.removeAt(found.size - 1)
            first.curves.addAll(0, last.curves)
            first.of.addAll(0, last.of)
        }
    }
    return found
}

private fun middle(o: Outline) = P(o.sumOf { it.a.x + it.d.x } / o.size / 2, o.sumOf { it.a.y + it.d.y } / o.size / 2)

/** The wall between an outline and the same outline further on. Its light goes along the wall and nothing else. */
private fun wall(eye: Eye, name: String, near: Outline, far: Outline, normal: (Int, Double) -> V, stuff: Stuff): List<Face> {
    if (hypot(far[0].a.x - near[0].a.x, far[0].a.y - near[0].a.y) < 1e-3) return emptyList()
    val (a, b) = middle(near) to middle(far)
    val way = P(b.x - a.x, b.y - a.y)
    val w = hypot(way.x, way.y).let { if (it == 0.0) 1.0 else it }
    val across = P(-way.y / w, way.x / w)
    return runs(near, way).mapIndexed { i, run ->
        val other = run.of.map { far[it.curve].cut(it.from, it.to) }
        val seen = run.of.flatMap { part ->
            (0..6).map { k ->
                val t = part.from + (part.to - part.from) * k / 6
                val p = near[part.curve].at(t)
                p.x * across.x + p.y * across.y to stuff.step(eye, normal(part.curve, t))
            }
        }.sortedBy { it.first }
        val (low, high) = seen.first().first to seen.last().first
        var j = 0
        val steps = (0..24).map { k ->
            val s = low + (high - low) * k / 24
            while (j < seen.size - 2 && seen[j + 1].first < s) j++
            val p = seen[j]
            val q = seen.getOrElse(j + 1) { p }
            val part = if (q.first - p.first < 1e-6) 0.0 else ((s - p.first) / (q.first - p.first)).coerceIn(0.0, 1.0)
            p.second + (q.second - p.second) * part
        }
        val base = run.curves[0].a
        val off = base.x * across.x + base.y * across.y
        fun point(s: Double) = P(base.x + across.x * (s - off), base.y + across.y * (s - off))
        Face(if (i > 0) "$name ${i + 1}" else name, listOf(Run(run.curves + other.back())), between(point(low), point(high), stuff.ramp, steps))
    }
}

/** A body: its face, and the wall that goes `deep` back from it. The wall comes first, the face lies on it. */
fun body(eye: Eye, name: String, outline: Outline, plane: Plane, deep: Double, stuff: Stuff, taper: Double): List<Face> {
    val up = plane.normal
    val near = outline.lay(eye, plane)
    val far = outline.moved { p -> P(p.x * taper, p.y * taper) }.lay(eye, plane.to(plane.at.plus(up, -deep)))
    val slope = -((1 - taper) * outline.maxOf { hypot(it.a.x, it.a.y) }) / max(0.01, deep)
    val side = outline.side()
    val outside = { curve: Int, t: Double ->
        val d = outline[curve].tangent(t.coerceIn(0.02, 0.98))
        val l = hypot(d.x, d.y).let { if (it == 0.0) 1.0 else it }
        val (x, y) = side * d.y / l to -side * d.x / l
        V(plane.right.x * x + plane.down.x * y + up.x * slope, plane.right.y * x + plane.down.y * y + up.y * slope, plane.right.z * x + plane.down.z * y + up.z * slope)
    }
    val seen = eye.see(up).z >= 0
    val walls = wall(eye, "$name side", if (seen) near else far, if (seen) far else near, outside, stuff)
    val lid = Fill(Tone(stuff.ramp, stuff.step(eye, if (seen) up else up.times(-1.0)).roundToInt()))
    return walls + Face(name, listOf(Run(if (seen) near else far)), lid)
}

/** The same garden every time: a drawing does not shuffle itself. */
class Chance(seed: Int) {
    private var state = seed
    fun next(): Double {
        state = state * 1_664_525 + 1_013_904_223
        return state.toUInt().toDouble() / 4_294_967_296.0
    }
}

internal fun power(v: Double, by: Double) = v.pow(by)
