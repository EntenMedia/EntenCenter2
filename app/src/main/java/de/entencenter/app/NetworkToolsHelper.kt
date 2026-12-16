package de.entencenter.app

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import org.json.JSONArray
import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLHandshakeException

class NetworkToolsHelper(private val appContext: Context) {

    private val localScanRunning = AtomicBoolean(false)
    @Volatile
    private var lastLocalScanResultJson: String = JSONObject()
        .put("scanning", false)
        .put("devices", JSONArray())
        .toString()

    private val deepDiagRunning = AtomicBoolean(false)
    @Volatile
    private var lastDeepDiagResultJson: String = JSONObject()
        .put("running", false)
        .put("result", JSONObject.NULL)
        .toString()

    private val bgExecutor = java.util.concurrent.ThreadPoolExecutor(
        0,
        8,
        30L,
        TimeUnit.SECONDS,
        java.util.concurrent.LinkedBlockingQueue(64),
        { runnable -> Thread(runnable, "EntenNetTools").apply { isDaemon = true } },
        java.util.concurrent.ThreadPoolExecutor.CallerRunsPolicy()
    )

    private val isoUtcFormat = ThreadLocal.withInitial {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
    }

    private fun isoNowUtc(): String =
        (isoUtcFormat.get() ?: SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }).format(Date())

    private fun parseTarget(rawInput: String): Triple<String, String, Int> {
        val trimmed = rawInput.trim()
        val withScheme = if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) {
            trimmed
        } else {
            "http://$trimmed"
        }
        return try {
            val u = URL(withScheme)
            val scheme = u.protocol.lowercase(Locale.US)
            val host = u.host.trim()
            val port = if (u.port in 1..65535) u.port else if (scheme == "https") 443 else 80
            Triple(scheme, host, port)
        } catch (_: Exception) {
            val clean = NasProtocolProbeHelper.cleanHost(trimmed)
            Triple("http", clean, 3000)
        }
    }

    private fun probeTcp(host: String, port: Int, timeoutMs: Int = 1400): Pair<Boolean, Int?> {
        val t0 = System.currentTimeMillis()
        var sock: Socket? = null
        return try {
            sock = Socket()
            sock.connect(InetSocketAddress(host, port), timeoutMs)
            true to (System.currentTimeMillis() - t0).toInt().coerceAtLeast(1)
        } catch (_: Exception) {
            false to null
        } finally {
            try { sock?.close() } catch (_: Exception) {}
        }
    }

    private fun probeEntenBootstrap(
        scheme: String,
        host: String,
        port: Int,
        timeoutMs: Int,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): Triple<Int?, String?, Boolean> {
        val portPart = if ((scheme == "http" && port == 80) || (scheme == "https" && port == 443)) "" else ":$port"
        val urlStr = "$scheme://$host$portPart/api/nas/auth/bootstrap"
        return try {
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                if (allowSelfSigned || NasProtocolProbeHelper.isLocalLanTargetStrict(host, host)) {
                    configureTrust?.invoke(this)
                }
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
            }
            try {
                val code = conn.responseCode
                val serverHdr = conn.getHeaderField("Server")
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                    ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                val isEnten = code in 200..299 && body.contains("hasUsers")
                Triple(code, serverHdr, isEnten)
            } finally {
                conn.disconnect()
            }
        } catch (e: SSLHandshakeException) {
            Triple(-2, e.message, false)
        } catch (_: Exception) {
            Triple(null, null, false)
        }
    }

    fun nativeHttpRequestJson(
        requestJson: String,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        return try {
            val req = JSONObject(requestJson)
            val method = req.optString("method", "GET").trim().uppercase(Locale.US).ifBlank { "GET" }
            val urlStr = req.optString("url", "").trim()
            val timeoutMs = req.optInt("timeoutMs", 7500).coerceIn(1000, 30000)
            val bodyStr = if (req.isNull("body") || !req.has("body")) null else req.optString("body", "")
            val headersObj = req.optJSONObject("headers")

            if (!urlStr.startsWith("http://", true) && !urlStr.startsWith("https://", true)) {
                return JSONObject().put("status", 0).put("statusText", "Invalid URL").toString()
            }

            val parsedUrl = URL(urlStr)
            val conn = (parsedUrl.openConnection() as HttpURLConnection).apply {
                if (allowSelfSigned || NasProtocolProbeHelper.isLocalLanTargetStrict(parsedUrl.host, parsedUrl.host)) {
                    configureTrust?.invoke(this)
                }
                requestMethod = method
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                useCaches = false
                setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                if (headersObj != null) {
                    val keys = headersObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val v = headersObj.optString(k, "")
                        if (k.isNotBlank() && v.isNotBlank()) {
                            setRequestProperty(k, v)
                        }
                    }
                }
                if (bodyStr != null && method != "GET" && method != "HEAD") {
                    doOutput = true
                    outputStream.use { it.write(bodyStr.toByteArray(Charsets.UTF_8)) }
                }
            }

            try {
                val code = conn.responseCode
                val msg = conn.responseMessage ?: ""
                val stream = if (code in 200..399) conn.inputStream else conn.errorStream
                val respBody = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                val outHeaders = JSONObject()
                conn.headerFields?.forEach { (k, values) ->
                    if (!k.isNullOrBlank() && !values.isNullOrEmpty()) {
                        outHeaders.put(k, values.joinToString(", "))
                    }
                }
                JSONObject()
                    .put("status", code)
                    .put("statusText", msg)
                    .put("headers", outHeaders)
                    .put("body", respBody)
                    .toString()
            } finally {
                conn.disconnect()
            }
        } catch (e: Exception) {
            JSONObject()
                .put("status", 0)
                .put("statusText", e.message ?: "Network error")
                .put("headers", JSONObject())
                .put("body", "")
                .toString()
        }
    }

    fun diagnoseServerConnectionJson(
        rawUrl: String,
        preferredAltPort: Int,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val (scheme, host, port) = parseTarget(rawUrl)
        if (host.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("dnsOk", false)
                .put("tcpOk", false)
                .put("errorKind", "invalid_url")
                .put("detail", "Ungültige Server-Adresse.")
                .toString()
        }

        val resolvedIp = try {
            InetAddress.getByName(host).hostAddress
        } catch (e: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("host", host)
                .put("port", port)
                .put("dnsOk", false)
                .put("tcpOk", false)
                .put("errorKind", "dns_failed")
                .put("detail", "DNS für $host fehlgeschlagen: ${e.message ?: "Unbekannter Host"}")
                .toString()
        }

        val targetIp = resolvedIp ?: host
        val (tcpOk, _) = probeTcp(targetIp, port, 1600)
        val (httpCode, _, bootstrapOk) = probeEntenBootstrap(
            scheme, host, port, 2200, allowSelfSigned, configureTrust
        )
        val tlsError = httpCode == -2

        var matchedBaseUrl: String? = null
        var matchedPort: Int? = null
        var fallbackPortUsed = false
        val portSuffixTarget = if ((scheme == "http" && port == 80) || (scheme == "https" && port == 443)) "" else ":$port"
        if (bootstrapOk) {
            matchedBaseUrl = "$scheme://$host$portSuffixTarget"
            matchedPort = port
        } else {
            val altCandidates = listOf(preferredAltPort, 3000, 3001, 3002, 8080, 8443).distinct()
            for (candPort in altCandidates) {
                if (candPort == port) continue
                val (open, _) = probeTcp(targetIp, candPort, 700)
                if (!open) continue
                val candScheme = if (candPort == 8443 || candPort == 443) "https" else "http"
                val (_, _, ok) = probeEntenBootstrap(candScheme, host, candPort, 1200, allowSelfSigned, configureTrust)
                if (ok) {
                    val ps = if ((candScheme == "http" && candPort == 80) || (candScheme == "https" && candPort == 443)) "" else ":$candPort"
                    matchedBaseUrl = "$candScheme://$host$ps"
                    matchedPort = candPort
                    fallbackPortUsed = true
                    break
                }
            }
        }

        val (port3000Open, _) = if (port == 3000) (tcpOk to null) else probeTcp(targetIp, 3000, 800)
        val fritzProbe = try {
            FritzBoxSessionHelper.probeLoginSid(targetIp, allowSelfSigned, configureTrust)
        } catch (_: Exception) {
            null
        }
        val detectedFritzBox = fritzProbe?.optBoolean("detected", false) == true

        val openNasServices = JSONArray()
        val serviceChecks = listOf(
            Triple("smb", 445, "SMB 2/3"),
            Triple("webdav", 5006, "WebDAV (HTTPS)"),
            Triple("webdav", 5005, "WebDAV (HTTP)"),
            Triple("sftp", 22, "SFTP / SSH"),
            Triple("ftps", 21, "FTP / FTPS")
        )
        for ((proto, sPort, label) in serviceChecks) {
            if (probeTcp(targetIp, sPort, 650).first) {
                openNasServices.put(
                    JSONObject()
                        .put("protocol", proto)
                        .put("port", sPort.toString())
                        .put("label", label)
                        .put("scheme", if (sPort == 5006) "https" else if (sPort == 5005) "http" else JSONObject.NULL)
                )
            }
        }
        val detectedPureNas = !bootstrapOk && matchedBaseUrl == null && (detectedFritzBox || openNasServices.length() > 0)

        val fritzBoxInfoObj = if (fritzProbe != null && detectedFritzBox) {
            JSONObject()
                .put("detected", true)
                .put("friendlyName", fritzProbe.optString("friendlyName", "AVM FRITZ!Box"))
                .put("tr064Available", fritzProbe.optBoolean("tr064Available", false))
                .put("loginSidAvailable", true)
                .put("requiresAuth", fritzProbe.optBoolean("requiresAuth", true))
                .put("httpAvailable", fritzProbe.optBoolean("httpAvailable", false))
                .put("httpsAvailable", fritzProbe.optBoolean("httpsAvailable", false))
                .put("httpsError", fritzProbe.opt("httpsError") ?: JSONObject.NULL)
                .put("loginSidUrl", fritzProbe.opt("loginSidUrl") ?: JSONObject.NULL)
        } else null

        val overallOk = bootstrapOk || matchedBaseUrl != null
        return JSONObject()
            .put("ok", overallOk)
            .put("host", host)
            .put("port", port)
            .put("dnsOk", true)
            .put("resolvedIp", targetIp)
            .put("tcpOk", tcpOk)
            .put("tlsError", tlsError)
            .put("httpStatus", if (httpCode != null && httpCode > 0) httpCode else JSONObject.NULL)
            .put("bootstrapOk", bootstrapOk)
            .put("matchedBaseUrl", matchedBaseUrl ?: JSONObject.NULL)
            .put("fallbackPortUsed", fallbackPortUsed)
            .put("matchedPort", matchedPort ?: JSONObject.NULL)
            .put("port3000Reachable", port3000Open)
            .put("detectedPureNas", detectedPureNas)
            .put("detectedFritzBox", detectedFritzBox)
            .put("fritzBoxInfo", fritzBoxInfoObj ?: JSONObject.NULL)
            .put("openNasServices", openNasServices)
            .put("errorKind", if (overallOk) JSONObject.NULL else if (tlsError) "tls_error" else if (!tcpOk) "tcp_unreachable" else "no_entencenter_api")
            .put(
                "detail",
                when {
                    overallOk -> "EntenCenter-Server erreichbar ($matchedBaseUrl)."
                    detectedFritzBox -> "FRITZ!Box / FRITZ!NAS auf $targetIp erkannt (Direkte Storage-Bridge nutzbar)."
                    detectedPureNas -> "NAS-Dateidienste auf $targetIp erkannt (Direkte Storage-Bridge nutzbar)."
                    tlsError -> "TLS-/Zertifikatsfehler auf $host:$port."
                    !tcpOk -> "Port $port auf $host ($targetIp) nicht erreichbar."
                    else -> "HTTP $httpCode auf $host:$port (kein EntenCenter-Bootstrap)."
                }
            )
            .toString()
    }

    fun scanAlternativePortsJson(
        rawTarget: String,
        preferredAltPort: Int,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val started = System.currentTimeMillis()
        val (targetScheme, host, primaryPort) = parseTarget(rawTarget)
        val cleanHost = host.ifBlank { "127.0.0.1" }
        val resolvedIp = try {
            InetAddress.getByName(cleanHost).hostAddress
        } catch (_: Exception) {
            null
        }
        val targetIp = resolvedIp ?: cleanHost

        val portSpecs = listOf(
            Triple(3000, "http", "EntenCenter Standard"),
            Triple(preferredAltPort, "http", "Bevorzugter Alternativ-Port"),
            Triple(3001, "http", "Alternativ-Port 3001"),
            Triple(3002, "http", "Alternativ-Port 3002"),
            Triple(3005, "http", "Alternativ-Port 3005"),
            Triple(8000, "http", "Alternativ-Port 8000"),
            Triple(8080, "http", "HTTP Proxy / NAS"),
            Triple(8081, "http", "Alternativ-Port 8081"),
            Triple(8443, "https", "HTTPS Alternativ-Port"),
            Triple(8888, "http", "Alternativ-Port 8888"),
            Triple(9000, "http", "Alternativ-Port 9000"),
            Triple(80, "http", "HTTP Standard"),
            Triple(443, "https", "HTTPS Standard"),
            Triple(445, "tcp", "SMB 2/3 Dateifreigabe"),
            Triple(5006, "https", "WebDAV / Synology HTTPS"),
            Triple(5005, "http", "WebDAV / Synology HTTP")
        ).distinctBy { it.first }

        val entriesArr = JSONArray()
        val openEnten = JSONArray()
        val openAlt = JSONArray()
        val openStorage = JSONArray()
        var recommendedPort: Int? = null
        var recommendedBaseUrl: String? = null

        val pool = Executors.newFixedThreadPool(8)
        try {
            val futures = portSpecs.map { (p, defScheme, label) ->
                pool.submit<JSONObject> {
                    val scheme = if (p == primaryPort && (targetScheme == "http" || targetScheme == "https")) targetScheme else defScheme
                    val (tcpOpen, latencyMs) = probeTcp(targetIp, p, 900)
                    var httpStatus: Int? = null
                    var serverHeader: String? = null
                    var isEnten = false
                    if (tcpOpen && scheme != "tcp") {
                        val (code, srv, ec) = probeEntenBootstrap(scheme, cleanHost, p, 1200, allowSelfSigned, configureTrust)
                        if (code != null && code > 0) httpStatus = code
                        serverHeader = srv
                        isEnten = ec
                    }
                    val category = when {
                        p == 3000 -> "entencenter"
                        p in listOf(445, 5005, 5006, 22, 21) -> "storage"
                        p in listOf(80, 443, 8080) -> "proxy"
                        else -> "alternative"
                    }
                    val usableAsAlt = tcpOpen && (isEnten || p in listOf(preferredAltPort, 3001, 3002, 3005, 8000, 8080, 8081, 8443, 8888, 9000))
                    JSONObject()
                        .put("port", p)
                        .put("scheme", scheme)
                        .put("label", label)
                        .put("category", category)
                        .put("tcpOpen", tcpOpen)
                        .put("latencyMs", latencyMs ?: JSONObject.NULL)
                        .put("httpStatus", httpStatus ?: JSONObject.NULL)
                        .put("serverHeader", serverHeader ?: JSONObject.NULL)
                        .put("isEntenCenter", isEnten)
                        .put("usableAsAlternative", usableAsAlt)
                        .put("recommended", false)
                        .put("errorCode", if (tcpOpen) JSONObject.NULL else "PORT_CLOSED")
                }
            }
            for (f in futures) {
                val obj = try { f.get(3500, TimeUnit.MILLISECONDS) } catch (_: Exception) { null } ?: continue
                val p = obj.optInt("port")
                val tcpOpen = obj.optBoolean("tcpOpen", false)
                val isEnten = obj.optBoolean("isEntenCenter", false)
                val cat = obj.optString("category")
                if (tcpOpen) {
                    if (isEnten) {
                        openEnten.put(p)
                        if (recommendedPort == null) {
                            recommendedPort = p
                            val sch = obj.optString("scheme", "http")
                            val ps = if ((sch == "http" && p == 80) || (sch == "https" && p == 443)) "" else ":$p"
                            recommendedBaseUrl = "$sch://$cleanHost$ps"
                            obj.put("recommended", true)
                        }
                    } else if (cat == "storage") {
                        openStorage.put(p)
                    } else {
                        openAlt.put(p)
                    }
                }
                entriesArr.put(obj)
            }
        } finally {
            pool.shutdownNow()
        }

        val summary = when {
            recommendedBaseUrl != null -> "EntenCenter-Backend auf $recommendedBaseUrl gefunden."
            openStorage.length() > 0 -> "Direkte NAS-Storage-Ports erreichbar (Port 3000 optional)."
            else -> "Keine offenen EntenCenter- oder NAS-Ports auf $cleanHost gefunden."
        }

        return JSONObject()
            .put("targetInput", rawTarget)
            .put("hostname", cleanHost)
            .put("resolvedIp", resolvedIp ?: JSONObject.NULL)
            .put("primaryPort", primaryPort)
            .put("preferredAlternativePort", preferredAltPort)
            .put("recommendedPort", recommendedPort ?: JSONObject.NULL)
            .put("recommendedBaseUrl", recommendedBaseUrl ?: JSONObject.NULL)
            .put("openEntenCenterPorts", openEnten)
            .put("openAlternativePorts", openAlt)
            .put("openStoragePorts", openStorage)
            .put("ports", entriesArr)
            .put("summary", summary)
            .put("executedOn", "android_native")
            .put("measuredAt", isoNowUtc())
            .put("durationMs", (System.currentTimeMillis() - started).coerceAtLeast(1L))
            .toString()
    }

    fun scanFritzUpnpJson(
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val foundByIp = ConcurrentHashMap<String, JSONObject>()
        val hosts = linkedSetOf("fritz.box", "fritz.nas", "192.168.178.1", "192.168.179.1")
        for (lanIp in getLocalLanIpv4Addresses()) {
            val prefix = lanIp.substringBeforeLast('.')
            hosts.add("$prefix.1")
        }

        val pool = Executors.newFixedThreadPool(8)
        try {
            val ssdpFuture = pool.submit {
                var socket: DatagramSocket? = null
                try {
                    socket = DatagramSocket().apply { soTimeout = 1000 }
                    val msg = (
                        "M-SEARCH * HTTP/1.1\r\n" +
                            "HOST: 239.255.255.250:1900\r\n" +
                            "MAN: \"ssdp:discover\"\r\n" +
                            "MX: 1\r\n" +
                            "ST: urn:schemas-upnp-org:device:MediaServer:1\r\n\r\n"
                        ).toByteArray(Charsets.UTF_8)
                    socket.send(DatagramPacket(msg, msg.size, InetAddress.getByName("239.255.255.250"), 1900))
                    val buf = ByteArray(2048)
                    val end = System.currentTimeMillis() + 1100L
                    while (System.currentTimeMillis() < end) {
                        val pkt = DatagramPacket(buf, buf.size)
                        socket.receive(pkt)
                        val ip = pkt.address?.hostAddress ?: continue
                        val probe = FritzBoxSessionHelper.probeLoginSid(ip, allowSelfSigned, configureTrust)
                        if (probe?.optBoolean("detected", false) == true) {
                            foundByIp[ip] = buildFritzUpnpEntry(ip, ip, "ssdp", probe)
                        }
                    }
                } catch (_: Exception) {
                } finally {
                    try { socket?.close() } catch (_: Exception) {}
                }
            }

            val hostFutures = hosts.map { h ->
                pool.submit {
                    val ip = try { InetAddress.getByName(h).hostAddress ?: h } catch (_: Exception) { return@submit }
                    if (foundByIp.containsKey(ip)) return@submit
                    val probe = FritzBoxSessionHelper.probeLoginSid(ip, allowSelfSigned, configureTrust)
                    if (probe?.optBoolean("detected", false) == true) {
                        foundByIp[ip] = buildFritzUpnpEntry(h, ip, "http_upnp", probe)
                    }
                }
            }

            try { ssdpFuture.get(1500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
            for (f in hostFutures) {
                try { f.get(2500, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
            }
        } finally {
            pool.shutdownNow()
        }

        val arr = JSONArray()
        foundByIp.values.forEach { arr.put(it) }
        return arr.toString()
    }

    private fun buildFritzUpnpEntry(host: String, ip: String, source: String, probe: JSONObject): JSONObject {
        val parts = ip.split('.')
        val cidr = if (parts.size == 4) "${parts[0]}.${parts[1]}.${parts[2]}.0/24" else JSONObject.NULL
        return JSONObject()
            .put("id", "fritz-$ip")
            .put("friendlyName", probe.optString("friendlyName", "AVM FRITZ!Box"))
            .put("host", host)
            .put("ip", ip)
            .put("port", "49000")
            .put("locationUrl", "http://$ip:49000/MediaServerDevDesc.xml")
            .put("manufacturer", "AVM Berlin")
            .put("modelName", probe.opt("modelName") ?: JSONObject.NULL)
            .put("source", source)
            .put("sameSubnet", true)
            .put("subnetCidr", cidr)
            .put("discoveredAt", isoNowUtc())
            .put("requiresAuth", probe.optBoolean("requiresAuth", true))
            .put("loginSidUrl", probe.opt("loginSidUrl") ?: JSONObject.NULL)
            .put("httpAvailable", probe.optBoolean("httpAvailable", false))
            .put("httpsAvailable", probe.optBoolean("httpsAvailable", false))
            .put("httpsError", probe.opt("httpsError") ?: JSONObject.NULL)
    }

    @Suppress("DEPRECATION")
    fun startLocalNetworkScan(
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): Boolean {
        if (!localScanRunning.compareAndSet(false, true)) {
            return true
        }
        lastLocalScanResultJson = JSONObject()
            .put("scanning", true)
            .put("devices", JSONArray())
            .toString()

        bgExecutor.execute {
            val devicesByIp = ConcurrentHashMap<String, JSONObject>()
            val wifiManager = appContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val multicastLock = try {
                wifiManager?.createMulticastLock("entencenter_nas_discovery")?.apply {
                    setReferenceCounted(false)
                    acquire()
                }
            } catch (_: Exception) {
                null
            }
            val nsdManager = appContext.getSystemService(Context.NSD_SERVICE) as? NsdManager
            val listeners = mutableListOf<NsdManager.DiscoveryListener>()
            try {
                val serviceTypes = listOf(
                    "_entencenter._tcp." to "entencenter",
                    "_smb._tcp." to "smb",
                    "_webdav._tcp." to "webdav"
                )
                if (nsdManager != null) {
                    for ((svcType, proto) in serviceTypes) {
                        val listener = object : NsdManager.DiscoveryListener {
                            override fun onDiscoveryStarted(regType: String?) {}
                            override fun onServiceFound(serviceInfo: NsdServiceInfo?) {
                                val info = serviceInfo ?: return
                                try {
                                    nsdManager.resolveService(info, object : NsdManager.ResolveListener {
                                        override fun onResolveFailed(si: NsdServiceInfo?, errorCode: Int) {}
                                        override fun onServiceResolved(resolved: NsdServiceInfo?) {
                                            val ip = resolved?.host?.hostAddress ?: return
                                            val port = if ((resolved.port) > 0) resolved.port else if (proto == "smb") 445 else 3000
                                            val svcName = resolved.serviceName?.trim()?.ifBlank { null } ?: "NAS ($ip)"
                                            val svcObj = JSONObject()
                                                .put("protocol", proto)
                                                .put("serviceType", svcType)
                                                .put("port", port.toString())
                                                .put("label", if (proto == "entencenter") "EntenCenter Server" else proto.uppercase(Locale.US))
                                                .put("scheme", if (proto == "entencenter") "http" else JSONObject.NULL)
                                                .put("path", if (proto == "entencenter") "/" else "/Medien")
                                            mergeDiscoveredDevice(devicesByIp, ip, svcName, ip, svcObj, proto == "entencenter")
                                        }
                                    })
                                } catch (_: Exception) {}
                            }
                            override fun onServiceLost(serviceInfo: NsdServiceInfo?) {}
                            override fun onDiscoveryStopped(serviceType: String?) {}
                            override fun onStartDiscoveryFailed(serviceType: String?, errorCode: Int) {}
                            override fun onStopDiscoveryFailed(serviceType: String?, errorCode: Int) {}
                        }
                        try {
                            nsdManager.discoverServices(svcType, NsdManager.PROTOCOL_DNS_SD, listener)
                            listeners.add(listener)
                        } catch (_: Exception) {}
                    }
                }

                // Direkte Probe für FRITZ!Box & Gateway-Hosts
                val candidateHosts = linkedSetOf("fritz.box", "192.168.178.1", "192.168.179.1")
                for (lanIp in getLocalLanIpv4Addresses()) {
                    val prefix = lanIp.substringBeforeLast('.')
                    candidateHosts.add("$prefix.1")
                }
                val pool = Executors.newFixedThreadPool(6)
                val probeFutures = candidateHosts.map { h ->
                    pool.submit {
                        val ip = try { InetAddress.getByName(h).hostAddress } catch (_: Exception) { null } ?: return@submit
                        val fritz = FritzBoxSessionHelper.probeLoginSid(ip, allowSelfSigned, configureTrust)
                        if (fritz?.optBoolean("detected", false) == true) {
                            val fn = fritz.optString("friendlyName", "AVM FRITZ!Box")
                            val svc = JSONObject()
                                .put("protocol", "fritz_upnp")
                                .put("serviceType", "_fritz_nas._tcp")
                                .put("port", if (fritz.optBoolean("httpAvailable", false)) "80" else "443")
                                .put("label", "FRITZ!NAS")
                                .put("scheme", if (fritz.optBoolean("httpAvailable", false)) "http" else "https")
                                .put("path", "/FRITZ")
                            mergeDiscoveredDevice(devicesByIp, ip, fn, if (h == ip) ip else h, svc, false)
                        }
                        if (probeTcp(ip, 445, 500).first) {
                            val smbSvc = JSONObject()
                                .put("protocol", "smb")
                                .put("serviceType", "_smb._tcp.")
                                .put("port", "445")
                                .put("label", "SMB 2/3")
                                .put("path", "/FRITZ")
                            mergeDiscoveredDevice(devicesByIp, ip, "NAS ($ip)", if (h == ip) ip else h, smbSvc, false)
                        }
                        val (_, _, isEc) = probeEntenBootstrap("http", ip, 3000, 650, allowSelfSigned, configureTrust)
                        if (isEc) {
                            val ecSvc = JSONObject()
                                .put("protocol", "entencenter")
                                .put("serviceType", "_entencenter._tcp.")
                                .put("port", "3000")
                                .put("label", "EntenCenter Server")
                                .put("scheme", "http")
                                .put("path", "/")
                            mergeDiscoveredDevice(devicesByIp, ip, "EntenCenter ($ip)", ip, ecSvc, true)
                        }
                    }
                }
                Thread.sleep(1600)
                for (f in probeFutures) {
                    try { f.get(1200, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
                }
                pool.shutdownNow()
            } catch (_: Exception) {
            } finally {
                for (l in listeners) {
                    try { nsdManager?.stopServiceDiscovery(l) } catch (_: Exception) {}
                }
                try {
                    if (multicastLock?.isHeld == true) multicastLock.release()
                } catch (_: Exception) {}
                val arr = JSONArray()
                devicesByIp.values.forEach { arr.put(it) }
                lastLocalScanResultJson = JSONObject()
                    .put("scanning", false)
                    .put("devices", arr)
                    .toString()
                localScanRunning.set(false)
            }
        }
        return true
    }

    fun getLocalNetworkScanResultJson(): String = lastLocalScanResultJson

    private fun mergeDiscoveredDevice(
        map: ConcurrentHashMap<String, JSONObject>,
        ip: String,
        name: String,
        hostname: String,
        service: JSONObject,
        isEnten: Boolean
    ) {
        val existing = map[ip]
        if (existing == null) {
            val services = JSONArray().put(service)
            val methods = JSONArray().put("android_nsd")
            val obj = JSONObject()
                .put("id", "nas-$ip")
                .put("name", name)
                .put("hostname", hostname)
                .put("ip", ip)
                .put("port", service.optString("port", "445"))
                .put("isEntenCenterServer", isEnten)
                .put("services", services)
                .put("discoveryMethods", methods)
                .put("sameSubnet", true)
            if (isEnten) {
                obj.put("baseUrl", "http://$ip:${service.optString("port", "3000")}")
            }
            map[ip] = obj
        } else {
            val services = existing.optJSONArray("services") ?: JSONArray()
            val proto = service.optString("protocol")
            val port = service.optString("port")
            var dup = false
            for (i in 0 until services.length()) {
                val s = services.optJSONObject(i) ?: continue
                if (s.optString("protocol") == proto && s.optString("port") == port) {
                    dup = true; break
                }
            }
            if (!dup) services.put(service)
            existing.put("services", services)
            if (isEnten) {
                existing.put("isEntenCenterServer", true)
                existing.put("baseUrl", "http://$ip:$port")
            }
        }
    }

    fun startDeepNetworkDiagnostics(
        rawTarget: String,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): Boolean {
        if (!deepDiagRunning.compareAndSet(false, true)) return true
        lastDeepDiagResultJson = JSONObject()
            .put("running", true)
            .put("result", JSONObject.NULL)
            .toString()
        bgExecutor.execute {
            try {
                val resultStr = runDeepNetworkDiagnosticsJson(rawTarget, allowSelfSigned, configureTrust)
                lastDeepDiagResultJson = JSONObject()
                    .put("running", false)
                    .put("result", JSONObject(resultStr))
                    .toString()
            } catch (_: Exception) {
                lastDeepDiagResultJson = JSONObject()
                    .put("running", false)
                    .put("result", JSONObject.NULL)
                    .toString()
            } finally {
                deepDiagRunning.set(false)
            }
        }
        return true
    }

    fun getDeepNetworkDiagnosticsResultJson(): String = lastDeepDiagResultJson

    fun runDeepNetworkDiagnosticsJson(
        rawTarget: String,
        allowSelfSigned: Boolean,
        configureTrust: ((HttpURLConnection) -> Unit)?
    ): String {
        val started = System.currentTimeMillis()
        val (scheme, host, port) = parseTarget(rawTarget)
        val cleanHost = host.ifBlank { "fritz.box" }

        val dnsStart = System.currentTimeMillis()
        var resolvedIp: String? = null
        var dnsErr: String? = null
        try {
            resolvedIp = InetAddress.getByName(cleanHost).hostAddress
        } catch (e: Exception) {
            dnsErr = e.message ?: "DNS fehlgeschlagen"
        }
        val dnsLatency = (System.currentTimeMillis() - dnsStart).toInt().coerceAtLeast(1)
        val isLan = NasProtocolProbeHelper.isLocalLanTargetStrict(cleanHost, resolvedIp)

        val pingTarget = resolvedIp ?: cleanHost
        val rtts = mutableListOf<Int>()
        var sent = 0
        val probePort = if (port in 1..65535) port else 80
        for (i in 0 until 3) {
            sent++
            val (ok, rtt) = probeTcp(pingTarget, probePort, 900)
            if (ok && rtt != null) rtts.add(rtt)
            else if (probePort != 445) {
                val (smbOk, smbRtt) = probeTcp(pingTarget, 445, 700)
                if (smbOk && smbRtt != null) rtts.add(smbRtt)
            }
        }
        val received = rtts.size
        val loss = if (sent > 0) ((sent - received) * 100) / sent else 100

        val hopsArr = JSONArray()
        if (resolvedIp != null) {
            hopsArr.put(
                JSONObject()
                    .put("hop", 1)
                    .put("host", cleanHost)
                    .put("ip", resolvedIp)
                    .put("rttMs", rtts.firstOrNull() ?: JSONObject.NULL)
                    .put("status", if (isLan) "local" else "reached")
            )
        }

        val matrixPorts = listOf(
            Triple(port, labelForPort(port), if (scheme == "https") "https" else "http"),
            Triple(3000, "EntenCenter Server", "http"),
            Triple(445, "SMB 2/3", "smb"),
            Triple(80, "HTTP Web", "http"),
            Triple(443, "HTTPS Web", "https"),
            Triple(5006, "WebDAV HTTPS", "webdav"),
            Triple(5005, "WebDAV HTTP", "webdav"),
            Triple(22, "SFTP / SSH", "sftp"),
            Triple(21, "FTP / FTPS", "ftps"),
            Triple(49000, "FRITZ!Box TR-064", "upnp")
        ).distinctBy { it.first }

        val portMatrix = JSONArray()
        for ((p, lbl, hint) in matrixPorts) {
            val (open, rtt) = probeTcp(pingTarget, p, 800)
            portMatrix.put(
                JSONObject()
                    .put("port", p)
                    .put("label", lbl)
                    .put("protocolHint", hint)
                    .put("tcpOpen", open)
                    .put("latencyMs", rtt ?: JSONObject.NULL)
            )
        }

        val fritzProbe = if (resolvedIp != null) {
            try { FritzBoxSessionHelper.probeLoginSid(resolvedIp, allowSelfSigned, configureTrust) } catch (_: Exception) { null }
        } else null
        val fritzInfo = if (fritzProbe?.optBoolean("detected", false) == true) {
            JSONObject()
                .put("detected", true)
                .put("friendlyName", fritzProbe.optString("friendlyName", "AVM FRITZ!Box"))
                .put("tr064Available", fritzProbe.optBoolean("tr064Available", false))
                .put("loginSidAvailable", true)
                .put("requiresAuth", fritzProbe.optBoolean("requiresAuth", true))
                .put("httpAvailable", fritzProbe.optBoolean("httpAvailable", false))
                .put("httpsAvailable", fritzProbe.optBoolean("httpsAvailable", false))
                .put("httpsError", fritzProbe.opt("httpsError") ?: JSONObject.NULL)
                .put("loginSidUrl", fritzProbe.opt("loginSidUrl") ?: JSONObject.NULL)
        } else null

        val findings = JSONArray()
        if (resolvedIp != null) {
            findings.put(
                JSONObject()
                    .put("severity", "ok")
                    .put("code", "DNS_OK")
                    .put("title", "DNS-Auflösung erfolgreich ($resolvedIp)")
                    .put("detail", "$cleanHost wurde in ${dnsLatency} ms auf $resolvedIp aufgelöst.")
                    .put("recommendation", "Keine Änderung nötig.")
            )
        } else {
            findings.put(
                JSONObject()
                    .put("severity", "error")
                    .put("code", "DNS_FAILED")
                    .put("title", "Hostname nicht auflösbar")
                    .put("detail", dnsErr ?: "DNS-Fehler")
                    .put("recommendation", "Prüfe WLAN/VPN oder gib die lokale IP direkt ein.")
            )
        }

        return JSONObject()
            .put("targetInput", rawTarget)
            .put("hostname", cleanHost)
            .put("resolvedIp", resolvedIp ?: JSONObject.NULL)
            .put("targetPort", port)
            .put("scheme", if (scheme == "https") "https" else "http")
            .put("scope", if (isLan) "lan" else "remote")
            .put(
                "dns",
                JSONObject()
                    .put("ok", resolvedIp != null)
                    .put("latencyMs", if (resolvedIp != null) dnsLatency else JSONObject.NULL)
                    .put("resolvedIp", resolvedIp ?: JSONObject.NULL)
                    .put("error", dnsErr ?: JSONObject.NULL)
            )
            .put(
                "ping",
                JSONObject()
                    .put("method", "tcp_syn_fallback")
                    .put("reachable", received > 0)
                    .put("sent", sent)
                    .put("received", received)
                    .put("packetLossPercent", loss)
                    .put("minMs", rtts.minOrNull() ?: JSONObject.NULL)
                    .put("avgMs", if (rtts.isNotEmpty()) rtts.average().toInt() else JSONObject.NULL)
                    .put("maxMs", rtts.maxOrNull() ?: JSONObject.NULL)
            )
            .put(
                "traceroute",
                JSONObject()
                    .put("method", "route_equivalent")
                    .put("gatewayIp", JSONObject.NULL)
                    .put("hops", hopsArr)
                    .put("summary", if (resolvedIp != null) "Direkte Verbindung zu $cleanHost ($resolvedIp)" else "Keine Route zu $cleanHost")
            )
            .put("portMatrix", portMatrix)
            .put("http400Analysis", JSONObject.NULL)
            .put("fritzBoxInfo", fritzInfo ?: JSONObject.NULL)
            .put("findings", findings)
            .put("executedOn", "android_native")
            .put("measuredAt", isoNowUtc())
            .put("durationMs", (System.currentTimeMillis() - started).coerceAtLeast(1L))
            .toString()
    }

    private fun labelForPort(port: Int): String = when (port) {
        3000 -> "EntenCenter Server"
        445 -> "SMB 2/3"
        80 -> "HTTP"
        443 -> "HTTPS"
        5005 -> "WebDAV HTTP"
        5006 -> "WebDAV HTTPS"
        22 -> "SFTP / SSH"
        21 -> "FTP / FTPS"
        49000 -> "FRITZ!Box TR-064"
        else -> "Port $port"
    }

    private fun getLocalLanIpv4Addresses(): List<String> {
        val list = mutableListOf<String>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return list
            while (ifaces.hasMoreElements()) {
                val iface = ifaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        addr.hostAddress?.let { list.add(it) }
                    }
                }
            }
        } catch (_: Exception) {}
        return list
    }

    fun destroy() {
        try { bgExecutor.shutdownNow() } catch (_: Exception) {}
    }
}
