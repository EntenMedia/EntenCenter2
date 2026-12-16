package de.entencenter.app

import android.app.UiModeManager
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.BaseColumns
import androidx.core.content.ContextCompat
import androidx.tvprovider.media.tv.Channel
import androidx.tvprovider.media.tv.ChannelLogoUtils
import androidx.tvprovider.media.tv.PreviewProgram
import androidx.tvprovider.media.tv.TvContractCompat
import androidx.tvprovider.media.tv.WatchNextProgram
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/**
 * Kapselt die „Weiterschauen“-Synchronisation hinter einer schlanken Schnittstelle,
 * damit ein späterer Wechsel vom TvContractCompat.WatchNextPrograms-Provider auf
 * ein offizielles Google-TV-Engage-SDK (ab 2027) an einer einzigen Stelle erfolgt.
 */
interface TvContinueWatchingAdapter {
    fun syncDelta(items: JSONArray)
}

class TvContractWatchNextAdapter(
    private val context: Context
) : TvContinueWatchingAdapter {

    companion object {
        private const val PREFS_NAME = "entencenter_tv_home_store"
        private const val KEY_WATCH_NEXT_HASHES = "watch_next_item_hashes_v1"
        private const val MAX_ITEMS = 8
    }

    override fun syncDelta(items: JSONArray) {
        val resolver = context.contentResolver
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val savedHashes = readHashMap(prefs.getString(KEY_WATCH_NEXT_HASHES, null))
        val nextHashes = HashMap<String, String>()

        val existingIds = HashMap<String, Long>()
        val proj = arrayOf(
            BaseColumns._ID,
            TvContractCompat.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID
        )
        runCatching {
            resolver.query(
                TvContractCompat.WatchNextPrograms.CONTENT_URI,
                proj,
                null,
                null,
                null
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndex(BaseColumns._ID)
                val provIdx = cursor.getColumnIndex(
                    TvContractCompat.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID
                )
                while (cursor.moveToNext()) {
                    val rowId = if (idIdx >= 0) cursor.getLong(idIdx) else -1L
                    val provId = if (provIdx >= 0) cursor.getString(provIdx) else null
                    if (rowId > 0L && !provId.isNullOrBlank()) {
                        existingIds[provId] = rowId
                    }
                }
            }
        }

        val activeIds = HashSet<String>()
        val limit = minOf(items.length(), MAX_ITEMS)
        for (i in 0 until limit) {
            val item = items.optJSONObject(i) ?: continue
            val mediaId = item.optString("mediaId", "").trim()
            val title = item.optString("title", "").trim()
            if (mediaId.isEmpty() || title.isEmpty()) continue

            activeIds.add(mediaId)
            val kind = item.optString("kind", "movie")
            val subtitle = item.optString("subtitle", "").trim()
            val desc = item.optString("description", "").trim()
            val coverUrl = item.optString("coverUrl", "").trim()
            val watchedMin = item.optDouble("watchedMinutes", 0.0).coerceAtLeast(0.0)
            val totalMin = item.optDouble("totalDurationMinutes", 0.0).coerceAtLeast(1.0)
            val lastEng = item.optLong("lastEngagementMs", 0L).let {
                if (it > 0L) it else System.currentTimeMillis()
            }
            val season = if (item.has("season")) item.optInt("season", -1) else -1
            val episode = if (item.has("episode")) item.optInt("episode", -1) else -1

            val stablePayload = buildString {
                append(mediaId).append('|')
                append(title).append('|')
                append(subtitle).append('|')
                append(desc).append('|')
                append(coverUrl).append('|')
                append(kind).append('|')
                append((watchedMin * 10.0).toLong()).append('|')
                append((totalMin * 10.0).toLong()).append('|')
                append(season).append('|')
                append(episode)
            }
            val itemHash = sha256Hex(stablePayload)
            nextHashes[mediaId] = itemHash

            val existingRowId = existingIds[mediaId]
            // Echter Delta-Check: Unveränderte Einträge bleiben komplett unberührt
            if (existingRowId != null && savedHashes[mediaId] == itemHash) {
                continue
            }

            val programType = when (kind) {
                "series" -> TvContractCompat.PreviewPrograms.TYPE_TV_EPISODE
                "movie" -> TvContractCompat.PreviewPrograms.TYPE_MOVIE
                else -> TvContractCompat.PreviewPrograms.TYPE_CLIP
            }

            val intentUriBuilder = Uri.Builder()
                .scheme("entencenter")
                .authority("play")
                .appendQueryParameter("mediaId", mediaId)
            if (season > 0) {
                intentUriBuilder.appendQueryParameter("season", season.toString())
            }
            if (episode > 0) {
                intentUriBuilder.appendQueryParameter("episode", episode.toString())
            }

            val builder = WatchNextProgram.Builder()
                .setType(programType)
                .setWatchNextType(TvContractCompat.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE)
                .setLastEngagementTimeUtcMillis(lastEng)
                .setTitle(title)
                .setDescription(if (desc.isNotEmpty()) desc else subtitle)
                .setDurationMillis((totalMin * 60_000.0).toInt())
                .setLastPlaybackPositionMillis((watchedMin * 60_000.0).toInt())
                .setIntentUri(intentUriBuilder.build())
                .setInternalProviderId(mediaId)

            if (kind == "series") {
                if (season > 0) builder.setSeasonNumber(season)
                if (episode > 0) builder.setEpisodeNumber(episode)
                if (subtitle.isNotEmpty()) builder.setEpisodeTitle(subtitle)
            }
            val posterUri = resolveLauncherPosterUri(context, coverUrl)
            if (posterUri != null) {
                builder.setPosterArtUri(posterUri)
            }

            val values = builder.build().toContentValues()
            runCatching {
                if (existingRowId != null) {
                    resolver.update(
                        TvContractCompat.buildWatchNextProgramUri(existingRowId),
                        values,
                        null,
                        null
                    )
                } else {
                    resolver.insert(TvContractCompat.WatchNextPrograms.CONTENT_URI, values)
                }
            }
        }

        // Nicht mehr laufende Titel aus Weiterschauen entfernen
        for ((provId, rowId) in existingIds) {
            if (!activeIds.contains(provId)) {
                runCatching {
                    resolver.delete(
                        TvContractCompat.buildWatchNextProgramUri(rowId),
                        null,
                        null
                    )
                }
            }
        }

        prefs.edit()
            .putString(KEY_WATCH_NEXT_HASHES, writeHashMap(nextHashes))
            .apply()
    }
}

class GoogleTvHomeSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : Worker(appContext, params) {

    companion object {
        private const val PREFS_NAME = "entencenter_tv_home_store"
        private const val KEY_CHANNEL_HASHES = "channel_hashes_v1"
        private const val KEY_CHANNEL_IDS = "channel_ids_v1"
        private const val KEY_DECLINED_KEYS = "declined_channel_keys_v1"
        private const val KEY_DEFAULT_REQUESTED_KEY = "default_browsable_channel_key_v1"
        private const val KEY_LAST_SYNC_MS = "last_channels_sync_ms_v1"
        private const val KEY_SYNC_STATE = "last_channels_sync_state_v1"

        private const val FILE_WATCH_NEXT_PAYLOAD = "google_tv_watch_next_payload.json"
        private const val FILE_CHANNELS_PAYLOAD = "google_tv_channels_payload.json"

        private const val WORK_WATCH_NEXT = "entencenter_google_tv_watch_next"
        private const val WORK_CHANNELS = "entencenter_google_tv_channels"

        private const val KEY_OP = "sync_op"
        private const val OP_WATCH_NEXT = "watch_next"
        private const val OP_CHANNELS = "channels"

        private const val CHANNEL_PROV_PREFIX = "ec_ch_"
        private const val MAX_CHANNELS = 4
        private const val MAX_CARDS_PER_CHANNEL = 20

        fun isTvDevice(context: Context): Boolean {
            val uiMode = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
            val isTvMode = uiMode?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
            val hasLeanback = context.packageManager.hasSystemFeature("android.software.leanback")
            return isTvMode || hasLeanback
        }

        fun enqueueWatchNextSync(context: Context, payloadJson: String): Boolean {
            return runCatching {
                val file = File(context.filesDir, FILE_WATCH_NEXT_PAYLOAD)
                file.writeText(payloadJson, Charsets.UTF_8)
                val req = OneTimeWorkRequestBuilder<GoogleTvHomeSyncWorker>()
                    .setInputData(workDataOf(KEY_OP to OP_WATCH_NEXT))
                    .build()
                WorkManager.getInstance(context.applicationContext)
                    .enqueueUniqueWork(WORK_WATCH_NEXT, ExistingWorkPolicy.REPLACE, req)
                true
            }.getOrDefault(false)
        }

        fun enqueueHomeChannelsSync(context: Context, payloadJson: String): Boolean {
            return runCatching {
                val file = File(context.filesDir, FILE_CHANNELS_PAYLOAD)
                file.writeText(payloadJson, Charsets.UTF_8)
                val req = OneTimeWorkRequestBuilder<GoogleTvHomeSyncWorker>()
                    .setInputData(workDataOf(KEY_OP to OP_CHANNELS))
                    .build()
                WorkManager.getInstance(context.applicationContext)
                    .enqueueUniqueWork(WORK_CHANNELS, ExistingWorkPolicy.REPLACE, req)
                true
            }.getOrDefault(false)
        }

        fun getChannelIdForKey(context: Context, channelKey: String): Long? {
            val cleanKey = channelKey.trim()
            if (cleanKey.isEmpty()) return null
            val existing = queryExistingAppChannels(context)
            existing[cleanKey]?.let { return it.channelId }
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val savedIds = readLongMap(prefs.getString(KEY_CHANNEL_IDS, null))
            return savedIds[cleanKey]
        }

        fun markChannelDeclined(context: Context, channelKey: String) {
            val cleanKey = channelKey.trim()
            if (cleanKey.isEmpty()) return
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val set = readStringSet(prefs.getString(KEY_DECLINED_KEYS, null)).toMutableSet()
            set.add(cleanKey)
            prefs.edit().putString(KEY_DECLINED_KEYS, JSONArray(set.toList()).toString()).apply()
        }

        fun clearChannelDeclined(context: Context, channelKey: String) {
            val cleanKey = channelKey.trim()
            if (cleanKey.isEmpty()) return
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val set = readStringSet(prefs.getString(KEY_DECLINED_KEYS, null)).toMutableSet()
            if (set.remove(cleanKey)) {
                prefs.edit().putString(KEY_DECLINED_KEYS, JSONArray(set.toList()).toString()).apply()
            }
        }

        fun buildStatusJson(context: Context): String {
            val isTv = isTvDevice(context)
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val declined = readStringSet(prefs.getString(KEY_DECLINED_KEYS, null))
            val channels = queryExistingAppChannels(context)

            val browsableKeys = JSONArray()
            val pendingKeys = JSONArray()
            val declinedKeys = JSONArray()

            for ((key, info) in channels) {
                if (info.browsable) {
                    browsableKeys.put(key)
                } else {
                    pendingKeys.put(key)
                    if (declined.contains(key)) {
                        declinedKeys.put(key)
                    }
                }
            }

            return JSONObject().apply {
                put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isTv)
                put("isTv", isTv)
                put("browsableChannelKeys", browsableKeys)
                put("pendingApprovalKeys", pendingKeys)
                put("declinedChannelKeys", declinedKeys)
                put("syncState", prefs.getString(KEY_SYNC_STATE, "idle") ?: "idle")
                put("lastSyncedAtMs", prefs.getLong(KEY_LAST_SYNC_MS, 0L))
            }.toString()
        }

