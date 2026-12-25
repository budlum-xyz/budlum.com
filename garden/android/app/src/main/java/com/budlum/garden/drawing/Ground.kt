package com.budlum.garden.drawing

import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/*
 * The flowers of the grid, where they stand and in which order they open:
 * src/own/ground.ts of the page. They are close together at the edges of a
 * screen, and fewer inside.
 */

/** A place that is taken, in cells. */
class Box(val left: Int, val top: Int, val right: Int, val bottom: Int)

/** A cell with a flower in it, and how near the edge it is: from there it fades. */
class Spot(val column: Int, val row: Int, val near: Double)

/** Where flowers stand along each edge: below, on the right, above, on the left. */
fun spots(columns: Int, rows: Int, taken: List<Box> = emptyList()): List<List<Spot>> {
    val deep = (min(columns, rows) / 4.2).roundToInt().coerceIn(3, 9)
    val known = HashSet<Int>()
    val chance = Chance(columns * 97 + rows)
    return List(4) { edge ->
        val some = ArrayList<Spot>()
        for (depth in 0 until deep) for (along in 0 until if (edge % 2 == 0) columns else rows) {
            val column = if (edge % 2 == 0) along else if (edge == 1) columns - 1 - depth else depth
            val row = if (edge % 2 == 1) along else if (edge == 0) rows - 1 - depth else depth
            val name = row * 4096 + column
            if (column !in 0 until columns || row !in 0 until rows || name in known) continue
            if (chance.next() > 0.52 * (1 - depth.toDouble() / deep).pow(1.9)) continue
            if (taken.any { column + 1 > it.left && column < it.right && row + 1 > it.top && row < it.bottom }) continue
            known += name
            some += Spot(column, row, 1 - depth.toDouble() / deep)
        }
        for (i in some.lastIndex downTo 1) {
            val j = (chance.next() * (i + 1)).toInt()
            some[i] = some[j].also { some[j] = some[i] }
        }
        some
    }
}

/** How many of them open at first, one edge after another; the others follow one by one. */
private const val ROUND = 0.62

/** The order in which the flowers open, and how many of them the first round has. */
fun turns(edges: List<List<Spot>>): Pair<List<Spot>, Int> {
    val first = edges.map { it.take(ceil(it.size * ROUND).toInt()) }
    val later = edges.mapIndexed { i, edge -> edge.drop(first[i].size) }
    val order = first.flatMapIndexed { i, edge ->
        when (i) {
            0 -> edge.sortedBy { it.column }
            1 -> edge.sortedByDescending { it.row }
            2 -> edge.sortedByDescending { it.column }
            else -> edge.sortedBy { it.row }
        }
    }
    val rest = (0 until (later.maxOfOrNull { it.size } ?: 0)).flatMap { i -> later.mapNotNull { it.getOrNull(i) } }
    return order + rest to order.size
}
