package com.budlum.garden

import java.util.Locale

/**
 * To whom, as Turkish says it: "Kerem'e", "Defne'ye", "Umut'a". Nothing where
 * it cannot be known, as behind an address.
 */
internal fun toWhom(name: String): String? {
    val low = name.trim().lowercase(Locale.forLanguageTag("tr"))
    if (low.isEmpty() || !low.last().isLetter() || low.any { it.isDigit() }) return null
    val vowels = "ae\u0131io\u00f6u\u00fc"
    val sound = low.lastOrNull { it in vowels } ?: return null
    return name.trim() + "\u2019" + (if (low.last() in vowels) "y" else "") + (if (sound in "ei\u00f6\u00fc") "e" else "a")
}