        private data class ExistingChannelInfo(
            val channelId: Long,
            val channelKey: String,
            val browsable: Boolean
        )

        private fun queryExistingAppChannels(context: Context): Map<String, ExistingChannelInfo> {
            val result = LinkedHashMap<String, ExistingChannelInfo>()
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return result
            val proj = arrayOf(
                BaseColumns._ID,
                TvContractCompat.Channels.COLUMN_INTERNAL_PROVIDER_ID,
                TvContractCompat.Channels.COLUMN_BROWSABLE
            )
            runCatching {
                context.contentResolver.query(
                    TvContractCompat.Channels.CONTENT_URI,
                    proj,
                    null,
                    null,
                    null
                )?.use { cursor ->
                    val idIdx = cursor.getColumnIndex(BaseColumns._ID)
                    val provIdx = cursor.getColumnIndex(
                        TvContractCompat.Channels.COLUMN_INTERNAL_PROVIDER_ID
                    )
                    val browsableIdx = cursor.getColumnIndex(
                        TvContractCompat.Channels.COLUMN_BROWSABLE
                    )
                    while (cursor.moveToNext()) {
                        val id = if (idIdx >= 0) cursor.getLong(idIdx) else -1L
                        val provId = if (provIdx >= 0) cursor.getString(provIdx) else null
                        val browsable = if (browsableIdx >= 0) cursor.getInt(browsableIdx) == 1 else false
                        if (id > 0L && !provId.isNullOrBlank() && provId.startsWith(CHANNEL_PROV_PREFIX)) {
                            val key = provId.removePrefix(CHANNEL_PROV_PREFIX).trim()
                            if (key.isNotEmpty()) {
                                result[key] = ExistingChannelInfo(id, key, browsable)
                            }
                        }
                    }
                }
            }
            return result
        }
    }

    override fun doWork(): Result {
        val op = inputData.getString(KEY_OP) ?: return Result.success()
        return when (op) {
            OP_WATCH_NEXT -> {
                val file = File(applicationContext.filesDir, FILE_WATCH_NEXT_PAYLOAD)
                if (!file.exists()) return Result.success()
                val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return Result.success()
                val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return Result.success()
                val items = obj.optJSONArray("items") ?: JSONArray()
                val adapter: TvContinueWatchingAdapter = TvContractWatchNextAdapter(applicationContext)
                adapter.syncDelta(items)
                Result.success()
            }

            OP_CHANNELS -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return Result.success()
                val file = File(applicationContext.filesDir, FILE_CHANNELS_PAYLOAD)
                if (!file.exists()) return Result.success()
                val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return Result.success()
                val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return Result.success()
                syncHomeChannels(obj)
                Result.success()
            }

            else -> Result.success()
        }
    }

    private fun syncHomeChannels(payload: JSONObject) {
        val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val nasReachable = payload.optBoolean("nasReachable", true)
        if (!nasReachable) {
            // Bei nicht erreichbarem NAS letzten gültigen Stand unverändert lassen
            prefs.edit().putString(KEY_SYNC_STATE, "offline_preserved").apply()
            return
        }

        val resolver = applicationContext.contentResolver
        val incomingChannels = payload.optJSONArray("channels") ?: JSONArray()
        val existingChannels = queryExistingAppChannels(applicationContext)
        val savedHashes = readHashMap(prefs.getString(KEY_CHANNEL_HASHES, null))
        val savedChannelIds = readLongMap(prefs.getString(KEY_CHANNEL_IDS, null))
        val declinedSet = readStringSet(prefs.getString(KEY_DECLINED_KEYS, null)).toMutableSet()
        var defaultRequestedKey = prefs.getString(KEY_DEFAULT_REQUESTED_KEY, "") ?: ""

        val nextHashes = HashMap<String, String>()
        val nextChannelIds = HashMap<String, Long>()
        val activeChannelKeys = LinkedHashSet<String>()

        val channelLimit = minOf(incomingChannels.length(), MAX_CHANNELS)
        for (idx in 0 until channelLimit) {
            val ch = incomingChannels.optJSONObject(idx) ?: continue
            val channelKey = ch.optString("channelKey", "").trim()
            val channelTitle = ch.optString("channelTitle", "").trim()
            if (channelKey.isEmpty() || channelTitle.isEmpty()) continue
            activeChannelKeys.add(channelKey)

            val cards = ch.optJSONArray("cards") ?: JSONArray()
            val hashInput = buildString {
                append(channelKey).append('|').append(channelTitle).append('|')
                val count = minOf(cards.length(), MAX_CARDS_PER_CHANNEL)
                for (cIdx in 0 until count) {
                    val card = cards.optJSONObject(cIdx) ?: continue
                    append(card.optString("mediaId", "")).append(':')
                    append(card.optString("title", "")).append(':')
                    append(card.optString("subtitle", "")).append(':')
                    append(card.optString("coverUrl", "")).append(':')
                    append(card.optInt("season", -1)).append(':')
                    append(card.optInt("episode", -1)).append(';')
                }
            }
            val channelHash = sha256Hex(hashInput)
            nextHashes[channelKey] = channelHash

            val existingInfo = existingChannels[channelKey]
            var channelId = existingInfo?.channelId ?: savedChannelIds[channelKey] ?: -1L
            val existingProgramsCount = if (channelId > 0L) countChannelPrograms(channelId) else 0

            val needsChannelRebuild =
                existingInfo == null ||
                    channelId <= 0L ||
                    savedHashes[channelKey] != channelHash ||
                    (cards.length() > 0 && existingProgramsCount == 0)

            if (needsChannelRebuild) {
                val appLinkUri = Uri.Builder()
                    .scheme("entencenter")
                    .authority("play")
                    .appendQueryParameter("channelKey", channelKey)
                    .build()

                val channelBuilder = Channel.Builder()
                    .setType(TvContractCompat.Channels.TYPE_PREVIEW)
                    .setDisplayName(channelTitle)
                    .setAppLinkIntentUri(appLinkUri)
                    .setInternalProviderId("$CHANNEL_PROV_PREFIX$channelKey")

                val channelValues = channelBuilder.build().toContentValues()
                if (channelId > 0L && existingInfo != null) {
                    runCatching {
                        resolver.update(
                            TvContractCompat.buildChannelUri(channelId),
                            channelValues,
                            null,
                            null
                        )
                    }
                } else {
                    val insertedUri = runCatching {
                        resolver.insert(TvContractCompat.Channels.CONTENT_URI, channelValues)
                    }.getOrNull()
                    if (insertedUri != null) {
                        channelId = runCatching { ContentUris.parseId(insertedUri) }.getOrDefault(-1L)
                    }
                }

                if (channelId > 0L) {
                    storeAppChannelLogo(applicationContext, channelId)
                    // Alte Karten dieses Kanals ersetzen
                    runCatching {
                        resolver.delete(
                            TvContractCompat.PreviewPrograms.CONTENT_URI,
                            "${TvContractCompat.PreviewPrograms.COLUMN_CHANNEL_ID} = ?",
                            arrayOf(channelId.toString())
                        )
                    }

                    val cardLimit = minOf(cards.length(), MAX_CARDS_PER_CHANNEL)
                    for (cIdx in 0 until cardLimit) {
                        val card = cards.optJSONObject(cIdx) ?: continue
                        val mediaId = card.optString("mediaId", "").trim()
                        val cardTitle = card.optString("title", "").trim()
                        if (mediaId.isEmpty() || cardTitle.isEmpty()) continue

                        val kind = card.optString("kind", "movie")
                        val subtitle = card.optString("subtitle", "").trim()
                        val desc = card.optString("description", "").trim()
                        val coverUrl = card.optString("coverUrl", "").trim()
                        val season = if (card.has("season")) card.optInt("season", -1) else -1
                        val episode = if (card.has("episode")) card.optInt("episode", -1) else -1

                        val programType = when (kind) {
                            "series" -> TvContractCompat.PreviewPrograms.TYPE_TV_SERIES
                            "music" -> TvContractCompat.PreviewPrograms.TYPE_TRACK
                            "movie" -> TvContractCompat.PreviewPrograms.TYPE_MOVIE
                            else -> TvContractCompat.PreviewPrograms.TYPE_CLIP
                        }

                        val aspectRatio = when (kind) {
                            "music" -> TvContractCompat.PreviewPrograms.ASPECT_RATIO_1_1
                            "video", "image" -> TvContractCompat.PreviewPrograms.ASPECT_RATIO_16_9
                            else -> TvContractCompat.PreviewPrograms.ASPECT_RATIO_2_3
                        }

                        val cardUriBuilder = Uri.Builder()
                            .scheme("entencenter")
                            .authority("play")
                            .appendQueryParameter("mediaId", mediaId)
                            .appendQueryParameter("channelKey", channelKey)
                        if (season > 0) {
                            cardUriBuilder.appendQueryParameter("season", season.toString())
                        }
                        if (episode > 0) {
                            cardUriBuilder.appendQueryParameter("episode", episode.toString())
                        }

                        val pBuilder = PreviewProgram.Builder()
                            .setChannelId(channelId)
                            .setType(programType)
                            .setTitle(cardTitle)
                            .setDescription(if (desc.isNotEmpty()) desc else subtitle)
                            .setPosterArtAspectRatio(aspectRatio)
                            .setIntentUri(cardUriBuilder.build())
                            .setInternalProviderId("${CHANNEL_PROV_PREFIX}${channelKey}_$mediaId")
                            .setWeight(cardLimit - cIdx)

                        if (kind == "series") {
                            if (season > 0) pBuilder.setSeasonNumber(season)
                            if (episode > 0) pBuilder.setEpisodeNumber(episode)
                            if (subtitle.isNotEmpty()) pBuilder.setEpisodeTitle(subtitle)
                        }

                        val posterUri = resolveLauncherPosterUri(applicationContext, coverUrl)
                        if (posterUri != null) {
                            pBuilder.setPosterArtUri(posterUri)
                        }

                        runCatching {
                            resolver.insert(
                                TvContractCompat.PreviewPrograms.CONTENT_URI,
                                pBuilder.build().toContentValues()
                            )
                        }
                    }
                }
            }

            if (channelId > 0L) {
                nextChannelIds[channelKey] = channelId
                // Erster Kanal ist der Standardkanal und wird automatisch als browsable angefragt
                if (idx == 0 && existingInfo?.browsable != true && defaultRequestedKey != channelKey) {
                    runCatching {
                        TvContractCompat.requestChannelBrowsable(applicationContext, channelId)
                    }
                    defaultRequestedKey = channelKey
                }
            }
        }

        // Nicht mehr ausgewählte / gesperrte Kanäle sauber wieder entfernen
        for ((existingKey, info) in existingChannels) {
            if (!activeChannelKeys.contains(existingKey)) {
                runCatching {
                    resolver.delete(
                        TvContractCompat.PreviewPrograms.CONTENT_URI,
                        "${TvContractCompat.PreviewPrograms.COLUMN_CHANNEL_ID} = ?",
                        arrayOf(info.channelId.toString())
                    )
                }
                runCatching {
                    resolver.delete(
                        TvContractCompat.buildChannelUri(info.channelId),
                        null,
                        null
                    )
                }
                declinedSet.remove(existingKey)
                if (defaultRequestedKey == existingKey) {
                    defaultRequestedKey = ""
                }
            }
        }

        prefs.edit()
            .putString(KEY_CHANNEL_HASHES, writeHashMap(nextHashes))
            .putString(KEY_CHANNEL_IDS, writeLongMap(nextChannelIds))
            .putString(KEY_DECLINED_KEYS, JSONArray(declinedSet.toList()).toString())
            .putString(KEY_DEFAULT_REQUESTED_KEY, defaultRequestedKey)
            .putString(KEY_SYNC_STATE, "synced")
            .putLong(KEY_LAST_SYNC_MS, System.currentTimeMillis())
            .apply()
    }

    private fun countChannelPrograms(channelId: Long): Int {
        if (channelId <= 0L) return 0
        return runCatching {
            applicationContext.contentResolver.query(
                TvContractCompat.PreviewPrograms.CONTENT_URI,
                arrayOf(BaseColumns._ID),
                "${TvContractCompat.PreviewPrograms.COLUMN_CHANNEL_ID} = ?",
                arrayOf(channelId.toString()),
                null
            )?.use { cursor ->
                cursor.count
            } ?: 0
        }.getOrDefault(0)
    }

    private fun storeAppChannelLogo(context: Context, channelId: Long) {
        runCatching {
            val drawable = ContextCompat.getDrawable(context, R.mipmap.ic_launcher) ?: return
            val w = drawable.intrinsicWidth.coerceAtLeast(80)
            val h = drawable.intrinsicHeight.coerceAtLeast(80)
            val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(bitmap)
                drawable.setBounds(0, 0, w, h)
                drawable.draw(canvas)
                ChannelLogoUtils.storeChannelLogo(context, channelId, bitmap)
            } finally {
                bitmap.recycle()
            }
        }
    }
}

