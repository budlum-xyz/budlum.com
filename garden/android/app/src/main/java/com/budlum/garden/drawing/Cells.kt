package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/*
 * The grid everything stands on, and the flowers of its cells: src/lib/ground.ts
 * of the page. Four petals, each where two circles of the radius ten meet in a
 * cell of twenty-four, close together at the edges and fewer inside.
 */

/** A place on the ground that is left free, to whole cells. */
class Hole(val left: Double, val top: Double, val right: Double, val bottom: Double)

/** A cell with a flower in it; `near` is how near the edge it is. */
data class Spot(val x: Double, val y: Double, val near: Double)

/** The four petals of a cell, from above on the left round to below on the left. */
fun petals(cell: Double): List<Outline> = List(4) { quarter ->
    val s = cell / 24
    val (a, b) = 0.524 * s to 11 * s
    val r = 10 * s
    val m = (a + b) / 2
    val h = cell / 2
    fun put(p: P): P {
        var at = P(p.x - h, p.y - h)
        repeat(quarter) { at = P(-at.y, at.x) }
        return P(h + at.x, h + at.y)
    }
    fun round(o: P, p: P, q: P): Outline {
        val from = atan2(p.y - o.y, p.x - o.x)
        var to = atan2(q.y - o.y, q.x - o.x)
        while (to - from > PI) to -= 2 * PI
        while (to - from < -PI) to += 2 * PI
        return arc(o, r, from, to)
    }
    val (foot, tip) = P(a, a) to P(b, b)
    (round(P(m + 4.75 * s, m - 4.75 * s), foot, tip) + round(P(m - 4.75 * s, m + 4.75 * s), tip, foot)).moved(::put)
}

/** Where flowers stand along the four edges. The same ground for the same size, and none in a hole. */
fun spots(width: Double, height: Double, cell: Double, holes: List<Hole> = emptyList()): List<Spot> {
    val columns = ceil(width / cell - 1e-6).toInt()
    val rows = ceil(height / cell - 1e-6).toInt()
    val deep = max(2, min(5, (min(columns, rows) / 5.0).roundToInt()))
    var state = columns * 97L + rows
    fun next(): Double {
        state = (state * 1664525 + 1013904223) % 4294967296
        return state / 4294967296.0
    }
    val known = HashSet<Int>()
    val found = mutableListOf<Spot>()
    fun place(column: Int, row: Int, depth: Int) {
        val name = row * 4096 + column
        if (column < 0 || row < 0 || column >= columns || row >= rows || name in known) return
        if (next() > 0.62 * (1 - depth.toDouble() / deep).pow(1.6)) return
        val (x, y) = column * cell to row * cell
        if (holes.any { x < it.right && x + cell > it.left && y < it.bottom && y + cell > it.top }) return
        known += name
        found += Spot(x, y, 1 - depth.toDouble() / deep)
    }
    for (edge in 0 until 4) {
        val first = found.size
        for (depth in 0 until deep) {
            if (edge % 2 == 0) {
                for (column in 0 until columns) place(column, if (edge == 0) rows - 1 - depth else depth, depth)
            } else {
                for (row in 0 until rows) place(if (edge == 1) columns - 1 - depth else depth, row, depth)
            }
        }
        // The page shuffles each edge here: the numbers it draws for that are drawn too.
        for (i in found.size - first - 1 downTo 1) next()
    }
    return found
}
