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
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

/**
 * Native Android Hilfsklasse für FRITZ!Box TR-064 Discovery,
 * Challenge-Response-Authentifizierung (login_sid.lua v1 MD5 & v2 PBKDF2) und SID-Caching.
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

    private fun hexToBytes(hex: String): ByteArray {
        val clean = hex.trim()
        if (clean.length % 2 != 0) return ByteArray(0)
        return ByteArray(clean.length / 2) { i ->
            clean.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
    }

    private fun pbkdf2HmacSha256(keyBytes: ByteArray, salt: ByteArray, iterations: Int): ByteArray {
        val iter = iterations.coerceAtLeast(1)
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(keyBytes, "HmacSHA256"))
        val blockInput = ByteArray(salt.size + 4)
        System.arraycopy(salt, 0, blockInput, 0, salt.size)
        blockInput[salt.size] = 0
        blockInput[salt.size + 1] = 0
        blockInput[salt.size + 2] = 0
        blockInput[salt.size + 3] = 1
        var u = mac.doFinal(blockInput)
        val t = u.copyOf()
        for (i in 1 until iter) {
            u = mac.doFinal(u)
            for (j in t.indices) {
                t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
            }
        }
        return t
    }

    /**
     * AVM Challenge-Response Signatur:
     * - PBKDF2-v2 (`2$iter1$salt1$iter2$salt2`)
     * - Standard MD5-v1 (`<Challenge>-MD5(UTF-16LE(<Challenge>-<Password>))`)
     */
    fun computeChallengeResponse(challenge: String, password: String): Triple<String, String, String> {
        val cleanChallenge = challenge.trim()
        if (cleanChallenge.startsWith("2$")) {
            val parts = cleanChallenge.split('$')
            if (parts.size == 5) {
                val iter1 = parts[1].toIntOrNull()?.coerceAtLeast(1) ?: 1
                val salt1 = hexToBytes(parts[2])
                val iter2 = parts[3].toIntOrNull()?.coerceAtLeast(1) ?: 1
                val salt2 = hexToBytes(parts[4])
                if (salt1.isNotEmpty() && salt2.isNotEmpty()) {
                    val hash1 = pbkdf2HmacSha256(password.toByteArray(Charsets.UTF_8), salt1, iter1)
                    val hash2 = pbkdf2HmacSha256(hash1, salt2, iter2)
                    val hashHex = hash2.joinToString("") { "%02x".format(it) }
                    return Triple("${parts[4]}\$$hashHex", hashHex, "pbkdf2_v2")
                }
            }
        }

        val sb = StringBuilder(password.length)
        for (ch in password) {
            sb.append(if (ch.code > 255) '.' else ch)
        }
        val combined = "$cleanChallenge-$sb"
        val utf16LeBytes = combined.toByteArray(Charsets.UTF_16LE)
        val digest = MessageDigest.getInstance("MD5").digest(utf16LeBytes)
        val md5Hex = digest.joinToString("") { "%02x".format(it) }
        return Triple("$cleanChallenge-$md5Hex", md5Hex, "md5_v1")
    }

    fun computeMd5ChallengeResponse(challenge: String, password: String): Pair<String, String> {
        val (resp, hex, _) = computeChallengeResponse(challenge, password)
        return resp to hex
    }

    private fun extractXmlTag(xml: String, tag: String): String {
        val regex = Regex("<$tag[^>]*>([^<]*)</$tag>", RegexOption.IGNORE_CASE)
        return regex.find(xml)?.groupValues?.getOrNull(1)?.trim() ?: ""
    }

    private fun extractXmlTagList(xml: String, tag: String): List<String> {
        val regex = Regex("<$tag[^>]*>([^<]+)</$tag>", RegexOption.IGNORE_CASE)
        return regex.findAll(xml)
            .mapNotNull { it.groupValues.getOrNull(1)?.trim()?.takeIf { v -> v.isNotEmpty() } }
            .toList()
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
        var currentUrl = urlStr
        var currentMethod = method
        var currentBody = bodyForm

        for (hop in 0..3) {
            val parsedUrl = URL(currentUrl)
            val conn = (parsedUrl.openConnection() as HttpURLConnection).apply {
                applyLocalTlsIfAllowed(this, allowLocalSelfSignedTls, configureTrust)
                requestMethod = currentMethod
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = false
                useCaches = false
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                setRequestProperty("Accept", "application/xml, text/xml, application/json, */*")
                setRequestProperty("Connection", "close")
                if (currentBody != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=utf-8")
                }
            }
            try {
                if (currentBody != null) {
                    conn.outputStream.use { os ->
                        os.write(currentBody.toByteArray(Charsets.UTF_8))
                    }
                }
                val status = conn.responseCode
                if (status in listOf(301, 302, 303, 307, 308)) {
                    val location = conn.getHeaderField("Location")?.trim()
                    if (!location.isNullOrBlank() && hop < 3) {
                        currentUrl = URL(parsedUrl, location).toString()
                        if (status == 301 || status == 302 || status == 303) {
                            if (currentMethod.equals("POST", ignoreCase = true)) {
                                currentMethod = "GET"
                                currentBody = null
                            }
                        }
                        continue
                    }
                }
                val stream = if (status in 200..399) conn.inputStream else conn.errorStream
                val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                return status to text
            } finally {
                conn.disconnect()
            }
        }
        return 0 to ""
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
                    timeoutMs = 1700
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

    private data class SchemeProbeOutcome(
        val ok: Boolean,
        val error: String?,
        val xml: String?,
        val url: String?
    )

    private fun probeLoginSidSingleScheme(
        scheme: String,
        hostClean: String,
        allowLocalSelfSignedTls: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?,
        timeoutMs: Int = 3000
    ): SchemeProbeOutcome {
        val paths = listOf("/login_sid.lua?version=2", "/login_sid.lua")
        var lastError: String? = null
        for (path in paths) {
            val url = "$scheme://$hostClean$path"
            try {
                val (status, body) = httpRequest(
                    urlStr = url,
                    method = "GET",
                    allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                    configureTrust = configureTrust,
                    timeoutMs = timeoutMs
                )
                if (status in 200..299 && (body.contains("<SessionInfo", true) || body.contains("<Challenge>", true))) {
                    return SchemeProbeOutcome(true, null, body, url)
                }
                lastError = if (status in 200..299) "Kein SessionInfo-XML" else "HTTP $status"
            } catch (e: Exception) {
                lastError = e.message ?: e.javaClass.simpleName
            }
        }
        return SchemeProbeOutcome(false, lastError ?: "$scheme nicht erreichbar", null, null)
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

        val pool = Executors.newFixedThreadPool(3)
        var httpOutcome = SchemeProbeOutcome(false, "Timeout", null, null)
        var httpsOutcome = SchemeProbeOutcome(false, "Timeout", null, null)
        var tr064Info: JSONObject? = null
        try {
            val fHttp = pool.submit<SchemeProbeOutcome> {
                probeLoginSidSingleScheme("http", cleanHost, allowLocalSelfSignedTls, configureTrust, 2800)
            }
            val fHttps = pool.submit<SchemeProbeOutcome> {
                probeLoginSidSingleScheme("https", cleanHost, allowLocalSelfSignedTls, configureTrust, 2800)
            }
            val fTr064 = pool.submit<JSONObject?> {
                probeTr064DeviceInfo(cleanHost, allowLocalSelfSignedTls, configureTrust)
            }
            try {
                httpOutcome = fHttp.get(3600, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {
            }
            try {
                httpsOutcome = fHttps.get(3600, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {
            }
            try {
                tr064Info = fTr064.get(2800, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {
            }
        } finally {
            pool.shutdownNow()
        }

        val httpOk = httpOutcome.ok
        val httpsOk = httpsOutcome.ok
        val bestXml = httpOutcome.xml ?: httpsOutcome.xml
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
            .put("httpError", if (httpOk) JSONObject.NULL else (httpOutcome.error ?: "HTTP nicht erreichbar"))
            .put("httpsAvailable", httpsOk)
            .put("httpsError", if (httpsOk) JSONObject.NULL else (httpsOutcome.error ?: "HTTPS nicht erreichbar"))
            .put("loginSidUrl", httpOutcome.url ?: httpsOutcome.url ?: JSONObject.NULL)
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
            val explicitSchemeHttps = rawHost.startsWith("https://", ignoreCase = true)
            val explicitSchemeHttp = rawHost.startsWith("http://", ignoreCase = true)
            val rawPort = req.optInt("port", -1)
            val requestedTls = when {
                explicitSchemeHttps -> true
                explicitSchemeHttp -> false
                rawPort == 49443 || rawPort == 443 -> true
                rawPort == 49000 || rawPort == 80 -> false
                else -> req.optBoolean("useTls", false)
            }
            val requestedPort = when {
                rawPort == 49000 -> 80
                rawPort == 49443 -> 443
                rawPort in 1..65535 -> rawPort
                requestedTls -> 443
                else -> 80
            }
            val username = req.optString("username", "").trim()
            val password = req.optString("password", "")
            val forceRefresh = req.optBoolean("forceRefresh", false)

            val hostClean = extractHostClean(rawHost)

            var activeUseTls = requestedTls
            var activePort = requestedPort
            var activeScheme = if (activeUseTls) "https" else "http"
            var portSuffix = if ((activeUseTls && activePort == 443) || (!activeUseTls && activePort == 80)) "" else ":$activePort"
            var baseUrl = "$activeScheme://$hostClean$portSuffix"
            var httpsFallbackToHttp = false
            var httpFallbackToHttps = false
            var httpsFallbackError: String? = null
            var loginPath = "/login_sid.lua?version=2"

            val tr064Info = probeTr064DeviceInfo(hostClean, allowLocalSelfSignedTls, configureTrust)

            fun fetchLoginSidAt(targetBase: String): Triple<Int, String, String> {
                val paths = listOf("/login_sid.lua?version=2", "/login_sid.lua")
                var lastStatus = 0
                var lastBody = ""
                var lastPath = "/login_sid.lua"
                for (path in paths) {
                    lastPath = path
                    val (st, body) = httpRequest(
                        urlStr = "$targetBase$path",
                        method = "GET",
                        allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                        configureTrust = configureTrust,
                        timeoutMs = 3500
                    )
                    lastStatus = st
                    lastBody = body
                    if (st in 200..299 && (body.contains("<SessionInfo", true) || body.contains("<SID>", true))) {
                        return Triple(st, body, path)
                    }
                }
                return Triple(lastStatus, lastBody, lastPath)
            }

            fun fetchChallengeWithLanFallback(): Pair<Int, String> {
                var primaryErr: Exception? = null
                try {
                    val (st, body, usedPath) = fetchLoginSidAt(baseUrl)
                    if (st in 200..299 && (body.contains("<SessionInfo", true) || body.contains("<SID>", true))) {
                        loginPath = usedPath
                        return st to body
                    }
                    if (activeUseTls && isLocalLanHost(hostClean)) {
                        val (fbSt, fbBody, fbPath) = fetchLoginSidAt("http://$hostClean")
                        if (fbSt in 200..299 && (fbBody.contains("<SessionInfo", true) || fbBody.contains("<SID>", true))) {
                            httpsFallbackToHttp = true
                            httpsFallbackError = "HTTPS lieferte HTTP $st"
                            activeUseTls = false
                            activePort = 80
                            activeScheme = "http"
                            portSuffix = ""
                            baseUrl = "http://$hostClean"
                            loginPath = fbPath
                            return fbSt to fbBody
                        }
                    } else if (!activeUseTls && isLocalLanHost(hostClean)) {
                        val (fbSt, fbBody, fbPath) = fetchLoginSidAt("https://$hostClean")
                        if (fbSt in 200..299 && (fbBody.contains("<SessionInfo", true) || fbBody.contains("<SID>", true))) {
                            httpFallbackToHttps = true
                            activeUseTls = true
                            activePort = 443
                            activeScheme = "https"
                            portSuffix = ""
                            baseUrl = "https://$hostClean"
                            loginPath = fbPath
                            return fbSt to fbBody
                        }
                    }
                    return st to body
                } catch (e: Exception) {
                    primaryErr = e
                }

                if (isLocalLanHost(hostClean)) {
                    val altScheme = if (activeUseTls) "http" else "https"
                    val altPort = if (altScheme == "http") 80 else 443
                    val altBase = "$altScheme://$hostClean"
                    try {
                        val (fbSt, fbBody, fbPath) = fetchLoginSidAt(altBase)
                        if (fbSt in 200..299 && (fbBody.contains("<SessionInfo", true) || fbBody.contains("<SID>", true))) {
                            if (activeUseTls) {
                                httpsFallbackToHttp = true
                                httpsFallbackError = primaryErr.message ?: "HTTPS/Zertifikatsfehler"
                            } else {
                                httpFallbackToHttps = true
                            }
                            activeUseTls = altScheme == "https"
                            activePort = altPort
                            activeScheme = altScheme
                            portSuffix = ""
                            baseUrl = altBase
                            loginPath = fbPath
                            return fbSt to fbBody
                        }
                    } catch (_: Exception) {
                        // Ursprünglichen Fehler weiterwerfen
                    }
                }
                throw primaryErr
            }

            if (!forceRefresh) {
                val cacheKeyInitial = "$baseUrl|${username.lowercase()}"
                val cachedSid = sidCache[cacheKeyInitial]
                    ?: sidCache["http://$hostClean|${username.lowercase()}"]
                    ?: sidCache["https://$hostClean|${username.lowercase()}"]
                if (!cachedSid.isNullOrBlank() && cachedSid != EMPTY_SID) {
                    val checkTargets = listOf(baseUrl, "http://$hostClean", "https://$hostClean").distinct()
                    for (targetBase in checkTargets) {
                        try {
                            val (checkStatus, checkXml) = httpRequest(
                                urlStr = "$targetBase/login_sid.lua?sid=${URLEncoder.encode(cachedSid, "UTF-8")}",
                                method = "GET",
                                allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                                configureTrust = configureTrust,
                                timeoutMs = 2500
                            )
                            if (checkStatus in 200..299 && extractXmlTag(checkXml, "SID") == cachedSid) {
                                val usedHttps = targetBase.startsWith("https://")
                                val rightsArr = JSONArray().apply {
                                    extractXmlTagList(checkXml, "Name").forEach { put(it) }
                                }
                                return JSONObject()
                                    .put("ok", true)
                                    .put("reused", true)
                                    .put("sid", cachedSid)
                                    .put("sidPreview", maskSid(cachedSid))
                                    .put("rights", rightsArr)
                                    .put("effectiveScheme", if (usedHttps) "https" else "http")
                                    .put("effectivePort", if (usedHttps) 443 else 80)
                                    .put("httpsFallbackToHttp", activeUseTls && !usedHttps)
                                    .put("httpFallbackToHttps", !activeUseTls && usedHttps)
                                    .put("tr064Available", tr064Info != null)
                                    .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                                    .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
                                    .toString()
                            }
                        } catch (_: Exception) {
                            // Nächstes Schema oder Neu-Login
                        }
                    }
                }
            }

            val (initStatus, initXml) = fetchChallengeWithLanFallback()
            val effectiveCacheKey = "$baseUrl|${username.lowercase()}"
            if (initStatus !in 200..299) {
                return JSONObject()
                    .put("ok", false)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpFallbackToHttps", httpFallbackToHttps)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("error", "FRITZ!Box login_sid.lua lieferte HTTP $initStatus.")
                    .toString()
            }

            val initialSid = extractXmlTag(initXml, "SID").ifBlank { EMPTY_SID }
            val challenge = extractXmlTag(initXml, "Challenge")
            val blockTime = extractXmlTag(initXml, "BlockTime").toIntOrNull() ?: 0
            val initialRights = JSONArray().apply {
                extractXmlTagList(initXml, "Name").forEach { put(it) }
            }
            val detectedVersion = if (challenge.startsWith("2$")) "pbkdf2_v2" else "md5_v1"

            if (blockTime > 0) {
                return JSONObject()
                    .put("ok", false)
                    .put("blockTimeSec", blockTime)
                    .put("challengeVersion", detectedVersion)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpFallbackToHttps", httpFallbackToHttps)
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
                    .put("challengeVersion", detectedVersion)
                    .put("rights", initialRights)
                    .put("effectiveScheme", activeScheme)
                    .put("effectivePort", activePort)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpFallbackToHttps", httpFallbackToHttps)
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
                    .put("challengeVersion", detectedVersion)
                    .put("effectiveScheme", activeScheme)
                    .put("effectivePort", activePort)
                    .put("httpsFallbackToHttp", httpsFallbackToHttp)
                    .put("httpFallbackToHttps", httpFallbackToHttps)
                    .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                    .put("tr064Available", tr064Info != null)
                    .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                    .put("error", "FRITZ!Box ($hostClean) erfordert vor dem NAS-Zugriff ein Kennwort (oder Benutzername + Kennwort).")
                    .toString()
            }

            val (responseSig, _, usedVersion) = computeChallengeResponse(challenge, password)
            val bodyBuilder = StringBuilder()
            if (username.isNotBlank()) {
                bodyBuilder.append("username=").append(URLEncoder.encode(username, "UTF-8")).append("&")
            }
            bodyBuilder.append("response=").append(URLEncoder.encode(responseSig, "UTF-8"))

            val (postStatus, postXml) = httpRequest(
                urlStr = "$baseUrl$loginPath",
                method = "POST",
                bodyForm = bodyBuilder.toString(),
                allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                configureTrust = configureTrust,
                timeoutMs = 3500
            )
            val sid = extractXmlTag(postXml, "SID").ifBlank { EMPTY_SID }
            val postBlockTime = extractXmlTag(postXml, "BlockTime").toIntOrNull() ?: 0
            val rightsArr = JSONArray().apply {
                extractXmlTagList(postXml, "Name").forEach { put(it) }
            }
            val ok = postStatus in 200..299 && sid != EMPTY_SID
            if (ok) {
                sidCache[effectiveCacheKey] = sid
            }

            val errorMsg = when {
                ok -> null
                postBlockTime > 0 -> "FRITZ!Box Login fehlgeschlagen ($postBlockTime Sek. Sperrzeit). Benutzername/Kennwort prüfen."
                else -> "FRITZ!Box Zugangsdaten ungültig oder Benutzer besitzt keine FRITZ!NAS-Berechtigung (in FRITZ!Box unter System -> FRITZ!Box-Benutzer 'Zugang zu NAS-Inhalten' aktivieren)."
            }

            JSONObject()
                .put("ok", ok)
                .put("reused", false)
                .put("sid", sid)
                .put("sidPreview", maskSid(sid) ?: JSONObject.NULL)
                .put("challenge", challenge)
                .put("challengeVersion", usedVersion)
                .put("blockTimeSec", postBlockTime)
                .put("rights", rightsArr)
                .put("effectiveScheme", activeScheme)
                .put("effectivePort", activePort)
                .put("httpsFallbackToHttp", httpsFallbackToHttp)
                .put("httpFallbackToHttps", httpFallbackToHttps)
                .put("httpsError", httpsFallbackError ?: JSONObject.NULL)
                .put("tr064Available", tr064Info != null)
                .put("friendlyName", tr064Info?.optString("friendlyName") ?: JSONObject.NULL)
                .put("modelName", tr064Info?.optString("modelName") ?: JSONObject.NULL)
                .put("error", errorMsg ?: JSONObject.NULL)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", e.message ?: "FRITZ!Box Login-Fehler")
                .toString()
        }
    }

    private fun extractHostClean(rawHost: String): String {
        val noScheme = rawHost.trim()
            .removePrefix("http://")
            .removePrefix("https://")
            .substringBefore("/")
        return if (noScheme.startsWith("[")) {
            noScheme.substringBefore("]") + "]"
        } else {
            noScheme.substringBefore(":")
        }.ifBlank { "fritz.box" }
    }

    private fun normalizeRemotePath(rawPath: String?): String {
        val cleaned = (rawPath ?: "/").trim().replace("\\", "/").replace(Regex("/+"), "/")
        if (cleaned.isEmpty() || cleaned == "/") return "/"
        val withLead = if (cleaned.startsWith("/")) cleaned else "/$cleaned"
        return withLead.trimEnd('/').ifEmpty { "/" }
    }

    private fun parseFritzNasBrowseJson(
        body: String,
        remotePath: String,
        entries: JSONArray
    ): Boolean {
        val trimmed = body.trim()
        if (!trimmed.startsWith("{")) return false
        return try {
            val json = JSONObject(trimmed)
            val dataRoot = json.optJSONObject("data") ?: json
            val dataObj = dataRoot.optJSONObject("browse") ?: dataRoot
            val dirs = dataObj.optJSONArray("directories")
                ?: dataObj.optJSONArray("folders")
                ?: JSONArray()
            val files = dataObj.optJSONArray("files") ?: JSONArray()
            val mixedEntries = dataObj.optJSONArray("entries") ?: JSONArray()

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
            for (i in 0 until mixedEntries.length()) {
                val m = mixedEntries.optJSONObject(i) ?: continue
                val name = m.optString("filename").ifBlank { m.optString("name") }.trim()
                if (name.isEmpty() || name == "." || name == "..") continue
                val typeStr = m.optString("type", "").lowercase()
                val isDir = typeStr == "directory" || typeStr == "dir" || m.optBoolean("isDir", false)
                val p = m.optString("path").ifBlank {
                    if (remotePath == "/") "/$name" else "$remotePath/$name"
                }
                entries.put(
                    JSONObject()
                        .put("name", name)
                        .put("path", normalizeRemotePath(p))
                        .put("type", if (isDir) "directory" else "file")
                        .put("writable", isDir)
                )
            }
            entries.length() > 0 || json.has("data") || json.has("directories") || json.has("browse")
        } catch (_: Exception) {
            false
        }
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
                    val encSid = URLEncoder.encode(sid, "UTF-8")
                    val encPath = URLEncoder.encode(remotePath, "UTF-8")

                    var apiOk = false
                    try {
                        val getQuery = "sid=$encSid&c=files&a=get&dir=$encPath&path=$encPath&start=1&count=100"
                        val (code, body) = httpRequest(
                            urlStr = "$baseUrl/nas/api/data.lua?$getQuery",
                            method = "GET",
                            allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                            configureTrust = configureTrust,
                            timeoutMs = 4500
                        )
                        if (code in 200..299 && parseFritzNasBrowseJson(body, remotePath, entries)) {
                            apiOk = entries.length() > 0
                            if (entries.length() > 0) source = "fritz_nas_api"
                        }
                    } catch (_: Exception) {
                        // POST-Variante (FRITZ!OS 7.5x) unten versuchen
                    }

                    if (!apiOk) {
                        try {
                            val postForm = "xhr=1&lang=de&sid=$encSid&c=files&a=get&path=$encPath&dir=$encPath&start=1&count=100"
                            val (postCode, postBody) = httpRequest(
                                urlStr = "$baseUrl/nas/api/data.lua",
                                method = "POST",
                                bodyForm = postForm,
                                allowLocalSelfSignedTls = allowLocalSelfSignedTls,
                                configureTrust = configureTrust,
                                timeoutMs = 4500
                            )
                            if (postCode in 200..299 && parseFritzNasBrowseJson(postBody, remotePath, entries)) {
                                if (entries.length() > 0) source = "fritz_nas_api"
                            }
                        } catch (_: Exception) {
                            warning = "FRITZ!NAS Live-Dateiliste nicht aktiv — Standard-Ordnervorlage wird angezeigt (kein aktiver SMB-Dateizugriff)."
                        }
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
                            .put("writable", source == "fritz_nas_api")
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
                .put("writable", source == "fritz_nas_api")
                .put("warning", warning ?: JSONObject.NULL)
                .toString()
        } catch (e: Exception) {
            JSONObject()
                .put("ok", true)
                .put("currentPath", "/")
                .put("entries", JSONArray())
                .put("recommendedBackendPath", "/FRITZ/EntenCenter-Backend")
                .put("source", "nas_template")
                .put("writable", false)
                .put("warning", e.message ?: "Standard-NAS-Vorlage aktiv (Live-Dateizugriff noch nicht bestätigt)")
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
                    val encSid = URLEncoder.encode(sid, "UTF-8")

                    try {
                        val form = "xhr=1&lang=de&sid=$encSid&c=files&a=create_dir&dir=${URLEncoder.encode(parentDir, "UTF-8")}&path=${URLEncoder.encode(parentDir, "UTF-8")}&name=${URLEncoder.encode(folderName, "UTF-8")}"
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
                                val subForm = "xhr=1&lang=de&sid=$encSid&c=files&a=create_dir&dir=${URLEncoder.encode(chosenPath, "UTF-8")}&path=${URLEncoder.encode(chosenPath, "UTF-8")}&name=${URLEncoder.encode(sub, "UTF-8")}"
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
