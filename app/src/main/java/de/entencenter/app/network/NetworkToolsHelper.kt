package de.entencenter.app.network

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.util.Base64
import de.entencenter.app.FritzBoxSessionHelper
import de.entencenter.app.NasProtocolProbeHelper
import de.entencenter.app.SecureVaultHelper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.ConnectException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.net.URL
import java.nio.channels.SelectionKey
import java.nio.channels.Selector
import java.nio.channels.SocketChannel
import java.nio.charset.Charset
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLException

class NetworkToolsHelper(private val appContext: Context) {

    companion object {
        private val ALTERNATIVE_ENTENCENTER_PORTS =
            listOf(3001, 3002, 3005, 3010, 8000, 8080, 8081, 8443, 8888, 9000, 9090)
    }

    fun getSavedServerUrl(): String {
        return appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .getString(NasTrustManager.KEY_SERVER_URL, "") ?: ""
    }

    fun setSavedServerUrl(url: String?) {
        val clean = url?.trim()?.trimEnd('/') ?: ""
        appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .apply {
                if (clean.isEmpty()) remove(NasTrustManager.KEY_SERVER_URL)
                else putString(NasTrustManager.KEY_SERVER_URL, clean)
            }
            .apply()
    }

    fun getPreferredAlternativePort(): Int {
        val saved = appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .getInt(NasTrustManager.KEY_PREFERRED_ALT_PORT, 3001)
        return if (saved in 1..65535 && saved != 3000) saved else 3001
    }

    fun setPreferredAlternativePort(port: Int) {
        val safePort = if (port in 1..65535 && port != 3000) port else 3001
        appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(NasTrustManager.KEY_PREFERRED_ALT_PORT, safePort)
            .apply()
    }

    fun getLocalOnboardingBuffer(): String {
        val stored = appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .getString(NasTrustManager.KEY_ONBOARDING_BUFFER, "") ?: ""
        return SecureVaultHelper.decryptString(stored)
    }

    fun setLocalOnboardingBuffer(jsonPayload: String?): Boolean {
        val clean = jsonPayload?.trim() ?: ""
        val valueToStore = if (clean.isEmpty()) "" else SecureVaultHelper.encryptString(clean)
        if (clean.isNotEmpty() && valueToStore.isEmpty()) return false
        appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .apply {
                if (valueToStore.isEmpty()) remove(NasTrustManager.KEY_ONBOARDING_BUFFER)
                else putString(NasTrustManager.KEY_ONBOARDING_BUFFER, valueToStore)
            }
            .apply()
        return true
    }

