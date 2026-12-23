package com.budlum.garden

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.CompoundButton
import android.widget.Switch
import android.widget.TextView
import kotlin.math.roundToInt

/**
 * One screen, one switch: the garden. Tapped, it grows, the phone's nodes
 * start and the user's page opens in their browser. Tapped again, all of it
 * stops. Everything else a garden is for is on that page.
 */
class MainActivity : Activity() {
    private lateinit var garden: Switch
    private lateinit var state: TextView
    private lateinit var word: TextView
    private lateinit var halo: View
    private lateinit var field: View
    private val tapped = CompoundButton.OnCheckedChangeListener { _, on -> if (on) ask() else turnOff() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        garden = findViewById(R.id.garden_switch)
        state = findViewById(R.id.garden_state)
        word = findViewById(R.id.garden_word)
        halo = findViewById(R.id.garden_halo)
        field = findViewById(R.id.garden_field)
        garden.setOnCheckedChangeListener(tapped)
        fit()
    }

    /**
     * The garden as large as this screen has room for beside its words, and
     * the light behind its middle wherever that comes to stand.
     */
    private fun fit() {
        val screen = resources.configuration
        val width = minOf(LARGEST_DP, screen.screenWidthDp - 40f, (screen.screenHeightDp - WORDS_DP) / DEEP).coerceAtLeast(160f)
        val dp = resources.displayMetrics.density
        garden.layoutParams = garden.layoutParams.apply {
            this.width = (width * dp).roundToInt()
            height = (width * DEEP * dp).roundToInt()
        }
        val root = halo.parent as View
        val at = IntArray(2)
        root.viewTreeObserver.addOnGlobalLayoutListener {
            root.getLocationInWindow(at)
            val top = at[1]
            garden.getLocationInWindow(at)
            halo.translationY = at[1] - top + (garden.height - halo.height) / 2f
        }
    }

    /** Read on every return: the service pauses by itself and says why. */
    override fun onResume() {
        super.onResume()
        Thread {
            val app = runCatching { Garden.app(this) }.getOrNull()
            val on = app?.isOn() ?: false
            val paused = app?.paused()
            // Off by the system, on by the user: it goes on again here.
            if (on && !GardenService.running) GardenService.start(this)
            runOnUiThread { if (!starting) show(on, paused) }
        }.start()
    }

    /** The garden as it is now. Only a tap grows it; a return finds it grown. */
    private fun show(on: Boolean, paused: String?) {
        if (garden.isChecked != on) {
            garden.setOnCheckedChangeListener(null)
            garden.isChecked = on
            garden.jumpDrawablesToCurrentState()
            garden.setOnCheckedChangeListener(tapped)
        }
        light(on)
        word.setText(if (!on) R.string.word_off else if (paused == null) R.string.word_on else R.string.word_paused)
        state.text = when {
            !on -> getString(R.string.state_off)
            paused == null -> getString(R.string.state_on)
            else -> getString(GardenService.pausedText(paused))
        }
    }

    /** The light behind the garden, and the flowers of the ground around it. */
    private fun light(on: Boolean) {
        val still = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        for ((view, alpha) in listOf(halo to (if (on) 1f else 0f), field to (if (on) 1f else QUIET))) {
            view.animate().cancel()
            if (still) view.alpha = alpha else view.animate().alpha(alpha).setDuration(900).start()
        }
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
        light(true)
        word.setText(R.string.word_starting)
        state.setText(R.string.state_starting)
        GardenService.start(this)
        val began = System.currentTimeMillis()
        Thread {
            val result = runCatching { Garden.app(this).switchOn() }
            // The soil and the grass are there before the page takes over.
            runCatching { Thread.sleep((GROWN_MS - (System.currentTimeMillis() - began)).coerceAtLeast(0)) }
            runOnUiThread {
                starting = false
                result.onSuccess {
                    show(true, null)
                    if (!isFinishing && !isDestroyed && hasWindowFocus()) startActivity(PairActivity.own(this))
                }.onFailure { error ->
                    GardenService.stop(this)
                    show(false, null)
                    state.text = getString(R.string.state_error, error.message ?: "")
                }
            }
        }.start()
    }

    private fun turnOff() {
        starting = false
        light(false)
        word.setText(R.string.word_off)
        state.setText(R.string.state_off)
        Thread {
            runCatching { Garden.app(this).switchOff() }
            GardenService.stop(this)
        }.start()
    }

    /** True from the tap until the nodes run: a return in between shows nothing else. */
    private var starting = false

    private companion object {
        const val ASKED = 1

        /** The drawing's own size and shape, and what the words beside it need. */
        const val LARGEST_DP = 356f
        const val DEEP = 450f / 524f
        const val WORDS_DP = 270f
        const val GROWN_MS = 1500L

        /** How much of the ground's flowers shows while the garden is closed. */
        const val QUIET = 0.4f
    }
}
