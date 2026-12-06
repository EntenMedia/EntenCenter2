package de.entencenter.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import de.entencenter.app.MainActivity
import org.json.JSONArray
import org.json.JSONObject

data class WidgetMediaItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val kind: String,
    val progressPct: Int
)

data class WidgetPlayerState(
    val title: String,
    val subtitle: String,
    val mediaId: String,
    val isPlaying: Boolean,
    val positionSec: Double,
    val durationSec: Double,
    val kind: String
)

data class WidgetSnapshot(
    val continueWatching: List<WidgetMediaItem>,
    val movies: List<WidgetMediaItem>,
    val series: List<WidgetMediaItem>,
    val totalCount: Int
)

object EntenWidgetStore {
    private const val PREFS_NAME = "entencenter_widget_store"
    private const val KEY_SNAPSHOT_JSON = "widget_snapshot_v1"
    private const val KEY_PLAYER_JSON = "widget_player_v1"
    private const val KEY_CAT_MODE_PREFIX = "widget_cat_mode_"

    const val MODE_CONTINUE = "continue"
    const val MODE_MOVIES = "movies"
    const val MODE_SERIES = "series"

    private val ALLOWED_MODES = setOf(MODE_CONTINUE, MODE_MOVIES, MODE_SERIES)

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun saveSnapshot(context: Context, payloadJson: String): Boolean {
        val obj = try {
            JSONObject(payloadJson)
        } catch (_: Exception) {
            return false
        }
        val normalized = JSONObject()
            .put("continueWatching", sanitizeMediaArray(obj.optJSONArray("continueWatching")))
            .put("movies", sanitizeMediaArray(obj.optJSONArray("movies")))
            .put("series", sanitizeMediaArray(obj.optJSONArray("series")))
            .put("totalCount", obj.optInt("totalCount", 0).coerceAtLeast(0))

        prefs(context).edit().putString(KEY_SNAPSHOT_JSON, normalized.toString()).apply()
        EntenWidgetUpdater.updateAllLibraryWidgets(context.applicationContext)
        return true
    }

    fun loadSnapshot(context: Context): WidgetSnapshot {
        val raw = prefs(context).getString(KEY_SNAPSHOT_JSON, null) ?: return WidgetSnapshot(
            continueWatching = emptyList(),
            movies = emptyList(),
            series = emptyList(),
            totalCount = 0
        )
        return try {
            val obj = JSONObject(raw)
            WidgetSnapshot(
                continueWatching = parseMediaArray(obj.optJSONArray("continueWatching")),
                movies = parseMediaArray(obj.optJSONArray("movies")),
                series = parseMediaArray(obj.optJSONArray("series")),
                totalCount = obj.optInt("totalCount", 0).coerceAtLeast(0)
            )
        } catch (_: Exception) {
            WidgetSnapshot(emptyList(), emptyList(), emptyList(), 0)
        }
    }

    fun savePlayerState(context: Context, payloadJson: String) {
        val obj = try {
            JSONObject(payloadJson)
        } catch (_: Exception) {
            return
        }
        val prev = loadPlayerState(context)
        val title = obj.optString("title", "").trim().take(120).ifEmpty { "EntenCenter Player" }
        val subtitle = obj.optString("subtitle", "").trim().take(120)
        val mediaId = obj.optString("mediaId", "").trim().take(128).ifEmpty { prev.mediaId }
        val isPlaying = obj.optBoolean("isPlaying", false)
        val positionSec = obj.optDouble("positionSec", 0.0).coerceAtLeast(0.0)
        val durationSec = obj.optDouble("durationSec", 0.0).coerceAtLeast(0.0)
        val kind = obj.optString("kind", prev.kind).trim().take(24)

        val stored = JSONObject()
            .put("title", title)
            .put("subtitle", subtitle)
            .put("mediaId", mediaId)
            .put("isPlaying", isPlaying)
            .put("positionSec", positionSec)
            .put("durationSec", durationSec)
            .put("kind", kind)

        prefs(context).edit().putString(KEY_PLAYER_JSON, stored.toString()).apply()
        EntenWidgetUpdater.updatePlayerWidgets(context.applicationContext)
    }

    fun setOptimisticPlaying(context: Context, isPlaying: Boolean) {
        val prev = loadPlayerState(context)
        val stored = JSONObject()
            .put("title", prev.title)
            .put("subtitle", prev.subtitle)
            .put("mediaId", prev.mediaId)
            .put("isPlaying", isPlaying)
            .put("positionSec", prev.positionSec)
            .put("durationSec", prev.durationSec)
            .put("kind", prev.kind)
        prefs(context).edit().putString(KEY_PLAYER_JSON, stored.toString()).apply()
        EntenWidgetUpdater.updatePlayerWidgets(context.applicationContext)
    }

    fun loadPlayerState(context: Context): WidgetPlayerState {
        val raw = prefs(context).getString(KEY_PLAYER_JSON, null)
        if (raw.isNullOrBlank()) {
            return WidgetPlayerState(
                title = "EntenCenter Player",
                subtitle = "Bereit zur Wiedergabe",
                mediaId = "",
                isPlaying = false,
                positionSec = 0.0,
                durationSec = 0.0,
                kind = "movie"
            )
        }
        return try {
            val obj = JSONObject(raw)
            WidgetPlayerState(
                title = obj.optString("title", "EntenCenter Player").ifBlank { "EntenCenter Player" },
                subtitle = obj.optString("subtitle", ""),
                mediaId = obj.optString("mediaId", ""),
                isPlaying = obj.optBoolean("isPlaying", false),
                positionSec = obj.optDouble("positionSec", 0.0).coerceAtLeast(0.0),
                durationSec = obj.optDouble("durationSec", 0.0).coerceAtLeast(0.0),
                kind = obj.optString("kind", "movie")
            )
        } catch (_: Exception) {
            WidgetPlayerState("EntenCenter Player", "Bereit zur Wiedergabe", "", false, 0.0, 0.0, "movie")
        }
    }

