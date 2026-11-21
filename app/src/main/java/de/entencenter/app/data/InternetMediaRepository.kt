package de.entencenter.app.data

import de.entencenter.app.data.MediaGrouping.cleanMediaTitleForLookup
import de.entencenter.app.data.MediaGrouping.isPlaceholderCoverUrl
import de.entencenter.app.data.MediaGrouping.normalizeTitleKey
import de.entencenter.app.data.MediaGrouping.parseSeriesEpisodeInfo
import de.entencenter.app.model.CalendarNasMatch
import de.entencenter.app.model.CalendarNotificationMode
import de.entencenter.app.model.CalendarRelease
import de.entencenter.app.model.FilmGroundSource
import de.entencenter.app.model.FilmNasMatch
import de.entencenter.app.model.FilmNotificationMode
import de.entencenter.app.model.FilmStartRelease
import de.entencenter.app.model.FilmStartsResponse
import de.entencenter.app.model.MediaKind
import de.entencenter.app.model.MediaOnlineSearchCandidate
import de.entencenter.app.model.NasMediaItem
import de.entencenter.app.model.NasNotification
import de.entencenter.app.model.ReleaseFavoriteState
import de.entencenter.app.model.SeriesLookupCandidate
import de.entencenter.app.model.SeriesProductionStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class InternetMediaRepository {

    private fun todayIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("Europe/Berlin")
        }
        return sdf.format(Date())
    }

    private fun nowIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        return sdf.format(Date())
    }

    suspend fun fetchExternalText(
        url: String,
        timeoutMs: Int = 8000,
        accept: String = "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8"
    ): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        var conn: HttpURLConnection? = null
        try {
            conn = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("Accept", accept)
                setRequestProperty("Accept-Language", "de-DE,de;q=0.9,en;q=0.8")
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            (code in 200..299) to text
        } catch (_: Exception) {
            false to ""
        } finally {
            conn?.disconnect()
        }
    }

    private fun stripHtmlTags(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return raw
            .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("</p>", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("<[^>]+>"), " ")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&#039;", "'")
            .replace("&uuml;", "ü")
            .replace("&auml;", "ä")
            .replace("&ouml;", "ö")
            .replace("&Uuml;", "Ü")
            .replace("&Auml;", "Ä")
            .replace("&Ouml;", "Ö")
            .replace("&szlig;", "ß")
            .replace("&ldquo;", "„")
            .replace("&rdquo;", "“")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun parseGermanDateToIso(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        val trimmed = raw.trim()
        val isoMatch = Regex("^(\\d{4}-\\d{2}-\\d{2})").find(trimmed)
        if (isoMatch != null) return isoMatch.groupValues[1]

        val dotMatch = Regex("(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})").find(trimmed)
        if (dotMatch != null) {
            val d = dotMatch.groupValues[1].padStart(2, '0')
            val m = dotMatch.groupValues[2].padStart(2, '0')
            val y = dotMatch.groupValues[3]
            return "$y-$m-$d"
        }

        val months = mapOf(
            "januar" to "01", "februar" to "02", "märz" to "03", "maerz" to "03",
            "april" to "04", "mai" to "05", "juni" to "06", "juli" to "07",
            "august" to "08", "september" to "09", "oktober" to "10",
            "november" to "11", "dezember" to "12"
        )
        val textMatch = Regex("(\\d{1,2})\\.\\s*([A-Za-zäöüÄÖÜ]+)\\s*(\\d{4})").find(trimmed)
        if (textMatch != null) {
            val d = textMatch.groupValues[1].padStart(2, '0')
            val m = months[textMatch.groupValues[2].lowercase(Locale.GERMAN)]
            if (m != null) return "${textMatch.groupValues[3]}-$m-$d"
        }
        return null
    }

    private fun upscaleArtworkUrl(url: String?): String? {
        if (url.isNullOrBlank()) return null
        return url
            .replace(Regex("/\\d+x\\d+bb\\.(jpg|png|webp)", RegexOption.IGNORE_CASE), "/600x600bb.$1")
            .replace(Regex("^http://", RegexOption.IGNORE_CASE), "https://")
    }

    private fun dedupeCoverUrls(urls: List<String?>, limit: Int = 14): List<String> {
        val seen = LinkedHashSet<String>()
        for (raw in urls) {
            val trimmed = raw?.trim().orEmpty()
            if (trimmed.isEmpty() || isPlaceholderCoverUrl(trimmed)) continue
            val norm = trimmed.replace(Regex("^http://", RegexOption.IGNORE_CASE), "https://")
            seen.add(norm)
            if (seen.size >= limit) break
        }
        return seen.toList()
    }

    private fun mapNetworkToProviderDe(
        networkName: String?,
        isWebChannel: Boolean = false,
        countryCode: String? = null
    ): String = GermanMediaProviders.mapNetworkToProviderDe(networkName, isWebChannel, countryCode)

    private fun mapTvMazeStatus(status: String?): SeriesProductionStatus {
        val s = status.orEmpty().lowercase(Locale.ROOT)
        return when {
            s == "ended" -> SeriesProductionStatus.ENDED
            s.contains("cancel") -> SeriesProductionStatus.CANCELED
            else -> SeriesProductionStatus.RETURNING
        }
    }

    private data class ParsedKinoEntry(
        val title: String,
        val releaseDate: String,
        val genre: String,
        val director: String?,
        val cast: List<String>,
        val synopsis: String,
        val posterUrl: String?,
        val sourceUrl: String?
    )

    private fun parseFilmstartsHtml(html: String): List<ParsedKinoEntry> {
        if (html.isBlank()) return emptyList()
        val cardBlocks = html.split(Regex("(?=<li[^>]*class=\"[^\"]*mdl|<div[^>]*class=\"[^\"]*entity-card)"))
            .drop(1)
        val out = mutableListOf<ParsedKinoEntry>()
        val seen = HashSet<String>()
        val today = todayIso()

        for (block in cardBlocks.take(60)) {
            val snippet = block.take(6000)
            val titleMatch = Regex(
                "<a[^>]*class=\"[^\"]*meta-title-link[^\"]*\"[^>]*href=\"([^\"]*)\"[^>]*>(.*?)</a>|<a[^>]*href=\"([^\"]*)\"[^>]*class=\"[^\"]*meta-title-link[^\"]*\"[^>]*>(.*?)</a>",
                setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
            ).find(snippet) ?: continue

            val href = (titleMatch.groupValues[1].ifEmpty { titleMatch.groupValues[3] }).trim()
            val title = stripHtmlTags(titleMatch.groupValues[2].ifEmpty { titleMatch.groupValues[4] })
            if (title.length < 2) continue
            val key = normalizeTitleKey(title)
            if (key.isEmpty() || !seen.add(key)) continue

            val sourceUrl = when {
                href.startsWith("http") -> href
                href.startsWith("/") -> "https://www.filmstarts.de$href"
                else -> null
            }

            val dateHtml = Regex("<span[^>]*class=\"[^\"]*date[^\"]*\"[^>]*>(.*?)</span>", RegexOption.DOT_MATCHES_ALL)
                .find(snippet)?.groupValues?.get(1) ?: snippet
            val releaseDate = parseGermanDateToIso(stripHtmlTags(dateHtml)) ?: today

            val dirRaw = Regex("class=\"[^\"]*meta-body-direction[^\"]*\"[^>]*>.*?<a[^>]*>(.*?)</a>", RegexOption.DOT_MATCHES_ALL)
                .find(snippet)?.groupValues?.get(1)
            val director = stripHtmlTags(dirRaw).takeIf { it.isNotBlank() }

            val synopsisRaw = Regex("class=\"[^\"]*(?:synopsis|content-txt)[^\"]*\"[^>]*>(.*?)</", RegexOption.DOT_MATCHES_ALL)
                .find(snippet)?.groupValues?.get(1)
            val synopsis = stripHtmlTags(synopsisRaw).ifBlank { "Aktueller Kinostart in Deutschland (Filmstarts.de)." }

            val imgMatch = Regex("<img[^>]+(?:data-src|src)=\"([^\"]+)\"", RegexOption.IGNORE_CASE).find(snippet)
            var poster = imgMatch?.groupValues?.get(1)?.trim()
            if (poster != null && (poster.startsWith("data:image/gif") || poster.contains("empty.gif"))) {
                poster = Regex("data-src=\"([^\"]+)\"").find(snippet)?.groupValues?.get(1)
            }
            if (poster != null && poster.startsWith("//")) poster = "https:$poster"

            out.add(
                ParsedKinoEntry(
                    title = title,
                    releaseDate = releaseDate,
                    genre = "Kino & Spielfilm",
                    director = director,
                    cast = emptyList(),
                    synopsis = synopsis,
                    posterUrl = poster,
                    sourceUrl = sourceUrl
                )
            )
            if (out.size >= 30) break
        }
        return out
    }

    private fun parseUncutAtHtml(html: String): List<ParsedKinoEntry> {
        if (html.isBlank()) return emptyList()
        val linkRegex = Regex(
            "<a[^>]*href=\"([^\"]*?/movies/film\\.php[^\"]*)\"[^>]*>(.*?)</a>",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        )
        val out = mutableListOf<ParsedKinoEntry>()
        val seen = HashSet<String>()
        val today = todayIso()

        for (m in linkRegex.findAll(html)) {
            val href = m.groupValues[1].trim()
            val title = stripHtmlTags(m.groupValues[2])
            if (title.length < 2 || Regex("^(mehr|details|trailer)$", RegexOption.IGNORE_CASE).matches(title)) continue
            val key = normalizeTitleKey(title)
            if (key.isEmpty() || !seen.add(key)) continue

            val startIdx = (m.range.first - 450).coerceAtLeast(0)
            val endIdx = (m.range.last + 450).coerceAtMost(html.length)
            val window = html.substring(startIdx, endIdx)
            val releaseDate = parseGermanDateToIso(stripHtmlTags(window)) ?: today
            val sourceUrl = when {
                href.startsWith("http") -> href
                href.startsWith("/") -> "https://www.uncut.at$href"
                else -> "https://www.uncut.at/movies/$href"
            }
            val rawImg = Regex("<img[^>]+src=\"([^\"]+)\"", RegexOption.IGNORE_CASE).find(window)?.groupValues?.get(1)
            val poster = rawImg?.let {
                when {
                    it.startsWith("http") -> it
                    it.startsWith("/") -> "https://www.uncut.at$it"
                    else -> "https://www.uncut.at/$it"
                }
            }

            out.add(
                ParsedKinoEntry(
                    title = title,
                    releaseDate = releaseDate,
                    genre = "Kinofilm",
                    director = null,
                    cast = emptyList(),
                    synopsis = "Aktueller Kinostart in Österreich (Uncut.at).",
                    posterUrl = poster,
                    sourceUrl = sourceUrl
                )
            )
            if (out.size >= 20) break
        }
        return out
    }

    fun matchFilmOnNas(title: String, library: List<NasMediaItem>): FilmNasMatch {
        val key = normalizeTitleKey(title)
        if (key.isEmpty()) return FilmNasMatch(false, statusLabel = "Nicht auf dem NAS")
        val matched = library.firstOrNull { item ->
            if (item.kind != MediaKind.MOVIE && item.kind != MediaKind.VIDEO) return@firstOrNull false
            val itemKey = normalizeTitleKey(cleanMediaTitleForLookup(item.title).query)
            itemKey == key || (itemKey.length >= 4 && (itemKey.contains(key) || key.contains(itemKey)))
        } ?: return FilmNasMatch(false, statusLabel = "Noch nicht auf dem NAS")

        return FilmNasMatch(
            availableOnNas = true,
            nasMediaId = matched.id,
            nasTitle = matched.title,
            nasKind = matched.kind,
            nasPath = matched.nasPath,
            codec = matched.codec,
            year = matched.year,
            statusLabel = "Bereits auf deinem NAS verfügbar"
        )
    }

    fun matchSeriesOnNas(seriesTitle: String, library: List<NasMediaItem>): CalendarNasMatch {
        val key = normalizeTitleKey(seriesTitle)
        val matches = library.filter { item ->
            if (item.kind != MediaKind.SERIES) return@filter false
            val ik = normalizeTitleKey(cleanMediaTitleForLookup(item.title).query)
            ik == key || (ik.length >= 4 && (ik.contains(key) || key.contains(ik)))
        }
        if (matches.isEmpty()) {
            return CalendarNasMatch(statusLabel = "Nicht auf dem NAS")
        }
        val first = matches.first()
        val seasons = first.episodes?.map { it.season }?.distinct()?.sorted().orEmpty()
            .ifEmpty { listOf(first.currentEpisode?.season ?: first.defaultSeason ?: 1) }
        val epCount = first.episodes?.size ?: first.totalEpisodes ?: matches.size
        return CalendarNasMatch(
            matched = true,
            availableOnNas = true,
            seriesOnNas = true,
            seasonOnNas = true,
            episodeOnNas = false,
            availableSeasonsOnNas = seasons,
            seasonEpisodesOnNasCount = epCount,
            nasMediaId = first.id,
            nasTitle = first.title,
            nasPath = first.nasPath,
            codec = first.codec,
            episodesWatchedOnNas = first.episodesWatchedCount,
            statusLabel = "$epCount Episode(n) bereits auf deinem NAS"
        )
    }

    suspend fun fetchLiveFilmstarts(
        library: List<NasMediaItem>,
        pinnedKeys: Set<String>,
        mutedKeys: Set<String>,
        notificationMode: FilmNotificationMode
    ): FilmStartsResponse = coroutineScope {
        val deHtmlJob = async { fetchExternalText("https://www.filmstarts.de/filme/vorschau/kinostarts/", 8000) }
        val atHtmlJob = async { fetchExternalText("https://www.uncut.at/movies/filmstarts.php", 8000) }
        val itunesDeJob = async { fetchExternalText("https://itunes.apple.com/de/rss/topmovies/limit=25/json", 7500, "application/json") }
        val itunesAtJob = async { fetchExternalText("https://itunes.apple.com/at/rss/topmovies/limit=15/json", 7500, "application/json") }

        val (deOk, deHtml) = deHtmlJob.await()
        val (atOk, atHtml) = atHtmlJob.await()
        val (itDeOk, itDeJson) = itunesDeJob.await()
        val (itAtOk, itAtJson) = itunesAtJob.await()

        val byKey = LinkedHashMap<String, FilmStartRelease>()
        val today = todayIso()
        val sources = mutableListOf<FilmGroundSource>()

        if (deOk) {
            val parsed = parseFilmstartsHtml(deHtml)
            if (parsed.isNotEmpty()) {
                sources.add(FilmGroundSource("Filmstarts.de Kinostarts (DE)", "https://www.filmstarts.de/filme/vorschau/kinostarts/"))
            }
            for (item in parsed) {
                val k = normalizeTitleKey(item.title)
                byKey[k] = FilmStartRelease(
                    id = "film-de-${k.replace(" ", "-").take(32)}",
                    title = item.title,
                    releaseDate = item.releaseDate,
                    releaseDateDE = item.releaseDate,
                    region = "DE",
                    channel = "Kino",
                    providerOrDistributor = item.director?.let { "Kino (Regie: $it)" } ?: "Deutscher Kinoverleih",
                    genre = item.genre,
                    director = item.director,
                    cast = item.cast,
                    synopsis = item.synopsis,
                    posterUrl = item.posterUrl,
                    coverUrl = item.posterUrl,
                    coverKey = "posterDarkMatter",
                    sourceUrl = item.sourceUrl,
                    sourceLabel = "Filmstarts.de",
                    isReleasedNow = item.releaseDate <= today
                )
            }
        }

        if (atOk) {
            val parsed = parseUncutAtHtml(atHtml)
            if (parsed.isNotEmpty()) {
                sources.add(FilmGroundSource("Uncut.at Filmstarts (AT)", "https://www.uncut.at/movies/filmstarts.php"))
            }
            for (item in parsed) {
                val k = normalizeTitleKey(item.title)
                val existing = byKey[k]
                if (existing != null) {
                    byKey[k] = existing.copy(
                        region = "DE/AT",
                        releaseDateAT = item.releaseDate,
                        coverUrl = existing.coverUrl ?: item.posterUrl,
                        posterUrl = existing.posterUrl ?: item.posterUrl
                    )
                } else {
                    byKey[k] = FilmStartRelease(
                        id = "film-at-${k.replace(" ", "-").take(32)}",
                        title = item.title,
                        releaseDate = item.releaseDate,
                        releaseDateAT = item.releaseDate,
                        region = "AT",
                        channel = "Kino",
                        providerOrDistributor = "Österreichischer Kinostart",
                        genre = "Kino & Spielfilm",
                        synopsis = item.synopsis,
                        posterUrl = item.posterUrl,
                        coverUrl = item.posterUrl,
                        coverKey = "posterNordicCrime",
                        sourceUrl = item.sourceUrl,
                        sourceLabel = "Uncut.at",
                        isReleasedNow = item.releaseDate <= today
                    )
                }
            }
        }

        fun mergeItunesFeed(rawJson: String, region: String, label: String) {
            if (rawJson.isBlank()) return
            try {
                val root = JSONObject(rawJson)
                val entries = root.optJSONObject("feed")?.optJSONArray("entry") ?: return
                if (entries.length() > 0) {
                    sources.add(FilmGroundSource(label, "https://www.apple.com/${region.lowercase(Locale.ROOT)}/itunes/"))
                }
                for (i in 0 until entries.length()) {
                    val e = entries.optJSONObject(i) ?: continue
                    val title = e.optJSONObject("im:name")?.optString("label")?.trim().orEmpty()
                    if (title.isEmpty()) continue
                    val k = normalizeTitleKey(title)
                    val relDate = e.optJSONObject("im:releaseDate")?.optString("label")?.take(10)?.ifEmpty { today } ?: today
                    val imgs = e.optJSONArray("im:image")
                    val rawImg = if (imgs != null && imgs.length() > 0) imgs.optJSONObject(imgs.length() - 1)?.optString("label") else null
                    val bestImg = upscaleArtworkUrl(rawImg)
                    val genre = e.optJSONObject("category")?.optJSONObject("attributes")?.optString("label")?.ifBlank { "Spielfilm" } ?: "Spielfilm"
                    val summary = stripHtmlTags(e.optJSONObject("summary")?.optString("label"))
                        .ifBlank { "$title aktuell im Streaming / Store ($region)." }
                    val director = e.optJSONObject("im:artist")?.optString("label")?.trim()?.takeIf { it.isNotBlank() }
                    val sourceUrl = e.optJSONObject("id")?.optString("label")?.takeIf { it.isNotBlank() }

                    val existing = byKey[k]
                    if (existing != null) {
                        val nextRegion = if (existing.region != region && existing.region != "DE/AT") "DE/AT" else existing.region
                        val nextChannel = if (existing.channel == "Kino") "Kino & Streaming" else existing.channel
                        byKey[k] = existing.copy(
                            region = nextRegion,
                            channel = nextChannel,
                            coverUrl = existing.coverUrl ?: bestImg,
                            posterUrl = existing.posterUrl ?: bestImg,
                            synopsis = if (summary.length > existing.synopsis.length) summary else existing.synopsis
                        )
                    } else {
                        byKey[k] = FilmStartRelease(
                            id = "film-stream-${k.replace(" ", "-").take(32)}",
                            title = title,
                            releaseDate = relDate,
                            releaseDateDE = if (region == "DE") relDate else null,
                            releaseDateAT = if (region == "AT") relDate else null,
                            region = region,
                            channel = "Streaming",
                            providerOrDistributor = "Apple TV / Digital-Premiere",
                            genre = genre,
                            director = director,
                            synopsis = summary,
                            posterUrl = bestImg,
                            coverUrl = bestImg,
                            coverKey = "posterCyberBerlin",
                            sourceUrl = sourceUrl,
                            sourceLabel = label,
                            isReleasedNow = relDate <= today
                        )
                    }
                }
            } catch (_: Exception) {
            }
        }

        if (itDeOk) mergeItunesFeed(itDeJson, "DE", "iTunes Store Charts (DE)")
        if (itAtOk) mergeItunesFeed(itAtJson, "AT", "iTunes Store Charts (AT)")

        val sorted = byKey.values.sortedByDescending { it.releaseDate }
        if (sorted.isEmpty()) {
            return@coroutineScope FilmStartsResponse(
                releases = emptyList(),
                alerts = emptyList(),
                sources = emptyList(),
                lastFetchedAt = null,
                fetchMethod = "cache",
                fetchWarning = "Keine direkte Internetverbindung zu den Filmportalen — zwischengespeicherte Filmstarts werden angezeigt."
            )
        }

        val (applied, alerts) = applyFilmPrefsAndAlerts(sorted, library, pinnedKeys, mutedKeys, notificationMode)
        FilmStartsResponse(
            releases = applied,
            alerts = alerts,
            sources = sources,
            lastFetchedAt = nowIso(),
            fetchMethod = "live-web",
            fetchWarning = null
        )
    }

    fun applyFilmPrefsAndAlerts(
        releases: List<FilmStartRelease>,
        library: List<NasMediaItem>,
        pinnedKeys: Set<String>,
        mutedKeys: Set<String>,
        notificationMode: FilmNotificationMode
    ): Pair<List<FilmStartRelease>, List<NasNotification>> {
        val alerts = mutableListOf<NasNotification>()
        val today = todayIso()
        val updated = releases.map { rel ->
            val key = normalizeTitleKey(rel.title)
            val isMuted = mutedKeys.contains(key)
            val isFav = !isMuted && pinnedKeys.contains(key)
            val nasMatch = matchFilmOnNas(rel.title, library)
            val isReleased = rel.releaseDate.isNotBlank() && rel.releaseDate <= today

            if (isReleased && !isMuted && (notificationMode == FilmNotificationMode.ALL || isFav)) {
                alerts.add(
                    NasNotification(
                        id = "film-alert-${rel.id}",
                        seriesTitle = rel.title,
                        info = "${rel.channel} (${rel.region}) gestartet · ${rel.providerOrDistributor}",
                        provider = rel.providerOrDistributor.ifBlank { "Filmstarts DE" },
                        releaseDate = rel.releaseDate,
                        releaseId = rel.id,
                        createdAt = nowIso(),
                        read = false,
                        triggerType = "film_favorite_start"
                    )
                )
            }

            rel.copy(
                isReleasedNow = isReleased,
                nasMatch = nasMatch,
                favorite = ReleaseFavoriteState(
                    isFavorite = isFav,
                    source = if (isFav) "manual" else "none",
                    reason = when {
                        isFav -> "Als Film-Favorit vorgemerkt"
                        isMuted -> "Benachrichtigungen für diesen Titel stummgeschaltet"
                        else -> "Nicht favorisiert"
                    }
                )
            )
        }
        return updated to alerts
    }

    suspend fun fetchLiveSeriesCalendar(
        library: List<NasMediaItem>,
        existingReleases: List<CalendarRelease>,
        pinnedKeys: Set<String>,
        mutedKeys: Set<String>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> = coroutineScope {
        val berlinTz = TimeZone.getTimeZone("Europe/Berlin")
        val isoFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = berlinTz }
        val today = isoFmt.format(Date())

        val deDays = (-1..3).map { offset ->
            Calendar.getInstance(berlinTz).apply { add(Calendar.DAY_OF_YEAR, offset) }.let { isoFmt.format(it.time) }
        }
        val webDays = (0..2).map { offset ->
            Calendar.getInstance(berlinTz).apply { add(Calendar.DAY_OF_YEAR, offset) }.let { isoFmt.format(it.time) }
        }

        val deTvJobs = deDays.map { day ->
            async { fetchExternalText("https://api.tvmaze.com/schedule?country=DE&date=$day", 8500, "application/json") }
        }
        val deWebJobs = webDays.map { day ->
            async { fetchExternalText("https://api.tvmaze.com/schedule/web?country=DE&date=$day", 8500, "application/json") }
        }
        val globalWebJobs = webDays.map { day ->
            async { fetchExternalText("https://api.tvmaze.com/schedule/web?date=$day", 9000, "application/json") }
        }

        val deTvResults = deTvJobs.awaitAll()
        val deWebResults = deWebJobs.awaitAll()
        val globalWebResults = globalWebJobs.awaitAll()

        val byId = LinkedHashMap<String, CalendarRelease>()
        val perProviderCounts = HashMap<String, Int>()
        existingReleases.filter { it.id.startsWith("manual-") || it.id.startsWith("de-manual") }
            .forEach {
                byId[it.id] = it
                perProviderCounts[it.provider] = (perProviderCounts[it.provider] ?: 0) + 1
            }

        var liveCount = 0

        fun parseScheduleArray(jsonText: String, filterToGermanStreaming: Boolean) {
            if (jsonText.isBlank()) return
            try {
                val arr = JSONArray(jsonText)
                for (i in 0 until arr.length()) {
                    if (byId.size >= 260) break
                    val ep = arr.optJSONObject(i) ?: continue
                    val show = ep.optJSONObject("show")
                        ?: ep.optJSONObject("_embedded")?.optJSONObject("show")
                        ?: continue
                    val showType = show.optString("type").trim()
                    if (showType.equals("News", ignoreCase = true)) continue

                    val title = show.optString("name").trim()
                    if (title.isEmpty()) continue
                    val seasonNum = ep.optInt("season", 1).coerceAtLeast(1)
                    val epNum = ep.optInt("number", 1).coerceAtLeast(1)
                    val airdate = ep.optString("airdate").take(10).ifEmpty { today }
                    val showId = show.optInt("id", 0)
                    val id = "tvmaze-${if (showId > 0) showId else normalizeTitleKey(title)}-s${seasonNum}e${epNum}"
                    if (byId.containsKey(id)) continue

                    val webChanObj = show.optJSONObject("webChannel") ?: ep.optJSONObject("webChannel")
                    val netObj = show.optJSONObject("network") ?: ep.optJSONObject("network")
                    val isWeb = webChanObj != null && webChanObj.optString("name").isNotBlank()
                    val activeNetObj = if (isWeb) webChanObj else netObj
                    val rawNetName = activeNetObj?.optString("name")?.trim().orEmpty()
                    val countryCode = activeNetObj?.optJSONObject("country")?.optString("code")?.trim()

                    if (filterToGermanStreaming) {
                        val isDeChannel = countryCode.equals("DE", ignoreCase = true)
                        if (!isDeChannel && !GermanMediaProviders.isKnownGermanMarketWebChannel(rawNetName)) {
                            continue
                        }
                    }

                    val mappedProvider = mapNetworkToProviderDe(
                        networkName = rawNetName.ifBlank { if (isWeb) "Streaming DE" else "TV Deutschland" },
                        isWebChannel = isWeb,
                        countryCode = countryCode
                    )
                    val currentProviderCount = perProviderCounts[mappedProvider] ?: 0
                    val isPremiere = epNum == 1
                    // Keep space for all German providers & stations rather than letting one channel dominate
                    if (currentProviderCount >= (if (isPremiere) 16 else 10)) continue

                    val genresArr = show.optJSONArray("genres")
                    val genreList = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
                    val imgObj = show.optJSONObject("image")
                    val coverUrl = upscaleArtworkUrl(
                        imgObj?.optString("original")?.takeIf { it.isNotBlank() }
                            ?: imgObj?.optString("medium")
                    )
                    val synopsis = stripHtmlTags(ep.optString("summary"))
                        .ifBlank { stripHtmlTags(show.optString("summary")) }
                        .ifBlank { "$title — Staffel $seasonNum, Folge $epNum ($mappedProvider)." }

                    byId[id] = CalendarRelease(
                        id = id,
                        tmdbId = showId,
                        seriesTitle = title,
                        seasonNumber = seasonNum,
                        episodeNumber = epNum,
                        episodeTitle = ep.optString("name").trim().ifEmpty { "Folge $epNum" },
                        releaseDate = airdate,
                        region = "DE",
                        provider = mappedProvider,
                        genre = genreList.take(2).joinToString(", ").ifEmpty { "Serie" },
                        coverKey = "posterCyberBerlin",
                        coverUrl = coverUrl,
                        synopsis = synopsis,
                        isSeasonPremiere = isPremiere,
                        isAvailableNow = airdate <= today,
                        fsk = 12,
                        seriesStatus = mapTvMazeStatus(show.optString("status")),
                        seriesStatusDetail = show.optString("status").takeIf { it.isNotBlank() }
                    )
                    perProviderCounts[mappedProvider] = currentProviderCount + 1
                    liveCount++
                }
            } catch (_: Exception) {
            }
        }

        // First prioritize DE web channels and German-market streaming services, then DE linear TV stations
        for ((ok, jsonText) in deWebResults) {
            if (ok) parseScheduleArray(jsonText, filterToGermanStreaming = false)
        }
        for ((ok, jsonText) in globalWebResults) {
            if (ok) parseScheduleArray(jsonText, filterToGermanStreaming = true)
        }
        for ((ok, jsonText) in deTvResults) {
            if (ok) parseScheduleArray(jsonText, filterToGermanStreaming = false)
        }

        val nasSeriesTitles = library
            .filter { it.kind == MediaKind.SERIES }
            .map { cleanMediaTitleForLookup(it.title).query }
            .filter { it.length >= 2 }
            .distinct()
            .take(6)

        nasSeriesTitles.map { seriesName ->
            async {
                val enc = URLEncoder.encode(seriesName, "UTF-8")
                val (ok, raw) = fetchExternalText("https://api.tvmaze.com/singlesearch/shows?q=$enc", 6000, "application/json")
                if (!ok || raw.isBlank()) return@async null
                try {
                    val hit = JSONObject(raw)
                    val hitName = hit.optString("name").trim()
                    if (hitName.isEmpty()) return@async null
                    val hitId = hit.optInt("id", 0)
                    val webObj = hit.optJSONObject("webChannel")
                    val netObj = hit.optJSONObject("network")
                    val isWeb = webObj != null && webObj.optString("name").isNotBlank()
                    val activeNet = if (isWeb) webObj else netObj
                    val netName = activeNet?.optString("name").orEmpty()
                    val cc = activeNet?.optJSONObject("country")?.optString("code")?.trim()
                    val genresArr = hit.optJSONArray("genres")
                    val genreList = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
                    val imgObj = hit.optJSONObject("image")
                    val cover = upscaleArtworkUrl(
                        imgObj?.optString("original")?.takeIf { it.isNotBlank() }
                            ?: imgObj?.optString("medium")
                    )
                    CalendarRelease(
                        id = "tvmaze-nas-$hitId",
                        tmdbId = hitId,
                        seriesTitle = hitName,
                        seasonNumber = 1,
                        episodeNumber = 1,
                        episodeTitle = "NAS-Serie (Serien-Info)",
                        releaseDate = hit.optString("premiered").take(10).ifEmpty { today },
                        region = "DE",
                        provider = mapNetworkToProviderDe(netName, isWebChannel = isWeb, countryCode = cc),
                        genre = genreList.take(2).joinToString(", ").ifEmpty { "Serie" },
                        coverKey = "posterCyberBerlin",
                        coverUrl = cover,
                        synopsis = stripHtmlTags(hit.optString("summary")).ifBlank { "$hitName auf deinem NAS." },
                        isSeasonPremiere = false,
                        isAvailableNow = true,
                        fsk = 12,
                        seriesStatus = mapTvMazeStatus(hit.optString("status"))
                    )
                } catch (_: Exception) {
                    null
                }
            }
        }.awaitAll().filterNotNull().forEach { rel ->
            byId.putIfAbsent(rel.id, rel)
        }

        // Keep curated non-tvmaze entries for providers that didn't happen to air in the 5-day live snapshot
        if (liveCount > 0) {
            val presentProviders = byId.values.map { it.provider.lowercase(Locale.ROOT) }.toHashSet()
            existingReleases
                .filter { !it.id.startsWith("tvmaze-") }
                .forEach { rel ->
                    if (!presentProviders.contains(rel.provider.lowercase(Locale.ROOT))) {
                        byId.putIfAbsent(rel.id, rel)
                        presentProviders.add(rel.provider.lowercase(Locale.ROOT))
                    }
                }
        }

        val combined = (if (byId.isNotEmpty()) byId.values.toList() else existingReleases)
            .sortedWith(
                compareByDescending<CalendarRelease> { it.releaseDate }
                    .thenByDescending { it.seasonNumber == 1 && it.episodeNumber == 1 }
                    .thenByDescending { it.isSeasonPremiere }
            )
        applySeriesPrefsAndAlerts(combined, library, pinnedKeys, mutedKeys, mode)
    }

    fun applySeriesPrefsAndAlerts(
        releases: List<CalendarRelease>,
        library: List<NasMediaItem>,
        pinnedKeys: Set<String>,
        mutedKeys: Set<String>,
        mode: CalendarNotificationMode
    ): Pair<List<CalendarRelease>, List<NasNotification>> {
        val alerts = mutableListOf<NasNotification>()
        val today = todayIso()
        val updated = releases.map { rel ->
            val key = normalizeTitleKey(rel.seriesTitle)
            val nasMatch = matchSeriesOnNas(rel.seriesTitle, library)
            val isMuted = mutedKeys.contains(key)
            val isManualFav = pinnedKeys.contains(key)
            val isAutoFav = !isManualFav && nasMatch.availableOnNas
            val isFav = !isMuted && (isManualFav || isAutoFav)
            val availableNow = rel.releaseDate.isNotBlank() && rel.releaseDate <= today

            val isNewSeries = rel.seasonNumber == 1 && rel.episodeNumber <= 1
            val scopeMatches = when (mode) {
                CalendarNotificationMode.ALL -> true
                CalendarNotificationMode.ALL_NEW_SERIES -> isNewSeries
                CalendarNotificationMode.ALL_NEW_EPISODES -> !isNewSeries
                CalendarNotificationMode.FAVORITES_ALL -> isFav
                CalendarNotificationMode.FAVORITES_NEW_SERIES -> isFav && isNewSeries
                CalendarNotificationMode.FAVORITES_NEW_EPISODES -> isFav && !isNewSeries
            }

            if (availableNow && !isMuted && scopeMatches) {
                alerts.add(
                    NasNotification(
                        id = "series-alert-${rel.id}",
                        seriesTitle = rel.seriesTitle,
                        info = "S${rel.seasonNumber.toString().padStart(2, '0')}E${rel.episodeNumber.toString().padStart(2, '0')} · ${rel.episodeTitle}",
                        provider = rel.provider,
                        releaseDate = rel.releaseDate,
                        releaseId = rel.id,
                        createdAt = nowIso(),
                        read = false,
                        triggerType = if (isManualFav) "manual_favorite" else "auto_favorite"
                    )
                )
            }

            rel.copy(
                isAvailableNow = availableNow,
                nasMatch = nasMatch,
                favorite = ReleaseFavoriteState(
                    isFavorite = isFav,
                    source = when {
                        isManualFav -> "manual"
                        isAutoFav -> "auto"
                        else -> "none"
                    },
                    reason = when {
                        isMuted -> "Benachrichtigungen deaktiviert"
                        isManualFav -> "Manuell als Serien-Favorit markiert"
                        isAutoFav -> "Automatisch favorisiert (Serie auf NAS vorhanden)"
                        else -> "Nicht favorisiert"
                    }
                )
            )
        }
        return updated to alerts
    }

    suspend fun searchSeriesOnline(query: String): List<SeriesLookupCandidate> = coroutineScope {
        val clean = query.trim()
        if (clean.length < 2) return@coroutineScope emptyList()
        val enc = URLEncoder.encode(clean, "UTF-8")

        val tvJob = async { fetchExternalText("https://api.tvmaze.com/search/shows?q=$enc", 7000, "application/json") }
        val itunesJob = async { fetchExternalText("https://itunes.apple.com/search?term=$enc&country=de&entity=tvSeason&limit=8", 7000, "application/json") }

        val (tvOk, tvJson) = tvJob.await()
        val (itOk, itJson) = itunesJob.await()
        val out = mutableListOf<SeriesLookupCandidate>()
        val seen = HashSet<String>()
        val today = todayIso()

        if (tvOk && tvJson.isNotBlank()) {
            try {
                val arr = JSONArray(tvJson)
                for (i in 0 until arr.length()) {
                    val show = arr.optJSONObject(i)?.optJSONObject("show") ?: continue
                    val name = show.optString("name").trim()
                    if (name.isEmpty()) continue
                    val k = normalizeTitleKey(name)
                    if (!seen.add(k)) continue
                    val webObj = show.optJSONObject("webChannel")
                    val netObj = show.optJSONObject("network")
                    val isWeb = webObj != null && webObj.optString("name").isNotBlank()
                    val activeNet = if (isWeb) webObj else netObj
                    val net = activeNet?.optString("name")?.takeIf { it.isNotBlank() } ?: "Streaming / TV"
                    val cc = activeNet?.optJSONObject("country")?.optString("code")?.trim()
                    val premiered = show.optString("premiered").take(10).ifEmpty { today }
                    val genresArr = show.optJSONArray("genres")
                    val genres = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
                    val imgObj = show.optJSONObject("image")
                    out.add(
                        SeriesLookupCandidate(
                            id = "tvmaze-${show.optInt("id", i)}",
                            title = name,
                            year = premiered.take(4).toIntOrNull(),
                            releaseDate = premiered,
                            episodeTitle = "Neue Folge / Serienstart",
                            provider = mapNetworkToProviderDe(net, isWebChannel = isWeb, countryCode = cc),
                            networkLabel = net,
                            genre = genres.take(2).joinToString(", ").ifEmpty { "Serie" },
                            synopsis = stripHtmlTags(show.optString("summary")).ifBlank { "$name ($net)." },
                            coverUrl = upscaleArtworkUrl(imgObj?.optString("original")?.ifBlank { imgObj.optString("medium") }),
                            seriesStatus = mapTvMazeStatus(show.optString("status")),
                            sourceLabel = "TVMaze Live"
                        )
                    )
                }
            } catch (_: Exception) {
            }
        }

        if (itOk && itJson.isNotBlank()) {
            try {
                val results = JSONObject(itJson).optJSONArray("results") ?: JSONArray()
                for (i in 0 until results.length()) {
                    val item = results.optJSONObject(i) ?: continue
                    val rawName = item.optString("collectionName").ifBlank { item.optString("artistName") }
                        .replace(Regex(",\\s*Staffel\\s*\\d+", RegexOption.IGNORE_CASE), "")
                        .trim()
                    if (rawName.isEmpty()) continue
                    val k = normalizeTitleKey(rawName)
                    if (!seen.add(k)) continue
                    val relDate = item.optString("releaseDate").take(10).ifEmpty { today }
                    out.add(
                        SeriesLookupCandidate(
                            id = "itunes-tv-${item.optLong("collectionId", i.toLong())}",
                            title = rawName,
                            year = relDate.take(4).toIntOrNull(),
                            releaseDate = relDate,
                            episodeTitle = item.optString("collectionName").ifBlank { "Staffel 1" },
                            provider = "Apple TV+",
                            networkLabel = "iTunes DE",
                            genre = item.optString("primaryGenreName").ifBlank { "Serie" },
                            synopsis = stripHtmlTags(item.optString("longDescription").ifBlank { item.optString("shortDescription") })
                                .ifBlank { "$rawName im Apple TV / iTunes Katalog." },
                            coverUrl = upscaleArtworkUrl(item.optString("artworkUrl100")),
                            sourceLabel = "Apple TV / iTunes DE"
                        )
                    )
                }
            } catch (_: Exception) {
            }
        }

        out.take(15)
    }

    private data class WikiSummary(val title: String, val extract: String, val coverUrl: String?)

    private suspend fun fetchWikipediaSummaryDe(query: String): WikiSummary? {
        val enc = URLEncoder.encode(query, "UTF-8")
        val (okSearch, searchText) = fetchExternalText(
            "https://de.wikipedia.org/w/api.php?action=opensearch&search=$enc&limit=1&namespace=0&format=json&origin=*",
            5000,
            "application/json"
        )
        if (!okSearch || searchText.isBlank()) return null
        return try {
            val arr = JSONArray(searchText)
            val titles = arr.optJSONArray(1)
            val pageTitle = titles?.optString(0)?.takeIf { it.isNotBlank() } ?: return null
            val pageEnc = URLEncoder.encode(pageTitle, "UTF-8").replace("+", "%20")
            val (okSum, sumText) = fetchExternalText(
                "https://de.wikipedia.org/api/rest_v1/page/summary/$pageEnc",
                5000,
                "application/json"
            )
            if (!okSum || sumText.isBlank()) return null
            val obj = JSONObject(sumText)
            val extract = obj.optString("extract").trim()
            if (extract.isEmpty()) return null
            val cover = obj.optJSONObject("originalimage")?.optString("source")?.takeIf { it.isNotBlank() }
                ?: obj.optJSONObject("thumbnail")?.optString("source")?.takeIf { it.isNotBlank() }
            WikiSummary(obj.optString("title", pageTitle), extract, cover)
        } catch (_: Exception) {
            null
        }
    }

    private suspend fun fetchTvMazeShowCovers(showId: Int): List<String> {
        val (ok, raw) = fetchExternalText("https://api.tvmaze.com/shows/$showId/images", 5000, "application/json")
        if (!ok || raw.isBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val list = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
                .sortedByDescending { obj ->
                    val typeScore = when (obj.optString("type")) {
                        "poster" -> 4
                        "banner" -> 1
                        else -> 2
                    }
                    typeScore + if (obj.optBoolean("main", false)) 3 else 0
                }
                .mapNotNull { obj ->
                    val res = obj.optJSONObject("resolutions")
                    upscaleArtworkUrl(
                        res?.optJSONObject("original")?.optString("url")?.takeIf { it.isNotBlank() }
                            ?: res?.optJSONObject("medium")?.optString("url")
                    )
                }
            dedupeCoverUrls(list, 10)
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun searchMediaMetadataOnline(query: String, kind: String): List<MediaOnlineSearchCandidate> = coroutineScope {
        val trimmed = query.trim()
        if (trimmed.length < 2) return@coroutineScope emptyList()

        if (kind == "series") {
            val seriesQuery = parseSeriesEpisodeInfo(trimmed).seriesTitle.ifBlank { cleanMediaTitleForLookup(trimmed).query }
            val enc = URLEncoder.encode(seriesQuery, "UTF-8")
            val tvJob = async { fetchExternalText("https://api.tvmaze.com/search/shows?q=$enc", 7000, "application/json") }
            val itJob = async { fetchExternalText("https://itunes.apple.com/search?term=$enc&country=de&entity=tvSeason&limit=8", 7000, "application/json") }
            val wikiJob = async { fetchWikipediaSummaryDe("$seriesQuery Fernsehserie") }

            val (tvOk, tvText) = tvJob.await()
            val (itOk, itText) = itJob.await()
            val wiki = wikiJob.await()

            val results = mutableListOf<MediaOnlineSearchCandidate>()
            val seenKeys = HashSet<String>()
            val itunesCovers = mutableListOf<String?>()

            if (itOk && itText.isNotBlank()) {
                try {
                    val arr = JSONObject(itText).optJSONArray("results") ?: JSONArray()
                    for (i in 0 until arr.length()) {
                        itunesCovers.add(upscaleArtworkUrl(arr.optJSONObject(i)?.optString("artworkUrl100")))
                    }
                } catch (_: Exception) {
                }
            }

            if (tvOk && tvText.isNotBlank()) {
                try {
                    val arr = JSONArray(tvText)
                    val firstShowId = arr.optJSONObject(0)?.optJSONObject("show")?.optInt("id", 0) ?: 0
                    val gallery = if (firstShowId > 0) fetchTvMazeShowCovers(firstShowId) else emptyList()
                    for (i in 0 until arr.length()) {
                        val show = arr.optJSONObject(i)?.optJSONObject("show") ?: continue
                        val name = show.optString("name").trim()
                        if (name.isEmpty()) continue
                        val yr = show.optString("premiered").take(4).toIntOrNull()
                        val key = "${normalizeTitleKey(name)}-${yr ?: ""}"
                        if (!seenKeys.add(key)) continue
                        val imgObj = show.optJSONObject("image")
                        val mainCover = upscaleArtworkUrl(imgObj?.optString("original")?.ifBlank { imgObj.optString("medium") })
                        val covers = dedupeCoverUrls(
                            listOf(mainCover) + (if (i == 0) gallery else emptyList()) + itunesCovers
                        )
                        val genresArr = show.optJSONArray("genres")
                        val genres = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
                        val net = show.optJSONObject("webChannel")?.optString("name")?.takeIf { it.isNotBlank() }
                            ?: show.optJSONObject("network")?.optString("name")?.takeIf { it.isNotBlank() }

                        results.add(
                            MediaOnlineSearchCandidate(
                                id = "tvmaze-${show.optInt("id", i)}",
                                title = name,
                                kind = "series",
                                year = yr,
                                releaseDate = show.optString("premiered").take(10).ifBlank { null },
                                genre = genres.take(2).joinToString(", ").ifEmpty { "Serie" },
                                synopsis = (if (i == 0) wiki?.extract else null)
                                    ?: stripHtmlTags(show.optString("summary")).ifBlank { "$name (${net ?: "TV/Streaming"})." },
                                coverUrl = covers.firstOrNull() ?: mainCover,
                                coverCandidates = covers,
                                studio = net,
                                seriesStatus = mapTvMazeStatus(show.optString("status")),
                                fsk = 12,
                                sourceLabel = "TVMaze"
                            )
                        )
                    }
                } catch (_: Exception) {
                }
            }

            if (results.isEmpty() && wiki != null) {
                val wCovers = dedupeCoverUrls(listOf(wiki.coverUrl) + itunesCovers)
                results.add(
                    MediaOnlineSearchCandidate(
                        id = "wiki-series-${System.currentTimeMillis()}",
                        title = wiki.title.ifBlank { seriesQuery },
                        kind = "series",
                        genre = "Serie",
                        synopsis = wiki.extract,
                        coverUrl = wCovers.firstOrNull(),
                        coverCandidates = wCovers,
                        sourceLabel = "Wikipedia DE"
                    )
                )
            }
            return@coroutineScope results.take(14)
        }

        // Movie lookup (iTunes DE + Wikipedia DE)
        val clean = cleanMediaTitleForLookup(trimmed)
        val qTerm = if (clean.yearHint != null) "${clean.query} ${clean.yearHint}" else clean.query
        val enc = URLEncoder.encode(qTerm, "UTF-8")
        val itJob = async { fetchExternalText("https://itunes.apple.com/search?term=$enc&country=de&media=movie&limit=10", 7000, "application/json") }
        val wikiJob = async { fetchWikipediaSummaryDe("${clean.query} Film") }
        val (itOk, itText) = itJob.await()
        val wiki = wikiJob.await()

        val results = mutableListOf<MediaOnlineSearchCandidate>()
        val allCovers = mutableListOf<String?>()
        if (itOk && itText.isNotBlank()) {
            try {
                val arr = JSONObject(itText).optJSONArray("results") ?: JSONArray()
                for (i in 0 until arr.length()) {
                    allCovers.add(upscaleArtworkUrl(arr.optJSONObject(i)?.optString("artworkUrl100")))
                }
                if (wiki?.coverUrl != null) allCovers.add(wiki.coverUrl)
                val dedupedAll = dedupeCoverUrls(allCovers, 14)

                val seenKeys = HashSet<String>()
                for (i in 0 until arr.length()) {
                    val hit = arr.optJSONObject(i) ?: continue
                    val title = hit.optString("trackName").trim()
                    if (title.isEmpty()) continue
                    val yr = hit.optString("releaseDate").take(4).toIntOrNull()
                    val artist = hit.optString("artistName").trim().ifBlank { null }
                    val key = "${normalizeTitleKey(title)}-${yr ?: ""}-${artist.orEmpty()}"
                    if (!seenKeys.add(key)) continue
                    val mainCover = upscaleArtworkUrl(hit.optString("artworkUrl100"))
                    val durMs = hit.optLong("trackTimeMillis", 0L)
                    val durMin = if (durMs > 0L) (durMs / 60000L).toInt().coerceAtLeast(5) else null

                    results.add(
                        MediaOnlineSearchCandidate(
                            id = "itunes-movie-${hit.optLong("trackId", i.toLong())}",
                            title = title,
                            kind = "movie",
                            year = yr,
                            releaseDate = hit.optString("releaseDate").take(10).ifBlank { null },
                            genre = hit.optString("primaryGenreName").ifBlank { "Film" },
                            synopsis = stripHtmlTags(hit.optString("longDescription").ifBlank { hit.optString("shortDescription") })
                                .ifBlank { (if (results.isEmpty()) wiki?.extract else null).orEmpty() }
                                .ifBlank { "$title${artist?.let { " · Regie: $it" } ?: ""}." },
                            coverUrl = mainCover,
                            coverCandidates = dedupeCoverUrls(listOf(mainCover) + dedupedAll, 14),
                            director = artist,
                            durationMinutes = durMin,
                            sourceLabel = "iTunes DE"
                        )
                    )
                }
            } catch (_: Exception) {
            }
        }

        if (wiki != null) {
            val wCovers = dedupeCoverUrls(listOf(wiki.coverUrl) + allCovers, 14)
            results.add(
                MediaOnlineSearchCandidate(
                    id = "wiki-movie-${System.currentTimeMillis()}",
                    title = wiki.title.replace(Regex("\\s*\\(Film\\)\\s*$", RegexOption.IGNORE_CASE), "").trim(),
                    kind = "movie",
                    genre = "Film",
                    synopsis = wiki.extract,
                    coverUrl = wCovers.firstOrNull(),
                    coverCandidates = wCovers,
                    sourceLabel = "Wikipedia DE"
                )
            )
        }
        results.take(14)
    }

    suspend fun enrichNasItemFromInternet(item: NasMediaItem): NasMediaItem = coroutineScope {
        val isSeries = item.kind == MediaKind.SERIES
        val rawSeriesTitle = if (isSeries) {
            parseSeriesEpisodeInfo(item.title.ifBlank { item.uploadedFileName ?: "" }, item.nasPath).seriesTitle
        } else ""
        val clean = cleanMediaTitleForLookup(if (isSeries) rawSeriesTitle.ifBlank { item.title } else item.title)
        if (clean.query.length < 2) return@coroutineScope item

        val needsCover = item.customCoverUrl.isNullOrBlank() && isPlaceholderCoverUrl(item.coverUrl, item.coverKey)
        val needsSynopsis = item.synopsis.isBlank() ||
            item.synopsis.startsWith("Beim NAS-Ordnerscan") ||
            item.synopsis.startsWith("Beim Live-NAS-Ordnerscan") ||
            item.synopsis.startsWith("Direkt auf das NAS hochgeladene") ||
            item.synopsis.startsWith("Serie „")
        val needsMoreCovers = item.coverCandidates.isNullOrEmpty()
        if (!needsCover && !needsSynopsis && !needsMoreCovers) return@coroutineScope item

        val enc = URLEncoder.encode(clean.query, "UTF-8")

        if (isSeries) {
            val (okShow, rawShow) = fetchExternalText("https://api.tvmaze.com/singlesearch/shows?q=$enc&embed=cast", 6500, "application/json")
            val showObj = if (okShow && rawShow.isNotBlank()) runCatching { JSONObject(rawShow) }.getOrNull() else null
            val showId = showObj?.optInt("id", 0) ?: 0
            val wikiJob = async { if (needsSynopsis) fetchWikipediaSummaryDe("${clean.query} Fernsehserie") else null }
            val galleryJob = async { if (showId > 0) fetchTvMazeShowCovers(showId) else emptyList() }
            val wiki = wikiJob.await()
            val gallery = galleryJob.await()

            val showImg = showObj?.optJSONObject("image")?.let { img ->
                upscaleArtworkUrl(img.optString("original").ifBlank { img.optString("medium") })
            }
            val candidates = dedupeCoverUrls(
                listOf(item.customCoverUrl) + item.coverCandidates.orEmpty() + listOf(showImg) + gallery + listOf(wiki?.coverUrl)
            )
            if (showObj != null) {
                val castNames = showObj.optJSONObject("_embedded")?.optJSONArray("cast")?.let { arr ->
                    (0 until arr.length()).mapNotNull { arr.optJSONObject(it)?.optJSONObject("person")?.optString("name")?.trim()?.takeIf { n -> n.isNotBlank() } }.take(5)
                } ?: item.cast
                val genresArr = showObj.optJSONArray("genres")
                val genres = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
                val yr = showObj.optString("premiered").take(4).toIntOrNull()
                return@coroutineScope item.copy(
                    title = showObj.optString("name").ifBlank { item.title },
                    coverUrl = if (needsCover) candidates.firstOrNull() ?: item.coverUrl else item.coverUrl,
                    coverCandidates = candidates.ifEmpty { item.coverCandidates },
                    genre = genres.take(2).joinToString(", ").ifEmpty { item.genre },
                    year = if (yr != null && yr > 1920) yr else item.year,
                    releaseDate = showObj.optString("premiered").take(10).ifBlank { item.releaseDate },
                    synopsis = wiki?.extract ?: stripHtmlTags(showObj.optString("summary")).ifBlank { item.synopsis },
                    cast = castNames,
                    seriesStatus = mapTvMazeStatus(showObj.optString("status"))
                )
            }
            if (wiki != null || candidates.isNotEmpty()) {
                return@coroutineScope item.copy(
                    coverUrl = if (needsCover) candidates.firstOrNull() ?: item.coverUrl else item.coverUrl,
                    coverCandidates = candidates.ifEmpty { item.coverCandidates },
                    synopsis = wiki?.extract ?: item.synopsis
                )
            }
            return@coroutineScope item
        }

        if (item.kind == MediaKind.MUSIC) {
            val (ok, raw) = fetchExternalText("https://itunes.apple.com/search?term=$enc&country=de&media=music&limit=5", 6500, "application/json")
            if (ok && raw.isNotBlank()) {
                val arr = runCatching { JSONObject(raw).optJSONArray("results") }.getOrNull()
                val hit = arr?.optJSONObject(0)
                if (hit != null) {
                    val candidates = dedupeCoverUrls(
                        listOf(item.customCoverUrl) + item.coverCandidates.orEmpty() +
                            (0 until arr.length()).map { upscaleArtworkUrl(arr.optJSONObject(it)?.optString("artworkUrl100")) }
                    )
                    val track = hit.optString("trackName").trim()
                    val artist = hit.optString("artistName").trim()
                    val durMs = hit.optLong("trackTimeMillis", 0L)
                    return@coroutineScope item.copy(
                        title = if (artist.isNotBlank() && track.isNotBlank()) "$artist – $track" else track.ifBlank { item.title },
                        coverUrl = if (needsCover) candidates.firstOrNull() ?: item.coverUrl else item.coverUrl,
                        coverCandidates = candidates.ifEmpty { item.coverCandidates },
                        genre = hit.optString("primaryGenreName").ifBlank { item.genre },
                        director = artist.ifBlank { item.director },
                        studio = hit.optString("collectionName").ifBlank { item.studio },
                        totalDurationMinutes = if (durMs > 0) (durMs / 60000L).toInt().coerceAtLeast(1) else item.totalDurationMinutes,
                        synopsis = if (needsSynopsis) "${track.ifBlank { clean.query }} von ${artist.ifBlank { "Unbekannt" }}." else item.synopsis
                    )
                }
            }
            return@coroutineScope item
        }

        if (item.kind == MediaKind.MOVIE || item.kind == MediaKind.VIDEO) {
            val qTerm = if (clean.yearHint != null) "${clean.query} ${clean.yearHint}" else clean.query
            val qEnc = URLEncoder.encode(qTerm, "UTF-8")
            val itJob = async { fetchExternalText("https://itunes.apple.com/search?term=$qEnc&country=de&media=movie&limit=6", 6500, "application/json") }
            val wikiJob = async { fetchWikipediaSummaryDe(clean.query) }
            val (itOk, itText) = itJob.await()
            val wiki = wikiJob.await()

            val arr = if (itOk && itText.isNotBlank()) runCatching { JSONObject(itText).optJSONArray("results") }.getOrNull() else null
            val hit = arr?.optJSONObject(0)
            val candidates = dedupeCoverUrls(
                listOf(item.customCoverUrl) + item.coverCandidates.orEmpty() +
                    (0 until (arr?.length() ?: 0)).map { upscaleArtworkUrl(arr?.optJSONObject(it)?.optString("artworkUrl100")) } +
                    listOf(wiki?.coverUrl)
            )
            if (hit != null || wiki != null || candidates.isNotEmpty()) {
                val yr = hit?.optString("releaseDate")?.take(4)?.toIntOrNull() ?: clean.yearHint ?: item.year
                val durMs = hit?.optLong("trackTimeMillis", 0L) ?: 0L
                val syn = hit?.let { stripHtmlTags(it.optString("longDescription").ifBlank { it.optString("shortDescription") }) }
                    ?.takeIf { it.isNotBlank() }
                    ?: wiki?.extract
                    ?: item.synopsis
                return@coroutineScope item.copy(
                    title = hit?.optString("trackName")?.takeIf { it.isNotBlank() } ?: clean.query,
                    coverUrl = if (needsCover) candidates.firstOrNull() ?: item.coverUrl else item.coverUrl,
                    coverCandidates = candidates.ifEmpty { item.coverCandidates },
                    genre = hit?.optString("primaryGenreName")?.takeIf { it.isNotBlank() } ?: item.genre,
                    year = if (yr > 1920) yr else item.year,
                    releaseDate = hit?.optString("releaseDate")?.take(10)?.ifBlank { item.releaseDate } ?: item.releaseDate,
                    director = hit?.optString("artistName")?.takeIf { it.isNotBlank() } ?: item.director,
                    totalDurationMinutes = if (durMs > 0) (durMs / 60000L).toInt().coerceAtLeast(5) else item.totalDurationMinutes,
                    synopsis = syn
                )
            }
        }
        item
    }

    suspend fun enrichCatalogBatch(items: List<NasMediaItem>, maxItems: Int = 24): Pair<List<NasMediaItem>, Int> = coroutineScope {
        val candidates = items.filter { item ->
            if (item.kind == MediaKind.IMAGE || item.kind == MediaKind.OTHER) return@filter false
            val needsCover = item.customCoverUrl.isNullOrBlank() && isPlaceholderCoverUrl(item.coverUrl, item.coverKey)
            val needsSynopsis = item.synopsis.isBlank() ||
                item.synopsis.startsWith("Beim NAS-Ordnerscan") ||
                item.synopsis.startsWith("Beim Live-NAS-Ordnerscan") ||
                item.synopsis.startsWith("Direkt auf das NAS hochgeladene") ||
                item.synopsis.startsWith("Serie „")
            needsCover || needsSynopsis
        }.sortedBy { item ->
            when (item.kind) {
                MediaKind.SERIES -> 0
                MediaKind.MOVIE -> 1
                MediaKind.MUSIC -> 2
                else -> 3
            }
        }.take(maxItems)

        if (candidates.isEmpty()) return@coroutineScope items to 0

        val updatedMap = HashMap<String, NasMediaItem>()
        for (chunk in candidates.chunked(4)) {
            val enriched = chunk.map { item -> async { runCatching { enrichNasItemFromInternet(item) }.getOrDefault(item) } }.awaitAll()
            chunk.zip(enriched).forEach { (orig, next) ->
                if (next != orig) updatedMap[orig.id] = next
            }
        }
        if (updatedMap.isEmpty()) return@coroutineScope items to 0
        items.map { updatedMap[it.id] ?: it } to updatedMap.size
    }
}
