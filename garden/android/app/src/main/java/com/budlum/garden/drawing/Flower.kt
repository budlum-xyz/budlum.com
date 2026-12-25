package com.budlum.garden.drawing

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/*
 * A flower in space: src/drawing/flower.ts of the page. Its petals are the
 * petals of a cell of the grid; here they rise from their foot, bend and stand
 * around a heart, so it can look anywhere. Folded together they make a bud.
 */

/** How wide a petal is, from its foot to its tip: the two arcs of the radius ten. */
private fun reach(u: Double): Double {
    val x = (u - 0.5) * Petal.LENGTH
    return max(0.0, sqrt(Petal.RADIUS * Petal.RADIUS - x * x) - (Petal.RADIUS - Petal.HALF))
}

private class Blade(val foot: V, val out: V, val up: V, val long: Double, val wide: Double, val rise: Double, val bend: Double, val cup: Double)
private class Laid(val faces: List<Face>, val depth: Double)

private const val N = 48

/** A petal or a leaf: two halves, each in its own light, and the line around them. */
private fun blade(eye: Eye, name: String, b: Blade, stuff: Stuff, edge: Pair<Tone, Double>, shade: Double, plain: Boolean): Laid {
    val across = b.up.cross(b.out).unit()
    val k = b.long * Petal.LENGTH / N
    val psi = b.cup * RAD
    val lean = DoubleArray(N + 1) { (b.rise + b.bend * it / N) * RAD }
    val mid = ArrayList<V>(N + 1).apply { add(b.foot) }
    for (i in 1..N) mid += mid[i - 1].plus(b.out, cos(lean[i]) * k).plus(b.up, sin(lean[i]) * k)
    fun normal(i: Int) = b.up.times(cos(lean[i])).plus(b.out, -sin(lean[i]))
    val rib = through(listOf(0, 10, 24, 38, N).map { eye.put(mid[it]) })
    fun side(s: Int) = through(
        listOf(0, 5, 14, 24, 34, 43, N).map { i ->
            val w = reach(i.toDouble() / N) * b.wide * b.long
            eye.put(mid[i].plus(across, s * w * cos(psi)).plus(normal(i), w * sin(psi)))
        },
    )
    val (foot, tip) = eye.put(mid[0]) to eye.put(mid[N])
    val short = far(foot, tip) < 0.4
    val turned = eye.see(normal(26)).z < 0
    val own = if (turned) Stuff(stuff.ramp, max(1.0, stuff.from - 0.8), max(2.0, stuff.to - 1.3)) else stuff
    val halves = listOf(1, -1).map { s ->
        fun out(i: Int) = normal(i).times(cos(psi)).plus(across, -s * sin(psi)).times(if (turned) -1.0 else 1.0)
        val steps = List(13) { j ->
            val u = j / 12.0
            val light = eye.light(out((u * N).roundToInt()))
            (own.from + (own.to - own.from) * light - shade * power(1 - min(1.0, u / 0.62), 1.6)).coerceIn(1.0, 9.0)
        }
        side(s) to steps
    }
    val rim = halves[0].first + halves[1].first.back()
    fun fill(steps: List<Double>) = if (short) Fill(Tone(own.ramp, halves[0].second[6].roundToInt())) else between(foot, tip, own.ramp, steps)
    val depth = eye.depth(mid[30])
    // From far off the two halves are one, in the light between theirs.
    if (plain) return Laid(listOf(Face(name, listOf(Run(rim)), fill(halves[0].second.mapIndexed { i, v -> (v + halves[1].second[i]) / 2 }), edge)), depth)
    val faces = halves.mapIndexed { j, (curves, steps) ->
        Face("$name ${if (j == 1) "left" else "right"}", listOf(Run(curves + rib.back())), if (short) Fill(Tone(own.ramp, steps[6].roundToInt())) else between(foot, tip, own.ramp, steps))
    }
    return Laid(faces + Face("$name line", listOf(Run(rim), Run(rib.take(3), open = true)), line = edge), depth)
}

/** The rounds of petals of a kind, as the brand draws them: a cross, two crosses, four crosses. */
private class Round(val count: Int, val from: Double, val rise: Double, val bend: Double, val long: Double, val wide: Double)

