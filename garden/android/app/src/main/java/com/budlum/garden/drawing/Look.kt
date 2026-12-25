package com.budlum.garden.drawing

import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The three grounds a garden stands on, and the three things one can write with: white, black, and the user's own colour. */
enum class Ground { LIGHT, DARK, COLORED }

/**
 * What the user chose on the page, as it keeps it in the app (`light-276-c`):
 * a ground, a hue of the brand's ring, and what is written on it. Its colours
 * are those of the page: src/look/look.css and src/own/colour.ts.
 */
data class Look(val ground: Ground, val hue: Int = GREEN, val pen: Ground = own(ground)) {
    /** What everything stands on. */
    val paper: Int get() = by(WHITE, BLACK, main(6))

    /** What is written on it, and what is said beside. */
    val ink: Int get() = when (ground) {
        Ground.LIGHT -> if (pen == Ground.COLORED) hsl(hue - 10.0, 24.0, 28.0) else BLACK
        Ground.DARK -> if (pen == Ground.COLORED) main(7) else WHITE
        Ground.COLORED -> if (pen == Ground.DARK) BLACK else WHITE
    }
    val soft: Int get() = by(main(4), main(6), if (pen == Ground.DARK) main(2) else hsl(hue + 4.0, 22.0, 90.0))

    /* The grid, the flowers of its cells and their middle, and the light from two corners. */
    val grid: Int get() = by(main(6).thin(0.17), main(6).thin(0.12), WHITE.thin(0.19))
    val petal: Int get() = by(main(6).thin(0.34), main(6).thin(0.26), WHITE.thin(0.38))
    val heart: Int get() = by(across(6).thin(0.62), across(6).thin(0.58), across(4).thin(0.6))
    val glow: Int get() = by(main(6).thin(0.26), main(4).thin(0.34), WHITE.thin(0.3))
    val afterglow: Int get() = by(across(6).thin(0.17), across(4).thin(0.3), across(6).thin(0.34))

    private fun by(light: Int, dark: Int, colored: Int) = when (ground) {
        Ground.LIGHT -> light
        Ground.DARK -> dark
        Ground.COLORED -> colored
    }

    /** A step of the hue, the darkest first. */
    fun main(step: Int) = STEPS[step - 1].let { (turn, strength, light) -> hsl(hue + turn, strength, light) }

    /** The same step of the hue across the ring, as the brand's purple stands to its green. */
    fun across(step: Int) = STEPS[step - 1].let { (turn, strength, light) -> hsl(hue + 176 + turn * 1.6, strength, light) }

    private val paints = ConcurrentHashMap<Ink, Int>()

    /** What a paint is on this ground. */
    fun of(ink: Ink): Int = paints.getOrPut(ink) {
        val h = hue.toDouble()
        val colored = ground == Ground.COLORED
        val light = ground == Ground.LIGHT
        when (ink) {
            Ink.PETAL -> WHITE
            Ink.PETAL_BACK -> hsl(h + 2, 22.0, 88.0)
            Ink.PETAL_FOOT -> hsl(h + 176, 20.0, 90.0)
            Ink.HEART -> hsl(h - 36, 18.2, 61.2)
            Ink.LINE -> BLACK
            // On the coloured ground what is green elsewhere is white, and stands out from it.
            Ink.LEAF -> if (colored) hsl(h, 18.0, 84.0) else main(6)
            Ink.LEAF_BACK -> if (colored) hsl(h, 16.0, 74.0) else hsl(h - 4, 15.0, 52.0)
            Ink.GRASS -> if (colored) WHITE else main(6)
            Ink.GRASS_LIT -> if (colored) PURE else hsl(h + 2, 23.0, 69.0)
            Ink.GRASS_LOW -> if (colored) hsl(h, 16.0, 90.0) else hsl(h - 2, 16.0, 56.0)
            Ink.TICK -> if (colored) hsl(h, 16.0, 72.0) else hsl(h - 1, 11.4, 50.0)
            Ink.SOIL -> hsl(h - 46, 18.6, 61.0)
            Ink.SOIL_LIT -> hsl(h - 46, 21.0, 67.0)
            Ink.SOIL_LOW -> hsl(h - 47, 15.0, 55.0)
            Ink.FURROW -> hsl(h - 48, 12.7, 52.0)
            Ink.STONE -> if (light) hsl(h + 4, 12.0, 97.0) else WHITE
            Ink.STONE_LOW -> hsl(h + 2, 9.0, if (light) 86.0 else 89.0)
            Ink.STONE_EDGE -> if (light) hsl(h, 10.0, 76.0) else WHITE
            Ink.SEAM -> if (colored) hsl(h, 16.0, 72.0) else main(6)
            Ink.SHADE -> hsl(h - 11, 14.0, if (ground == Ground.DARK) 6.0 else 30.0)
        }
    }

    companion object {
        const val GREEN = 96
        const val WHITE = 0xFFFBFCFA.toInt()
        const val BLACK = 0xFF060705.toInt()
        private const val PURE = 0xFFFFFFFF.toInt()

        /** What is written with on a ground when nobody has said otherwise. */
        private fun own(ground: Ground) = if (ground == Ground.LIGHT) Ground.DARK else Ground.LIGHT

        /** The word the page keeps, or what the phone itself prefers. */
        fun read(word: String?, dark: Boolean): Look {
            val (where, hue, pen) = Regex("^(light|dark|colored)(?:-(\\d{1,3}))?(?:-([wkc]))?$").find(word.orEmpty())?.destructured
                ?: return Look(if (dark) Ground.DARK else Ground.LIGHT)
            val ground = Ground.valueOf(where.uppercase())
            val chosen = mapOf("w" to Ground.LIGHT, "k" to Ground.DARK, "c" to Ground.COLORED)[pen]?.takeIf { it != ground }
            return Look(ground, hue.toIntOrNull()?.takeIf { it < 360 } ?: GREEN, chosen ?: own(ground))
        }
    }
}

/** How far the hue turns, how strong and how light each step is, the darkest first. */
private val STEPS = listOf(
    Triple(-14, 26.0, 10.0), Triple(-12, 20.0, 20.5), Triple(-12, 15.0, 28.5), Triple(-11, 11.7, 36.9), Triple(-5, 14.5, 49.0),
    Triple(0, 18.6, 61.0), Triple(2, 25.0, 74.0), Triple(4, 30.0, 86.0), Triple(4, 24.0, 95.0),
)

internal fun hsl(h: Double, s: Double, l: Double): Int {
    val hue = ((h % 360) + 360) % 360
    val a = s / 100 * min(l / 100, 1 - l / 100)
    fun part(n: Int): Int {
        val k = (n + hue / 30) % 12
        return (255 * (l / 100 - a * max(-1.0, min(min(k - 3, 9 - k), 1.0)))).roundToInt()
    }
    return (0xFF shl 24) or (part(0) shl 16) or (part(8) shl 8) or part(4)
}

private fun hsl(h: Int, s: Double, l: Double) = hsl(h.toDouble(), s, l)

/** A colour with only so much of it. */
fun Int.thin(part: Double) = (this and 0xFFFFFF) or ((part * 255).roundToInt() shl 24)
