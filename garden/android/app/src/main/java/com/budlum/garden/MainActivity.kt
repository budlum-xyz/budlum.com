package com.budlum.garden

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowInsets
import android.widget.CompoundButton
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import com.budlum.garden.drawing.Box
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Person
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * One screen, one switch: the garden. Tapped, its flowers come up, the
 * phone's nodes start and the user's page opens in their browser. Tapped
 * again, all of it stops. Everything else a garden is for is on that page,
 * and the screen wears the look the user chose there.
 */
class MainActivity : Activity() {
    /** What the native half says of itself. */
    private class Now(val on: Boolean, val paused: String?, val name: String, val look: String, val people: List<Person>)

    private lateinit var root: FrameLayout
    private lateinit var field: FieldView
    private lateinit var garden: GardenSwitch
    private lateinit var mark: ImageView
    private lateinit var words: View
    private lateinit var word: TextView
    private lateinit var state: TextView

    private val worker = Executors.newSingleThreadExecutor()
    private val clock = Handler(Looper.getMainLooper())
    private val tapped = CompoundButton.OnCheckedChangeListener { _, on -> if (on) ask() else turnOff() }
    private lateinit var look: Look
    private var people = emptyList<Person>()

    /** True from the tap until the nodes run: what is asked in between shows nothing else. */
    private var starting = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        root = findViewById(R.id.garden_root)
        field = findViewById(R.id.garden_field)
        garden = findViewById(R.id.garden_switch)
        mark = findViewById(R.id.garden_mark)
        words = findViewById(R.id.garden_words)
        word = findViewById(R.id.garden_word)
        state = findViewById(R.id.garden_state)
        garden.setOnCheckedChangeListener(tapped)
        var inset = 0
        root.setOnApplyWindowInsetsListener { _, insets ->
            @Suppress("DEPRECATION")
            inset = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout()).top else insets.systemWindowInsetTop
            fit(inset)
            insets
        }
        root.addOnLayoutChangeListener { _, left, top, right, bottom, wasLeft, wasTop, wasRight, wasBottom ->
            if (right - left != wasRight - wasLeft || bottom - top != wasBottom - wasTop) root.post { fit(inset) }
        }
        dress(getPreferences(Context.MODE_PRIVATE).getString(LOOK, null))
    }

    /** Put everything on the lines of the ground: the garden in the middle, its name below it and the wordmark above. */
    private fun fit(inset: Int) {
        if (field.width == 0) return
        val plan = field.plan()
        // The first whole cell below the clock is the wordmark's.
        val top = max(1, ceil(inset / plan.row).toInt())
        val row = max(top + 2, (plan.rows - WIDE - NAME) / 2)
        val left = (plan.columns - WIDE) / 2
        field.taken = listOf(Box(plan.columns / 2 - 4, 0, plan.columns / 2 + 4, top + 2), Box(left - 1, row - 1, left + WIDE + 1, row + WIDE + NAME + 1))
        mark.place(left * plan.cell, top * plan.row, WIDE * plan.cell, plan.row)
        garden.place(left * plan.cell, row * plan.row, WIDE * plan.cell, WIDE * plan.row)
        words.place(left * plan.cell, (row + WIDE + 0.5f) * plan.row, WIDE * plan.cell, NAME * plan.row)
    }

    private fun View.place(x: Float, y: Float, w: Float, h: Float) {
        layoutParams = (layoutParams as FrameLayout.LayoutParams).apply {
            width = w.roundToInt()
            height = h.roundToInt()
            leftMargin = x.roundToInt()
            topMargin = y.roundToInt()
        }
    }

    /** The look the user chose on the page, or the phone's own until they have. */
    private fun dress(chosen: String?) {
        look = look(chosen)
        field.look = look
        mark.imageTintList = ColorStateList.valueOf(look.ink)
        word.setTextColor(look.ink)
        state.setTextColor(look.soft)
        wear(look)
    }

    override fun onResume() {
        super.onResume()
        front = true
        see(true)
    }

    override fun onPause() {
        front = false
        clock.removeCallbacksAndMessages(null)
        super.onPause()
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    /** Look at the native half, now and every few seconds: somebody comes, or the service pauses by itself. */
    private fun see(first: Boolean) {
        worker.execute {
            val app = runCatching { Garden.app(this) }.getOrNull() ?: return@execute
            val shown = app.shown()
            val now = Now(app.isOn(), app.paused(), shown.name, shown.look, shown.people.map { Person(it.address, it.here) })
            // Off by the system, on by the user: it goes on again here.
            if (now.on && !GardenService.running) GardenService.start(this)
            // Whatever waits for the user is what they came for.
            val asked = first && app.asked() != null
            runOnUiThread {
                if (!starting) show(now, first)
                if (asked && front) startActivity(AuthActivity.of(this))
                if (front) clock.postDelayed({ see(false) }, SEE_MS)
            }
        }
    }

    private fun show(now: Now, still: Boolean) {
        if (now.look.isNotEmpty() && look != look(now.look)) {
            getPreferences(Context.MODE_PRIVATE).edit().putString(LOOK, now.look).apply()
            dress(now.look)
        }
        people = now.people
        if (garden.isChecked != now.on) {
            garden.setOnCheckedChangeListener(null)
            garden.isChecked = now.on
            garden.setOnCheckedChangeListener(tapped)
        }
        // Only a tap brings the flowers up; a return finds them there.
        garden.show(now.on, look, people, still)
        garden.contentDescription = now.name.ifEmpty { getString(R.string.switch_label) }
        say(if (now.on) now.name else getString(R.string.word_off), now.paused?.takeIf { now.on }?.let { getString(GardenService.pausedText(it)) })
    }

    /** A word under the garden, and below it why, when there is a reason. */
    private fun say(what: String, why: String? = null) {
        word.text = what
        state.text = why.orEmpty()
        state.visibility = if (why == null) View.GONE else View.VISIBLE
    }

    /** Android asks once whether the app may show what the phone is doing. */
    private fun ask() {
        starting = true
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), ASKED)
        } else {
            turnOn()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        // The garden opens either way: without the permission it only says less.
        if (requestCode == ASKED) turnOn()
    }

    private fun turnOn() {
        say("")
        garden.show(true, look, people, still = false)
        GardenService.start(this)
        val began = System.currentTimeMillis()
        worker.execute {
            val result = runCatching { Garden.app(this).switchOn() }
            // The garden has grown before the page takes over.
            runCatching { Thread.sleep((GROWN_MS - (System.currentTimeMillis() - began)).coerceAtLeast(0)) }
            runOnUiThread {
                starting = false
                result.onSuccess {
                    see(false)
                    if (!isFinishing && !isDestroyed && hasWindowFocus()) startActivity(PairActivity.own(this))
                }.onFailure { error ->
                    GardenService.stop(this)
                    show(Now(false, null, "", "", people), still = false)
                    say(getString(R.string.word_failed), error.message)
                }
            }
        }
    }

    private fun turnOff() {
        starting = false
        garden.show(false, look, people, still = false)
        garden.contentDescription = getString(R.string.switch_label)
        say(getString(R.string.word_off))
        worker.execute {
            runCatching { Garden.app(this).switchOff() }
            GardenService.stop(this)
        }
    }

    companion object {
        private const val ASKED = 1
        private const val LOOK = "look"
        private const val SEE_MS = 3000L
        private const val GROWN_MS = 1500L

        /** How many cells the garden takes, and how many rows its name. */
        private const val WIDE = 12
        private const val NAME = 3

        /** Whether this screen is what the user looks at now. */
        @Volatile
        var front = false
            private set
    }
}