private val ROUNDS = mapOf(
    4 to listOf(Round(4, 45.0, 26.0, -30.0, 1.0, 1.22)),
    8 to listOf(Round(4, 0.0, 12.0, -26.0, 1.02, 1.02), Round(4, 45.0, 34.0, -30.0, 0.94, 1.02)),
    16 to listOf(Round(8, 22.5, 4.0, -20.0, 1.02, 0.86), Round(4, 0.0, 24.0, -30.0, 0.94, 0.92), Round(4, 45.0, 42.0, -32.0, 0.84, 0.92)),
)

/** What a flower is made of. `open` goes from 0, a bud, to 1. */
class Bloom(val kind: Int, val open: Double, val petals: Petals)

/** Where a flower stands and looks: from its root to its head, to a side, and how far down from straight up. */
class Stand(val root: V, val head: V, val side: Double, val nod: Double, val size: Double, val turn: Double = 0.0)

private class Frame(val axis: V, val e: V, val f: V)

private fun frame(side: Double, nod: Double, turn: Double): Frame {
    val axis = V(sin(side * RAD) * sin(nod * RAD), cos(nod * RAD), cos(side * RAD) * sin(nod * RAD))
    val g = if (V(0.0, 1.0, 0.0).cross(axis).long < 1e-3) V(1.0, 0.0, 0.0) else V(0.0, 1.0, 0.0001).cross(axis).unit()
    val f = axis.cross(g).unit()
    val (ct, st) = cos(turn * RAD) to sin(turn * RAD)
    return Frame(axis, g.times(ct).plus(f, st), f.times(ct).plus(g, -st))
}

private fun nod(nod: Double, open: Double) = nod * (0.4 + 0.6 * open.coerceIn(0.0, 1.0))

/** The head of a flower, its middle at `at`. */
fun head(eye: Eye, name: String, at: V, side: Double, nod: Double, turn: Double, size: Double, bloom: Bloom): List<Face> {
    // A bud stands up straighter than the flower it becomes.
    val fr = frame(side, nod(nod, bloom.open), turn)
    val closed = 1 - bloom.open.coerceIn(0.0, 1.0)
    val stuff = bloom.petals.stuff
    val plain = size < 0.66
    val laid = mutableListOf<Laid>()
    ROUNDS.getValue(if (plain && bloom.kind == 16) 8 else bloom.kind).forEachIndexed { r, round ->
        for (i in 0 until round.count) {
            val a = (round.from + 360.0 / round.count * i) * RAD
            val out = fr.e.times(cos(a)).plus(fr.f, sin(a))
            // Closed, they stand up and lean on each other; each opens a little after the one beside it.
            val late = (bloom.open * 1.35 - i.toDouble() / round.count * 0.35 * (if (closed > 0) 1 else 0)).coerceIn(0.0, 1.0)
            val shut = 1 - late
            val one = blade(
                eye, "petal ${r + 1}.${i + 1}",
                Blade(
                    at.plus(out, (0.7 + 0.7 * shut) * size), out, fr.axis, round.long * size * (1 + 0.04 * shut), round.wide * (1 + 0.1 * shut),
                    round.rise + (66 - round.rise) * shut, round.bend + (40 - round.bend) * shut, 16 + 14 * shut,
                ),
                stuff, bloom.petals.edge to 0.3 * sqrt(size), 1.4, plain,
            )
            laid += Laid(one.faces, one.depth + r * 0.02)
        }
    }
    laid.sortBy { it.depth }
    // The heart is a sparkle that lies on the petals; whatever stands nearer than it covers it.
    val seat = at.plus(fr.axis, 1.5 * size)
    val seen = eye.see(fr.axis).z
    fun lie(o: Outline, there: V) = o.lay(eye, Plane(there, fr.e, fr.f.times(-1.0)))
    val gold = bloom.petals.heart
    val heart = if (bloom.open > 0.35 && seen > -0.05) {
        val tone = Tone(gold.ramp, (gold.from + (gold.to - gold.from) * eye.light(fr.axis)).coerceIn(1.0, 9.0).roundToInt())
        listOf(Face("heart", listOf(Run(lie(sparkle(2.9 * size * (bloom.open * 1.4 - 0.4).coerceIn(0.2, 1.0), 1.5), seat))), Fill(tone)))
    } else {
        emptyList()
    }
    val limit = eye.depth(seat) + 2.2 * size
    val (before, after) = laid.partition { it.depth <= limit }
    // What the petals grow from: it shows between their feet.
    val cup = listOf(Face("cup", listOf(Run(lie(circle(1.9 * size), at))), Fill(Tone(stuff.ramp, max(1, (stuff.from - 1).roundToInt())))))
    val all = (if (seen < 0) emptyList() else cup) + before.flatMap { it.faces } + heart + after.flatMap { it.faces } + (if (seen < 0) cup else emptyList())
    return all.map { it.with(name = "$name / ${it.name}") }
}

