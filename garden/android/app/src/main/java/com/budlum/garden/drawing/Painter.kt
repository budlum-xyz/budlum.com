package com.budlum.garden.drawing

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import kotlin.math.roundToInt

/** Faces on a canvas of Android, as src/drawing/paint.ts puts them on one of the page. One thread at a time. */
class Painter(private val look: Look) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val path = Path()

    fun paint(canvas: Canvas, faces: List<Face>, part: Double = 1.0) {
        if (part <= 0) return
        for (face in faces) {
            path.rewind()
            face.runs.forEach { path.trace(it) }
            val alpha = (255 * part * face.glow).roundToInt()
            face.fill?.let { wash ->
                fill.shader = if (wash.stops.size < 2) null else wash.shader()
                fill.color = look.of(wash.stops[0].tone)
                fill.alpha = alpha
                canvas.drawPath(path, fill)
            }
            face.line?.let { (tone, width) ->
                line.color = look.of(tone)
                line.alpha = alpha
                line.strokeWidth = width.toFloat()
                canvas.drawPath(path, line)
            }
        }
    }

    private fun Fill.shader() = LinearGradient(
        from.x.toFloat(), from.y.toFloat(), to.x.toFloat(), to.y.toFloat(),
        IntArray(stops.size) { look.of(stops[it].tone) },
        FloatArray(stops.size) { stops[it].at.toFloat().coerceIn(0f, 1f) },
        Shader.TileMode.CLAMP,
    )
}

fun Path.trace(run: Run) {
    if (run.curves.isEmpty()) return
    var at = run.curves[0].a
    moveTo(at.x.toFloat(), at.y.toFloat())
    for (c in run.curves) {
        if (far(at, c.a) > 0.01) lineTo(c.a.x.toFloat(), c.a.y.toFloat())
        cubicTo(c.b.x.toFloat(), c.b.y.toFloat(), c.c.x.toFloat(), c.c.y.toFloat(), c.d.x.toFloat(), c.d.y.toFloat())
        at = c.d
    }
    if (!run.open) close()
}

/** Somebody's flower in a cell of its own, lit as it is on the page while they are here. */
fun portrait(id: String, hue: Int, side: Int): Bitmap {
    val look = Look(Ground.LIGHT, hue)
    val made = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(made)
    val ground = Paint(Paint.ANTI_ALIAS_FLAG)
    ground.shader = LinearGradient(0f, 0f, 0f, side.toFloat(), look.of(Tone('m', 7)), look.of(Tone('m', 6)), Shader.TileMode.CLAMP)
    val round = side * 5f / 24
    canvas.drawRoundRect(0f, 0f, side.toFloat(), side.toFloat(), round, round, ground)
    canvas.scale(side / 48f, side / 48f)
    Painter(look).paint(canvas, face(id))
    return made
}
