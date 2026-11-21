package de.entencenter.app.data

import de.entencenter.app.R
import de.entencenter.app.model.EpisodeInfo
import de.entencenter.app.model.MediaKind
import de.entencenter.app.model.NasMediaItem
import de.entencenter.app.model.NasSeriesEpisode
import java.text.Normalizer
import java.util.Locale
import kotlin.math.max

object MediaGrouping {

    private val IMAGE_EXT_REGEX =
        Regex("\\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif|tiff|tif|svg)$", RegexOption.IGNORE_CASE)
    private val AUDIO_EXT_REGEX =
        Regex("\\.(mp3|flac|wav|ogg|oga|m4a|aac|opus|wma|m4b|alac|aiff|aif|mka|amr|mid|midi|ac3|dts|ape|wv)$", RegexOption.IGNORE_CASE)
    private val VIDEO_EXT_REGEX =
        Regex("\\.(mp4|mkv|webm|mov|avi|m4v|ts|m2ts|mts|mpg|mpeg|wmv|flv|f4v|3gp|3g2|ogv|vob|asf|divx|rmvb|m3u8|m3u|iso)$", RegexOption.IGNORE_CASE)
    private val DOC_EXT_REGEX =
        Regex("\\.(pdf|epub|txt|srt|vtt|ass|ssa)$", RegexOption.IGNORE_CASE)

    private val SERIES_FILE_REGEX = Regex(
        "(?:^|[\\s._(-])(?:s\\d{1,2}\\s*[._-]?\\s*e\\d{1,3}|ep?\\s*\\d{1,3}(?=\\b|[\\s._-])|\\d{1,2}x\\d{1,3})(?:$|[\\s._)-])|\\b(?:staffel|season)\\s*\\d+\\b|\\b(?:episode|folge)\\s*\\d+\\b",
        RegexOption.IGNORE_CASE
    )
    private val SERIES_DIR_REGEX = Regex(
        "/(?:serien|series|tv[\\s._-]?shows?|tv[\\s._-]?serien|anime|doku[\\s._-]?serien|staffel[\\s._-]*\\d*|season[\\s._-]*\\d*|s\\d{1,2})(?:/|$)",
        RegexOption.IGNORE_CASE
    )
    private val SHORT_VIDEO_DIR_REGEX = Regex(
        "/(?:clips?|shorts?|reels?|camera|kamera|dcim|whatsapp(?:\\s+video)?|handy|privat|homevideo|sample|trailer|musikvideos?|music[\\s._-]?videos?)(?:/|$)",
        RegexOption.IGNORE_CASE
    )
    private val SHORT_VIDEO_FILE_REGEX = Regex(
        "(?:^|[\\s._-])(?:sample|trailer|teaser|whatsapp|vid[-_]\\d{8}|pxl[-_]\\d{8}|img[-_]\\d{4}|mov[-_]\\d{4}|dsc[-_]\\d{4})(?:$|[\\s._-])",
        RegexOption.IGNORE_CASE
    )
    private val SEASON_FOLDER_REGEX =
        Regex("^(?:staffel|season|st\\.?)\\s*0*(\\d{1,2})$|^s0*(\\d{1,2})$", RegexOption.IGNORE_CASE)

    private val GENERIC_ROOT_FOLDERS = setOf(
        "", "fritz", "fritz.nas", "fritz!nas", "nas", "usb", "hdd", "ssd", "disk", "platte",
        "medien", "media", "serien", "series", "tv", "tv shows", "tv-shows", "tv serien",
        "tv-serien", "filme", "movies", "film", "videos", "video", "anime", "downloads",
        "download", "share", "shared", "extras", "bonus", "specials"
    )

    fun coverKeyToDrawableRes(key: String?): Int? = when (key?.trim()) {
        "duckMascot" -> R.drawable.duck_mascot
        "assistantAvatar" -> R.drawable.assistant_duck_avatar
        "posterDarkMatter" -> R.drawable.poster_dark_matter
        "posterNordicCrime" -> R.drawable.poster_nordic_crime
        "posterCyberBerlin" -> R.drawable.poster_cyber_berlin
        "posterAlpineDoc" -> R.drawable.poster_alpine_doc
        "stillSchattenwald" -> R.drawable.still_schattenwald
        "stillNordsee" -> R.drawable.still_nordsee
        "stillFrankfurt" -> R.drawable.still_frankfurt
        "stillGrenzgrat" -> R.drawable.still_grenzgrat
        "stillElbe" -> R.drawable.still_elbe
        "coverNasBilder" -> R.drawable.cover_nas_bilder
        "coverNasMusik" -> R.drawable.cover_nas_musik
        "coverNasVideo" -> R.drawable.cover_nas_video
        "coverNasSonstiges" -> R.drawable.cover_nas_sonstiges
        else -> null
    }

