package de.entencenter.app.data

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import de.entencenter.app.BuildConfig
import de.entencenter.app.SecureVaultHelper
import de.entencenter.app.data.MediaGrouping.classifyMediaKind
import de.entencenter.app.data.MediaGrouping.cleanSeriesOrMovieName
import de.entencenter.app.data.MediaGrouping.defaultCoverKeyForKind
import de.entencenter.app.data.MediaGrouping.formatBytesCompact
import de.entencenter.app.data.MediaGrouping.groupAndNormalizeNasCatalog
import de.entencenter.app.data.MediaGrouping.normalizeTitleKey
import de.entencenter.app.model.*
import de.entencenter.app.network.LocalMediaProxyServer
import de.entencenter.app.network.NasTrustManager
import de.entencenter.app.network.NetworkToolsHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import kotlin.math.max
import kotlin.math.roundToInt

@Serializable
private data class UserFavoritesPrefs(
    val pinnedSeries: List<String> = emptyList(),
    val mutedSeries: List<String> = emptyList(),
    val pinnedFilms: List<String> = emptyList(),
    val mutedFilms: List<String> = emptyList()
)

class EntenCenterRepository(
    private val context: Context,
    private val networkTools: NetworkToolsHelper,
    private val localProxy: LocalMediaProxyServer,
    private val internetMedia: InternetMediaRepository
) {
    val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        encodeDefaults = true
    }

    private val vaultDir = File(context.filesDir, "entencenter_vault").apply { mkdirs() }
    private val uploadsDir = File(context.filesDir, "entencenter_uploads").apply { mkdirs() }

    private fun vaultFile(name: String) = File(vaultDir, name)

    private inline fun <reified T> readVaultJson(filename: String, defaultValue: T): T {
        val file = vaultFile(filename)
        if (!file.exists()) return defaultValue
        return try {
            val text = file.readText(Charsets.UTF_8)
            if (text.isBlank()) defaultValue else json.decodeFromString<T>(text)
        } catch (_: Exception) {
            defaultValue
        }
    }

    private inline fun <reified T> writeVaultJson(filename: String, value: T) {
        val target = vaultFile(filename)
        val tmp = File(vaultDir, ".$filename.tmp")
        tmp.writeText(json.encodeToString(value), Charsets.UTF_8)
        if (target.exists()) target.delete()
        tmp.renameTo(target)
    }

    private fun nowIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        return sdf.format(Date())
    }

    private fun todayIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("Europe/Berlin")
        }
        return sdf.format(Date())
    }

    // ==================== AUTH & USERS ====================

    private fun hashPassword(password: String, saltHex: String): String {
        val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val spec = PBEKeySpec(password.toCharArray(), saltHex.toByteArray(Charsets.UTF_8), 65_536, 256)
        val encoded = factory.generateSecret(spec).encoded
        return encoded.joinToString("") { "%02x".format(it) }
    }

    private fun randomSaltHex(): String {
        val bytes = ByteArray(16)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun getUsers(): List<NasUser> =
        readVaultJson<List<StoredUserRecord>>("users.json", emptyList()).map { it.user }

    fun hasAnyUsers(): Boolean = getUsers().isNotEmpty()

    fun getLastLoggedInUsername(): String? =
        context.getSharedPreferences("entencenter_session", Context.MODE_PRIVATE)
            .getString("active_username", null)

    fun setLastLoggedInUsername(username: String?) {
        context.getSharedPreferences("entencenter_session", Context.MODE_PRIVATE)
            .edit()
            .apply {
                if (username.isNullOrBlank()) remove("active_username")
                else putString("active_username", username)
            }
            .apply()
    }

    fun getOnboardingBuffer(): LocalOnboardingBuffer? {
        val raw = networkTools.getLocalOnboardingBuffer()
        if (raw.isBlank()) return null
        return runCatching { json.decodeFromString<LocalOnboardingBuffer>(raw) }.getOrNull()
    }

    fun saveOnboardingBuffer(buffer: LocalOnboardingBuffer): Boolean {
        return networkTools.setLocalOnboardingBuffer(json.encodeToString(buffer))
    }

    fun clearOnboardingBuffer() {
        networkTools.clearLocalOnboardingBuffer()
    }

    fun getSavedServerUrl(): String = networkTools.getSavedServerUrl()

    fun setSavedServerUrl(url: String) = networkTools.setSavedServerUrl(url)

    suspend fun registerUser(
        username: String,
        displayName: String,
        password: String,
        fskLimit: Int = 18,
        roleOverride: String? = null,
        nasConnection: NasConnectionConfig? = null,
        nasSecret: String? = null,
        serverUrl: String = ""
    ): Result<NasUser> = withContext(Dispatchers.IO) {
        val cleanUsername = username.trim().lowercase(Locale.ROOT)
        if (cleanUsername.length < 2) {
            return@withContext Result.failure(IllegalArgumentException("Benutzername muss mindestens 2 Zeichen lang sein."))
        }
        if (password.length < 4) {
            return@withContext Result.failure(IllegalArgumentException("Passwort muss mindestens 4 Zeichen lang sein."))
        }

        val records = readVaultJson<List<StoredUserRecord>>("users.json", emptyList()).toMutableList()
        if (records.any { it.user.username.equals(cleanUsername, ignoreCase = true) }) {
            return@withContext Result.failure(IllegalStateException("Benutzername „$cleanUsername“ existiert bereits."))
        }

        val isFirst = records.isEmpty()
        val effectiveRole = roleOverride ?: if (isFirst) "admin" else "family"
        val effectiveFsk = if (effectiveRole == "admin") 18 else fskLimit.coerceIn(0, 18)
        val colors = listOf("#FBBF24", "#38BDF8", "#34D399", "#FB7185", "#A78bfa")
        val salt = randomSaltHex()
        val hash = hashPassword(password, salt)

        val user = NasUser(
            id = "user-${cleanUsername}-${System.currentTimeMillis()}",
            username = cleanUsername,
            displayName = displayName.trim().ifBlank { username.trim() },
            role = effectiveRole,
            fskLimit = effectiveFsk,
            hasNasWriteAccess = isFirst || effectiveRole == "admin",
            createdAt = nowIso(),
            avatarColor = colors[records.size % colors.size]
        )
        records.add(StoredUserRecord(user = user, passwordHash = hash, passwordSalt = salt))
        writeVaultJson("users.json", records)

        if (nasConnection != null) {
            saveNasConnection(nasConnection, nasSecret)
        }
        if (serverUrl.isNotBlank()) {
            setSavedServerUrl(serverUrl)
        }

        if (isFirst) {
            val setupComplete = nasConnection != null && nasConnection.host.isNotBlank()
            saveOnboardingBuffer(
                LocalOnboardingBuffer(
                    mode = if (setupComplete) "storage_bridge_active" else "local_fallback",
                    userId = user.id,
                    username = user.username,
                    displayName = user.displayName,
                    fskLimit = user.fskLimit,
                    avatarColor = user.avatarColor,
                    serverUrl = serverUrl,
                    nasConnection = nasConnection,
                    setupCompleted = setupComplete,
                    setupCompletedAt = if (setupComplete) nowIso() else null,
                    createdAt = nowIso(),
                    updatedAt = nowIso()
                )
            )
        }
        setLastLoggedInUsername(user.username)
        Result.success(user)
    }

    suspend fun loginUser(username: String, password: String): Result<NasUser> = withContext(Dispatchers.IO) {
        val clean = username.trim().lowercase(Locale.ROOT)
        val records = readVaultJson<List<StoredUserRecord>>("users.json", emptyList())
        val found = records.firstOrNull { it.user.username.equals(clean, ignoreCase = true) }
            ?: return@withContext Result.failure(IllegalArgumentException("Benutzer „$clean“ nicht gefunden."))
        val expectedHash = hashPassword(password, found.passwordSalt)
        if (!MessageDigest.isEqual(expectedHash.toByteArray(), found.passwordHash.toByteArray())) {
            return@withContext Result.failure(IllegalArgumentException("Falsches Passwort."))
        }
        setLastLoggedInUsername(found.user.username)
        Result.success(found.user)
    }

    suspend fun updateUserProfile(
        userId: String,
        displayName: String,
        newPassword: String? = null,
        fskLimit: Int? = null,
        role: String? = null,
        hasNasWriteAccess: Boolean? = null
    ): Result<NasUser> = withContext(Dispatchers.IO) {
        val records = readVaultJson<List<StoredUserRecord>>("users.json", emptyList()).toMutableList()
        val idx = records.indexOfFirst { it.user.id == userId }
        if (idx < 0) return@withContext Result.failure(IllegalStateException("Benutzer nicht gefunden."))

        val existing = records[idx]
        var nextSalt = existing.passwordSalt
        var nextHash = existing.passwordHash
        if (!newPassword.isNullOrBlank()) {
            if (newPassword.length < 4) {
                return@withContext Result.failure(IllegalArgumentException("Passwort muss mindestens 4 Zeichen lang sein."))
            }
            nextSalt = randomSaltHex()
            nextHash = hashPassword(newPassword, nextSalt)
        }
        val nextUser = existing.user.copy(
            displayName = displayName.trim().ifBlank { existing.user.displayName },
            fskLimit = fskLimit ?: existing.user.fskLimit,
            role = role ?: existing.user.role,
            hasNasWriteAccess = hasNasWriteAccess ?: existing.user.hasNasWriteAccess
        )
        records[idx] = StoredUserRecord(nextUser, nextHash, nextSalt)
        writeVaultJson("users.json", records)
        Result.success(nextUser)
    }

    suspend fun deleteUser(userId: String): Result<Unit> = withContext(Dispatchers.IO) {
        val records = readVaultJson<List<StoredUserRecord>>("users.json", emptyList()).toMutableList()
        val target = records.firstOrNull { it.user.id == userId }
            ?: return@withContext Result.failure(IllegalStateException("Benutzer nicht gefunden."))
        if (target.user.role == "admin" && records.count { it.user.role == "admin" } <= 1) {
            return@withContext Result.failure(IllegalStateException("Der letzte Administrator kann nicht gelöscht werden."))
        }
        records.removeAll { it.user.id == userId }
        writeVaultJson("users.json", records)
        Result.success(Unit)
    }

    // ==================== CATALOG & SEED ====================

    suspend fun loadCatalog(): List<NasMediaItem> = withContext(Dispatchers.IO) {
        val file = vaultFile("catalog.json")
        val rawList: List<NasMediaItem> = if (file.exists()) {
            readVaultJson("catalog.json", emptyList())
        } else {
            val seedText = runCatching {
                context.assets.open("seed/catalog.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            }.getOrNull()
            val seeded = if (!seedText.isNullOrBlank()) {
                runCatching { json.decodeFromString<List<NasMediaItem>>(seedText) }.getOrDefault(emptyList())
            } else emptyList()
            val normalized = groupAndNormalizeNasCatalog(seeded)
            writeVaultJson("catalog.json", normalized)
            return@withContext normalized
        }
        val grouped = groupAndNormalizeNasCatalog(rawList)
        if (grouped.size != rawList.size) {
            writeVaultJson("catalog.json", grouped)
        }
        grouped
    }

    suspend fun saveCatalog(items: List<NasMediaItem>): List<NasMediaItem> = withContext(Dispatchers.IO) {
        val grouped = groupAndNormalizeNasCatalog(items)
        writeVaultJson("catalog.json", grouped)
        grouped
    }

    suspend fun updateCatalogItem(mediaId: String, updater: (NasMediaItem) -> NasMediaItem): List<NasMediaItem> {
        val current = loadCatalog()
        val next = current.map { if (it.id == mediaId) updater(it) else it }
        return saveCatalog(next)
    }

    suspend fun deleteCatalogItem(mediaId: String): List<NasMediaItem> {
        val current = loadCatalog()
        return saveCatalog(current.filterNot { it.id == mediaId })
    }

    suspend fun importLocalMediaUri(
        uri: Uri,
        titleOverride: String?,
        genre: String,
        fsk: Int,
        year: Int,
        synopsis: String,
        kindOverride: MediaKind?
    ): NasMediaItem = withContext(Dispatchers.IO) {
        var displayName = "medium_${System.currentTimeMillis()}"
        var byteSize = 0L
        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"

        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIdx >= 0) displayName = cursor.getString(nameIdx) ?: displayName
                if (sizeIdx >= 0) byteSize = cursor.getLong(sizeIdx)
            }
        }

        val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val destFile = File(uploadsDir, "${System.currentTimeMillis()}_$safeName")
        context.contentResolver.openInputStream(uri)?.use { input ->
            destFile.outputStream().use { output -> input.copyTo(output) }
        }
        if (byteSize <= 0L) byteSize = destFile.length()

        val inferredKind = kindOverride ?: classifyMediaKind(displayName, "/uploads")
        val cleanTitle = titleOverride?.trim()?.takeIf { it.isNotBlank() }
            ?: cleanSeriesOrMovieName(displayName).ifBlank { displayName }
        val newItem = NasMediaItem(
            id = "upload-${System.currentTimeMillis()}",
            title = cleanTitle,
            kind = inferredKind,
            genre = genre.ifBlank { if (inferredKind == MediaKind.SERIES) "Serie" else "Film" },
            year = year,
            coverKey = defaultCoverKeyForKind(inferredKind),
            synopsis = synopsis.ifBlank { "Über Android hochgeladene Mediendatei ($displayName)." },
            codec = mime,
            totalDurationMinutes = if (inferredKind == MediaKind.MUSIC) 4 else 45,
            addedAt = nowIso(),
            nasPath = "/uploads/$safeName",
            fsk = fsk,
            mediaUrl = Uri.fromFile(destFile).toString(),
            uploadedFileName = displayName,
            uploadedMimeType = mime,
            uploadedByteSize = byteSize,
            fileSize = formatBytesCompact(byteSize),
            manualKindLock = kindOverride != null
        )
        val catalog = loadCatalog()
        saveCatalog(listOf(newItem) + catalog)
        newItem
    }

    // ==================== WATCH HISTORY, STATS & COLLECTIONS ====================

    suspend fun recordWatchEvent(
        item: NasMediaItem,
        episode: NasSeriesEpisode?,
        watched: Boolean,
        options: MarkWatchedDateOptions,
        username: String
    ): List<NasMediaItem> = withContext(Dispatchers.IO) {
        val targetTimestamp: String? = when (options.dateMode) {
            WatchDateSelectionMode.NOW -> nowIso()
            WatchDateSelectionMode.RELEASE -> item.releaseDate?.take(10)?.let { "${it}T20:00:00Z" } ?: "${item.year}-01-01T20:00:00Z"
            WatchDateSelectionMode.CUSTOM -> options.watchedAt?.take(10)?.let { "${it}T20:00:00Z" } ?: nowIso()
            WatchDateSelectionMode.WITHOUT_DATE -> null
        }
        val withoutDate = options.dateMode == WatchDateSelectionMode.WITHOUT_DATE

        val updatedCatalog = updateCatalogItem(item.id) { cur ->
            if (episode != null && !cur.episodes.isNullOrEmpty()) {
                val nextEps = cur.episodes.map { ep ->
                    if (ep.season == episode.season && ep.episode == episode.episode) {
                        ep.copy(watched = watched)
                    } else ep
                }
                val watchedCount = nextEps.count { it.watched }
                val watchedMins = nextEps.filter { it.watched }.sumOf { max(1, it.durationMinutes) }
                cur.copy(
                    episodes = nextEps,
                    episodesWatchedCount = watchedCount,
                    watchedMinutes = max(cur.watchedMinutes, watchedMins),
                    lastWatchedAt = if (watched) targetTimestamp ?: cur.lastWatchedAt else cur.lastWatchedAt,
                    watchedWithoutDate = withoutDate
                )
            } else {
                val dur = max(1, cur.totalDurationMinutes)
                cur.copy(
                    watchedMinutes = if (watched) dur else 0,
                    episodesWatchedCount = if (cur.kind == MediaKind.SERIES) {
                        if (watched) (cur.totalEpisodes ?: 1) else 0
                    } else 0,
                    lastWatchedAt = if (watched) targetTimestamp else null,
                    watchedWithoutDate = if (watched) withoutDate else false
                )
            }
        }

        if (watched) {
            val history = readVaultJson<List<WatchHistoryEntry>>("history.json", emptyList()).toMutableList()
            val durMin = max(1, episode?.durationMinutes ?: item.totalDurationMinutes.takeIf { it > 0 } ?: 45)
            history.add(
                0,
                WatchHistoryEntry(
                    id = "hist-${item.id}-${System.currentTimeMillis()}",
                    mediaId = item.id,
                    title = if (episode != null) "${item.title} · S${episode.season}E${episode.episode}" else item.title,
                    mediaType = item.kind,
                    genre = item.genre,
                    year = item.year,
                    coverKey = item.coverKey,
                    coverUrl = item.customCoverUrl ?: item.coverUrl.takeIf { it.isNotBlank() },
                    watchedMinutes = durMin,
                    episodesWatched = if (episode != null) 1 else (item.totalEpisodes ?: 1),
                    timestamp = targetTimestamp,
                    watchedWithoutDate = withoutDate
                )
            )
            writeVaultJson("history.json", history.take(400))
        }
        updatedCatalog
    }

    suspend fun computeStatistics(catalog: List<NasMediaItem>): WatchStatistics = withContext(Dispatchers.IO) {
        val history = readVaultJson<List<WatchHistoryEntry>>("history.json", emptyList())

        // Combine logged history plus seed/item progress that might not yet be in history.json
        val loggedIds = history.map { it.mediaId }.toSet()
        val combinedHistory = history.toMutableList()
        catalog.filter { !loggedIds.contains(it.id) && (it.watchedMinutes > 0 || !it.lastWatchedAt.isNullOrBlank()) }
            .forEach { item ->
                combinedHistory.add(
                    WatchHistoryEntry(
                        id = "syn-${item.id}",
                        mediaId = item.id,
                        title = item.title,
                        mediaType = item.kind,
                        genre = item.genre,
                        year = item.year,
                        coverKey = item.coverKey,
                        coverUrl = item.customCoverUrl ?: item.coverUrl.takeIf { it.isNotBlank() },
                        watchedMinutes = max(1, item.watchedMinutes),
                        episodesWatched = max(if (item.kind == MediaKind.SERIES) 1 else 0, item.episodesWatchedCount),
                        timestamp = item.lastWatchedAt,
                        watchedWithoutDate = item.watchedWithoutDate == true
                    )
                )
            }

        val nowCal = Calendar.getInstance()
        val isoFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)

        var weekMin = 0.0
        var monthMin = 0.0
        var yearMin = 0.0

        val currentYear = nowCal.get(Calendar.YEAR)
        val currentMonth = nowCal.get(Calendar.MONTH)
        val sevenDaysAgo = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -6) }.timeInMillis

        val weeklyBuckets = LinkedHashMap<String, Pair<Double, Int>>()
        val dayLabelFmt = SimpleDateFormat("EE", Locale.GERMAN)
        val dayKeyFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val orderedDayKeys = (6 downTo 0).map { offset ->
            val c = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -offset) }
            dayKeyFmt.format(c.time) to dayLabelFmt.format(c.time).take(2)
        }
        orderedDayKeys.forEach { (k, _) -> weeklyBuckets[k] = 0.0 to 0 }

        val monthlyBuckets = LinkedHashMap<String, Double>()
        val monthFmt = SimpleDateFormat("MMM yy", Locale.GERMAN)
        val monthKeyFmt = SimpleDateFormat("yyyy-MM", Locale.US)
        val orderedMonths = (5 downTo 0).map { offset ->
            val c = Calendar.getInstance().apply { add(Calendar.MONTH, -offset) }
            monthKeyFmt.format(c.time) to monthFmt.format(c.time)
        }
        orderedMonths.forEach { (k, _) -> monthlyBuckets[k] = 0.0 }

        val yearlyBuckets = LinkedHashMap<String, Double>()

        for (entry in combinedHistory) {
            val mins = entry.watchedMinutes.toDouble()
            val ts = entry.timestamp?.take(10)
            if (ts != null) {
                val parsedDate = runCatching { isoFormat.parse(ts) }.getOrNull()
                if (parsedDate != null) {
                    val cal = Calendar.getInstance().apply { time = parsedDate }
                    if (cal.timeInMillis >= sevenDaysAgo) weekMin += mins
                    if (cal.get(Calendar.YEAR) == currentYear && cal.get(Calendar.MONTH) == currentMonth) monthMin += mins
                    if (cal.get(Calendar.YEAR) == currentYear) yearMin += mins

                    val dk = dayKeyFmt.format(parsedDate)
                    weeklyBuckets[dk]?.let { (h, eps) ->
                        weeklyBuckets[dk] = (h + mins / 60.0) to (eps + entry.episodesWatched)
                    }
                    val mk = monthKeyFmt.format(parsedDate)
                    monthlyBuckets[mk]?.let { h -> monthlyBuckets[mk] = h + mins / 60.0 }
                    val yk = cal.get(Calendar.YEAR).toString()
                    yearlyBuckets[yk] = (yearlyBuckets[yk] ?: 0.0) + mins / 60.0
                }
            } else {
                yearMin += mins
            }
        }

        val weeklyTrend = orderedDayKeys.map { (k, label) ->
            val (h, eps) = weeklyBuckets[k] ?: (0.0 to 0)
            WeeklyTrendEntry(label = label, hours = (h * 10.0).roundToInt() / 10.0, episodes = eps)
        }
        val monthlyTrend = orderedMonths.map { (k, label) ->
            val h = monthlyBuckets[k] ?: 0.0
            LabelHoursEntry(label = label, hours = (h * 10.0).roundToInt() / 10.0)
        }
        val yearlyTrend = yearlyBuckets.entries.sortedBy { it.key }.map { (yr, h) ->
            LabelHoursEntry(label = yr, hours = (h * 10.0).roundToInt() / 10.0)
        }.ifEmpty { listOf(LabelHoursEntry(currentYear.toString(), ((yearMin / 60.0) * 10.0).roundToInt() / 10.0)) }

        val genreTotals = LinkedHashMap<String, Double>()
        combinedHistory.forEach { entry ->
            val g = entry.genre.split("&", ",", "·").firstOrNull()?.trim().orEmpty().ifBlank { "Sonstiges" }
            genreTotals[g] = (genreTotals[g] ?: 0.0) + entry.watchedMinutes / 60.0
        }
        val totalGenreHours = genreTotals.values.sum().coerceAtLeast(0.1)
        val genreBreakdown = genreTotals.entries.sortedByDescending { it.value }.take(6).map { (g, h) ->
            GenreBreakdownEntry(
                genre = g,
                hours = (h * 10.0).roundToInt() / 10.0,
                percentage = ((h / totalGenreHours) * 100.0).roundToInt().coerceIn(1, 100)
            )
        }

        val completedCount = catalog.count {
            (it.totalDurationMinutes > 0 && it.watchedMinutes >= it.totalDurationMinutes - 2) ||
                ((it.totalEpisodes ?: 0) > 0 && it.episodesWatchedCount >= (it.totalEpisodes ?: 0))
        }
        val activeSeriesCount = catalog.count {
            it.kind == MediaKind.SERIES && it.episodesWatchedCount > 0 && it.episodesWatchedCount < (it.totalEpisodes ?: Int.MAX_VALUE)
        }

        WatchStatistics(
            totals = WatchStatisticsTotals(
                weekHours = ((weekMin / 60.0) * 10.0).roundToInt() / 10.0,
                monthHours = ((monthMin / 60.0) * 10.0).roundToInt() / 10.0,
                yearHours = ((yearMin / 60.0) * 10.0).roundToInt() / 10.0,
                completedTitles = completedCount,
                activeSeriesCount = activeSeriesCount
            ),
            weeklyTrend = weeklyTrend,
            monthlyTrend = monthlyTrend,
            yearlyTrend = yearlyTrend,
            genreBreakdown = genreBreakdown,
            historyItems = combinedHistory.sortedByDescending { it.timestamp ?: "" }
        )
    }

    suspend fun loadSavedCollections(): List<NasSavedCollection> = withContext(Dispatchers.IO) {
        readVaultJson("collections.json", emptyList())
    }

    suspend fun saveCollection(col: NasSavedCollection): List<NasSavedCollection> = withContext(Dispatchers.IO) {
        val current = loadSavedCollections().filterNot { it.id == col.id }
        val next = listOf(col) + current
        writeVaultJson("collections.json", next)
        next
    }

    suspend fun deleteCollection(collectionId: String): List<NasSavedCollection> = withContext(Dispatchers.IO) {
        val next = loadSavedCollections().filterNot { it.id == collectionId }
        writeVaultJson("collections.json", next)
        next
    }

    // ==================== CALENDAR, FILMSTARTS & NOTIFICATIONS ====================

    private fun readUserFavPrefs(): UserFavoritesPrefs =
        readVaultJson("favorites.json", UserFavoritesPrefs())

    private fun writeUserFavPrefs(prefs: UserFavoritesPrefs) =
        writeVaultJson("favorites.json", prefs)

    private fun loadSeedCalendarReleases(): List<CalendarRelease> {
        val seedText = runCatching {
            context.assets.open("seed/calendar.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrNull()
        val wrapper = if (!seedText.isNullOrBlank()) {
            runCatching { json.decodeFromString<CalendarSeedWrapper>(seedText) }.getOrNull()
        } else null
        return wrapper?.releases?.map { s ->
            CalendarRelease(
                id = s.id,
                tmdbId = s.tmdbId,
                seriesTitle = s.title,
                seasonNumber = s.season,
                episodeNumber = s.episode,
                episodeTitle = s.episodeTitle,
                releaseDate = s.releaseDate,
                provider = s.provider,
                genre = s.genre,
                isSeasonPremiere = s.isSeasonPremiere,
                coverKey = s.coverKey ?: "posterDarkMatter",
                coverUrl = s.coverUrl,
                synopsis = s.synopsis,
                cast = s.cast,
                fsk = s.fsk,
                seriesStatus = s.seriesStatus,
                seriesStatusDetail = s.seriesStatusDetail
            )
        }.orEmpty()
    }

    suspend fun loadSeriesCalendar(
        library: List<NasMediaItem>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> = withContext(Dispatchers.IO) {
        val cached = readVaultJson<List<CalendarRelease>>("calendar.json", emptyList())
        val v2Marker = File(context.filesDir, "calendar_seed_v2.done")
        val base = if (cached.isNotEmpty()) {
            if (!v2Marker.exists()) {
                val seedItems = loadSeedCalendarReleases()
                val existingIds = cached.map { it.id }.toHashSet()
                val missing = seedItems.filter { !existingIds.contains(it.id) }
                runCatching { v2Marker.writeText("1") }
                cached + missing
            } else {
                cached
            }
        } else {
            runCatching { v2Marker.writeText("1") }
            loadSeedCalendarReleases()
        }
        val favs = readUserFavPrefs()
        val (applied, alerts) = internetMedia.applySeriesPrefsAndAlerts(
            base, library, favs.pinnedSeries.toSet(), favs.mutedSeries.toSet(), mode
        )
        writeVaultJson("calendar.json", applied)
        val mergedAlerts = appendUniqueNotifications(alerts)
        applied to mergedAlerts
    }

    suspend fun refreshSeriesCalendarOnline(
        library: List<NasMediaItem>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> {
        val current = readVaultJson<List<CalendarRelease>>("calendar.json", emptyList())
        val favs = readUserFavPrefs()
        val (updated, alerts) = internetMedia.fetchLiveSeriesCalendar(
            library, current, favs.pinnedSeries.toSet(), favs.mutedSeries.toSet(), mode
        )
        writeVaultJson("calendar.json", updated)
        val mergedAlerts = appendUniqueNotifications(alerts)
        return updated to mergedAlerts
    }

    suspend fun toggleSeriesFavorite(
        seriesTitle: String,
        action: String, // "pin" | "mute" | "auto"
        library: List<NasMediaItem>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> {
        val key = normalizeTitleKey(seriesTitle)
        val prefs = readUserFavPrefs()
        val pinned = prefs.pinnedSeries.toMutableSet()
        val muted = prefs.mutedSeries.toMutableSet()
        when (action) {
            "pin" -> { muted.remove(key); pinned.add(key) }
            "mute" -> { pinned.remove(key); muted.add(key) }
            else -> { pinned.remove(key); muted.remove(key) }
        }
        writeUserFavPrefs(prefs.copy(pinnedSeries = pinned.toList(), mutedSeries = muted.toList()))
        return loadSeriesCalendar(library, mode)
    }

    suspend fun addManualSeriesRelease(
        release: CalendarRelease,
        pinFavorite: Boolean,
        library: List<NasMediaItem>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> {
        val current = readVaultJson<List<CalendarRelease>>("calendar.json", emptyList())
        writeVaultJson("calendar.json", listOf(release) + current)
        if (pinFavorite) {
            val key = normalizeTitleKey(release.seriesTitle)
            val prefs = readUserFavPrefs()
            val pinned = (prefs.pinnedSeries + key).distinct()
            val muted = prefs.mutedSeries.filterNot { it == key }
            writeUserFavPrefs(prefs.copy(pinnedSeries = pinned, mutedSeries = muted))
        }
        return loadSeriesCalendar(library, mode)
    }

    suspend fun deleteCalendarRelease(
        releaseId: String,
        library: List<NasMediaItem>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> {
        val current = readVaultJson<List<CalendarRelease>>("calendar.json", emptyList())
        writeVaultJson("calendar.json", current.filterNot { it.id == releaseId })
        return loadSeriesCalendar(library, mode)
    }

    suspend fun loadFilmstarts(
        library: List<NasMediaItem>,
        mode: FilmNotificationMode
    ): FilmStartsResponse = withContext(Dispatchers.IO) {
        val stored = readVaultJson<FilmStartsResponse?>("film_starts.json", null)
        val baseReleases = if (stored != null && stored.releases.isNotEmpty()) {
            stored.releases
        } else {
            val seedText = runCatching {
                context.assets.open("seed/film_starts.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            }.getOrNull()
            val wrapper = if (!seedText.isNullOrBlank()) {
                runCatching { json.decodeFromString<FilmStartsSeedWrapper>(seedText) }.getOrNull()
            } else null
            wrapper?.releases.orEmpty()
        }
        val favs = readUserFavPrefs()
        val (applied, alerts) = internetMedia.applyFilmPrefsAndAlerts(
            baseReleases, library, favs.pinnedFilms.toSet(), favs.mutedFilms.toSet(), mode
        )
        val mergedAlerts = appendUniqueNotifications(alerts)
        val resp = (stored ?: FilmStartsResponse()).copy(
            releases = applied,
            alerts = mergedAlerts
        )
        writeVaultJson("film_starts.json", resp)
        resp
    }

    suspend fun refreshFilmstartsOnline(
        library: List<NasMediaItem>,
        mode: FilmNotificationMode
    ): FilmStartsResponse {
        val favs = readUserFavPrefs()
        val live = internetMedia.fetchLiveFilmstarts(
            library, favs.pinnedFilms.toSet(), favs.mutedFilms.toSet(), mode
        )
        if (live.releases.isEmpty()) {
            return loadFilmstarts(library, mode).copy(fetchWarning = live.fetchWarning)
        }
        val mergedAlerts = appendUniqueNotifications(live.alerts)
        val result = live.copy(alerts = mergedAlerts)
        writeVaultJson("film_starts.json", result)
        return result
    }

    suspend fun toggleFilmFavorite(
        title: String,
        action: String, // "pin" | "unpin" | "mute"
        library: List<NasMediaItem>,
        mode: FilmNotificationMode
    ): FilmStartsResponse {
        val key = normalizeTitleKey(title)
        val prefs = readUserFavPrefs()
        val pinned = prefs.pinnedFilms.toMutableSet()
        val muted = prefs.mutedFilms.toMutableSet()
        when (action) {
            "pin" -> { muted.remove(key); pinned.add(key) }
            "unpin" -> { pinned.remove(key) }
            "mute" -> { pinned.remove(key); muted.add(key) }
        }
        writeUserFavPrefs(prefs.copy(pinnedFilms = pinned.toList(), mutedFilms = muted.toList()))
        return loadFilmstarts(library, mode)
    }

    suspend fun loadNotifications(): List<NasNotification> = withContext(Dispatchers.IO) {
        readVaultJson("notifications.json", emptyList())
    }

    suspend fun appendUniqueNotifications(incoming: List<NasNotification>): List<NasNotification> = withContext(Dispatchers.IO) {
        val existing = readVaultJson<List<NasNotification>>("notifications.json", emptyList())
        if (incoming.isEmpty()) return@withContext existing
        val existingIds = existing.map { it.id }.toSet()
        val fresh = incoming.filterNot { existingIds.contains(it.id) }
        if (fresh.isEmpty()) return@withContext existing
        val merged = (fresh + existing).take(150)
        writeVaultJson("notifications.json", merged)
        merged
    }

    suspend fun markNotificationsRead(id: String? = null): List<NasNotification> = withContext(Dispatchers.IO) {
        val current = loadNotifications()
        val next = current.map { if (id == null || it.id == id) it.copy(read = true) else it }
        writeVaultJson("notifications.json", next)
        next
    }

    suspend fun deleteNotificationIds(ids: Set<String>? = null): List<NasNotification> = withContext(Dispatchers.IO) {
        val next = if (ids == null) emptyList() else loadNotifications().filterNot { ids.contains(it.id) }
        writeVaultJson("notifications.json", next)
        next
    }

    suspend fun sendAdminBroadcast(
        title: String,
        message: String,
        messageType: AdminNotificationMessageType,
        senderName: String
    ): List<NasNotification> {
        val n = NasNotification(
            id = "admin-bc-${System.currentTimeMillis()}",
            seriesTitle = title.trim(),
            info = message.trim(),
            provider = messageType.providerLabel,
            releaseDate = todayIso(),
            releaseId = "broadcast",
            createdAt = nowIso(),
            read = false,
            triggerType = "admin_broadcast",
            messageType = messageType,
            senderLabel = senderName
        )
        return appendUniqueNotifications(listOf(n))
    }

    // ==================== PREFERENCES & AVATAR ====================

    suspend fun loadPreferences(): UserPreferences = withContext(Dispatchers.IO) {
        readVaultJson("preferences.json", UserPreferences())
    }

    suspend fun savePreferences(prefs: UserPreferences) = withContext(Dispatchers.IO) {
        writeVaultJson("preferences.json", prefs)
    }

    fun getAssistantAvatarUri(): String? =
        context.getSharedPreferences("entencenter_session", Context.MODE_PRIVATE)
            .getString("assistant_avatar_uri", null)

    fun saveAssistantAvatarFromUri(uri: Uri): String? {
        return try {
            val dest = File(uploadsDir, "assistant_avatar_custom.jpg")
            context.contentResolver.openInputStream(uri)?.use { input ->
                dest.outputStream().use { output -> input.copyTo(output) }
            }
            val fileUri = Uri.fromFile(dest).toString()
            context.getSharedPreferences("entencenter_session", Context.MODE_PRIVATE)
                .edit().putString("assistant_avatar_uri", fileUri).apply()
            fileUri
        } catch (_: Exception) {
            null
        }
    }

    fun resetAssistantAvatar() {
        context.getSharedPreferences("entencenter_session", Context.MODE_PRIVATE)
            .edit().remove("assistant_avatar_uri").apply()
    }

    // ==================== NAS CONNECTION, PROXY STREAMING & NETWORK TOOLS ====================

    fun getNasConnection(): NasConnectionConfig =
        readVaultJson("nas_connections.json", NasConnectionConfig())

    fun saveNasConnection(config: NasConnectionConfig, secret: String? = null) {
        if (!secret.isNullOrBlank()) {
            val encrypted = SecureVaultHelper.encryptString(secret)
            context.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putString("nas_secret_enc", encrypted).apply()
        }
        val effective = config.copy(
            hasSecret = !secret.isNullOrBlank() || config.hasSecret || getDecryptedNasSecret().isNotBlank(),
            updatedAt = nowIso()
        )
        writeVaultJson("nas_connections.json", effective)
    }

    fun getDecryptedNasSecret(): String {
        val enc = context.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .getString("nas_secret_enc", "").orEmpty()
        return SecureVaultHelper.decryptString(enc)
    }

    suspend fun resolvePlayableStreamUrl(item: NasMediaItem, episode: NasSeriesEpisode?): String = withContext(Dispatchers.IO) {
        val explicitUrl = item.mediaUrl?.trim().orEmpty()
        if (explicitUrl.startsWith("http://") || explicitUrl.startsWith("https://") ||
            explicitUrl.startsWith("file://") || explicitUrl.startsWith("content://")
        ) {
            return@withContext explicitUrl
        }
        val targetPath = episode?.nasPath?.takeIf { it.isNotBlank() } ?: item.nasPath
        val conn = getNasConnection()
        val secret = getDecryptedNasSecret()
        if (conn.host.isNotBlank() && targetPath.isNotBlank()) {
            val req = JSONObject()
                .put("protocol", conn.protocol.wire)
                .put("host", conn.host)
                .put("port", conn.port.toIntOrNull() ?: conn.protocol.defaultPort.toIntOrNull() ?: 445)
                .put("useTls", conn.useTls)
                .put("username", conn.username)
                .put("password", secret)
                .put("shareOrPath", conn.shareOrPath)
                .put("targetPath", targetPath)
                .put("mimeType", LocalMediaProxyServer.inferStreamMimeType(targetPath))
            val resRaw = localProxy.registerLocalNasStreamSource(req.toString())
            val resObj = runCatching { JSONObject(resRaw) }.getOrNull()
            if (resObj?.optBoolean("ok") == true) {
                val url = resObj.optString("url").ifBlank { resObj.optString("streamUrl") }
                if (url.isNotBlank()) return@withContext url
            }
        }
        ""
    }

    suspend fun resolveCastableStreamUrl(
        item: NasMediaItem,
        episode: NasSeriesEpisode?,
        castTargetHost: String,
        fallbackStreamUrl: String = ""
    ): String = withContext(Dispatchers.IO) {
        val base = fallbackStreamUrl.ifBlank { resolvePlayableStreamUrl(item, episode) }.trim()
        if (base.isBlank()) return@withContext ""
        val httpUrl = if (base.startsWith("file://", true) || base.startsWith("content://", true)) {
            localProxy.registerLocalUriStreamSource(base, item.uploadedMimeType) ?: ""
        } else {
            base
        }
        if (httpUrl.isBlank()) "" else localProxy.rewriteLoopbackUrlForLan(httpUrl, castTargetHost)
    }

    fun toHttpStreamUrlIfLocalFile(url: String, mimeType: String?): String {
        if (url.startsWith("file://", true) || url.startsWith("content://", true)) {
            return localProxy.registerLocalUriStreamSource(url, mimeType) ?: url
        }
        return url
    }

    fun rewriteUrlForLanCast(rawUrl: String, castTargetHost: String?): String =
        localProxy.rewriteLoopbackUrlForLan(rawUrl, castTargetHost.orEmpty())

    suspend fun testFritzLogin(host: String, port: Int, useTls: Boolean, username: String, password: String): JSONObject =
        withContext(Dispatchers.IO) {
            val req = JSONObject()
                .put("host", host)
                .put("port", port)
                .put("useTls", useTls)
                .put("username", username)
                .put("password", password)
            JSONObject(networkTools.fritzBoxChallengeLogin(req.toString()))
        }

    suspend fun probeUniversalNas(config: NasConnectionConfig, secret: String): JSONObject =
        withContext(Dispatchers.IO) {
            val req = JSONObject()
                .put("protocol", config.protocol.wire)
                .put("host", config.host)
                .put("port", config.port.toIntOrNull() ?: 445)
                .put("useTls", config.useTls)
                .put("username", config.username)
                .put("password", secret)
                .put("shareOrPath", config.shareOrPath)
            JSONObject(networkTools.probeUniversalNas(req.toString()))
        }

    suspend fun discoverLocalNasDevices(): List<DiscoveredNasDevice> = withContext(Dispatchers.IO) {
        val arr = networkTools.performNativeNetworkDiscovery()
        (0 until arr.length()).mapNotNull { i ->
            val d = arr.optJSONObject(i) ?: return@mapNotNull null
            val srvArr = d.optJSONArray("services") ?: JSONArray()
            val services = (0 until srvArr.length()).mapNotNull { j ->
                val s = srvArr.optJSONObject(j) ?: return@mapNotNull null
                DiscoveredNasService(
                    protocol = s.optString("protocol", "smb"),
                    serviceType = s.optString("serviceType"),
                    port = s.optString("port", "445"),
                    label = s.optString("label")
                )
            }
            val methodsArr = d.optJSONArray("discoveryMethods") ?: JSONArray()
            val methods = (0 until methodsArr.length()).map { methodsArr.optString(it) }
            DiscoveredNasDevice(
                id = d.optString("id", "dev-$i"),
                name = d.optString("name", d.optString("ip")),
                hostname = d.optString("hostname"),
                ip = d.optString("ip"),
                port = d.optString("port", "445"),
                baseUrl = d.optString("baseUrl").takeIf { it.isNotBlank() },
                isEntenCenterServer = d.optBoolean("isEntenCenterServer", false),
                vendor = d.optString("vendor", "Standard NAS"),
                suggestedProtocol = NasProtocolId.fromWire(d.optString("suggestedProtocol")),
                suggestedShareOrPath = d.optString("suggestedShareOrPath", "/Medien"),
                services = services,
                discoveryMethods = methods,
                sameSubnet = d.optBoolean("sameSubnet", true)
            )
        }
    }

    suspend fun runServerDiagnosis(url: String): JSONObject = withContext(Dispatchers.IO) {
        JSONObject(networkTools.performServerDiagnosis(url))
    }

    suspend fun runDeepDiagnostics(targetUrl: String): JSONObject = withContext(Dispatchers.IO) {
        val req = JSONObject().put("targetUrl", targetUrl)
        JSONObject(networkTools.performDeepNetworkDiagnostics(req.toString()))
    }

    suspend fun runAlternativePortScan(targetUrl: String): JSONObject = withContext(Dispatchers.IO) {
        val req = JSONObject()
            .put("targetUrl", targetUrl)
            .put("preferredAlternativePort", networkTools.getPreferredAlternativePort())
        JSONObject(networkTools.performAlternativePortScan(req.toString()))
    }

    suspend fun wakeNasDevice(mac: String, host: String): JSONObject = withContext(Dispatchers.IO) {
        val req = JSONObject().put("macAddress", mac).put("host", host)
        JSONObject(networkTools.wakeNasDevice(req.toString()))
    }

    suspend fun browseNasFolders(path: String): NasBrowseResult = withContext(Dispatchers.IO) {
        val conn = getNasConnection()
        val req = JSONObject()
            .put("protocol", conn.protocol.wire)
            .put("host", conn.host)
            .put("port", conn.port.toIntOrNull() ?: 445)
            .put("useTls", conn.useTls)
            .put("username", conn.username)
            .put("password", getDecryptedNasSecret())
            .put("shareOrPath", conn.shareOrPath)
            .put("path", path)
        val obj = runCatching { JSONObject(networkTools.performGenericNasBrowse(req.toString())) }
            .getOrNull() ?: return@withContext NasBrowseResult(ok = false, error = "Ungültige NAS-Antwort")
        val arr = obj.optJSONArray("entries") ?: JSONArray()
        val entries = (0 until arr.length()).mapNotNull { i ->
            val e = arr.optJSONObject(i) ?: return@mapNotNull null
            NasBrowseEntry(
                name = e.optString("name"),
                path = e.optString("path"),
                type = e.optString("type", "directory"),
                sizeBytes = e.optLong("sizeBytes", 0L),
                modifiedAt = e.optString("modifiedAt").takeIf { it.isNotBlank() },
                writable = e.optBoolean("writable", false),
                recommended = e.optBoolean("recommended", false)
            )
        }
        NasBrowseResult(
            ok = obj.optBoolean("ok", true),
            currentPath = obj.optString("currentPath", path),
            entries = entries,
            recommendedBackendPath = obj.optString("recommendedBackendPath", "/EntenCenter"),
            source = obj.optString("source", "nas_template"),
            writable = obj.optBoolean("writable", false),
            warning = obj.optString("warning").takeIf { it.isNotBlank() },
            error = obj.optString("error").takeIf { it.isNotBlank() }
        )
    }

    suspend fun scanNasMediaAndMergeCatalog(selectedFolders: List<String>? = null): Triple<List<NasMediaItem>, Int, String?> = withContext(Dispatchers.IO) {
        val conn = getNasConnection()
        val savedScanCfg = getScanFolderSettings()
        val effectiveFolders = when {
            !selectedFolders.isNullOrEmpty() -> selectedFolders
            savedScanCfg.scanMode == "selected" && savedScanCfg.selectedFolders.isNotEmpty() -> savedScanCfg.selectedFolders
            else -> null
        }
        val req = JSONObject()
            .put("protocol", conn.protocol.wire)
            .put("host", conn.host)
            .put("port", conn.port.toIntOrNull() ?: 445)
            .put("useTls", conn.useTls)
            .put("username", conn.username)
            .put("password", getDecryptedNasSecret())
            .put("shareOrPath", conn.shareOrPath)
        if (!effectiveFolders.isNullOrEmpty()) {
            req.put("scanMode", "selected")
            req.put("folders", JSONArray(effectiveFolders))
        } else {
            req.put("scanMode", "all")
        }
        val raw = networkTools.performGenericNasScanMediaFolders(req.toString())
        val obj = runCatching { JSONObject(raw) }.getOrNull()
        val scanOk = obj?.optBoolean("ok", false) == true
        val filesArr = obj?.optJSONArray("files") ?: JSONArray()
        val current = loadCatalog()
        if (!scanOk && filesArr.length() == 0) {
            val err = obj?.optString("error")?.takeIf { it.isNotBlank() }
                ?: "NAS-Scan fehlgeschlagen (${conn.host}). Bitte NAS-Verbindung im Admin-Bereich prüfen."
            return@withContext Triple(current, 0, err)
        }
        val existingPaths = current.map { it.nasPath.lowercase(Locale.ROOT) }.toMutableSet()
        val addedItems = mutableListOf<NasMediaItem>()

        for (i in 0 until filesArr.length()) {
            val f = filesArr.optJSONObject(i) ?: continue
            val path = f.optString("path").trim()
            val name = f.optString("name").trim()
            if (path.isEmpty() || existingPaths.contains(path.lowercase(Locale.ROOT))) continue
            existingPaths.add(path.lowercase(Locale.ROOT))
            val dirPath = f.optString("dirPath")
            val kind = classifyMediaKind(name, dirPath)
            val sizeBytes = f.optLong("sizeBytes", 0L)
            addedItems.add(
                NasMediaItem(
                    id = "nas-scan-${System.currentTimeMillis()}-$i",
                    title = cleanSeriesOrMovieName(name).ifBlank { name },
                    kind = kind,
                    genre = when (kind) {
                        MediaKind.SERIES -> "Serie"
                        MediaKind.MOVIE -> "Film"
                        MediaKind.MUSIC -> "Musik"
                        MediaKind.IMAGE -> "Bild"
                        MediaKind.VIDEO -> "Video"
                        MediaKind.OTHER -> "Sonstiges"
                    },
                    year = 2025,
                    coverKey = defaultCoverKeyForKind(kind),
                    synopsis = "Beim Live-NAS-Ordnerscan entdeckt ($path).",
                    addedAt = nowIso(),
                    nasPath = path,
                    uploadedFileName = name,
                    uploadedByteSize = sizeBytes,
                    fileSize = formatBytesCompact(sizeBytes)
                )
            )
        }
        if (addedItems.isEmpty()) return@withContext Triple(current, 0, null)

        val merged = saveCatalog(addedItems + current)
        val groups = addedItems.groupBy { it.kind }.map { (kind, list) ->
            NasAddedCategoryGroup(
                category = when (kind) {
                    MediaKind.MOVIE -> "Filme"
                    MediaKind.SERIES -> "Serien"
                    MediaKind.MUSIC -> "Musik"
                    MediaKind.IMAGE -> "Bilder"
                    MediaKind.VIDEO -> "Videos"
                    MediaKind.OTHER -> "Sonstiges"
                },
                kind = kind,
                titles = list.map { it.title }.take(8)
            )
        }
        appendUniqueNotifications(
            listOf(
                NasNotification(
                    id = "duck-nas-added-${System.currentTimeMillis()}",
                    seriesTitle = "${addedItems.size} neue Medien vom NAS importiert",
                    info = "Die Gummi-Ente hat beim NAS-Scan neue Dateien in die EntenTheke aufgenommen.",
                    provider = "EntenCenter NAS",
                    releaseDate = todayIso(),
                    releaseId = "nas-scan",
                    createdAt = nowIso(),
                    read = false,
                    triggerType = "duck_nas_added",
                    categoryItems = groups,
                    totalAddedCount = addedItems.size
                )
            )
        )
        Triple(merged, addedItems.size, null)
    }

    fun getNasPathSettings(): AdminNasPathSettings =
        readVaultJson("nas_paths.json", AdminNasPathSettings())

    fun saveNasPathSettings(settings: AdminNasPathSettings, updatedBy: String) {
        writeVaultJson("nas_paths.json", settings.copy(updatedAt = nowIso(), updatedBy = updatedBy))
    }

    fun getScanFolderSettings(): NasScanFolderSettings =
        readVaultJson("scan_folders.json", NasScanFolderSettings())

    fun saveScanFolderSettings(settings: NasScanFolderSettings, updatedBy: String) {
        writeVaultJson("scan_folders.json", settings.copy(updatedAt = nowIso(), updatedBy = updatedBy))
    }

    fun getAdminNetworkConfig(): AdminNetworkConfig =
        readVaultJson(
            "admin_network.json",
            AdminNetworkConfig(
                allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(context)
            )
        )

    fun saveAdminNetworkConfig(cfg: AdminNetworkConfig, updatedBy: String) {
        NasTrustManager.setAllowLocalSelfSignedTls(context, cfg.allowLocalSelfSignedTls)
        writeVaultJson("admin_network.json", cfg.copy(updatedAt = nowIso(), updatedBy = updatedBy))
    }

    fun getUploadedCertificates(): List<NasSecurityCertificateInfo> {
        val raw = NasTrustManager.getSharedNasCertificatePem(context)
        if (raw.isBlank()) return emptyList()
        val details = NasTrustManager.parseCertificateDetails(raw) ?: return emptyList()
        return listOf(
            NasSecurityCertificateInfo(
                id = "cert-0",
                label = details.subject.substringAfter("CN=").substringBefore(",").ifBlank { "NAS Zertifikat" },
                fileName = "nas_cert.pem",
                subject = details.subject,
                issuer = details.issuer,
                subjectAltName = details.subjectAltName,
                fingerprint256 = details.fingerprint256,
                serialNumber = details.serialNumber,
                validFrom = details.validFrom,
                validTo = details.validTo,
                isExpired = details.isExpired,
                isCa = details.isCa,
                pem = details.pem,
                uploadedAt = nowIso(),
                uploadedBy = "Admin"
            )
        )
    }

    fun saveCertificatePem(pem: String) = NasTrustManager.setSharedNasCertificatePem(context, pem)

    // ==================== STORAGE STATS, SMART HOME & CLOUD VAULT ====================

    fun computeStorageStats(catalog: List<NasMediaItem>): NasStorageStats {
        fun sumBytes(list: List<NasMediaItem>): Long =
            list.sumOf { it.uploadedByteSize ?: 0L }

        val movies = catalog.filter { it.kind == MediaKind.MOVIE }
        val series = catalog.filter { it.kind == MediaKind.SERIES }
        val music = catalog.filter { it.kind == MediaKind.MUSIC }
        val videos = catalog.filter { it.kind == MediaKind.VIDEO }
        val images = catalog.filter { it.kind == MediaKind.IMAGE }
        val others = catalog.filter { it.kind == MediaKind.OTHER }

        val vaultBytes = vaultDir.listFiles()?.sumOf { it.length() } ?: 0L
        val uploadBytes = uploadsDir.listFiles()?.sumOf { it.length() } ?: 0L
        val fs = context.filesDir
        val totalFs = fs.totalSpace.coerceAtLeast(1L)
        val freeFs = fs.freeSpace
        val usedFs = (totalFs - freeFs).coerceAtLeast(0L)
        val usedPct = ((usedFs.toDouble() / totalFs.toDouble()) * 100.0).roundToInt().coerceIn(0, 100)

        return NasStorageStats(
            mountPath = getNasPathSettings().vaultBasePath,
            totalBytes = totalFs,
            usedBytes = usedFs,
            freeBytes = freeFs,
            usedPercent = usedPct,
            freePercent = 100 - usedPct,
            moviesCount = movies.size,
            moviesBytes = sumBytes(movies),
            seriesCount = series.size,
            episodesCount = series.sumOf { it.episodes?.size ?: it.totalEpisodes ?: 1 },
            seriesBytes = sumBytes(series),
            musicCount = music.size,
            musicBytes = sumBytes(music),
            videosCount = videos.size,
            videosBytes = sumBytes(videos),
            imagesCount = images.size,
            imagesBytes = sumBytes(images),
            otherFilesCount = others.size,
            otherFilesBytes = sumBytes(others),
            scannedTotalBytes = sumBytes(catalog) + uploadBytes,
            scannedFilesCount = catalog.size,
            volumeSource = "Android / NAS-Vault",
            isPhysicalVolumeReported = true,
            vaultBytes = vaultBytes,
            measuredAt = nowIso()
        )
    }

    fun loadSmartHomeSnapshot(): SmartHomeSnapshot =
        readVaultJson("smart_home.json", SmartHomeSnapshot())

    fun applySmartHomeCommand(
        source: String,
        intent: String,
        command: String,
        detail: String,
        updater: (SmartHomeRemoteState) -> SmartHomeRemoteState
    ): SmartHomeSnapshot {
        val current = loadSmartHomeSnapshot()
        val nextState = updater(current.remoteState).copy(
            lastCommand = command,
            lastCommandSource = source,
            lastCommandAt = nowIso(),
            commandSeq = current.remoteState.commandSeq + 1
        )
        val logEntry = SmartHomeCommandLogEntry(
            id = "sh-${System.currentTimeMillis()}",
            source = source,
            intent = intent,
            command = command,
            detail = detail,
            timestamp = nowIso()
        )
        val nextSnapshot = current.copy(
            remoteState = nextState,
            recentLogs = (listOf(logEntry) + current.recentLogs).take(30)
        )
        writeVaultJson("smart_home.json", nextSnapshot)
        return nextSnapshot
    }

    fun saveSmartHomeConfig(cfg: SmartHomeConfig): SmartHomeSnapshot {
        val current = loadSmartHomeSnapshot()
        val next = current.copy(config = cfg.copy(updatedAt = nowIso()))
        writeVaultJson("smart_home.json", next)
        return next
    }

    fun getUserDataStorageConfig(): UserDataStorageConfig =
        readVaultJson("storage_config.json", UserDataStorageConfig())

    fun saveUserDataStorageConfig(cfg: UserDataStorageConfig) =
        writeVaultJson("storage_config.json", cfg)

    suspend fun buildEncryptedCloudVault(passphrase: String): Result<EncryptedCloudVaultEnvelope> = withContext(Dispatchers.IO) {
        if (passphrase.length < 6) {
            return@withContext Result.failure(IllegalArgumentException("Tresor-Passphrase muss mindestens 6 Zeichen lang sein."))
        }
        try {
            val users = getUsers()
            val catalog = loadCatalog()
            val collections = loadSavedCollections()
            val notifications = loadNotifications()
            val history = readVaultJson<List<WatchHistoryEntry>>("history.json", emptyList())
            val prefs = loadPreferences()

            val payloadObj = JSONObject()
                .put("exportedAt", nowIso())
                .put("users", JSONArray(json.encodeToString(users)))
                .put("catalog", JSONArray(json.encodeToString(catalog)))
                .put("collections", JSONArray(json.encodeToString(collections)))
                .put("notifications", JSONArray(json.encodeToString(notifications)))
                .put("history", JSONArray(json.encodeToString(history)))
                .put("preferences", JSONObject(json.encodeToString(prefs)))
            val plaintext = payloadObj.toString().toByteArray(Charsets.UTF_8)

            val sha256 = MessageDigest.getInstance("SHA-256").digest(plaintext)
                .joinToString("") { "%02x".format(it) }

            val salt = "EntenCenter-Vault-v1".toByteArray(Charsets.UTF_8)
            val factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            val spec = PBEKeySpec(passphrase.toCharArray(), salt, 65_536, 256)
            val keyBytes = factory.generateSecret(spec).encoded
            val keyFingerprint = MessageDigest.getInstance("SHA-256").digest(keyBytes)
                .take(8).joinToString("") { "%02x".format(it) }
            val secretKey = SecretKeySpec(keyBytes, "AES")

            val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, secretKey, GCMParameterSpec(128, iv))
            val encrypted = cipher.doFinal(plaintext)

            val tagLen = 16
            val ciphertextBytes = encrypted.copyOfRange(0, encrypted.size - tagLen)
            val authTagBytes = encrypted.copyOfRange(encrypted.size - tagLen, encrypted.size)

            val envelope = EncryptedCloudVaultEnvelope(
                keyFingerprint = keyFingerprint,
                iv = Base64.encodeToString(iv, Base64.NO_WRAP),
                authTag = Base64.encodeToString(authTagBytes, Base64.NO_WRAP),
                ciphertext = Base64.encodeToString(ciphertextBytes, Base64.NO_WRAP),
                payloadSha256 = sha256,
                encryptedAt = nowIso(),
                plaintextBytes = plaintext.size,
                ciphertextBytes = ciphertextBytes.size,
                summary = EncryptedCloudVaultSummary(
                    usersCount = users.size,
                    preferencesCount = 1,
                    historyEntriesCount = history.size,
                    collectionsCount = collections.size,
                    notificationsCount = notifications.size,
                    catalogCount = catalog.size
                )
            )
            writeVaultJson("cloud_vault.enc.json", envelope)
            saveUserDataStorageConfig(
                getUserDataStorageConfig().copy(
                    keyFingerprint = keyFingerprint,
                    lastEncryptedSyncAt = envelope.encryptedAt,
                    lastSyncStatus = "synced",
                    lastSyncError = null
                )
            )
            Result.success(envelope)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    // ==================== GITHUB UPDATES & APK ARTIFACTS ====================

    suspend fun checkGithubUpdates(repository: String = "EntenMedia/EntenCenter2"): GithubUpdateCandidate =
        withContext(Dispatchers.IO) {
            val currentVer = BuildConfig.VERSION_NAME.removeSuffix("-debug")
            val (ok, body) = internetMedia.fetchExternalText(
                "https://api.github.com/repos/$repository/releases/latest",
                8000,
                "application/vnd.github+json"
            )
            if (ok && body.isNotBlank()) {
                val obj = runCatching { JSONObject(body) }.getOrNull()
                if (obj != null) {
                    val tag = obj.optString("tag_name").trim()
                    val latestVer = tag.removePrefix("v").ifBlank { currentVer }
                    val assets = obj.optJSONArray("assets")
                    var apkUrl: String? = null
                    if (assets != null) {
                        for (i in 0 until assets.length()) {
                            val a = assets.optJSONObject(i) ?: continue
                            if (a.optString("name").endsWith(".apk", ignoreCase = true)) {
                                apkUrl = a.optString("browser_download_url")
                                break
                            }
                        }
                    }
                    return@withContext GithubUpdateCandidate(
                        updateAvailable = latestVer != currentVer && latestVer.isNotBlank(),
                        sourceType = "release",
                        repository = repository,
                        currentVersion = currentVer,
                        latestVersion = latestVer,
                        releaseName = obj.optString("name", tag),
                        changelog = obj.optString("body", "Aktuelles GitHub Release."),
                        publishedAt = obj.optString("published_at").takeIf { it.isNotBlank() },
                        htmlUrl = obj.optString("html_url", "https://github.com/$repository/releases"),
                        downloadUrl = apkUrl,
                        checkedAt = nowIso()
                    )
                }
            }
            GithubUpdateCandidate(
                updateAvailable = false,
                repository = repository,
                currentVersion = currentVer,
                latestVersion = currentVer,
                releaseName = "Version $currentVer installiert",
                changelog = "Keine neueren Releases unter $repository gefunden oder offline.",
                checkedAt = nowIso()
            )
        }

    suspend fun fetchGithubApkArtifacts(repository: String = "EntenMedia/EntenCenter2"): List<AndroidApkArtifactCandidate> =
        withContext(Dispatchers.IO) {
            val (ok, body) = internetMedia.fetchExternalText(
                "https://api.github.com/repos/$repository/actions/artifacts?per_page=10",
                8000,
                "application/vnd.github+json"
            )
            if (!ok || body.isBlank()) return@withContext emptyList()
            val arr = runCatching { JSONObject(body).optJSONArray("artifacts") }.getOrNull() ?: return@withContext emptyList()
            (0 until arr.length()).mapNotNull { i ->
                val a = arr.optJSONObject(i) ?: return@mapNotNull null
                if (a.optBoolean("expired", false)) return@mapNotNull null
                val name = a.optString("name")
                val run = a.optJSONObject("workflow_run")
                AndroidApkArtifactCandidate(
                    artifactId = a.optLong("id", i.toLong()),
                    artifactName = name,
                    suggestedFilename = "$name.apk",
                    sizeInBytes = a.optLong("size_in_bytes", 0L),
                    createdAt = a.optString("created_at"),
                    isSignedRelease = name.contains("release", ignoreCase = true),
                    archiveDownloadUrl = a.optString("archive_download_url"),
                    workflowRunNumber = run?.optLong("run_number", 0L) ?: 0L,
                    workflowName = "Android Build",
                    headBranch = run?.optString("head_branch", "main") ?: "main",
                    commitMessage = "",
                    runHtmlUrl = "https://github.com/$repository/actions/runs/${run?.optLong("id", 0L) ?: ""}"
                )
            }
        }
}
