package de.entencenter.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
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
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLException

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var rootContainer: FrameLayout

    private val scanInProgress = AtomicBoolean(false)
    @Volatile
    private var lastScanResultJson: String = "{\"scanning\":false,\"devices\":[]}"
    private val scanExecutor = Executors.newSingleThreadExecutor()

    companion object {
        private const val PREFS_NAME = "entencenter_prefs"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_ONBOARDING_BUFFER = "onboarding_buffer_json"
        private const val LOCAL_APP_HOST = "app.entencenter.local"
        private const val LOCAL_APP_ENTRY = "https://$LOCAL_APP_HOST/index.html"
        private const val DEFAULT_SERVER_URL = ""
    }

    private inner class AndroidBridge {
        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun getPlatform(): String = "android"

        @JavascriptInterface
        fun getDefaultServerUrl(): String = DEFAULT_SERVER_URL

        @JavascriptInterface
        fun getSavedServerUrl(): String {
            return getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(KEY_SERVER_URL, "") ?: ""
        }

        @JavascriptInterface
        fun setSavedServerUrl(url: String?): Boolean {
            val clean = url?.trim()?.trimEnd('/') ?: ""
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .apply {
                    if (clean.isEmpty()) remove(KEY_SERVER_URL) else putString(KEY_SERVER_URL, clean)
                }
                .apply()
            return true
        }

        @JavascriptInterface
        fun getLocalOnboardingBuffer(): String {
            return getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(KEY_ONBOARDING_BUFFER, "") ?: ""
        }

        @JavascriptInterface
        fun setLocalOnboardingBuffer(jsonPayload: String?): Boolean {
            val clean = jsonPayload?.trim() ?: ""
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .apply {
                    if (clean.isEmpty()) remove(KEY_ONBOARDING_BUFFER) else putString(KEY_ONBOARDING_BUFFER, clean)
                }
                .apply()
            return true
        }

        @JavascriptInterface
        fun clearLocalOnboardingBuffer(): Boolean {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .remove(KEY_ONBOARDING_BUFFER)
                .apply()
            return true
        }

        @JavascriptInterface
        fun diagnoseServerConnection(rawUrl: String?): String {
            return performServerDiagnosis(rawUrl ?: "")
        }

        @JavascriptInterface
        fun startLocalNetworkScan(): Boolean {
            if (scanInProgress.compareAndSet(false, true)) {
                lastScanResultJson = JSONObject()
                    .put("scanning", true)
                    .put("devices", JSONArray())
                    .toString()
                scanExecutor.execute {
                    try {
                        val devices = performNativeNetworkDiscovery()
                        lastScanResultJson = JSONObject()
                            .put("scanning", false)
                            .put("devices", devices)
                            .toString()
                    } catch (_: Exception) {
                        lastScanResultJson = JSONObject()
                            .put("scanning", false)
                            .put("devices", JSONArray())
                            .toString()
                    } finally {
                        scanInProgress.set(false)
                    }
                }
            }
            return true
        }

        @JavascriptInterface
        fun getLocalNetworkScanResult(): String = lastScanResultJson
    }

    private fun performServerDiagnosis(rawUrl: String): String {
        val result = JSONObject()
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) {
            return result
                .put("ok", false)
                .put("errorKind", "empty_url")
                .put("detail", "Keine Server-Adresse angegeben.")
                .toString()
        }

        return try {
            val parsed = URL(trimmed)
            val host = parsed.host?.trim() ?: ""
            if (host.isBlank()) {
                return result
                    .put("ok", false)
                    .put("dnsOk", false)
                    .put("errorKind", "invalid_url")
                    .put("detail", "Ungültige Server-Adresse: Hostname fehlt.")
                    .toString()
            }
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

            result.put("dnsOk", true).put("resolvedIp", resolvedAddr.hostAddress ?: host)

            try {
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(resolvedAddr, port), 3500)
                }
                result.put("tcpOk", true)
            } catch (e: Exception) {
                return result
                    .put("ok", false)
                    .put("tcpOk", false)
                    .put("errorKind", "tcp_unreachable")
                    .put(
                        "detail",
                        "Port $port auf $host (${resolvedAddr.hostAddress}) ist nicht erreichbar (${e.message ?: "Timeout/Verbindung abgelehnt"})."
                    )
                    .toString()
            }

            val base = trimmed.trimEnd('/')
            val conn = (URL("$base/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 4000
                readTimeout = 4000
                instanceFollowRedirects = false
            }
            try {
                val code = conn.responseCode
                result.put("httpStatus", code)
                val body = try {
                    (if (code in 200..399) conn.inputStream else conn.errorStream)
                        ?.bufferedReader()
                        ?.use { it.readText() }
                        ?: ""
                } catch (_: Exception) {
                    ""
                }
                val isBootstrap = code in 200..299 &&
                    body.contains("\"hasUsers\"") &&
                    body.contains("\"allowedNasProtocols\"")
                result.put("bootstrapOk", isBootstrap)
                result.put("ok", isBootstrap)
                if (!isBootstrap) {
                    val kind = if (code in 300..399 || code == 401 || code == 403) "auth_redirect" else "not_entencenter"
                    result.put("errorKind", kind)
                    result.put(
                        "detail",
                        when (kind) {
                            "auth_redirect" -> "Der Server unter $base verlangt eine vorgeschaltete Proxy-Anmeldung (HTTP $code) und ist kein direkter EntenCenter-Endpunkt."
                            else -> "Port $port antwortet (HTTP $code), aber dort läuft kein EntenCenter-NAS-Backend."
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
                .put(
                    "detail",
                    "HTTPS-Zertifikat nicht vertrauenswürdig oder TLS-Fehler (${ssl.message ?: "SSL"}). Nutze ein gültiges Zertifikat, installiere das NAS-Zertifikat auf dem Tablet oder verbinde per http://."
                )
                .toString()
        } catch (e: Exception) {
            result
                .put("ok", false)
                .put("errorKind", "network_error")
                .put("detail", e.message ?: "Verbindung fehlgeschlagen.")
                .toString()
        }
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

    private fun getLocalLanIpv4Interfaces(): List<Pair<String, ByteArray>> {
        val list = mutableListOf<Pair<String, ByteArray>>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return list
            while (ifaces.hasMoreElements()) {
                val nif = ifaces.nextElement()
                if (!nif.isUp || nif.isLoopback) continue
                val addrs = nif.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        val ip = addr.hostAddress ?: continue
                        list.add(ip to addr.address)
                    }
                }
            }
        } catch (_: Exception) {
            // Ignorieren
        }
        return list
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

    private fun checkEntenCenterBootstrap(baseUrl: String): Boolean {
        return try {
            val conn = (URL("$baseUrl/api/nas/auth/bootstrap").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 450
                readTimeout = 450
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                conn.disconnect()
                return false
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            conn.disconnect()
            body.contains("\"hasUsers\"") && body.contains("\"allowedNasProtocols\"")
        } catch (_: Exception) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun performNativeNetworkDiscovery(): JSONArray {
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

            if (hostname.isNotBlank() && hostname != ip) {
                dev.put("hostname", hostname)
            }
            if (displayName.isNotBlank() && !displayName.startsWith("Heim-NAS (")) {
                dev.put("name", displayName)
            }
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
                if (existing.optString("protocol") == protocol && existing.optString("port") == port.toString()) {
                    return
                }
            }

            val svcObj = JSONObject()
                .put("protocol", protocol)
                .put("serviceType", serviceType)
                .put("port", port.toString())
                .put("label", label)
                .put("path", path)
            if (scheme != null) {
                svcObj.put("scheme", scheme)
            }
            services.put(svcObj)
        }

        val wifiManager = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val multicastLock = wifiManager?.createMulticastLock("entencenter_mdns_scan")?.apply {
            setReferenceCounted(false)
        }
        try {
            multicastLock?.acquire()
        } catch (_: Exception) {
            // MulticastLock optional
        }

        val nsdManager = getSystemService(Context.NSD_SERVICE) as? NsdManager
        val activeListeners = mutableListOf<NsdManager.DiscoveryListener>()
        val resolveQueue = ConcurrentLinkedQueue<NsdServiceInfo>()
        val resolveWorkerStop = AtomicBoolean(false)

        val resolveThread = Thread {
            while (!resolveWorkerStop.get() || resolveQueue.isNotEmpty()) {
                val pending = resolveQueue.poll()
                if (pending == null) {
                    try {
                        Thread.sleep(40)
                    } catch (_: InterruptedException) {
                        break
                    }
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
                                            val (protocol, label, path) = mapServiceProtocol(
                                                resolved.serviceType ?: "",
                                                port
                                            )
                                            val isEnten =
                                                protocol == "entencenter" ||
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

        // 1. NsdManager (Android Bonjour / mDNS)
        if (nsdManager != null) {
            val nsdTypes = listOf(
                "_entencenter._tcp.",
                "_smb._tcp.",
                "_nfs._tcp.",
                "_webdav._tcp.",
                "_webdavs._tcp.",
                "_sftp-ssh._tcp.",
                "_ftp._tcp.",
                "_http._tcp.",
                "_https._tcp."
            )
            for (svcType in nsdTypes) {
                val listener = object : NsdManager.DiscoveryListener {
                    override fun onDiscoveryStarted(regType: String?) {}
                    override fun onServiceFound(serviceInfo: NsdServiceInfo?) {
                        if (serviceInfo != null) {
                            resolveQueue.offer(serviceInfo)
                        }
                    }

                    override fun onServiceLost(serviceInfo: NsdServiceInfo?) {}
                    override fun onDiscoveryStopped(serviceType: String?) {}
                    override fun onStartDiscoveryFailed(serviceType: String?, errorCode: Int) {
                        try {
                            nsdManager.stopServiceDiscovery(this)
                        } catch (_: Exception) {
                        }
                    }

                    override fun onStopDiscoveryFailed(serviceType: String?, errorCode: Int) {
                        try {
                            nsdManager.stopServiceDiscovery(this)
                        } catch (_: Exception) {
                        }
                    }
                }
                try {
                    nsdManager.discoverServices(svcType, NsdManager.PROTOCOL_DNS_SD, listener)
                    activeListeners.add(listener)
                } catch (_: Exception) {
                    // Service type nicht unterstützt
                }
            }
        }

        // 2. Parallel SSDP UPnP/DLNA + lokaler Subnetz-Port-Probe
        val workerPool = Executors.newFixedThreadPool(24)
        val ssdpFuture = workerPool.submit {
            var socket: DatagramSocket? = null
            try {
                socket = DatagramSocket().apply { soTimeout = 1100 }
                val payload = (
                    "M-SEARCH * HTTP/1.1\r\n" +
                        "HOST: 239.255.255.250:1900\r\n" +
                        "MAN: \"ssdp:discover\"\r\n" +
                        "MX: 1\r\n" +
                        "ST: urn:schemas-upnp-org:device:MediaServer:1\r\n\r\n"
                    ).toByteArray(Charsets.UTF_8)
                val dest = InetAddress.getByName("239.255.255.250")
                socket.send(DatagramPacket(payload, payload.size, dest, 1900))
                val buf = ByteArray(2048)
                val deadline = System.currentTimeMillis() + 1200
                while (System.currentTimeMillis() < deadline) {
                    val pkt = DatagramPacket(buf, buf.size)
                    socket.receive(pkt)
                    val resp = String(pkt.data, 0, pkt.length, Charsets.UTF_8)
                    val location = Regex("^LOCATION:\\s*(.+)$", setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE))
                        .find(resp)?.groupValues?.getOrNull(1)?.trim() ?: continue
                    val remoteIp = pkt.address?.hostAddress ?: continue
                    val parsed = try {
                        URL(location)
                    } catch (_: Exception) {
                        null
                    }
                    val port = if ((parsed?.port ?: -1) > 0) parsed!!.port else 49000
                    val isFritz = resp.lowercase().contains("fritz") || resp.lowercase().contains("avm")
                    addServiceToDevice(
                        ip = remoteIp,
                        hostname = remoteIp,
                        displayName = if (isFritz) "FRITZ!Box UPnP/DLNA ($remoteIp)" else "DLNA/UPnP NAS ($remoteIp)",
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
                // SSDP beendet oder Timeout
            } finally {
                try {
                    socket?.close()
                } catch (_: Exception) {
                }
            }
        }

        val lanIfaces = getLocalLanIpv4Interfaces()
        val subnetTasks = mutableListOf<java.util.concurrent.Future<*>>()
        if (lanIfaces.isNotEmpty()) {
            val (localIp, addrBytes) = lanIfaces.first()
            val prefix = "${addrBytes[0].toInt() and 0xFF}.${addrBytes[1].toInt() and 0xFF}.${addrBytes[2].toInt() and 0xFF}"
            for (octet in 1..254) {
                val targetIp = "$prefix.$octet"
                if (targetIp == localIp) continue
                subnetTasks.add(
                    workerPool.submit {
                        if (isPortOpen(targetIp, 3000, 210) && checkEntenCenterBootstrap("http://$targetIp:3000")) {
                            addServiceToDevice(
                                ip = targetIp,
                                hostname = targetIp,
                                displayName = "EntenCenter Server ($targetIp)",
                                protocol = "entencenter",
                                serviceType = "_entencenter._tcp.",
                                port = 3000,
                                label = "EntenCenter Server",
                                method = "port_probe",
                                scheme = "http",
                                path = "/"
                            )
                        }
                        if (isPortOpen(targetIp, 445, 180)) {
                            addServiceToDevice(
                                ip = targetIp,
                                hostname = targetIp,
                                displayName = "Heim-NAS ($targetIp)",
                                protocol = "smb",
                                serviceType = "_smb._tcp.",
                                port = 445,
                                label = "SMB / CIFS",
                                method = "port_probe",
                                path = "/Medien"
                            )
                        }
                    }
                )
            }
        }

        try {
            Thread.sleep(2100)
        } catch (_: InterruptedException) {
            // Ignorieren
        }

        resolveWorkerStop.set(true)
        for (listener in activeListeners) {
            try {
                nsdManager?.stopServiceDiscovery(listener)
            } catch (_: Exception) {
            }
        }
        try {
            ssdpFuture.get(400, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {
        }
        for (task in subnetTasks) {
            try {
                task.get(200, TimeUnit.MILLISECONDS)
            } catch (_: Exception) {
            }
        }
        workerPool.shutdownNow()
        try {
            resolveThread.join(400)
        } catch (_: InterruptedException) {
        }
        try {
            if (multicastLock?.isHeld == true) {
                multicastLock.release()
            }
        } catch (_: Exception) {
        }

        val result = JSONArray()
        for (dev in byIp.values) {
            val services = dev.optJSONArray("services") ?: JSONArray()
            if (services.length() > 0) {
                result.put(dev)
            }
        }
        return result
    }

    private fun hasBundledWebAssets(): Boolean {
        return try {
            assets.list("www")?.contains("index.html") == true
        } catch (_: Exception) {
            false
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val assetsHandler = WebViewAssetLoader.AssetsPathHandler(this)
        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain(LOCAL_APP_HOST)
            .addPathHandler(
                "/",
                WebViewAssetLoader.PathHandler { path ->
                    val normalized = path.trimStart('/')
                    if (normalized.startsWith("api/") || normalized.startsWith("uploads/")) {
                        return@PathHandler null
                    }
                    val target = if (normalized.isEmpty()) "index.html" else normalized
                    assetsHandler.handle("www/$target") ?: assetsHandler.handle("www/index.html")
                }
            )
            .build()

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E14"))
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E14"))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
            }

            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            addJavascriptInterface(AndroidBridge(), "EntenCenterAndroid")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host == LOCAL_APP_HOST) {
                        return assetLoader.shouldInterceptRequest(uri)
                    }
                    return null
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean = false
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (customView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    customView = view
                    customViewCallback = callback
                    webView.visibility = View.GONE
                    rootContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }

                override fun onHideCustomView() {
                    hideCustomView()
                }
            }
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customView != null) {
                    hideCustomView()
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        val savedUrl = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .getString(KEY_SERVER_URL, null)
        val startUrl = when {
            hasBundledWebAssets() -> LOCAL_APP_ENTRY
            !savedUrl.isNullOrBlank() -> savedUrl
            else -> LOCAL_APP_ENTRY
        }
        webView.loadUrl(startUrl)
    }

    private fun hideCustomView() {
        val activeCustomView = customView ?: return
        rootContainer.removeView(activeCustomView)
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        webView.visibility = View.VISIBLE
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        scanExecutor.shutdownNow()
        webView.destroy()
        super.onDestroy()
    }
}
