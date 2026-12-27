package com.budlum.garden.drawing

import kotlin.math.max
import kotlin.math.sin

/** Where somebody stands: how large, how long the stem is and how it leans, and where they look by themselves. */
class Stand(val s: Double, val stem: Double, val bend: Double = 0.0, val rx: Double = 14.0, val ry: Double = -10.0)

/**
 * One flower and everything about it that moves. It is somebody: it comes up
 * out of the ground, opens its middle first and then its petals, breathes,
 * blinks, nods, and goes again. The page has the same movements in
 * src/own/living.ts, and more of them.
 */
class Rig(private val kind: Kind, private val stand: Stand) {
    private val petals = petalsOf(kind.petals)
    private val bends = petals.map { Track(it.lift) }
    private val rx = Track(stand.rx)
    private val ry = Track(stand.ry)
    private val heart = Track(1.0)
    private val up = Track(1.0)
    private val head = Track(1.0)
    private val there = Track(1.0)
    private val grown = List(2) { Track(1.0) }
    private val leaves = List(2) { Track(0.0) }
    private val line = listOf(rx, ry, heart, up, head, there) + grown + leaves + bends
    private var amount = 1.0

    /** When what it was told last is done. */
    var until = 0.0
        private set

    private fun done(t: Double) {
        until = max(until, t)
    }

    fun look(t: Double, long: Double, rx: Double, ry: Double, e: Curve = Curve.IO) {
        this.rx.to(t, long, rx, e)
        this.ry.to(t, long, ry, e)
        done(t + long)
    }

    /** 1 is open, 0 a bud. The petals go one after another: outside first when it opens, inside first when it closes. */
    fun open(t: Double, amount: Double, step: Double = 0.028, long: Double = 0.42, e: Curve? = null) {
        val order = if (amount > 0.6) petals.indices.reversed() else petals.indices
        val curve = e ?: if (amount > this.amount) Curve.B else Curve.IO
        order.forEachIndexed { k, i -> bends[i].to(t + k * step, long, petals[i].bent(amount), curve) }
        this.amount = amount
        done(t + petals.size * step + long)
    }

    fun blink(t: Double) {
        val was = amount
        open(t, was * 0.55, 0.0, 0.1, Curve.IO)
        open(t + 0.13, was, 0.004, 0.2, Curve.O)
    }

    fun nod(t: Double, times: Int = 2, far: Double = 13.0) {
        val (up, side) = rx.end to ry.end
        for (i in 0 until times) {
            look(t + i * 0.3, 0.14, up + far, side, Curve.S)
            look(t + i * 0.3 + 0.14, 0.16, up - 2, side, Curve.S)
        }
        look(t + times * 0.3, 0.16, up, side, Curve.S)
    }

    /** Under the ground. */
    fun gone() {
        up.set(0.0)
        head.set(0.12)
        there.set(0.0)
        heart.set(0.0)
        rx.set(66.0)
        ry.set(0.0)
        bends.forEach { it.set(84.0) }
        grown.forEach { it.set(0.0) }
        leaves[0].set(-50.0)
        leaves[1].set(50.0)
        amount = 0.0
    }

    /** Out of the ground: the stem, the leaves, the middle, and then the petals. */
    fun grow(t: Double) {
        val long = 0.62
        up.to(t, long, 1.0)
        there.to(t, 0.12, 1.0, Curve.L)
        head.to(t, long, 1.0)
        for (i in 0..1) {
            grown[i].to(t + 0.2 + i * 0.07, 0.42, 1.0, Curve.B)
            leaves[i].to(t + 0.2 + i * 0.07, 0.5, 0.0, Curve.B)
        }
        val a = t + long * 0.62
        heart.to(t + 0.04, 0.22, 0.8)
        heart.to(a, 0.3, 1.0, Curve.B)
        open(a + 0.1, 1.0, 0.03, 0.46)
        look(a + 0.06, 0.6, stand.rx, stand.ry, Curve.O)
    }

    /** It is over: it closes, and the ground takes it back. */
    fun leave(t: Double) {
        look(t, 0.5, 60.0, 0.0)
        open(t + 0.08, 0.0, 0.022, 0.34)
        val a = t + 0.3 + 0.022 * petals.size
        val long = 0.46
        heart.to(a - 0.2, 0.2, 0.8, Curve.IO)
        for (i in 0..1) {
            leaves[i].to(a - 0.12, 0.34, if (i == 0) -50.0 else 50.0, Curve.IO)
            grown[i].to(a + 0.06, 0.3, 0.0, Curve.I)
        }
        up.to(a + 0.1, long, 0.0, Curve.IO)
        head.to(a + 0.1, long, 0.12, Curve.IO)
        there.to(a + 0.1 + long - 0.08, 0.08, 0.0, Curve.L)
        done(a + 0.15 + long)
    }

    fun busy(t: Double) = line.any { it.busy(t) }

    /** How it is now. [lean] and [leaf] are its breath, on top of what it was told. */
    fun pose(t: Double, lean: Double = 0.0, leaf: Double = 0.0): Pose {
        val (up, side) = rx.at(t) to ry.at(t)
        return Pose(
            kind, petals, bends.map { it.at(t) }, up, side, 30 * sin(side * RAD), -16 * sin((up - 12) * RAD), head.at(t), there.at(t), heart.at(t),
            this.up.at(t), stand.stem, stand.bend, LEAF_AT, List(2) { Leaf(grown[it].at(t), leaves[it].at(t) + leaf) }, lean,
        )
    }

    private companion object {
        /** How far up the stem its leaves are. */
        const val LEAF_AT = 0.42
    }
}
