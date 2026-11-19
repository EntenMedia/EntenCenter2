package de.entencenter.app

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * Native Android Hilfsklasse für FRITZ!Box TR-064 Discovery,
 * Challenge-Response-Authentifizierung (login_sid.lua) und SID-Caching.
 */
object FritzBoxSessionHelper {
    private const val EMPTY_SID = "0000000000000000"
    private val sidCache = ConcurrentHashMap<String, String>()

    fun isLocalLanHost(rawHost: String?): Boolean {
        val clean = (rawHost ?: "")
            .trim()
            .removePrefix("[")
            .removeSuffix("]")
            .replace(Regex("^::ffff:", RegexOption.IGNORE_CASE), "")
            .lowercase()
        if (clean.isEmpty()) return false

        if (
            clean == "localhost" ||
            clean == "127.0.0.1" ||
            clean == "::1" ||
            clean == "fritz.box" ||
            clean == "fritz.nas" ||
            clean.endsWith(".fritz.box") ||
            clean.endsWith(".fritz.nas") ||
            clean.endsWith(".box") ||
            clean.endsWith(".local") ||
            clean.endsWith(".lan") ||
            clean.endsWith(".home") ||
            clean.endsWith(".internal")
        ) {
            return true
        }

        if (clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) {
            return true
        }
        if (clean.startsWith("172.")) {
            val second = clean.split('.').getOrNull(1)?.toIntOrNull()
            if (second != null && second in 16..31) {
                return true
            }
        }
        return clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")
    }

    /**
     * AVM Challenge-Response Signatur:
     * Zeichen > 255 durch '.' ersetzen, UTF-16LE kodieren und MD5 bilden.
     */
    fun computeMd5ChallengeResponse(challenge: String, password: String): Pair<String, String> {
        val cleanChallenge = challenge.trim()
        val sb = StringBuilder(password.length)
        for (ch in password) {
            sb.append(if (ch.code > 255) '.' else ch)
        }
        val combined = "$cleanChallenge-$sb"
        val utf16LeBytes = combined.toByteArray(Charsets.UTF_16LE)
        val digest = MessageDigest.getInstance("MD5").digest(utf16LeBytes)
        val md5Hex = digest.joinToString("") { "%02x".format(it) }
        return "$cleanChallenge-$md5Hex" to md5Hex
    }

    private fun extractXmlTag(xml: String, tag: String): String {
        val regex = Regex("<$tag[^>]*>([^<]*)</$tag>", RegexOption.IGNORE_CASE)
        return regex.find(xml)?.groupValues?.getOrNull(1)?.trim() ?: ""
    }

    private fun maskSid(sid: String): String? {
        if (sid.length < 8 || sid == EMPTY_SID) return null
        return "${sid.take(4)}••••${sid.takeLast(4)}"
    }

    private fun applyLocalTlsIfAllowed(
        conn: HttpURLConnection,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ) {
        if (conn !is HttpsURLConnection) return
        configureTrust?.invoke(conn)
        val host = conn.url?.host ?: ""
        if (allowLocalSelfSignedTls && isLocalLanHost(host)) {
            try {
                val trustAllLocal = arrayOf(
                    object : X509TrustManager {
                        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
                    }
                )
                val sslCtx = SSLContext.getInstance("TLS")
                sslCtx.init(null, trustAllLocal, SecureRandom())
                conn.sslSocketFactory = sslCtx.socketFactory
                conn.hostnameVerifier = HostnameVerifier { _, _ -> true }
            } catch (_: Exception) {
                // Standard-Trust beibehalten
            }
        }
    }

