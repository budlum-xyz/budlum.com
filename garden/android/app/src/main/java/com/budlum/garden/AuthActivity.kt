package com.budlum.garden

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.View.MeasureSpec
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.animation.PathInterpolator
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Tone
import com.budlum.garden.ffi.Deed
import com.budlum.garden.ffi.GardenApp
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * What the page asks for: whose flower it is about, how much, and a yes. The
 * yes is checked by Android's own window, with the fingerprint or the screen
 * lock.
 *
 * The user comes here from the notification, whatever was on the screen, and
 * goes back to that when it is done: it is a task of its own. It stays while
 * Android asks for the screen lock on a screen of the system's. Not exported.
 */
class AuthActivity : Activity() {
    private val stop = CancellationSignal()
    private lateinit var ground: GroundView
    private lateinit var flower: FlowerView
    private lateinit var words: LinearLayout
    private val parts = mutableListOf<View>()
    private var number: View? = null
    private var kept = 0 to 0

    /** The user has said yes: what is seen now goes by itself. */
    private var agreed = false

    /** The questions there were: what one of them left to be done is not done to the next. */
    private var turn = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        shown = this
        begin()
    }

    /** The next question came before the last had left the screen; where that is leaving already, the next has one of its own. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (isFinishing) startActivity(of(this)) else begin()
    }

    private fun begin() {
        turn += 1
        Thread {
            val app = Garden.app(this)
            val deed = runCatching { app.asked() }.getOrNull()
            val said = runCatching { app.shown() }.getOrNull()
            runOnUiThread { if (deed == null || isFinishing) leave() else show(deed, said?.me.orEmpty(), look(said?.look)) }
        }.start()
    }

    private fun text(what: String, size: Float, ink: Tone, look: Look, font: Typeface, below: Float) = TextView(this).apply {
        text = what
        textSize = size
        typeface = font
        letterSpacing = CLOSER
        includeFontPadding = false
        gravity = Gravity.CENTER_HORIZONTAL
        maxLines = 2
        ellipsize = TextUtils.TruncateAt.END
        setTextColor(look.of(ink))
        words.addView(this, MATCH_PARENT, WRAP_CONTENT)
        (layoutParams as LinearLayout.LayoutParams).topMargin = below.points
        parts += this
    }

    private val Float.points get() = (this * resources.displayMetrics.density).roundToInt()

    /** Whose flower, what they are called, and how much; or in a word what else it is, and the user's own flower. */
    private fun show(deed: Deed, me: String, look: Look) {
        val sends = deed.kind == "send"
        agreed = false
        number = null
        parts.clear()
        ground = GroundView(this)
        flower = FlowerView(this, if (sends) deed.who else me, look)
        words = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val (plain, strong) = resources.getFont(R.font.bricolage) to strong
        if (sends) {
            text(deed.name, 14f, Tone.INK, look, strong, 15.5f)
            number = text(deed.amount, 70f, Tone.INK, look, resources.getFont(R.font.budlum), -3f).apply {
                maxLines = 1
                letterSpacing = -0.0725f
                setAutoSizeTextTypeUniformWithConfiguration(20, 70, 2, TypedValue.COMPLEX_UNIT_SP)
                layoutParams = layoutParams.apply { height = (70 * 1.02f * resources.configuration.fontScale).points }
            }
            text("BUD", 12.5f, Tone.INK_2, look, plain, 1.5f)
        } else {
            text(Garden.deedText(this, deed), 16f, Tone.INK, look, strong, 26f)
        }
        val yes = Button(this, null, 0).apply {
            setText(R.string.confirm)
            textSize = 14f
            typeface = strong
            letterSpacing = CLOSER
            isAllCaps = false
            gravity = Gravity.CENTER
            setBackgroundResource(R.drawable.pill)
            backgroundTintList = ColorStateList.valueOf(look.of(Tone.MAIN))
            setTextColor(look.of(Tone.ON_MAIN))
            setOnClickListener { ask(deed) }
            presses()
        }
        fun place(above: Float, below: Float) = LinearLayout.LayoutParams(152f.points, 48f.points).apply {
            gravity = Gravity.CENTER_HORIZONTAL
            topMargin = above.points
            bottomMargin = below.points
        }
        words.addView(yes, place(17.5f, 0f))
        val no = Button(this, null, 0).apply {
            setText(R.string.decline)
            textSize = 13f
            typeface = plain
            letterSpacing = CLOSER
            isAllCaps = false
            gravity = Gravity.CENTER
            background = null
            setTextColor(look.of(Tone.INK_2))
            setOnClickListener {
                answer { it.declined() }
                leave()
            }
        }
        words.addView(no, place(-7f, 14f))
        parts += listOf(yes, no)
        val room = FrameLayout(this)
        for (one in listOf(ground, flower)) room.addView(one, MATCH_PARENT, MATCH_PARENT)
        room.addView(words)
        setContentView(room)
        ground.look = look
        wear(look)
        ground.setOnApplyWindowInsetsListener { _, insets ->
            kept = insets.kept()
            fit()
            insets
        }
        ground.addOnLayoutChangeListener { _, left, top, right, bottom, wasLeft, wasTop, wasRight, wasBottom ->
            if (right - left != wasRight - wasLeft || bottom - top != wasBottom - wasTop) ground.post { fit() }
        }
        flower.grow()
        for ((i, one) in parts.withIndex()) {
            if (still()) break
            one.alpha = 0f
            one.translationY = 6.5f * resources.displayMetrics.density
            one.animate().alpha(1f).translationY(0f).setStartDelay(260 + 50L * i).setDuration(360).setInterpolator(PathInterpolator(0.23f, 1f, 0.32f, 1f))
        }
    }

    /** The flower stands on the row between two places: the light behind it above, and below what it is about. */
    private fun fit() {
        val cells = ground.cells ?: return
        val first = ceil(kept.first / cells.row).toInt()
        val last = cells.rows - ceil(kept.second / cells.row).toInt()
        val left = (cells.columns - WIDE) / 2
        val wide = (WIDE * cells.cell).roundToInt()
        words.measure(MeasureSpec.makeMeasureSpec(wide, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED))
        val rows = ceil(words.measuredHeight / cells.row).toInt()
        // On a low screen the flower has less room over it.
        val above = minOf(ABOVE, max(LEAST, last - first - rows - 2))
        val top = max(first, minOf((cells.rows * HIGH).roundToInt(), last - above - 1 - rows - 1))
        ground.open(listOf(Hole(left, top, WIDE, above), Hole(left, top + above + 1, WIDE, rows)), atOnce = true)
        val under = (top + above + 1) * cells.row
        words.layoutParams = FrameLayout.LayoutParams(wide, WRAP_CONTENT).apply {
            leftMargin = (left * cells.cell).roundToInt()
            topMargin = under.roundToInt()
        }
        val unit = cells.cell / 60 * above / ABOVE
        val amount = number?.let { it.top + it.height / 2f } ?: (90 * unit)
        flower.place(ground.width / 2f, (top + above) * cells.row, unit, under + amount)
    }

    private fun ask(deed: Deed) {
        if (agreed) return
        if (!getSystemService(KeyguardManager::class.java).isDeviceSecure) {
            // No screen lock: nothing can be checked, and the page says so.
            agree(checked = false)
            return
        }
        val builder = BiometricPrompt.Builder(this).setTitle(Garden.deedText(this, deed))
        if (deed.to.isNotEmpty()) builder.setSubtitle(deed.to)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            builder.setDeviceCredentialAllowed(true)
        }
        builder.build().authenticate(
            stop,
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
                /** Anything that ends that window otherwise leaves the user here, where they can say no or try again. */
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = agree(checked = true)
            },
        )
    }

    /** The page has its yes at once. The flower nods, one opens where the number was, and all of it goes. */
    private fun agree(checked: Boolean) {
        if (agreed) return
        agreed = true
        answer { it.authenticated(!checked) }
        for (one in parts.drop(1)) {
            // What goes is not to be pressed: that would be about the next question.
            one.isClickable = false
            one.animate().alpha(0f).setStartDelay(220).setDuration(160)
        }
        val over = (flower.agree() * 1000).toLong()
        parts.first().animate().alpha(0f).setStartDelay(max(0, over - 400)).setDuration(200)
        val mine = turn
        ground.postDelayed({ if (turn == mine) leave() }, over)
    }

    private fun answer(say: (GardenApp) -> Unit) {
        Thread { runCatching { say(Garden.app(this)) } }.start()
    }

    private fun leave() {
        if (!isFinishing) finishAndRemoveTask()
    }

    override fun onDestroy() {
        if (shown === this) shown = null
        if (isFinishing) stop.cancel()
        super.onDestroy()
    }

    companion object {
        @Volatile
        private var shown: AuthActivity? = null

        fun of(context: Context): Intent = Intent(context, AuthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        /** Nothing is asked any longer. */
        fun close() {
            shown?.let { it.runOnUiThread { if (!it.agreed) it.leave() } }
        }

        /* The measures of the design, in cubes: how wide a place is, how high the one of the flower, the least of it, and how far down it begins. */
        private const val WIDE = 16
        private const val ABOVE = 9
        private const val LEAST = 5
        private const val HIGH = 0.205f
    }
}
