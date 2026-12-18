package com.jarvis.assistant

import android.app.SearchManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.provider.MediaStore
import android.util.Log
import java.net.URLEncoder

/** Opens apps, searches inside them and controls simple device features. */
class AppActions(private val context: Context) {

    private val pm: PackageManager = context.packageManager

    fun installedPackage(app: KnownApp): String? = app.packages.firstOrNull { pm.getLaunchIntentForPackage(it) != null }

    private fun start(intent: Intent): Boolean = try {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    } catch (e: ActivityNotFoundException) {
        false
    } catch (e: SecurityException) {
        Log.w(TAG, "start blocked", e); false
    }

    fun launchPackage(pkg: String): Boolean {
        val i = pm.getLaunchIntentForPackage(pkg) ?: return false
        i.addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return start(i)
    }

    /** Returns the app's display name if it was opened. */
    fun open(app: KnownApp): String? {
        if (app == KnownApp.CAMERA) return if (start(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA))) app.label else null
        if (app == KnownApp.SETTINGS) return if (start(Intent(android.provider.Settings.ACTION_SETTINGS))) app.label else null
        val pkg = installedPackage(app) ?: return null
        return if (launchPackage(pkg)) app.label else null
    }

    /** Finds an installed app whose name sounds like [name] and opens it. */
    fun openByName(name: String): String? {
        val known = KnownApp.find(name)
        if (known != null) open(known)?.let { return it }
        val wanted = norm(name)
        if (wanted.isEmpty()) return null
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = pm.queryIntentActivities(launcher, 0).map { it.loadLabel(pm).toString() to it.activityInfo.packageName }
        val best = apps.firstOrNull { norm(it.first) == wanted }
            ?: apps.firstOrNull { norm(it.first).startsWith(wanted) }
            ?: apps.firstOrNull { norm(it.first).contains(wanted) }
            ?: apps.firstOrNull { wanted.contains(norm(it.first)) && norm(it.first).length >= 3 }
            ?: return null
        return if (launchPackage(best.second)) best.first else null
    }

    private fun norm(s: String) = s.lowercase().replace(Regex("[\\s._\\-]"), "")

    /**
     * Searches [query] inside [app]. Uses the app's own search intent when it has
     * one, otherwise lets the accessibility service type into the app's search box,
     * and finally falls back to the web.
     */
    fun search(app: KnownApp, query: String): Boolean {
        val q = enc(query)
        return when (app) {
            KnownApp.YOUTUBE -> {
                val pkg = installedPackage(app)
                (pkg != null && start(Intent(Intent.ACTION_SEARCH).setPackage(pkg).putExtra(SearchManager.QUERY, query))) ||
                    (pkg != null && start(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=$q")).setPackage(pkg))) ||
                    start(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=$q")))
            }
            KnownApp.SPOTIFY -> start(Intent(Intent.ACTION_VIEW, Uri.parse("spotify:search:$q"))) ||
                start(Intent(Intent.ACTION_VIEW, Uri.parse("https://open.spotify.com/search/$q")))
            KnownApp.MAPS -> start(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=$q")))
            KnownApp.GOOGLE, KnownApp.CHROME -> webSearch(query)
            else -> {
                val pkg = installedPackage(app)
                val a11y = JarvisAccessibilityService.instance
                when {
                    pkg != null && a11y != null -> { a11y.searchInApp(pkg, query); true }
                    app == KnownApp.TIKTOK -> {
                        val url = Uri.parse("https://www.tiktok.com/search?q=$q")
                        (pkg != null && start(Intent(Intent.ACTION_VIEW, url).setPackage(pkg))) || start(Intent(Intent.ACTION_VIEW, url))
                    }
                    pkg != null -> launchPackage(pkg)
                    else -> webSearch("${app.label} $query")
                }
            }
        }
    }

    fun webSearch(query: String): Boolean =
        start(Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, query)) ||
            start(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=${enc(query)}")))

    fun flashlight(on: Boolean): Boolean = try {
        val cm = context.getSystemService(CameraManager::class.java)
        val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
        if (id != null) { cm.setTorchMode(id, on); true } else false
    } catch (e: Exception) { false }

    fun volume(up: Boolean) {
        val am = context.getSystemService(AudioManager::class.java)
        val dir = if (up) AudioManager.ADJUST_RAISE else AudioManager.ADJUST_LOWER
        repeat(2) { am.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI) }
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    companion object { private const val TAG = "JarvisActions" }
}
