package com.budlum.garden

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.animation.AnimationUtils
import android.view.animation.LinearInterpolator
import android.widget.TextView
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Tone
import com.budlum.garden.drawing.numberOf
import java.util.Locale

/** The time everything that moves here is counted in: that of the picture that is being drawn. */
internal fun seconds() = AnimationUtils.currentAnimationTimeMillis() / 1000.0

/** Whether the user wants nothing to move. */
internal fun still() = !ValueAnimator.areAnimatorsEnabled()

/** What the user chose on the page, or the phone's own ground until they have. */
internal fun Context.look(chosen: String?): Look =
    Look.read(chosen, resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)

/** The ground goes behind the clock and the keys of the phone, and those are drawn to be seen on it. */
internal fun Activity.wear(look: Look) {
    window.setBackgroundDrawable(null)
    @Suppress("DEPRECATION")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
    }
    val black = look.ground == Ground.LIGHT || look.ink == Ground.DARK
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        window.setDecorFitsSystemWindows(false)
        val both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (black) both else 0, both)
    } else {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
            (if (black) View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)
    }
}

/** How much of the screen above and below the phone keeps for itself. */
internal fun WindowInsets.kept(): Pair<Int, Int> {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val bars = getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
        return bars.top to bars.bottom
    }
    @Suppress("DEPRECATION")
    return systemWindowInsetTop to systemWindowInsetBottom
}

/** One of the six colours a letter stands on, and what it is written with there. They follow from an address and stay with it. */
private val FACES = listOf(
    Tone.FACE_1 to Tone.ON_FACE_1, Tone.FACE_2 to Tone.ON_FACE_2, Tone.FACE_3 to Tone.ON_FACE_3,
    Tone.FACE_4 to Tone.ON_FACE_4, Tone.FACE_5 to Tone.ON_FACE_5, Tone.FACE_6 to Tone.ON_FACE_6,
)

/** A letter in his own font, as the page shows somebody who has no picture. Somebody is round, and a group is a cube. */
internal class Face(context: Context, private val who: String, name: String, private val group: Boolean) {
    private val letter = name.removePrefix("0x").trim().let { if (it.isEmpty()) "" else it.substring(0, it.offsetByCodePoints(0, 1)).lowercase(Locale.forLanguageTag("tr")) }
    private val brush = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textAlign = Paint.Align.CENTER
        // The text's own letter where his font has none.
        typeface = context.resources.getFont(R.font.budlum)
        if (!hasGlyph(letter)) typeface = context.resources.getFont(R.font.bricolage)
    }

    fun draw(canvas: Canvas, look: Look, x: Float, y: Float, side: Float) {
        val (ground, ink) = if (who == BUDLUM) FACES.last() else FACES[(numberOf(who) % FACES.size).toInt()]
        brush.color = look.of(ground)
        val round = if (group) 0f else side / 2
        canvas.drawRoundRect(RectF(x, y, x + side, y + side), round, round, brush)
        brush.color = look.of(ink)
        brush.textSize = side * 0.816f
        val middle = (brush.fontMetrics.ascent + brush.fontMetrics.descent) / 2
        canvas.drawText(letter, x + side / 2, y + side / 2 - middle - brush.textSize * 0.05f, brush)
    }

    /** The same as a picture, for a notification. */
    fun picture(look: Look, side: Int): Bitmap = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888).also { draw(Canvas(it), look, 0f, 0f, side.toFloat()) }

    companion object {
        /** What the native half calls Budlum's own network among the groups. */
        const val BUDLUM = "budlum"
    }
}

/** The font of the text, a little stronger. */
internal val Context.strong: Typeface get() = resources.getFont(R.font.bricolage_medium)

/** A text in Bricolage is set a little closer than the font has it. */
internal const val CLOSER = -0.009f

/** Another word stands there: the one before goes, and it comes. */
internal fun TextView.become(next: String) {
    if (tag == next) return
    tag = next
    animate().cancel()
    if (still() || !isLaidOut) {
        text = next
        alpha = 1f
        return
    }
    val comes = Runnable {
        text = next
        animate().alpha(1f).setStartDelay(60).setDuration(160).setInterpolator(LINEAR)
    }
    if (text.isEmpty()) {
        alpha = 0f
        comes.run()
    } else {
        animate().alpha(0f).setStartDelay(0).setDuration(140).setInterpolator(LINEAR).withEndAction(comes)
    }
}

private val LINEAR = LinearInterpolator()

/** A button gives way a little under the finger. */
@SuppressLint("ClickableViewAccessibility")
internal fun View.presses() = setOnTouchListener { _, event ->
    when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> animate().scaleX(0.95f).scaleY(0.95f).setStartDelay(0).setDuration(80)
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> animate().scaleX(1f).scaleY(1f).setStartDelay(0).setDuration(160)
    }
    false
}