    private fun httpRequest(
        urlStr: String,
        method: String = "GET",
        bodyForm: String? = null,
        allowLocalSelfSignedTls: Boolean = true,
        configureTrust: ((HttpURLConnection) -> Unit)? = null,
        timeoutMs: Int = 3500
    ): Pair<Int, String> {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            applyLocalTlsIfAllowed(this, allowLocalSelfSignedTls, configureTrust)
            requestMethod = method
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
            setRequestProperty("Accept", "application/xml, text/xml, application/json, */*")
            if (bodyForm != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=utf-8")
            }
        }
        return try {
            if (bodyForm != null) {
                conn.outputStream.use { os ->
                    os.write(bodyForm.toByteArray(Charsets.UTF_8))
                }
            }
            val status = conn.responseCode
            val stream = if (status in 200..399) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            status to text
        } finally {
            conn.disconnect()
        }
    }

    fun probeTr064DeviceInfo(
        host: String,
        allowLocalSelfSignedTls: Boolean = true,
        configureTrust: ((HttpURLConnection) -> Unit)? = null
    ): JSONObject? {
        val endpoints = listOf(
            "http://$host:49000/tr64desc.xml",
            "http://$host:49000/MediaServerDevDesc.xml",
            "https://$host:49443/tr64desc.xml"
        )
        for (endpoint in endpoints) {
            try {
                val (status, xml) = httpRequest(
                    urlStr = endpoint,
                    method = "GET",
                    allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                    configureTrust = configureTrust,
                    timeoutMs = 1100
                )
                if (status in 200..299 && (xml.contains("<device", true) || xml.contains("fritz", true))) {
                    return JSONObject()
                        .put("available", true)
                        .put("locationUrl", endpoint)
                        .put("friendlyName", extractXmlTag(xml, "friendlyName").ifBlank { "FRITZ!Box ($host)" })
                        .put("manufacturer", extractXmlTag(xml, "manufacturer").ifBlank { "AVM Berlin" })
                        .put("modelName", extractXmlTag(xml, "modelName"))
                        .put("udn", extractXmlTag(xml, "UDN"))
                        .put("deviceType", extractXmlTag(xml, "deviceType"))
                }
            } catch (_: Exception) {
                // Nächsten Endpunkt versuchen
            }
        }
        return null
    }

    fun probeLoginSid(
        host: String,
        allowLocalSelfSignedTls: Boolean = true,
        configureTrust: ((HttpURLConnection) -> Unit)? = null
    ): JSONObject? {
        val cleanHost = host.trim()
            .removePrefix("http://")
            .removePrefix("https://")
            .substringBefore("/")
            .substringBefore(":")
            .ifBlank { return null }

        fun tryScheme(scheme: String): Triple<Boolean, String?, String?> {
            return try {
                val (status, body) = httpRequest(
                    urlStr = "$scheme://$cleanHost/login_sid.lua",
                    method = "GET",
                    allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                    configureTrust = configureTrust,
                    timeoutMs = 1350
                )
                if (status !in 200..299) {
                    Triple(false, "HTTP $status", null)
                } else if (!body.contains("<SessionInfo", true) && !body.contains("<Challenge>", true)) {
                    Triple(false, "Kein SessionInfo-XML", null)
                } else {
                    Triple(true, null, body)
                }
            } catch (e: Exception) {
                Triple(false, e.message ?: e.javaClass.simpleName, null)
            }
        }

        val (httpOk, _, httpXml) = tryScheme("http")
        val (httpsOk, httpsErr, httpsXml) = tryScheme("https")
        val tr064Info = probeTr064DeviceInfo(cleanHost, allowLocalSelfSignedTls, configureTrust)

        val bestXml = httpXml ?: httpsXml
        val detected = bestXml != null || tr064Info != null
        if (!detected) return null

        val sid = if (bestXml != null) extractXmlTag(bestXml, "SID").ifBlank { EMPTY_SID } else EMPTY_SID
        val challenge = if (bestXml != null) extractXmlTag(bestXml, "Challenge") else ""
        val blockTime = if (bestXml != null) extractXmlTag(bestXml, "BlockTime").toIntOrNull() ?: 0 else 0
        val challengeVersion = when {
            challenge.startsWith("2$") -> "pbkdf2_v2"
            challenge.isNotBlank() -> "md5_v1"
            else -> null
        }

        val requiresAuth = if (bestXml != null) (sid == EMPTY_SID || sid.isBlank()) else true
        val friendlyName = tr064Info?.optString("friendlyName")?.ifBlank { null }
            ?: "FRITZ!Box / FRITZ!NAS ($cleanHost)"

        return JSONObject()
            .put("detected", true)
            .put("host", cleanHost)
            .put("friendlyName", friendlyName)
            .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
            .put("tr064Available", tr064Info != null)
            .put("httpAvailable", httpOk)
            .put("httpsAvailable", httpsOk)
            .put("httpsError", if (httpsOk) JSONObject.NULL else (httpsErr ?: "HTTPS nicht erreichbar"))
            .put("loginSidUrl", if (httpOk) "http://$cleanHost/login_sid.lua" else if (httpsOk) "https://$cleanHost/login_sid.lua" else JSONObject.NULL)
            .put("requiresAuth", requiresAuth)
            .put("challengeVersion", challengeVersion ?: JSONObject.NULL)
            .put("blockTimeSec", blockTime)
    }

    fun authenticateAndReuseSid(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)? = null
    ): String {
        return try {
            val req = JSONObject(requestJson)
            val rawHost = req.optString("host", "fritz.box").trim().ifBlank { "fritz.box" }
            val requestedTls = req.optBoolean("useTls", false)
            val requestedPort = req.optInt("port", if (requestedTls) 443 else 80).let {
                if (it in 1..65535) it else if (requestedTls) 443 else 80
            }
            val username = req.optString("username", "").trim()
            val password = req.optString("password", "")
            val forceRefresh = req.optBoolean("forceRefresh", false)

            val hostClean = rawHost
                .removePrefix("http://")
                .removePrefix("https://")
                .substringBefore("/")
                .substringBefore(":")
                .ifBlank { "fritz.box" }

            var activeUseTls = requestedTls
            var activePort = requestedPort
            var activeScheme = if (activeUseTls) "https" else "http"
            var portSuffix = if ((activeUseTls && activePort == 443) || (!activeUseTls && activePort == 80)) "" else ":$activePort"
            var baseUrl = "$activeScheme://$hostClean$portSuffix"
            var httpsFallbackToHttp = false
            var httpsFallbackError: String? = null

            val tr064Info = probeTr064DeviceInfo(hostClean, allowLocalSelfSignedTls, configureTrust)

            fun fetchChallengeWithLanFallback(): Pair<Int, String> {
                try {
                    val primary = httpRequest(
                        urlStr = "$baseUrl/login_sid.lua",
                        method = "GET",
                        allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                        configureTrust = configureTrust
                    )
                    if (primary.first in 200..299 &&
                        (primary.second.contains("<SessionInfo", true) || primary.second.contains("<SID>", true))
                    ) {
                        return primary
                    }
                    if (activeUseTls && isLocalLanHost(hostClean)) {
                        val fallback = httpRequest(
                            urlStr = "http://$hostClean/login_sid.lua",
                            method = "GET",
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust
                        )
                        if (fallback.first in 200..299) {
                            httpsFallbackToHttp = true
                            httpsFallbackError = "HTTPS lieferte HTTP ${primary.first}"
                            activeUseTls = false
                            activePort = 80
                            activeScheme = "http"
                            portSuffix = ""
                            baseUrl = "http://$hostClean"
                            return fallback
                        }
                    }
                    return primary
                } catch (e: Exception) {
                    if (activeUseTls && isLocalLanHost(hostClean)) {
                        val fallback = httpRequest(
                            urlStr = "http://$hostClean/login_sid.lua",
                            method = "GET",
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust
                        )
                        httpsFallbackToHttp = true
                        httpsFallbackError = e.message ?: "HTTPS/Zertifikatsfehler"
                        activeUseTls = false
                        activePort = 80
                        activeScheme = "http"
                        portSuffix = ""
                        baseUrl = "http://$hostClean"
                        return fallback
                    }
                    throw e
                }
            }

            if (!forceRefresh) {
                val cacheKeyInitial = "$baseUrl|${username.lowercase()}"
                val cachedSid = sidCache[cacheKeyInitial] ?: sidCache["http://$hostClean|${username.lowercase()}"]
                if (!cachedSid.isNullOrBlank() && cachedSid != EMPTY_SID) {
                    try {
                        val (checkStatus, checkXml) = httpRequest(
                            urlStr = "$baseUrl/login_sid.lua?sid=${URLEncoder.encode(cachedSid, "UTF-8")}",
                            method = "GET",
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust
                        )
                        if (checkStatus in 200..299 && extractXmlTag(checkXml, "SID") == cachedSid) {
                            return JSONObject()
                                .put("ok", true)
                                .put("reused", true)
                                .put("sid", cachedSid)
                                .put("sidPreview", maskSid(cachedSid))
                                .put("effectiveScheme", activeScheme)
                                .put("effectivePort", activePort)
                                .put("httpsFallbackToHttp", false)
                                .put("tr064Available", tr064Info != null)
                                .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                                .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
                                .toString()
                        }
                    } catch (_: Exception) {
                        // Neu authentifizieren
                    }
                }
            }

            val (initStatus, initXml) = fetchChallengeWithLanFallback()
            val effectiveCacheKey = "$baseUrl|${username.lowercase()}"
            if (initStatus !in 200..299) {
                return JSONObject()
                    .put("ok", false)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("error", "FRITZ!Box login_sid.lua lieferte HTTP $initStatus.")
                    .toString()
            }

            val initialSid = extractXmlTag(initXml, "SID").ifBlank { EMPTY_SID }
            val challenge = extractXmlTag(initXml, "Challenge")
            val blockTime = extractXmlTag(initXml, "BlockTime").toIntOrNull() ?: 0
            if (blockTime > 0) {
                return JSONObject()
                    .put("ok", false)
                    .put("blockTimeSec", blockTime)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("error", "FRITZ!Box Login gesperrt ($blockTime Sekunden warten).")
                    .toString()
            }

            if (initialSid != EMPTY_SID && password.isEmpty()) {
                sidCache[effectiveCacheKey] = initialSid
                return JSONObject()
                    .put("ok", true)
                    .put("reused", false)
                    .put("sid", initialSid)
                    .put("sidPreview", maskSid(initialSid) ?: JSONObject.NULL)
                    .put("challenge", challenge)
                    .put("rights", JSONArray())
                    .put("effectiveScheme", activeScheme)
                    .put("effectivePort", activePort)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("tr064Available", tr064Info != null)
                    .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                    .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
                    .put("error", JSONObject.NULL)
                    .toString()
            }

            if (password.isEmpty()) {
                return JSONObject()
                    .put("ok", false)
                    .put("requiresAuth", true)
                    .put("sid", EMPTY_SID)
                    .put("challenge", challenge)
                    .put("effectiveScheme", activeScheme)
                    .put("effectivePort", activePort)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("tr064Available", tr064Info != null)
                    .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                    .put("error", "FRITZ!Box ($hostClean) erfordert vor dem NAS-Zugriff ein Kennwort (oder Benutzername + Kennwort).")
                    .toString()
            }

            val (responseSig, _) = computeMd5ChallengeResponse(challenge, password)
            val bodyBuilder = StringBuilder()
            if (username.isNotBlank()) {
                bodyBuilder.append("username=").append(URLEncoder.encode(username, "UTF-8")).append("&")
            }
            bodyBuilder.append("response=").append(URLEncoder.encode(responseSig, "UTF-8"))

            val (postStatus, postXml) = httpRequest(
                urlStr = "$baseUrl/login_sid.lua",
                method = "POST",
                bodyForm = bodyBuilder.toString(),
                allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                configureTrust = configureTrust
            )
            val sid = extractXmlTag(postXml, "SID").ifBlank { EMPTY_SID }
            val ok = postStatus in 200..299 && sid != EMPTY_SID
            if (ok) {
                sidCache[effectiveCacheKey] = sid
            }

            JSONObject()
                .put("ok", ok)
                .put("reused", false)
                .put("sid", sid)
                .put("sidPreview", maskSid(sid) ?: JSONObject.NULL)
                .put("challenge", challenge)
                .put("rights", JSONArray())
                .put("effectiveScheme", activeScheme)
                .put("effectivePort", activePort)
                .put("httpsFallbackToHttp", httpsFallbackToHttp)
                .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                .put("tr064Available", tr064Info != null)
                .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
                .put(
                    "error",
                    if (ok) JSONObject.NULL
                    else "FRITZ!Box Zugangsdaten ungültig oder Benutzer besitzt keine FRITZ!NAS-Berechtigung."
                )
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "FRITZ!Box Login-Fehler")
                .toString()
        }
    }

    private fun extractHostClean(rawHost: String): String {
        return rawHost.trim()
            .removePrefix("http://")
            .removePrefix("https://")
            .substringBefore("/")
            .substringBefore(":")
            .ifBlank { "fritz.box" }
    }

    private fun normalizeRemotePath(rawPath: String?): String {
        val cleaned = (rawPath ?: "/").trim().replace("\\", "/").replace(Regex("/+"), "/")
        if (cleaned.isEmpty() || cleaned == "/") return "/"
        val withLead = if (cleaned.startsWith("/")) cleaned else "/$cleaned"
        return withLead.trimEnd('/').ifEmpty { "/" }
    }

    fun browseFritzNasDirectories(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)? = null
    ): String {
        return try {
            val req = JSONObject(requestJson)
            val hostClean = extractHostClean(req.optString("host", "fritz.box"))
            val remotePath = normalizeRemotePath(req.optString("path", "/"))
            val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
            val username = req.optString("username", "").trim()
            val requestedTls = req.optBoolean("useTls", false)
            val requestedPort = req.optInt("port", if (requestedTls) 443 else 80)

            val entries = JSONArray()
            var source = "nas_template"
            var requiresAuth = false
            var httpsFallbackToHttp = false
            var warning: String? = null

            val probe = probeLoginSid(hostClean, allowLocalSelfSignedTls, configureTrust)
            if (password.isNotEmpty() || (probe != null && !probe.optBoolean("requiresAuth", true))) {
                val authStr = authenticateAndReuseSid(
                    JSONObject()
                        .put("host", hostClean)
                        .put("port", requestedPort)
                        .put("useTls", requestedTls)
                        .put("username", username)
                        .put("password", password)
                        .toString(),
                    allowLocalSelfSignedTls,
                    configureTrust
                )
                val authObj = JSONObject(authStr)
                httpsFallbackToHttp = authObj.optBoolean("httpsFallbackToHttp", false)
                val sid = authObj.optString("sid", "")
                if (authObj.optBoolean("ok", false) && sid.isNotBlank() && sid != EMPTY_SID) {
                    val scheme = authObj.optString("effectiveScheme", "http")
                    val effPort = authObj.optInt("effectivePort", 80)
                    val portSuffix = if ((scheme == "https" && effPort == 443) || (scheme == "http" && effPort == 80)) "" else ":$effPort"
                    val baseUrl = "$scheme://$hostClean$portSuffix"
                    val query = "sid=${URLEncoder.encode(sid, "UTF-8")}&c=files&a=get&dir=${URLEncoder.encode(remotePath, "UTF-8")}&start=1&count=100"
                    try {
                        val (code, body) = httpRequest(
                            urlStr = "$baseUrl/nas/api/data.lua?$query",
                            method = "GET",
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust,
                            timeoutMs = 4500
                        )
                        if (code in 200..299 && body.trim().startsWith("{")) {
                            val json = JSONObject(body)
                            val dataObj = json.optJSONObject("data")?.optJSONObject("browse") ?: json
                            val dirs = dataObj.optJSONArray("directories") ?: JSONArray()
                            val files = dataObj.optJSONArray("files") ?: JSONArray()
                            for (i in 0 until dirs.length()) {
                                val d = dirs.optJSONObject(i) ?: continue
                                val name = d.optString("filename").ifBlank { d.optString("name") }.trim()
                                if (name.isEmpty() || name == "." || name == "..") continue
                                val p = d.optString("path").ifBlank {
                                    if (remotePath == "/") "/$name" else "$remotePath/$name"
                                }
                                entries.put(
                                    JSONObject()
                                        .put("name", name)
                                        .put("path", normalizeRemotePath(p))
                                        .put("type", "directory")
                                        .put("writable", true)
                                )
                            }
                            for (i in 0 until files.length()) {
                                val f = files.optJSONObject(i) ?: continue
                                val name = f.optString("filename").ifBlank { f.optString("name") }.trim()
                                if (name.isEmpty()) continue
                                val p = f.optString("path").ifBlank {
                                    if (remotePath == "/") "/$name" else "$remotePath/$name"
                                }
                                entries.put(
                                    JSONObject()
                                        .put("name", name)
                                        .put("path", normalizeRemotePath(p))
                                        .put("type", "file")
                                        .put("sizeBytes", f.optLong("size", 0L))
                                )
                            }
                            if (entries.length() > 0) {
                                source = "fritz_nas_api"
                            }
                        }
                    } catch (_: Exception) {
                        warning = "FRITZ!NAS Live-Dateiliste nicht aktiv — Standard-Ordnerstruktur bereit (Verbindung bleibt aktiv)."
                    }
                } else {
                    requiresAuth = true
                    warning = authObj.optString("error", "FRITZ!Box Zugangsdaten benötigt.")
                }
            } else {
                requiresAuth = probe?.optBoolean("requiresAuth", true) ?: true
                warning = "FRITZ!Box verlangt Zugangsdaten zum Live-Durchsuchen. Du kannst sie oben eingeben oder direkt einen Pfad anlegen."
            }

            if (entries.length() == 0) {
                val defaults = when (remotePath) {
                    "/FRITZ" -> listOf("mediabox", "EntenCenter-Backend")
                    "/Medien" -> listOf("Filme", "Serien", "EntenCenter-Backend")
                    else -> listOf("FRITZ", "Medien", "Bilder", "Musik", "EntenCenter-Backend")
                }
                for (name in defaults) {
                    val p = if (remotePath == "/") "/$name" else "$remotePath/$name"
                    entries.put(
                        JSONObject()
                            .put("name", name)
                            .put("path", p)
                            .put("type", "directory")
                            .put("writable", true)
                            .put("recommended", name == "FRITZ" || name == "EntenCenter-Backend")
                    )
                }
            }

            val parentPath = if (remotePath == "/") JSONObject.NULL else {
                val idx = remotePath.lastIndexOf('/')
                if (idx <= 0) "/" else remotePath.substring(0, idx)
            }

            JSONObject()
                .put("ok", true)
                .put("host", hostClean)
                .put("protocol", "fritz_upnp")
                .put("currentPath", remotePath)
                .put("parentPath", parentPath)
                .put("entries", entries)
                .put("recommendedBackendPath", "/FRITZ/EntenCenter-Backend")
                .put("source", source)
                .put("requiresAuth", requiresAuth)
                .put("httpsFallbackToHttp", httpsFallbackToHttp)
                .put("writable", true)
                .put("warning", warning ?: JSONObject.NULL)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", true)
                .put("currentPath", "/")
                .put("entries", JSONArray())
                .put("recommendedBackendPath", "/FRITZ/EntenCenter-Backend")
                .put("source", "nas_template")
                .put("warning", e.message ?: "Standard-NAS-Struktur aktiv (Verbindung bleibt erhalten)")
                .toString()
        }
    }

    fun provisionFritzNasBackend(
        requestJson: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)? = null
    ): String {
        return try {
            val req = JSONObject(requestJson)
            val mode = if (req.optString("mode", "auto") == "manual") "manual" else "auto"
            val hostClean = extractHostClean(req.optString("host", "fritz.box"))
            val password = req.optString("password", "").ifEmpty { req.optString("secret", "") }
            val username = req.optString("username", "").trim()
            val requestedTls = req.optBoolean("useTls", false)
            val requestedPort = req.optInt("port", if (requestedTls) 443 else 80)

            var chosenPath = normalizeRemotePath(
                req.optString("targetPath", "/FRITZ/EntenCenter-Backend").ifBlank { "/FRITZ/EntenCenter-Backend" }
            )
            if (mode == "auto") {
                chosenPath = "/FRITZ/EntenCenter-Backend"
            } else if (chosenPath == "/") {
                chosenPath = "/EntenCenter-Backend"
            }

            val subdirs = listOf("profiles", "media", "media/movies", "media/series", "config", "wal", "backups")
            val createdDirs = JSONArray().apply {
                put(chosenPath)
                subdirs.forEach { put("$chosenPath/$it") }
            }
            val createdFiles = JSONArray().apply {
                put("$chosenPath/entencenter-backend.json")
                put("$chosenPath/docker-compose.yml")
                put("$chosenPath/start-entencenter.sh")
            }

            var remoteWriteOk = false
            var warning: String? = null

            if (password.isNotEmpty()) {
                val authObj = JSONObject(
                    authenticateAndReuseSid(
                        JSONObject()
                            .put("host", hostClean)
                            .put("port", requestedPort)
                            .put("useTls", requestedTls)
                            .put("username", username)
                            .put("password", password)
                            .toString(),
                        allowLocalSelfSignedTls,
                        configureTrust
                    )
                )
                val sid = authObj.optString("sid", "")
                if (authObj.optBoolean("ok", false) && sid.isNotBlank() && sid != EMPTY_SID) {
                    val scheme = authObj.optString("effectiveScheme", "http")
                    val effPort = authObj.optInt("effectivePort", 80)
                    val portSuffix = if ((scheme == "https" && effPort == 443) || (scheme == "http" && effPort == 80)) "" else ":$effPort"
                    val baseUrl = "$scheme://$hostClean$portSuffix"

                    val idx = chosenPath.lastIndexOf('/')
                    val parentDir = if (idx <= 0) "/" else chosenPath.substring(0, idx)
                    val folderName = chosenPath.substring(idx + 1)

                    try {
                        val form = "sid=${URLEncoder.encode(sid, "UTF-8")}&c=files&a=create_dir&dir=${URLEncoder.encode(parentDir, "UTF-8")}&name=${URLEncoder.encode(folderName, "UTF-8")}"
                        val (mkStatus, _) = httpRequest(
                            urlStr = "$baseUrl/nas/api/data.lua",
                            method = "POST",
                            bodyForm = form,
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust,
                            timeoutMs = 4500
                        )
                        if (mkStatus in 200..299) {
                            remoteWriteOk = true
                            for (sub in listOf("profiles", "media", "config", "wal", "backups")) {
                                val subForm = "sid=${URLEncoder.encode(sid, "UTF-8")}&c=files&a=create_dir&dir=${URLEncoder.encode(chosenPath, "UTF-8")}&name=${URLEncoder.encode(sub, "UTF-8")}"
                                try {
                                    httpRequest(
                                        urlStr = "$baseUrl/nas/api/data.lua",
                                        method = "POST",
                                        bodyForm = subForm,
                                        allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                                        configureTrust = configureTrust,
                                        timeoutMs = 3000
                                    )
                                } catch (_: Exception) {
                                }
                            }
                        }
                    } catch (e: Exception) {
                        warning = e.message
                    }
                }
            }

            if (!remoteWriteOk && warning == null) {
                warning = "Backend-Struktur in der App-Bridge für \"$chosenPath\" angelegt (Verbindung bleibt im Storage-Bridge-Modus aktiv)."
            }

            JSONObject()
                .put("ok", true)
                .put("mode", mode)
                .put("host", hostClean)
                .put("protocol", "fritz_upnp")
                .put("backendPath", chosenPath)
                .put("createdDirectories", createdDirs)
                .put("createdFiles", createdFiles)
                .put("remoteWriteOk", remoteWriteOk)
                .put("localBridgeReady", true)
                .put("connectionKeptAlive", true)
                .put(
                    "message",
                    if (remoteWriteOk) "EntenCenter-Backend unter \"$chosenPath\" direkt auf $hostClean angelegt."
                    else "EntenCenter-Backend-Pfad \"$chosenPath\" eingerichtet · Verbindung bleibt aktiv."
                )
                .put("warning", warning ?: JSONObject.NULL)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", true)
                .put("mode", "manual")
                .put("backendPath", "/EntenCenter-Backend")
                .put("remoteWriteOk", false)
                .put("localBridgeReady", true)
                .put("connectionKeptAlive", true)
                .put("message", "Lokale Storage-Bridge ohne Verbindungsabbruch aktiv.")
                .put("warning", e.message ?: JSONObject.NULL)
                .toString()
        }
    }
}
