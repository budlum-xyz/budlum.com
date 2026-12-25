package com.budlum.garden.drawing

import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sign

/** The camera the page shows the sparkle to when its button is pressed, and the garden's paper. */
private const val YAW = -26.0
private const val PITCH = 20.0

/**
 * The sparkle cut like a stone, as src/drawing/things.ts draws it: from its
 * middle a ridge to each tip, and a facet on either side of it.
 */
fun gem(zoom: Double, x: Double, y: Double): List<Face> {
    val eye = Eye(YAW, PITCH, zoom, x, y)
    val reach = 21.0
    val high = 6.2
    val s = reach / 12
    val (e, w) = 11 * s to 1.15 * s
    fun front(z: Double) = Plane(V(0.0, 0.0, z), V(1.0, 0.0, 0.0), V(0.0, -1.0, 0.0))
    fun put(p: P, z: Double) = eye.put(V(p.x, -p.y, z))
    fun lift(p: P) = high * max(0.0, 1 - hypot(p.x, p.y) / (reach * 0.98)).pow(1.15)
    val tips = listOf(P(0.0, -1.0), P(1.0, 0.0), P(0.0, 1.0), P(-1.0, 0.0))
    val facets = tips.flatMapIndexed { i, tip ->
        val next = tips[(i + 1) % 4]
        val corner = P((tip.x + next.x) * e, (tip.y + next.y) * e)
        // The arc between two arms, halved: each half belongs to the facet of its own arm.
        val from = atan2(tip.y * e - corner.y, tip.x * e - corner.x)
        val mid = from - PI / 4
        listOf(arc(corner, e - w, from, mid), arc(corner, e - w, mid, mid - PI / 4)).mapIndexed { k, half ->
            val arm = if (k == 0) tip else next
            val end = P(arm.x * reach * 0.965, arm.y * reach * 0.965)
            val inner = if (k == 0) half.last().d else half[0].a
            val outer = if (k == 0) half[0].a else half.last().d
            val curves = half.moved { put(it, 0.0) }
            val (a, b) = put(P(0.0, 0.0), high) to put(end, 0.3)
            val (first, last) = curves[0].a to curves.last().d
            val loop = if (k == 0) listOf(line(a, b), line(b, first)) + curves + line(last, a) else listOf(line(a, first)) + curves + listOf(line(last, b), line(b, a))
            var n = V(end.x, -end.y, -high).cross(V(inner.x, -inner.y, -high)).unit()
            if (n.z < 0) n = n.times(-1.0)
            val base = 2.6 + 6.0 * eye.light(V(n.x * 1.5, n.y * 1.5, n.z))
            val steps = listOf(1.1, 0.2, -0.5).map { (base + it).coerceIn(1.0, 9.0) }
            val half2 = P(outer.x / 2, outer.y / 2)
            Face("facet ${i * 2 + k + 1}", listOf(Run(loop)), between(a, b, 'i', steps)) to eye.depth(V(half2.x, -half2.y, lift(half2)))
        }
    }
    val top = V(0.0, 0.0, high + 0.4 * eye.see(V(0.0, 0.0, 1.0)).z.let { if (it == 0.0) 1.0 else sign(it) })
    val light = Face("light", listOf(Run(sparkle(3.4, 1.3).lay(eye, front(0.0).to(top)))), Fill(Tone('i', 9)))
    return body(eye, "body", sparkle(reach, 1.15), front(0.0), 4.6, Stuff('i', 1.6, 5.6, 1.6), 1.0) + facets.sortedBy { it.second }.map { it.first } + light
}

private fun line(a: P, b: P) = Curve(a, P(a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3), P(b.x - (b.x - a.x) / 3, b.y - (b.y - a.y) / 3), b)
