package com.budlum.garden.drawing

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** How many cubes a screen has: as many as fit, all alike, and none cut at an edge. A phone has eighteen beside each other. */
class Cells(val columns: Int, val rows: Int, val cell: Float, val row: Float) {
    companion object {
        /** [dot] is a point of the page in points of the screen. */
        fun of(width: Int, height: Int, dot: Float): Cells {
            val wide = width / dot.toDouble()
            val columns = if (wide < 700) 18 else 2 * max(16, (wide / min(34.0, max(21.3, wide / 64)) / 2).roundToInt())
            val cell = width.toFloat() / columns
            val rows = max(12, (height / cell).roundToInt())
            return Cells(columns, rows, cell, height.toFloat() / rows)
        }
    }
}

/** Cubes that are taken away: the first column and row, how many columns and how many rows. */
data class Hole(val column: Int, val row: Int, val columns: Int, val rows: Int) {
    fun has(x: Int, y: Int) = x >= column && x < column + columns && y >= row && y < row + rows

    /** Whether a cube is in it or beside it. */
    fun touches(x: Int, y: Int) = x >= column - 1 && x <= column + columns && y >= row - 1 && y <= row + rows
}

/** The open cubes, in three strengths: they gather above on the right and below on the left. */
fun opened(columns: Int, rows: Int, seed: Long): Map<Int, Int> {
    val next = Chance(seed)
    val noise = List(rows) { DoubleArray(columns) { next.next() } }
    val out = mutableMapOf<Int, Int>()
    for (r in 0 until rows) for (c in 0 until columns) {
        val edge = max(0.0, 1 - minOf(c, columns - 1 - c, r, rows - 1 - r) / 3.2) * 0.5
        val tr = hypot((columns - 1 - c) / (columns * 0.3), r / (rows * 0.42))
        val bl = hypot(c / (columns * 0.3), (rows - 1 - r) / (rows * 0.42))
        val tl = hypot(c / (columns * 0.2), r / (rows * 0.22))
        val br = hypot((columns - 1 - c) / (columns * 0.24), (rows - 1 - r) / (rows * 0.26))
        val q = maxOf(1 - tr, 1 - bl, 0.55 - tl * 0.55, 0.8 - br * 0.8, 0.0)
        val near = (noise[r][(c + 1) % columns] + noise[(r + 1) % rows][c] + noise[r][c]) / 3
        if (near < (q * 0.62 + edge * 0.5) * 0.82) {
            val s = q + edge * 0.8
            out[r * columns + c] = if (s > 0.72) 0 else if (s > 0.42) 1 else 2
        }
    }
    return out
}

private val STRENGTH = doubleArrayOf(1.0, 0.62, 0.32)

/** A large hole is not a box: at its corners a few more cubes are missing. Each hole decides for itself, so one that changes leaves the others as they are. */
fun steps(holes: List<Hole>, columns: Int, rows: Int): List<Hole> {
    val out = mutableListOf<Hole>()
    for (hole in holes) {
        val (a, b, w, h) = hole
        if (w <= 5 || h <= 3) continue
        val next = Chance(a * 7919L + b * 104729L + w * 31L + 5)
        fun free(x: Int, y: Int) = x in 0 until columns && y in 0 until rows && holes.none { it !== hole && it.touches(x, y) }
        val corners = listOf(
            intArrayOf(a - 1, b, 0, 1), intArrayOf(a - 1, b + h - 1, 0, -1), intArrayOf(a + w, b, 0, 1),
            intArrayOf(a + w, b + h - 1, 0, -1), intArrayOf(a, b + h, 1, 0), intArrayOf(a + w - 1, b + h, -1, 0),
        )
        for ((c, r, dx, dy) in corners) {
            val skip = next.next() < 0.3
            val count = 1 + floor(next.next() * 3).toInt()
            val wide = next.next() > 0.5
            if (skip) continue
            for (i in 0 until count) {
                val x = c + dx * i
                val y = r + dy * i
                if (!free(x, y)) continue
                out += Hole(x, y, 1, 1)
                if (i > 0 || !wide) continue
                val ox = if (dx != 0) x else x + (if (c < a) -1 else 1)
                val oy = if (dy != 0) y else y + 1
                if (free(ox, oy)) out += Hole(ox, oy, 1, 1)
            }
        }
    }
    return out
}

/** How open a cube is, and how large its petals are, on top of what it was. */
class Light(val alpha: Double, val size: Double)

/** The cubes of a screen and what happens to them: those of the page, in src/own/ground.ts. */
class Cubes(val columns: Int, val rows: Int, seed: Long) {
    private class Lit(val from: Double, val to: Double, val part: Double)

    private val gone = BooleanArray(columns * rows)

    /** Since when a cube is there or gone. */
    private val since = DoubleArray(columns * rows) { -1.0 }
    private val lit = mutableMapOf<Int, Lit>()
    private val base = opened(columns, rows, seed)
    private var before = emptyList<Hole>()
    private var first = true
    private var last = 0.0