/** A stem from the root to the head, thinner on its way, with the light on its left. */
private fun stem(eye: Eye, name: String, root: V, top: V, bow: V, thick: Double, stuff: Stuff): List<Face> {
    val m = V((root.x + top.x) / 2, (root.y + top.y) / 2, (root.z + top.z) / 2).plus(bow)
    val us = listOf(0.0, 0.33, 0.66, 1.0)
    val middle = us.map { u -> eye.put(root.times((1 - u) * (1 - u)).plus(m, 2 * u * (1 - u)).plus(top, u * u)) }
    fun strip(k: Double) = through(
        middle.mapIndexed { i, p ->
            val (a, b) = middle[max(0, i - 1)] to middle[min(3, i + 1)]
            val l = hypot(b.x - a.x, b.y - a.y).let { if (it == 0.0) 1.0 else it }
            val w = thick * eye.zoom * (1 - 0.38 * us[i]) * k
            P(p.x - (b.y - a.y) / l * w, p.y + (b.x - a.x) / l * w)
        },
    )
    fun beside(from: Double, to: Double) = listOf(Run(strip(from) + strip(to).back()))
    return listOf(
        Face("$name / stem", beside(-1.0, 1.0), Fill(Tone(stuff.ramp, stuff.from.roundToInt()))),
        Face("$name / stem light", beside(-0.75, -0.05), Fill(Tone(stuff.ramp, ((stuff.from + stuff.to) / 2).roundToInt()))),
    )
}

/** A whole flower: the leaves at its foot, the stem, the head. */
fun flower(eye: Eye, name: String, stand: Stand, bloom: Bloom): List<Face> {
    val (root, size) = stand.root to stand.size
    val top = root.plus(stand.head)
    val axis = frame(stand.side, nod(stand.nod, bloom.open), 0.0).axis
    val tall = stand.head.long
    val seat = top.plus(axis, -0.6 * size)
    val bow = V(-axis.x * tall * 0.16 - stand.head.x * 0.28, tall * 0.1, -axis.z * tall * 0.12)
    val leaf = bloom.petals.leaf
    val leaves = listOf(Triple(0.1, stand.side + 104, 0.86), Triple(0.2, stand.side - 82, 0.74), Triple(0.36, stand.side + 188, 0.5)).mapIndexed { i, (u, a, long) ->
        blade(
            eye, "$name / leaf ${i + 1}",
            Blade(
                V(root.x + stand.head.x * u * 0.4, root.y + tall * u, root.z + stand.head.z * u * 0.4), V(sin(a * RAD), 0.0, cos(a * RAD)), V(0.0, 1.0, 0.0),
                long * size * (tall / (20 * size)).coerceIn(0.7, 1.15), 0.92, 62.0 - i * 8, -74.0, 24.0,
            ),
            leaf, bloom.petals.leafEdge to 0.22 * sqrt(size) * eye.zoom, 0.9, size < 0.66,
        )
    }
    val middle = eye.depth(root.plus(stand.head, 0.3))
    val (behind, before) = leaves.partition { it.depth <= middle }
    val wide = head(eye, name, top, stand.side, stand.nod, stand.turn, size, bloom).map { face -> face.line?.let { face.with(line = it.first to it.second * eye.zoom) } ?: face }
    val post = stem(eye, name, root, seat, bow, 0.62 * sqrt(size), leaf)
    val (back, near) = behind.flatMap { it.faces } to before.flatMap { it.faces }
    // Looked at from behind, the stem stands before its petals.
    return if (eye.see(axis).z >= -0.12) back + post + near + wide else back + wide + post + near
}

