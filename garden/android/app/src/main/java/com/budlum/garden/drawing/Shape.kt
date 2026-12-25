package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.tan

/*
 * Outlines as cubic curves: src/drawing/shape.ts of the page, so the garden on
 * the phone is the one of the page line for line. DrawingTest holds the two
 * beside each other.
 */

data class P(val x: Double, val y: Double)

/** One curve: where it begins, its two handles, where it ends. */
data class Curve(val a: P, val b: P, val c: P, val d: P) {
    fun at(t: Double): P {
        val u = 1 - t
        val (i, j) = u * u * u to 3 * u * u * t
        val (k, l) = 3 * u * t * t to t * t * t
        return P(i * a.x + j * b.x + k * c.x + l * d.x, i * a.y + j * b.y + k * c.y + l * d.y)
    }

    fun tangent(t: Double): P {
        val u = 1 - t
        fun along(a: Double, b: Double, c: Double, d: Double) = 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c)
        return P(along(a.x, b.x, c.x, d.x), along(a.y, b.y, c.y, d.y))
    }

    fun map(to: (P) -> P) = Curve(to(a), to(b), to(c), to(d))

    /** The part between `from` and `to`. */
    fun cut(from: Double, to: Double): Curve {
        val (p, q) = at(from) to at(to)
        val (u, v) = tangent(from) to tangent(to)
        val s = (to - from) / 3
        return Curve(p, P(p.x + u.x * s, p.y + u.y * s), P(q.x - v.x * s, q.y - v.y * s), q)
    }
}
typealias Outline = List<Curve>

private const val Q = PI / 2

/** An arc around `c` from the angle `from` to `to`, a quarter or less at a time. */
fun arc(c: P, r: Double, from: Double, to: Double): Outline {
    val count = max(1, ceil(abs(to - from) / Q - 1e-9).toInt())
    val step = (to - from) / count
    val k = 4.0 / 3 * tan(step / 4)
    return List(count) { i ->
        val a = from + i * step
        val b = a + step
        val p = P(c.x + r * cos(a), c.y + r * sin(a))
        val q = P(c.x + r * cos(b), c.y + r * sin(b))
        Curve(p, P(p.x - k * r * sin(a), p.y + k * r * cos(a)), P(q.x + k * r * sin(b), q.y - k * r * cos(b)), q)
    }
}

fun circle(r: Double) = arc(P(0.0, 0.0), r, -PI, PI)

/** The sparkle: four tips, and between them arcs that bend inwards. Its reach is 12. */
fun sparkle(reach: Double = 12.0, tip: Double = 1.0): Outline {
    val s = reach / 12
    val e = 11 * s
    val t = tip * s
    val tips = listOf(P(0.0, -e) to -PI, P(e, 0.0) to -Q, P(0.0, e) to 0.0, P(-e, 0.0) to Q)
    val corners = listOf(P(e, -e), P(e, e), P(-e, e), P(-e, -e))
    return tips.flatMapIndexed { i, (c, from) ->
        val turn = PI + i * Q
        arc(c, t, from, from + PI) + arc(corners[i], e - t, turn, turn - Q)
    }
}

/** One petal of a cell: where two circles of the radius ten meet. */
object Petal {
    const val LENGTH = 14.816
    const val HALF = 3.283
    const val RADIUS = 10.0
}

/** The same outline somewhere else: every point of it goes through `to`. */
fun Outline.moved(to: (P) -> P): Outline = map { it.map(to) }

fun Outline.back(): Outline = asReversed().map { Curve(it.d, it.c, it.b, it.a) }

/** Smooth curves through points, with the tangents that a drawing pen would take. */
fun through(points: List<P>): Outline {
    val e = points.size - 1
    val m = points.indices.map { i ->
        val (a, b) = points[max(0, i - 1)] to points[min(e, i + 1)]
        val w = if (i == 0 || i == e) 1.0 else 2.0
        P((b.x - a.x) / w, (b.y - a.y) / w)
    }.toMutableList()
    // The ends lean on what comes after them, so that a stem does not stand off straight.
    if (points.size > 2) {
        m[0] = P(2 * (points[1].x - points[0].x) - m[1].x, 2 * (points[1].y - points[0].y) - m[1].y)
        m[e] = P(2 * (points[e].x - points[e - 1].x) - m[e - 1].x, 2 * (points[e].y - points[e - 1].y) - m[e - 1].y)
    }
    return (1..e).map { i ->
        val (p, q) = points[i - 1] to points[i]
        Curve(p, P(p.x + m[i - 1].x / 3, p.y + m[i - 1].y / 3), P(q.x - m[i].x / 3, q.y - m[i].y / 3), q)
    }
}

/** The length of the way from one place of the paper to another. */
fun far(a: P, b: P) = hypot(b.x - a.x, b.y - a.y)
