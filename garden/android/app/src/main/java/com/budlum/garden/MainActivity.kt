package com.budlum.garden

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.View
import android.widget.Switch
import android.widget.TextView

/** One screen, one switch. */
class MainActivity : Activity() {
    private lateinit var toggle: Switch
    private lateinit var state: TextView
    private lateinit var word: TextView
    private lateinit var halo: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.main)
        toggle = findViewById(R.id.garden_switch)
        state = findViewById(R.id.garden_state)
        word = findViewById(R.id.garden_word)
        halo = findViewById(R.id.garden_halo)
        Thread {
            val on = runCatching { Garden.app(this).isOn() }.getOrDefault(false)
            runOnUiThread { show(on) }
        }.start()
        toggle.setOnCheckedChangeListener { _, checked ->
            if (checked) turnOn() else turnOff()
        }
    }

    private fun show(on: Boolean) {
        toggle.setOnCheckedChangeListener(null)
        toggle.isChecked = on
        toggle.setOnCheckedChangeListener { _, checked -> if (checked) turnOn() else turnOff() }
        word.setText(if (on) R.string.word_on else R.string.word_off)
        // The halo grows in when the garden is on, unless the phone asks for less motion.
        val still = android.provider.Settings.Global.getFloat(contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        halo.animate().cancel()
        if (still) halo.alpha = if (on) 1f else 0f else halo.animate().alpha(if (on) 1f else 0f).setDuration(450).start()
        state.setText(if (on) R.string.state_on else R.string.state_off)
    }

    private fun turnOn() {
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
        word.setText(R.string.word_starting)
        state.setText(R.string.state_starting)
        GardenService.start(this)
        Thread {
            val result = runCatching { Garden.app(this).switchOn() }
            runOnUiThread {
                result.onSuccess { show(true) }.onFailure { error ->
                    show(false)
                    state.text = getString(R.string.state_error, error.message ?: "")
                }
            }
        }.start()
    }

    private fun turnOff() {
        Thread {
            runCatching { Garden.app(this).switchOff() }
            GardenService.stop(this)
            runOnUiThread { show(false) }
        }.start()
    }
}
