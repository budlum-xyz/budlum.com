package com.budlum.garden

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import com.budlum.garden.drawing.CUBE
import com.budlum.garden.drawing.Cells
import com.budlum.garden.drawing.Cubes
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.rings
import com.budlum.garden.drawing.steps
import com.budlum.garden.drawing.thin
import com.budlum.garden.drawing.trace
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The ground of the app, as the page has it on a phone: his cube as often as
 * it fits, in each of them the four petals he draws in it, and a light from
 * every corner. A place for something is made by taking cubes away; nothing is
 * laid over them. At rest it is one picture. While something moves each cube
 * is drawn by itself, so that no picture as large as the screen is made anew
 * for every step.
 */
class GroundView(context: Context, attributes: AttributeSet? = null) : View(context, attributes) {
    var look: Look = Look(Ground.LIGHT)
        set(value) {
            if (field == value) return
            field = value
            again()
        }

    /** How many cubes there are, once the screen has a size. */
    var cells: Cells? = null
        private set

    /** A light from a corner, and as much of the screen as it reaches. */
    private class Glow(val shader: Shader, val reach: RectF)

    private val dot = resources.displayMetrics.density
    private var cubes: Cubes? = null
    private var holes = emptyList<Hole>()
    private var sheet: Bitmap? = null
    private var light = emptyList<Glow>()

    /** A cube at rest, and its petals full: each drawn once in the few sizes the cubes have. */
    private val tiles = mutableMapOf<Pair<Int, Int>, Bitmap>()
    private val full = mutableMapOf<Pair<Int, Int>, Bitmap>()
    private var before = -1.0
    private val petals = Path().apply { trace(rings(CUBE)) }
    private val brush = Paint(Paint.ANTI_ALIAS_FLAG or Paint.DITHER_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val away = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }

    /** Everything is painted again: it has other colours, or another size. */
    private fun again() {
        light = emptyList()
        tiles.clear()
        full.clear()
        cubes?.all()
        invalidate()
    }

    /** These places are open now, and no others; or they are in [wait] seconds. */
    fun open(places: List<Hole>, atOnce: Boolean, wait: Double = 0.0) {
        holes = places
        val size = cells ?: return
        cubes?.holes(places + steps(places, size.columns, size.rows), seconds() + wait, atOnce || still())
        invalidate()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        if (w == 0 || h == 0) return
        val size = Cells.of(w, h, dot)
        cells = size
        sheet = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        cubes = Cubes(size.columns, size.rows, if (size.columns == PHONE) SEED_PHONE else SEED_WIDE)
        again()
        open(holes, atOnce = true)
    }

    /** From a corner, into the ground: it fades by the square. */
    private fun glow(tone: Tone, x: Float, y: Float, across: Float, down: Float): Glow {
        val colour = look.of(tone)
        val parts = doubleArrayOf(1.0, 0.64, 0.36, 0.16, 0.04, 0.0).map { colour.thin(it) }.toIntArray()
        val shader = RadialGradient(0f, 0f, 1f, parts, null, Shader.TileMode.CLAMP).apply {
            setLocalMatrix(
                Matrix().apply {
                    setScale(across * width, down * height)
                    postTranslate(x * width, y * height)
                },
            )
        }
        return Glow(shader, RectF(max(0f, x - across) * width, max(0f, y - down) * height, min(1f, x + across) * width, min(1f, y + down) * height))
    }

    override fun onDraw(canvas: Canvas) {
        val (all, paper) = (cubes ?: return) to (sheet ?: return)
        if (light.isEmpty()) {
            light = listOf(
                glow(Tone.GLOW_4, 0f, 1f, 0.55f, 0.65f), glow(Tone.GLOW_3, 0.98f, 1f, 0.45f, 0.525f),
                glow(Tone.GLOW_2, 1f, 0f, 0.525f, 0.675f), glow(Tone.GLOW_1, 0.02f, 0f, 0.475f, 0.575f),
            )
        }
        canvas.drawColor(look.of(Tone.GROUND))
        brush.style = Paint.Style.FILL
        brush.color = SOLID
        for (one in light) {
            brush.shader = one.shader
            canvas.drawRect(one.reach, brush)
        }
        brush.shader = null
        val t = seconds()
        val moves = all.step(t, before)
        before = t
        if (moves) {
            for (i in 0 until all.columns * all.rows) cube(canvas, all, i, t)
            postInvalidateOnAnimation()
            return
        }
        if (all.dirty.isNotEmpty()) {
            val pen = Canvas(paper)
            for (i in all.dirty) cube(pen, all, i, t, anew = true)
            all.dirty.clear()
        }
        canvas.drawBitmap(paper, 0f, 0f, null)
    }

