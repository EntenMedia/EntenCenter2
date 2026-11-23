package de.entencenter.app.data

import android.content.Context
import android.net.Uri
import de.entencenter.app.data.MediaGrouping.formatBytesCompact
import de.entencenter.app.model.MediaKind
import de.entencenter.app.model.NasMediaItem
import de.entencenter.app.model.NasSeriesEpisode
import de.entencenter.app.model.OfflineDownloadEntry
import de.entencenter.app.model.OfflineDownloadProgress
import de.entencenter.app.network.LocalMediaProxyServer
import de.entencenter.app.network.NasTrustManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class OfflineDownloadManager(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        encodeDefaults = true
    }

    private val downloadsDir = File(context.filesDir, "enten_downloads").apply { mkdirs() }
    private val indexFile = File(context.filesDir, "offline_downloads_index.json")

    companion object {
        fun makeDownloadKey(mediaId: String, episode: NasSeriesEpisode? = null): String {
            if (episode == null) return mediaId
            val s = episode.season.toString().padStart(2, '0')
            val e = episode.episode.toString().padStart(2, '0')
            return "$mediaId::S${s}E$e"
        }

        fun formatBytes(bytes: Long): String {
            if (bytes <= 0L) return "0 B"
            return formatBytesCompact(bytes)
        }
    }

    private fun nowIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        return sdf.format(Date())
    }

    @Synchronized
    fun listDownloads(): List<OfflineDownloadEntry> {
        if (!indexFile.exists()) return emptyList()
        return try {
            val text = indexFile.readText(Charsets.UTF_8)
            if (text.isBlank()) emptyList()
            else json.decodeFromString<List<OfflineDownloadEntry>>(text)
                .sortedByDescending { it.downloadedAt }
        } catch (_: Exception) {
            emptyList()
        }
    }

    @Synchronized
    private fun writeIndex(entries: List<OfflineDownloadEntry>) {
        val tmp = File(context.filesDir, ".offline_downloads_index.json.tmp")
        tmp.writeText(json.encodeToString(entries), Charsets.UTF_8)
        if (indexFile.exists()) indexFile.delete()
        tmp.renameTo(indexFile)
    }

    fun getEntry(downloadKey: String): OfflineDownloadEntry? {
        return listDownloads().firstOrNull { it.downloadKey == downloadKey }
    }

    fun resolveLocalFileUri(mediaId: String, episode: NasSeriesEpisode? = null): String? {
        val key = makeDownloadKey(mediaId, episode)
        val entry = getEntry(key) ?: return null
        if (entry.localFilePath.isBlank()) return null
        val f = File(entry.localFilePath)
        return if (f.exists() && f.length() > 0L) Uri.fromFile(f).toString() else null
    }

    suspend fun downloadForOffline(
        item: NasMediaItem,
        episode: NasSeriesEpisode?,
        resolvedStreamUrl: String,
        onProgress: (OfflineDownloadProgress) -> Unit
    ): OfflineDownloadEntry = withContext(Dispatchers.IO) {
        val downloadKey = makeDownloadKey(item.id, episode)
        val targetPath = episode?.nasPath?.takeIf { it.isNotBlank() } ?: item.nasPath
        val displayTitle = if (episode != null) {
            "${item.title} · S${episode.season.toString().padStart(2, '0')}E${episode.episode.toString().padStart(2, '0')} ${episode.title}"
        } else {
            item.title
        }

        val mimeType = item.uploadedMimeType?.takeIf { it.isNotBlank() && it != "application/octet-stream" }
            ?: LocalMediaProxyServer.inferStreamMimeType(targetPath.ifBlank { item.uploadedFileName ?: resolvedStreamUrl })

        val rawExt = targetPath.substringAfterLast('.', "")
            .takeIf { it.length in 1..6 && it.all { ch -> ch.isLetterOrDigit() } }
            ?: when {
                mimeType.startsWith("image/") -> "jpg"
                mimeType.startsWith("audio/") -> "mp3"
                mimeType == "application/pdf" -> "pdf"
                mimeType.startsWith("text/") -> "txt"
                item.kind == MediaKind.OTHER -> "bin"
                else -> "mp4"
            }

        val safeBase = downloadKey.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val destFile = File(downloadsDir, "$safeBase.$rawExt")
        val tmpFile = File(downloadsDir, ".$safeBase.part")

        onProgress(
            OfflineDownloadProgress(
                downloadKey = downloadKey,
                mediaId = item.id,
                title = displayTitle,
                isDownloading = true,
                loadedBytes = 0L,
                totalBytes = item.uploadedByteSize ?: -1L,
                percent = 0
            )
        )

        var storedBytes = 0L
        var hasMediaFile = false
        var localFilePath = ""

        val effectiveUrl = resolvedStreamUrl.trim().ifBlank {
            if (item.kind == MediaKind.IMAGE) (episode?.screenshotUrl ?: item.customCoverUrl ?: item.coverUrl) else ""
        }

        try {
            when {
                effectiveUrl.startsWith("http://", ignoreCase = true) ||
                    effectiveUrl.startsWith("https://", ignoreCase = true) -> {
                    val conn = (URL(effectiveUrl).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 20000
                        readTimeout = 30000
                        instanceFollowRedirects = true
                        NasTrustManager.applySharedNasTrustIfHttps(context, this)
                    }
                    try {
                        val status = conn.responseCode
                        if (status !in 200..299) {
                            throw IllegalStateException("Download fehlgeschlagen (HTTP $status).")
                        }
                        val totalBytes = conn.contentLengthLong.takeIf { it > 0L }
                            ?: (item.uploadedByteSize ?: -1L)
                        conn.inputStream.use { input ->
                            FileOutputStream(tmpFile).use { output ->
                                val buf = ByteArray(32 * 1024)
                                var loaded = 0L
                                var lastEmit = 0L
                                while (true) {
                                    val read = input.read(buf)
                                    if (read == -1) break
                                    output.write(buf, 0, read)
                                    loaded += read
                                    val now = System.currentTimeMillis()
                                    if (now - lastEmit >= 120L) {
                                        lastEmit = now
                                        val pct = if (totalBytes > 0L) ((loaded * 100L) / totalBytes).toInt().coerceIn(0, 99) else null
                                        onProgress(
                                            OfflineDownloadProgress(
                                                downloadKey = downloadKey,
                                                mediaId = item.id,
                                                title = displayTitle,
                                                isDownloading = true,
                                                loadedBytes = loaded,
                                                totalBytes = totalBytes,
                                                percent = pct
                                            )
                                        )
                                    }
                                }
                                storedBytes = loaded
                            }
                        }
                    } finally {
                        conn.disconnect()
                    }
                    if (destFile.exists()) destFile.delete()
                    tmpFile.renameTo(destFile)
                    localFilePath = destFile.absolutePath
                    hasMediaFile = true
                }

                effectiveUrl.startsWith("file://", ignoreCase = true) -> {
                    val srcFile = File(Uri.parse(effectiveUrl).path.orEmpty())
                    if (!srcFile.exists()) {
                        throw IllegalStateException("Lokale Quelldatei wurde nicht gefunden.")
                    }
                    FileInputStream(srcFile).use { input ->
                        FileOutputStream(tmpFile).use { output ->
                            storedBytes = input.copyTo(output, bufferSize = 32 * 1024)
                        }
                    }
                    if (destFile.exists()) destFile.delete()
                    tmpFile.renameTo(destFile)
                    localFilePath = destFile.absolutePath
                    hasMediaFile = true
                }

                effectiveUrl.startsWith("content://", ignoreCase = true) -> {
                    val uri = Uri.parse(effectiveUrl)
                    context.contentResolver.openInputStream(uri)?.use { input ->
                        FileOutputStream(tmpFile).use { output ->
                            storedBytes = input.copyTo(output, bufferSize = 32 * 1024)
                        }
                    } ?: throw IllegalStateException("Inhalt konnte nicht geöffnet werden.")
                    if (destFile.exists()) destFile.delete()
                    tmpFile.renameTo(destFile)
                    localFilePath = destFile.absolutePath
                    hasMediaFile = true
                }

                else -> {
                    // Demokatalog-Eintrag ohne aktiven NAS-Stream: Metadaten & Vorschau offline sichern
                    hasMediaFile = false
                    storedBytes = item.uploadedByteSize ?: 0L
                }
            }
        } catch (ex: Exception) {
            if (tmpFile.exists()) tmpFile.delete()
            throw ex
        }

        val fileName = targetPath.substringAfterLast('/').substringAfterLast('\\')
            .takeIf { it.isNotBlank() } ?: "$safeBase.$rawExt"

        val entry = OfflineDownloadEntry(
            downloadKey = downloadKey,
            mediaId = item.id,
            title = item.title,
            kind = item.kind,
            genre = item.genre,
            year = item.year,
            coverUrl = episode?.screenshotUrl ?: item.customCoverUrl ?: item.coverUrl,
            coverKey = item.coverKey,
            synopsis = episode?.summary?.takeIf { it.isNotBlank() } ?: item.synopsis,
            nasPath = targetPath,
            fileName = fileName,
            mimeType = mimeType,
            fileFormat = item.fileFormat,
            fileSizeLabel = episode?.fileSize ?: item.fileSize,
            byteSize = storedBytes,
            localFilePath = localFilePath,
            hasMediaFile = hasMediaFile,
            downloadedAt = nowIso(),
            totalDurationMinutes = episode?.durationMinutes ?: item.totalDurationMinutes,
            fsk = item.fsk,
            episode = episode,
            mediaSnapshot = item.copy(
                nasPath = targetPath,
                uploadedFileName = fileName,
                uploadedMimeType = mimeType,
                uploadedByteSize = storedBytes.takeIf { it > 0L } ?: item.uploadedByteSize,
                totalDurationMinutes = episode?.durationMinutes ?: item.totalDurationMinutes
            )
        )

        synchronized(this) {
            val updated = listDownloads().filterNot { it.downloadKey == downloadKey } + entry
            writeIndex(updated)
        }
        entry
    }

    @Synchronized
    fun deleteDownload(downloadKey: String): List<OfflineDownloadEntry> {
        val current = listDownloads()
        val target = current.firstOrNull { it.downloadKey == downloadKey }
        if (target != null && target.localFilePath.isNotBlank()) {
            runCatching { File(target.localFilePath).delete() }
        }
        val next = current.filterNot { it.downloadKey == downloadKey }
        writeIndex(next)
        return next
    }

    @Synchronized
    fun deleteSeriesDownloads(mediaId: String): List<OfflineDownloadEntry> {
        val current = listDownloads()
        current.filter { it.mediaId == mediaId }.forEach { entry ->
            if (entry.localFilePath.isNotBlank()) {
                runCatching { File(entry.localFilePath).delete() }
            }
        }
        val next = current.filterNot { it.mediaId == mediaId }
        writeIndex(next)
        return next
    }

    @Synchronized
    fun clearAllDownloads(): List<OfflineDownloadEntry> {
        listDownloads().forEach { entry ->
            if (entry.localFilePath.isNotBlank()) {
                runCatching { File(entry.localFilePath).delete() }
            }
        }
        runCatching {
            downloadsDir.listFiles()?.forEach { it.delete() }
        }
        writeIndex(emptyList())
        return emptyList()
    }
}
