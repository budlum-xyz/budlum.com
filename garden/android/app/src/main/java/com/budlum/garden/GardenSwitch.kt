package com.budlum.garden

import android.content.Context
import android.graphics.Canvas
import android.graphics.Picture
import android.provider.Settings
import android.util.AttributeSet
import android.widget.Switch
import com.budlum.garden.drawing.Face
import com.budlum.garden.drawing.Garden
import com.budlum.garden.drawing.Layers
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.PAPER_HEIGHT
import com.budlum.garden.drawing.PAPER_WIDTH
import com.budlum.garden.drawing.Painter
import com.budlum.garden.drawing.Person
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/**
 * The app's one control, drawn as what it switches. Off, it is bare earth and
 * a sparkle over it. Switched on, the sparkle goes into the earth, the grass
 * comes up, and the flowers of everybody in the garden after it.
 *
 * It is drawn away from the screen's thread, and only while something moves.
 */
class GardenSwitch(context: Context, attributes: AttributeSet?) : Switch(context, attributes) {
    private data class Aim(val on: Boolean, val look: Look, val people: List<Person>, val still: Boolean)

    private val worker = Executors.newSingleThreadExecutor { Thread(it, "garden-drawing").apply { isDaemon = true } }

    @Volatile
    private var aim: Aim? = null
    private var shown: Picture? = null

    // The drawing thread's own: how far it is, and how open each flower.
    private var grown = 0.0
    private val open = HashMap<String, Double>()
    private var painter: Painter? = null
    private var painted: Aim? = null

    /** Show a garden: at once where `still`, and otherwise as it grows or closes. */
    fun show(on: Boolean, look: Look, people: List<Person>, still: Boolean) {
        val quiet = still || Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        val next = Aim(on, look, people, quiet)
        if (next.copy(still = aim?.still ?: quiet) == aim) return
        aim = next
        worker.execute(::move)
    }

    private fun move() {
        var last = System.nanoTime()
        while (true) {
            val to = aim ?: return
            val began = System.nanoTime()
            val more = step(to, (began - last) / 1e6)
            last = began
            if (more || painted != to) {
                val picture = draw(to)
                painted = to
                post {
                    shown = picture
                    invalidate()
                }
            }
            if (!more) return
            // No faster than the screen.
            Thread.sleep(max(1, FRAME_MS - (System.nanoTime() - began) / 1_000_000))
        }
    }

    /** Come `ms` nearer to where it is going. Whether there is more to go. */
    private fun step(to: Aim, ms: Double): Boolean {
        val end = if (to.on) 1.0 else 0.0
        val pass = min(MOST_MS, ms)
        grown = when {
            to.still -> end
            to.on -> min(end, grown + pass / OPENS_MS)
            else -> max(end, grown - pass / CLOSES_MS)
        }
        var more = grown != end
        for (one in to.people) {
            val at = open[one.id] ?: one.here
            val next = if (to.still || abs(one.here - at) < 0.01) one.here else at + (one.here - at) * (1 - exp(-pass / TURNS_MS))
            open[one.id] = next
            if (next != one.here) more = true
        }
        return more
    }

    private fun draw(to: Aim): Picture {
        val brush = painter?.takeIf { painted?.look == to.look } ?: Painter(to.look).also { painter = it }
        val garden = Garden(to.look.ground)
        val picture = Picture()
        val canvas = picture.beginRecording(PAPER_WIDTH.roundToInt(), PAPER_HEIGHT.roundToInt())
        fun part(from: Double, until: Double) = ((grown - from) / (until - from)).coerceIn(0.0, 1.0)
        val grass = 1 - (1 - part(0.16, 0.62)).pow(3)
        brush.paint(canvas, garden.land(Layers(grass = grass)))
        val down = part(0.0, 0.2)
        if (down < 1) brush.paint(canvas, garden.seed(down * down), 1 - part(0.12, 0.2))
        val flowers = part(0.46, 1.0)
        if (flowers > 0.03) {
            val people = to.people.map { Person(it.id, open[it.id] ?: it.here) }
            brush.paint(canvas, garden.crowd(people, flowers))
        }
        picture.endRecording()
        return picture
    }

    override fun onDraw(canvas: Canvas) {
        val picture = shown ?: return
        // The garden stands in the middle of its cells; below them is its name,
        // which is a part of the switch too.
        val scale = width / PAPER_WIDTH.toFloat() * NEARER
        val middle = height * FieldView.DEEP / (2f * FieldView.HIGH)
        canvas.save()
        if (isPressed) canvas.scale(PRESSED, PRESSED, width / 2f, middle)
        canvas.translate(width / 2f, middle)
        canvas.scale(scale, scale)
        canvas.translate((-PAPER_WIDTH / 2).toFloat(), (-PAPER_HEIGHT / 2).toFloat())
        canvas.drawPicture(picture)
        canvas.restore()
    }

    override fun drawableStateChanged() {
        super.drawableStateChanged()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), MeasureSpec.getSize(heightMeasureSpec))

    private companion object {
        const val OPENS_MS = 1500.0
        const val CLOSES_MS = 700.0
        const val TURNS_MS = 150.0
        const val MOST_MS = 64.0
        const val FRAME_MS = 16L
        const val PRESSED = 0.98f

        /** The paper has a margin round the garden that a phone has no room for. */
        const val NEARER = 1.26f
    }
}
