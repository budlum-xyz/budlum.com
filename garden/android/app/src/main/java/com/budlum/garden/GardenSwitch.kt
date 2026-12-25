package com.budlum.garden

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Picture
import android.os.SystemClock
import android.provider.Settings
import android.util.AttributeSet
import android.view.View
import android.widget.Switch
import com.budlum.garden.drawing.LAID
import com.budlum.garden.drawing.Living
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.PAPER_HIGH
import com.budlum.garden.drawing.PAPER_LEFT
import com.budlum.garden.drawing.PAPER_TOP
import com.budlum.garden.drawing.PAPER_WIDE
import com.budlum.garden.drawing.Painter
import com.budlum.garden.drawing.Person
import com.budlum.garden.drawing.laid
import com.budlum.garden.drawing.land
import com.budlum.garden.drawing.meadow
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The app's one control, drawn as what it switches: the garden of the page.
 * Off, it is bare land. Switched on, a flower comes up for everybody in it,
 * and while the screen is looked at they stand there and talk.
 *
 * It is drawn away from the screen's thread. The land is painted once; the
 * flowers are painted over it for as long as something moves.
 */
class GardenSwitch(context: Context, attributes: AttributeSet?) : Switch(context, attributes) {
    /** What there is to see: the land once it lies, and what is painted over it now. */
    private class Seen(val land: Bitmap?, val over: Picture)

    private data class Aim(val on: Boolean, val look: Look, val people: List<Person>, val still: Boolean, val side: Int)

    private val worker = Executors.newSingleThreadExecutor { Thread(it, "garden-drawing").apply { isDaemon = true } }
    private val moving = AtomicBoolean()
    private val brush = Paint(Paint.FILTER_BITMAP_FLAG)

    @Volatile
    private var aim: Aim? = null

    @Volatile
    private var watched = false
    private var seen: Seen? = null

    // The drawing thread's own.
    private val living = Living()
    private var painter: Painter? = null
    private var earth: Bitmap? = null
    private var done: Aim? = null
    private var began = Double.NaN

    private val quiet get() = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

    /** Show a garden: at once where `still`, and otherwise as it grows or closes. */
    fun show(on: Boolean, look: Look, people: List<Person>, still: Boolean) {
        val next = Aim(on, look, people, still || quiet, width)
        if (next.copy(still = aim?.still ?: next.still) == aim) return
        aim = next
        go()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        aim = aim?.copy(side = w)
        go()
    }

    override fun onVisibilityAggregated(isVisible: Boolean) {
        super.onVisibilityAggregated(isVisible)
        watched = isVisible
        if (isVisible) go()
    }

    private fun go() {
        if ((aim?.side ?: 0) > 0 && moving.compareAndSet(false, true)) worker.execute {
            move()
            moving.set(false)
            // Asked again after the last look and before the end.
            if (aim != done || watched && lives(aim)) go()
        }
    }

    /** Whether it goes on by itself: a garden that is on. */
    private fun lives(to: Aim?) = to != null && to.on && !quiet

    /** Draw until nothing moves any longer, or nobody looks. */
    private fun move() {
        while (true) {
            val to = aim ?: return
            val now = SystemClock.uptimeMillis().toDouble()
            // The land comes up when the app is opened, unless its garden is on: a return finds that as it was.
            if (began.isNaN()) began = if (to.still && to.on || quiet) now - 2 * LAID else now
            if (to.on != done?.on || to.people != done?.people) living.set(if (to.on) to.people else emptyList(), now, to.still, max(0.0, began + LAID - 260 - now))
            if (to.look != done?.look || to.side != done?.side) earth = null
            done = to
            // Where nothing is to move, everybody has long done whatever they do.
            val time = if (quiet) now + LONG_AFTER else now
            val laying = time - began < LAID
            val picture = draw(to, time, laying)
            post {
                seen = picture
                invalidate()
            }
            val busy = laying || living.busy(time)
            if (!busy && !(watched && lives(to)) && aim == to) return
            // What comes or goes is shown in every picture of the screen, what only sways in every second one.
            SystemClock.sleep(max(1, (if (busy) FRAME_MS else 2 * FRAME_MS) + now.toLong() - SystemClock.uptimeMillis()))
        }
    }

    private fun draw(to: Aim, time: Double, laying: Boolean): Seen {
        val hand = painter?.takeIf { it.look == to.look } ?: Painter(to.look).also { painter = it }
        val scale = (to.side / PAPER_WIDE).toFloat()
        val high = (to.side * PAPER_HIGH / PAPER_WIDE).roundToInt()
        fun Canvas.paper() = apply {
            scale(scale, scale)
            translate((-PAPER_LEFT).toFloat(), (-PAPER_TOP).toFloat())
        }
        if (!laying && earth == null) earth = Bitmap.createBitmap(to.side, high, Bitmap.Config.ARGB_8888).also { hand.paint(Canvas(it).paper(), land()) }
        val over = Picture()
        val canvas = over.beginRecording(to.side, high).paper()
        if (laying) hand.paint(canvas, land(laid(time - began)))
        hand.paint(canvas, meadow(living.beings(time, talks = !quiet)))
        over.endRecording()
        return Seen(earth.takeIf { !laying }, over)
    }

    override fun onDraw(canvas: Canvas) {
        val now = seen ?: return
        canvas.save()
        if (isPressed) canvas.scale(PRESSED, PRESSED, width / 2f, width / 2f)
        now.land?.let { canvas.drawBitmap(it, 0f, 0f, brush) }
        canvas.drawPicture(now.over)
        canvas.restore()
    }

    override fun drawableStateChanged() {
        super.drawableStateChanged()
        invalidate()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) =
        setMeasuredDimension(View.MeasureSpec.getSize(widthMeasureSpec), View.MeasureSpec.getSize(heightMeasureSpec))

    private companion object {
        const val FRAME_MS = 16L
        const val PRESSED = 0.985f

        /** By then everybody has come, gone, opened and closed. */
        const val LONG_AFTER = 1e7
    }
}
