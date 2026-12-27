package com.budlum.garden.drawing

import kotlin.math.acos
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.tan

/** What his flowers are coloured with. */
enum class Dye(val petal: Tone, val foot: Tone, val line: Tone) {
    WHITE(Tone.WHITE_PETAL, Tone.WHITE_FOOT, Tone.WHITE_LINE),
    GREEN(Tone.GREEN_PETAL, Tone.GREEN_FOOT, Tone.GREEN_LINE),
    PURPLE(Tone.PURPLE_PETAL, Tone.PURPLE_FOOT, Tone.PURPLE_LINE),
    DEEP(Tone.DEEP_PETAL, Tone.DEEP_FOOT, Tone.DEEP_LINE),
}

/** Which flower it is: four, eight or sixteen petals, and their colour. */
data class Kind(val petals: Int, val dye: Dye) {
    companion object {
        private val ALL = listOf(
            Kind(8, Dye.WHITE), Kind(8, Dye.PURPLE), Kind(4, Dye.GREEN), Kind(16, Dye.WHITE), Kind(8, Dye.GREEN),
            Kind(4, Dye.PURPLE), Kind(16, Dye.PURPLE), Kind(4, Dye.WHITE), Kind(8, Dye.DEEP), Kind(16, Dye.GREEN),
        )

        /** Somebody's flower follows from their address, and stays theirs. */
        fun of(who: String) = ALL[(numberOf(who) % ALL.size).toInt()]
    }
}

/** How long a petal is, and how far it is bent when the flower is closed. */
private const val LONG = 130.11
private const val SHUT = 82.0

/** The sides of a petal are quarters of two circles: how large those are, how far beside it their middles lie, and where along it they are the furthest apart. */
private const val ROUND = 80.0
private const val BESIDE = 53.74
private const val WIDEST = -70.71

/** A petal inside a line of this width: the same circles, that much smaller. No line is finer than 3.4, and that fills the neck of the petal. */
private fun inside(line: Double): List<P> {
    val round = ROUND - line
    if (round < BESIDE + 1) return emptyList()
    val half = acos(BESIDE / round)
    val high = round * sin(half)
    val pull = 4.0 / 3 * tan(half / 2) * round
    val (x, y) = pull * sin(half) to high - pull * cos(half)
    return listOf(P(0.0, WIDEST + high), P(-x, WIDEST + y), P(-x, WIDEST - y), P(0.0, WIDEST - high), P(x, WIDEST - y), P(x, WIDEST + y), P(0.0, WIDEST + high))
}

/** How far each ring of petals lifts when the flower is open, the front one first, and how each is turned against the first. */
private val LIFT = mapOf(4 to listOf(24.0), 8 to listOf(32.0, 14.0), 16 to listOf(40.0, 30.0, 18.0, 8.0))
private val TURN = listOf(0.0, 45.0, 22.5, 67.5)

class Petal(val ring: Int, val angle: Double, val lift: Double) {
    /** How far it is bent at [open], from 0, closed, to 1. */
    fun bent(open: Double) = lift + (1 - open) * (SHUT - lift)
}

fun petalsOf(count: Int) = LIFT.getValue(count).flatMapIndexed { ring, lift -> List(4) { Petal(ring, TURN[ring] + it * 90, lift) } }

class Leaf(val grown: Double, val turn: Double)

/** Everything of a flower at one moment. Lengths are in the drawing's own units. */
class Pose(
    val kind: Kind,
    val petals: List<Petal>,
    /** How far each petal is bent forwards, in degrees. */
    val bends: List<Double>,
    /** Where it looks: up and to the right are more. */
    val rx: Double,
    val ry: Double,
    /** The head: moved, grown, there; and how large its middle is. */
    val hx: Double,
    val hy: Double,
    val head: Double,
    val there: Double,
    val heart: Double,
    /** How much of the stem is there, how long it is and how it leans at the top. */
    val up: Double,
    val stem: Double,
    val bend: Double,
    val leafAt: Double,
    val leaves: List<Leaf>,
    /** The whole of it round its foot. */
    val lean: Double,
)