private fun resolveLauncherPosterUri(context: Context, rawUrl: String): Uri? {
    val clean = rawUrl.trim()
    if (clean.startsWith("http://") || clean.startsWith("https://")) {
        // Interne WebView-Hostnames sind außerhalb der WebView nicht erreichbar -> App-Logo als Fallback
        if (!clean.contains("app.entencenter.local")) {
            return Uri.parse(clean)
        }
    }
    return Uri.parse("android.resource://${context.packageName}/${R.mipmap.ic_launcher}")
}

private val WORKER_HEX_CHARS = "0123456789abcdef".toCharArray()
private val workerSha256ThreadLocal = ThreadLocal.withInitial {
    MessageDigest.getInstance("SHA-256")
}

private fun sha256Hex(input: String): String {
    val md = workerSha256ThreadLocal.get() ?: MessageDigest.getInstance("SHA-256")
    md.reset()
    val digest = md.digest(input.toByteArray(Charsets.UTF_8))
    val out = CharArray(digest.size * 2)
    for (i in digest.indices) {
        val v = digest[i].toInt() and 0xFF
        out[i * 2] = WORKER_HEX_CHARS[v ushr 4]
        out[i * 2 + 1] = WORKER_HEX_CHARS[v and 0x0F]
    }
    return String(out)
}

