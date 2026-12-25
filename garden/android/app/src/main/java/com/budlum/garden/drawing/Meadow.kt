package com.budlum.garden.drawing

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.pow

/*
 * A flower on the grass for everybody in the garden: src/own/meadow.ts of the
 * page. One stands in the middle, two side by side, three in a triangle, four
 * as in the drawing; where there are more they stand closer and look about.
 */

private const val MID = WIDE / 2

/** The paper of the whole garden, with room for the highest flower. */
const val PAPER_LEFT = -20.0
const val PAPER_TOP = -390.0
const val PAPER_WIDE = WIDE + 40
const val PAPER_HIGH = DEEP + 410

/** Whether a place on the face, both ways from -1 to 1, lies on the sparkle, `room` from its edge. */
private fun inside(u: Double, v: Double, room: Double): Boolean {
    val (a, b) = abs(u) to abs(v)
    val e = 11.0 / 12
    if (a > 1 - room || b > 1 - room) return false
    if (a > e || b > e) return min(a, b) < 1.0 / 12 - room
    return hypot(e - a, e - b) > 10.0 / 12 + room
}

private val known = HashMap<Int, List<Pose>>()

/** The places of `count` flowers, those at the back first. */
fun stands(count: Int): List<Pose> = synchronized(known) { known.getOrPut(count) { placed(count).sortedBy { it.y } } }

private fun placed(count: Int): List<Pose> {
    if (count <= 0) return emptyList()
    if (count == 1) return listOf(Pose(MID, 700.0, 330.0, tall = 1.62))
    if (count == 2) return listOf(Pose(MID - 330, 640.0, 290.0, side = 10.0, tall = 1.5), Pose(MID + 330, 640.0, 290.0, side = -10.0, tall = 1.5))
    if (count == 3) return listOf(Pose(MID, 470.0, 268.0, tall = 1.6), Pose(MID - 372, 720.0, 268.0, side = 8.0), Pose(MID + 372, 720.0, 268.0, side = -8.0))
    // Four is the drawing.
    if (count == 4) return listOf(Pose(MID, 379.0, 259.6), Pose(646.0, 606.0, 259.6), Pose(1390.0, 606.0, 259.6), Pose(MID, 887.0, 259.6))
    val chance = Chance(count * 31 + 7)
    val size = 258 * (4.0 / count).pow(0.4)
    val pool = ArrayList<P>()
    while (pool.size < 900) {
        val u = chance.next() * 2 - 1
        val v = chance.next() * 2 - 1
        if (abs(u) < 0.84 && v > -0.62 && inside(u, v, 0.055)) pool += P(u, v)
    }
    // One after another, each as far from the others as the grass allows; the first stands in front of the middle.
    val spots = arrayListOf(P(0.0, 0.42))
    while (spots.size < count) {
        spots += pool.maxBy { p -> spots.minOf { hypot(p.x - it.x, (p.y - it.y) * 0.92) } - 0.16 * hypot(p.x, p.y - 0.1) }
    }
    return spots.mapIndexed { i, (u, v) ->
        // What is nearer is a little larger, as the drawing sees it.
        val near = 1 / (1 - 0.1667 * v)
        val way = if (i % 2 == 1) 1 else -1
        Pose(
            x = MID + MID * u * near,
            y = (505 + 505 * v) * near,
            size = size * mix(0.92, 1.08, chance.next()) * near.pow(0.7),
            tall = TALL * mix(0.92, 1.42, chance.next()),
            side = clamp(way * mix(12.0, 46.0, chance.next()) + u * 14, -52.0, 52.0),
            nod = mix(0.0, 24.0, chance.next()),
            turn = mix(-24.0, 24.0, chance.next()),
        )
    }
}

/** Everybody, each with the shade at their foot, those at the back first. */
fun meadow(people: List<Pose>): List<Shape> = people.sortedBy { it.y }.filter { it.grown > 0 }.flatMap { one ->
    val s = one.size
    listOf(Shape("shade", listOf(oval(one.x + s * 0.1, one.y - s * 0.02, s * 0.34 * one.grown, s * 0.11 * one.grown)), Fill(Ink.SHADE), alpha = 0.18)) + flower(one)
}

private fun oval(x: Double, y: Double, a: Double, b: Double): Way {
    val k = 0.5523
    return Way(
        listOf(
            P(x - a, y), P(x - a, y - b * k), P(x - a * k, y - b), P(x, y - b), P(x + a * k, y - b), P(x + a, y - b * k), P(x + a, y),
            P(x + a, y + b * k), P(x + a * k, y + b), P(x, y + b), P(x - a * k, y + b), P(x - a, y + b * k), P(x - a, y),
        ),
    )
}
