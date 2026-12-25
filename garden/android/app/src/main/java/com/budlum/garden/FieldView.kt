package com.budlum.garden

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import android.os.SystemClock
import android.provider.Settings
import android.util.AttributeSet
import android.view.View
import com.budlum.garden.drawing.Box
import com.budlum.garden.drawing.CELL
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Spot
import com.budlum.garden.drawing.rings
import com.budlum.garden.drawing.settle
import com.budlum.garden.drawing.spots
import com.budlum.garden.drawing.thin
import com.budlum.garden.drawing.trace
import com.budlum.garden.drawing.turns
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The ground of the app's screen, as the page has it on a phone: the grid,
 * and the flowers of its cells. A first round of them opens around the edges,
 * and after it one more every five seconds. The cells fit the screen exactly.
 */
class FieldView(context: Context, attributes: AttributeSet? = null) : View(context, attributes) {
    var look: Look = Look(Ground.LIGHT)
        set(value) {
            if (field == value) return
            field = value
            light = emptyList()
            invalidate()
        }

    /** Where something stands, in cells: no flower opens there. */
    var taken: List<Box> = emptyList()
        set(value) {
            field = value
            order = emptyList()
            invalidate()
        }

    /** How wide and how high a cell is, and how many there are each way. */
    class Plan(val cell: Float, val row: Float, val columns: Int, val rows: Int)

    fun plan(): Plan {
        val columns = 2 * max(6, (width / (CELL_DP * 2 * resources.displayMetrics.density)).roundToInt())
        val cell = width.toFloat() / columns
        val rows = max(10, (height / cell).roundToInt())
        return Plan(cell, height.toFloat() / rows, columns, rows)
    }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val figure = Path().apply { rings(CELL).forEach { trace(it) } }
    private val opening = Path()
    private val matrix = Matrix()
    private var light = emptyList<Shader>()
    private var order = emptyList<Spot>()
    private var round = 0
    private var began = 0L

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        light = emptyList()
        order = emptyList()
    }

    /** The light from two corners, on the ground. */
    private fun glow(colour: Int, x: Float, y: Float, across: Float, down: Float): Shader {
        val shader = RadialGradient(0f, 0f, 1f, colour, colour.thin(0.0), Shader.TileMode.CLAMP)
        matrix.setScale(across * width, down * height)
        matrix.postTranslate(x * width, y * height)
        shader.setLocalMatrix(matrix)
        return shader
    }

    override fun onDraw(canvas: Canvas) {
        if (width == 0 || height == 0) return
        val plan = plan()
        if (light.isEmpty()) light = listOf(glow(look.glow, 0.02f, 1.04f, 0.46f, 0.64f), glow(look.afterglow, 1f, -0.04f, 0.42f, 0.56f), glow(look.glow, 0.88f, 1.06f, 0.34f, 0.44f))
        if (order.isEmpty()) {
            val (all, first) = turns(spots(plan.columns, plan.rows, taken))
            order = all
            round = first
            if (began == 0L) began = SystemClock.uptimeMillis()
        }
        canvas.drawColor(look.paper)
        paint.style = Paint.Style.FILL
        paint.alpha = 255
        for (one in light) {
            paint.shader = one
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
        }
        paint.shader = null
        paint.color = look.grid
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = max(1f, resources.displayMetrics.density / 2)
        for (i in 1 until plan.columns) canvas.drawLine(i * plan.cell, 0f, i * plan.cell, height.toFloat(), paint)
        for (i in 1 until plan.rows) canvas.drawLine(0f, i * plan.row, width.toFloat(), i * plan.row, paint)
        flowers(canvas, plan)
    }

    private fun flowers(canvas: Canvas, plan: Plan) {
        val quiet = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        val now = SystemClock.uptimeMillis() - began
        // The colour of the middle stays where it is; the figure grows over it.
        paint.style = Paint.Style.FILL
        paint.shader = RadialGradient(0f, 0f, MIDDLE, intArrayOf(look.heart, look.heart, look.petal, look.petal), floatArrayOf(0f, 0.09f, 0.24f, 1f), Shader.TileMode.CLAMP)
        var next = 0L
        order.forEachIndexed { i, spot ->
            val from = if (i < round) WAIT + i * ROUND_MS / max(1, round) else WAIT + ROUND_MS + (i - round + 1) * EVERY_MS
            val open = if (quiet) 1f else (now - from).toFloat() / OPENING_MS
            if (open <= 0) {
                if (next == 0L) next = from - now
                return@forEachIndexed
            }
            if (open < 1) next = 1
            val part = settle(open.toDouble()).toFloat()
            canvas.save()
            canvas.translate((spot.column + 0.5f) * plan.cell, (spot.row + 0.5f) * plan.row)
            canvas.scale(plan.cell / (2 * MIDDLE), plan.row / (2 * MIDDLE))
            paint.alpha = (255 * (0.28 + 0.72 * spot.near) * min(1f, open * 5)).roundToInt()
            matrix.setTranslate(-MIDDLE, -MIDDLE)
            matrix.postScale(0.1f + 0.9f * part, 0.1f + 0.9f * part)
            matrix.postRotate((1 - part) * -40)
            figure.transform(matrix, opening)
            canvas.drawPath(opening, paint)
            canvas.restore()
        }
        paint.shader = null
        if (next == 1L) postInvalidateOnAnimation() else if (next > 0) postInvalidateDelayed(next)
    }

    private companion object {
        const val CELL_DP = 24f

        /** Half of the paper the flower of a cell is drawn on. */
        const val MIDDLE = 92f
        const val WAIT = 350L
        const val ROUND_MS = 2200L
        const val OPENING_MS = 1300L
        const val EVERY_MS = 5000L
    }
}
