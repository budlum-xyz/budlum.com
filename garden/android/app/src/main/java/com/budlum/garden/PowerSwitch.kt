package com.budlum.garden

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.util.AttributeSet
import android.view.View
import android.widget.Switch
import com.budlum.garden.drawing.Curve
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.POWER
import com.budlum.garden.drawing.Painter
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.Track
import com.budlum.garden.drawing.rings
import com.budlum.garden.drawing.trace
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The switch of the app: his power sign. It says by itself how things stand.
 * Off it is its edges, while it opens its circle fills, and on it is a soft
 * body with light on it. Nothing is put around it.
 */
class PowerSwitch(context: Context, attributes: AttributeSet?) : Switch(context, attributes) {
    var look: Look = Look(Ground.LIGHT)
        set(value) {
            field = value
            painter = Painter(value, dot)
            lit = null
            invalidate()
        }

    private val dot = resources.displayMetrics.density
    private var painter = Painter(look, dot)

    // What moves, by the film of the design file in which the app is opened.
    private val bare = Track(1.0)
    private val push = Track(1.0)
    private val circle = Track(0.0)
    private val filling = Track(0.0)
    private val body = Track(0.0)
    private val large = Track(1.0)
    private val moving = listOf(bare, push, circle, filling, body, large)

    private var lines = Path()
    private val part = Path()
    private val measure = PathMeasure()
    private var side = 0f

    /** The sign as a soft body: a picture that is drawn once, and then shown. */
    private var lit: Bitmap? = null
    private val brush = Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
    private var pressed = 0.0

    /** The class this one is made from asks for its state before anything here is there. */
    private var ready = false

    init {
        ready = true
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        side = min(w, h) / ROOM
        val grown = Matrix().apply { setScale(side / PAPER, side / PAPER) }
        val rings = rings(POWER)
        lines = Path().apply { trace(rings) }.also { it.transform(grown) }
        // The circle is the first of its lines.
        measure.setPath(Path().apply { trace(rings.take(1)) }.also { it.transform(grown) }, false)
        lit = null
    }

    private fun body() = lit ?: Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also {
        val pen = Canvas(it)
        pen.translate((width - side) / 2, (height - side) / 2)
        painter.lit(pen, lines, side, LINE * SOFT * side / PAPER)
        lit = it
    }

    /** Off or on, at once or as it goes from one to the other. */
    fun rest(on: Boolean, atOnce: Boolean) {
        val t = seconds()
        if (atOnce || still()) {
            bare.set(if (on) 0.0 else 1.0)
            body.set(if (on) 1.0 else 0.0)
            circle.set(0.0)
            filling.set(0.0)
            large.set(1.0)
        } else if (on) {
            circle.to(t, FULL, 1.0, Curve.IO)
            large.set(0.9)
            body.to(t + FULL, 0.2, 1.0, Curve.L)
            large.to(t + FULL, 0.36, 1.0, Curve.B)
            filling.to(t + FULL + 0.1, 0.16, 0.0, Curve.L)
            bare.to(t + FULL, 0.2, 0.0, Curve.L)
        } else {
            filling.to(t, 0.16, 0.0, Curve.L)
            body.to(t, 0.2, 0.0, Curve.L)
            bare.to(t, 0.2, 1.0, Curve.L)
        }
        invalidate()
    }

    /** It has been asked to open, and is not yet: the circle fills, and waits before its end. */
    fun open() {
        val t = seconds()
        circle.set(0.0)
        filling.set(1.0)
        bare.to(t + 0.05, 0.2, 0.25, Curve.L)
        circle.to(t + 0.1, WAITS, ALMOST, Curve.O)
        invalidate()
    }

    override fun drawableStateChanged() {
        super.drawableStateChanged()
        if (!ready) return
        val t = seconds()
        if (isPressed && push.end == 1.0) {
            pressed = t
            push.to(t, 0.1, 0.93, Curve.IO)
        } else if (!isPressed && push.end != 1.0) {
            push.to(max(t, pressed + 0.1), 0.24, 1.0)
        }
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val t = seconds()
        canvas.save()
        val small = push.at(t).toFloat()
        canvas.scale(small, small, width / 2f, height / 2f)
        canvas.save()
        canvas.translate((width - side) / 2, (height - side) / 2)
        val wide = LINE * side / PAPER
        val (edges, soft) = bare.at(t) to body.at(t)
        if (edges > 0.004) painter.line(canvas, lines, Tone.SIGN, wide, edges)
        val filled = filling.at(t)
        if (filled > 0.004 && circle.at(t) > 0) {
            part.rewind()
            measure.getSegment(0f, measure.length * circle.at(t).toFloat(), part, true)
            painter.line(canvas, part, Tone.MAIN, wide, filled)
        }
        canvas.restore()
        if (soft > 0.004) {
            val grown = large.at(t).toFloat()
            canvas.scale(grown, grown, width / 2f, height / 2f)
            brush.alpha = (255 * soft).roundToInt()
            canvas.drawBitmap(body(), 0f, 0f, brush)
        }
        canvas.restore()
        if (moving.any { it.busy(t) }) postInvalidateOnAnimation()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        setMeasuredDimension(View.MeasureSpec.getSize(widthMeasureSpec), View.MeasureSpec.getSize(heightMeasureSpec))

    companion object {
        /** The paper the sign is drawn on, and its line there: at rest, and how much stronger it is as a body. */
        private const val PAPER = 100f
        private const val LINE = 4.0
        private const val SOFT = 1.9

        /** How much larger the place is that can be touched. */
        const val ROOM = 1.3f

        /** How long the circle goes on filling while the phone opens, how far it comes by then, and how long the rest of it takes. */
        private const val WAITS = 7.0
        private const val ALMOST = 0.94
        const val FULL = 0.24
    }
}
