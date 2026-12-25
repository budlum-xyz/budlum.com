package com.budlum.garden.drawing

import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import kotlin.math.roundToInt

/** Shapes on a canvas of Android, as src/own/paint.ts puts them on one of the page. One thread at a time. */
class Painter(val look: Look) {
    private val brush = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()

    fun paint(canvas: Canvas, shapes: List<Shape>) {
        for (one in shapes) {
            path.rewind()
            path.fillType = if (one.holes) Path.FillType.EVEN_ODD else Path.FillType.WINDING
            one.ways.forEach { path.trace(it) }
            one.line?.let { ink ->
                brush.style = Paint.Style.STROKE
                brush.strokeWidth = one.wide.toFloat()
                draw(canvas, look.of(ink), null, one.alpha)
            }
            one.fill?.let { fill ->
                brush.style = Paint.Style.FILL
                draw(canvas, look.of(fill.stops[0].second), if (fill.stops.size > 1) fill.shader() else null, one.alpha)
            }
        }
    }

    private fun draw(canvas: Canvas, colour: Int, shader: Shader?, alpha: Double) {
        brush.shader = shader
        brush.color = colour
        brush.alpha = (255 * alpha).roundToInt()
        canvas.drawPath(path, brush)
    }

    private fun Fill.shader() = LinearGradient(
        from.x.toFloat(), from.y.toFloat(), to.x.toFloat(), to.y.toFloat(),
        IntArray(stops.size) { look.of(stops[it].second) },
        FloatArray(stops.size) { stops[it].first.toFloat() },
        Shader.TileMode.CLAMP,
    )
}

fun Path.trace(way: Way) {
    val at = way.points
    moveTo(at[0].x.toFloat(), at[0].y.toFloat())
    for (i in 1 until at.size step 3) cubicTo(at[i].x.toFloat(), at[i].y.toFloat(), at[i + 1].x.toFloat(), at[i + 1].y.toFloat(), at[i + 2].x.toFloat(), at[i + 2].y.toFloat())
    if (!way.open) close()
}