    fun clearLocalOnboardingBuffer() {
        appContext.getSharedPreferences(NasTrustManager.PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(NasTrustManager.KEY_ONBOARDING_BUFFER)
            .apply()
    }

    fun fritzBoxChallengeLogin(requestJson: String): String {
        return FritzBoxSessionHelper.authenticateAndReuseSid(
            requestJson = requestJson,
            allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
        )
    }

    fun probeUniversalNas(requestJson: String): String {
        return NasProtocolProbeHelper.probeUniversalNasJson(
            requestJson = requestJson,
            allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
        )
    }

    fun testNasProtocolConnection(requestJson: String): String {
        return NasProtocolProbeHelper.testSingleProtocolJson(
            requestJson = requestJson,
            allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
        )
    }

    fun probeBridgeNasHealth(requestJson: String): String {
        return NasProtocolProbeHelper.probeBridgeNasHealthJson(
            requestJson = requestJson,
            allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
        )
    }

    fun wakeNasDevice(requestJson: String): String {
        return NasProtocolProbeHelper.wakeNasDeviceJson(
            requestJson = requestJson,
            allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
        )
    }

    fun openExternalMediaPlayer(url: String?, mimeType: String?, title: String?): Boolean {
        val cleanUrl = (url ?: "").trim()
        if (!cleanUrl.startsWith("http://", ignoreCase = true) &&
            !cleanUrl.startsWith("https://", ignoreCase = true)
        ) {
            return false
        }
        val cleanMime = (mimeType ?: "").split(';').firstOrNull()?.trim()
            ?.takeIf { it.isNotEmpty() && it != "application/octet-stream" }
            ?: LocalMediaProxyServer.inferStreamMimeType(cleanUrl.substringBefore('?'))
                .takeIf { it != "application/octet-stream" }
            ?: "video/*"
        return try {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(Uri.parse(cleanUrl), cleanMime)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                if (!title.isNullOrBlank()) {
                    putExtra("title", title.trim())
                }
            }
            val chooser = Intent.createChooser(
                intent,
                title?.takeIf { it.isNotBlank() }?.let { "Abspielen mit… ($it)" } ?: "Medienplayer wählen"
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            appContext.startActivity(chooser)
            true
        } catch (_: Exception) {
            try {
                val fallback = Intent(Intent.ACTION_VIEW, Uri.parse(cleanUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                appContext.startActivity(fallback)
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    private fun sanitizeSmbRequestJson(requestJson: String): String {
        val obj = JSONObject(requestJson)
        val rawPort = if (obj.has("port") && !obj.isNull("port")) obj.optInt("port", 445) else 445
        obj.put("port", NasProtocolProbeHelper.sanitizeSmbPort(rawPort))
        return obj.toString()
    }

    fun performGenericNasBrowse(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase()
            when (proto) {
                "smb", "cifs" -> {
                    val smbRaw = NasProtocolProbeHelper.browseSmbDirectoriesJson(
                        requestJson = sanitizeSmbRequestJson(requestJson),
                        allowLocalSelfSignedTls = allowTls,
                        configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                    )
                    val smbObj = JSONObject(smbRaw)
                    val host = req.optString("host", "").lowercase()
                    if (smbObj.optString("source") != "smb_live" &&
                        (host.contains("fritz") || req.optBoolean("isFritzBox", false) || req.optString("fritzPassword").isNotEmpty())
                    ) {
                        val fritzRaw = FritzBoxSessionHelper.browseFritzNasDirectories(
                            requestJson = requestJson,
                            allowLocalSelfSignedTls = allowTls,
                            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                        )
                        val fritzObj = JSONObject(fritzRaw)
                        if (fritzObj.optString("source") != "nas_template") return fritzRaw
                    }
                    smbRaw
                }
                else -> FritzBoxSessionHelper.browseFritzNasDirectories(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
            }
        } catch (e: Exception) {
            JSONObject()
                .put("ok", true)
                .put("currentPath", "/")
                .put("entries", JSONArray())
                .put("source", "nas_template")
                .put("writable", false)
                .put("warning", e.message ?: "Verzeichnis-Abfrage fehlgeschlagen")
                .toString()
        }
    }

    fun performGenericNasProvision(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase()
            when (proto) {
                "smb", "cifs" -> {
                    val smbRaw = NasProtocolProbeHelper.provisionSmbBackendJson(
                        requestJson = sanitizeSmbRequestJson(requestJson),
                        allowLocalSelfSignedTls = allowTls,
                        configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                    )
                    val smbObj = JSONObject(smbRaw)
                    val host = req.optString("host", "").lowercase()
                    if (!smbObj.optBoolean("remoteWriteOk", false) &&
                        (host.contains("fritz") || req.optBoolean("isFritzBox", false) || req.optString("fritzPassword").isNotEmpty())
                    ) {
                        val fritzRaw = FritzBoxSessionHelper.provisionFritzNasBackend(
                            requestJson = requestJson,
                            allowLocalSelfSignedTls = allowTls,
                            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                        )
                        val fritzObj = JSONObject(fritzRaw)
                        if (fritzObj.optBoolean("remoteWriteOk", false)) return fritzRaw
                    }
                    smbRaw
                }
                else -> FritzBoxSessionHelper.provisionFritzNasBackend(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
            }
        } catch (e: Exception) {
            JSONObject()
                .put("ok", true)
                .put("backendPath", "/EntenCenter-Backend")
                .put("remoteWriteOk", false)
                .put("localBridgeReady", true)
                .put("connectionKeptAlive", true)
                .put("warning", e.message ?: "Provisionierung fehlgeschlagen")
                .toString()
        }
    }

    private fun performWebDavWriteFile(req: JSONObject): String {
        val rawHost = req.optString("host", "").trim()
            .removePrefix("http://").removePrefix("https://").substringBefore("/").substringBefore(":")
        val useTls = req.optBoolean("useTls", false) || req.optString("protocol", "").contains("https", true)
        val port = req.optInt("port", if (useTls) 443 else 80)
        val username = req.optString("username", "").trim()
        val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
        val basePath = req.optString("shareOrPath", "").trim().trimEnd('/')
        val targetPath = "/" + req.optString("targetPath", "").trim().replace('\\', '/').trimStart('/')
        val fullPath = if (basePath.isNotBlank() && !targetPath.startsWith(basePath)) {
            "${if (basePath.startsWith("/")) basePath else "/$basePath"}$targetPath"
        } else targetPath
        val scheme = if (useTls) "https" else "http"
        val portSuffix = if ((useTls && port == 443) || (!useTls && port == 80)) "" else ":$port"
        val contentBase64 = req.optString("contentBase64", "")
        val bytes = if (contentBase64.isNotEmpty()) {
            Base64.decode(contentBase64, Base64.DEFAULT)
        } else {
            req.optString("content", "").toByteArray(Charsets.UTF_8)
        }
        val basicAuth = if (username.isNotEmpty() || password.isNotEmpty()) {
            "Basic " + Base64.encodeToString("$username:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        } else null

        val parentDir = fullPath.substringBeforeLast('/', "")
        if (parentDir.isNotBlank()) {
            val segments = parentDir.split('/').filter { it.isNotBlank() }
            var acc = ""
            for (seg in segments) {
                acc += "/$seg"
                try {
                    val mkConn = (URL("$scheme://$rawHost$portSuffix$acc").openConnection() as HttpURLConnection).apply {
                        NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                        requestMethod = "MKCOL"
                        connectTimeout = 4000
                        readTimeout = 4000
                        if (basicAuth != null) setRequestProperty("Authorization", basicAuth)
                    }
                    try { mkConn.responseCode } finally { mkConn.disconnect() }
                } catch (_: Exception) {}
            }
        }

        val url = "$scheme://$rawHost$portSuffix$fullPath"
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
            requestMethod = "PUT"
            connectTimeout = 5000
            readTimeout = 20000
            doOutput = true
            if (basicAuth != null) setRequestProperty("Authorization", basicAuth)
            setRequestProperty("Content-Type", req.optString("contentType", "application/octet-stream"))
        }
        return try {
            conn.outputStream.use { it.write(bytes) }
            val code = conn.responseCode
            if (code in 200..299) {
                JSONObject()
                    .put("ok", true)
                    .put("transport", "webdav")
                    .put("filePath", targetPath)
                    .put("bytesWritten", bytes.size)
                    .put("verified", true)
                    .put("message", "Datei „$targetPath“ per WebDAV gespeichert.")
                    .toString()
            } else {
                JSONObject().put("ok", false).put("filePath", targetPath)
                    .put("error", "WebDAV PUT HTTP $code ($url)").toString()
            }
        } finally {
            conn.disconnect()
        }
    }

    private fun performWebDavReadFile(req: JSONObject): String {
        val rawHost = req.optString("host", "").trim()
            .removePrefix("http://").removePrefix("https://").substringBefore("/").substringBefore(":")
        val useTls = req.optBoolean("useTls", false) || req.optString("protocol", "").contains("https", true)
        val port = req.optInt("port", if (useTls) 443 else 80)
        val username = req.optString("username", "").trim()
        val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
        val basePath = req.optString("shareOrPath", "").trim().trimEnd('/')
        val targetPath = "/" + req.optString("targetPath", "").trim().replace('\\', '/').trimStart('/')
        val fullPath = if (basePath.isNotBlank() && !targetPath.startsWith(basePath)) {
            "${if (basePath.startsWith("/")) basePath else "/$basePath"}$targetPath"
        } else targetPath
        val scheme = if (useTls) "https" else "http"
        val portSuffix = if ((useTls && port == 443) || (!useTls && port == 80)) "" else ":$port"
        val url = "$scheme://$rawHost$portSuffix$fullPath"
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
            requestMethod = "GET"
            connectTimeout = 5000
            readTimeout = 10000
            if (username.isNotEmpty() || password.isNotEmpty()) {
                val auth = Base64.encodeToString("$username:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                setRequestProperty("Authorization", "Basic $auth")
            }
        }
        return try {
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val content = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code in 200..299) {
                JSONObject()
                    .put("ok", true)
                    .put("filePath", targetPath)
                    .put("bytesRead", content.toByteArray(Charsets.UTF_8).size)
                    .put("content", content)
                    .toString()
            } else {
                JSONObject().put("ok", false).put("error", "WebDAV GET HTTP $code").toString()
            }
        } finally {
            conn.disconnect()
        }
    }

    fun performGenericNasWriteFile(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase()
            when (proto) {
                "smb", "cifs" -> {
                    val smbRaw = NasProtocolProbeHelper.writeSmbFileJson(
                        requestJson = sanitizeSmbRequestJson(requestJson),
                        allowLocalSelfSignedTls = allowTls,
                        configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                    )
                    val smbObj = JSONObject(smbRaw)
                    if (smbObj.optBoolean("ok", false)) return smbRaw
                    val host = req.optString("host", "").trim()
                    val looksLikeFritz = host.contains("fritz", true) ||
                        req.optBoolean("isFritzBox", false) ||
                        req.optString("fritzPassword").isNotEmpty() ||
                        FritzBoxSessionHelper.isLocalLanHost(host)
                    if (looksLikeFritz) {
                        val fritzRaw = FritzBoxSessionHelper.writeFritzNasFileJson(
                            requestJson = requestJson,
                            allowLocalSelfSignedTls = allowTls,
                            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                        )
                        val fritzObj = JSONObject(fritzRaw)
                        if (fritzObj.optBoolean("ok", false)) return fritzRaw
                    }
                    smbRaw
                }
                "webdav_http", "webdav_https", "webdav" -> performWebDavWriteFile(req)
                else -> FritzBoxSessionHelper.writeFritzNasFileJson(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
            }
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "Datei konnte nicht auf das NAS geschrieben werden")
                .toString()
        }
    }

    fun performGenericNasReadFile(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase()
            when (proto) {
                "smb", "cifs" -> NasProtocolProbeHelper.readSmbFileJson(
                    requestJson = sanitizeSmbRequestJson(requestJson),
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
                "webdav_http", "webdav_https", "webdav" -> performWebDavReadFile(req)
                else -> FritzBoxSessionHelper.readFritzNasFileJson(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
            }
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "Datei konnte nicht vom NAS gelesen werden")
                .toString()
        }
    }

    private fun performWebDavStorageStats(req: JSONObject): String? {
        val rawHost = req.optString("host", "").trim()
            .removePrefix("http://").removePrefix("https://").substringBefore("/").substringBefore(":")
        if (rawHost.isEmpty()) return null
        val useTls = req.optBoolean("useTls", false) || req.optString("protocol", "").contains("https", true)
        val port = req.optInt("port", if (useTls) 443 else 80)
        val username = req.optString("username", "").trim()
        val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
        val basePath = req.optString("shareOrPath", "/").trim().let { if (it.startsWith("/")) it else "/$it" }
        val scheme = if (useTls) "https" else "http"
        val portSuffix = if ((useTls && port == 443) || (!useTls && port == 80)) "" else ":$port"
        val url = "$scheme://$rawHost$portSuffix$basePath"
        return try {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                requestMethod = "PROPFIND"
                connectTimeout = 4500
                readTimeout = 4500
                doOutput = true
                setRequestProperty("Depth", "0")
                setRequestProperty("Content-Type", "application/xml; charset=utf-8")
                if (username.isNotEmpty() || password.isNotEmpty()) {
                    val auth = Base64.encodeToString("$username:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
                    setRequestProperty("Authorization", "Basic $auth")
                }
            }
            conn.outputStream.use {
                it.write(
                    "<?xml version=\"1.0\" encoding=\"utf-8\"?><D:propfind xmlns:D=\"DAV:\"><D:prop><D:quota-available-bytes/><D:quota-used-bytes/></D:prop></D:propfind>"
                        .toByteArray(Charsets.UTF_8)
                )
            }
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            conn.disconnect()
            val availMatch = Regex("<(?:[a-zA-Z0-9_-]+:)?quota-available-bytes[^>]*>(\\d+)<", RegexOption.IGNORE_CASE).find(body)
            val usedMatch = Regex("<(?:[a-zA-Z0-9_-]+:)?quota-used-bytes[^>]*>(\\d+)<", RegexOption.IGNORE_CASE).find(body)
            val avail = availMatch?.groupValues?.getOrNull(1)?.toLongOrNull() ?: -1L
            val used = usedMatch?.groupValues?.getOrNull(1)?.toLongOrNull() ?: -1L
            if (avail > 0L || used > 0L) {
                val safeAvail = avail.coerceAtLeast(0L)
                val safeUsed = used.coerceAtLeast(0L)
                val total = safeAvail + safeUsed
                if (total > 0L) {
                    val usedPct = ((safeUsed.toDouble() / total.toDouble()) * 1000.0).toLong() / 10.0
                    val freePct = (100.0 - usedPct).coerceAtLeast(0.0)
                    return JSONObject()
                        .put("ok", true)
                        .put("host", rawHost)
                        .put("shareName", basePath)
                        .put("source", "webdav_quota")
                        .put("totalBytes", total)
                        .put("freeBytes", safeAvail)
                        .put("usedBytes", safeUsed)
                        .put("usedPercent", usedPct)
                        .put("freePercent", freePct)
                        .toString()
                }
            }
            null
        } catch (_: Exception) {
            null
        }
    }

    fun performGenericNasStorageStats(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val proto = req.optString("protocol", "fritz_upnp").trim().lowercase()
            val host = req.optString("host", "").trim()
            val isFritzLike = proto.contains("fritz") ||
                host.contains("fritz", true) ||
                req.optBoolean("isFritzBox", false) ||
                FritzBoxSessionHelper.isLocalLanHost(host)
            when (proto) {
                "smb", "cifs" -> {
                    val smbRaw = NasProtocolProbeHelper.getSmbStorageVolumeStatsJson(
                        requestJson = sanitizeSmbRequestJson(requestJson),
                        allowLocalSelfSignedTls = allowTls,
                        configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                    )
                    val smbObj = try { JSONObject(smbRaw) } catch (_: Exception) { null }
                    if (smbObj?.optBoolean("ok", false) == true && smbObj.optLong("totalBytes", 0L) >= 512L * 1024L * 1024L) {
                        return smbRaw
                    }
                    if (isFritzLike) {
                        val fritzRaw = FritzBoxSessionHelper.getFritzNasStorageStatsJson(
                            requestJson = requestJson,
                            allowLocalSelfSignedTls = allowTls,
                            configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                        )
                        val fritzObj = try { JSONObject(fritzRaw) } catch (_: Exception) { null }
                        if (fritzObj?.optBoolean("ok", false) == true &&
                            fritzObj.optLong("totalBytes", 0L) > (smbObj?.optLong("totalBytes", 0L) ?: 0L)
                        ) {
                            return fritzRaw
                        }
                    }
                    smbRaw
                }
                "webdav", "webdav_http", "webdav_https" -> {
                    performWebDavStorageStats(req)
                        ?: JSONObject().put("ok", false).put("error", "WebDAV-Speicherquota nicht verfügbar.").toString()
                }
                else -> FritzBoxSessionHelper.getFritzNasStorageStatsJson(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
            }
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "NAS-Speicherabfrage fehlgeschlagen")
                .toString()
        }
    }

    fun performGenericNasScanMediaFolders(requestJson: String): String {
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        return try {
            val req = JSONObject(requestJson)
            val smbReq = JSONObject(requestJson)
            val sanitizedPort = NasProtocolProbeHelper.sanitizeSmbPort(
                if (smbReq.has("port") && !smbReq.isNull("port")) smbReq.optInt("port", 445) else 445
            )
            smbReq.put("port", sanitizedPort)
            val host = req.optString("host", "")
            val proto = req.optString("protocol", "").lowercase()
            val isFritzLike = host.contains("fritz", true) ||
                proto.contains("fritz", true) ||
                FritzBoxSessionHelper.isLocalLanHost(host)
            if (!smbReq.has("shareOrPath") || smbReq.optString("shareOrPath").isBlank()) {
                if (isFritzLike) {
                    smbReq.put("shareOrPath", "FRITZ.NAS")
                    smbReq.put("isFritzBox", true)
                }
            }
            val smbRaw = NasProtocolProbeHelper.scanSmbFoldersForMediaJson(
                requestJson = smbReq.toString(),
                allowLocalSelfSignedTls = allowTls,
                configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
            )
            val smbObj = try { JSONObject(smbRaw) } catch (_: Exception) { null }
            val smbOk = smbObj?.optBoolean("ok", false) == true
            val smbFiles = smbObj?.optJSONArray("files")?.length() ?: 0
            val smbTotalBytes = smbObj?.optLong("scannedTotalBytes", 0L) ?: 0L
            val smbVolBytes = smbObj?.optLong("volumeTotalBytes", 0L) ?: 0L
            if (smbOk && smbFiles > 0) return smbRaw
            if (isFritzLike) {
                val fritzRaw = FritzBoxSessionHelper.scanFritzNasFoldersForMediaJson(
                    requestJson = requestJson,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
                val fritzObj = try { JSONObject(fritzRaw) } catch (_: Exception) { null }
                val fritzOk = fritzObj?.optBoolean("ok", false) == true
                val fritzFiles = fritzObj?.optJSONArray("files")?.length() ?: 0
                val fritzTotalBytes = fritzObj?.optLong("scannedTotalBytes", 0L) ?: 0L
                val fritzVolBytes = fritzObj?.optLong("volumeTotalBytes", 0L) ?: 0L
                if (fritzOk && (!smbOk || fritzFiles > smbFiles || fritzTotalBytes > smbTotalBytes || fritzVolBytes > smbVolBytes)) {
                    return fritzRaw
                }
            }
            smbRaw
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("files", JSONArray())
                .put("error", e.message ?: "Ordnerscan auf dem NAS fehlgeschlagen")
                .toString()
        }
    }

    fun executeNativeHttpRequest(requestJson: String): String {
        val result = JSONObject()
        return try {
            val req = JSONObject(requestJson)
            val method = req.optString("method", "GET").trim().uppercase().ifBlank { "GET" }
            val urlStr = req.optString("url", "").trim()
            if (!urlStr.startsWith("http://", ignoreCase = true) &&
                !urlStr.startsWith("https://", ignoreCase = true)
            ) {
                return result
                    .put("ok", false)
                    .put("status", 0)
                    .put("errorKind", "invalid_url")
                    .put("error", "Ungültige HTTP/HTTPS-URL.")
                    .toString()
            }

            val timeoutMs = req.optInt("timeoutMs", 8000).coerceIn(1000, 20000)
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                requestMethod = method
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/json, text/html, text/plain, */*")
                setRequestProperty("Accept-Language", "de-DE,de;q=0.9,en;q=0.8")
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                setRequestProperty("Connection", "close")
            }

            val headersObj = req.optJSONObject("headers")
            if (headersObj != null) {
                val keys = headersObj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val value = headersObj.optString(key, "")
                    if (key.isNotBlank() && value.isNotBlank()) {
                        conn.setRequestProperty(key, value)
                    }
                }
            }

            val bodyStr = if (req.has("body") && !req.isNull("body")) req.optString("body", "") else ""
            if (bodyStr.isNotEmpty() && (method == "POST" || method == "PUT" || method == "PATCH")) {
                conn.doOutput = true
                if (headersObj?.has("Content-Type") != true && headersObj?.has("content-type") != true) {
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                conn.outputStream.use { out ->
                    out.write(bodyStr.toByteArray(Charsets.UTF_8))
                }
            }

            try {
                val code = conn.responseCode
                val statusText = conn.responseMessage ?: ""
                val stream = if (code in 200..399) conn.inputStream else conn.errorStream
                val cType = conn.contentType ?: ""
                val charsetMatch = Regex("charset=([^;\\s]+)", RegexOption.IGNORE_CASE).find(cType)
                val charsetName = charsetMatch?.groupValues?.getOrNull(1)?.trim('"', '\'', ' ')
                val respCharset: Charset = try {
                    if (!charsetName.isNullOrBlank()) Charset.forName(charsetName) else Charsets.UTF_8
                } catch (_: Exception) {
                    Charsets.UTF_8
                }
                val respBody = stream?.bufferedReader(respCharset)?.use { reader ->
                    val sb = StringBuilder()
                    val buf = CharArray(8192)
                    var total = 0
                    while (total < 6 * 1024 * 1024) {
                        val read = reader.read(buf)
                        if (read <= 0) break
                        sb.append(buf, 0, read)
                        total += read
                    }
                    sb.toString()
                } ?: ""

                val respHeaders = JSONObject()
                conn.contentType?.let { respHeaders.put("content-type", it) }

                result
                    .put("ok", code in 200..299)
                    .put("status", code)
                    .put("statusText", statusText)
                    .put("headers", respHeaders)
                    .put("body", respBody)
                    .toString()
            } finally {
                conn.disconnect()
            }
        } catch (ssl: SSLException) {
            result
                .put("ok", false)
                .put("status", 0)
                .put("errorKind", "tls_error")
                .put("error", ssl.message ?: "TLS/SSL-Fehler")
                .toString()
        } catch (e: Exception) {
            result
                .put("ok", false)
                .put("status", 0)
                .put("errorKind", "network_error")
                .put("error", e.message ?: "Netzwerkfehler")
                .toString()
        }
    }

    private fun isValidEntenCenterBootstrapJson(body: String): Boolean {
        val trimmed = body.trim()
        if (!trimmed.startsWith("{")) return false
        return try {
            val json = JSONObject(trimmed)
            json.has("hasUsers") && json.opt("hasUsers") is Boolean
        } catch (_: Exception) {
            false
        }
    }

    private fun probeBootstrapAtBase(baseUrl: String, timeoutMs: Int = 1200): Pair<Boolean, Int> {
        return try {
            val cleanBase = baseUrl.trimEnd('/')
            val conn = (URL("$cleanBase/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                setRequestProperty("Connection", "close")
            }
            try {
                val code = conn.responseCode
                if (code !in 200..299) return false to code
                val body = conn.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                isValidEntenCenterBootstrapJson(body) to code
            } finally {
                conn.disconnect()
            }
        } catch (_: Exception) {
            false to 0
        }
    }

    private fun isPortOpenOnAddr(addr: InetAddress, port: Int, timeoutMs: Int = 350): Boolean {
        return try {
            Socket().use { socket ->
                socket.connect(InetSocketAddress(addr, port), timeoutMs)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    fun performServerDiagnosis(rawUrl: String): String {
        val result = JSONObject()
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) {
            return result
                .put("ok", false)
                .put("errorKind", "empty_url")
                .put("detail", "Keine Server-Adresse angegeben.")
                .toString()
        }

        val withScheme =
            if (trimmed.startsWith("http://", ignoreCase = true) || trimmed.startsWith("https://", ignoreCase = true)) {
                trimmed
            } else {
                "http://$trimmed"
            }

        return try {
            val parsed = URL(withScheme)
            val host = parsed.host?.trim() ?: ""
            if (host.isBlank()) {
                return result
                    .put("ok", false)
                    .put("dnsOk", false)
                    .put("errorKind", "invalid_url")
                    .put("detail", "Ungültige Server-Adresse: Hostname fehlt.")
                    .toString()
            }
            val hasExplicitPort = parsed.port > 0
            val port = when {
                parsed.port > 0 -> parsed.port
                parsed.protocol.equals("https", ignoreCase = true) -> 443
                else -> 80
            }
            result.put("host", host).put("port", port).put("protocol", parsed.protocol)

            val resolvedAddr = try {
                InetAddress.getByName(host)
            } catch (e: Exception) {
                return result
                    .put("ok", false)
                    .put("dnsOk", false)
                    .put("errorKind", "dns_failed")
                    .put("detail", "Hostname \"$host\" konnte nicht aufgelöst werden (${e.message ?: "DNS"}).")
                    .toString()
            }

            val resolvedIp = resolvedAddr.hostAddress ?: host
            result.put("dnsOk", true).put("resolvedIp", resolvedIp)

            val basePath = parsed.path?.trimEnd('/') ?: ""
            val preferredAlt = getPreferredAlternativePort()
            val fallbackPortOrder = (listOf(preferredAlt) + ALTERNATIVE_ENTENCENTER_PORTS).distinct()

            val primaryCandidates = LinkedHashSet<String>()
            val fallbackCandidates = LinkedHashSet<String>()
            if (hasExplicitPort) {
                primaryCandidates.add("${parsed.protocol}://$host:$port$basePath".trimEnd('/'))
                primaryCandidates.add("${parsed.protocol}://$host:$port")
                val altProto = if (parsed.protocol.equals("https", ignoreCase = true)) "http" else "https"
                primaryCandidates.add("$altProto://$host:$port")
                if (basePath.isEmpty()) {
                    primaryCandidates.add("${parsed.protocol}://$host:$port/entencenter")
                }
                for (altPort in fallbackPortOrder) {
                    if (altPort == port) continue
                    val altScheme = if (altPort == 8443 || altPort == 443) "https" else "http"
                    fallbackCandidates.add("$altScheme://$host:$altPort")
                    if (altScheme == "http" && altPort != 80) {
                        fallbackCandidates.add("https://$host:$altPort")
                    }
                }
            } else {
                primaryCandidates.add("http://$host:3000")
                primaryCandidates.add("https://$host:3000")
                if (basePath.isNotEmpty()) {
                    primaryCandidates.add("${parsed.protocol}://$host$basePath")
                }
                primaryCandidates.add("http://$host")
                primaryCandidates.add("https://$host")
                primaryCandidates.add("http://$host/entencenter")
                primaryCandidates.add("https://$host/entencenter")
                for (altPort in fallbackPortOrder) {
                    val altScheme = if (altPort == 8443 || altPort == 443) "https" else "http"
                    fallbackCandidates.add("$altScheme://$host:$altPort")
                }
            }
            val candidateBases = LinkedHashSet<String>().apply {
                addAll(primaryCandidates)
                addAll(fallbackCandidates)
            }

            val pool = Executors.newFixedThreadPool(10)
            var matchedBaseUrl: String? = null
            var fallbackPortUsed = false
            var port3000Reachable = false
            var port80Open = false
            var port443Open = false
            var port445Open = false
            val openNasServices = JSONArray()

            try {
                data class NasPortSpec(
                    val port: Int,
                    val protocol: String,
                    val label: String,
                    val scheme: String?,
                    val path: String
                )

                val nasSpecs = listOf(
                    NasPortSpec(445, "smb", "SMB / CIFS", null, "/Medien"),
                    NasPortSpec(5000, "api_token", "Synology DSM (HTTP)", "http", "/api/v3"),
                    NasPortSpec(5001, "api_token", "Synology DSM (HTTPS)", "https", "/api/v3"),
                    NasPortSpec(5005, "webdav", "WebDAV (HTTP)", "http", "/Medien"),
                    NasPortSpec(5006, "webdav", "WebDAV (HTTPS)", "https", "/Medien"),
                    NasPortSpec(8080, "api_token", "NAS Web / QNAP (HTTP)", "http", "/"),
                    NasPortSpec(2049, "nfs", "NFS", null, "/volume1/video"),
                    NasPortSpec(22, "sftp", "SFTP / SSH", null, "/mnt/nas/medien"),
                    NasPortSpec(21, "ftps", "FTP / FTPS", null, "/"),
                    NasPortSpec(49000, "fritz_upnp", "FRITZ!Box UPnP/DLNA", "http", "/MediaServer")
                )

                val tcpCheckPorts = (nasSpecs.map { it.port } + fallbackPortOrder + listOf(3000, 80, 443, port)).distinct()
                val portOpenMap = ConcurrentHashMap<Int, Boolean>()
                val portFutures = tcpCheckPorts.map { p ->
                    pool.submit {
                        portOpenMap[p] = isPortOpenOnAddr(resolvedAddr, p, 450)
                    }
                }
                for (f in portFutures) {
                    try {
                        f.get(1100, TimeUnit.MILLISECONDS)
                    } catch (_: Exception) {
                    }
                }

                port3000Reachable = portOpenMap[3000] == true
                port80Open = portOpenMap[80] == true
                port443Open = portOpenMap[443] == true
                port445Open = portOpenMap[445] == true

                for (spec in nasSpecs) {
                    if (portOpenMap[spec.port] == true) {
                        val obj = JSONObject()
                            .put("protocol", spec.protocol)
                            .put("port", spec.port.toString())
                            .put("label", spec.label)
                            .put("path", spec.path)
                        if (spec.scheme != null) obj.put("scheme", spec.scheme)
                        openNasServices.put(obj)
                    }
                }

                val openCandidates = candidateBases.filter { cand ->
                    try {
                        val u = URL(cand)
                        val cp = when {
                            u.port > 0 -> u.port
                            u.protocol.equals("https", ignoreCase = true) -> 443
                            else -> 80
                        }
                        portOpenMap[cp] == true
                    } catch (_: Exception) {
                        false
                    }
                }

                if (openCandidates.isNotEmpty()) {
                    val probeFutures = openCandidates.map { cand ->
                        cand to pool.submit<Pair<Boolean, Int>> { probeBootstrapAtBase(cand, 1500) }
                    }
                    val okCandidates = mutableListOf<String>()
                    for ((cand, fut) in probeFutures) {
                        try {
                            val (ok, _) = fut.get(1900, TimeUnit.MILLISECONDS)
                            if (ok) okCandidates.add(cand)
                        } catch (_: Exception) {
                        }
                    }
                    matchedBaseUrl =
                        okCandidates.firstOrNull { primaryCandidates.contains(it) }
                            ?: okCandidates.firstOrNull()
                    if (matchedBaseUrl != null && !primaryCandidates.contains(matchedBaseUrl)) {
                        fallbackPortUsed = true
                    }
                }
            } finally {
                pool.shutdownNow()
            }

            var fritzProbeInfo: JSONObject? = null
            val portOpenMapForFritz = port445Open || port80Open || port443Open
            if (matchedBaseUrl == null && (port3000Reachable || openNasServices.length() > 0 || host.contains("fritz", true) || portOpenMapForFritz || port == 80 || port == 443 || isPortOpen(resolvedIp, 80, 350) || isPortOpen(resolvedIp, 443, 350))) {
                fritzProbeInfo = FritzBoxSessionHelper.probeLoginSid(
                    host = resolvedIp,
                    allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
                if (fritzProbeInfo != null && fritzProbeInfo.optBoolean("detected", false)) {
                    var hasFritzSvc = false
                    for (i in 0 until openNasServices.length()) {
                        if (openNasServices.optJSONObject(i)?.optString("protocol") == "fritz_upnp") {
                            hasFritzSvc = true
                            break
                        }
                    }
                    if (!hasFritzSvc) {
                        val httpOk = fritzProbeInfo.optBoolean("httpAvailable", false)
                        openNasServices.put(
                            JSONObject()
                                .put("protocol", "fritz_upnp")
                                .put("port", if (httpOk) "80" else "49000")
                                .put("label", if (httpOk) "FRITZ!Box / FRITZ!NAS (Login)" else "FRITZ!Box TR-064 / NAS")
                                .put("scheme", if (httpOk) "http" else "https")
                                .put("path", if (httpOk) "/login_sid.lua" else "/MediaServer")
                        )
                    }
                }
            }

            result.put("port3000Reachable", port3000Reachable)
            result.put("openNasServices", openNasServices)
            result.put("detectedFritzBox", fritzProbeInfo != null && fritzProbeInfo.optBoolean("detected", false))
            if (fritzProbeInfo != null) {
                result.put("fritzBoxInfo", fritzProbeInfo)
            }

            if (matchedBaseUrl != null) {
                val matchedPort = try {
                    val mu = URL(matchedBaseUrl)
                    if (mu.port > 0) mu.port else if (mu.protocol.equals("https", true)) 443 else 80
                } catch (_: Exception) {
                    port
                }
                return result
                    .put("ok", true)
                    .put("tcpOk", true)
                    .put("bootstrapOk", true)
                    .put("detectedPureNas", false)
                    .put("matchedBaseUrl", matchedBaseUrl)
                    .put("fallbackPortUsed", fallbackPortUsed)
                    .put("matchedPort", matchedPort)
                    .put(
                        "detail",
                        if (fallbackPortUsed) {
                            "Port $port nicht nutzbar — automatisch auf Ausweichport :$matchedPort ($matchedBaseUrl) ausgewichen."
                        } else {
                            "EntenCenter-NAS-Backend unter $matchedBaseUrl ($resolvedIp) gefunden."
                        }
                    )
                    .toString()
            }

            val detectedPureNas = openNasServices.length() > 0 || (fritzProbeInfo?.optBoolean("detected", false) == true)
            result.put("detectedPureNas", detectedPureNas)

            val inspectPort = if (!hasExplicitPort && port3000Reachable) 3000 else port
            val inspectBase =
                if (!hasExplicitPort && port3000Reachable) "http://$host:3000" else withScheme.trimEnd('/')

            try {
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(resolvedAddr, inspectPort), 2500)
                }
                result.put("tcpOk", true)
            } catch (e: Exception) {
                val fritzDetected = fritzProbeInfo?.optBoolean("detected", false) == true
                val nasHint = if (fritzDetected) {
                    val httpsErr = fritzProbeInfo?.optString("httpsError", "")?.takeIf { it.isNotBlank() && it != "null" }
                    val httpsNote = if (httpsErr != null) " (HTTPS liefert „$httpsErr“ — lokaler HTTP-Fallback auf :80 aktiv)" else ""
                    "FRITZ!Box / FRITZ!NAS unter $host ($resolvedIp) erkannt$httpsNote. Gib deine FRITZ!Box-Zugangsdaten ein, um per Challenge-Response oder SMB (:445) zuzugreifen."
                } else if (detectedPureNas) {
                    val labels = (0 until openNasServices.length()).mapNotNull { idx ->
                        val o = openNasServices.optJSONObject(idx) ?: return@mapNotNull null
                        "${o.optString("label")} :${o.optString("port")}"
                    }.take(3).joinToString(", ")
                    "Auf $host ($resolvedIp) wurde ein NAS-Speichergerät erkannt ($labels), aber kein EntenCenter-Backend auf Port $inspectPort."
                } else {
                    "Port $inspectPort auf $host ($resolvedIp) ist nicht erreichbar (${e.message ?: "Timeout/Verbindung abgelehnt"})."
                }
                return result
                    .put("ok", false)
                    .put("tcpOk", false)
                    .put("errorKind", if (fritzDetected) "fritzbox_nas_detected" else if (detectedPureNas) "pure_nas_no_backend" else "tcp_unreachable")
                    .put("detail", nasHint)
                    .toString()
            }

            val conn = (URL("$inspectBase/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                requestMethod = "GET"
                connectTimeout = 3500
                readTimeout = 3500
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
            }
            try {
                val code = conn.responseCode
                result.put("httpStatus", code)
                val body = try {
                    (if (code in 200..399) conn.inputStream else conn.errorStream)
                        ?.bufferedReader(Charsets.UTF_8)
                        ?.use { it.readText() }
                        ?: ""
                } catch (_: Exception) {
                    ""
                }
                val isBootstrap = code in 200..299 && isValidEntenCenterBootstrapJson(body)
                result.put("bootstrapOk", isBootstrap)
                result.put("ok", isBootstrap)
                if (!isBootstrap) {
                    val fritzDetected = fritzProbeInfo?.optBoolean("detected", false) == true
                    val kind = when {
                        fritzDetected -> "fritzbox_nas_detected"
                        detectedPureNas -> "pure_nas_no_backend"
                        code in 300..399 || code == 401 || code == 403 -> "auth_redirect"
                        else -> "not_entencenter"
                    }
                    result.put("errorKind", kind)
                    result.put(
                        "detail",
                        when (kind) {
                            "fritzbox_nas_detected" ->
                                "FRITZ!Box / FRITZ!NAS unter $host ($resolvedIp) erkannt (Port $inspectPort liefert HTTP $code). Bitte FRITZ!Box-Zugangsdaten eingeben oder SMB (:445) übernehmen."
                            "pure_nas_no_backend" ->
                                "Auf $host ($resolvedIp) läuft ein NAS-Speichergerät, aber kein EntenCenter-Backend (Port $inspectPort liefert HTTP $code)."
                            "auth_redirect" ->
                                "Der Server unter $inspectBase verlangt eine Proxy-Anmeldung (HTTP $code)."
                            else ->
                                "Port $inspectPort antwortet (HTTP $code), aber dort läuft kein EntenCenter-NAS-Backend."
                        }
                    )
                }
            } finally {
                conn.disconnect()
            }

            result.toString()
        } catch (ssl: SSLException) {
            result
                .put("ok", false)
                .put("tlsError", true)
                .put("errorKind", "tls_error")
                .put("detail", "HTTPS-Zertifikat nicht vertrauenswürdig (${ssl.message ?: "SSL"}).")
                .toString()
        } catch (e: Exception) {
            result
                .put("ok", false)
                .put("errorKind", "network_error")
                .put("detail", e.message ?: "Verbindung fehlgeschlagen.")
                .toString()
        }
    }

    private fun isoNowUtc(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    private fun intToIpv4String(ipInt: Int): String? {
        if (ipInt == 0) return null
        val b0 = ipInt and 0xFF
        val b1 = (ipInt ushr 8) and 0xFF
        val b2 = (ipInt ushr 16) and 0xFF
        val b3 = (ipInt ushr 24) and 0xFF
        val candidate = "$b0.$b1.$b2.$b3"
        return if (candidate == "0.0.0.0") null else candidate
    }

    @Suppress("DEPRECATION")
    private fun getWifiGatewayIpv4(): String? {
        return try {
            val wm = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return null
            intToIpv4String(wm.dhcpInfo?.gateway ?: 0)
        } catch (_: Exception) {
            null
        }
    }

    private fun runAndroidIcmpPing(ip: String): JSONObject {
        val out = JSONObject()
            .put("method", "icmp")
            .put("reachable", false)
            .put("sent", 3)
            .put("received", 0)
            .put("packetLossPercent", 100)
            .put("minMs", JSONObject.NULL)
            .put("avgMs", JSONObject.NULL)
            .put("maxMs", JSONObject.NULL)

        if (!Regex("^[a-zA-Z0-9.:-]{1,253}$").matches(ip)) {
            return out.put("sent", 0).put("error", "Ungültige Ziel-IP für ICMP-Ping.")
        }

        return try {
            val proc = ProcessBuilder("/system/bin/ping", "-c", "3", "-W", "2", ip)
                .redirectErrorStream(true)
                .start()
            val finished = proc.waitFor(6500, TimeUnit.MILLISECONDS)
            val stdout = proc.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            if (!finished) proc.destroyForcibly()
            val pktMatch = Regex("(\\d+)\\s+packets transmitted,\\s+(\\d+)\\s+received", RegexOption.IGNORE_CASE).find(stdout)
            val sent = pktMatch?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 3
            val received = pktMatch?.groupValues?.getOrNull(2)?.toIntOrNull() ?: 0
            val lossMatch = Regex("(\\d+(?:\\.\\d+)?)%\\s+packet loss", RegexOption.IGNORE_CASE).find(stdout)
            val lossPct = lossMatch?.groupValues?.getOrNull(1)?.toDoubleOrNull()?.let { Math.round(it).toInt() }
                ?: if (sent > 0) Math.round(((sent - received).toDouble() / sent.toDouble()) * 100.0).toInt() else 100

            val rttMatch = Regex("(?:rtt|round-trip)\\s+min/avg/max(?:/mdev|/stddev)?\\s*=\\s*([0-9.]+)/([0-9.]+)/([0-9.]+)", RegexOption.IGNORE_CASE)
                .find(stdout)
            out.put("reachable", received > 0)
            out.put("sent", sent)
            out.put("received", received)
            out.put("packetLossPercent", lossPct)
            if (rttMatch != null) {
                out.put("minMs", Math.round((rttMatch.groupValues[1].toDoubleOrNull() ?: 0.0) * 10.0) / 10.0)
                out.put("avgMs", Math.round((rttMatch.groupValues[2].toDoubleOrNull() ?: 0.0) * 10.0) / 10.0)
                out.put("maxMs", Math.round((rttMatch.groupValues[3].toDoubleOrNull() ?: 0.0) * 10.0) / 10.0)
            }
            if (received == 0) {
                out.put("error", "100% Paketverlust (ICMP blockiert oder Host nicht erreichbar)")
            }
            out
        } catch (e: Exception) {
            out.put("error", e.message ?: "ICMP-Ping nicht verfügbar")
        }
    }

    private fun probeTcpWithLatency(addr: InetAddress, port: Int, timeoutMs: Int = 1400): Triple<Boolean, Double?, String?> {
        val startedNs = System.nanoTime()
        return try {
            Socket().use { socket ->
                socket.connect(InetSocketAddress(addr, port), timeoutMs)
            }
            val elapsedMs = Math.round(((System.nanoTime() - startedNs) / 1_000_000.0) * 10.0) / 10.0
            Triple(true, elapsedMs.coerceAtLeast(0.1), null)
        } catch (_: SocketTimeoutException) {
            Triple(false, null, "ETIMEDOUT")
        } catch (ce: ConnectException) {
            val msg = (ce.message ?: "").lowercase()
            val code = if (msg.contains("refused")) "ECONNREFUSED" else "ECONNFAILED"
            Triple(false, null, code)
        } catch (e: Exception) {
            Triple(false, null, e.javaClass.simpleName.uppercase())
        }
    }

    private fun runAndroidTracerouteEquivalent(
        resolvedAddr: InetAddress,
        resolvedIp: String,
        targetPort: Int,
        pingAvgMs: Double?
    ): JSONObject {
        val gatewayIp = getWifiGatewayIpv4()
        val localIp = LocalMediaProxyServer.getLocalLanIpv4Interfaces().firstOrNull()?.first
        val ttlHops = JSONArray()
        var reachedTargetInTtl = false

        if (Regex("^[a-zA-Z0-9.:-]{1,253}$").matches(resolvedIp)) {
            for (ttl in 1..6) {
                try {
                    val proc = ProcessBuilder("/system/bin/ping", "-t", ttl.toString(), "-c", "1", "-W", "1", resolvedIp)
                        .redirectErrorStream(true)
                        .start()
                    val finished = proc.waitFor(1700, TimeUnit.MILLISECONDS)
                    val stdout = proc.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    if (!finished) proc.destroyForcibly()

                    val rttMatch = Regex("time=([0-9.]+)\\s*ms", RegexOption.IGNORE_CASE).find(stdout)
                    val ttlExceededMatch = Regex("From\\s+([0-9a-fA-F.:]+).*Time to live exceeded", RegexOption.IGNORE_CASE).find(stdout)

                    if (ttlExceededMatch != null) {
                        val hopIp = ttlExceededMatch.groupValues[1]
                        ttlHops.put(
                            JSONObject()
                                .put("hop", ttl)
                                .put("host", hopIp)
                                .put("ip", hopIp)
                                .put("rttMs", JSONObject.NULL)
                                .put("status", if (ttl == 1 && hopIp == gatewayIp) "gateway" else "reached")
                                .put("note", if (ttl == 1) "Router / Gateway-Hop" else "Zwischen-Hop")
                        )
                    } else if (rttMatch != null) {
                        val rttVal = Math.round((rttMatch.groupValues[1].toDoubleOrNull() ?: 0.0) * 10.0) / 10.0
                        ttlHops.put(
                            JSONObject()
                                .put("hop", ttl)
                                .put("host", resolvedIp)
                                .put("ip", resolvedIp)
                                .put("rttMs", rttVal)
                                .put("status", "reached")
                                .put("note", "Ziel-Host erreicht")
                        )
                        reachedTargetInTtl = true
                        break
                    } else {
                        break
                    }
                } catch (_: Exception) {
                    break
                }
            }
        }

        if (reachedTargetInTtl && ttlHops.length() > 0) {
            val count = ttlHops.length()
            return JSONObject()
                .put("method", "ttl_ping_probe")
                .put("gatewayIp", gatewayIp ?: JSONObject.NULL)
                .put("hops", ttlHops)
                .put("summary", "$count Hop${if (count == 1) "" else "s"} per TTL-Ping bis $resolvedIp ermittelt.")
        }

        val fallbackHops = JSONArray()
        fallbackHops.put(
            JSONObject()
                .put("hop", 1)
                .put("host", localIp ?: "Android WLAN-Interface")
                .put("ip", localIp ?: JSONObject.NULL)
                .put("rttMs", 0.2)
                .put("status", "local")
                .put("note", "Gerät / Quell-Schnittstelle")
        )
        if (!gatewayIp.isNullOrBlank()) {
            val gwProbe = try {
                probeTcpWithLatency(InetAddress.getByName(gatewayIp), 80, 750)
            } catch (_: Exception) {
                Triple(false, null, null)
            }
            fallbackHops.put(
                JSONObject()
                    .put("hop", 2)
                    .put("host", gatewayIp)
                    .put("ip", gatewayIp)
                    .put("rttMs", gwProbe.second ?: JSONObject.NULL)
                    .put("status", "gateway")
                    .put("note", "Standard-Gateway / Router")
            )
        }
        val targetTcp = probeTcpWithLatency(resolvedAddr, targetPort, 1300)
        fallbackHops.put(
            JSONObject()
                .put("hop", fallbackHops.length() + 1)
                .put("host", "$resolvedIp:$targetPort")
                .put("ip", resolvedIp)
                .put("rttMs", pingAvgMs ?: targetTcp.second ?: JSONObject.NULL)
                .put("status", if (targetTcp.first) "reached" else "timeout")
                .put(
                    "note",
                    if (targetTcp.first) "Zielport $targetPort antwortet"
                    else "Zielport $targetPort: ${targetTcp.third ?: "nicht erreichbar"}"
                )
        )

        return JSONObject()
            .put("method", "route_equivalent")
            .put("gatewayIp", gatewayIp ?: JSONObject.NULL)
            .put("hops", fallbackHops)
            .put(
                "summary",
                if (!gatewayIp.isNullOrBlank()) "Pfad über Gateway $gatewayIp nach $resolvedIp:$targetPort geprüft."
                else "Direkte Netzwerk-Route nach $resolvedIp:$targetPort geprüft."
            )
    }

    fun performDeepNetworkDiagnostics(rawTarget: String): String {
        val startedMs = System.currentTimeMillis()
        val savedFallback = getSavedServerUrl()
        val candidateInput = rawTarget.trim().ifBlank { savedFallback }.ifBlank { "127.0.0.1:3000" }
        val withScheme =
            if (candidateInput.startsWith("http://", ignoreCase = true) ||
                candidateInput.startsWith("https://", ignoreCase = true)
            ) {
                candidateInput
            } else if (candidateInput.contains(":443") || candidateInput.contains(":8443")) {
                "https://$candidateInput"
            } else {
                "http://$candidateInput"
            }

        val parsed = try { URL(withScheme) } catch (_: Exception) { null }
        val hostname = parsed?.host?.trim()?.ifBlank { "127.0.0.1" } ?: "127.0.0.1"
        val scheme = if (parsed?.protocol.equals("https", ignoreCase = true)) "https" else "http"
        val targetPort = when {
            (parsed?.port ?: -1) > 0 -> parsed!!.port
            scheme == "https" -> 443
            else -> 80
        }

        val dnsStart = System.currentTimeMillis()
        var resolvedAddr: InetAddress? = null
        var dnsError: String? = null
        try {
            resolvedAddr = InetAddress.getByName(hostname)
        } catch (e: Exception) {
            dnsError = e.message ?: "DNS-Auflösung fehlgeschlagen"
        }
        val dnsLatencyMs = (System.currentTimeMillis() - dnsStart).coerceAtLeast(0L)
        val resolvedIp = resolvedAddr?.hostAddress

        val isLan = if (resolvedAddr != null) {
            resolvedAddr.isSiteLocalAddress ||
                resolvedAddr.isLoopbackAddress ||
                resolvedAddr.isLinkLocalAddress ||
                hostname.endsWith(".local", ignoreCase = true) ||
                hostname.endsWith(".box", ignoreCase = true)
        } else {
            hostname == "localhost" ||
                hostname.endsWith(".local", ignoreCase = true) ||
                hostname.endsWith(".box", ignoreCase = true) ||
                hostname.startsWith("192.168.") ||
                hostname.startsWith("10.")
        }
        val scope = if (isLan) "lan" else "remote"

        if (resolvedAddr == null || resolvedIp == null) {
            val findings = JSONArray().put(
                JSONObject()
                    .put("severity", "error")
                    .put("code", "DNS_FAILED")
                    .put("title", "Hostname nicht auflösbar")
                    .put("detail", dnsError ?: "Hostname \"$hostname\" liefert keine IP-Adresse.")
                    .put("recommendation", "Prüfe Schreibweise, WLAN-Verbindung, lokales mDNS (.local) oder DynDNS-Eintrag.")
            )
            return JSONObject()
                .put("targetInput", candidateInput)
                .put("hostname", hostname)
                .put("resolvedIp", JSONObject.NULL)
                .put("targetPort", targetPort)
                .put("scheme", scheme)
                .put("scope", scope)
                .put("dns", JSONObject().put("ok", false).put("latencyMs", dnsLatencyMs).put("resolvedIp", JSONObject.NULL).put("error", dnsError ?: "DNS-Fehler"))
                .put("ping", JSONObject().put("method", "icmp").put("reachable", false).put("sent", 0).put("received", 0).put("packetLossPercent", 100).put("error", "DNS-Auflösung fehlgeschlagen"))
                .put("traceroute", JSONObject().put("method", "route_equivalent").put("gatewayIp", JSONObject.NULL).put("hops", JSONArray()).put("summary", "Kein Routen-Check möglich."))
                .put("portMatrix", JSONArray())
                .put("http400Analysis", JSONObject.NULL)
                .put("findings", findings)
                .put("executedOn", "android_native")
                .put("measuredAt", isoNowUtc())
                .put("durationMs", (System.currentTimeMillis() - startedMs).coerceAtLeast(1L))
                .toString()
        }

        val pingObj = runAndroidIcmpPing(resolvedIp)

        data class PortSpec(val port: Int, val label: String, val protocolHint: String)
        val rawSpecs = listOf(
            PortSpec(targetPort, "Ziel-Port ($targetPort)", scheme),
            PortSpec(3000, "EntenCenter Standard", "http"),
            PortSpec(3001, "EntenCenter Ausweichport 1", "http"),
            PortSpec(3002, "EntenCenter Ausweichport 2", "http"),
            PortSpec(3005, "EntenCenter Ausweichport 3", "http"),
            PortSpec(8000, "HTTP-Alt / Dev-Backend", "http"),
            PortSpec(8080, "HTTP-Alt / QNAP / Proxy", "http"),
            PortSpec(8081, "HTTP-Alt 8081", "http"),
            PortSpec(8443, "HTTPS-Alt / Proxy", "https"),
            PortSpec(8888, "EntenCenter Ausweichport 8888", "http"),
            PortSpec(9000, "NAS Service / Ausweichport", "http"),
            PortSpec(80, "HTTP / Reverse-Proxy", "http"),
            PortSpec(443, "HTTPS / Reverse-Proxy", "https"),
            PortSpec(445, "SMB / CIFS", "tcp"),
            PortSpec(5000, "Synology DSM (HTTP)", "http"),
            PortSpec(5001, "Synology DSM (HTTPS)", "https"),
            PortSpec(5005, "WebDAV (HTTP)", "http"),
            PortSpec(5006, "WebDAV (HTTPS)", "https"),
            PortSpec(22, "SFTP / SSH", "tcp")
        )
        val seenPorts = HashSet<Int>()
        val uniqueSpecs = rawSpecs.filter { seenPorts.add(it.port) }

        val portResults = ConcurrentHashMap<Int, JSONObject>()
        val matrixPool = Executors.newFixedThreadPool(10)
        try {
            val futures = uniqueSpecs.map { spec ->
                matrixPool.submit {
                    val (tcpOpen, tcpMs, errCode) = probeTcpWithLatency(resolvedAddr, spec.port, 1400)
                    val entry = JSONObject()
                        .put("port", spec.port)
                        .put("label", spec.label)
                        .put("protocolHint", spec.protocolHint)
                        .put("tcpOpen", tcpOpen)
                        .put("latencyMs", tcpMs ?: JSONObject.NULL)
                        .put("errorCode", if (tcpOpen) JSONObject.NULL else (errCode ?: "UNREACHABLE"))

                    if (tcpOpen && (spec.protocolHint == "http" || spec.protocolHint == "https")) {
                        val probeScheme = when (spec.port) {
                            443, 8443, 5001, 5006 -> "https"
                            80, 3000, 3001, 3002, 3005, 8000, 8081, 8888, 9000, 5000, 5005 -> "http"
                            else -> spec.protocolHint
                        }
                        try {
                            val conn = (URL("$probeScheme://$resolvedIp:${spec.port}/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                                requestMethod = "GET"
                                connectTimeout = 2400
                                readTimeout = 2400
                                instanceFollowRedirects = false
                                setRequestProperty("Accept", "application/json")
                                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                                setRequestProperty("Connection", "close")
                            }
                            try {
                                val code = conn.responseCode
                                val serverHdr = conn.getHeaderField("Server")
                                entry.put("httpStatus", code)
                                entry.put("serverHeader", if (!serverHdr.isNullOrBlank()) serverHdr else JSONObject.NULL)
                                if (code in 200..299) {
                                    val body = conn.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                                    entry.put("isEntenCenter", isValidEntenCenterBootstrapJson(body))
                                } else {
                                    entry.put("isEntenCenter", false)
                                }
                            } finally {
                                conn.disconnect()
                            }
                        } catch (_: Exception) {
                        }
                    }
                    portResults[spec.port] = entry
                }
            }
            for (f in futures) {
                try {
                    f.get(4800, TimeUnit.MILLISECONDS)
                } catch (_: Exception) {
                }
            }
        } finally {
            matrixPool.shutdownNow()
        }

        val portMatrix = JSONArray()
        val orderedEntries = mutableListOf<JSONObject>()
        for (spec in uniqueSpecs) {
            val e = portResults[spec.port] ?: JSONObject()
                .put("port", spec.port)
                .put("label", spec.label)
                .put("protocolHint", spec.protocolHint)
                .put("tcpOpen", false)
                .put("latencyMs", JSONObject.NULL)
                .put("errorCode", "ETIMEDOUT")
            portMatrix.put(e)
            orderedEntries.add(e)
        }
        val entenCenterEntry = orderedEntries.firstOrNull { it.optBoolean("isEntenCenter", false) }

        if (!pingObj.optBoolean("reachable", false)) {
            val openFallbackPort = orderedEntries.firstOrNull { it.optBoolean("tcpOpen", false) }?.optInt("port", targetPort)
                ?: targetPort
            val samples = mutableListOf<Double>()
            for (i in 0 until 3) {
                val (ok, ms, _) = probeTcpWithLatency(resolvedAddr, openFallbackPort, 1100)
                if (ok && ms != null) samples.add(ms)
            }
            if (samples.isNotEmpty()) {
                val minMs = samples.minOrNull() ?: samples.first()
                val maxMs = samples.maxOrNull() ?: samples.first()
                val avgMs = Math.round((samples.sum() / samples.size.toDouble()) * 10.0) / 10.0
                val lossPct = Math.round(((3 - samples.size).toDouble() / 3.0) * 100.0).toInt()
                pingObj
                    .put("method", "tcp_syn_fallback")
                    .put("reachable", true)
                    .put("sent", 3)
                    .put("received", samples.size)
                    .put("packetLossPercent", lossPct)
                    .put("minMs", minMs)
                    .put("avgMs", avgMs)
                    .put("maxMs", maxMs)
                    .put("error", "ICMP blockiert — Latenz über TCP-SYN-Handshake (Port $openFallbackPort) gemessen.")
            }
        }

        val avgLatencyOrNull = if (pingObj.isNull("avgMs")) null else pingObj.optDouble("avgMs")
        val tracerouteObj = runAndroidTracerouteEquivalent(resolvedAddr, resolvedIp, targetPort, avgLatencyOrNull)

        val shouldCheckFritz = entenCenterEntry == null && (
            orderedEntries.any { it.optBoolean("tcpOpen", false) && it.optInt("port") in listOf(80, 443, 445) } ||
                hostname.contains("fritz", ignoreCase = true)
            )
        val fritzBoxInfo: JSONObject? = if (shouldCheckFritz) {
            FritzBoxSessionHelper.probeLoginSid(
                host = resolvedIp,
                allowLocalSelfSignedTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext),
                configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
            )
        } else null
        val isFritzDetected = fritzBoxInfo?.optBoolean("detected", false) == true

        val targetEntry = orderedEntries.firstOrNull { it.optInt("port") == targetPort }
        val http400Entry =
            orderedEntries.firstOrNull {
                it.optInt("port") == targetPort &&
                    it.has("httpStatus") && !it.isNull("httpStatus") &&
                    it.optInt("httpStatus") in 400..499
            } ?: orderedEntries.firstOrNull {
                it.has("httpStatus") && !it.isNull("httpStatus") && it.optInt("httpStatus") == 400
            }

        var http400Obj: JSONObject? = null
        if (http400Entry != null) {
            val ePort = http400Entry.optInt("port")
            val eStatus = http400Entry.optInt("httpStatus")
            val srvHdr = if (http400Entry.isNull("serverHeader")) "" else http400Entry.optString("serverHeader", "")
            val causes = JSONArray()
            val hints = JSONArray()
            if (isFritzDetected && (ePort == 80 || ePort == 443)) {
                causes.put("port_conflict")
                hints.put("AVM FRITZ!OS erkannt: Das FRITZ!Box/FRITZ!NAS-Webinterface auf Port $ePort läuft direkt unter FRITZ!OS.")
            } else {
                causes.put("port_conflict")
                hints.put("HTTP $eStatus auf Port $ePort weist auf einen anderen Web-/Proxy-Dienst hin.")
            }
            http400Obj = JSONObject()
                .put("detected", true)
                .put("port", ePort)
                .put("statusCode", eStatus)
                .put("serverHeader", if (srvHdr.isNotBlank()) srvHdr else JSONObject.NULL)
                .put("probableCauses", causes)
                .put("summary", "HTTP $eStatus auf Port $ePort erkannt.")
                .put("hints", hints)
        }

        val findings = JSONArray()
        if (isFritzDetected && fritzBoxInfo != null) {
            findings.put(
                JSONObject()
                    .put("severity", "ok")
                    .put("code", "FRITZBOX_DETECTED")
                    .put("title", "${fritzBoxInfo.optString("friendlyName", "FRITZ!Box / FRITZ!NAS")} erkannt")
                    .put("detail", "FRITZ!Box Login-Schnittstelle unter $resolvedIp antwortet.")
                    .put("recommendation", "Zugangsdaten eingeben oder SMB (:445) / FRITZ!NAS nutzen.")
            )
        }
        if (entenCenterEntry != null) {
            val ecPort = entenCenterEntry.optInt("port")
            findings.put(
                JSONObject()
                    .put("severity", "ok")
                    .put("code", "ENTENCENTER_REACHABLE")
                    .put("title", "EntenCenter-Backend aktiv auf Port $ecPort")
                    .put("detail", "Endpunkt $resolvedIp:$ecPort liefert gültiges Bootstrap JSON.")
                    .put("recommendation", "Verbindung betriebsbereit.")
            )
        }
        if (targetEntry != null && !targetEntry.optBoolean("tcpOpen", false)) {
            val errCode = targetEntry.optString("errorCode", "ECONNREFUSED")
            findings.put(
                JSONObject()
                    .put("severity", "error")
                    .put("code", if (errCode == "ETIMEDOUT") "FIREWALL_DROP" else "PORT_CLOSED")
                    .put("title", "Ziel-Port $targetPort nicht erreichbar ($errCode)")
                    .put("detail", "$resolvedIp:$targetPort antwortet nicht auf TCP-Connect.")
                    .put("recommendation", "Port/Firewall oder Ziel-Protokoll prüfen.")
            )
        }

        return JSONObject()
            .put("targetInput", candidateInput)
            .put("hostname", hostname)
            .put("resolvedIp", resolvedIp)
            .put("targetPort", targetPort)
            .put("scheme", scheme)
            .put("scope", scope)
            .put("dns", JSONObject().put("ok", true).put("latencyMs", dnsLatencyMs).put("resolvedIp", resolvedIp))
            .put("ping", pingObj)
            .put("traceroute", tracerouteObj)
            .put("portMatrix", portMatrix)
            .put("http400Analysis", http400Obj ?: JSONObject.NULL)
            .put("fritzBoxInfo", fritzBoxInfo ?: JSONObject.NULL)
            .put("findings", findings)
            .put("executedOn", "android_native")
            .put("measuredAt", isoNowUtc())
            .put("durationMs", (System.currentTimeMillis() - startedMs).coerceAtLeast(1L))
            .toString()
    }

    private fun mapServiceProtocol(serviceType: String, port: Int): Triple<String, String, String> {
        val lower = serviceType.lowercase()
        return when {
            lower.contains("_entencenter._tcp") -> Triple("entencenter", "EntenCenter Server", "/")
            lower.contains("_smb._tcp") -> Triple("smb", "SMB / CIFS", "/Medien")
            lower.contains("_nfs._tcp") -> Triple("nfs", "NFS", "/volume1/video")
            lower.contains("_webdavs._tcp") || port == 5006 -> Triple("webdav", "WebDAV (HTTPS)", "/Medien")
            lower.contains("_webdav._tcp") || port == 5005 -> Triple("webdav", "WebDAV (HTTP)", "/Medien")
            lower.contains("_sftp-ssh._tcp") || port == 22 -> Triple("sftp", "SFTP / SSH", "/mnt/nas/medien")
            lower.contains("_ftp._tcp") || port == 21 -> Triple("ftps", "FTP / FTPS", "/")
            lower.contains("_https._tcp") || port == 5001 || port == 443 ->
                Triple("api_token", "NAS Web / API (HTTPS)", "/api/v3")
            port == 3000 -> Triple("entencenter", "EntenCenter Server", "/")
            else -> Triple("api_token", "NAS Web / HTTP", "/")
        }
    }

    private fun isPortOpen(ip: String, port: Int, timeoutMs: Int = 220): Boolean {
        return try {
            Socket().use { socket ->
                socket.connect(InetSocketAddress(ip, port), timeoutMs)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun checkEntenCenterBootstrap(baseUrl: String): Boolean = probeBootstrapAtBase(baseUrl, 500).first

    private fun readArpLanNeighbors(): List<String> {
        val ips = LinkedHashSet<String>()
        try {
            val arpFile = File("/proc/net/arp")
            if (arpFile.exists() && arpFile.canRead()) {
                arpFile.forEachLine { line ->
                    val cols = line.trim().split(Regex("\\s+"))
                    val ip = cols.firstOrNull() ?: return@forEachLine
                    val mac = cols.getOrNull(3) ?: ""
                    if (ip.contains('.') && mac != "00:00:00:00:00:00" && FritzBoxSessionHelper.isLocalLanHost(ip)) {
                        ips.add(ip)
                    }
                }
            }
        } catch (_: Exception) {
        }
        return ips.toList()
    }

    private fun nioSweepOpenPorts(
        ips: Collection<String>,
        ports: List<Int>,
        totalBudgetMs: Long = 650L
    ): Map<String, MutableSet<Int>> {
        val openMap = HashMap<String, MutableSet<Int>>()
        if (ips.isEmpty() || ports.isEmpty()) return openMap
        val targets = ArrayList<Pair<String, Int>>(ips.size * ports.size)
        for (ip in ips) for (p in ports) targets.add(ip to p)

        val chunkSize = 240
        var idx = 0
        val overallDeadline = System.currentTimeMillis() + totalBudgetMs
        while (idx < targets.size && System.currentTimeMillis() < overallDeadline) {
            val end = (idx + chunkSize).coerceAtMost(targets.size)
            val batch = targets.subList(idx, end)
            idx = end

            var selector: Selector? = null
            val channels = ArrayList<SocketChannel>(batch.size)
            try {
                selector = Selector.open()
                for ((ip, port) in batch) {
                    try {
                        val ch = SocketChannel.open()
                        ch.configureBlocking(false)
                        if (ch.connect(InetSocketAddress(ip, port))) {
                            openMap.getOrPut(ip) { HashSet() }.add(port)
                            ch.close()
                        } else {
                            ch.register(selector, SelectionKey.OP_CONNECT, ip to port)
                            channels.add(ch)
                        }
                    } catch (_: Exception) {
                    }
                }

                val batchDeadline = minOf(overallDeadline, System.currentTimeMillis() + 260L)
                while (channels.isNotEmpty() && System.currentTimeMillis() < batchDeadline) {
                    val waitMs = (batchDeadline - System.currentTimeMillis()).coerceAtLeast(10L)
                    val ready = selector.select(waitMs)
                    if (ready <= 0) continue
                    val iter = selector.selectedKeys().iterator()
                    while (iter.hasNext()) {
                        val key = iter.next()
                        iter.remove()
                        val ch = key.channel() as? SocketChannel ?: continue
                        @Suppress("UNCHECKED_CAST")
                        val pair = key.attachment() as? Pair<String, Int>
                        try {
                            if (key.isConnectable && ch.finishConnect() && pair != null) {
                                openMap.getOrPut(pair.first) { HashSet() }.add(pair.second)
                            }
                        } catch (_: Exception) {
                        } finally {
                            try { ch.close() } catch (_: Exception) {}
                        }
                    }
                }
            } catch (_: Exception) {
            } finally {
                for (ch in channels) {
                    try { ch.close() } catch (_: Exception) {}
                }
                try { selector?.close() } catch (_: Exception) {}
            }
        }
        return openMap
    }

    @Suppress("DEPRECATION")
    fun performNativeNetworkDiscovery(): JSONArray {
        val byIp = ConcurrentHashMap<String, JSONObject>()

        fun addServiceToDevice(
            ip: String,
            hostname: String,
            displayName: String,
            protocol: String,
            serviceType: String,
            port: Int,
            label: String,
            method: String,
            scheme: String? = null,
            path: String = "/Medien"
        ) {
            val dev = byIp.computeIfAbsent(ip) {
                JSONObject()
                    .put("id", "nas-$ip")
                    .put("name", displayName.ifBlank { hostname.ifBlank { "NAS ($ip)" } })
                    .put("hostname", hostname.ifBlank { ip })
                    .put("ip", ip)
                    .put("port", port.toString())
                    .put("isEntenCenterServer", protocol == "entencenter")
                    .put("services", JSONArray())
                    .put("discoveryMethods", JSONArray().put(method))
                    .put("sameSubnet", true)
            }

            if (hostname.isNotBlank() && hostname != ip) dev.put("hostname", hostname)
            if (displayName.isNotBlank() && !displayName.startsWith("Heim-NAS (")) dev.put("name", displayName)
            if (protocol == "entencenter") {
                dev.put("isEntenCenterServer", true)
                dev.put("baseUrl", "${scheme ?: "http"}://$ip:$port")
                dev.put("port", port.toString())
            }

            val methods = dev.getJSONArray("discoveryMethods")
            var hasMethod = false
            for (i in 0 until methods.length()) {
                if (methods.optString(i) == method) {
                    hasMethod = true
                    break
                }
            }
            if (!hasMethod) methods.put(method)

            val services = dev.getJSONArray("services")
            for (i in 0 until services.length()) {
                val existing = services.optJSONObject(i) ?: continue
                if (existing.optString("protocol") == protocol && existing.optString("port") == port.toString()) return
            }

            val svcObj = JSONObject()
                .put("protocol", protocol)
                .put("serviceType", serviceType)
                .put("port", port.toString())
                .put("label", label)
                .put("path", path)
            if (scheme != null) svcObj.put("scheme", scheme)
            services.put(svcObj)
        }

        val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val multicastLock = wifiManager?.createMulticastLock("entencenter_mdns_scan")?.apply {
            setReferenceCounted(false)
        }
        try { multicastLock?.acquire() } catch (_: Exception) {}

        val nsdManager = appContext.getSystemService(Context.NSD_SERVICE) as? NsdManager
        val activeListeners = mutableListOf<NsdManager.DiscoveryListener>()
        val resolveQueue = ConcurrentLinkedQueue<NsdServiceInfo>()
        val resolveWorkerStop = AtomicBoolean(false)

        val resolveThread = Thread {
            while (!resolveWorkerStop.get() || resolveQueue.isNotEmpty()) {
                val pending = resolveQueue.poll()
                if (pending == null) {
                    try { Thread.sleep(40) } catch (_: InterruptedException) { break }
                    continue
                }
                val mgr = nsdManager ?: continue
                val latch = CountDownLatch(1)
                try {
                    mgr.resolveService(
                        pending,
                        object : NsdManager.ResolveListener {
                            override fun onResolveFailed(serviceInfo: NsdServiceInfo?, errorCode: Int) {
                                latch.countDown()
                            }

                            override fun onServiceResolved(resolved: NsdServiceInfo?) {
                                try {
                                    if (resolved != null) {
                                        val hostAddr = resolved.host?.hostAddress
                                        val hostName = resolved.host?.hostName ?: ""
                                        val port = resolved.port
                                        if (!hostAddr.isNullOrBlank() && port > 0) {
                                            val (protocol, label, path) = mapServiceProtocol(resolved.serviceType ?: "", port)
                                            val isEnten = protocol == "entencenter" ||
                                                (port == 3000 && checkEntenCenterBootstrap("http://$hostAddr:$port"))
                                            val effectiveProto = if (isEnten) "entencenter" else protocol
                                            val effectiveLabel = if (isEnten) "EntenCenter Server" else label
                                            val scheme =
                                                if (effectiveProto == "entencenter" || port == 80 || port == 5000 || port == 5005) "http"
                                                else if (port == 443 || port == 5001 || port == 5006) "https"
                                                else null
                                            addServiceToDevice(
                                                ip = hostAddr,
                                                hostname = hostName,
                                                displayName = resolved.serviceName ?: hostName,
                                                protocol = effectiveProto,
                                                serviceType = resolved.serviceType ?: "_http._tcp.",
                                                port = port,
                                                label = effectiveLabel,
                                                method = "android_nsd",
                                                scheme = scheme,
                                                path = path
                                            )
                                        }
                                    }
                                } finally {
                                    latch.countDown()
                                }
                            }
                        }
                    )
                    latch.await(650, TimeUnit.MILLISECONDS)
                } catch (_: Exception) {
                    latch.countDown()
                }
            }
        }.apply { start() }

        if (nsdManager != null) {
            val nsdTypes = listOf(
                "_entencenter._tcp.", "_smb._tcp.", "_nfs._tcp.",
                "_webdav._tcp.", "_webdavs._tcp.", "_sftp-ssh._tcp.",
                "_ftp._tcp.", "_http._tcp.", "_https._tcp."
            )
            for (svcType in nsdTypes) {
                val listener = object : NsdManager.DiscoveryListener {
                    override fun onDiscoveryStarted(regType: String?) {}
                    override fun onServiceFound(serviceInfo: NsdServiceInfo?) {
                        if (serviceInfo != null) resolveQueue.offer(serviceInfo)
                    }
                    override fun onServiceLost(serviceInfo: NsdServiceInfo?) {}
                    override fun onDiscoveryStopped(serviceType: String?) {}
                    override fun onStartDiscoveryFailed(serviceType: String?, errorCode: Int) {
                        try { nsdManager.stopServiceDiscovery(this) } catch (_: Exception) {}
                    }
                    override fun onStopDiscoveryFailed(serviceType: String?, errorCode: Int) {
                        try { nsdManager.stopServiceDiscovery(this) } catch (_: Exception) {}
                    }
                }
                try {
                    nsdManager.discoverServices(svcType, NsdManager.PROTOCOL_DNS_SD, listener)
                    activeListeners.add(listener)
                } catch (_: Exception) {}
            }
        }

        val workerPool = Executors.newFixedThreadPool(32)
        val ssdpFuture = workerPool.submit {
            var socket: DatagramSocket? = null
            try {
                socket = DatagramSocket().apply { soTimeout = 1300 }
                val dest = InetAddress.getByName("239.255.255.250")
                val searchTargets = listOf(
                    "urn:schemas-upnp-org:device:MediaServer:1",
                    "urn:schemas-upnp-org:device:InternetGatewayDevice:1",
                    "ssdp:all"
                )
                for (st in searchTargets) {
                    val payload = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 1\r\nST: $st\r\n\r\n")
                        .toByteArray(Charsets.UTF_8)
                    socket.send(DatagramPacket(payload, payload.size, dest, 1900))
                }
                val buf = ByteArray(2048)
                val deadline = System.currentTimeMillis() + 1400
                while (System.currentTimeMillis() < deadline) {
                    val pkt = DatagramPacket(buf, buf.size)
                    socket.receive(pkt)
                    val resp = String(pkt.data, 0, pkt.length, Charsets.UTF_8)
                    val location = Regex("^LOCATION:\\s*(.+)$", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE))
                        .find(resp)?.groupValues?.getOrNull(1)?.trim() ?: ""
                    val remoteIp = pkt.address?.hostAddress ?: continue
                    val parsed = try { if (location.isNotEmpty()) URL(location) else null } catch (_: Exception) { null }
                    val port = if ((parsed?.port ?: -1) > 0) parsed!!.port else 49000
                    val isFritz = resp.lowercase().contains("fritz") || resp.lowercase().contains("avm")
                    addServiceToDevice(
                        ip = remoteIp,
                        hostname = remoteIp,
                        displayName = if (isFritz) "FRITZ!Box / FRITZ!NAS ($remoteIp)" else "DLNA/UPnP NAS ($remoteIp)",
                        protocol = if (isFritz) "fritz_upnp" else "api_token",
                        serviceType = "ssdp:mediaserver",
                        port = port,
                        label = if (isFritz) "FRITZ!Box UPnP/DLNA" else "UPnP MediaServer",
                        method = "ssdp",
                        scheme = "http",
                        path = if (isFritz) "/MediaServer" else "/"
                    )
                }
            } catch (_: Exception) {
            } finally {
                try { socket?.close() } catch (_: Exception) {}
            }
        }

        val dhcpInfo = wifiManager?.dhcpInfo
        val wifiGatewayIp = intToIpv4String(dhcpInfo?.gateway ?: 0)
        val dns1Ip = intToIpv4String(dhcpInfo?.dns1 ?: 0)
        val dns2Ip = intToIpv4String(dhcpInfo?.dns2 ?: 0)

        val fritzHostCandidates = linkedSetOf("fritz.box", "fritz.nas", "192.168.178.1", "192.168.179.1")
        if (!wifiGatewayIp.isNullOrBlank()) fritzHostCandidates.add(wifiGatewayIp)
        if (!dns1Ip.isNullOrBlank() && FritzBoxSessionHelper.isLocalLanHost(dns1Ip)) fritzHostCandidates.add(dns1Ip)
        if (!dns2Ip.isNullOrBlank() && FritzBoxSessionHelper.isLocalLanHost(dns2Ip)) fritzHostCandidates.add(dns2Ip)

        val lanIfaces = LocalMediaProxyServer.getLocalLanIpv4Interfaces()
        val localIps = lanIfaces.map { it.first }.toSet()
        val allCandidateIps = LinkedHashSet<String>()
        allCandidateIps.addAll(readArpLanNeighbors())
        if (!wifiGatewayIp.isNullOrBlank()) allCandidateIps.add(wifiGatewayIp)
        if (!dns1Ip.isNullOrBlank() && FritzBoxSessionHelper.isLocalLanHost(dns1Ip)) allCandidateIps.add(dns1Ip)
        if (!dns2Ip.isNullOrBlank() && FritzBoxSessionHelper.isLocalLanHost(dns2Ip)) allCandidateIps.add(dns2Ip)

        for ((_, addrBytes) in lanIfaces) {
            val prefix = "${addrBytes[0].toInt() and 0xFF}.${addrBytes[1].toInt() and 0xFF}.${addrBytes[2].toInt() and 0xFF}"
            fritzHostCandidates.add("$prefix.1")
            for (octet in 1..254) {
                val ip = "$prefix.$octet"
                if (!localIps.contains(ip)) allCandidateIps.add(ip)
            }
        }
        for (h in fritzHostCandidates) {
            try {
                val resolved = InetAddress.getByName(h).hostAddress
                if (!resolved.isNullOrBlank() && !localIps.contains(resolved)) allCandidateIps.add(resolved)
            } catch (_: Exception) {}
        }

        val sweepPorts = listOf(445, 80, 443, 49000, 3000, 3001, 5000, 5001, 5005, 5006, 8080, 22, 21)
        val openByIp = nioSweepOpenPorts(allCandidateIps, sweepPorts, totalBudgetMs = 1100L)

        val activeIps = LinkedHashSet<String>(openByIp.keys)
        for (h in fritzHostCandidates) {
            try {
                val resolved = InetAddress.getByName(h).hostAddress
                if (!resolved.isNullOrBlank()) activeIps.add(resolved)
            } catch (_: Exception) {}
        }

        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        val probeTasks = activeIps.map { targetIp ->
            workerPool.submit {
                val ports = openByIp[targetIp] ?: HashSet()
                val p3000 = ports.contains(3000) || isPortOpen(targetIp, 3000, 180)
                val p3001 = ports.contains(3001)
                val p445 = ports.contains(445) || isPortOpen(targetIp, 445, 220)
                val p80 = ports.contains(80) || isPortOpen(targetIp, 80, 200)
                val p443 = ports.contains(443) || isPortOpen(targetIp, 443, 200)
                val p49000 = ports.contains(49000) || isPortOpen(targetIp, 49000, 220)

                for (ecPort in listOf(3000, 3001, 8080)) {
                    if ((ecPort == 3000 && p3000) || (ecPort == 3001 && p3001) || (ecPort == 8080 && ports.contains(8080))) {
                        if (checkEntenCenterBootstrap("http://$targetIp:$ecPort")) {
                            addServiceToDevice(
                                ip = targetIp,
                                hostname = targetIp,
                                displayName = "EntenCenter Server ($targetIp:$ecPort)",
                                protocol = "entencenter",
                                serviceType = "_entencenter._tcp.",
                                port = ecPort,
                                label = if (ecPort == 3000) "EntenCenter Server" else "EntenCenter (Ausweichport :$ecPort)",
                                method = "port_probe",
                                scheme = "http",
                                path = "/"
                            )
                        }
                    }
                }

                var isFritzDevice = false
                if (p80 || p443 || p49000 || p445) {
                    val fritzLogin = FritzBoxSessionHelper.probeLoginSid(
                        host = targetIp,
                        allowLocalSelfSignedTls = allowTls,
                        configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                    )
                    if (fritzLogin != null && fritzLogin.optBoolean("detected", false)) {
                        isFritzDevice = true
                        val fName = fritzLogin.optString("friendlyName").ifBlank { null }
                            ?: "FRITZ!Box / FRITZ!NAS ($targetIp)"
                        if (fritzLogin.optBoolean("httpAvailable", false)) {
                            addServiceToDevice(targetIp, targetIp, fName, "fritz_upnp", "fritz:login_sid:http", 80, "FRITZ!Box / FRITZ!NAS (HTTP Login)", "port_probe", "http", "/login_sid.lua")
                        }
                        if (fritzLogin.optBoolean("httpsAvailable", false)) {
                            addServiceToDevice(targetIp, targetIp, fName, "fritz_upnp", "fritz:login_sid:https", 443, "FRITZ!Box / FRITZ!NAS (HTTPS)", "port_probe", "https", "/login_sid.lua")
                        }
                        if (p49000 || fritzLogin.optBoolean("tr064Available", false)) {
                            addServiceToDevice(targetIp, targetIp, fName, "fritz_upnp", "tr064:http", 49000, "FRITZ!Box TR-064 / UPnP", "port_probe", "http", "/MediaServer")
                        }
                    }
                }

                if (p445) {
                    val smbCheck = NasProtocolProbeHelper.probeSmb23(
                        hostname = targetIp,
                        resolvedIp = targetIp,
                        port = 445,
                        isLan = true,
                        scope = "lan",
                        timeoutMs = 800
                    )
                    if (smbCheck.optBoolean("protocolVerified", false)) {
                        val dialectStr = smbCheck.optString("smbDialect", "SMB 2/3")
                        val fritzByNeg = targetIp == wifiGatewayIp || isFritzDevice
                        addServiceToDevice(
                            ip = targetIp,
                            hostname = targetIp,
                            displayName = if (fritzByNeg) "FRITZ!NAS ($targetIp)" else "Heim-NAS ($targetIp)",
                            protocol = "smb",
                            serviceType = "_smb._tcp.",
                            port = 445,
                            label = if (fritzByNeg) "FRITZ!NAS $dialectStr" else "$dialectStr (Dateizugriff)",
                            method = "port_probe",
                            path = if (fritzByNeg) "/FRITZ.NAS" else "/Medien"
                        )
                    }
                }

                if (ports.contains(5000)) addServiceToDevice(targetIp, targetIp, "Synology NAS ($targetIp)", "api_token", "_http._tcp.", 5000, "Synology DSM (HTTP)", "port_probe", "http", "/api/v3")
                if (ports.contains(5001)) addServiceToDevice(targetIp, targetIp, "Synology NAS ($targetIp)", "api_token", "_https._tcp.", 5001, "Synology DSM (HTTPS)", "port_probe", "https", "/api/v3")
                if (ports.contains(5005)) addServiceToDevice(targetIp, targetIp, "WebDAV NAS ($targetIp)", "webdav", "_webdav._tcp.", 5005, "WebDAV (HTTP)", "port_probe", "http", "/Medien")
                if (ports.contains(5006)) addServiceToDevice(targetIp, targetIp, "WebDAV NAS ($targetIp)", "webdav", "_webdavs._tcp.", 5006, "WebDAV (HTTPS)", "port_probe", "https", "/Medien")
            }
        }

        val scanDeadline = System.currentTimeMillis() + 4500L
        resolveWorkerStop.set(true)
        for (task in probeTasks) {
            val remaining = (scanDeadline - System.currentTimeMillis()).coerceAtLeast(25L)
            try { task.get(remaining, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
        }
        for (listener in activeListeners) {
            try { nsdManager?.stopServiceDiscovery(listener) } catch (_: Exception) {}
        }
        try { ssdpFuture.get(400, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
        workerPool.shutdownNow()
        try { resolveThread.join(400) } catch (_: InterruptedException) {}
        try { if (multicastLock?.isHeld == true) multicastLock.release() } catch (_: Exception) {}

        val result = JSONArray()
        for (dev in byIp.values) {
            val services = dev.optJSONArray("services") ?: JSONArray()
            if (services.length() > 0) result.put(dev)
        }
        return result
    }

    @Suppress("DEPRECATION")
    fun performQuickFritzTr064Probe(): JSONArray {
        val found = JSONArray()
        val seen = HashSet<String>()
        val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val dhcp = wifiManager?.dhcpInfo
        val wifiGatewayIp = intToIpv4String(dhcp?.gateway ?: 0)
        val dns1Ip = intToIpv4String(dhcp?.dns1 ?: 0)

        val probeHosts = linkedSetOf("fritz.box", "fritz.nas", "192.168.178.1", "192.168.179.1")
        if (!wifiGatewayIp.isNullOrBlank()) probeHosts.add(wifiGatewayIp)
        if (!dns1Ip.isNullOrBlank() && FritzBoxSessionHelper.isLocalLanHost(dns1Ip)) probeHosts.add(dns1Ip)
        probeHosts.addAll(readArpLanNeighbors())

        val lanIfaces = LocalMediaProxyServer.getLocalLanIpv4Interfaces()
        val subnetIps = LinkedHashSet<String>(probeHosts)
        for ((localIp, addrBytes) in lanIfaces) {
            val prefix = "${addrBytes[0].toInt() and 0xFF}.${addrBytes[1].toInt() and 0xFF}.${addrBytes[2].toInt() and 0xFF}"
            for (octet in 1..254) {
                val ip = "$prefix.$octet"
                if (ip != localIp) subnetIps.add(ip)
            }
        }

        val sweepMap = nioSweepOpenPorts(subnetIps, listOf(80, 443, 445, 49000, 49443), totalBudgetMs = 900L)
        val candidateHosts = LinkedHashSet<String>()
        candidateHosts.addAll(sweepMap.keys)
        candidateHosts.addAll(listOf("fritz.box", "fritz.nas"))
        if (!wifiGatewayIp.isNullOrBlank()) candidateHosts.add(wifiGatewayIp)

        val checkPool = Executors.newFixedThreadPool(16)
        val hitQueue = ConcurrentLinkedQueue<JSONObject>()
        val allowTls = NasTrustManager.isAllowLocalSelfSignedTlsEnabled(appContext)
        val checkFutures = candidateHosts.map { host ->
            checkPool.submit {
                val resolvedIp = try { InetAddress.getByName(host).hostAddress ?: host } catch (_: Exception) { host }
                val openPorts = sweepMap[resolvedIp] ?: emptySet()
                val sidInfo = FritzBoxSessionHelper.probeLoginSid(
                    host = resolvedIp,
                    allowLocalSelfSignedTls = allowTls,
                    configureTrust = { NasTrustManager.applySharedNasTrustIfHttps(appContext, it) }
                )
                val smbOpen = openPorts.contains(445) || isPortOpen(resolvedIp, 445, 220)
                val smbVerified = if (smbOpen && (sidInfo == null || !sidInfo.optBoolean("detected", false))) {
                    NasProtocolProbeHelper.probeSmb23(resolvedIp, resolvedIp, 445, isLan = true, scope = "lan", timeoutMs = 700)
                        .optBoolean("protocolVerified", false)
                } else false

                if (sidInfo != null && sidInfo.optBoolean("detected", false)) {
                    val httpOk = sidInfo.optBoolean("httpAvailable", false)
                    val httpsOk = sidInfo.optBoolean("httpsAvailable", false)
                    val trOk = sidInfo.optBoolean("tr064Available", false)
                    val port = when {
                        httpOk -> "80"
                        smbOpen -> "445"
                        trOk -> "49000"
                        httpsOk -> "443"
                        else -> "49000"
                    }
                    val locationUrl = when {
                        httpOk -> "http://$resolvedIp/login_sid.lua"
                        httpsOk -> "https://$resolvedIp/login_sid.lua"
                        else -> "http://$resolvedIp:49000/tr64desc.xml"
                    }
                    hitQueue.offer(
                        JSONObject()
                            .put("id", "$resolvedIp:$port")
                            .put("friendlyName", sidInfo.optString("friendlyName").ifBlank { "FRITZ!Box / FRITZ!NAS ($resolvedIp)" })
                            .put("host", host)
                            .put("ip", resolvedIp)
                            .put("port", port)
                            .put("smbOpen", smbOpen)
                            .put("locationUrl", locationUrl)
                            .put("manufacturer", "AVM Berlin")
                            .put("modelName", sidInfo.optString("modelName", ""))
                            .put("source", "http_upnp")
                            .put("sameSubnet", true)
                            .put("requiresAuth", sidInfo.optBoolean("requiresAuth", true))
                            .put("httpAvailable", httpOk)
                            .put("httpsAvailable", httpsOk)
                            .put("discoveredAt", isoNowUtc())
                    )
                } else if (smbVerified) {
                    hitQueue.offer(
                        JSONObject()
                            .put("id", "$resolvedIp:445")
                            .put("friendlyName", "FRITZ!NAS / SMB-Speicher ($resolvedIp)")
                            .put("host", host)
                            .put("ip", resolvedIp)
                            .put("port", "445")
                            .put("smbOpen", true)
                            .put("locationUrl", "smb://$resolvedIp/FRITZ.NAS")
                            .put("manufacturer", "NAS / SMB 2/3")
                            .put("modelName", "SMB/CIFS")
                            .put("source", "smb_probe")
                            .put("sameSubnet", true)
                            .put("requiresAuth", true)
                            .put("httpAvailable", false)
                            .put("httpsAvailable", false)
                            .put("discoveredAt", isoNowUtc())
                    )
                }
            }
        }
        val cDeadline = System.currentTimeMillis() + 3400L
        for (f in checkFutures) {
            val rem = (cDeadline - System.currentTimeMillis()).coerceAtLeast(15L)
            try { f.get(rem, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
        }
        checkPool.shutdownNow()

        for (item in hitQueue) {
            val dedupeKey = item.optString("ip").ifBlank { item.optString("id") }
            if (seen.add(dedupeKey)) found.put(item)
        }
        return found
    }

    fun performAlternativePortScan(rawTarget: String, preferredAltPort: Int = getPreferredAlternativePort()): String {
        val startedMs = System.currentTimeMillis()
        val trimmed = rawTarget.trim()
        val withScheme = if (trimmed.isEmpty()) {
            "http://192.168.178.1:3000"
        } else if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) {
            trimmed
        } else {
            "http://$trimmed"
        }

        val parsed = try { URL(withScheme) } catch (_: Exception) { null }
        val hostname = parsed?.host?.trim()?.takeIf { it.isNotBlank() } ?: trimmed.split("/")[0].split(":")[0]
        val primaryPort = if (parsed != null && parsed.port > 0) parsed.port else 3000

        val resolvedAddr = try {
            if (hostname.isNotBlank()) InetAddress.getByName(hostname) else null
        } catch (_: Exception) {
            null
        }

        if (resolvedAddr == null || hostname.isBlank()) {
            return JSONObject()
                .put("targetInput", trimmed)
                .put("hostname", hostname)
                .put("resolvedIp", JSONObject.NULL)
                .put("primaryPort", primaryPort)
                .put("preferredAlternativePort", preferredAltPort)
                .put("recommendedPort", JSONObject.NULL)
                .put("recommendedBaseUrl", JSONObject.NULL)
                .put("openEntenCenterPorts", JSONArray())
                .put("openAlternativePorts", JSONArray())
                .put("openStoragePorts", JSONArray())
                .put("ports", JSONArray())
                .put("summary", "Hostname \"$hostname\" konnte per DNS nicht aufgelöst werden.")
                .put("executedOn", "android_native")
                .put("measuredAt", isoNowUtc())
                .put("durationMs", (System.currentTimeMillis() - startedMs).coerceAtLeast(1L))
                .toString()
        }

        val resolvedIp = resolvedAddr.hostAddress ?: hostname
        data class AltSpec(val port: Int, val scheme: String, val label: String, val category: String)
        val rawSpecs = listOf(
            AltSpec(3000, "http", "EntenCenter Standard", "entencenter"),
            AltSpec(preferredAltPort, if (preferredAltPort == 8443 || preferredAltPort == 443) "https" else "http", "Bevorzugter Ausweichport :$preferredAltPort", "alternative"),
            AltSpec(3001, "http", "EntenCenter Alt. 1", "alternative"),
            AltSpec(3002, "http", "EntenCenter Alt. 2", "alternative"),
            AltSpec(3005, "http", "EntenCenter Alt. 5", "alternative"),
            AltSpec(3010, "http", "EntenCenter Alt. 10", "alternative"),
            AltSpec(3080, "http", "HTTP-Alt 3080", "alternative"),
            AltSpec(8000, "http", "HTTP-Alt 8000", "alternative"),
            AltSpec(8008, "http", "HTTP-Alt 8008", "alternative"),
            AltSpec(8080, "http", "HTTP-Proxy / QNAP", "proxy"),
            AltSpec(8081, "http", "HTTP-Alt 8081", "alternative"),
            AltSpec(8443, "https", "HTTPS-Alt 8443", "proxy"),
            AltSpec(8888, "http", "HTTP-Alt 8888", "alternative"),
            AltSpec(9000, "http", "NAS Service / Alt. 9000", "alternative"),
            AltSpec(9090, "http", "Web-Alt 9090", "alternative"),
            AltSpec(80, "http", "HTTP / Router-UI", "router"),
            AltSpec(443, "https", "HTTPS / SSL-Proxy", "router"),
            AltSpec(445, "tcp", "SMB / CIFS Dateifreigabe", "storage"),
            AltSpec(5000, "http", "Synology DSM (HTTP)", "storage"),
            AltSpec(5001, "https", "Synology DSM (HTTPS)", "storage"),
            AltSpec(5005, "http", "WebDAV (HTTP)", "storage"),
            AltSpec(5006, "https", "WebDAV (HTTPS)", "storage"),
            AltSpec(22, "tcp", "SFTP / SSH", "storage"),
            AltSpec(21, "tcp", "FTP / FTPS", "storage"),
            AltSpec(2049, "tcp", "NFS", "storage"),
            AltSpec(49000, "http", "FRITZ!Box TR-064", "router")
        )
        val seen = HashSet<Int>()
        val uniqueSpecs = rawSpecs.filter { seen.add(it.port) }

        val entryMap = ConcurrentHashMap<Int, JSONObject>()
        val scanPool = Executors.newFixedThreadPool(12)
        try {
            val futures = uniqueSpecs.map { spec ->
                scanPool.submit {
                    val (tcpOpen, tcpMs, errCode) = probeTcpWithLatency(resolvedAddr, spec.port, 950)
                    var httpStatus: Int? = null
                    var serverHeader: String? = null
                    var isEntenCenter = false

                    if (tcpOpen && (spec.scheme == "http" || spec.scheme == "https")) {
                        try {
                            val conn = (URL("${spec.scheme}://$resolvedIp:${spec.port}/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                                NasTrustManager.applySharedNasTrustIfHttps(appContext, this)
                                requestMethod = "GET"
                                connectTimeout = 1200
                                readTimeout = 1200
                                instanceFollowRedirects = false
                                setRequestProperty("Accept", "application/json")
                                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                                setRequestProperty("Connection", "close")
                            }
                            try {
                                httpStatus = conn.responseCode
                                serverHeader = conn.getHeaderField("Server")
                                if (httpStatus in 200..299) {
                                    val body = conn.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                                    isEntenCenter = isValidEntenCenterBootstrapJson(body)
                                }
                            } finally {
                                conn.disconnect()
                            }
                        } catch (_: Exception) {
                        }
                    }

                    val usableAsAlternative = isEntenCenter || (
                        tcpOpen && (spec.category == "alternative" || spec.category == "proxy") &&
                            spec.port != 3000 && (httpStatus == null || httpStatus in 200..499)
                        )

                    entryMap[spec.port] = JSONObject()
                        .put("port", spec.port)
                        .put("scheme", spec.scheme)
                        .put("label", spec.label)
                        .put("category", spec.category)
                        .put("tcpOpen", tcpOpen)
                        .put("latencyMs", tcpMs ?: JSONObject.NULL)
                        .put("httpStatus", httpStatus ?: JSONObject.NULL)
                        .put("serverHeader", if (!serverHeader.isNullOrBlank()) serverHeader else JSONObject.NULL)
                        .put("isEntenCenter", isEntenCenter)
                        .put("usableAsAlternative", usableAsAlternative)
                        .put("recommended", false)
                        .put("errorCode", if (tcpOpen) JSONObject.NULL else (errCode ?: "UNREACHABLE"))
                }
            }
            for (f in futures) {
                try { f.get(2500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
            }
        } finally {
            scanPool.shutdownNow()
        }

        val ordered = uniqueSpecs.mapNotNull { entryMap[it.port] }
        val openEntenCenterPorts = JSONArray()
        val openAlternativePorts = JSONArray()
        val openStoragePorts = JSONArray()

        for (e in ordered) {
            val p = e.optInt("port")
            val isOpen = e.optBoolean("tcpOpen", false)
            val isEc = e.optBoolean("isEntenCenter", false)
            val cat = e.optString("category")
            if (isEc) openEntenCenterPorts.put(p)
            if (isOpen && p != 3000 && (isEc || cat == "alternative" || cat == "proxy")) openAlternativePorts.put(p)
            if (isOpen && (cat == "storage" || p == 80 || p == 443 || p == 49000)) openStoragePorts.put(p)
        }

        val recEntry =
            ordered.firstOrNull { it.optBoolean("isEntenCenter", false) && it.optInt("port") != 3000 }
                ?: ordered.firstOrNull { it.optBoolean("isEntenCenter", false) }
                ?: ordered.firstOrNull { it.optBoolean("usableAsAlternative", false) }
        if (recEntry != null) recEntry.put("recommended", true)

        val portsArr = JSONArray().apply { ordered.forEach { put(it) } }
        val recommendedPort = recEntry?.optInt("port")
        val recommendedBaseUrl = if (recEntry != null && recommendedPort != null) {
            val sc = if (recEntry.optString("scheme") == "https") "https" else "http"
            "$sc://$hostname:$recommendedPort"
        } else null

        val ecListText = (0 until openEntenCenterPorts.length()).joinToString(", ") { ":${openEntenCenterPorts.optInt(it)}" }
        val altListText = (0 until openAlternativePorts.length()).joinToString(", ") { ":${openAlternativePorts.optInt(it)}" }
        val stoListText = (0 until openStoragePorts.length()).joinToString(", ") { ":${openStoragePorts.optInt(it)}" }

        val summary = when {
            openEntenCenterPorts.length() > 0 -> "EntenCenter-Backend gefunden auf Port $ecListText."
            openAlternativePorts.length() > 0 -> "Kein EntenCenter auf :3000 — offene Ausweichports gefunden: $altListText."
            openStoragePorts.length() > 0 -> "Kein App-Backend-Port offen; NAS-Speicherports erreichbar: $stoListText."
            else -> "Keine offenen EntenCenter- oder Ausweichports unter $hostname ($resolvedIp) gefunden."
        }

        return JSONObject()
            .put("targetInput", trimmed.ifBlank { hostname })
            .put("hostname", hostname)
            .put("resolvedIp", resolvedIp)
            .put("primaryPort", primaryPort)
            .put("preferredAlternativePort", preferredAltPort)
            .put("recommendedPort", recommendedPort ?: JSONObject.NULL)
            .put("recommendedBaseUrl", recommendedBaseUrl ?: JSONObject.NULL)
            .put("openEntenCenterPorts", openEntenCenterPorts)
            .put("openAlternativePorts", openAlternativePorts)
            .put("openStoragePorts", openStoragePorts)
            .put("ports", portsArr)
            .put("summary", summary)
            .put("executedOn", "android_native")
            .put("measuredAt", isoNowUtc())
            .put("durationMs", (System.currentTimeMillis() - startedMs).coerceAtLeast(1L))
            .toString()
    }
}
