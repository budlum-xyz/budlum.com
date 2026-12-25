package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/*
 * The flower of the brand page, which opens, closes, turns and speaks:
 * src/own/flower.ts of the page. All measures are parts of one petal.
 */

private const val RAD = PI / 180
private val HALF_PETAL = points(PETAL)
private val LEFT_LEAF = points(LEAF)
private val SPARKLE = points(MIDDLE)

/** How far the middle reaches, half the line, and how thick the stem is. */
private const val HEART = 0.3316
private const val LINE = 0.0139
private const val STEM = 0.0834

/** How long the stem of the drawing is, from the middle of the flower to its foot. */
const val TALL = 1.42

/** Somebody as they are drawn: where they stand, where they look, and how far they are open and grown. */
data class Pose(
    val x: Double,
    val y: Double,
    /** How long a petal is. */
    val size: Double,
    /** The stem, in petals. */
    val tall: Double = TALL,
    /** How far the head has gone aside, in petals. */
    val lean: Double = 0.0,
    /** Where it looks, in degrees: to a side, upwards, and round itself. */
    val side: Double = 0.0,
    val nod: Double = 0.0,
    val turn: Double = 0.0,
    /** 0 is closed into itself, 1 is open. */
    val open: Double = 1.0,
    /** 0 is not there yet, 1 is whole: first the stem, then the middle, then the petals open. */
    val grown: Double = 1.0,
)

private class V(val x: Double, val y: Double, val z: Double)

private class Petal(val deep: Double, val edge: List<P>, val root: P, val inner: Double, val tip: P)

