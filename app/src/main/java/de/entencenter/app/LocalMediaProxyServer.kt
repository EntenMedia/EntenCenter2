package de.entencenter.app

import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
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
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class LocalMediaProxyServer {

    private data class StreamEntry(
        val token: String,
        val requestJson: String,
        val protocol: String,
        val targetPath: String,
        val mimeType: String,
        val allowLocalSelfSignedTls: Boolean,
        val configureTrust: ((HttpURLConnection) -> Unit)?
    )

    private val running = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var boundPort: Int = 0
    private var acceptThread: Thread? = null
    private val workerPool: ExecutorService = Executors.newCachedThreadPool()
    private val streamRegistry = ConcurrentHashMap<String, StreamEntry>()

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
            boundPort
        } catch (_: Exception) {
            running.set(false)
            boundPort = 0
            0
        }
    }

    fun stop() {
        running.set(false)
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
        boundPort = 0
        try { workerPool.shutdownNow() } catch (_: Exception) {}
        streamRegistry.clear()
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
        val rawFileName = targetPath.substringAfterLast('/').ifBlank { "media.mp4" }
        val safeFileName = rawFileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val mimeType = inferMimeType(rawFileName)

        if (streamRegistry.size > 64) {
            val oldest = streamRegistry.keys.firstOrNull()
            if (oldest != null) streamRegistry.remove(oldest)
        }

        val token = UUID.randomUUID().toString().replace("-", "")
        streamRegistry[token] = StreamEntry(
            token = token,
            requestJson = requestJson,
            protocol = protocol,
            targetPath = targetPath,
            mimeType = mimeType,
            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
            configureTrust = configureTrust
        )

        val lanHost = resolveLanIpv4Address() ?: "127.0.0.1"
        val encodedFileName = URLEncoder.encode(safeFileName, "UTF-8").replace("+", "%20")
        val url = "http://$lanHost:$port/stream/$token/$encodedFileName"
        return JSONObject()
            .put("ok", true)
            .put("url", url)
            .put("mimeType", mimeType)
            .toString()
    }

    private fun handleClient(socket: Socket) {
        try {
            socket.soTimeout = 30000
            val input = BufferedInputStream(socket.getInputStream())
            val output = socket.getOutputStream()

            val headerBlock = readHttpHeaderBlock(input) ?: return
            val lines = headerBlock.split("\r\n")
            val requestLine = lines.firstOrNull()?.trim() ?: return
            val parts = requestLine.split(' ')
            if (parts.size < 2) return

            val method = parts[0].uppercase(Locale.US)
            if (method != "GET" && method != "HEAD" && method != "OPTIONS") {
                sendSimpleResponse(output, 405, "Method Not Allowed", "text/plain", "Method Not Allowed")
                return
            }

            if (method == "OPTIONS") {
                val resp = (
                    "HTTP/1.1 204 No Content\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n" +
                        "Access-Control-Allow-Headers: Range, Content-Type\r\n" +
                        "Connection: close\r\n\r\n"
                    ).toByteArray(Charsets.UTF_8)
                output.write(resp)
                output.flush()
                return
            }

            val rawTarget = parts[1].substringBefore('?')
            val segments = rawTarget.trimStart('/').split('/')
            if (segments.size < 2 || segments[0] != "stream") {
                sendSimpleResponse(output, 404, "Not Found", "text/plain", "Not Found")
                return
            }
            val token = try { URLDecoder.decode(segments[1], "UTF-8") } catch (_: Exception) { segments[1] }
            val entry = streamRegistry[token]
            if (entry == null) {
                sendSimpleResponse(output, 404, "Not Found", "text/plain", "Stream expired")
                return
            }

            var rangeHeader: String? = null
            for (i in 1 until lines.size) {
                val line = lines[i]
                val colon = line.indexOf(':')
                if (colon > 0) {
                    val key = line.substring(0, colon).trim()
                    if (key.equals("Range", ignoreCase = true)) {
                        rangeHeader = line.substring(colon + 1).trim()
                    }
                }
            }

            val (rangeStart, rangeEnd) = parseRangeHeader(rangeHeader)
            val isHead = method == "HEAD"

            var metadataSent = false
            val smbErr = NasProtocolProbeHelper.statAndStreamSmbFileRange(
                requestJson = entry.requestJson,
                rangeStart = rangeStart,
                rangeEnd = rangeEnd,
                isHeadOnly = isHead,
                allowLocalSelfSignedTls = entry.allowLocalSelfSignedTls,
                configureTrust = entry.configureTrust,
                onMetadata = { totalSize, startByte, endByte ->
                    metadataSent = true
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
                    if (code in 200..299) {
                        val contentLen = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                        val contentRange = conn.getHeaderField("Content-Range")
                        val statusLine = if (code == 206) "HTTP/1.1 206 Partial Content" else "HTTP/1.1 200 OK"
                        val sb = StringBuilder()
                        sb.append(statusLine).append("\r\n")
                        sb.append("Content-Type: ").append(entry.mimeType).append("\r\n")
                        sb.append("Accept-Ranges: bytes\r\n")
                        sb.append("Access-Control-Allow-Origin: *\r\n")
                        if (!contentRange.isNullOrBlank()) {
                            sb.append("Content-Range: ").append(contentRange).append("\r\n")
                        }
                        if (contentLen >= 0L) {
                            sb.append("Content-Length: ").append(contentLen).append("\r\n")
                        }
                        sb.append("Connection: close\r\n\r\n")
                        output.write(sb.toString().toByteArray(Charsets.UTF_8))
                        if (!isHead) {
                            val buf = ByteArray(32768)
                            val stream = conn.inputStream
                            while (true) {
                                val read = stream.read(buf)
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
        sb.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
        sb.append("Access-Control-Allow-Headers: Range, Content-Type\r\n")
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
