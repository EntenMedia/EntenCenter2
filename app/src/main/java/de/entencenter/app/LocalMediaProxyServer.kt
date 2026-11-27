package de.entencenter.app

import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadFactory
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LocalMediaProxyServer(private val cacheDir: File? = null) {

    private data class StreamEntry(
        val token: String,
        val requestJson: String,
        val protocol: String,
        val targetPath: String,
        val mimeType: String,
        val allowLocalSelfSignedTls: Boolean,
        val configureTrust: ((HttpURLConnection) -> Unit)?,
        @Volatile var smbUnavailable: Boolean = false
    )

    private data class OfflineFileEntry(
        val token: String,
        val file: File,
        val mimeType: String,
        val createdAtMs: Long = System.currentTimeMillis()
    )

    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var boundPort: Int = 0
    private var acceptThread: Thread? = null
    private val workerPool: ExecutorService = ThreadPoolExecutor(
        4,
        24,
        30L,
        TimeUnit.SECONDS,
        LinkedBlockingQueue(128),
        ThreadFactory { runnable ->
            Thread(runnable, "EntenMediaProxyWorker").apply { isDaemon = true }
        },
        ThreadPoolExecutor.CallerRunsPolicy()
    ).apply {
        allowCoreThreadTimeOut(true)
    }
    private val streamRegistryLock = Any()
    private val streamRegistry = object : LinkedHashMap<String, StreamEntry>(256, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, StreamEntry>?): Boolean {
            return size > 2048
        }
    }
    private val streamKeyToToken = HashMap<String, String>()
    private val offlineRegistry = ConcurrentHashMap<String, OfflineFileEntry>()

    @Synchronized
    fun ensureStarted(): Int {
        if (running.get() && boundPort > 0 && serverSocket?.isClosed == false) {
            return boundPort
        }
        return try {
            val ss = ServerSocket(0)
            ss.reuseAddress = true
            serverSocket = ss
            boundPort = ss.localPort
            running.set(true)
            acceptThread = Thread {
                while (running.get() && !ss.isClosed) {
                    try {
                        val client = ss.accept()
                        workerPool.execute { handleClient(client) }
                    } catch (_: Exception) {
                        if (!running.get() || ss.isClosed) break
                    }
                }
            }.apply {
                isDaemon = true
                name = "EntenMediaProxyAccept"
                start()
            }
            if (cacheDir != null) {
                val offlineDir = File(cacheDir, "offline_play")
                if (offlineDir.exists()) {
                    workerPool.execute { pruneOldOfflineFiles(offlineDir) }
                }
            }
            boundPort
        } catch (_: Exception) {
            running.set(false)
            boundPort = 0
            0
        }
    }

    fun getLocalProxyBaseUrl(): String {
        val port = ensureStarted()
        return if (port > 0) "http://127.0.0.1:$port" else ""
    }

    fun rewriteLocalProxyUrl(rawUrl: String): String {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) return trimmed
        val port = ensureStarted()
        if (port <= 0) return trimmed
        val match = Regex("^https?://[^/]+(/(?:stream|offline-file)/([^/?#]+)[^#]*)$", RegexOption.IGNORE_CASE)
            .find(trimmed) ?: return trimmed
        val pathAndQuery = match.groupValues.getOrNull(1) ?: return trimmed
        val token = try {
            URLDecoder.decode(match.groupValues.getOrNull(2) ?: "", "UTF-8")
        } catch (_: Exception) {
            match.groupValues.getOrNull(2) ?: ""
        }
        val knownToken = synchronized(streamRegistryLock) {
            streamRegistry.containsKey(token)
        } || offlineRegistry.containsKey(token)
        return if (knownToken) {
            "http://127.0.0.1:$port$pathAndQuery"
        } else {
            trimmed
        }
    }

    fun stop() {
        running.set(false)
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
        boundPort = 0
        try { workerPool.shutdownNow() } catch (_: Exception) {}
        synchronized(streamRegistryLock) {
            streamRegistry.clear()
            streamKeyToToken.clear()
        }
        offlineRegistry.values.forEach { entry ->
            runCatching { entry.file.delete() }
        }
        offlineRegistry.clear()
    }

    fun registerStreamUrl(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val port = ensureStarted()
        if (port <= 0) {
            return JSONObject()
                .put("ok", false)
                .put("error", "Lokaler Medien-Proxy konnte nicht gestartet werden.")
                .toString()
        }

        val req = try { JSONObject(requestJson) } catch (_: Exception) { JSONObject() }
        val targetPath = req.optString("targetPath", "").trim().replace('\\', '/')
        if (targetPath.isEmpty() || targetPath == "/") {
            return JSONObject()
                .put("ok", false)
                .put("error", "Kein Dateipfad für den lokalen Medienstream angegeben.")
                .toString()
        }

        val protocol = req.optString("protocol", "fritz_upnp").trim().lowercase(Locale.US)
        val host = req.optString("host", "").trim().lowercase(Locale.US)
        val targetPort = req.optInt("port", 0)
        val shareOrPath = req.optString("shareOrPath", "").trim()
        val username = req.optString("username", "").trim()
        val dedupKey = "$protocol|$host|$targetPort|$shareOrPath|$username|$targetPath"

        val rawFileName = targetPath.substringAfterLast('/').ifBlank { "media.mp4" }
        val safeFileName = rawFileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val mimeType = inferMimeType(rawFileName)

        val token = synchronized(streamRegistryLock) {
            val existingToken = streamKeyToToken[dedupKey]?.takeIf { streamRegistry.containsKey(it) }
            val resolvedToken = existingToken ?: UUID.randomUUID().toString().replace("-", "")
            streamRegistry[resolvedToken] = StreamEntry(
                token = resolvedToken,
                requestJson = requestJson,
                protocol = protocol,
                targetPath = targetPath,
                mimeType = mimeType,
                allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                configureTrust = configureTrust
            )
            streamKeyToToken[dedupKey] = resolvedToken
            resolvedToken
        }

        val encodedFileName = URLEncoder.encode(safeFileName, "UTF-8").replace("+", "%20")
        val localUrl = "http://127.0.0.1:$port/stream/$token/$encodedFileName"
        val lanHost = resolveLanIpv4Address() ?: "127.0.0.1"
        val lanUrl = "http://$lanHost:$port/stream/$token/$encodedFileName"
        return JSONObject()
            .put("ok", true)
            .put("url", localUrl)
            .put("lanUrl", lanUrl)
            .put("mimeType", mimeType)
            .toString()
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.soTimeout = 45000
            socket.tcpNoDelay = true
            val input = BufferedInputStream(socket.getInputStream())
            val output = socket.getOutputStream()

            val headerBlock = readHttpHeaderBlock(input) ?: return
            val lines = headerBlock.split("\r\n")
            val requestLine = lines.firstOrNull()?.trim() ?: return
            val parts = requestLine.split(' ')
            if (parts.size < 2) return

            val method = parts[0].uppercase(Locale.US)
            if (method == "OPTIONS") {
                val resp = (
                    "HTTP/1.1 204 No Content\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n" +
                        "Access-Control-Allow-Headers: Range, Content-Type\r\n" +
                        "Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Type\r\n" +
                        "Connection: close\r\n\r\n"
                    ).toByteArray(Charsets.UTF_8)
                output.write(resp)
                output.flush()
                return
            }

            if (method != "GET" && method != "HEAD" && method != "POST") {
                sendSimpleResponse(output, 405, "Method Not Allowed", "text/plain", "Method Not Allowed")
                return
            }

            var rangeHeader: String? = null
            var contentLengthHeader: Long? = null
            for (i in 1 until lines.size) {
                val line = lines[i]
                val colon = line.indexOf(':')
                if (colon > 0) {
                    val key = line.substring(0, colon).trim()
                    val value = line.substring(colon + 1).trim()
                    if (key.equals("Range", ignoreCase = true)) {
                        rangeHeader = value
                    } else if (key.equals("Content-Length", ignoreCase = true)) {
                        contentLengthHeader = value.toLongOrNull()
                    }
                }
            }

            val rawTarget = parts[1].substringBefore('?')
            val segments = rawTarget.trimStart('/').split('/')

            if (segments.isNotEmpty() && segments[0] == "offline-upload" && method == "POST") {
                val rawName = segments.getOrNull(1)?.let {
                    try { URLDecoder.decode(it, "UTF-8") } catch (_: Exception) { it }
                }?.ifBlank { "offline_media.mp4" } ?: "offline_media.mp4"
                handleOfflineUpload(input, output, rawName, contentLengthHeader)
                return
            }

            if (segments.size >= 2 && segments[0] == "offline-file" && (method == "GET" || method == "HEAD")) {
                val token = try { URLDecoder.decode(segments[1], "UTF-8") } catch (_: Exception) { segments[1] }
                handleOfflineFileStream(output, token, rangeHeader, method == "HEAD")
                return
            }

            if (method == "POST") {
                sendSimpleResponse(output, 405, "Method Not Allowed", "text/plain", "Method Not Allowed")
                return
            }

            if (segments.size < 2 || segments[0] != "stream") {
                sendSimpleResponse(output, 404, "Not Found", "text/plain", "Not Found")
                return
            }
            val token = try { URLDecoder.decode(segments[1], "UTF-8") } catch (_: Exception) { segments[1] }
            val entry = synchronized(streamRegistryLock) { streamRegistry[token] }
            if (entry == null) {
                sendSimpleResponse(output, 404, "Not Found", "text/plain", "Stream expired")
                return
            }

            val (rangeStart, rangeEnd) = parseRangeHeader(rangeHeader)
            val isHead = method == "HEAD"

            var metadataSent = false
            var smbErr: String? = null
            if (!entry.smbUnavailable) {
                smbErr = NasProtocolProbeHelper.statAndStreamSmbFileRange(
                    requestJson = entry.requestJson,
                    rangeStart = rangeStart,
                    rangeEnd = rangeEnd,
                    isHeadOnly = isHead,
                    allowLocalSelfSignedTls = entry.allowLocalSelfSignedTls,
                    configureTrust = entry.configureTrust,
                    onMetadata = { totalSize, startByte, endByte ->
                        metadataSent = true
                        if (rangeHeader != null && totalSize > 0L && startByte >= totalSize) {
                            sendRangeNotSatisfiable(output, totalSize)
                            return@statAndStreamSmbFileRange false
                        }
                        writeStreamHeaders(
                            output = output,
                            mimeType = entry.mimeType,
                            totalSize = totalSize,
                            startByte = startByte,
                            endByte = endByte,
                            hasRange = rangeHeader != null
                        )
                        true
                    },
                    onChunk = { buffer, length ->
                        try {
                            output.write(buffer, 0, length)
                            true
                        } catch (_: Exception) {
                            false
                        }
                    }
                )
            }

            if (metadataSent) {
                try { output.flush() } catch (_: Exception) {}
                return
            }

            // Fallback auf FRITZ!NAS Web-API Stream falls SMB nicht verfügbar war
            val conn = FritzBoxSessionHelper.openFritzNasFileStream(
                requestJson = entry.requestJson,
                rangeHeader = rangeHeader,
                isHeadOnly = isHead,
                allowLocalSelfSignedTls = entry.allowLocalSelfSignedTls,
                configureTrust = entry.configureTrust
            )
            if (conn != null) {
                try {
                    val code = conn.responseCode
                    val respContentType = (conn.contentType ?: "").lowercase(Locale.US)
                    val isInvalidErrorPayload =
                        respContentType.startsWith("text/html") ||
                            respContentType.startsWith("application/json")
                    if (code in 200..299 && !isInvalidErrorPayload) {
                        val transientSmbTimeout = smbErr?.let {
                            it.contains("Timeout", ignoreCase = true) ||
                                it.contains("timed out", ignoreCase = true) ||
                                it.contains("Stream", ignoreCase = true) ||
                                it.contains("reset", ignoreCase = true) ||
                                it.contains("closed", ignoreCase = true) ||
                                it.contains("Broken", ignoreCase = true) ||
                                it.contains("EOF", ignoreCase = true) ||
                                it.contains("Socket", ignoreCase = true) ||
                                it.contains("ConnectException", ignoreCase = true) ||
                                it.contains("Refused", ignoreCase = true)
                        } == true
                        val definitiveSmbMissing = smbErr?.let {
                            it.contains("OBJECT_NAME_NOT_FOUND", ignoreCase = true) ||
                                it.contains("OBJECT_PATH_NOT_FOUND", ignoreCase = true) ||
                                it.contains("BAD_NETWORK_NAME", ignoreCase = true) ||
                                it.contains("STATUS_ACCESS_DENIED", ignoreCase = true) ||
                                it.contains("LOGON_FAILURE", ignoreCase = true) ||
                                it.contains("nicht gefunden", ignoreCase = true)
                        } == true
                        if (definitiveSmbMissing && !transientSmbTimeout) {
                            entry.smbUnavailable = true
                        }
                        val contentLen = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                        val contentRange = conn.getHeaderField("Content-Range")
                        val upstreamStream = if (isHead) null else conn.inputStream

                        if (code == 200 && rangeHeader != null) {
                            val reqStart = (rangeStart ?: 0L).coerceAtLeast(0L)
                            if (contentLen > 0L) {
                                if (reqStart >= contentLen) {
                                    sendRangeNotSatisfiable(output, contentLen)
                                    return
                                }
                                val effEnd = (rangeEnd ?: (contentLen - 1L)).coerceIn(reqStart, contentLen - 1L)
                                val bytesToSend = effEnd - reqStart + 1L
                                val sb = StringBuilder()
                                sb.append("HTTP/1.1 206 Partial Content\r\n")
                                sb.append("Content-Type: ").append(entry.mimeType).append("\r\n")
                                sb.append("Accept-Ranges: bytes\r\n")
                                sb.append("Access-Control-Allow-Origin: *\r\n")
                                sb.append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Type\r\n")
                                sb.append("Content-Range: bytes ").append(reqStart).append('-').append(effEnd).append('/').append(contentLen).append("\r\n")
                                sb.append("Content-Length: ").append(bytesToSend).append("\r\n")
                                sb.append("Connection: close\r\n\r\n")
                                output.write(sb.toString().toByteArray(Charsets.UTF_8))
                                if (!isHead && upstreamStream != null) {
                                    if (reqStart == 0L || skipExactBytes(upstreamStream, reqStart)) {
                                        copyExactBytes(upstreamStream, output, bytesToSend)
                                    }
                                }
                                output.flush()
                                return
                            }
                            if (reqStart > 8L * 1024L * 1024L) {
                                sendSimpleResponse(
                                    output,
                                    416,
                                    "Range Not Satisfiable",
                                    "text/plain",
                                    "Upstream FRITZ!NAS stream does not support large offset seeking without Content-Length"
                                )
                                return
                            }
                            if (reqStart > 0L && !isHead && upstreamStream != null) {
                                if (!skipExactBytes(upstreamStream, reqStart)) {
                                    sendSimpleResponse(
                                        output,
                                        416,
                                        "Range Not Satisfiable",
                                        "text/plain",
                                        "Requested byte offset exceeds FRITZ!NAS stream length"
                                    )
                                    return
                                }
                            }
                        }

                        val statusLine = if (code == 206) "HTTP/1.1 206 Partial Content" else "HTTP/1.1 200 OK"
                        val sb = StringBuilder()
                        sb.append(statusLine).append("\r\n")
                        sb.append("Content-Type: ").append(entry.mimeType).append("\r\n")
                        sb.append("Accept-Ranges: ").append(if (contentLen > 0L || code == 206) "bytes" else "none").append("\r\n")
                        sb.append("Access-Control-Allow-Origin: *\r\n")
                        sb.append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Type\r\n")
                        if (!contentRange.isNullOrBlank()) {
                            sb.append("Content-Range: ").append(contentRange).append("\r\n")
                        }
                        if (contentLen >= 0L) {
                            sb.append("Content-Length: ").append(contentLen).append("\r\n")
                        }
                        sb.append("Connection: close\r\n\r\n")
                        output.write(sb.toString().toByteArray(Charsets.UTF_8))
                        if (!isHead && upstreamStream != null) {
                            val buf = ByteArray(65536)
                            while (true) {
                                val read = upstreamStream.read(buf)
                                if (read <= 0) break
                                output.write(buf, 0, read)
                            }
                        }
                        output.flush()
                        return
                    }
                } finally {
                    conn.disconnect()
                }
            }

            sendSimpleResponse(
                output,
                502,
                "Bad Gateway",
                "text/plain",
                smbErr ?: "Stream konnte nicht vom NAS gelesen werden."
            )
        } catch (_: Exception) {
        } finally {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private fun handleOfflineUpload(
        input: InputStream,
        output: OutputStream,
        rawFileName: String,
        contentLength: Long?
    ) {
        val baseDir = cacheDir ?: run {
            sendSimpleResponse(
                output,
                500,
                "Internal Server Error",
                "application/json",
                JSONObject().put("ok", false).put("error", "Cache-Verzeichnis nicht verfügbar.").toString()
            )
            return
        }
        val len = contentLength ?: -1L
        if (len <= 0L) {
            sendSimpleResponse(
                output,
                400,
                "Bad Request",
                "application/json",
                JSONObject().put("ok", false).put("error", "Content-Length erforderlich.").toString()
            )
            return
        }

        val offlineDir = File(baseDir, "offline_play").apply { mkdirs() }
        pruneOldOfflineFiles(offlineDir)

        val safeFileName = rawFileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "media.mp4" }
        val mimeType = inferMimeType(safeFileName)
        val token = UUID.randomUUID().toString().replace("-", "")
        val targetFile = File(offlineDir, "${token}_$safeFileName")

        try {
            FileOutputStream(targetFile).use { fos ->
                copyExactBytes(input, fos, len)
                fos.flush()
            }
            offlineRegistry[token] = OfflineFileEntry(
                token = token,
                file = targetFile,
                mimeType = mimeType
            )
            val encodedFileName = URLEncoder.encode(safeFileName, "UTF-8").replace("+", "%20")
            val port = ensureStarted()
            val url = "http://127.0.0.1:$port/offline-file/$token/$encodedFileName"
            sendSimpleResponse(
                output,
                200,
                "OK",
                "application/json",
                JSONObject()
                    .put("ok", true)
                    .put("url", url)
                    .put("mimeType", mimeType)
                    .toString()
            )
        } catch (e: Exception) {
            runCatching { targetFile.delete() }
            sendSimpleResponse(
                output,
                500,
                "Internal Server Error",
                "application/json",
                JSONObject()
                    .put("ok", false)
                    .put("error", e.message ?: "Offline-Datei konnte nicht gepuffert werden.")
                    .toString()
            )
        }
    }

    private fun handleOfflineFileStream(
        output: OutputStream,
        token: String,
        rangeHeader: String?,
        isHead: Boolean
    ) {
        val entry = offlineRegistry[token]
        if (entry == null || !entry.file.exists()) {
            sendSimpleResponse(output, 404, "Not Found", "text/plain", "Offline file not found")
            return
        }
        val totalSize = entry.file.length()
        val (rangeStart, rangeEnd) = parseRangeHeader(rangeHeader)
        if (rangeHeader != null && totalSize > 0L && rangeStart != null && rangeStart >= totalSize) {
            sendRangeNotSatisfiable(output, totalSize)
            return
        }
        val startByte = if (totalSize <= 0L) 0L else (rangeStart ?: 0L).coerceIn(0L, totalSize - 1L)
        val endByte = if (totalSize <= 0L) -1L else (rangeEnd ?: (totalSize - 1L)).coerceIn(startByte, totalSize - 1L)

        writeStreamHeaders(
            output = output,
            mimeType = entry.mimeType,
            totalSize = totalSize,
            startByte = startByte,
            endByte = endByte,
            hasRange = rangeHeader != null
        )

        if (!isHead && totalSize > 0L && endByte >= startByte) {
            RandomAccessFile(entry.file, "r").use { raf ->
                raf.seek(startByte)
                var remaining = endByte - startByte + 1L
                val buf = ByteArray(32768)
                while (remaining > 0L) {
                    val toRead = minOf(buf.size.toLong(), remaining).toInt()
                    val read = raf.read(buf, 0, toRead)
                    if (read <= 0) break
                    output.write(buf, 0, read)
                    remaining -= read
                }
            }
        }
        output.flush()
    }

    private fun pruneOldOfflineFiles(offlineDir: File) {
        val now = System.currentTimeMillis()
        val maxAgeMs = 4L * 60L * 60L * 1000L
        offlineRegistry.entries.removeIf { (_, entry) ->
            val expired = (now - entry.createdAtMs) > maxAgeMs || !entry.file.exists()
            if (expired) runCatching { entry.file.delete() }
            expired
        }
        val files = offlineDir.listFiles()?.sortedByDescending { it.lastModified() } ?: return
        if (files.size > 10) {
            files.drop(10).forEach { f ->
                runCatching { f.delete() }
            }
        }
    }

    private fun skipExactBytes(input: InputStream, bytesToSkip: Long): Boolean {
        var remaining = bytesToSkip
        val scratch = ByteArray(65536)
        while (remaining > 0L) {
            val chunk = minOf(scratch.size.toLong(), remaining).toInt()
            val read = input.read(scratch, 0, chunk)
            if (read <= 0) return false
            remaining -= read
        }
        return true
    }

    private fun copyExactBytes(input: InputStream, output: OutputStream, bytesToCopy: Long) {
        var remaining = bytesToCopy
        val buf = ByteArray(65536)
        while (remaining > 0L) {
            val chunk = minOf(buf.size.toLong(), remaining).toInt()
            val read = input.read(buf, 0, chunk)
            if (read <= 0) break
            output.write(buf, 0, read)
            remaining -= read
        }
    }

    private fun sendRangeNotSatisfiable(output: OutputStream, totalSize: Long) {
        val header = (
            "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                "Content-Range: bytes */$totalSize\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Content-Length: 0\r\n" +
                "Connection: close\r\n\r\n"
            ).toByteArray(Charsets.UTF_8)
        output.write(header)
        output.flush()
    }

    private fun writeStreamHeaders(
        output: OutputStream,
        mimeType: String,
        totalSize: Long,
        startByte: Long,
        endByte: Long,
        hasRange: Boolean
    ) {
        val isPartial = hasRange && totalSize > 0L && endByte >= startByte
        val contentLength = if (totalSize <= 0L || endByte < startByte) 0L else (endByte - startByte + 1L)
        val sb = StringBuilder()
        sb.append(if (isPartial) "HTTP/1.1 206 Partial Content" else "HTTP/1.1 200 OK").append("\r\n")
        sb.append("Content-Type: ").append(mimeType).append("\r\n")
        sb.append("Accept-Ranges: bytes\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n")
        sb.append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
        sb.append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Type\r\n")
        sb.append("Cache-Control: no-store\r\n")
        if (isPartial) {
            sb.append("Content-Range: bytes ").append(startByte).append('-').append(endByte).append('/').append(totalSize).append("\r\n")
        }
        sb.append("Content-Length: ").append(contentLength).append("\r\n")
        sb.append("Connection: close\r\n\r\n")
        output.write(sb.toString().toByteArray(Charsets.UTF_8))
    }

    private fun sendSimpleResponse(
        output: OutputStream,
        status: Int,
        reason: String,
        contentType: String,
        body: String
    ) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val header = (
            "HTTP/1.1 $status $reason\r\n" +
                "Content-Type: $contentType; charset=utf-8\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\n" +
                "Access-Control-Allow-Headers: Range, Content-Type\r\n" +
                "Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges, Content-Type\r\n" +
                "Content-Length: ${bytes.size}\r\n" +
                "Connection: close\r\n\r\n"
            ).toByteArray(Charsets.UTF_8)
        output.write(header)
        output.write(bytes)
        output.flush()
    }

    private fun readHttpHeaderBlock(input: InputStream): String? {
        val baos = ByteArrayOutputStream()
        var prev1 = 0
        var prev2 = 0
        var prev3 = 0
        var count = 0
        while (count < 16384) {
            val b = input.read()
            if (b == -1) break
            baos.write(b)
            count++
            if (prev3 == '\r'.code && prev2 == '\n'.code && prev1 == '\r'.code && b == '\n'.code) {
                break
            }
            prev3 = prev2
            prev2 = prev1
            prev1 = b
        }
        if (baos.size() == 0) return null
        return String(baos.toByteArray(), Charsets.ISO_8859_1)
    }

    private fun parseRangeHeader(header: String?): Pair<Long?, Long?> {
        if (header.isNullOrBlank()) return null to null
        val match = Regex("bytes\\s*=\\s*(\\d*)\\s*-\\s*(\\d*)", RegexOption.IGNORE_CASE).find(header)
            ?: return null to null
        val start = match.groupValues.getOrNull(1)?.toLongOrNull()
        val end = match.groupValues.getOrNull(2)?.toLongOrNull()
        return start to end
    }

    private fun inferMimeType(fileName: String): String {
        val lower = fileName.lowercase(Locale.US)
        return when {
            lower.endsWith(".mp4") || lower.endsWith(".m4v") || lower.endsWith(".mpeg4") -> "video/mp4"
            lower.endsWith(".mkv") -> "video/x-matroska"
            lower.endsWith(".webm") -> "video/webm"
            lower.endsWith(".mov") -> "video/quicktime"
            lower.endsWith(".avi") || lower.endsWith(".divx") -> "video/x-msvideo"
            lower.endsWith(".ts") || lower.endsWith(".m2ts") || lower.endsWith(".mts") -> "video/mp2t"
            lower.endsWith(".mpg") || lower.endsWith(".mpeg") || lower.endsWith(".m2v") || lower.endsWith(".mpv") || lower.endsWith(".vob") -> "video/mpeg"
            lower.endsWith(".wmv") || lower.endsWith(".asf") || lower.endsWith(".wtv") || lower.endsWith(".dvr-ms") -> "video/x-ms-wmv"
            lower.endsWith(".mxf") -> "video/mxf"
            lower.endsWith(".flv") || lower.endsWith(".f4v") -> "video/x-flv"
            lower.endsWith(".3gp") || lower.endsWith(".3g2") || lower.endsWith(".3gp2") -> "video/3gpp"
            lower.endsWith(".ogv") -> "video/ogg"
            lower.endsWith(".rmvb") -> "application/vnd.rn-realmedia-vbr"
            lower.endsWith(".m3u8") || lower.endsWith(".m3u") -> "application/vnd.apple.mpegurl"
            lower.endsWith(".mp3") || lower.endsWith(".mp2") -> "audio/mpeg"
            lower.endsWith(".flac") -> "audio/flac"
            lower.endsWith(".wav") -> "audio/wav"
            lower.endsWith(".ogg") || lower.endsWith(".oga") -> "audio/ogg"
            lower.endsWith(".m4a") || lower.endsWith(".m4b") || lower.endsWith(".alac") || lower.endsWith(".aac") -> "audio/mp4"
            lower.endsWith(".opus") -> "audio/opus"
            lower.endsWith(".wma") -> "audio/x-ms-wma"
            lower.endsWith(".aiff") || lower.endsWith(".aif") -> "audio/aiff"
            lower.endsWith(".mka") -> "audio/x-matroska"
            lower.endsWith(".amr") -> "audio/amr"
            lower.endsWith(".mid") || lower.endsWith(".midi") -> "audio/midi"
            lower.endsWith(".ac3") -> "audio/ac3"
            lower.endsWith(".dts") -> "audio/vnd.dts"
            lower.endsWith(".ape") || lower.endsWith(".wv") -> "audio/x-ape"
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
            lower.endsWith(".png") -> "image/png"
            lower.endsWith(".webp") -> "image/webp"
            lower.endsWith(".gif") -> "image/gif"
            lower.endsWith(".svg") -> "image/svg+xml"
            lower.endsWith(".vtt") -> "text/vtt"
            lower.endsWith(".srt") -> "application/x-subrip"
            lower.endsWith(".pdf") -> "application/pdf"
            else -> "application/octet-stream"
        }
    }

    private fun resolveLanIpv4Address(): String? {
        return try {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return null
            var fallbackPrivate: String? = null
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        val ip = addr.hostAddress ?: continue
                        if (ip.startsWith("192.168.") || ip.startsWith("10.")) {
                            return ip
                        }
                        if (fallbackPrivate == null) fallbackPrivate = ip
                    }
                }
            }
            fallbackPrivate
        } catch (_: Exception) {
            null
        }
    }
}
