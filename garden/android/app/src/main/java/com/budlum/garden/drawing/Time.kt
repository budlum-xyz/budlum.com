package com.budlum.garden.drawing

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * What moves is a number that goes somewhere. The curves are those of the
 * films in the design file, as the page has them in src/own/time.ts. Time is
 * counted in seconds.
 */
enum class Curve(private val x1: Double, private val y1: Double, private val x2: Double, private val y2: Double) {
    L(0.0, 0.0, 1.0, 1.0),
    O(0.23, 1.0, 0.32, 1.0),
    IO(0.65, 0.0, 0.35, 1.0),
    S(0.37, 0.0, 0.63, 1.0),
    D(0.32, 0.72, 0.0, 1.0),
    I(0.55, 0.0, 0.9, 0.45),
    B(0.34, 1.45, 0.5, 1.0),
    BB(0.3, 1.9, 0.5, 1.0),
    UP(0.2, 0.6, 0.4, 1.0),
    DN(0.6, 0.0, 0.85, 0.45),
    ;

    /** Read once for every hundredth of its time, and between them straight. */
    private val known by lazy {
        fun at(a: Double, b: Double, t: Double) = 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t
        DoubleArray(STEPS + 1) { i ->
            var (low, high) = 0.0 to 1.0
            var t = 0.0
            repeat(22) {
                t = (low + high) / 2
                if (at(x1, x2, t) < i / STEPS.toDouble()) low = t else high = t
            }
            if (i == 0) 0.0 else if (i == STEPS) 1.0 else at(y1, y2, t)
        }
    }

    /** Where it is at [part] of its time. */
    fun at(part: Double): Double {
        if (part <= 0) return 0.0
        if (part >= 1) return 1.0
        if (this == L) return part
        val x = part * STEPS
        val i = x.toInt()
        return known[i] + (known[i + 1] - known[i]) * (x - i)
    }

    private companion object {
        const val STEPS = 100
    }
}

/** One number over time. Moves can be said ahead of time; what is said later for the same time takes over from where the number is then. */
class Track(private var rest: Double) {
    private class Part(val from: Double, val to: Double, val a: Double, val b: Double, val e: Curve)

    private val parts = mutableListOf<Part>()

    /** Put it there, now and for good. */
    fun set(value: Double) {
        parts.clear()
        rest = value
    }

    /** From [t] on, go to [value] in [long]. */
    fun to(t: Double, long: Double, value: Double, e: Curve = Curve.O) {
        val a = at(t)
        while (parts.isNotEmpty() && parts.last().from >= t) parts.removeAt(parts.size - 1)
        val last = parts.lastOrNull()
        if (last != null && last.to > t) {
            parts.removeAt(parts.size - 1)
            cut(last, t)
        }
        parts += Part(t, t + max(long, 0.001), a, value, e)
    }

    /** A move that is broken off keeps its way until then. */
    private fun cut(one: Part, until: Double) {
        val steps = min(8, max(1, ceil((until - one.from) / 0.03).toInt()))
        var before = one.a
        for (i in 1..steps) {
            val t = one.from + (until - one.from) * i / steps
            val value = one.a + (one.b - one.a) * one.e.at((t - one.from) / (one.to - one.from))
            parts += Part(one.from + (until - one.from) * (i - 1) / steps, t, before, value, Curve.L)
            before = value
        }
    }

    fun at(t: Double): Double {
        for (i in parts.indices.reversed()) {
            val one = parts[i]
            if (t >= one.to) return one.b
            if (t >= one.from) return one.a + (one.b - one.a) * one.e.at((t - one.from) / (one.to - one.from))
        }
        return parts.firstOrNull()?.a ?: rest
    }

    /** Where it will be when all is done. */
    val end get() = parts.lastOrNull()?.b ?: rest

    /** Whether it is still on its way, or will be. */
    fun busy(t: Double) = parts.isNotEmpty() && parts.last().to > t
}
