package com.budlum.garden.drawing

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The three grounds a garden stands on. */
enum class Ground { LIGHT, DARK, COLORED }

/** A step of a ramp: `m`, the hue itself, `s`, the one across the ring, `n`, stone, and `i`, what the garden is made of. */
data class Tone(val ramp: Char, val step: Int) {
    override fun toString() = "$ramp$step"
}

/**
 * What the user chose on the page, as it keeps it in the app (`light-276`): a
 * ground, and a hue of the brand's ring. The ramps are those of
 * src/drawing/tones.ts.
 */
data class Look(val ground: Ground, val hue: Int) {
    private val made = HashMap<Tone, Int>()

    /** The colour of a step. */
    fun of(tone: Tone): Int = made.getOrPut(tone) {
        val i = tone.step - 1
        when (tone.ramp) {
            's' -> hsl(hue + ACROSS + STEPS[i][0] * 1.6, STEPS[i][1], STEPS[i][2])
            'n' -> hsl(hue + GREYS[i][0], GREYS[i][1], GREYS[i][2])
            // White things keep their shade in the hue of the ground.
            'i' -> if (ground == Ground.COLORED) hsl(hue + 2.0, 20 - i * 0.4, WHITES[i]) else of(Tone('m', tone.step))
            else -> hsl(hue + STEPS[i][0], STEPS[i][1], STEPS[i][2])
        }
    }

    /** What everything stands on. */
    val paper: Int get() = when (ground) {
        Ground.LIGHT -> WHITE
        Ground.DARK -> BLACK
        Ground.COLORED -> of(Tone('m', 6))
    }

    /** What is written on it. */
    val ink: Int get() = if (ground == Ground.DARK) WHITE else BLACK
    val soft: Int get() = of(if (ground == Ground.DARK) Tone('n', 6) else if (ground == Ground.LIGHT) Tone('m', 4) else Tone('m', 2))

    companion object {
        const val GREEN = 96
        const val WHITE = 0xFFFBFCFA.toInt()
        const val BLACK = 0xFF060705.toInt()

        /** The colour of the ring at `hue`: what is lit, and the ground when it is coloured. */
        fun ring(hue: Int) = Look(Ground.LIGHT, hue).of(Tone('m', 6))

        /** The word the page keeps, or what the phone itself prefers. */
        fun read(word: String?, dark: Boolean): Look {
            val found = Regex("^(light|dark|colored)(?:-(\\d{1,3}))?$").find(word.orEmpty())
            val ground = when (found?.groupValues?.get(1)) {
                "light" -> Ground.LIGHT
                "dark" -> Ground.DARK
                "colored" -> Ground.COLORED
                else -> if (dark) Ground.DARK else Ground.LIGHT
            }
            return Look(ground, found?.groupValues?.get(2)?.toIntOrNull()?.takeIf { it < 360 } ?: GREEN)
        }
    }
}

private const val ACROSS = 176.0

/** How far the hue turns, how strong and how light each step is. */
private val STEPS = arrayOf(
    doubleArrayOf(-14.0, 26.0, 10.0), doubleArrayOf(-12.0, 20.0, 20.5), doubleArrayOf(-12.0, 15.0, 28.5),
    doubleArrayOf(-11.0, 11.7, 36.9), doubleArrayOf(-5.0, 14.5, 49.0), doubleArrayOf(0.0, 18.6, 61.0),
    doubleArrayOf(2.0, 25.0, 74.0), doubleArrayOf(4.0, 30.0, 86.0), doubleArrayOf(4.0, 24.0, 95.0),
)
private val GREYS = arrayOf(
    doubleArrayOf(-14.0, 12.0, 7.0), doubleArrayOf(-12.0, 8.0, 15.0), doubleArrayOf(-12.0, 6.0, 26.0),
    doubleArrayOf(-11.0, 5.0, 38.0), doubleArrayOf(-5.0, 5.0, 52.0), doubleArrayOf(0.0, 6.0, 66.0),
    doubleArrayOf(2.0, 8.0, 79.0), doubleArrayOf(4.0, 12.0, 90.0), doubleArrayOf(4.0, 20.0, 98.3),
)
private val WHITES = doubleArrayOf(22.0, 34.0, 47.0, 62.0, 74.0, 83.0, 90.0, 95.0, 98.5)

private fun hsl(h: Double, s: Double, l: Double): Int {
    val hue = ((h % 360) + 360) % 360
    val a = s / 100 * min(l / 100, 1 - l / 100)
    fun part(n: Int): Int {
        val k = (n + hue / 30) % 12
        return (255 * (l / 100 - a * max(-1.0, min(min(k - 3, 9 - k), 1.0)))).roundToInt()
    }
    return (0xFF shl 24) or (part(0) shl 16) or (part(8) shl 8) or part(4)
}

/** A colour with only so much of it. */
fun Int.thin(part: Double) = (this and 0xFFFFFF) or ((part * 255).roundToInt() shl 24)