    fun defaultCoverKeyForKind(kind: MediaKind): String = when (kind) {
        MediaKind.SERIES -> "posterCyberBerlin"
        MediaKind.MOVIE -> "posterDarkMatter"
        MediaKind.IMAGE -> "coverNasBilder"
        MediaKind.MUSIC -> "coverNasMusik"
        MediaKind.VIDEO -> "coverNasVideo"
        MediaKind.OTHER -> "coverNasSonstiges"
    }

    fun isPlaceholderCoverUrl(url: String?, coverKey: String? = null): Boolean {
        val trimmed = url?.trim().orEmpty()
        if (trimmed.isEmpty()) return true
        if (trimmed.startsWith("drawable://")) return true
        if (trimmed.startsWith("content://") || trimmed.startsWith("file://")) return false
        if (trimmed.contains("mzstatic.com") || trimmed.contains("tvmaze.com") || trimmed.contains("wikimedia.org")) {
            return false
        }
        return Regex(
            "/assets/|poster_dark_matter|poster_cyber_berlin|poster_nordic_crime|poster_alpine_doc|cover_nas_|duck_mascot",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(trimmed)
    }

    fun classifyMediaKind(
        fileName: String,
        dirPath: String = "",
        currentKind: MediaKind? = null,
        manualKindLock: Boolean = false
    ): MediaKind {
        if (manualKindLock && currentKind != null) return currentKind
        val cleanName = fileName.trim()
        val cleanDir = "/${dirPath.replace('\\', '/').trim('/')}/"

        if (IMAGE_EXT_REGEX.containsMatchIn(cleanName)) return MediaKind.IMAGE
        if (AUDIO_EXT_REGEX.containsMatchIn(cleanName)) return MediaKind.MUSIC
        if (DOC_EXT_REGEX.containsMatchIn(cleanName)) return MediaKind.OTHER

        val isVideoOrTyped = VIDEO_EXT_REGEX.containsMatchIn(cleanName) ||
            (!cleanName.contains('.') && currentKind in setOf(MediaKind.MOVIE, MediaKind.SERIES, MediaKind.VIDEO))
        if (isVideoOrTyped) {
            if (SERIES_FILE_REGEX.containsMatchIn(cleanName) || SERIES_DIR_REGEX.containsMatchIn(cleanDir)) {
                return MediaKind.SERIES
            }
            if (currentKind == MediaKind.SERIES) return MediaKind.SERIES
            if (SHORT_VIDEO_DIR_REGEX.containsMatchIn(cleanDir) || SHORT_VIDEO_FILE_REGEX.containsMatchIn(cleanName)) {
                return MediaKind.VIDEO
            }
            return MediaKind.MOVIE
        }
        return currentKind ?: MediaKind.OTHER
    }

    fun cleanSeriesOrMovieName(raw: String): String {
        var s = raw.trim()
        s = s.replace(
            Regex("\\.(mp4|mkv|webm|mov|avi|m4v|ts|m2ts|mts|mpg|mpeg|wmv|flv|f4v|3gp|3g2|ogv|vob|asf|divx|rmvb|m3u8|m3u|iso|mp3|flac|wav|ogg|oga|m4a|aac|opus|wma|m4b|alac|aiff|aif|mka|amr|mid|midi|ac3|dts|ape|wv|jpg|jpeg|png|webp|gif|bmp|heic|heif|avif|tiff|tif|svg|pdf|epub|txt|srt|vtt|ass|ssa)$", RegexOption.IGNORE_CASE),
            ""
        )
        s = s.replace(
            Regex("\\[[^\\]]*]|\\([^)]*(?:1080p|720p|2160p|4k|x264|x265|hevc|bluray|web|german|dl|dubbed|subbed)[^)]*\\)", RegexOption.IGNORE_CASE),
            " "
        )
        s = s.replace(Regex("[._]+"), " ")
        s = s.replace(
            Regex("\\b(2160p|1080p|720p|480p|576p|4k|uhd|hdr|hdr10|dolby|atmos|vision|bluray|blu-ray|bdrip|brrip|dvdrip|webrip|web-dl|webdl|hdtv|hdrip|remux|x264|x265|h264|h265|hevc|avc|vp9|av1|xvid|divx|aac|ac3|eac3|dts|dts-hd|truehd|flac|mp3|german|deutsch|eng|english|multi|dual|dl|subbed|dubbed|uncut|extended|directors\\s*cut|proper|repack|internal)\\b", RegexOption.IGNORE_CASE),
            " "
        )
        s = s.replace(Regex("\\s*[-–]+\\s*$"), "").replace(Regex("\\s+"), " ").trim()
        return s
    }

    fun normalizeTitleKey(title: String): String {
        val nfkd = Normalizer.normalize(title.lowercase(Locale.ROOT), Normalizer.Form.NFKD)
        return nfkd
            .replace(Regex("[\\p{InCombiningDiacriticalMarks}]"), "")
            .replace(Regex("[^a-z0-9]+"), " ")
            .trim()
    }

    fun normalizeSeriesGroupKey(title: String): String {
        val nfkd = Normalizer.normalize(title.lowercase(Locale.ROOT), Normalizer.Form.NFKD)
        return nfkd
            .replace(Regex("[\\p{InCombiningDiacriticalMarks}]"), "")
            .replace(Regex("\\b(?:19|20)\\d{2}\\b"), " ")
            .replace(Regex("[^a-z0-9]+"), " ")
            .trim()
    }

    data class CleanLookupQuery(
        val query: String,
        val yearHint: Int? = null,
        val seasonHint: Int? = null,
        val episodeHint: Int? = null
    )

    fun cleanMediaTitleForLookup(rawTitleOrFile: String): CleanLookupQuery {
        var s = rawTitleOrFile.trim()
        s = s.replace(Regex("\\.[a-z0-9]{2,5}$", RegexOption.IGNORE_CASE), "")
        var seasonHint: Int? = null
        var episodeHint: Int? = null

        val seMatch = Regex("(?:^|[\\s._-])s(\\d{1,2})e(\\d{1,2})(?:$|[\\s._-])", RegexOption.IGNORE_CASE).find(s)
        if (seMatch != null) {
            seasonHint = seMatch.groupValues[1].toIntOrNull()
            episodeHint = seMatch.groupValues[2].toIntOrNull()
            s = s.substring(0, seMatch.range.first).trim().ifEmpty { s.replace(seMatch.value, " ") }
        } else {
            val xMatch = Regex("(?:^|[\\s._-])(\\d{1,2})x(\\d{1,2})(?:$|[\\s._-])", RegexOption.IGNORE_CASE).find(s)
            if (xMatch != null) {
                seasonHint = xMatch.groupValues[1].toIntOrNull()
                episodeHint = xMatch.groupValues[2].toIntOrNull()
                s = s.substring(0, xMatch.range.first).trim().ifEmpty { s.replace(xMatch.value, " ") }
            }
        }

        var yearHint: Int? = null
        val yearMatches = Regex("(?:^|[\\s._(\\[-])((?:19|20)\\d{2})(?=$|[\\s._)\\]-])").findAll(s).toList()
        if (yearMatches.isNotEmpty()) {
            val lastYr = yearMatches.last().groupValues[1].toIntOrNull()
            if (lastYr != null && lastYr in 1920..2035) {
                yearHint = lastYr
                s = s.replace(yearMatches.last().value, " ")
            }
        }

        s = s.replace(Regex("^\\d{1,3}\\s*[-._)]\\s+"), "")
        val cleaned = cleanSeriesOrMovieName(s)
        return CleanLookupQuery(
            query = cleaned.ifEmpty { rawTitleOrFile },
            yearHint = yearHint,
            seasonHint = seasonHint,
            episodeHint = episodeHint
        )
    }

    data class ParsedSeriesEpisodeInfo(
        val seriesTitle: String,
        val seriesFolderPath: String,
        val season: Int,
        val episode: Int,
        val episodeTitle: String
    )

    private data class SeriesFolderContext(
        val seriesTitleFromFolder: String,
        val seasonFromFolder: Int?,
        val seriesFolderPath: String
    )

    private fun getSeriesFolderContext(nasPath: String?): SeriesFolderContext {
        val clean = (nasPath ?: "").replace('\\', '/').trim()
        val segments = clean.split('/').filter { it.isNotBlank() }
        if (segments.size <= 1) return SeriesFolderContext("", null, "/")
        val dirSegments = segments.dropLast(1)
        var seasonFromFolder: Int? = null
        var seriesIdx = dirSegments.size - 1

        val lastDir = dirSegments[seriesIdx]
        val seasonMatch = SEASON_FOLDER_REGEX.find(lastDir)
        if (seasonMatch != null) {
            val sNum = (seasonMatch.groupValues[1].ifEmpty { seasonMatch.groupValues[2] }).toIntOrNull() ?: 1
            seasonFromFolder = max(1, sNum)
            seriesIdx -= 1
        }

        while (seriesIdx >= 0) {
            val cand = dirSegments[seriesIdx].trim()
            val lower = cand.lowercase(Locale.ROOT)
            if (
                SEASON_FOLDER_REGEX.matches(cand) ||
                GENERIC_ROOT_FOLDERS.contains(lower) ||
                Regex("^usb[-_\\s]?\\d*$", RegexOption.IGNORE_CASE).matches(lower) ||
                Regex("^sandisk|verbatim|toshiba|seagate|western|wd", RegexOption.IGNORE_CASE).containsMatchIn(lower)
            ) {
                seriesIdx -= 1
                continue
            }
            val cleanedFolder = cleanSeriesOrMovieName(cand)
            if (cleanedFolder.length >= 2) {
                return SeriesFolderContext(
                    seriesTitleFromFolder = cleanedFolder,
                    seasonFromFolder = seasonFromFolder,
                    seriesFolderPath = "/${dirSegments.take(seriesIdx + 1).joinToString("/")}"
                )
            }
            seriesIdx -= 1
        }
        val fallbackDir = dirSegments.getOrElse(max(0, dirSegments.size - if (seasonFromFolder != null) 2 else 1)) { "" }
        return SeriesFolderContext(
            seriesTitleFromFolder = cleanSeriesOrMovieName(fallbackDir),
            seasonFromFolder = seasonFromFolder,
            seriesFolderPath = "/${dirSegments.joinToString("/")}"
        )
    }

    fun parseSeriesEpisodeInfo(fileNameOrTitle: String, nasPath: String? = null): ParsedSeriesEpisodeInfo {
        val rawBase = (nasPath?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
            ?: fileNameOrTitle.ifBlank { "Unbekannte Serie" }).trim()
        val stem = rawBase.replace(Regex("\\.[a-z0-9]{2,5}$", RegexOption.IGNORE_CASE), "")
        val folderCtx = getSeriesFolderContext(nasPath)

        var season = folderCtx.seasonFromFolder ?: 1
        var episode = 1
        val rawSeriesPart: String
        val rawEpisodePart: String

        val seMatch = Regex("(?:^|[\\s._-])s(\\d{1,2})\\s*[._-]?\\s*e(\\d{1,3})(?:$|[\\s._-])", RegexOption.IGNORE_CASE).find(stem)
        val xMatch = if (seMatch == null) Regex("(?:^|[\\s._-])(\\d{1,2})x(\\d{1,3})(?:$|[\\s._-])", RegexOption.IGNORE_CASE).find(stem) else null
        val wordMatch = if (seMatch == null && xMatch == null) {
            Regex("(?:staffel|season)\\s*(\\d{1,2})\\D{0,12}(?:folge|episode|ep\\.?)[\\s]*(\\d{1,3})", RegexOption.IGNORE_CASE).find(stem)
        } else null
        val epOnlyMatch = if (seMatch == null && xMatch == null && wordMatch == null) {
            Regex("(?:^|[\\s._-])(?:folge|episode|ep\\.?)\\s*0*(\\d{1,3})(?:$|[\\s._-])", RegexOption.IGNORE_CASE).find(stem)
        } else null
        val leadNumMatch = if (seMatch == null && xMatch == null && wordMatch == null && epOnlyMatch == null) {
            Regex("^0*(\\d{1,3})\\s*[-._)]\\s+(.+)$", RegexOption.IGNORE_CASE).find(stem)
        } else null

        when {
            seMatch != null -> {
                season = max(1, seMatch.groupValues[1].toIntOrNull() ?: 1)
                episode = max(1, seMatch.groupValues[2].toIntOrNull() ?: 1)
                rawSeriesPart = stem.substring(0, seMatch.range.first)
                rawEpisodePart = stem.substring(seMatch.range.last + 1)
            }
            xMatch != null -> {
                season = max(1, xMatch.groupValues[1].toIntOrNull() ?: 1)
                episode = max(1, xMatch.groupValues[2].toIntOrNull() ?: 1)
                rawSeriesPart = stem.substring(0, xMatch.range.first)
                rawEpisodePart = stem.substring(xMatch.range.last + 1)
            }
            wordMatch != null -> {
                season = max(1, wordMatch.groupValues[1].toIntOrNull() ?: 1)
                episode = max(1, wordMatch.groupValues[2].toIntOrNull() ?: 1)
                rawSeriesPart = stem.substring(0, wordMatch.range.first)
                rawEpisodePart = stem.substring(wordMatch.range.last + 1)
            }
            epOnlyMatch != null -> {
                episode = max(1, epOnlyMatch.groupValues[1].toIntOrNull() ?: 1)
                rawSeriesPart = stem.substring(0, epOnlyMatch.range.first)
                rawEpisodePart = stem.substring(epOnlyMatch.range.last + 1)
            }
            leadNumMatch != null -> {
                episode = max(1, leadNumMatch.groupValues[1].toIntOrNull() ?: 1)
                rawSeriesPart = ""
                rawEpisodePart = leadNumMatch.groupValues[2]
            }
            else -> {
                rawSeriesPart = stem
                rawEpisodePart = ""
            }
        }

        var cleanedSeries = cleanSeriesOrMovieName(rawSeriesPart)
            .replace(Regex("\\b(?:19|20)\\d{2}$"), "")
            .trim()

        if (
            cleanedSeries.length < 2 ||
            SEASON_FOLDER_REGEX.matches(cleanedSeries) ||
            Regex("^(?:folge|episode|ep)\\s*\\d*$", RegexOption.IGNORE_CASE).matches(cleanedSeries) ||
            Regex("^\\d+$").matches(cleanedSeries)
        ) {
            cleanedSeries = folderCtx.seriesTitleFromFolder
                .ifBlank { cleanSeriesOrMovieName(fileNameOrTitle) }
                .ifBlank { "Unbekannte Serie" }
        }

        cleanedSeries = cleanedSeries
            .replace(Regex("\\s*[-–]?\\s*(?:staffel|season)\\s*\\d+\\s*$", RegexOption.IGNORE_CASE), "")
            .trim()
            .ifBlank { cleanedSeries }

        val cleanedEpTitle = cleanSeriesOrMovieName(rawEpisodePart)
            .replace(Regex("^[-–:.\\s]+"), "")
            .trim()

        return ParsedSeriesEpisodeInfo(
            seriesTitle = cleanedSeries,
            seriesFolderPath = folderCtx.seriesFolderPath,
            season = season,
            episode = episode,
            episodeTitle = if (cleanedEpTitle.length >= 2) cleanedEpTitle else "Folge $episode"
        )
    }

    private fun stableSeriesId(seriesKey: String): String {
        val hash = seriesKey.hashCode().toUInt().toString(36)
        val slug = seriesKey.replace(Regex("\\s+"), "-").take(28).ifEmpty { "serie" }
        return "nas-series-$slug-$hash"
    }

    fun formatBytesCompact(bytes: Long): String {
        if (bytes <= 0L) return "0 KB"
        val gb = 1024.0 * 1024.0 * 1024.0
        val mb = 1024.0 * 1024.0
        return when {
            bytes >= gb -> String.format(Locale.GERMAN, "%.2f GB", bytes / gb)
            bytes >= mb -> String.format(Locale.GERMAN, "%.1f MB", bytes / mb)
            else -> "${max(1L, bytes / 1024L)} KB"
        }
    }

    private fun isGenericScanSynopsis(synopsis: String?): Boolean {
        val s = synopsis?.trim().orEmpty()
        if (s.isEmpty()) return true
        return s.startsWith("Beim NAS-Ordnerscan") ||
            s.startsWith("Beim Live-NAS-Ordnerscan") ||
            s.startsWith("Direkt auf das NAS hochgeladene")
    }

    private class SeriesBucket(
        val canonicalKey: String,
        val seriesTitle: String,
        var baseItem: NasMediaItem
    ) {
        val episodesByKey = LinkedHashMap<String, NasSeriesEpisode>()
        val coverPool = LinkedHashSet<String>()
        val bytesMap = LinkedHashMap<String, Long>()
    }

    fun groupAndNormalizeNasCatalog(rawItems: List<NasMediaItem>): List<NasMediaItem> {
        if (rawItems.isEmpty()) return emptyList()

        val folderToCanonicalKey = HashMap<String, String>()
        val existingSeriesEntries = mutableListOf<NasMediaItem>()
        val flatSeriesEntries = mutableListOf<NasMediaItem>()
        val nonSeriesByPath = LinkedHashMap<String, NasMediaItem>()

        for (raw in rawItems) {
            val fileName = raw.uploadedFileName ?: raw.nasPath.substringAfterLast('/').ifEmpty { raw.title }
            val dirPath = raw.nasPath.substringBeforeLast('/', "")
            val nextKind = classifyMediaKind(fileName, dirPath, raw.kind, raw.manualKindLock == true)
            val normalizedItem = if (nextKind != raw.kind) {
                raw.copy(
                    kind = nextKind,
                    coverKey = raw.coverKey ?: defaultCoverKeyForKind(nextKind)
                )
            } else {
                raw
            }

            if (normalizedItem.kind == MediaKind.SERIES) {
                if (!normalizedItem.episodes.isNullOrEmpty()) {
                    existingSeriesEntries.add(normalizedItem)
                    val key = normalizeSeriesGroupKey(normalizedItem.title)
                    if (key.isNotEmpty()) {
                        normalizedItem.episodes.forEach { ep ->
                            val folder = getSeriesFolderContext(ep.nasPath).seriesFolderPath.lowercase(Locale.ROOT)
                            if (folder.isNotEmpty() && folder != "/" && !GENERIC_ROOT_FOLDERS.contains(folder.replace("/", ""))) {
                                folderToCanonicalKey[folder] = key
                            }
                        }
                        if (normalizedItem.nasPath.isNotEmpty()) {
                            val folder = getSeriesFolderContext(normalizedItem.nasPath).seriesFolderPath.lowercase(Locale.ROOT)
                            if (folder.isNotEmpty() && folder != "/" && !GENERIC_ROOT_FOLDERS.contains(folder.replace("/", ""))) {
                                folderToCanonicalKey[folder] = key
                            }
                        }
                    }
                } else {
                    flatSeriesEntries.add(normalizedItem)
                }
            } else {
                val pathKey = (normalizedItem.nasPath.ifEmpty { normalizedItem.id }).lowercase(Locale.ROOT)
                nonSeriesByPath.putIfAbsent(pathKey, normalizedItem)
            }
        }

        val groups = LinkedHashMap<String, SeriesBucket>()

        fun ensureBucket(key: String, title: String, seed: NasMediaItem): SeriesBucket {
            groups[key]?.let { return it }
            val bucket = SeriesBucket(key, title, seed)
            seed.customCoverUrl?.takeIf { it.isNotBlank() }?.let { bucket.coverPool.add(it) }
            if (!isPlaceholderCoverUrl(seed.coverUrl, seed.coverKey)) bucket.coverPool.add(seed.coverUrl)
            seed.coverCandidates?.filter { it.isNotBlank() }?.forEach { bucket.coverPool.add(it) }
            groups[key] = bucket
            return bucket
        }

        for (seriesItem in existingSeriesEntries) {
            val key = normalizeSeriesGroupKey(seriesItem.title).ifEmpty { seriesItem.id.lowercase(Locale.ROOT) }
            val bucket = ensureBucket(key, seriesItem.title, seriesItem)
            if (isGenericScanSynopsis(bucket.baseItem.synopsis) && !isGenericScanSynopsis(seriesItem.synopsis)) {
                bucket.baseItem = seriesItem
            }
            if (seriesItem.inWatchlist) bucket.baseItem = bucket.baseItem.copy(inWatchlist = true)
            if (!seriesItem.customCoverUrl.isNullOrBlank() && bucket.baseItem.customCoverUrl.isNullOrBlank()) {
                bucket.baseItem = bucket.baseItem.copy(
                    customCoverUrl = seriesItem.customCoverUrl,
                    coverUrl = seriesItem.customCoverUrl
                )
            }
            seriesItem.customCoverUrl?.let { bucket.coverPool.add(it) }
            if (!isPlaceholderCoverUrl(seriesItem.coverUrl, seriesItem.coverKey)) {
                bucket.coverPool.add(seriesItem.coverUrl)
            }
            seriesItem.coverCandidates?.forEach { bucket.coverPool.add(it) }

            seriesItem.episodes.orEmpty().forEach { ep ->
                val epKey = ep.nasPath.ifEmpty { "s${ep.season}e${ep.episode}" }.lowercase(Locale.ROOT)
                val prev = bucket.episodesByKey[epKey]
                if (prev == null) {
                    bucket.episodesByKey[epKey] = ep
                } else if (ep.watched && !prev.watched) {
                    bucket.episodesByKey[epKey] = prev.copy(watched = true)
                }
            }
            val bytes = seriesItem.uploadedByteSize ?: 0L
            if (bytes > 0L) bucket.bytesMap[seriesItem.id] = bytes
        }

        for (epItem in flatSeriesEntries) {
            val fileName = epItem.uploadedFileName ?: epItem.nasPath.substringAfterLast('/').ifEmpty { epItem.title }
            val parsed = parseSeriesEpisodeInfo(fileName, epItem.nasPath)
            val folderKey = parsed.seriesFolderPath.lowercase(Locale.ROOT)
            val mappedKey = folderToCanonicalKey[folderKey]
            val key = mappedKey ?: normalizeSeriesGroupKey(parsed.seriesTitle).ifEmpty { epItem.id.lowercase(Locale.ROOT) }
            if (mappedKey == null && folderKey.isNotEmpty() && folderKey != "/" && !GENERIC_ROOT_FOLDERS.contains(folderKey.replace("/", ""))) {
                folderToCanonicalKey[folderKey] = key
            }

            val matchingExistingId = existingSeriesEntries.firstOrNull {
                normalizeSeriesGroupKey(it.title) == key
            }?.id ?: stableSeriesId(key)

            val bucket = ensureBucket(
                key,
                parsed.seriesTitle,
                epItem.copy(
                    id = matchingExistingId,
                    title = parsed.seriesTitle,
                    genre = if (epItem.genre == "Medien") "Serie" else epItem.genre,
                    synopsis = if (isGenericScanSynopsis(epItem.synopsis)) {
                        "Serie „${parsed.seriesTitle}“ vom NAS (${parsed.seriesFolderPath})."
                    } else epItem.synopsis
                )
            )
            if (epItem.inWatchlist) bucket.baseItem = bucket.baseItem.copy(inWatchlist = true)
            if (!epItem.customCoverUrl.isNullOrBlank() && bucket.baseItem.customCoverUrl.isNullOrBlank()) {
                bucket.baseItem = bucket.baseItem.copy(
                    customCoverUrl = epItem.customCoverUrl,
                    coverUrl = epItem.customCoverUrl
                )
            } else if (isPlaceholderCoverUrl(bucket.baseItem.coverUrl, bucket.baseItem.coverKey) &&
                !isPlaceholderCoverUrl(epItem.coverUrl, epItem.coverKey)
            ) {
                bucket.baseItem = bucket.baseItem.copy(coverUrl = epItem.coverUrl)
            }
            if (!isGenericScanSynopsis(epItem.synopsis) && isGenericScanSynopsis(bucket.baseItem.synopsis)) {
                bucket.baseItem = bucket.baseItem.copy(synopsis = epItem.synopsis)
            }
            epItem.customCoverUrl?.let { bucket.coverPool.add(it) }
            if (!isPlaceholderCoverUrl(epItem.coverUrl, epItem.coverKey)) bucket.coverPool.add(epItem.coverUrl)
            epItem.coverCandidates?.forEach { bucket.coverPool.add(it) }

            if (!epItem.lastWatchedAt.isNullOrBlank() &&
                (bucket.baseItem.lastWatchedAt == null || epItem.lastWatchedAt > bucket.baseItem.lastWatchedAt!!)
            ) {
                bucket.baseItem = bucket.baseItem.copy(lastWatchedAt = epItem.lastWatchedAt)
            }

            val epPathKey = (epItem.nasPath.ifEmpty { "s${parsed.season}e${parsed.episode}:${epItem.id}" }).lowercase(Locale.ROOT)
            val byteSize = max(0L, epItem.uploadedByteSize ?: 0L)
            if (byteSize > 0L) bucket.bytesMap[epPathKey] = byteSize

            val epWatched = !epItem.lastWatchedAt.isNullOrBlank() ||
                (epItem.watchedMinutes > 0 && epItem.watchedMinutes >= max(1, epItem.totalDurationMinutes - 2))

            val existingEp = bucket.episodesByKey[epPathKey]
            if (existingEp == null) {
                bucket.episodesByKey[epPathKey] = NasSeriesEpisode(
                    season = epItem.defaultSeason ?: parsed.season,
                    episode = epItem.defaultEpisode ?: parsed.episode,
                    title = epItem.defaultEpisodeTitle ?: parsed.episodeTitle,
                    summary = "Staffel ${parsed.season}, Folge ${parsed.episode} ($fileName)",
                    durationMinutes = if (epItem.totalDurationMinutes > 0) epItem.totalDurationMinutes else 42,
                    nasPath = epItem.nasPath,
                    fileSize = epItem.fileSize ?: formatBytesCompact(byteSize),
                    watched = epWatched
                )
            } else if (epWatched && !existingEp.watched) {
                bucket.episodesByKey[epPathKey] = existingEp.copy(watched = true)
            }
        }

        val groupedSeriesList = groups.values.map { bucket ->
            val episodes = bucket.episodesByKey.values.sortedWith(
                compareBy<NasSeriesEpisode>({ it.season }, { it.episode }, { it.title.lowercase(Locale.GERMAN) })
            )
            if (episodes.isEmpty()) {
                // Keep seed series metadata + synthesize default EpisodeInfo if present
                val base = bucket.baseItem
                val curEp = base.currentEpisode ?: EpisodeInfo(
                    season = base.defaultSeason ?: 1,
                    episode = base.defaultEpisode ?: 1,
                    title = base.defaultEpisodeTitle ?: "Folge 1",
                    durationMinutes = if (base.totalDurationMinutes > 0) base.totalDurationMinutes else 45
                )
                base.copy(
                    currentEpisode = curEp,
                    coverKey = base.coverKey ?: defaultCoverKeyForKind(MediaKind.SERIES)
                )
            } else {
                val distinctSeasons = episodes.map { it.season }.distinct().sorted()
                val seasonLabels = distinctSeasons.map { "Staffel $it" }
                val watchedCount = episodes.count { it.watched }
                val nextUnwatched = episodes.firstOrNull { !it.watched } ?: episodes.first()
                val totalDuration = episodes.sumOf { max(1, it.durationMinutes) }
                val watchedMins = episodes.filter { it.watched }.sumOf { max(1, it.durationMinutes) }
                val sumBytes = bucket.bytesMap.values.sum()
                val finalBytes = max(sumBytes, bucket.baseItem.uploadedByteSize ?: 0L)
                val coverCandidates = bucket.coverPool.toList()
                val effectiveCover = bucket.baseItem.customCoverUrl?.takeIf { it.isNotBlank() }
                    ?: bucket.baseItem.coverUrl.takeIf { !isPlaceholderCoverUrl(it, bucket.baseItem.coverKey) }
                    ?: coverCandidates.firstOrNull()
                    ?: bucket.baseItem.coverUrl
                val firstFolder = getSeriesFolderContext(episodes.first().nasPath).seriesFolderPath

                bucket.baseItem.copy(
                    id = bucket.baseItem.id.ifBlank { stableSeriesId(bucket.canonicalKey) },
                    title = bucket.seriesTitle.ifBlank { bucket.baseItem.title },
                    kind = MediaKind.SERIES,
                    coverUrl = effectiveCover,
                    coverKey = bucket.baseItem.coverKey ?: defaultCoverKeyForKind(MediaKind.SERIES),
                    coverCandidates = coverCandidates.ifEmpty { bucket.baseItem.coverCandidates },
                    nasPath = bucket.baseItem.nasPath.ifBlank {
                        if (firstFolder != "/") firstFolder else episodes.first().nasPath
                    },
                    totalEpisodes = episodes.size,
                    episodes = episodes,
                    episodesWatchedCount = watchedCount,
                    seasons = seasonLabels,
                    totalDurationMinutes = totalDuration,
                    watchedMinutes = max(bucket.baseItem.watchedMinutes, watchedMins),
                    currentEpisode = EpisodeInfo(
                        season = nextUnwatched.season,
                        episode = nextUnwatched.episode,
                        title = nextUnwatched.title,
                        durationMinutes = nextUnwatched.durationMinutes
                    ),
                    uploadedByteSize = if (finalBytes > 0L) finalBytes else bucket.baseItem.uploadedByteSize,
                    fileSize = if (finalBytes > 0L) formatBytesCompact(finalBytes) else bucket.baseItem.fileSize
                )
            }
        }

        return groupedSeriesList + nonSeriesByPath.values.map { item ->
            item.copy(coverKey = item.coverKey ?: defaultCoverKeyForKind(item.kind))
        }
    }
}
