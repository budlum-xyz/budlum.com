package com.budlum.garden

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.view.View
import android.view.WindowInsetsController
import com.budlum.garden.drawing.Ground
import com.budlum.garden.drawing.Look
import java.util.Locale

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
    val black = look.ground == Ground.LIGHT || look.ink == Look.BLACK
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

/**
 * Somebody as the page shows them while they have no picture: their first
 * letter on a flat circle, whose tone follows from their address.
 */
internal fun Context.face(who: String, name: String, look: Look, side: Int): Bitmap {
    val tone = (who.drop(7).take(6).toIntOrNull(16) ?: 0) % 5
    val made = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(made)
    val brush = Paint(Paint.ANTI_ALIAS_FLAG)
    brush.color = listOf(look.main(6), look.across(6), look.main(8), look.across(4), look.main(4))[tone]
    canvas.drawCircle(side / 2f, side / 2f, side / 2f, brush)
    val first = name.removePrefix("0x")
    if (first.isEmpty()) return made
    val letter = first.substring(0, first.offsetByCodePoints(0, 1)).uppercase(Locale.getDefault())
    brush.color = if (tone > 2) Look.WHITE else Look.BLACK
    brush.textAlign = Paint.Align.CENTER
    brush.textSize = side * 0.46f
    // The brand's own letters, and the text's where it has none.
    brush.typeface = resources.getFont(R.font.budlum)
    if (!brush.hasGlyph(letter)) brush.typeface = resources.getFont(R.font.bricolage)
    canvas.drawText(letter, side / 2f, side / 2f - (brush.ascent() + brush.descent()) / 2, brush)
    return made
}