/** A colour, or one that goes over into another along a line. */
class Wash(val from: P, val to: P, val stops: List<Pair<Double, Ink>>) {
    constructor(ink: Ink) : this(NOWHERE, NOWHERE, listOf(1.0 to ink))

    private companion object {
        val NOWHERE = P(0.0, 0.0)
    }
}

/** A line: on the outline and under what fills it, or on the inner side of its edge. */
class Line(val ink: Ink, val wide: Double)

/** One thing that is drawn: its outline, what fills it, and its line. */
class Shape(val outline: List<P>, val fill: Wash, val line: Line? = null, val edge: Line? = null, val alpha: Double = 1.0, val rough: Boolean = false)

private val petal = rings(PETAL).single().points
private val heart = rings(HEART).single().points
private val leaf = rings(LEAF).single().points
private const val LEAF_TOP = -58.75
private const val LEAF_HIGH = 491.75
private const val LEAF_SIZE = 0.148

/**
 * His flower with its foot at 0 0. [s] is its size: a petal is 130 times that.
 * [dot] is how large a point of the screen is in the same measure: no line is
 * finer than that. The page draws it with the same numbers in src/own/flower.ts.
 */
fun flower(pose: Pose, s: Double, dot: Double = 1.0): List<Shape> {
    if (pose.up <= 0.002 && pose.there <= 0.01) return emptyList()
    val out = mutableListOf<Shape>()
    val place = Place().turned(pose.lean)
    val tall = pose.stem * s * pose.up
    val top = P((pose.bend + pose.hx) * s, -tall - (6 - pose.hy) * s)
    if (pose.up > 0.01) {
        // The stem goes from its foot to behind the head.
        val low = P(pose.bend * s * 0.1, -tall * 0.5)
        val end = P(top.x, top.y + 8 * s)
        val half = 5.5 * s
        val line = max(0.6 * dot, 3 * s)
        val corners = listOf(P(-half, 0.0), P(end.x - half * 0.82, end.y), P(end.x + half * 0.82, end.y), P(half, 0.0))
        val stem = listOf(corners[0]) + handles(corners[0], P(low.x - half * 0.91, low.y), corners[1]) + straight(corners[1], corners[2]) + handles(corners[2], P(low.x + half * 0.91, low.y), corners[3])
        out += Shape(stem.map { place.at(it.x, it.y) }, Wash(His.STEM), line = Line(His.STEM_LINE, line * 1.5))
        val t = pose.leafAt
        val at = P(2 * (1 - t) * t * low.x + t * t * end.x, 2 * (1 - t) * t * low.y + t * t * end.y)
        pose.leaves.forEachIndexed { i, one ->
            if (one.grown <= 0.01) return@forEachIndexed
            val side = if (i == 0) 1 else -1
            val k = LEAF_SIZE * s
            val pivot = (LEAF_TOP + LEAF_HIGH * 0.24) * k
            val here = place.moved(at.x - side * 3.3 * s, at.y).moved(0.0, pivot).turned(one.turn).sized(one.grown).moved(0.0, -pivot)
            val wash = Wash(here.at(0.0, LEAF_TOP * k), here.at(0.0, (LEAF_TOP + LEAF_HIGH) * k), listOf(0.0 to His.LEAF, 1.0 to His.STEM))
            out += Shape(leaf.map { here.at(it.x * side * k, it.y * k) }, wash, edge = Line(His.LEAF_LINE, line * here.size), rough = true)
        }
    }
    if (pose.there > 0.01 && pose.head > 0.01) out += head(pose, s * pose.head, dot, place.moved(top.x, top.y))
    return out
}

/** From the flower's own space to the page: turned to the side, then up, and nearer is larger. The last is how near. */
private class View(pose: Pose, val s: Double) {
    private val far = 900 * s
    private val cy = cos(pose.ry * RAD)
    private val sy = sin(pose.ry * RAD)
    private val cx = cos(pose.rx * RAD)
    private val sx = sin(pose.rx * RAD)

    fun seen(x: Double, y: Double, z: Double): Triple<Double, Double, Double> {
        val x1 = x * cy + z * sy
        val z1 = -x * sy + z * cy
        val y1 = y * cx - z1 * sx
        val z2 = y * sx + z1 * cx
        val f = far / (far - z2)
        return Triple(x1 * f, y1 * f, z2)
    }
}

