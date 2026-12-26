package com.budlum.garden.drawing

import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The three grounds there are, and the three things one can write with: white, black, and the colour the user chose. */
enum class Ground { LIGHT, DARK, COLORED }

/** What something is drawn with: a colour of the page ([Tone]), or one of [His]. */
interface Ink {
    val says: String
}

/** What does not change with the ground, because he painted it so. */
enum class His(val colour: Int) : Ink {
    STEM(0x6F8462),
    STEM_LINE(0x3E4A33),
    LEAF(0x7C9069),
    LEAF_LINE(0x4E5B42),
    HEART(0xADAC88),
    ;

    override val says get() = "#%06x".format(java.util.Locale.ROOT, colour)
}

/**
 * How the page looks, as it keeps it in the app (`light-276-c`): a ground, a
 * hue of the brand's ring, and what is written with. The page has the same in
 * src/look/look.ts, and the colours in src/look/look.css.
 */
data class Look(val ground: Ground, val ink: Ground = own(ground), val hue: Int = GREEN) {
    private val known = ConcurrentHashMap<Ink, Int>()

    /** What a colour is here. */
    fun of(ink: Ink): Int = known.getOrPut(ink) {
        when (ink) {
            is Tone -> read(ink.said[2 * ground.ordinal + if (this.ink == own(ground)) 0 else 1])
            is His -> SOLID or ink.colour
            else -> error("no colour is called ${ink.says}")
        }
    }

    /** `#fbfcfa`, or how far it stands from the hue, how strong and how light it is; and how much of it there is, where that is not all. */
    private fun read(said: String): Int {
        val word = said.split(' ')
        val fixed = word[0].startsWith("#")
        val colour = if (fixed) SOLID or word[0].drop(1).toInt(16) else hsl(hue + word[0].toDouble(), word[1].toDouble(), word[2].toDouble())
        val part = word.getOrNull(if (fixed) 1 else 3) ?: return colour
        return colour.thin(part.toDouble())
    }

    companion object {
        /** The brand's own green on its ring. */
        const val GREEN = 96
        private const val SOLID = 0xFF shl 24

        /** What is written with on a ground when nobody has said otherwise. */
        private fun own(ground: Ground) = if (ground == Ground.DARK) Ground.LIGHT else Ground.DARK

        /** The word the page keeps, or what the phone itself prefers. */
        fun read(word: String?, dark: Boolean): Look = said(word) ?: Look(if (dark) Ground.DARK else Ground.LIGHT)

        /** A look as the page writes it, and nothing where it is none. */
        fun said(word: String?): Look? {
            val (where, turn, pen) = Regex("^(light|dark|colored)(?:-(\\d{1,3}))?(?:-([wkc]))?$").find(word.orEmpty())?.destructured ?: return null
            val ground = Ground.valueOf(where.uppercase())
            val ink = when (pen) {
                "w" -> Ground.LIGHT
                "k" -> Ground.DARK
                "c" -> Ground.COLORED
                else -> own(ground)
            }
            val hue = turn.toIntOrNull() ?: GREEN
            return if (ink == ground || hue >= 360) null else Look(ground, ink, hue)
        }
    }
}

internal fun hsl(h: Double, s: Double, l: Double): Int {
    val hue = ((h % 360) + 360) % 360
    val a = s / 100 * min(l / 100, 1 - l / 100)
    fun part(n: Int): Int {
        val k = (n + hue / 30) % 12
        return (255 * (l / 100 - a * max(-1.0, min(min(k - 3, 9 - k), 1.0)))).roundToInt()
    }
    return (0xFF shl 24) or (part(0) shl 16) or (part(8) shl 8) or part(4)
}

/** A colour with only so much of what there is of it. */
fun Int.thin(part: Double) = (this and 0xFFFFFF) or (((this ushr 24) * part).roundToInt() shl 24)
