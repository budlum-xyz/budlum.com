package com.budlum.garden.drawing

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/* Small sums that everything drawn here is made with: those of the page, in src/own/shapes.ts. */

/** A point. */
data class P(val x: Double, val y: Double)

internal const val RAD = Math.PI / 180

internal fun clamp(value: Double, low: Double = 0.0, high: Double = 1.0) = min(high, max(low, value))

/** The same numbers every time: a drawing does not shuffle itself. */
internal class Chance(seed: Long) {
    private var state = seed and WHOLE

    fun next(): Double {
        state = (state * 1664525 + 1013904223) and WHOLE
        return state / 4294967296.0
    }

    private companion object {
        const val WHOLE = 0xFFFFFFFFL
    }
}

/** A number that stays with a word: which flower somebody is, which colour their letter stands on. */
fun numberOf(word: String): Long {
    var h = 0x811C9DC5.toInt()
    for (one in word) h = (h xor one.code) * 16777619
    return (h xor (h ushr 13)).toLong() and 0xFFFFFFFFL
}

/** One line of an outline: its first point, and three more for every curve. */
class Ring(val points: List<P>, val open: Boolean)

/** An outline of [Outlines]: numbers in pairs, and behind every ring a Z, or a semicolon where it stays open. */
internal fun rings(outline: String): List<Ring> {
    val out = mutableListOf<Ring>()
    var from = 0
    for ((i, one) in outline.withIndex()) {
        if (one != 'Z' && one != ';') continue
        val numbers = outline.substring(from, i).trim().split(' ').map { it.toDouble() }
        out += Ring(numbers.chunked(2) { P(it[0], it[1]) }, open = one == ';')
        from = i + 1
    }
    return out
}

/** Where the units of a drawing come to lie: moved, turned and sized, one after another, as a canvas has it. */
class Place(private val a: Double = 1.0, private val b: Double = 0.0, private val c: Double = 0.0, private val d: Double = 1.0, private val e: Double = 0.0, private val f: Double = 0.0) {
    fun at(x: Double, y: Double) = P(a * x + c * y + e, b * x + d * y + f)

    fun moved(x: Double, y: Double) = at(x, y).let { Place(a, b, c, d, it.x, it.y) }

    fun sized(x: Double, y: Double = x) = Place(a * x, b * x, c * y, d * y, e, f)

    fun turned(degrees: Double): Place {
        val (cos, sin) = cos(degrees * RAD) to sin(degrees * RAD)
        return Place(a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, e, f)
    }

    /** How large a unit is there. */
    val size get() = sqrt(abs(a * d - b * c))
}

/** A part of a curve that bends once, as one that may bend twice: its two handles. */
internal fun handles(from: P, bend: P, to: P) =
    listOf(P(from.x + (bend.x - from.x) * 2 / 3, from.y + (bend.y - from.y) * 2 / 3), P(to.x + (bend.x - to.x) * 2 / 3, to.y + (bend.y - to.y) * 2 / 3), to)

/** The same for one that does not bend. */
internal fun straight(from: P, to: P) =
    listOf(P(from.x + (to.x - from.x) / 3, from.y + (to.y - from.y) / 3), P(from.x + (to.x - from.x) * 2 / 3, from.y + (to.y - from.y) * 2 / 3), to)
