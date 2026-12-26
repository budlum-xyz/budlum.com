package com.budlum.garden.drawing

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import kotlin.math.min
import kotlin.math.roundToInt

/** The rings of an outline as Android's own path. */
fun Path.trace(rings: List<Ring>) = rings.forEach { trace(it.points, it.open) }

fun Path.trace(points: List<P>, open: Boolean = false) {
    moveTo(points[0].x.toFloat(), points[0].y.toFloat())
    for (i in 1..points.size - 3 step 3) {
        cubicTo(points[i].x.toFloat(), points[i].y.toFloat(), points[i + 1].x.toFloat(), points[i + 1].y.toFloat(), points[i + 2].x.toFloat(), points[i + 2].y.toFloat())
    }
    if (!open) close()
}

/** Paints with the colours of one look. [dot] is a point of the page in points of the screen. */
class Painter(val look: Look, private val dot: Float) {
    private val brush = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG).apply {
        strokeJoin = Paint.Join.ROUND
        strokeCap = Paint.Cap.ROUND
    }
    private val way = Path()

    private fun Int.part(alpha: Double) = thin(clamp(alpha))

    fun fill(canvas: Canvas, path: Path, ink: Ink, alpha: Double = 1.0) {
        brush.style = Paint.Style.FILL
        brush.color = look.of(ink).part(alpha)
        canvas.drawPath(path, brush)
    }

    fun line(canvas: Canvas, path: Path, ink: Ink, wide: Double, alpha: Double = 1.0) {
        brush.style = Paint.Style.STROKE
        brush.strokeWidth = wide.toFloat()
        brush.color = look.of(ink).part(alpha)
        canvas.drawPath(path, brush)
    }

    /** A sign that is on: the same lines as a soft body, with light from above on the left and a shade under it. [size] is how large its paper of 100 is. The shade is slow to draw: [canvas] is one of a picture that is kept. */
    fun lit(canvas: Canvas, path: Path, size: Float, wide: Double) {
        val unit = size / 100
        brush.style = Paint.Style.STROKE
        brush.strokeWidth = wide.toFloat()
        brush.color = SOLID
        brush.setShadowLayer(SOFT * unit, 0f, 4 * unit, look.of(Tone.SHADE))
        brush.shader = LinearGradient(26.5f * unit, 5.9f * unit, 73.5f * unit, 94.1f * unit, look.of(Tone.PRESS_2), look.of(Tone.PRESS_3), Shader.TileMode.CLAMP)
        canvas.drawPath(path, brush)
        brush.clearShadowLayer()
        brush.shader = null
    }

    /** What [flower] draws. [size] is how large it is, for the grain on it. */
    fun paint(canvas: Canvas, shapes: List<Shape>, size: Double) {
        for (one in shapes) {
            way.rewind()
            way.trace(one.outline)
            one.line?.let { line(canvas, way, it.ink, it.wide, one.alpha) }
            brush.style = Paint.Style.FILL
            val (from, to) = one.fill.from to one.fill.to
            val colours = one.fill.stops.map { look.of(it.second).part(one.alpha) }.toIntArray()
            brush.color = if (colours.size > 1) SOLID else colours[0]
            if (colours.size > 1) brush.shader = LinearGradient(from.x.toFloat(), from.y.toFloat(), to.x.toFloat(), to.y.toFloat(), colours, one.fill.stops.map { it.first.toFloat() }.toFloatArray(), Shader.TileMode.CLAMP)
            canvas.drawPath(way, brush)
            if (one.rough) {
                brush.shader = grain
                brush.color = SOLID.part(one.alpha * min(1.0, 0.3 + size / dot * 0.7))
                canvas.drawPath(way, brush)
            }
            brush.shader = null
            one.edge?.let {
                canvas.save()
                canvas.clipPath(way)
                line(canvas, way, it.ink, 2 * it.wide, one.alpha)
                canvas.restore()
            }
        }
    }

    /** The light round a flower. On white there is none. */
    fun shine(canvas: Canvas, light: Shine) {
        val colour = look.of(Tone.SHINE)
        if (colour ushr 24 == 0) return
        brush.style = Paint.Style.FILL
        brush.color = SOLID
        val parts = doubleArrayOf(0.8, 0.8, 0.44, 0.13, 0.0).map { colour.part(it * light.part) }.toIntArray()
        brush.shader = RadialGradient(light.at.x.toFloat(), light.at.y.toFloat(), light.far.toFloat(), parts, floatArrayOf(0f, 0.3f, 0.58f, 0.804f, 1f), Shader.TileMode.CLAMP)
        canvas.drawCircle(light.at.x.toFloat(), light.at.y.toFloat(), light.far.toFloat(), brush)
        brush.shader = null
    }

    private companion object {
        const val SOLID = 0xFF shl 24

        /** How far the shade under a sign goes, so that it is as soft as a blur of 4. */
        const val SOFT = 6.1f

        /** The grain of his canvas: a fine, even noise that lies on everything he painted. */
        val grain by lazy {
            val next = Chance(29)
            val side = 128
            val dots = IntArray(side * side) { if (next.next() < 0.5) 0x333829 or ((255 * 0.17 * (0.35 + 0.65 * next.next())).roundToInt() shl 24) else 0 }
            BitmapShader(Bitmap.createBitmap(dots, side, side, Bitmap.Config.ARGB_8888), Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
        }
    }
}

