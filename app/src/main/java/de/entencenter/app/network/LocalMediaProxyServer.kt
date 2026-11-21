package de.entencenter.app.network

import android.content.Context
import android.util.Base64
import de.entencenter.app.FritzBoxSessionHelper
import de.entencenter.app.NasProtocolProbeHelper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class LocalMediaProxyServer(private val appContext: Context) {
    private val localProxyToken: String = run {
        val bytes = ByteArray(16)
        SecureRandom().nextBytes(bytes)
        bytes.joinToString("") { "%02x".format(it) }
    }

    private val localProxySources = ConcurrentHashMap<String, JSONObject>()
    private val localProxyExecutor = Executors.newCachedThreadPool()

    @Volatile
    private var localProxySocket: ServerSocket? = null

    @Volatile
    private var localProxyPort: Int = 0

    private val localProxyRunning = AtomicBoolean(false)

    fun ensureStarted(): Int {
        if (localProxyRunning.get() && localProxyPort > 0) {
            return localProxyPort
        }
        synchronized(this) {
            if (localProxyRunning.get() && localProxyPort > 0) {
                return localProxyPort
            }
            try {
                val ss = ServerSocket(0, 32, InetAddress.getByName("0.0.0.0"))
                localProxySocket = ss
                localProxyPort = ss.localPort
                localProxyRunning.set(true)
                localProxyExecutor.execute {
                    while (localProxyRunning.get() && !ss.isClosed) {
                        try {
                            val client = ss.accept()
                            localProxyExecutor.execute { handleLocalProxyClient(client) }
                        } catch (_: Exception) {
                            if (!localProxyRunning.get() || ss.isClosed) break
                        }
                    }
                }
            } catch (_: Exception) {
                localProxyPort = 0
            }
            return localProxyPort
        }
    }

    fun stop() {
        localProxyRunning.set(false)
        try {
            localProxySocket?.close()
        } catch (_: Exception) {
        }
        localProxySocket = null
        localProxyPort = 0
        localProxyExecutor.shutdownNow()
    }

    fun registerLocalNasStreamSource(requestJson: String): String {
        return try {
            val req = JSONObject(requestJson)
            val host = req.optString("host", "").trim()
            val targetPath = req.optString("targetPath", "").ifBlank { req.optString("path", "") }.trim()
            if (targetPath.isNotEmpty() && !req.has("targetPath")) {
                req.put("targetPath", targetPath)
            }
            if (host.isEmpty() || targetPath.isEmpty()) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "NAS-Streaming erfordert Host und Dateipfad.")
                    .toString()
            }
            val port = ensureStarted()
            if (port <= 0) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "Lokaler Streaming-Proxy konnte nicht gestartet werden.")
                    .toString()
            }
            val keyRaw = "${host.lowercase()}|$targetPath|${req.optString("protocol", "fritz_upnp")}"
            val idBytes = MessageDigest.getInstance("SHA-256").digest(keyRaw.toByteArray(Charsets.UTF_8))
            val id = idBytes.take(12).joinToString("") { "%02x".format(it) }
            localProxySources[id] = req
            val ext = targetPath.substringAfterLast('/', "").substringAfterLast('.', "").lowercase().take(8)
            val fileSuffix = if (ext.isNotEmpty() && ext.all { it.isLetterOrDigit() }) "/media.$ext" else "/stream"
            val streamUrl = "http://127.0.0.1:$port$fileSuffix?id=$id&token=$localProxyToken"
            JSONObject()
                .put("ok", true)
                .put("url", streamUrl)
                .put("streamUrl", streamUrl)
                .put("port", port)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "Streaming-URL Fehler")
                .toString()
        }
    }

    fun registerLocalUriStreamSource(uriString: String, mimeTypeHint: String? = null): String? {
        val clean = uriString.trim()
        if (clean.isBlank()) return null
        val port = ensureStarted()
        if (port <= 0) return null
        return try {
            val idBytes = MessageDigest.getInstance("SHA-256").digest("local_uri|$clean".toByteArray(Charsets.UTF_8))
            val id = idBytes.take(12).joinToString("") { "%02x".format(it) }
            val ext = clean.substringBefore('?').substringAfterLast('.', "").lowercase().take(8)
                .takeIf { it.isNotEmpty() && it.all { ch -> ch.isLetterOrDigit() } } ?: "mp4"
            val req = JSONObject()
                .put("protocol", "local_uri")
                .put("localUri", clean)
                .put("targetPath", clean.substringAfterLast('/').ifBlank { "media.$ext" })
                .put("mimeType", mimeTypeHint?.takeIf { it.isNotBlank() } ?: inferStreamMimeType(clean))
            localProxySources[id] = req
            "http://127.0.0.1:$port/media.$ext?id=$id&token=$localProxyToken"
        } catch (_: Exception) {
            null
        }
    }

    fun rewriteLoopbackUrlForLan(rawUrl: String, castTargetHost: String): String {
        val trimmed = rawUrl.trim()
        if (!trimmed.startsWith("http://", true) && !trimmed.startsWith("https://", true)) {
            return trimmed
        }
        return try {
            val parsed = URL(trimmed)
            val urlHost = parsed.host?.lowercase(Locale.US) ?: ""
            if (urlHost == "127.0.0.1" || urlHost == "localhost") {
                val lanIp = pickLanIpForTarget(castTargetHost) ?: return trimmed
                val portPart = if (parsed.port > 0) ":${parsed.port}" else ""
                val filePart = parsed.file.ifEmpty { "/" }
                "${parsed.protocol}://$lanIp$portPart$filePart"
            } else {
                trimmed
            }
        } catch (_: Exception) {
            trimmed
        }
    }

    private fun pickLanIpForTarget(targetHost: String): String? {
        val ifaces = getLocalLanIpv4Interfaces()
        if (ifaces.isEmpty()) return null
        val targetParts = targetHost.trim().split('.')
        if (targetParts.size == 4) {
            val prefix3 = "${targetParts[0]}.${targetParts[1]}.${targetParts[2]}."
            ifaces.firstOrNull { it.first.startsWith(prefix3) }?.let { return it.first }
            val prefix2 = "${targetParts[0]}.${targetParts[1]}."
            ifaces.firstOrNull { it.first.startsWith(prefix2) }?.let { return it.first }
        }
        return ifaces.firstOrNull()?.first
    }

    private fun handleLocalProxyClient(client: Socket) {
        try {
            client.soTimeout = 30000
            val input = client.getInputStream().bufferedReader(Charsets.ISO_8859_1)
            val requestLine = input.readLine() ?: return
            val parts = requestLine.split(" ")
            val method = parts.getOrNull(0)?.uppercase(Locale.US) ?: "GET"
            val rawUri = parts.getOrNull(1) ?: "/"
            val headers = HashMap<String, String>()
            while (true) {
                val line = input.readLine() ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon > 0) {
                    headers[line.substring(0, colon).trim().lowercase(Locale.US)] =
                        line.substring(colon + 1).trim()
                }
            }

            val out = client.getOutputStream()
            fun sendError(statusCode: Int, statusText: String, msg: String) {
                val body = msg.toByteArray(Charsets.UTF_8)
                val hdr = "HTTP/1.1 $statusCode $statusText\r\n" +
                    "Content-Type: text/plain; charset=utf-8\r\n" +
                    "Content-Length: ${body.size}\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Connection: close\r\n\r\n"
                out.write(hdr.toByteArray(Charsets.ISO_8859_1))
                if (method != "HEAD") out.write(body)
                out.flush()
            }

            if (method == "OPTIONS") {
                val hdr = "HTTP/1.1 204 No Content\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Access-Control-Allow-Headers: Range, Content-Type\r\n" +
                    "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n" +
                    "Connection: close\r\n\r\n"
                out.write(hdr.toByteArray(Charsets.ISO_8859_1))
                out.flush()
                return
            }

            if (method != "GET" && method != "HEAD") {
                sendError(405, "Method Not Allowed", "Method not allowed")
                return
            }

            val query = rawUri.substringAfter('?', "")
            val params = HashMap<String, String>()
            for (pair in query.split('&')) {
                val eq = pair.indexOf('=')
                if (eq > 0) {
                    val k = URLDecoder.decode(pair.substring(0, eq), "UTF-8")
                    val v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                    params[k] = v
                }
            }

            if (params["token"] != localProxyToken) {
                sendError(403, "Forbidden", "Ungültiges Proxy-Token.")
                return
            }
            val srcId = params["id"] ?: ""
            val req = localProxySources[srcId]
            if (req == null) {
                sendError(404, "Not Found", "Stream-Quelle nicht gefunden.")
                return
            }

            val isDownload = params["download"] == "1"
            val targetPath = req.optString("targetPath", "")
            val mimeType = inferStreamMimeType(targetPath)
            val fileName = targetPath.substringAfterLast('/', "media.bin").ifBlank { "media.bin" }
            val rangeHdr = if (isDownload) null else headers["range"]
            var reqRangeStart: Long? = null
            var reqRangeEnd: Long? = null
            if (!rangeHdr.isNullOrBlank() && rangeHdr.startsWith("bytes=", true)) {
                val spec = rangeHdr.substring(6).substringBefore(',').trim()
                val dash = spec.indexOf('-')
                if (dash >= 0) {
                    val sPart = spec.substring(0, dash).trim()
                    val ePart = spec.substring(dash + 1).trim()
                    reqRangeStart = sPart.toLongOrNull()
                    reqRangeEnd = ePart.toLongOrNull()
                }
            }

            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase(Locale.US)
            val host = req.optString("host", "").trim()
            val isFritzLike = proto.contains("fritz", true) || host.contains("fritz", true)

            if (proto == "local_uri") {
                val uriStr = req.optString("localUri", "").trim()
                val effectiveMime = req.optString("mimeType", mimeType).ifBlank { mimeType }
                serveLocalUriRange(
                    uriStr = uriStr,
                    mimeType = effectiveMime,
                    fileName = fileName,
                    isDownload = isDownload,
                    method = method,
                    rangeStart = reqRangeStart,
                    rangeEnd = reqRangeEnd,
                    out = out,
                    sendError = ::sendError
                )
                return
            }

            if (proto == "webdav" || proto == "webdav_http" || proto == "webdav_https") {
                val rawHost = host.removePrefix("http://").removePrefix("https://").substringBefore("/").substringBefore(":")
                val useTls = req.optBoolean("useTls", false) || proto.contains("https", true)
                val port = req.optInt("port", if (useTls) 443 else 80)
                val username = req.optString("username", "").trim()
                val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
                val basePath = req.optString("shareOrPath", "").trim().trimEnd('/')
                val cleanTarget = "/" + targetPath.replace('\\', '/').trimStart('/')
                val fullPath = if (basePath.isNotBlank() && !cleanTarget.startsWith(basePath)) {
                    "${if (basePath.startsWith("/")) basePath else "/$basePath"}$cleanTarget"
                } else cleanTarget
                val scheme = if (useTls) "https" else "http"
                val portSuffix = if ((useTls && port == 443) || (!useTls && port == 80)) "" else ":$port"
                val conn = (URL("$scheme://$rawHost$portSuffix$fullPath").openConnection() as HttpURLConnection).apply {
                    NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                    requestMethod = method
                    connectTimeout = 7000
                    readTimeout = 30000
                    if (username.isNotEmpty() || password.isNotEmpty()) {
                        val auth = Base64.encodeToString("$username:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                        setRequestProperty("Authorization", "Basic $auth")
                    }
                    if (!rangeHdr.isNullOrBlank()) setRequestProperty("Range", rangeHdr)
                }
                try {
                    val code = conn.responseCode
                    val statusLine = if (code == 206) "HTTP/1.1 206 Partial Content" else "HTTP/1.1 $code OK"
                    val lenHdr = conn.getHeaderField("Content-Length")
                    val crHdr = conn.getHeaderField("Content-Range")
                    val hdrSb = StringBuilder("$statusLine\r\n")
                        .append("Content-Type: $mimeType\r\n")
                        .append("Accept-Ranges: bytes\r\n")
                        .append("Access-Control-Allow-Origin: *\r\n")
                        .append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                        .append("Connection: close\r\n")
                    if (!lenHdr.isNullOrBlank()) hdrSb.append("Content-Length: $lenHdr\r\n")
                    if (!crHdr.isNullOrBlank()) hdrSb.append("Content-Range: $crHdr\r\n")
                    if (isDownload) hdrSb.append("Content-Disposition: attachment; filename=\"${URLEncoder.encode(fileName, "UTF-8")}\"\r\n")
                    hdrSb.append("\r\n")
                    out.write(hdrSb.toString().toByteArray(Charsets.ISO_8859_1))
                    if (method != "HEAD" && code in 200..299) {
                        val buf = ByteArray(32768)
                        conn.inputStream.use { ins ->
                            while (true) {
                                val r = ins.read(buf)
                                if (r <= 0) break
                                out.write(buf, 0, r)
                            }
                        }
                    }
                    out.flush()
                } finally {
                    conn.disconnect()
                }
                return
            }

            val smbReq = JSONObject(req.toString()).apply {
                put("port", NasProtocolProbeHelper.sanitizeSmbPort(if (has("port") && !isNull("port")) optInt("port", 445) else 445))
                if (isFritzLike) {
                    put("isFritzBox", true)
                    if (optString("shareOrPath", "").isBlank()) put("shareOrPath", "FRITZ.NAS")
                }
            }.toString()

            var headersSent = false
            val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
            val smbErr = NasProtocolProbeHelper.statAndStreamSmbFileRange(
                requestJson = smbReq,
                rangeStart = reqRangeStart,
                rangeEnd = reqRangeEnd,
                isHeadOnly = (method == "HEAD"),
                allowLocalSelfSignedTls = allowTls,
                configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) },
                onMetadata = { totalSize, startByte, endByte ->
                    val hasRange = reqRangeStart != null || reqRangeEnd != null
                    if (hasRange && totalSize > 0L && startByte >= totalSize) {
                        val hdr = "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                            "Content-Range: bytes */$totalSize\r\n" +
                            "Access-Control-Allow-Origin: *\r\n" +
                            "Connection: close\r\n\r\n"
                        out.write(hdr.toByteArray(Charsets.ISO_8859_1))
                        out.flush()
                        headersSent = true
                        return@statAndStreamSmbFileRange false
                    }
                    val contentLen = if (totalSize <= 0L) 0L else (endByte - startByte + 1L).coerceAtLeast(0L)
                    val hdrSb = StringBuilder()
                    if (hasRange && totalSize > 0L) {
                        hdrSb.append("HTTP/1.1 206 Partial Content\r\n")
                        hdrSb.append("Content-Range: bytes $startByte-$endByte/$totalSize\r\n")
                    } else {
                        hdrSb.append("HTTP/1.1 200 OK\r\n")
                    }
                    hdrSb.append("Content-Type: $mimeType\r\n")
                    hdrSb.append("Accept-Ranges: bytes\r\n")
                    hdrSb.append("Content-Length: $contentLen\r\n")
                    hdrSb.append("Access-Control-Allow-Origin: *\r\n")
                    hdrSb.append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                    hdrSb.append("Cache-Control: private, max-age=60\r\n")
                    if (isDownload) {
                        hdrSb.append("Content-Disposition: attachment; filename=\"${URLEncoder.encode(fileName, "UTF-8")}\"\r\n")
                    }
                    hdrSb.append("Connection: close\r\n\r\n")
                    out.write(hdrSb.toString().toByteArray(Charsets.ISO_8859_1))
                    out.flush()
                    headersSent = true
                    method != "HEAD"
                },
                onChunk = { buffer, length ->
                    try {
                        out.write(buffer, 0, length)
                        true
                    } catch (_: Exception) {
                        false
                    }
                }
            )

            if (smbErr == null) {
                try {
                    out.flush()
                } catch (_: Exception) {
                }
                return
            }

            if (!headersSent && isFritzLike) {
                val fritzConn = FritzBoxSessionHelper.openFritzNasFileStream(
                    requestJson = req.toString(),
                    rangeHeader = rangeHdr,
                    isHeadOnly = (method == "HEAD"),
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
                if (fritzConn != null) {
                    try {
                        val code = fritzConn.responseCode
                        if (code in 200..299) {
                            val statusLine = if (code == 206) "HTTP/1.1 206 Partial Content" else "HTTP/1.1 200 OK"
                            val lenHdr = fritzConn.getHeaderField("Content-Length")
                            val crHdr = fritzConn.getHeaderField("Content-Range")
                            val hdrSb = StringBuilder("$statusLine\r\n")
                                .append("Content-Type: $mimeType\r\n")
                                .append("Accept-Ranges: bytes\r\n")
                                .append("Access-Control-Allow-Origin: *\r\n")
                                .append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                                .append("Connection: close\r\n")
                            if (!lenHdr.isNullOrBlank()) hdrSb.append("Content-Length: $lenHdr\r\n")
                            if (!crHdr.isNullOrBlank()) hdrSb.append("Content-Range: $crHdr\r\n")
                            if (isDownload) hdrSb.append("Content-Disposition: attachment; filename=\"${URLEncoder.encode(fileName, "UTF-8")}\"\r\n")
                            hdrSb.append("\r\n")
                            out.write(hdrSb.toString().toByteArray(Charsets.ISO_8859_1))
                            if (method != "HEAD") {
                                val buf = ByteArray(32768)
                                fritzConn.inputStream.use { ins ->
                                    while (true) {
                                        val r = ins.read(buf)
                                        if (r <= 0) break
                                        out.write(buf, 0, r)
                                    }
                                }
                            }
                            out.flush()
                            return
                        }
                    } finally {
                        fritzConn.disconnect()
                    }
                }
            }

            if (!headersSent) {
                sendError(502, "Bad Gateway", smbErr)
            }
        } catch (_: Exception) {
        } finally {
            try {
                client.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun serveLocalUriRange(
        uriStr: String,
        mimeType: String,
        fileName: String,
        isDownload: Boolean,
        method: String,
        rangeStart: Long?,
        rangeEnd: Long?,
        out: java.io.OutputStream,
        sendError: (Int, String, String) -> Unit
    ) {
        try {
            val uri = android.net.Uri.parse(uriStr)
            val afd = if (uri.scheme.equals("file", ignoreCase = true) && !uri.path.isNullOrBlank()) {
                val f = java.io.File(uri.path!!)
                if (!f.exists() || !f.canRead()) {
                    sendError(404, "Not Found", "Lokale Datei nicht gefunden.")
                    return
                }
                android.os.ParcelFileDescriptor.open(f, android.os.ParcelFileDescriptor.MODE_READ_ONLY)
                    .let { android.content.res.AssetFileDescriptor(it, 0, f.length()) }
            } else {
                appContext.contentResolver.openAssetFileDescriptor(uri, "r")
            }

            if (afd == null) {
                sendError(404, "Not Found", "Lokaler Stream konnte nicht geöffnet werden.")
                return
            }

            afd.use { descriptor ->
                val totalSize = descriptor.length
                val hasRange = (rangeStart != null || rangeEnd != null) && totalSize > 0L
                val startByte = if (hasRange) (rangeStart ?: 0L).coerceAtLeast(0L) else 0L
                val endByte = if (hasRange) {
                    (rangeEnd ?: (totalSize - 1L)).coerceIn(startByte, (totalSize - 1L).coerceAtLeast(startByte))
                } else {
                    (totalSize - 1L).coerceAtLeast(0L)
                }

                if (hasRange && startByte >= totalSize) {
                    val hdr = "HTTP/1.1 416 Range Not Satisfiable\r\n" +
                        "Content-Range: bytes */$totalSize\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Connection: close\r\n\r\n"
                    out.write(hdr.toByteArray(Charsets.ISO_8859_1))
                    out.flush()
                    return
                }

                val hdrSb = StringBuilder()
                if (hasRange) {
                    val contentLen = (endByte - startByte + 1L).coerceAtLeast(0L)
                    hdrSb.append("HTTP/1.1 206 Partial Content\r\n")
                    hdrSb.append("Content-Range: bytes $startByte-$endByte/$totalSize\r\n")
                    hdrSb.append("Content-Length: $contentLen\r\n")
                } else {
                    hdrSb.append("HTTP/1.1 200 OK\r\n")
                    if (totalSize >= 0L) hdrSb.append("Content-Length: $totalSize\r\n")
                }
                hdrSb.append("Content-Type: $mimeType\r\n")
                hdrSb.append("Accept-Ranges: bytes\r\n")
                hdrSb.append("Access-Control-Allow-Origin: *\r\n")
                hdrSb.append("Access-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\n")
                if (isDownload) {
                    hdrSb.append("Content-Disposition: attachment; filename=\"${URLEncoder.encode(fileName, "UTF-8")}\"\r\n")
                }
                hdrSb.append("Connection: close\r\n\r\n")
                out.write(hdrSb.toString().toByteArray(Charsets.ISO_8859_1))
                out.flush()

                if (method != "HEAD") {
                    descriptor.createInputStream().use { ins ->
                        if (startByte > 0L) {
                            var toSkip = startByte
                            val skipBuf = ByteArray(16384)
                            while (toSkip > 0L) {
                                val skipped = ins.skip(toSkip)
                                if (skipped > 0L) {
                                    toSkip -= skipped
                                } else {
                                    val r = ins.read(skipBuf, 0, minOf(skipBuf.size.toLong(), toSkip).toInt())
                                    if (r <= 0) break
                                    toSkip -= r
                                }
                            }
                        }
                        val buf = ByteArray(32768)
                        var remaining = if (hasRange) (endByte - startByte + 1L) else Long.MAX_VALUE
                        while (remaining > 0L) {
                            val maxRead = minOf(buf.size.toLong(), remaining).toInt()
                            val r = ins.read(buf, 0, maxRead)
                            if (r <= 0) break
                            out.write(buf, 0, r)
                            if (hasRange) remaining -= r
                        }
                    }
                    out.flush()
                }
            }
        } catch (e: Exception) {
            runCatching { sendError(500, "Internal Server Error", e.localizedMessage ?: "Lokaler Stream-Fehler") }
        }
    }

    companion object {
        fun getLocalLanIpv4Interfaces(): List<Pair<String, ByteArray>> {
            val list = mutableListOf<Pair<String, ByteArray>>()
            try {
                val ifaces = NetworkInterface.getNetworkInterfaces() ?: return list
                val candidates = mutableListOf<Triple<Int, String, ByteArray>>()
                while (ifaces.hasMoreElements()) {
                    val nif = ifaces.nextElement()
                    if (!nif.isUp || nif.isLoopback) continue
                    val ifName = (nif.name ?: "").lowercase()
                    val addrs = nif.inetAddresses
                    while (addrs.hasMoreElements()) {
                        val addr = addrs.nextElement()
                        if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                            val ip = addr.hostAddress ?: continue
                            val priority = when {
                                ifName.startsWith("wlan") || ifName.startsWith("eth") -> 0
                                ip.startsWith("192.168.") -> 1
                                else -> 2
                            }
                            candidates.add(Triple(priority, ip, addr.address))
                        }
                    }
                }
                candidates.sortBy { it.first }
                for (c in candidates) {
                    list.add(c.second to c.third)
                }
            } catch (_: Exception) {
            }
            return list
        }

        fun inferStreamMimeType(targetPath: String): String {
            val lower = targetPath.lowercase(Locale.US)
            return when {
                lower.endsWith(".mp4") || lower.endsWith(".m4v") -> "video/mp4"
                lower.endsWith(".webm") -> "video/webm"
                lower.endsWith(".mov") -> "video/quicktime"
                lower.endsWith(".mkv") -> "video/x-matroska"
                lower.endsWith(".avi") -> "video/x-msvideo"
                lower.endsWith(".ts") || lower.endsWith(".m2ts") || lower.endsWith(".mts") -> "video/mp2t"
                lower.endsWith(".mpg") || lower.endsWith(".mpeg") -> "video/mpeg"
                lower.endsWith(".wmv") || lower.endsWith(".asf") -> "video/x-ms-wmv"
                lower.endsWith(".flv") || lower.endsWith(".f4v") -> "video/x-flv"
                lower.endsWith(".3gp") || lower.endsWith(".3g2") -> "video/3gpp"
                lower.endsWith(".ogv") -> "video/ogg"
                lower.endsWith(".vob") -> "video/dvd"
                lower.endsWith(".divx") || lower.endsWith(".rmvb") -> "video/x-msvideo"
                lower.endsWith(".m3u8") || lower.endsWith(".m3u") -> "application/vnd.apple.mpegurl"
                lower.endsWith(".mp3") -> "audio/mpeg"
                lower.endsWith(".m4a") || lower.endsWith(".m4b") || lower.endsWith(".alac") -> "audio/mp4"
                lower.endsWith(".aac") -> "audio/aac"
                lower.endsWith(".flac") -> "audio/flac"
                lower.endsWith(".wav") -> "audio/wav"
                lower.endsWith(".ogg") || lower.endsWith(".oga") || lower.endsWith(".opus") -> "audio/ogg"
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
                lower.endsWith(".bmp") -> "image/bmp"
                lower.endsWith(".heic") || lower.endsWith(".heif") -> "image/heic"
                lower.endsWith(".avif") -> "image/avif"
                lower.endsWith(".svg") -> "image/svg+xml"
                lower.endsWith(".tiff") || lower.endsWith(".tif") -> "image/tiff"
                lower.endsWith(".pdf") -> "application/pdf"
                lower.endsWith(".epub") -> "application/epub+zip"
                lower.endsWith(".srt") || lower.endsWith(".txt") -> "text/plain; charset=utf-8"
                lower.endsWith(".vtt") -> "text/vtt; charset=utf-8"
                else -> "application/octet-stream"
            }
        }
    }
}