    /** Which of them have to be painted again. */
    val dirty = sortedSetOf<Int>()

    init {
        all()
    }

    fun all() {
        dirty += gone.indices
    }

    /**
     * These are missing now. Whatever is new goes away column by column, from
     * where the hole already was; what comes back does so the other way round.
     */
    fun holes(holes: List<Hole>, t: Double, atOnce: Boolean = false) {
        val wanted = BooleanArray(columns * rows)
        for (one in holes) for (y in max(0, one.row) until min(rows, one.row + one.rows)) for (x in max(0, one.column) until min(columns, one.column + one.columns)) wanted[y * columns + x] = true
        val now = atOnce || first
        first = false
        for (x in 0 until columns) {
            var y = 0
            while (y < rows) {
                val want = wanted[y * columns + x]
                if (gone[y * columns + x] == want) {
                    y += 1
                    continue
                }
                var end = y
                while (end + 1 < rows && wanted[(end + 1) * columns + x] == want && gone[(end + 1) * columns + x] != want) end += 1
                val above = y > 0 && wanted[(y - 1) * columns + x]
                val below = end + 1 < rows && wanted[(end + 1) * columns + x]
                val down = if (want) !below || above else !(above && !below)
                val wait = waits(if (want) holes else before, x, y, want)
                for (k in y..end) {
                    val i = k * columns + x
                    val late = wait + (if (down) k - y else end - k) * ROW
                    gone[i] = want
                    since[i] = if (now) -1.0 else t + late
                    if (now) dirty += i else last = max(last, t + late + 0.05)
                }
                y = end + 1
            }
        }
        before = holes
    }

    /** A large place opens a little unevenly; a word beside a button opens from the button on. */
    private fun waits(holes: List<Hole>, x: Int, y: Int, want: Boolean): Double {
        val (c, _, w, h) = holes.firstOrNull { it.has(x, y) } ?: return 0.0
        return if (h <= 2 && w < 12) (if (want) x - c else c + w - 1 - x) * 0.035 else (x * 37 % 11) * 0.009 + abs(x - c - w / 2.0) * 0.006
    }

    /** Whether a cube is there at [t]. */
    fun there(i: Int, t: Double) = i in gone.indices && (if (t >= since[i]) !gone[i] else gone[i])

    /** A press goes through the cubes like a drop through water. */
    fun wave(x: Double, y: Double, t: Double, far: Double = 7.3) {
        val c = floor(x).toInt()
        val r = floor(y).toInt()
        val reach = ceil(-far).toInt()..floor(far).toInt()
        for (j in reach) for (i in reach) {
            val d = hypot(i.toDouble(), j.toDouble())
            if (d >= far || c + i !in 0 until columns || r + j !in 0 until rows) continue
            val from = t + d * 0.055
            lit[(r + j) * columns + c + i] = Lit(from, from + 1.1, 1 - d / (far * 1.15))
        }
    }

    fun light(i: Int, t: Double): Light? {
        val one = lit[i] ?: return null
        if (t < one.from) return null
        val u = t - one.from
        fun way(from: Double, long: Double, a: Double, b: Double, e: Curve) = a + (b - a) * e.at(clamp((u - from) / long))
        val alpha = if (u < 0.36) way(0.0, 0.12, 0.0, one.part, Curve.O) else way(0.36, 0.7, one.part, 0.0, Curve.S)
        val size = if (u < 0.5) way(0.0, 0.36, 0.2, 1.0, Curve.B) else way(0.5, 0.56, 1.0, 0.3, Curve.IO)
        return if (alpha > 0.004) Light(alpha, size) else null
    }

    /** How open a cube is by itself. */
    fun open(i: Int) = base[i]?.let { STRENGTH[it] } ?: 0.0

    /** What changed since the last picture is put on the list. Whether there will be more of it. */
    fun step(t: Double, before: Double): Boolean {
        var more = false
        if (t < last + 0.1 || before < last) {
            for (i in since.indices) if (since[i] >= 0 && since[i] > before && since[i] <= t) mark(i)
            more = t < last
        }
        val over = lit.entries.iterator()
        while (over.hasNext()) {
            val (i, one) = over.next()
            if (t >= one.from) dirty += i
            if (t > one.to) over.remove()
            more = true
        }
        return more
    }

    /** A line belongs to the cubes on both sides of it. */
    private fun mark(i: Int) {
        dirty += i
        val x = i % columns
        if (x > 0) dirty += i - 1
        if (x < columns - 1) dirty += i + 1
        if (i >= columns) dirty += i - columns
        if (i + columns < gone.size) dirty += i + columns
    }

    private companion object {
        /** How long a hole takes from one row to the next. */
        const val ROW = 0.016
    }
}