fun flower(pose: Pose): List<Shape> {
    val grown = clamp(pose.grown)
    if (grown <= 0) return emptyList()
    val (x, y, size, tall, lean) = pose
    val up = settle(grown / 0.42)
    val middle = settle((grown - 0.34) / 0.2)
    val out = ease((grown - 0.46) / 0.54)
    // Closing, the head lifts, and the petals stand up round the middle and wind a little.
    val shut = 1 - clamp(pose.open)
    val turn = pose.turn + 45 * ease(shut)
    val side = pose.side * RAD
    val nod = (pose.nod + 64 * ease(shut)) * RAD
    val head = P(x + lean * size, y - tall * size * up)
    // The three ways of the head: to whoever looks, up, and to the right.
    val a = V(sin(side) * cos(nod), sin(nod), cos(side) * cos(nod))
    val u = V(-sin(side) * sin(nod), cos(nod), -cos(side) * sin(nod))
    val r = V(cos(side), 0.0, -sin(side))
    fun put(px: Double, py: Double, pz: Double) =
        P(head.x + size * (r.x * px + u.x * py + a.x * pz), head.y - size * (r.y * px + u.y * py + a.y * pz))
    val line = 2 * LINE * size
    val under = mutableListOf<Shape>()
    val shapes = mutableListOf<Shape>()

    // The stem goes up from its foot and comes to the head from behind.
    val half = STEM * size / 2
    val foot = half * 0.7
    val back = 0.42 * size * up
    val bend = P(head.x - a.x * back * 0.8, head.y + back)
    val low = P(x, y - 0.4 * (y - head.y))
    val rod = listOf(
        P(x - half, y - foot), P(low.x - half, low.y), P(bend.x - half, bend.y), P(head.x - half, head.y),
        P(head.x - half, head.y - 1), P(head.x + half, head.y - 1), P(head.x + half, head.y),
        P(bend.x + half, bend.y), P(low.x + half, low.y), P(x + half, y - foot),
        P(x + half, y - foot * 0.3), P(x + half - foot * 0.7, y), P(x + half - foot, y),
        P(x + half - foot * 2, y), P(x - half + foot * 2, y), P(x - half + foot, y),
        P(x - half + foot * 0.3, y), P(x - half, y - foot * 0.3), P(x - half, y - foot),
    )
    under += Shape("stem line", listOf(Way(rod)), line = Ink.LINE, wide = line)
    shapes += Shape("stem", listOf(Way(rod)), Fill(Ink.LEAF))
    // The leaves hold on to the stem, whatever the head does.
    val leaf = settle((grown - 0.16) / 0.4)
    if (leaf > 0) for (s in listOf(1, -1)) {
        val narrow = cos(side * 0.55)
        val edge = LEFT_LEAF.map { (px, py) ->
            val far = (px + 0.036) * leaf * narrow - 0.036
            val drop = 0.43 + (py - 0.43) * leaf
            val down = min(1.0, drop / tall)
            P(x + (lean * (1 - down).pow(0.8) + s * far) * size, y - (tall - drop) * size * up)
        }
        under += Shape("leaf line", listOf(Way(edge)), line = Ink.LINE, wide = line)
        shapes += Shape("leaf", listOf(Way(edge)), Fill(Ink.LEAF))
    }

    // The petals, those further from the eye first.
    val e0 = (shut * 82 + (1 - out) * 58) * RAD
    val e1 = (shut * 108 + (1 - out) * 74) * RAD
    val de = e1 - e0
    val cup = 0.4 * max(shut, 1 - out)
    fun along(t: Double) =
        if (abs(de) < 1e-4) P(t * cos(e0), t * sin(e0)) else P((sin(e0 + de * t) - sin(e0)) / de, (cos(e0) - cos(e0 + de * t)) / de)
    val petals = List(4) { i ->
        val w = (turn + i * 90) * RAD
        val d = P(sin(w), cos(w))
        val t = P(cos(w), -sin(w))
        fun at(s: Int, p: P): P {
            val (far, high) = along(p.x)
            val e = e0 + de * p.x
            val c = cup * p.y * p.y / 0.28
            val radius = (far - sin(e) * c) * out
            val rise = (high + cos(e) * c) * out
            val wide = s * p.y * out
            return put(d.x * radius + t.x * wide, d.y * radius + t.y * wide, rise)
        }
        val edge = HALF_PETAL.map { at(-1, it) } + HALF_PETAL.dropLast(1).reversed().map { at(1, it) }
        val (far, high) = along(0.62)
        val deep = r.z * d.x * far + u.z * d.y * far + a.z * high
        // Whether one looks into the petal or at its back.
        val e = e0 + de * 0.5
        val inner = -sin(e) * (r.z * d.x + u.z * d.y) + cos(e) * a.z
        Petal(deep * out, edge, put(0.0, 0.0, 0.0), inner, at(1, P(1.0, 0.0)))
    }.sortedWith(compareBy({ it.inner <= 0 }, { it.deep }))
    // Where one looks into the flower its middle lies on the petals; those that stand up before it hide it.
    val small = HEART * middle * (1 - 0.7 * ease(shut * 1.4))
    val heart = if (middle > 0) Shape("heart", listOf(Way(SPARKLE.map { (px, py) -> put(px * small, -py * small, 0.015) })), Fill(Ink.HEART)) else null
    // The line goes round the whole figure, never between a petal and what it lies on; only closing petals are told apart by it.
    val apart = ease((shut - 0.08) / 0.3)
    var shown = false
    for (petal in petals) {
        val before = petal.inner <= 0
        if (before && !shown && heart != null) {
            shapes += heart
            shown = true
        }
        if (out <= 0.01) continue
        val closed = Way(petal.edge + straight(petal.edge.last(), petal.root))
        // The rim of a petal is all of its line that is seen; one that stands before the others has it all round.
        val rim = if (before) closed else Way(petal.edge, open = true)
        if (before) {
            shapes += Shape("petal line", listOf(rim), line = Ink.LINE, wide = line)
        } else {
            under += Shape("petal line", listOf(rim), line = Ink.LINE, wide = line)
            if (apart > 0.02) shapes += Shape("petal line", listOf(rim), line = Ink.LINE, wide = line, alpha = apart)
        }
        val wash = if (before) listOf(0.0 to Ink.PETAL_BACK, 0.7 to Ink.PETAL, 1.0 to Ink.PETAL) else listOf(0.0 to Ink.PETAL_FOOT, 0.5 to Ink.PETAL, 1.0 to Ink.PETAL)
        shapes += Shape("petal", listOf(closed), Fill(wash, petal.root, petal.tip))
    }
    if (!shown && heart != null) shapes += heart
    return under + shapes
}
