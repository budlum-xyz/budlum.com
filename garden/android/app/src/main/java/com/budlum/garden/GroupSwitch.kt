package com.budlum.garden

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.text.TextPaint
import android.text.TextUtils
import android.util.TypedValue
import android.view.View
import android.widget.Switch
import com.budlum.garden.drawing.Bloom
import com.budlum.garden.drawing.Curve
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Painter
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.Track
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * One group on the screen of the app: its letter, its name, and his flower of
 * eight, which is open while this phone is one of the group's validators. A
 * touch opens or closes it.
 */
@SuppressLint("ViewConstructor")
class GroupSwitch(context: Context, val group: String, private val name: String, look: Look, on: Boolean) : Switch(context) {
    var look: Look = look
        set(value) {
            if (field == value) return
            field = value
            painter = Painter(value, dot)
            invalidate()
        }

    private val dot = resources.displayMetrics.density
    private var painter = Painter(look, dot)
    private val face = Face(context, group, name, group = true)
    private val bloom = Bloom(on)
    private val large = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, TEXT, resources.displayMetrics)
    private val pen = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
        typeface = resources.getFont(R.font.bricolage)
        letterSpacing = CLOSER
    }

    /** Why it did not do what it was told, in a word, and how much of that is there. */
    private var said = ""
    private val saying = Track(0.0)

    init {
        background = null
        thumbDrawable = null
        trackDrawable = null
        contentDescription = name
        isChecked = on
        minHeight = (HIGH * dot).roundToInt()
    }

    /** Open or close the flower. What the switch says of itself follows it. */
    fun turn(on: Boolean) {
        isChecked = on
        bloom.turn(on, if (still()) seconds() - 9 else seconds())
        invalidate()
    }

    /** Say it beside the flower for a while. */
    fun say(word: String) {
        said = word
        val t = seconds()
        saying.to(t, 0.18, 1.0)
        saying.to(t + SAID, 0.2, 0.0, Curve.L)
        @Suppress("DEPRECATION")
        announceForAccessibility(word)
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        setMeasuredDimension(View.MeasureSpec.getSize(widthMeasureSpec), max(minHeight, (large * 2.2f).roundToInt()))

    override fun onDraw(canvas: Canvas) {
        val t = seconds()
        val middle = height / 2f
        val side = FACE * dot
        val edge = EDGE * dot
        face.draw(canvas, look, edge, middle - side / 2, side)
        val end = width - edge - side
        bloom.draw(canvas, painter, end + side / 2, middle, side, t)
        val there = saying.at(t)
        var room = end - GAP * dot
        if (there > 0.004) {
            pen.textSize = large * 0.9f
            pen.color = look.of(Tone.INK_2)
            pen.alpha = (255 * there).roundToInt()
            val wide = pen.measureText(said)
            canvas.drawText(said, room - wide, middle - (pen.fontMetrics.ascent + pen.fontMetrics.descent) / 2, pen)
            room -= wide + GAP * dot
        }
        val from = edge + side + GAP * dot
        pen.textSize = large
        pen.color = look.of(Tone.INK)
        val shown = TextUtils.ellipsize(name, pen, max(0f, room - from), TextUtils.TruncateAt.END).toString()
        canvas.drawText(shown, from, middle - (pen.fontMetrics.ascent + pen.fontMetrics.descent) / 2, pen)
        when {
            bloom.busy(t) || saying.busy(t) && there < 1 -> postInvalidateOnAnimation()
            // A word stands there and goes by itself.
            saying.busy(t) -> postInvalidateDelayed(100)
        }
    }

    private companion object {
        /* In points of the page: how high one is, its letter, the room at its edges and between its parts, and its text. */
        const val HIGH = 50.5f
        const val FACE = 28f
        const val EDGE = 14f
        const val GAP = 11f
        const val TEXT = 14.5f

        /** For how long a word stays. */
        const val SAID = 4.0
    }
}