/** His flower of eight seen from above. It switches things on and off: closed it is its lines, open it is full. */
class Bloom(on: Boolean) {
    private val bare = Track(if (on) 0.0 else 1.0)
    private val full = Track(if (on) 1.0 else 0.0)
    private val size = Track(if (on) 1.0 else SMALL)
    private val turn = Track(if (on) TURNED else 0.0)

    fun turn(on: Boolean, t: Double) {
        if (on) {
            full.to(t, 0.06, 1.0, Curve.L)
            size.to(t, 0.5, 1.0, Curve.BB)
            turn.to(t, 0.5, TURNED, Curve.BB)
            bare.to(t + 0.1, 0.14, 0.0, Curve.L)
        } else {
            size.to(t, 0.3, SMALL, Curve.IO)
            turn.to(t, 0.3, 0.0, Curve.IO)
            full.to(t + 0.2, 0.1, 0.0, Curve.L)
            bare.to(t, 0.16, 1.0, Curve.L)
        }
    }

    fun busy(t: Double) = bare.busy(t) || full.busy(t) || size.busy(t) || turn.busy(t)

    /** Draw it with its middle at [x], [y], [side] large. */
    fun draw(canvas: Canvas, painter: Painter, x: Float, y: Float, side: Float, t: Double, alpha: Double = 1.0) {
        val unit = side / PAPER
        val (lines, body) = bare.at(t) * alpha to full.at(t) * alpha
        canvas.save()
        canvas.translate(x, y)
        canvas.scale(unit, unit)
        if (lines > 0.004) painter.line(canvas, petals, Tone.BLOOM_BARE, 3.0, lines)
        if (body > 0.004) {
            val large = size.at(t).toFloat()
            canvas.rotate(turn.at(t).toFloat())
            canvas.scale(large, large)
            for (one in rows) {
                painter.fill(canvas, one, Tone.BLOOM, body)
                painter.line(canvas, one, Tone.BLOOM_LINE, 2.6, body)
            }
            painter.fill(canvas, middle, His.HEART, body)
        }
        canvas.restore()
    }

    private companion object {
        const val SMALL = 0.2
        const val TURNED = 45.0

        /** How large the paper is that it is drawn on, with room for its lines. */
        const val PAPER = 106f
        val rows = rings(BLOOM).map { row -> Path().apply { trace(listOf(row)) } }.onEach { it.offset(-50f, -50f) }
        val petals = Path().apply { rows.forEach { addPath(it) } }
        val middle = Path().apply { trace(rings(BLOOM_HEART)) }.also { it.offset(-50f, -50f) }
    }
}
