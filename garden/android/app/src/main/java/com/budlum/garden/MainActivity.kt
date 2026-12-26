package com.budlum.garden

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.View.MeasureSpec
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.budlum.garden.drawing.Hole
import com.budlum.garden.drawing.Look
import com.budlum.garden.drawing.Tone
import com.budlum.garden.ffi.Group
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The one screen of the app: its power sign. A touch starts this phone, and
 * then a second place opens under it: the groups the phone is in, each with
 * the flower that says whether it is one of their validators, and the way to
 * the user's page in their browser. A second touch stops all of it. Everything
 * else is on that page, and the screen wears the look the user chose there.
 */
class MainActivity : Activity() {
    /** What the native half says of itself. */
    private class Now(val on: Boolean, val paused: String?, val look: String, val here: Int, val groups: List<Group>)

    private lateinit var ground: GroundView
    private lateinit var power: PowerSwitch
    private lateinit var words: View
    private lateinit var word: TextView
    private lateinit var state: TextView
    private lateinit var place: View
    private lateinit var groups: LinearLayout
    private lateinit var page: TextView

    private val worker = Executors.newSingleThreadExecutor()
    private val clock = Handler(Looper.getMainLooper())
    private lateinit var look: Look
    private var kept = 0 to 0

    /** Whether the place under the sign is open. */
    private var open = false

    /** True from the touch until the nodes run: what is asked in between shows nothing else. */
    private var starting = false

    /** The groups whose switch was touched and that have not answered yet. */
    private val asked = mutableSetOf<String>()

    /** What the browser is to open with once the phone is on: whoever came from there goes back by themselves. */
    private var back: Intent? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        ground = findViewById(R.id.garden_ground)
        power = findViewById(R.id.garden_power)
        words = findViewById(R.id.garden_words)
        word = findViewById(R.id.garden_word)
        state = findViewById(R.id.garden_state)
        place = findViewById(R.id.garden_place)
        groups = findViewById(R.id.garden_groups)
        page = findViewById(R.id.garden_page)
        power.setOnClickListener { if (power.isChecked) ask() else turnOff() }
        page.setOnClickListener { startActivity(PairActivity.own(this)) }
        page.presses()
        ground.setOnApplyWindowInsetsListener { _, insets ->
            kept = insets.kept()
            fit(still = true)
            insets
        }
        ground.addOnLayoutChangeListener { _, left, top, right, bottom, wasLeft, wasTop, wasRight, wasBottom ->
            if (right - left != wasRight - wasLeft || bottom - top != wasBottom - wasTop) ground.post { fit(still = true) }
        }
        dress(getPreferences(Context.MODE_PRIVATE).getString(LOOK, null))
        come(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        come(intent)
    }

    /** The site sent its user here because the phone is off: they go on to it once it is on. */
    private fun come(asked: Intent) {
        back = PairActivity.again(this, asked)
    }