/** A petal in its place, and where a point of it comes to be: y along it and x beside that. */
private open class Hung(val petal: Petal, bend: Double, private val view: View) {
    private val s = view.s
    private val cb = cos(bend * RAD)
    private val sb = sin(bend * RAD)
    private val ca = cos(petal.angle * RAD)
    private val sa = sin(petal.angle * RAD)

    fun put(x: Double, y: Double): Triple<Double, Double, Double> {
        val y1 = y * s * cb
        return view.seen(x * s * ca - y1 * sa, x * s * sa + y1 * ca, -y * s * sb - petal.ring * 3 * s)
    }
}

/** The head alone, its middle at 0 0 of [place]. */
private fun head(pose: Pose, s: Double, dot: Double, place: Place): List<Shape> {
    val view = View(pose, s)
    fun seen(x: Double, y: Double, z: Double) = view.seen(x, y, z)

    class One(petal: Petal, bend: Double) : Hung(petal, bend, view) {
        val deep = put(0.0, -LONG * 0.55).third
        val near = put(0.0, -LONG * 0.3).third

        fun at(x: Double, y: Double) = put(x, y).let { place.at(it.first, it.second) }
    }
    val out = mutableListOf<Shape>()
    val kind = pose.kind
    val middle = seen(0.0, 0.0, 27 * s)
    val size = (if (kind.petals == 4) 0.46 else 0.42) * s * pose.heart
    var done = size <= 0.002
    fun openMiddle() {
        done = true
        val (ux, uy) = seen(1.0, 0.0, 27 * s)
        val (vx, vy) = seen(0.0, 1.0, 27 * s)
        val outline = heart.map { (x, y) -> place.at(middle.first + (ux - middle.first) * x * size + (vx - middle.first) * y * size, middle.second + (uy - middle.second) * x * size + (vy - middle.second) * y * size) }
        out += Shape(outline, Wash(His.HEART), alpha = pose.there)
    }
    // The line lies on the petal and bends with it: the whole petal has its colour, and what is inside it the petal's own.
    val body = inside(max(0.75 * dot, (if (kind.petals == 4) 4.0 else 3.4) * s) / s)
    val all = pose.petals.mapIndexed { i, petal -> One(petal, pose.bends[i]) }.sortedWith(compareBy<One> { it.deep }.thenByDescending { it.petal.ring })
    for (one in all) {
        // Petals that stand up before the middle hide it.
        if (!done && one.near > middle.third) openMiddle()
        out += Shape(petal.map { (x, y) -> one.at(x, y) }, Wash(kind.dye.line), alpha = pose.there)
        if (body.isEmpty()) continue
        val wash = Wash(one.at(0.0, 0.0), one.at(0.0, -LONG), listOf(0.0 to kind.dye.foot, 0.62 to kind.dye.petal))
        out += Shape(body.map { (x, y) -> one.at(x, y) }, wash, alpha = pose.there, rough = true)
    }
    if (!done) openMiddle()
    return out
}

/** The light round a head, where the ground is dark or has the colour: its middle, how far it goes, and how much of it there is. */
class Shine(val at: P, val far: Double, val part: Double)

/** It keeps to the petals however the head is turned, and grows as they open. */
fun shine(pose: Pose, s: Double): Shine? {
    if (pose.there <= 0.01 || pose.head < 0.05) return null
    val view = View(pose, s * pose.head)
    val tips = pose.petals.mapIndexed { i, petal -> Hung(petal, pose.bends[i], view).put(0.0, -LONG) }
    val (left, right) = min(0.0, tips.minOf { it.first }) to max(0.0, tips.maxOf { it.first })
    val (top, low) = min(0.0, tips.minOf { it.second }) to max(0.0, tips.maxOf { it.second })
    val at = Place().turned(pose.lean).at((pose.bend + pose.hx) * s + (left + right) / 2, -(pose.stem * pose.up + 6 - pose.hy) * s + (top + low) / 2)
    return Shine(at, max(right - left, low - top) / 2 + 53 * view.s, pose.there)
}
