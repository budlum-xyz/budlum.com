package com.budlum.garden

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

private const val NS = "http://schemas.android.com/apk/res/android"

private fun xml(path: String): Element {
    val factory = DocumentBuilderFactory.newInstance()
    factory.isNamespaceAware = true
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true)
    return factory.newDocumentBuilder().parse(File(path)).documentElement
}

private fun Element.all(tag: String): List<Element> {
    val nodes = getElementsByTagName(tag)
    return (0 until nodes.length).map { nodes.item(it) as Element }
}

private fun Element.android(name: String): String = getAttributeNS(NS, name)

class ApkRulesTest {
    @Test
    fun garden_apk_has_one_control() {
        val layouts = File("src/main/res/layout").listFiles()!!.filter { it.extension == "xml" }
        assertEquals("one screen", 1, layouts.size)
        val root = xml(layouts.single().path)
        val garden = "com.budlum.garden.GardenSwitch"
        val controls = listOf(garden, "Switch", "Button", "EditText", "CheckBox", "RadioButton", "ImageButton", "SeekBar", "Spinner", "ToggleButton", "SwitchCompat")
        val found = controls.flatMap { root.all(it) } + root.all("*").filter { it.android("clickable") == "true" }
        assertEquals("the one control is the garden", listOf(garden), found.map { it.tagName })
        val switch = File("src/main/java/com/budlum/garden/GardenSwitch.kt").readText()
        assertTrue("and it is a switch", switch.contains("class GardenSwitch(context: Context, attributes: AttributeSet?) : Switch(context, attributes)"))
        val screen = File("src/main/java/com/budlum/garden/MainActivity.kt").readText()
        assertEquals("which nothing else on the screen is", 0, Regex("setOnClickListener|setOnTouchListener").findAll(screen + switch).count())
        // One activity is the app; one only answers the site's links and shows
        // nothing; one says what is asked, under Android's own confirmation
        // window, and has nothing to press either.
        val activities = xml("src/main/AndroidManifest.xml").all("activity")
        assertEquals(setOf(".MainActivity", ".PairActivity", ".AuthActivity"), activities.map { it.android("name") }.toSet())
        fun source(name: String) = File("src/main/java/com/budlum/garden/$name.kt").readText()
        assertFalse("PairActivity shows a screen", source("PairActivity").contains("setContentView"))
        assertFalse(Regex("setOnClickListener|setOnTouchListener|[^e]Button\\(").containsMatchIn(source("AuthActivity")))
    }

    @Test
    fun garden_apk_manifest_rules() {
        val manifest = xml("src/main/AndroidManifest.xml")
        val app = manifest.all("application").single()
        assertEquals("false", app.android("allowBackup"))
        assertEquals("false", app.android("usesCleartextTraffic"))
        val permissions = manifest.all("uses-permission").map { it.android("name") }
        assertFalse(permissions.contains("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"))
        assertTrue(permissions.contains("android.permission.FOREGROUND_SERVICE_SPECIAL_USE"))
        // Only the launcher and the pairing activity are exported.
        val exported = listOf("activity", "service", "receiver", "provider")
            .flatMap { manifest.all(it) }
            .filter { it.android("exported") == "true" }
            .map { it.android("name") }
        assertEquals(setOf(".MainActivity", ".PairActivity"), exported.toSet())
        val service = manifest.all("service").single()
        assertEquals("specialUse", service.android("foregroundServiceType"))
        // The site's two links name this package's own scheme only. The app's
        // browser-visibility query also contains HTTPS data, so inspect the
        // PairActivity filter rather than every data element in the manifest.
        val pair = manifest.all("activity").single { it.android("name") == ".PairActivity" }
        assertEquals(listOf("budlum-garden"), pair.all("data").map { it.android("scheme") }.filter { it.isNotEmpty() })
        assertEquals(setOf("pair", "yes"), pair.all("data").map { it.android("host") }.filter { it.isNotEmpty() }.toSet())
        // The secret goes to the user's own default browser, asked of Android
        // for any address and not for this site's, or to the chooser.
        val pairSource = File("src/main/java/com/budlum/garden/PairActivity.kt").readText()
        assertTrue(pairSource.contains("startActivity(Intent.createChooser(link, null))"))
        assertEquals(1, Regex("\\.setPackage\\(").findAll(pairSource).count())
        assertTrue(pairSource.contains("link.setPackage(browser)"))
        assertTrue(pairSource.contains("resolveActivity(anyAddress(), PackageManager.MATCH_DEFAULT_ONLY)"))
        assertFalse(pairSource.contains("resolveActivity(link"))
        // Cleartext only to loopback.
        val network = xml("src/main/res/xml/network_security_config.xml")
        assertEquals("false", network.all("base-config").single().getAttribute("cleartextTrafficPermitted"))
        assertEquals(listOf("127.0.0.1"), network.all("domain").map { it.textContent.trim() })
        // Build rules.
        val build = File("build.gradle.kts").readText()
        assertTrue(build.contains("applicationId = \"com.budlum.garden\""))
        assertTrue(build.contains("minSdk = 29"))
        assertTrue(build.contains("targetSdk = 36"))
        assertTrue(build.contains("ndkVersion = \"27.2.12479018\""))
        // The release carries a phone's library alone, compressed.
        val release = build.substringAfter("release {").substringBefore("debug {")
        assertTrue(release.contains("ndk { abiFilters += \"arm64-v8a\" }"))
        assertTrue(build.contains("useLegacyPackaging = true"))
        assertTrue(build.contains("JavaVersion.VERSION_17"))
        // No analytics, crash or ad kit.
        val banned = listOf("firebase", "crashlytics", "sentry", "bugsnag", "admob", "play-services-ads", "appsflyer", "mixpanel", "amplitude", "segment")
        banned.forEach { assertFalse(it, build.lowercase().contains(it)) }
    }

    /**
     * Android lets no app come to the front by itself, so the page's question
     * comes as a notification, and a tap on it leads to the confirmation. That
     * one stays while the system asks for the screen lock on a screen of its
     * own: with noHistory the answer would come back to nobody.
     */
    @Test
    fun garden_confirmation_begins_with_a_notification() {
        val confirm = xml("src/main/AndroidManifest.xml").all("activity").single { it.android("name") == ".AuthActivity" }
        assertEquals("false", confirm.android("exported"))
        assertEquals("", confirm.android("noHistory"))
        assertEquals("singleInstance", confirm.android("launchMode"))
        val host = File("src/main/java/com/budlum/garden/Garden.kt").readText().substringAfter("override fun authenticate(deed: Deed)").substringBefore("override fun")
        assertTrue(host.contains("NotificationManager.IMPORTANCE_HIGH"))
        assertTrue(host.contains(".setContentIntent(open)") && host.contains("AuthActivity.of(context)"))
        assertEquals("only a screen that is in front is followed by another", listOf("if (MainActivity.front) context.startActivity(AuthActivity.of(context))"), Regex(".*startActivity.*").findAll(host).map { it.value.trim() }.toList())
    }

    /** What the user reads is a word or two: the app explains nothing. */
    @Test
    fun garden_app_says_little() {
        for (folder in listOf("values", "values-tr")) {
            val words = xml("src/main/res/$folder/strings.xml").all("string")
            words.forEach { assertTrue("$folder: ${it.textContent}", it.textContent.length <= 28 && !it.textContent.contains(Regex("[.!?;]"))) }
        }
    }
}
