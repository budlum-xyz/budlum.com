package com.budlum.garden.drawing

import kotlin.math.max
import kotlin.math.min

/*
 * What a drawing is made of: outlines, each with the name of a paint. It is
 * src/own/shapes.ts of the page, so the garden on the phone is the one of the
 * page line for line. DrawingTest holds the two beside each other.
 */

/** A place on the paper of a drawing. */
data class P(val x: Double, val y: Double)

/** The paints. Look.kt says what each is for a hue and a ground. */
enum class Ink {
    PETAL, PETAL_BACK, PETAL_FOOT, HEART, LEAF, LEAF_BACK, LINE,
    GRASS, GRASS_LIT, GRASS_LOW, TICK, SOIL, SOIL_LIT, SOIL_LOW, FURROW, STONE, STONE_LOW, STONE_EDGE, SEAM, SHADE;

    /** Its name on the page. */
    override fun toString() = name.lowercase().replace('_', '-')
}

/** One paint, or a wash of several from one place to another. */
class Fill(val stops: List<Pair<Double, Ink>>, val from: P, val to: P) {
    constructor(ink: Ink) : this(listOf(0.0 to ink), P(0.0, 0.0), P(0.0, 0.0))
}

/** One outline: the first point, then three for every curve. */
class Way(val points: List<P>, val open: Boolean = false)

class Shape(
    val name: String,
    val ways: List<Way>,
    val fill: Fill? = null,
    val line: Ink? = null,
    val wide: Double = 1.0,
    /** Rings inside one another leave a hole. */
    val holes: Boolean = false,
    val alpha: Double = 1.0,
)

/** The points of an outline that was taken from the page, written in pairs. */
internal fun points(numbers: String): List<P> = numbers.trim().split(' ').map { it.toDouble() }.chunked(2) { (x, y) -> P(x, y) }

/** The rings of a drawing that was taken from the page, each with a Z behind it. */
internal fun rings(written: String): List<Way> = written.split('Z').filter { it.isNotBlank() }.map { Way(points(it)) }

/** The straight way from `a` to `b`, as the handles of a curve and its end. */
internal fun straight(a: P, b: P): List<P> {
    val (x, y) = (b.x - a.x) / 3 to (b.y - a.y) / 3
    return listOf(P(a.x + x, a.y + y), P(b.x - x, b.y - y), b)
}

fun clamp(v: Double, low: Double = 0.0, high: Double = 1.0) = min(high, max(low, v))

fun mix(a: Double, b: Double, t: Double) = a + (b - a) * t

/** Quick at first, then settling. */
fun settle(t: Double): Double {
    val left = 1 - clamp(t)
    return 1 - left * left * left
}

/** Slow at both ends. */
fun ease(t: Double): Double {
    val u = clamp(t)
    return u * u * (3 - 2 * u)
}

/** The same numbers every time: a drawing does not shuffle itself. */
class Chance(seed: Int) {
    private var state = seed.toUInt()

    fun next(): Double {
        state = state * 1664525u + 1013904223u
        return state.toDouble() / 4294967296.0
    }
}