    fun getCategoryMode(context: Context, appWidgetId: Int): String {
        val saved = prefs(context).getString("$KEY_CAT_MODE_PREFIX$appWidgetId", MODE_CONTINUE)
        return if (saved != null && saved in ALLOWED_MODES) saved else MODE_CONTINUE
    }

    fun setCategoryMode(context: Context, appWidgetId: Int, mode: String): String {
        val safeMode = if (mode in ALLOWED_MODES) mode else MODE_CONTINUE
        prefs(context).edit().putString("$KEY_CAT_MODE_PREFIX$appWidgetId", safeMode).apply()
        return safeMode
    }

    fun clearCategoryMode(context: Context, appWidgetId: Int) {
        prefs(context).edit().remove("$KEY_CAT_MODE_PREFIX$appWidgetId").apply()
    }

    fun formatKindLabel(kind: String): String = when (kind.lowercase()) {
        "series" -> "SERIE"
        "movie" -> "FILM"
        "music" -> "MUSIK"
        "video" -> "VIDEO"
        "image" -> "FOTO"
        else -> "MEDIEN"
    }

    fun buildOpenAppPendingIntent(context: Context, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_MAIN
            addCategory(Intent.CATEGORY_LAUNCHER)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun buildPlayMediaPendingIntent(
        context: Context,
        mediaId: String,
        requestCode: Int
    ): PendingIntent {
        val cleanId = mediaId.trim()
        if (cleanId.isEmpty()) {
            return buildOpenAppPendingIntent(context, requestCode)
        }
        val uri = Uri.parse("entencenter://play?mediaId=${Uri.encode(cleanId)}")
        val intent = Intent(Intent.ACTION_VIEW, uri, context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun sanitizeMediaArray(arr: JSONArray?): JSONArray {
        val out = JSONArray()
        if (arr == null) return out
        val limit = minOf(arr.length(), 8)
        for (i in 0 until limit) {
            val item = arr.optJSONObject(i) ?: continue
            val id = item.optString("id", "").trim().take(128)
            val title = item.optString("title", "").trim().take(120)
            if (id.isEmpty() || title.isEmpty()) continue
            out.put(
                JSONObject()
                    .put("id", id)
                    .put("title", title)
                    .put("subtitle", item.optString("subtitle", "").trim().take(120))
                    .put("kind", item.optString("kind", "movie").trim().take(24))
                    .put("progressPct", item.optInt("progressPct", 0).coerceIn(0, 100))
            )
        }
        return out
    }

    private fun parseMediaArray(arr: JSONArray?): List<WidgetMediaItem> {
        if (arr == null) return emptyList()
        val list = ArrayList<WidgetMediaItem>(arr.length())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val id = item.optString("id", "").trim()
            val title = item.optString("title", "").trim()
            if (id.isEmpty() || title.isEmpty()) continue
            list.add(
                WidgetMediaItem(
                    id = id,
                    title = title,
                    subtitle = item.optString("subtitle", ""),
                    kind = item.optString("kind", "movie"),
                    progressPct = item.optInt("progressPct", 0).coerceIn(0, 100)
                )
            )
        }
        return list
    }
}

object EntenWidgetUpdater {
    fun updateAllWidgets(context: Context) {
        updateAllLibraryWidgets(context)
        updatePlayerWidgets(context)
    }

    fun updateAllLibraryWidgets(context: Context) {
        val appContext = context.applicationContext
        val mgr = AppWidgetManager.getInstance(appContext)

        val smallIds = mgr.getAppWidgetIds(ComponentName(appContext, EntenSmallWidgetProvider::class.java))
        if (smallIds.isNotEmpty()) {
            for (id in smallIds) {
                EntenSmallWidgetProvider.updateAppWidget(appContext, mgr, id)
            }
        }

        val largeIds = mgr.getAppWidgetIds(ComponentName(appContext, EntenLargeWidgetProvider::class.java))
        if (largeIds.isNotEmpty()) {
            for (id in largeIds) {
                EntenLargeWidgetProvider.updateAppWidget(appContext, mgr, id)
            }
        }

        val catIds = mgr.getAppWidgetIds(ComponentName(appContext, EntenCategoryWidgetProvider::class.java))
        if (catIds.isNotEmpty()) {
            for (id in catIds) {
                EntenCategoryWidgetProvider.updateAppWidget(appContext, mgr, id)
            }
        }
    }

    fun updatePlayerWidgets(context: Context) {
        val appContext = context.applicationContext
        val mgr = AppWidgetManager.getInstance(appContext)
        val playerIds = mgr.getAppWidgetIds(ComponentName(appContext, EntenPlayerWidgetProvider::class.java))
        if (playerIds.isNotEmpty()) {
            for (id in playerIds) {
                EntenPlayerWidgetProvider.updateAppWidget(appContext, mgr, id)
            }
        }
    }
}