    /** Put everything on the lines of the ground: the sign above, and the groups under it or beside it, where the screen is wide and low. */
    private fun fit(still: Boolean, wait: Double = 0.0) {
        val cells = ground.cells ?: return
        val first = ceil(kept.first / cells.row).toInt()
        val last = cells.rows - ceil(kept.second / cells.row).toInt()
        val beside = cells.columns > 2 * WIDE + 2 && last - first < SIGN + LEAST
        val left = if (beside) (cells.columns - 2 * WIDE - 1) / 2 else (cells.columns - WIDE) / 2
        val top = if (beside) max(first, (first + last - SIGN) / 2) else max(first + 1, (cells.rows * HIGH).roundToInt())
        fun View.put(column: Float, row: Float, w: Float, h: Float) {
            layoutParams = (layoutParams as FrameLayout.LayoutParams).apply {
                width = (w * cells.cell).roundToInt()
                height = if (h == WRAPS) FrameLayout.LayoutParams.WRAP_CONTENT else (h * cells.row).roundToInt()
                leftMargin = (column * cells.cell).roundToInt()
                topMargin = (row * cells.row).roundToInt()
            }
        }
        // The measures of the design, in cubes of 60.
        val side = 230 / 60f * PowerSwitch.ROOM
        power.put(left + (WIDE - side) / 2, top + 295 / 60f - side / 2, side, side)
        words.put(left.toFloat(), top + 450 / 60f, WIDE.toFloat(), WRAPS)
        val holes = mutableListOf(Hole(left, top, WIDE, SIGN))
        val column = if (beside) left + WIDE + 1 else left
        val row = if (beside) top else top + SIGN + 1
        val most = max(LEAST, last - row - (if (beside) 0 else 1))
        place.measure(MeasureSpec.makeMeasureSpec((WIDE * cells.cell).roundToInt(), MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec((most * cells.row).roundToInt(), MeasureSpec.AT_MOST))
        val rows = min(most, max(if (beside) SIGN else 1, ceil(place.measuredHeight / cells.row - 0.05f).toInt()))
        // More groups than there is room for are scrolled, and the way to the page stays under them.
        place.put(column.toFloat(), row.toFloat(), WIDE.toFloat(), if (place.measuredHeight < (most - 0.5f) * cells.row) WRAPS else most.toFloat())
        if (open) holes += Hole(column, row, WIDE, rows)
        ground.open(holes, still, wait)
    }

    /** The look the user chose on the page, or the phone's own until they have. */
    private fun dress(chosen: String?) {
        look = look(chosen)
        ground.look = look
        power.look = look
        word.setTextColor(look.of(Tone.INK))
        state.setTextColor(look.of(Tone.INK_2))
        page.backgroundTintList = ColorStateList.valueOf(look.of(Tone.MAIN))
        page.setTextColor(look.of(Tone.ON_MAIN))
        for (i in 0 until groups.childCount) (groups.getChildAt(i) as GroupSwitch).look = look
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

    private fun now(): Now {
        val app = Garden.app(this)
        val shown = app.shown()
        return Now(app.isOn(), app.paused(), shown.look, shown.here.toInt(), shown.groups)
    }

    /** Look at the native half, now and every few seconds: somebody comes, or the service pauses by itself. */
    private fun see(first: Boolean) {
        worker.execute {
            val now = runCatching { now() }.getOrNull() ?: return@execute
            // Off by the system, on by the user: it goes on again here.
            if (now.on && !GardenService.running) GardenService.start(this)
            // Whatever waits for the user is what they came for.
            val waits = first && runCatching { Garden.app(this).asked() }.getOrNull() != null
            runOnUiThread {
                if (!starting) show(now, first)
                if (waits && front) startActivity(AuthActivity.of(this))
                if (front) clock.postDelayed({ see(false) }, SEE_MS)
            }
        }
    }

    private fun show(now: Now, still: Boolean) {
        if (now.look.isNotEmpty() && look != look(now.look)) {
            getPreferences(Context.MODE_PRIVATE).edit().putString(LOOK, now.look).apply()
            dress(now.look)
        }
        if (now.on != open) {
            power.isChecked = now.on
            power.rest(now.on, still)
        }
        if (now.on) list(now.groups, still)
        val people = if (now.here > 0) resources.getQuantityString(R.plurals.here, now.here, now.here) else null
        say(if (now.on) R.string.word_on else R.string.word_off, if (now.on) now.paused?.let { getString(GardenService.pausedText(it)) } ?: people else null)
        if (now.on == open) return
        open = now.on
        if (open) comes(still) else goes(still)
    }

    /** The groups as they are now: a new one is added, and one that was left is not there any longer. */
    private fun list(all: List<Group>, still: Boolean) {
        val there = (0 until groups.childCount).map { groups.getChildAt(it) as GroupSwitch }
        if (there.map { it.group } != all.map { it.id } || there.map { it.contentDescription } != all.map { it.name }) {
            groups.removeAllViews()
            for (one in all) {
                val row = GroupSwitch(this, one.id, one.name, look, one.validates)
                row.setOnClickListener { validate(row) }
                groups.addView(row, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            }
            if (open) fit(still)
            return
        }
        for ((row, one) in there.zip(all)) if (row.group !in asked && row.isChecked != one.validates) row.turn(one.validates)
    }

    /** This phone becomes a validator of a group, or is none any longer. */
    private fun validate(row: GroupSwitch) {
        val on = row.isChecked
        row.turn(on)
        asked += row.group
        worker.execute {
            val wrong = runCatching { Garden.app(this).validate(row.group, on) }.getOrDefault("failed")
            runOnUiThread {
                asked -= row.group
                if (wrong != null) {
                    row.turn(!on)
                    row.say(getString(if (wrong == "too_many") R.string.group_full else if (wrong == "exiting") R.string.group_leaves else R.string.group_failed))
                }
            }
        }
    }

    /** The place under the sign opens row by row, and what is in it comes one after another. */
    private fun comes(still: Boolean) {
        place.visibility = View.VISIBLE
        fit(still, OPENS)
        val all = (0 until groups.childCount).map(groups::getChildAt) + page
        for ((i, one) in all.withIndex()) {
            one.animate().cancel()
            if (still || still()) {
                one.alpha = 1f
                one.translationY = 0f
                continue
            }
            one.alpha = 0f
            one.translationY = RISES * resources.displayMetrics.density
            one.animate().alpha(1f).translationY(0f).setStartDelay(COMES_MS + 80L * i).setDuration(360).setInterpolator(OUT)
        }
    }

    private fun goes(still: Boolean) {
        if (still || still()) {
            place.visibility = View.INVISIBLE
            fit(still = true)
            return
        }
        for (one in (0 until groups.childCount).map(groups::getChildAt) + page) one.animate().alpha(0f).setStartDelay(0).setDuration(160)
        place.postDelayed({
            if (!open) {
                place.visibility = View.INVISIBLE
                fit(still = false)
            }
        }, 160)
    }

    /** A word under the sign, and below it who is here, or why the phone rests. */
    private fun say(what: Int, more: String? = null) {
        word.become(getString(what))
        state.become(more.orEmpty())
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
        // It opens either way: without the permission it only says less.
        if (requestCode == ASKED) turnOn()
    }

    private fun turnOn() {
        say(R.string.word_opening)
        power.open()
        GardenService.start(this, pressed = true)
        val began = System.currentTimeMillis()
        worker.execute {
            val result = runCatching {
                Garden.app(this).switchOn()
                now()
            }
            // Nobody sees a circle that is full at once.
            runCatching { Thread.sleep((FILLS_MS - (System.currentTimeMillis() - began)).coerceAtLeast(0)) }
            runOnUiThread {
                starting = false
                result.onSuccess { now ->
                    if (!now.on) return@onSuccess
                    show(now, still = false)
                    back?.let { if (!isFinishing && hasWindowFocus()) startActivity(it) }
                    back = null
                }.onFailure { error ->
                    Log.w("BudlumGarden", "the phone did not open", error)
                    GardenService.stop(this)
                    power.isChecked = false
                    power.rest(on = false, atOnce = false)
                    say(R.string.word_failed)
                }
            }
        }
    }

    private fun turnOff() {
        starting = false
        back = null
        power.rest(on = false, atOnce = false)
        say(R.string.word_off)
        if (open) {
            open = false
            goes(still = false)
        }
        worker.execute {
            runCatching { Garden.app(this).switchOff() }
            GardenService.stop(this)
        }
    }

    companion object {
        private const val ASKED = 1
        private const val LOOK = "look"
        private const val SEE_MS = 3000L
        private const val FILLS_MS = 1200L

        /** When the place under the sign opens, once the sign is on, and when the first group comes, and from how far below. */
        private const val OPENS = 0.54
        private const val COMES_MS = 740L
        private const val RISES = 6.5f
        private val OUT = PathInterpolator(0.23f, 1f, 0.32f, 1f)

        /** How many cubes a place is wide, how many rows the sign has, and how many the groups need at least. */
        private const val WIDE = 16
        private const val SIGN = 10
        private const val LEAST = 6

        /** How far down the sign's place begins. */
        private const val HIGH = 0.154f

        /** As high as what is in it. */
        private const val WRAPS = -1f

        /** Whether this screen is what the user looks at now. */
        @Volatile
        var front = false
            private set
    }
}
