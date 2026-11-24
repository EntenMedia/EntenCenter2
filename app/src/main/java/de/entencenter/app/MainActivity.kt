package de.entencenter.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.provider.DocumentsContract
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.Keep
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

class MainActivity : ComponentActivity() {

    companion object {
        private const val PREFS_NAME = "entencenter_prefs"
        private const val KEY_SAVED_SERVER_URL = "saved_server_url"
        private const val KEY_PREFERRED_ALT_PORT = "preferred_alt_port"
        private const val KEY_ONBOARDING_BUFFER = "onboarding_buffer_v1"
        private const val KEY_SHARED_CERT_PEM = "shared_nas_cert_pem"
        private const val KEY_ALLOW_LOCAL_SELF_SIGNED_TLS = "allow_local_self_signed_tls"
        private const val KEY_STORAGE_CONSENT_GRANTED = "device_storage_consent_granted"
        private const val KEY_STORAGE_CONSENT_AT = "device_storage_consent_at"
        private const val KEY_STORAGE_MODE = "device_storage_mode"
        private const val KEY_STORAGE_TREE_URI = "device_storage_tree_uri"
        private const val KEY_STORAGE_FOLDER_LABEL = "device_storage_folder_label"
        private const val APP_HOST = "app.entencenter.local"
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var localProxyServer: LocalMediaProxyServer
    private lateinit var chromecastHelper: ChromecastBridgeHelper
    private lateinit var networkToolsHelper: NetworkToolsHelper

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermissionRequest: PermissionRequest? = null

    @Volatile
    private var lastInsetsJson: String = "{}"

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult
        if (result.resultCode == RESULT_OK) {
            val data = result.data
            val uris: Array<Uri>? = when {
                data?.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { idx -> clip.getItemAt(idx).uri }
                }
                data?.data != null -> arrayOf(data.data!!)
                else -> null
            }
            callback.onReceiveValue(uris)
        } else {
            callback.onReceiveValue(null)
        }
    }

    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (req != null) {
            if (granted) {
                req.grant(req.resources)
            } else {
                req.deny()
            }
        }
    }

    private val storagePermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val anyGranted = results.values.any { it } || hasNativeStoragePermissions()
        if (anyGranted) {
            prefs().edit()
                .putBoolean(KEY_STORAGE_CONSENT_GRANTED, true)
                .putString(KEY_STORAGE_CONSENT_AT, nowIsoUtc())
                .putString(KEY_STORAGE_MODE, "device_app_storage")
                .putString(KEY_STORAGE_FOLDER_LABEL, "Gerätespeicher (App-Speicher & Medien)")
                .apply()
            dispatchStorageConsentToWebView(
                message = "Gerätezugriff genehmigt.",
                denied = false,
                cancelled = false
            )
        } else {
            prefs().edit()
                .putBoolean(KEY_STORAGE_CONSENT_GRANTED, false)
                .apply()
            dispatchStorageConsentToWebView(
                message = "Gerätezugriff wurde im Systemdialog nicht genehmigt.",
                denied = true,
                cancelled = false
            )
        }
    }

    private val storageFolderLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree()
    ) { treeUri ->
        if (treeUri != null) {
            val rwFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            val tookRw = runCatching {
                contentResolver.takePersistableUriPermission(treeUri, rwFlags)
                true
            }.getOrDefault(false)
            if (!tookRw) {
                runCatching {
                    contentResolver.takePersistableUriPermission(
                        treeUri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                    )
                }
            }
            val folderName = resolveTreeFolderDisplayName(treeUri)
            val label = "Geräteordner: $folderName"
            prefs().edit()
                .putBoolean(KEY_STORAGE_CONSENT_GRANTED, true)
                .putString(KEY_STORAGE_CONSENT_AT, nowIsoUtc())
                .putString(KEY_STORAGE_MODE, "device_folder")
                .putString(KEY_STORAGE_TREE_URI, treeUri.toString())
                .putString(KEY_STORAGE_FOLDER_LABEL, label)
                .apply()
            dispatchStorageConsentToWebView(
                message = "Speicherort „$label“ freigegeben.",
                denied = false,
                cancelled = false
            )
        } else {
            dispatchStorageConsentToWebView(
                message = "Ordnerauswahl abgebrochen.",
                denied = false,
                cancelled = true
            )
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#030818")
        window.navigationBarColor = Color.parseColor("#030818")
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        localProxyServer = LocalMediaProxyServer().apply { ensureStarted() }
        chromecastHelper = ChromecastBridgeHelper(applicationContext)
        networkToolsHelper = NetworkToolsHelper(applicationContext)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#030818"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#030818"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            isFocusable = true
            isFocusableInTouchMode = true
        }
        rootContainer.addView(webView)
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            updateDisplayInsetsSnapshot(bars.top, bars.bottom, bars.left, bars.right)
            windowInsets
        }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(APP_HOST)
            .addPathHandler("/") { path ->
                val cleanPath = path.trimStart('/').ifEmpty { "index.html" }
                openBundledWebAsset(cleanPath)
            }
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            allowFileAccess = true
            allowContentAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportMultipleWindows(false)
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            userAgentString = "$userAgentString EntenCenterAndroid/1.0"
        }

        webView.addJavascriptInterface(EntenCenterAndroidBridge(), "EntenCenterAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url ?: return null
                if (url.host.equals(APP_HOST, ignoreCase = true)) {
                    return assetLoader.shouldInterceptRequest(url)
                }
                return null
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host ?: ""
                if (host.equals(APP_HOST, ignoreCase = true)) {
                    return false
                }
                val scheme = uri.scheme?.lowercase(Locale.US) ?: ""
                if (scheme == "http" || scheme == "https") {
                    if (NasProtocolProbeHelper.isLocalLanTargetStrict(host, null)) {
                        return false
                    }
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        return true
                    } catch (_: Exception) {
                    }
                }
                return false
            }

            @SuppressLint("WebViewClientOnReceivedSslError")
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val urlHost = try { Uri.parse(error?.url ?: "").host ?: "" } catch (_: Exception) { "" }
                if (getAllowSelfSignedFlag() && NasProtocolProbeHelper.isLocalLanTargetStrict(urlHost, null)) {
                    handler?.proceed()
                } else {
                    handler?.cancel()
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) {
                    callback?.onCustomViewHidden()
                    return
                }
                customView = view
                customViewCallback = callback
                if (view != null) {
                    webView.visibility = View.GONE
                    rootContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                        )
                    )
                    WindowInsetsControllerCompat(window, window.decorView).apply {
                        hide(WindowInsetsCompat.Type.systemBars())
                        systemBarsBehavior =
                            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    }
                }
            }

            override fun onHideCustomView() {
                hideCustomView()
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                val resources = req.resources ?: emptyArray()
                if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    if (ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                    ) {
                        req.grant(resources)
                    } else {
                        pendingPermissionRequest = req
                        audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                    }
                } else {
                    req.deny()
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customView != null) {
                    hideCustomView()
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        updateDisplayInsetsSnapshot(0, 0, 0, 0)
        webView.loadUrl("https://$APP_HOST/index.html")
    }

    override fun onDestroy() {
        runCatching { localProxyServer.stop() }
        runCatching { chromecastHelper.destroy() }
        runCatching { networkToolsHelper.destroy() }
        runCatching { webView.destroy() }
        super.onDestroy()
    }

    private fun openBundledWebAsset(relativePath: String): WebResourceResponse? {
        val normalized = relativePath.trimStart('/').replace("..", "")
        val assetPath = "www/$normalized"
        val stream = try {
            assets.open(assetPath)
        } catch (_: Exception) {
            if (!normalized.contains('.')) {
                try {
                    assets.open("www/index.html")
                } catch (_: Exception) {
                    null
                }
            } else {
                null
            }
        } ?: return null

        val effectiveName = if (!normalized.contains('.')) "index.html" else normalized
        return WebResourceResponse(guessAssetMimeType(effectiveName), "UTF-8", stream)
    }

    private fun guessAssetMimeType(path: String): String {
        val ext = path.substringAfterLast('.', "").lowercase(Locale.US)
        return when (ext) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "wasm" -> "application/wasm"
            "mp4" -> "video/mp4"
            "mp3" -> "audio/mpeg"
            "webm" -> "video/webm"
            else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        }
    }

    private fun updateDisplayInsetsSnapshot(topPx: Int, bottomPx: Int, leftPx: Int, rightPx: Int) {
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val screenLayout = resources.configuration.screenLayout and Configuration.SCREENLAYOUT_SIZE_MASK
        val isTablet = screenLayout >= Configuration.SCREENLAYOUT_SIZE_LARGE
        val isTouch = packageManager.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
        val payload = JSONObject()
            .put("isNativeApp", true)
            .put("isTablet", isTablet)
            .put("isTouch", isTouch)
            .put("nativeContainerPadded", true)
            .put("topInsetDp", (topPx / density).toInt())
            .put("bottomInsetDp", (bottomPx / density).toInt())
            .put("leftInsetDp", (leftPx / density).toInt())
            .put("rightInsetDp", (rightPx / density).toInt())
            .toString()
        lastInsetsJson = payload

        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    val js = "window.__entencenterNativeInsets=$payload;window.dispatchEvent(new Event('entencenter-native-insets'));"
                    webView.evaluateJavascript(js, null)
                }
            }
        }
    }

    private fun hideCustomView() {
        customView?.let { rootContainer.removeView(it) }
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        if (::webView.isInitialized) {
            webView.visibility = View.VISIBLE
        }
        WindowInsetsControllerCompat(window, window.decorView)
            .show(WindowInsetsCompat.Type.systemBars())
    }

    private fun prefs() = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun nowIsoUtc(): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date())

    private fun requiredStoragePermissions(): Array<String> = when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
            Manifest.permission.READ_MEDIA_VIDEO,
            Manifest.permission.READ_MEDIA_AUDIO,
            Manifest.permission.READ_MEDIA_IMAGES
        )
        Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q -> arrayOf(
            Manifest.permission.READ_EXTERNAL_STORAGE,
            Manifest.permission.WRITE_EXTERNAL_STORAGE
        )
        else -> arrayOf(
            Manifest.permission.READ_EXTERNAL_STORAGE
        )
    }

    private fun hasNativeStoragePermissions(): Boolean =
        requiredStoragePermissions().any { perm ->
            ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
        }

    private fun resolveTreeFolderDisplayName(treeUri: Uri): String {
        val treeDocId = runCatching { DocumentsContract.getTreeDocumentId(treeUri) }.getOrNull()
        if (!treeDocId.isNullOrBlank()) {
            val docUri = runCatching {
                DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId)
            }.getOrNull()
            if (docUri != null) {
                runCatching {
                    contentResolver.query(
                        docUri,
                        arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                        null,
                        null,
                        null
                    )?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val idx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                            if (idx >= 0) {
                                val name = cursor.getString(idx)?.trim()
                                if (!name.isNullOrEmpty()) return name
                            }
                        }
                    }
                }
            }
            val tail = treeDocId.substringAfterLast(':').substringAfterLast('/').trim()
            if (tail.isNotEmpty()) return tail
        }
        return treeUri.lastPathSegment?.substringAfterLast(':')?.substringAfterLast('/')
            ?.takeIf { it.isNotBlank() } ?: "Geräteordner"
    }

    private fun isPersistedTreeUriAccessible(rawUri: String): Boolean {
        if (rawUri.isBlank()) return false
        val parsed = runCatching { Uri.parse(rawUri) }.getOrNull() ?: return false
        return contentResolver.persistedUriPermissions.any { perm ->
            perm.uri == parsed && perm.isReadPermission
        }
    }

    private fun buildStorageConsentJsonObj(
        message: String? = null,
        denied: Boolean = false,
        cancelled: Boolean = false
    ): JSONObject {
        val p = prefs()
        val storedGranted = p.getBoolean(KEY_STORAGE_CONSENT_GRANTED, false)
        val mode = if (p.getString(KEY_STORAGE_MODE, "device_app_storage") == "device_folder") {
            "device_folder"
        } else {
            "device_app_storage"
        }
        val treeUri = p.getString(KEY_STORAGE_TREE_URI, "") ?: ""
        val nativeGranted = hasNativeStoragePermissions()
        val folderAccessible = mode == "device_folder" && isPersistedTreeUriAccessible(treeUri)
        val effectiveGranted = storedGranted && (mode == "device_app_storage" || folderAccessible)
        val label = p.getString(KEY_STORAGE_FOLDER_LABEL, null)?.takeIf { it.isNotBlank() }
            ?: if (effectiveGranted) "Gerätespeicher (App-Speicher & Medien)" else "Noch nicht freigegeben"
        return JSONObject()
            .put("granted", effectiveGranted)
            .put("grantedAt", p.getString(KEY_STORAGE_CONSENT_AT, "") ?: "")
            .put("storageMode", mode)
            .put("folderLabel", label)
            .put("persistedStorage", true)
            .put("hasNativePermissions", nativeGranted)
            .put("denied", denied)
            .put("cancelled", cancelled)
            .apply {
                if (!message.isNullOrBlank()) {
                    put("message", message)
                }
            }
    }

    private fun dispatchStorageConsentToWebView(
        message: String? = null,
        denied: Boolean = false,
        cancelled: Boolean = false
    ) {
        val payload = buildStorageConsentJsonObj(message = message, denied = denied, cancelled = cancelled).toString()
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    val js = "window.__entencenterStorageConsent=$payload;window.dispatchEvent(new CustomEvent('entencenter-storage-consent',{detail:$payload}));"
                    webView.evaluateJavascript(js, null)
                }
            }
        }
    }

    private fun getAllowSelfSignedFlag(): Boolean =
        prefs().getBoolean(KEY_ALLOW_LOCAL_SELF_SIGNED_TLS, true)

    private fun getSharedPem(): String =
        prefs().getString(KEY_SHARED_CERT_PEM, "") ?: ""

    private fun configureHttpUrlConnectionTrust(conn: HttpURLConnection) {
        if (conn !is HttpsURLConnection) return
        val allowSelfSigned = getAllowSelfSignedFlag()
        val pem = getSharedPem().trim()
        val host = conn.url?.host ?: ""
        val isLan = NasProtocolProbeHelper.isLocalLanTargetStrict(host, host)

        if (pem.isNotEmpty()) {
            try {
                val cf = CertificateFactory.getInstance("X.509")
                val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
                val certs = cf.generateCertificates(ByteArrayInputStream(pem.toByteArray(Charsets.UTF_8)))
                var idx = 0
                for (cert in certs) {
                    ks.setCertificateEntry("nas-cert-${idx++}", cert)
                }
                if (idx > 0) {
                    val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
                    tmf.init(ks)
                    val sysTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply {
                        init(null as KeyStore?)
                    }
                    val customTm = tmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
                    val systemTm = sysTmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
                    val combinedTm = object : X509TrustManager {
                        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {
                            systemTm?.checkClientTrusted(chain, authType)
                        }

                        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {
                            if (customTm != null) {
                                try {
                                    customTm.checkServerTrusted(chain, authType)
                                    return
                                } catch (_: Exception) {
                                }
                            }
                            if (systemTm != null) {
                                try {
                                    systemTm.checkServerTrusted(chain, authType)
                                    return
                                } catch (e: Exception) {
                                    if (!(allowSelfSigned && isLan)) throw e
                                }
                            } else if (!(allowSelfSigned && isLan)) {
                                throw java.security.cert.CertificateException("No TrustManager")
                            }
                        }

                        override fun getAcceptedIssuers(): Array<X509Certificate> {
                            val list = mutableListOf<X509Certificate>()
                            customTm?.acceptedIssuers?.let { list.addAll(it) }
                            systemTm?.acceptedIssuers?.let { list.addAll(it) }
                            return list.toTypedArray()
                        }
                    }
                    val ctx = SSLContext.getInstance("TLS")
                    ctx.init(null, arrayOf(combinedTm), SecureRandom())
                    conn.sslSocketFactory = ctx.socketFactory
                    if (isLan) {
                        conn.hostnameVerifier = HostnameVerifier { _, _ -> true }
                    }
                    return
                }
            } catch (_: Exception) {
            }
        }

        if (allowSelfSigned && isLan) {
            try {
                val trustAllLocal = arrayOf(object : X509TrustManager {
                    override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                    override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
                })
                val ctx = SSLContext.getInstance("TLS")
                ctx.init(null, trustAllLocal, SecureRandom())
                conn.sslSocketFactory = ctx.socketFactory
                conn.hostnameVerifier = HostnameVerifier { _, _ -> true }
            } catch (_: Exception) {
            }
        }
    }

    @Keep
    inner class EntenCenterAndroidBridge {
        private val castConnectExecutor = Executors.newSingleThreadExecutor()
        private val castConnectRunning = AtomicBoolean(false)
        @Volatile
        private var lastCastConnectResultJson: String = JSONObject()
            .put("running", false)
            .put("ok", false)
            .toString()

        private fun isFritzProtocolRequest(req: JSONObject): Boolean {
            val proto = req.optString("protocol", "").trim().lowercase(Locale.US)
            val host = req.optString("host", "").lowercase(Locale.US)
            return proto == "fritz_upnp" || req.optBoolean("isFritzBox", false) || host.contains("fritz")
        }

        @Keep
        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @Keep
        @JavascriptInterface
        fun getPlatform(): String = "android"

        @Keep
        @JavascriptInterface
        fun getDisplayInsetsInfo(): String = lastInsetsJson

        @Keep
        @JavascriptInterface
        fun getDefaultServerUrl(): String =
            prefs().getString(KEY_SAVED_SERVER_URL, "") ?: ""

        @Keep
        @JavascriptInterface
        fun getSavedServerUrl(): String =
            prefs().getString(KEY_SAVED_SERVER_URL, "") ?: ""

        @Keep
        @JavascriptInterface
        fun setSavedServerUrl(url: String?): Boolean {
            val clean = url?.trim() ?: ""
            prefs().edit().putString(KEY_SAVED_SERVER_URL, clean).apply()
            return true
        }

        @Keep
        @JavascriptInterface
        fun getPreferredAlternativePort(): Int =
            prefs().getInt(KEY_PREFERRED_ALT_PORT, 3001)

        @Keep
        @JavascriptInterface
        fun setPreferredAlternativePort(port: Int): Boolean {
            val safe = if (port in 1..65535 && port != 3000) port else 3001
            prefs().edit().putInt(KEY_PREFERRED_ALT_PORT, safe).apply()
            return true
        }

        @Keep
        @JavascriptInterface
        fun getLocalOnboardingBuffer(): String =
            prefs().getString(KEY_ONBOARDING_BUFFER, "") ?: ""

        @Keep
        @JavascriptInterface
        fun setLocalOnboardingBuffer(jsonPayload: String?): Boolean {
            val clean = jsonPayload?.trim() ?: ""
            if (clean.isEmpty()) {
                prefs().edit().remove(KEY_ONBOARDING_BUFFER).apply()
            } else {
                prefs().edit().putString(KEY_ONBOARDING_BUFFER, clean).apply()
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun clearLocalOnboardingBuffer(): Boolean {
            prefs().edit().remove(KEY_ONBOARDING_BUFFER).apply()
            return true
        }

        @Keep
        @JavascriptInterface
        fun isKeystoreProtected(): Boolean = SecureVaultHelper.isKeystoreAvailable()

        @Keep
        @JavascriptInterface
        fun saveEncryptedNasVault(jsonPayload: String?): Boolean =
            SecureVaultHelper.saveMultiNasVault(applicationContext, jsonPayload)

        @Keep
        @JavascriptInterface
        fun loadEncryptedNasVault(): String =
            SecureVaultHelper.loadMultiNasVault(applicationContext)

        @Keep
        @JavascriptInterface
        fun clearEncryptedNasVault(): Boolean =
            SecureVaultHelper.clearMultiNasVault(applicationContext)

        @Keep
        @JavascriptInterface
        fun setSharedNasCertificate(pem: String?): Boolean {
            prefs().edit().putString(KEY_SHARED_CERT_PEM, pem ?: "").apply()
            return true
        }

        @Keep
        @JavascriptInterface
        fun getSharedNasCertificate(): String = getSharedPem()

        @Keep
        @JavascriptInterface
        fun getAllowLocalSelfSignedTls(): Boolean = getAllowSelfSignedFlag()

        @Keep
        @JavascriptInterface
        fun setAllowLocalSelfSignedTls(enabled: Boolean): Boolean {
            prefs().edit().putBoolean(KEY_ALLOW_LOCAL_SELF_SIGNED_TLS, enabled).apply()
            return true
        }

        @Keep
        @JavascriptInterface
        fun diagnoseServerConnection(rawUrl: String?): String =
            networkToolsHelper.diagnoseServerConnectionJson(
                rawUrl = rawUrl ?: "",
                preferredAltPort = getPreferredAlternativePort(),
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun scanAlternativePorts(rawTarget: String?): String =
            networkToolsHelper.scanAlternativePortsJson(
                rawTarget = rawTarget ?: "",
                preferredAltPort = getPreferredAlternativePort(),
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun scanAlternativePortsWithPref(rawTarget: String?, preferredAltPort: Int): String =
            networkToolsHelper.scanAlternativePortsJson(
                rawTarget = rawTarget ?: "",
                preferredAltPort = if (preferredAltPort in 1..65535 && preferredAltPort != 3000) preferredAltPort else 3001,
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun nativeHttpRequest(requestJson: String?): String =
            networkToolsHelper.nativeHttpRequestJson(
                requestJson = requestJson ?: "{}",
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun scanFritzUpnp(): String =
            networkToolsHelper.scanFritzUpnpJson(
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun startLocalNetworkScan(): Boolean =
            networkToolsHelper.startLocalNetworkScan(
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun getLocalNetworkScanResult(): String =
            networkToolsHelper.getLocalNetworkScanResultJson()

        @Keep
        @JavascriptInterface
        fun runDeepNetworkDiagnostics(rawTarget: String?): String =
            networkToolsHelper.runDeepNetworkDiagnosticsJson(
                rawTarget = rawTarget ?: "",
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun startDeepNetworkDiagnostics(rawTarget: String?): Boolean =
            networkToolsHelper.startDeepNetworkDiagnostics(
                rawTarget = rawTarget ?: "",
                allowSelfSigned = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun getDeepNetworkDiagnosticsResult(): String =
            networkToolsHelper.getDeepNetworkDiagnosticsResultJson()

        @Keep
        @JavascriptInterface
        fun fritzBoxChallengeLogin(requestJson: String?): String =
            FritzBoxSessionHelper.authenticateAndReuseSid(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun browseFritzNasDirectories(requestJson: String?): String =
            FritzBoxSessionHelper.browseFritzNasDirectories(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun provisionFritzNasBackend(requestJson: String?): String =
            FritzBoxSessionHelper.provisionFritzNasBackend(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun browseNasDirectories(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.browseFritzNasDirectories(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.browseSmbDirectoriesJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun provisionNasBackend(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.provisionFritzNasBackend(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.provisionSmbBackendJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun probeUniversalNas(requestJson: String?): String =
            NasProtocolProbeHelper.probeUniversalNasJson(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun testNasProtocolConnection(requestJson: String?): String =
            NasProtocolProbeHelper.testSingleProtocolJson(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun probeBridgeNasHealth(requestJson: String?): String =
            NasProtocolProbeHelper.probeBridgeNasHealthJson(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun wakeNasDevice(requestJson: String?): String =
            NasProtocolProbeHelper.wakeNasDeviceJson(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun writeNasFile(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.writeFritzNasFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.writeSmbFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun readNasFile(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.readFritzNasFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.readSmbFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun scanNasMediaFolders(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            val smbRes = NasProtocolProbeHelper.scanSmbFoldersForMediaJson(
                requestJson = raw,
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )
            val smbObj = try { JSONObject(smbRes) } catch (_: Exception) { null }
            if (smbObj?.optBoolean("ok", false) == true) {
                return smbRes
            }
            if (isFritzProtocolRequest(req)) {
                return FritzBoxSessionHelper.scanFritzNasFoldersForMediaJson(
                    requestJson = raw,
                    allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                    configureTrust = ::configureHttpUrlConnectionTrust
                )
            }
            return smbRes
        }

        @Keep
        @JavascriptInterface
        fun getNasStorageStats(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.getFritzNasStorageStatsJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.getSmbStorageVolumeStatsJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun getLocalNasStreamUrl(requestJson: String?): String =
            localProxyServer.registerStreamUrl(
                requestJson = requestJson ?: "{}",
                allowLocalSelfSignedTls = getAllowSelfSignedFlag(),
                configureTrust = ::configureHttpUrlConnectionTrust
            )

        @Keep
        @JavascriptInterface
        fun openExternalMediaPlayer(url: String?, mimeType: String?, title: String?): Boolean {
            val cleanUrl = url?.trim() ?: ""
            if (cleanUrl.isEmpty()) return false
            val safeMime = mimeType?.trim()?.takeIf { it.isNotEmpty() } ?: "video/*"
            return try {
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(Uri.parse(cleanUrl), safeMime)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (!title.isNullOrBlank()) {
                        putExtra("title", title)
                    }
                }
                val chooser = Intent.createChooser(intent, title?.takeIf { it.isNotBlank() } ?: "Medienplayer wählen").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(chooser)
                true
            } catch (_: Exception) {
                false
            }
        }

        @Keep
        @JavascriptInterface
        fun startChromecastDiscovery(): Boolean = chromecastHelper.startDiscovery()

        @Keep
        @JavascriptInterface
        fun getChromecastDiscoveryResult(): String = chromecastHelper.getDiscoveryResultJson()

        @Keep
        @JavascriptInterface
        fun connectAndCastMedia(requestJson: String?): String =
            chromecastHelper.connectAndCastMedia(requestJson ?: "{}")

        @Keep
        @JavascriptInterface
        fun startConnectAndCastMedia(requestJson: String?): Boolean {
            val payload = requestJson ?: "{}"
            castConnectRunning.set(true)
            lastCastConnectResultJson = JSONObject()
                .put("running", true)
                .put("ok", false)
                .toString()
            castConnectExecutor.execute {
                val res = try {
                    val obj = JSONObject(chromecastHelper.connectAndCastMedia(payload))
                    obj.put("running", false).toString()
                } catch (e: Exception) {
                    JSONObject()
                        .put("running", false)
                        .put("ok", false)
                        .put("message", e.message ?: "Chromecast-Verbindung fehlgeschlagen.")
                        .toString()
                }
                lastCastConnectResultJson = res
                castConnectRunning.set(false)
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun getChromecastConnectResult(): String = lastCastConnectResultJson

        @Keep
        @JavascriptInterface
        fun controlChromecastMedia(requestJson: String?): String =
            chromecastHelper.controlMedia(requestJson ?: "{}")

        @Keep
        @JavascriptInterface
        fun getChromecastSessionState(): String = chromecastHelper.getSessionStateJson()

        @Keep
        @JavascriptInterface
        fun getDeviceStorageConsentState(): String =
            buildStorageConsentJsonObj().toString()

        @Keep
        @JavascriptInterface
        fun requestDeviceStorageAccess(): Boolean {
            if (hasNativeStoragePermissions()) {
                val existingMode = prefs().getString(KEY_STORAGE_MODE, "device_app_storage")
                val existingLabel = prefs().getString(KEY_STORAGE_FOLDER_LABEL, null)
                prefs().edit()
                    .putBoolean(KEY_STORAGE_CONSENT_GRANTED, true)
                    .putString(KEY_STORAGE_CONSENT_AT, nowIsoUtc())
                    .putString(
                        KEY_STORAGE_MODE,
                        if (existingMode == "device_folder") "device_folder" else "device_app_storage"
                    )
                    .putString(
                        KEY_STORAGE_FOLDER_LABEL,
                        existingLabel?.takeIf { it.isNotBlank() }
                            ?: "Gerätespeicher (App-Speicher & Medien)"
                    )
                    .apply()
                dispatchStorageConsentToWebView(
                    message = "Gerätezugriff für EntenCenter bestätigt.",
                    denied = false,
                    cancelled = false
                )
                return true
            }
            runOnUiThread {
                if (!isDestroyed && !isFinishing) {
                    storagePermissionLauncher.launch(requiredStoragePermissions())
                }
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun pickDeviceDownloadFolder(): Boolean {
            runOnUiThread {
                if (!isDestroyed && !isFinishing) {
                    runCatching {
                        storageFolderLauncher.launch(null)
                    }.onFailure {
                        dispatchStorageConsentToWebView(
                            message = "System-Ordnerauswahl konnte nicht geöffnet werden.",
                            denied = false,
                            cancelled = true
                        )
                    }
                }
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun verifyDeviceStorageLocation(): String {
            val p = prefs()
            val mode = p.getString(KEY_STORAGE_MODE, "device_app_storage")
            val rawTree = p.getString(KEY_STORAGE_TREE_URI, "") ?: ""
            if (mode == "device_folder" && rawTree.isNotBlank()) {
                val parsed = runCatching { Uri.parse(rawTree) }.getOrNull()
                if (parsed != null && isPersistedTreeUriAccessible(rawTree)) {
                    val folderName = resolveTreeFolderDisplayName(parsed)
                    var fileCount = 0
                    runCatching {
                        val treeDocId = DocumentsContract.getTreeDocumentId(parsed)
                        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(parsed, treeDocId)
                        contentResolver.query(
                            childrenUri,
                            arrayOf(
                                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                                DocumentsContract.Document.COLUMN_MIME_TYPE
                            ),
                            null,
                            null,
                            null
                        )?.use { cursor ->
                            val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                            while (cursor.moveToNext()) {
                                val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                                if (mime != DocumentsContract.Document.MIME_TYPE_DIR) {
                                    fileCount += 1
                                }
                            }
                        }
                    }
                    return JSONObject()
                        .put("accessible", true)
                        .put("fileCount", fileCount)
                        .put("folderName", folderName)
                        .toString()
                }
                return JSONObject()
                    .put("accessible", false)
                    .put("fileCount", 0)
                    .put("folderName", JSONObject.NULL)
                    .toString()
            }
            val granted = p.getBoolean(KEY_STORAGE_CONSENT_GRANTED, false)
            return JSONObject()
                .put("accessible", granted)
                .put("fileCount", 0)
                .put("folderName", JSONObject.NULL)
                .toString()
        }

        @Keep
        @JavascriptInterface
        fun revokeDeviceStorageAccess(): Boolean {
            val rawTree = prefs().getString(KEY_STORAGE_TREE_URI, "") ?: ""
            if (rawTree.isNotBlank()) {
                runCatching {
                    val uri = Uri.parse(rawTree)
                    contentResolver.releasePersistableUriPermission(
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    )
                }
            }
            prefs().edit()
                .remove(KEY_STORAGE_CONSENT_GRANTED)
                .remove(KEY_STORAGE_CONSENT_AT)
                .remove(KEY_STORAGE_MODE)
                .remove(KEY_STORAGE_TREE_URI)
                .remove(KEY_STORAGE_FOLDER_LABEL)
                .apply()
            dispatchStorageConsentToWebView(
                message = "Gerätezugriff widerrufen.",
                denied = false,
                cancelled = false
            )
            return true
        }
    }
}
