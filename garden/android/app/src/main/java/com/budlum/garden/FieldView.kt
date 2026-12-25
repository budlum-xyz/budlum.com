package com.budlum.garden

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.util.AttributeSet
import android.view.View
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Run
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.petals
import com.budlum.garden.drawing.spots
import com.budlum.garden.drawing.thin
import com.budlum.garden.drawing.trace
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The ground of the app's screen: the grid of the page and the flowers of its
 * cells. Where the garden stands and its name is said, the cells are taken
 * away, to whole ones, and whatever stands there keeps to the same lines.
 */
class FieldView(context: Context, attributes: AttributeSet?) : View(context, attributes) {
    var look: Look = Look(Ground.LIGHT, Look.GREEN)
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    /** The row of the wordmark: below the clock, wherever that ends. */
    var mark = 1
        set(value) {
            if (field == value) return
            field = value
            invalidate()
        }

    /** The side of a cell, how many there are across, and the row the garden begins in. */
    class Plan(val cell: Float, val columns: Int, val row: Int)

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()

    fun plan(): Plan {
        val dp = resources.displayMetrics.density
        // The garden fills the screen, with a cell or two on either side of it,
        // and there are rows enough for it, its name and the wordmark.
        val columns = (width / (CELL_DP * dp)).roundToInt().coerceIn(WIDE + 2, WIDE + 4).let { it + it % 2 }
        val cell = minOf(width.toFloat() / columns, height / (HIGH + 4f))
        val across = (width / cell).roundToInt().let { it + it % 2 }
        return Plan(cell, across, ((height / cell - HIGH) / 2).toInt())
    }

    override fun onDraw(canvas: Canvas) {
        if (width == 0 || height == 0) return
        canvas.drawColor(look.paper)
        val plan = plan()
        val cell = plan.cell.toDouble()
        val left = (width / cell - plan.columns) / 2
        fun hole(wide: Int, row: Int, high: Int) = Hole((plan.columns - wide) / 2 * cell, row * cell, (plan.columns + wide) / 2 * cell, (row + high) * cell)
        val holes = listOf(hole(MARK_WIDE, mark, 1), hole(WIDE, plan.row, HIGH))
        canvas.save()
        canvas.translate((left * cell).toFloat(), 0f)
        val wide = plan.columns * cell
        val white = look.ground == Ground.COLORED
        val own = look.of(if (white) Tone('i', 9) else Tone('m', 6))
        val dark = look.ground == Ground.DARK
        val grid = own.thin(if (dark) 0.08 else 0.16)

        paint.style = Paint.Style.STROKE
        paint.strokeWidth = max(1f, resources.displayMetrics.density / 2)
        paint.color = grid
        path.rewind()
        for (i in 1 until plan.columns) {
            val x = i * cell
            val gaps = holes.filter { x > it.left + 1 && x < it.right - 1 }.map { it.top to it.bottom }
            runs(height.toDouble(), gaps) { from, to -> path.rule(x, from, x, to) }
        }
        var y = cell
        while (y < height) {
            val gaps = holes.filter { y > it.top + 1 && y < it.bottom - 1 }.map { it.left to it.right }
            runs(wide, gaps) { from, to -> path.rule(from, y, to, y) }
            y += cell
        }
        canvas.drawPath(path, paint)

        paint.style = Paint.Style.FILL
        val petal = own.thin(if (white) 0.34 else if (dark) 0.16 else 0.3)
        val heart = look.of(Tone('s', 6)).thin(0.5)
        val shapes = petals(cell).map { outline -> Path().apply { trace(Run(outline)) } }
        val middle = (cell / 2).toFloat()
        val half = (cell * 0.0475).toFloat()
        for (spot in spots(wide, height.toDouble(), cell, holes)) {
            val strong = 0.35 + 0.65 * spot.near
            canvas.save()
            canvas.translate(spot.x.toFloat(), spot.y.toFloat())
            paint.color = grid.fainter(0.5 * strong)
            canvas.drawRect(0f, 0f, plan.cell, plan.cell, paint)
            paint.color = petal.fainter(strong)
            shapes.forEach { canvas.drawPath(it, paint) }
            paint.color = heart.fainter(strong)
            canvas.drawRect(middle - half, middle - half, middle + half, middle + half, paint)
            canvas.restore()
        }
        canvas.restore()
    }

    /** What is left of a line between the gaps in it, which follow one another. */
    private inline fun runs(long: Double, gaps: List<Pair<Double, Double>>, draw: (Double, Double) -> Unit) {
        var from = 0.0
        for ((begins, ends) in gaps) {
            if (begins > from) draw(from, begins)
            from = max(from, ends)
        }
        if (long > from) draw(from, long)
    }

    private fun Path.rule(x: Double, y: Double, toX: Double, toY: Double) {
        moveTo(x.toFloat(), y.toFloat())
        lineTo(toX.toFloat(), toY.toFloat())
    }

    private fun Int.fainter(part: Double) = thin((this ushr 24) / 255.0 * part)

    companion object {
        private const val CELL_DP = 41f

        /** The garden is eight cells wide and stands on seven; two more are its name's. */
        const val WIDE = 8
        const val DEEP = 7
        const val HIGH = 9
        const val MARK_WIDE = 4
    }
}
