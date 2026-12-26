package com.budlum.garden

import android.content.Context
import android.graphics.Canvas
import android.view.View
import com.budlum.garden.drawing.Bloom
import com.budlum.garden.drawing.Curve
import com.budlum.garden.drawing.Kind
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Painter
import com.budlum.garden.drawing.Rig
import com.budlum.garden.drawing.Stand
import com.budlum.garden.drawing.Track
import com.budlum.garden.drawing.flower
import com.budlum.garden.drawing.shine
import kotlin.math.sin

/**
 * Somebody's flower while the user is asked about them. It comes up, breathes
 * and blinks; when the user has said yes it nods, a flower opens where the
 * number was, and both go. It moves as the design file's film of a payment
 * has it.
 */
class FlowerView(context: Context, who: String, private val look: Look) : View(context) {
    private val stand = Stand(SIZE, STEM)
    private val rig = Rig(Kind.of(who), stand)
    private val painter = Painter(look, resources.displayMetrics.density)
    private val done = Bloom(false)
    private val there = Track(0.0)
    private var blinks = Double.POSITIVE_INFINITY
    private var yes = false

    /** Where its foot stands, how large a unit of the design is, and where the flower opens that says it is done. */
    private var footX = 0f
    private var footY = 0f
    private var unit = 0f
    private var doneY = 0f

    fun place(x: Float, y: Float, unit: Float, done: Float) {
        footX = x
        footY = y
        this.unit = unit
        doneY = done
        invalidate()
    }

    fun grow() {
        val t = seconds()
        if (!still()) {
            rig.gone()
            rig.grow(t + 0.1)
        }
        blinks = t + 2.6
        invalidate()
    }

    /** The user has said yes. Returns after how many seconds all of it is over. */
    fun agree(): Double {
        val t = seconds()
        yes = true
        invalidate()
        if (still()) {
            there.set(1.0)
            done.turn(true, t - 9)
            return GOES
        }
        rig.blink(t + 0.2)
        rig.nod(t + 0.5, 1, 12.0)
        there.to(t + 0.36, 0.1, 1.0, Curve.L)
        done.turn(true, t + 0.36)
        rig.leave(t + GOES)
        there.to(t + GOES + 0.5, 0.2, 0.0, Curve.L)
        return rig.until - t
    }

    override fun onDraw(canvas: Canvas) {
        if (unit == 0f) return
        val t = seconds()
        val calm = still()
        if (!yes && !calm && t > blinks) {
            rig.blink(t)
            blinks = t + 4.4
        }
        val w = t * 1.85
        val pose = rig.pose(t, if (calm) 0.0 else 1.3 * sin(w), if (calm) 0.0 else 2 * sin(w - 0.5))
        canvas.save()
        canvas.translate(footX, footY)
        val size = stand.s * unit
        shine(pose, size)?.let { painter.shine(canvas, it) }
        painter.paint(canvas, flower(pose, size, resources.displayMetrics.density.toDouble()), size)
        canvas.restore()
        if (yes) done.draw(canvas, painter, footX, doneY, DONE * unit, t, there.at(t))
        if (!calm || yes) postInvalidateOnAnimation()
    }

    private companion object {
        const val SIZE = 0.95
        const val STEM = 170.0

        /** How large the flower is that says it is done, and when all of it goes. */
        const val DONE = 180f
        const val GOES = 1.1
    }
}