private fun readHashMap(raw: String?): Map<String, String> {
    if (raw.isNullOrBlank()) return emptyMap()
    return runCatching {
        val obj = JSONObject(raw)
        val out = HashMap<String, String>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            out[k] = obj.optString(k, "")
        }
        out
    }.getOrDefault(emptyMap())
}

private fun writeHashMap(map: Map<String, String>): String {
    val obj = JSONObject()
    for ((k, v) in map) obj.put(k, v)
    return obj.toString()
}

private fun readLongMap(raw: String?): Map<String, Long> {
    if (raw.isNullOrBlank()) return emptyMap()
    return runCatching {
        val obj = JSONObject(raw)
        val out = HashMap<String, Long>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = obj.optLong(k, -1L)
            if (v > 0L) out[k] = v
        }
        out
    }.getOrDefault(emptyMap())
}

private fun writeLongMap(map: Map<String, Long>): String {
    val obj = JSONObject()
    for ((k, v) in map) obj.put(k, v)
    return obj.toString()
}

private fun readStringSet(raw: String?): Set<String> {
    if (raw.isNullOrBlank()) return emptySet()
    return runCatching {
        val arr = JSONArray(raw)
        val out = LinkedHashSet<String>()
        for (i in 0 until arr.length()) {
            val s = arr.optString(i, "").trim()
            if (s.isNotEmpty()) out.add(s)
        }
        out
    }.getOrDefault(emptySet())
}
