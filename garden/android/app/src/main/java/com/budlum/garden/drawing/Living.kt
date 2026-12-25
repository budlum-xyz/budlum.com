package com.budlum.garden.drawing

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sign
import kotlin.math.sin

/*
 * What the flowers of a garden do: src/own/living.ts of the page. They come
 * up one after another, stand open while their person is there and close into
 * themselves when they have gone, turn to one another and talk.
 */

/** Somebody in the garden, and whether their phone is there now. */
data class Person(val id: String, val here: Boolean)

/* How long each takes, in milliseconds. */
private const val LAYER = 520.0
private const val APART = 240.0
private const val FLOWER = 1300.0
private const val NEXT = 110.0
private const val OPEN = 1150.0
private const val MOVE = 900.0
private const val TURN = 700.0

/** When all three layers lie on one another. */
const val LAID = LAYER + 2 * APART

/** The layers at `time` after the garden began to grow. */
fun laid(time: Double) = Layers(clamp(time / LAYER), clamp((time - APART) / LAYER), clamp((time - 2 * APART) / LAYER))

/** How far a petal bends inwards while something is said, 0 to 1: words, and pauses between them. */
private fun said(time: Double) =
    clamp(0.55 + 0.45 * sin(time * 0.0132) + 0.35 * sin(time * 0.0291 + 1.3)) * clamp(0.62 + 0.9 * sin(time * 0.0031 + 0.6))

private class Move(val from: Double, val to: Double, val since: Double, val long: Double) {
    constructor(still: Double) : this(still, still, 0.0, 1.0)

    fun at(now: Double) = mix(from, to, ease((now - since) / long))

    fun go(next: Double, now: Double, long: Double) = if (to == next) this else Move(at(now), next, now, long)
}

private class Mind(val id: String, val phase: Double, val born: Double, var open: Move, var stand: Pose) {
    var side = Move(stand.side)
    var nod = Move(stand.nod)
    var lean = Move(0.0)
    var x = Move(stand.x)
    var y = Move(stand.y)
    var size = Move(stand.size)
    var tall = Move(stand.tall)
    var turn = Move(stand.turn)

    /** When they left for good. */
    var leaves: Double? = null

    fun move(to: Pose, now: Double) {
        x = x.go(to.x, now, MOVE)
        y = y.go(to.y, now, MOVE)
        size = size.go(to.size, now, MOVE)
        tall = tall.go(to.tall, now, MOVE)
        turn = turn.go(to.turn, now, MOVE)
        stand = to
    }

    fun far(from: Mind) = hypot(stand.x - from.stand.x, (stand.y - from.stand.y) * 1.6)
}

private class Talk(val one: String, val two: String, val since: Double, val until: Double)

class Living {
    private val minds = LinkedHashMap<String, Mind>()
    private val chance = Chance(5)
    private var talk: Talk? = null
    private var quietUntil = 0.0
    private var began = false

    /** Everybody who is in the garden now. `grown` puts them there at once; `first` is how long the first of them waits. */
    fun set(people: List<Person>, now: Double, grown: Boolean, first: Double = 0.0) {
        val places = stands(people.size)
        val ids = people.map { it.id }.toSet()
        // Whoever left the garden for good closes, and is gone from the ground after it.
        for (mind in minds.values) if (mind.id !in ids && mind.leaves == null) mind.leaves = now
        people.forEachIndexed { i, one ->
            val open = if (one.here) 1.0 else 0.0
            val mind = minds[one.id]
            if (mind != null && mind.leaves == null) {
                mind.move(places[i], now)
                mind.open = mind.open.go(open, now, OPEN)
            } else {
                val born = if (grown) -1e6 else now + first + i * NEXT
                minds[one.id] = Mind(one.id, chance.next() * 1000, born, Move(open), places[i])
            }
        }
        if (!began) {
            began = true
            quietUntil = now + first + people.size * NEXT + FLOWER + 500
        }
    }

    /** Two who stand near each other begin to talk, or have done. */
    private fun chat(now: Double) {
        val going = talk
        if (going != null) {
            if (now < going.until) return
            talk = null
            quietUntil = now + mix(1600.0, 4200.0, chance.next())
            return
        }
        if (now < quietUntil) return
        val awake = minds.values.filter { it.leaves == null && it.open.to == 1.0 && now - it.born > FLOWER }
        if (awake.size < 2) {
            quietUntil = now + 1500
            return
        }
        val one = awake[(chance.next() * awake.size).toInt()]
        val near = awake.filter { it !== one }.sortedBy { it.far(one) }
        val two = near[(chance.next() * min(3, near.size)).toInt()]
        talk = Talk(one.id, two.id, now, now + mix(2600.0, 5200.0, chance.next()))
    }

    /** Everybody as they are at `now`. */
    fun beings(now: Double, talks: Boolean = true): List<Pose> {
        if (talks) chat(now)
        val going = talk
        val out = ArrayList<Pose>()
        for (mind in minds.values.toList()) {
            val stand = mind.stand
            var side = stand.side
            var nod = stand.nod
            var lean = 0.0
            var speaks = 0.0
            val partner = if (going?.one == mind.id) going.two else if (going?.two == mind.id) going.one else null
            val other = partner?.let { minds[it] }
            if (going != null && other != null && mind.open.to == 1.0) {
                val dx = other.stand.x - stand.x
                val way = if (abs(dx) < 60) 0.0 else sign(dx)
                side = way * 38 + if (way == 0.0) stand.side else 0.0
                lean = way * 0.09
                nod = if (other.stand.y < stand.y - 60) 14.0 else 4.0
                // They take turns: each says something for a second and a bit.
                val time = now - going.since
                val turn = floor(time / 1500) % 2 == 0.0
                if (turn == (going.one == mind.id)) speaks = said(time + mind.phase) * clamp((time - 350) / 300) else nod += 5 * sin(time * 0.006)
            }
            mind.side = mind.side.go(side, now, TURN)
            mind.lean = mind.lean.go(lean, now, TURN)
            if (abs(mind.nod.to - nod) > 3 || mind.nod.to == stand.nod || nod == stand.nod) mind.nod = mind.nod.go(nod, now, TURN)
            val breath = sin(now / 1450 + mind.phase)
            val awake = mind.open.at(now)
            var grown = clamp((now - mind.born) / FLOWER)
            var open = awake * (1 - 0.3 * speaks)
            mind.leaves?.let { left ->
                val gone = (now - left) / OPEN
                open *= 1 - ease(gone)
                grown = 1 - clamp((gone - 0.85) / 0.8)
            }
            if (mind.leaves != null && grown <= 0) {
                minds.remove(mind.id)
                continue
            }
            out += Pose(
                x = mind.x.at(now),
                y = mind.y.at(now),
                size = mind.size.at(now),
                tall = mind.tall.at(now),
                lean = mind.lean.at(now) + 0.016 * breath,
                side = mind.side.at(now) + 1.8 * sin(now / 1900 + mind.phase * 1.7) * awake,
                nod = mind.nod.at(now) + breath,
                turn = mind.turn.at(now) + 1.6 * breath,
                open = open,
                grown = grown,
            )
        }
        return out
    }

    /** Whether somebody still comes, goes, opens or closes: then every picture counts. */
    fun busy(now: Double) = minds.values.any {
        it.leaves != null || now - it.born < FLOWER + 60 || now - it.open.since < it.open.long || now - it.x.since < it.x.long
    }
}