    /** One cube as it is at [t]; [anew] where something else was before. */
    private fun cube(pen: Canvas, all: Cubes, i: Int, t: Double, anew: Boolean = false) {
        val size = cells ?: return
        val (c, r) = i % size.columns to i / size.columns
        val left = (c * size.cell).roundToInt()
        val top = (r * size.row).roundToInt()
        val w = ((c + 1) * size.cell).roundToInt() - left
        val h = ((r + 1) * size.row).roundToInt() - top
        if (anew) pen.drawRect(left.toFloat(), top.toFloat(), (left + w).toFloat(), (top + h).toFloat(), away)
        if (!all.there(i, t)) return
        pen.drawBitmap(tile(w, h), left.toFloat(), top.toFloat(), null)
        val rest = all.open(i)
        if (rest > 0) open(pen, left, top, w, h, rest, 1.0)
        val lit = all.light(i, t) ?: return
        if (lit.alpha > rest) open(pen, left, top, w, h, lit.alpha - rest * lit.alpha, lit.size)
    }

    /** The petals of a cube, full. */
    private fun open(pen: Canvas, left: Int, top: Int, w: Int, h: Int, alpha: Double, size: Double) {
        val body = full.getOrPut(w to h) {
            petals(w, h) {
                brush.style = Paint.Style.FILL
                brush.color = look.of(Tone.OPENED)
                it.drawPath(petals, brush)
            }
        }
        brush.color = SOLID.thin(alpha)
        if (size == 1.0) {
            pen.drawBitmap(body, left.toFloat(), top.toFloat(), brush)
            return
        }
        pen.save()
        pen.translate(left + w / 2f, top + h / 2f)
        pen.scale(size.toFloat(), size.toFloat())
        pen.drawBitmap(body, -w / 2f, -h / 2f, brush)
        pen.restore()
    }

    /** A cube at rest: its line, half on this side and half on the next cube's, and its petals as lines inside their own edge. */
    private fun tile(w: Int, h: Int): Bitmap = tiles.getOrPut(w to h) {
        petals(w, h) {
            it.clipPath(petals)
            brush.style = Paint.Style.STROKE
            brush.strokeWidth = 1.5f * dot * PAPER / w
            brush.color = look.of(Tone.GRID)
            it.drawPath(petals, brush)
        }.also {
            val pen = Canvas(it)
            val half = max(1, (dot / 2).roundToInt()).toFloat()
            val (wide, high) = w.toFloat() to h.toFloat()
            brush.style = Paint.Style.FILL
            pen.drawRect(0f, 0f, wide, half, brush)
            pen.drawRect(0f, half, half, high, brush)
            pen.drawRect(wide - half, half, wide, high, brush)
            pen.drawRect(half, high - half, wide - half, high, brush)
        }
    }

    /** A picture of one cube, drawn on the paper his petals are drawn on. */
    private fun petals(w: Int, h: Int, draw: (Canvas) -> Unit) = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also {
        val pen = Canvas(it)
        pen.scale(w / PAPER, h / PAPER)
        draw(pen)
    }

    /** A press on the ground goes through it like a drop through water. */
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val (all, size) = (cubes ?: return false) to (cells ?: return false)
        if (event.actionMasked != MotionEvent.ACTION_DOWN || still()) return false
        val (x, y) = event.x / size.cell to event.y / size.row
        val t = seconds()
        if (!all.there(y.toInt() * size.columns + x.toInt(), t)) return false
        all.wave(x.toDouble(), y.toDouble(), t)
        invalidate()
        return true
    }

    private companion object {
        const val SOLID = 0xFF shl 24

        /** How wide the paper is that a cube is drawn on. */
        const val PAPER = 192f

        /** Which cubes are open: on a phone, with its eighteen columns, and on a wide screen. */
        const val PHONE = 18
        const val SEED_PHONE = 21L
        const val SEED_WIDE = 7L
    }
}
