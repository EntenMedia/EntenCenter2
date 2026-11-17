package de.entencenter.app

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import java.io.ByteArrayInputStream
import java.io.InputStream

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private lateinit var rootContainer: FrameLayout
    private lateinit var errorOverlay: ScrollView
    private lateinit var errorMessageText: TextView
    private lateinit var serverUrlInput: EditText

    private var currentTargetUrl: String = BUNDLED_APP_URL
    private var hasPageError: Boolean = false
    private var bundledWebAppAvailable: Boolean = false

    companion object {
        private const val PREFS_NAME = "entencenter_prefs"
        private const val KEY_SERVER_URL = "server_url"
        private const val BUNDLED_ASSETS_DIR = "www"
        private const val BUNDLED_APP_HOST = "app.entencenter.local"
        private const val BUNDLED_APP_URL = "http://$BUNDLED_APP_HOST/"
        private const val DEFAULT_LOCAL_NAS_URL = "http://192.168.178.10:3000"
        private const val MDNS_LOCAL_NAS_URL = "http://entencenter.local:3000"
        private const val ALT_LAN_NAS_URL = "http://192.168.1.100:3000"
    }

    private inner class EntenCenterAndroidBridge {
        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun getPlatform(): String = "android"
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun roundedBox(fillHex: String, strokeHex: String? = null, radiusDp: Int = 12): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(fillHex))
            if (strokeHex != null) {
                setStroke(dp(1), Color.parseColor(strokeHex))
            }
        }
    }

    private fun hasBundledWebApp(): Boolean {
        return try {
            assets.open("$BUNDLED_ASSETS_DIR/index.html").use { true }
        } catch (_: Exception) {
            false
        }
    }

    private fun openBundledAsset(relativePath: String): InputStream? {
        val clean = relativePath.trimStart('/')
        if (clean.isEmpty() || clean.contains("..")) return null
        return try {
            assets.open("$BUNDLED_ASSETS_DIR/$clean")
        } catch (_: Exception) {
            null
        }
    }

    private fun mimeTypeAndEncoding(path: String): Pair<String, String?> {
        val lower = path.lowercase()
        return when {
            lower.endsWith(".html") -> "text/html" to "utf-8"
            lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript" to "utf-8"
            lower.endsWith(".css") -> "text/css" to "utf-8"
            lower.endsWith(".json") -> "application/json" to "utf-8"
            lower.endsWith(".svg") -> "image/svg+xml" to "utf-8"
            lower.endsWith(".png") -> "image/png" to null
            lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg" to null
            lower.endsWith(".webp") -> "image/webp" to null
            lower.endsWith(".gif") -> "image/gif" to null
            lower.endsWith(".ico") -> "image/x-icon" to null
            lower.endsWith(".woff2") -> "font/woff2" to null
            lower.endsWith(".woff") -> "font/woff" to null
            lower.endsWith(".ttf") -> "font/ttf" to null
            else -> "application/octet-stream" to null
        }
    }

    private fun normalizeServerUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isEmpty()) return DEFAULT_LOCAL_NAS_URL
        return if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true)
        ) {
            trimmed
        } else {
            "http://$trimmed"
        }
    }

    private fun resolveFallbackServerUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        val saved = prefs.getString(KEY_SERVER_URL, null)?.trim()
        // Veraltete Cloud-Run-URLs verwerfen, damit immer direkt ein lokales Heim-NAS genutzt wird
        if (saved.isNullOrEmpty() || saved.contains(".run.app", ignoreCase = true)) {
            prefs.edit().remove(KEY_SERVER_URL).apply()
            return DEFAULT_LOCAL_NAS_URL
        }
        return normalizeServerUrl(saved)
    }

    private fun saveServerUrl(url: String) {
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_URL, url)
            .apply()
    }

    private fun loadServerUrl(url: String) {
        val target = if (url == BUNDLED_APP_URL) BUNDLED_APP_URL else normalizeServerUrl(url)
        currentTargetUrl = target
        hasPageError = false
        errorOverlay.visibility = View.GONE
        if (customView == null) {
            webView.visibility = View.VISIBLE
        }
        webView.loadUrl(target)
    }

    private fun showConnectionError(reason: String, failedUrl: String) {
        hasPageError = true
        runOnUiThread {
            errorMessageText.text =
                "$reason\n\nAdresse:\n$failedUrl\n\nStelle sicher, dass dein Tablet mit deinem Heim-WLAN verbunden ist und der EntenCenter Server auf dem Heim-NAS läuft."
            serverUrlInput.setText(
                if (currentTargetUrl == BUNDLED_APP_URL) DEFAULT_LOCAL_NAS_URL else currentTargetUrl
            )
            webView.visibility = View.GONE
            errorOverlay.visibility = View.VISIBLE
        }
    }

    private fun hideCustomView() {
        val activeCustomView = customView ?: return
        rootContainer.removeView(activeCustomView)
        customView = null
        customViewCallback?.onCustomViewHidden()
        customViewCallback = null
        if (!hasPageError) {
            webView.visibility = View.VISIBLE
        }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun buildErrorOverlay(): ScrollView {
        val scroll = ScrollView(this).apply {
            visibility = View.GONE
            isFillViewport = true
            setBackgroundColor(Color.parseColor("#0B0E14"))
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(32), dp(24), dp(32))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBox("#121722", "#1E293B", 16)
            setPadding(dp(24), dp(24), dp(24), dp(24))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        val badge = TextView(this).apply {
            text = "ENTENCENTER · HEIM-NAS"
            setTextColor(Color.parseColor("#FBBF24"))
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            letterSpacing = 0.08f
        }

        val title = TextView(this).apply {
            text = "Lokales Heim-NAS nicht erreichbar"
            setTextColor(Color.WHITE)
            textSize = 20f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, dp(6), 0, dp(10))
        }

        errorMessageText = TextView(this).apply {
            setTextColor(Color.parseColor("#CBD5E1"))
            textSize = 13f
            setLineSpacing(dp(4).toFloat(), 1f)
            setPadding(0, 0, 0, dp(16))
        }

        val inputLabel = TextView(this).apply {
            text = "Heim-NAS Server-Adresse (IP:Port oder Hostname)"
            setTextColor(Color.parseColor("#E2E8F0"))
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setPadding(0, 0, 0, dp(6))
        }

        serverUrlInput = EditText(this).apply {
            hint = "http://192.168.178.10:3000"
            setHintTextColor(Color.parseColor("#64748B"))
            setTextColor(Color.WHITE)
            textSize = 14f
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
            background = roundedBox("#0B0E14", "#334155", 10)
            setPadding(dp(14), dp(12), dp(14), dp(12))
        }

        val presetsLabel = TextView(this).apply {
            text = "Schnellauswahl lokales Heim-NAS:"
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 11f
            setPadding(0, dp(14), 0, dp(6))
        }

        val presetsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        fun makePresetButton(labelText: String, targetUrl: String, marginEndDp: Int): Button {
            return Button(this).apply {
                text = labelText
                isAllCaps = false
                textSize = 12f
                setTextColor(Color.parseColor("#E2E8F0"))
                background = roundedBox("#0B0E14", "#334155", 8)
                setPadding(dp(10), dp(8), dp(10), dp(8))
                layoutParams = LinearLayout.LayoutParams(
                    0,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    1f
                ).apply {
                    marginEnd = dp(marginEndDp)
                }
                setOnClickListener {
                    serverUrlInput.setText(targetUrl)
                }
            }
        }

        presetsRow.addView(makePresetButton("192.168.178.x", DEFAULT_LOCAL_NAS_URL, 6))
        presetsRow.addView(makePresetButton(".local NAS", MDNS_LOCAL_NAS_URL, 6))
        presetsRow.addView(makePresetButton("192.168.1.x", ALT_LAN_NAS_URL, 0))

        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(18), 0, 0)
        }

        val retryBtn = Button(this).apply {
            text = "Erneut versuchen"
            isAllCaps = false
            textSize = 13f
            setTextColor(Color.parseColor("#E2E8F0"))
            background = roundedBox("#0F141E", "#334155", 10)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
            ).apply {
                marginEnd = dp(8)
            }
            setOnClickListener {
                loadServerUrl(currentTargetUrl)
            }
        }

        val connectBtn = Button(this).apply {
            text = "Verbinden & Speichern"
            isAllCaps = false
            textSize = 13f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.parseColor("#020617"))
            background = roundedBox("#FBBF24", null, 10)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            layoutParams = LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
            )
            setOnClickListener {
                val chosen = normalizeServerUrl(serverUrlInput.text?.toString().orEmpty())
                saveServerUrl(chosen)
                loadServerUrl(chosen)
            }
        }

        actionsRow.addView(retryBtn)
        actionsRow.addView(connectBtn)

        card.addView(badge)
        card.addView(title)
        card.addView(errorMessageText)
        card.addView(inputLabel)
        card.addView(serverUrlInput)
        card.addView(presetsLabel)
        card.addView(presetsRow)
        card.addView(actionsRow)

        outer.addView(card)
        scroll.addView(outer)
        return scroll
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        bundledWebAppAvailable = hasBundledWebApp()

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E14"))
        }

        errorOverlay = buildErrorOverlay()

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
                userAgentString = userAgentString.replace("; wv", "")
            }

            addJavascriptInterface(EntenCenterAndroidBridge(), "EntenCenterAndroid")

            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

            setDownloadListener { url, _, _, _, _ ->
                if (!url.isNullOrBlank()) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (_: Exception) {
                        // Kein externer Handler verfügbar
                    }
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                    if (!bundledWebAppAvailable || !uri.host.equals(BUNDLED_APP_HOST, ignoreCase = true)) {
                        return super.shouldInterceptRequest(view, request)
                    }

                    val rawPath = uri.path.orEmpty().trimStart('/')
                    val candidate = if (rawPath.isEmpty()) "index.html" else rawPath
                    var effectivePath = candidate
                    var stream = openBundledAsset(candidate)
                    if (stream == null && !candidate.contains('.')) {
                        effectivePath = "index.html"
                        stream = openBundledAsset("index.html")
                    }

                    if (stream == null) {
                        return WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            404,
                            "Not Found",
                            emptyMap(),
                            ByteArrayInputStream(ByteArray(0))
                        )
                    }

                    val (mimeType, encoding) = mimeTypeAndEncoding(effectivePath)
                    return WebResourceResponse(mimeType, encoding, stream)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase().orEmpty()
                    if (scheme == "http" || scheme == "https") {
                        return false
                    }
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (!hasPageError && customView == null) {
                        errorOverlay.visibility = View.GONE
                        webView.visibility = View.VISIBLE
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    errorResponse: WebResourceResponse?
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    if (request?.isForMainFrame != true) return
                    val statusCode = errorResponse?.statusCode ?: 0
                    if (statusCode < 400) return

                    val failingUrl = request.url?.toString() ?: currentTargetUrl
                    view?.stopLoading()
                    showConnectionError(
                        "Der Server antwortete mit HTTP-Fehler $statusCode (ERR_HTTP_RESPONSE_CODE_FAILURE).",
                        failingUrl
                    )
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame != true) return

                    val description = error?.description?.toString()?.takeIf { it.isNotBlank() }
                        ?: "Netzwerk- oder Hostfehler"
                    if (description.contains("ERR_ABORTED", ignoreCase = true)) return

                    val failingUrl = request.url?.toString() ?: currentTargetUrl
                    view?.stopLoading()
                    showConnectionError(
                        "Verbindung zum lokalen Heim-NAS fehlgeschlagen ($description).",
                        failingUrl
                    )
                }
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
        rootContainer.addView(errorOverlay)
        setContentView(rootContainer)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (customView != null) {
                    hideCustomView()
                } else if (errorOverlay.visibility == View.VISIBLE && webView.canGoBack()) {
                    hasPageError = false
                    errorOverlay.visibility = View.GONE
                    webView.visibility = View.VISIBLE
                    webView.goBack()
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        val initialUrl = if (bundledWebAppAvailable) {
            BUNDLED_APP_URL
        } else {
            resolveFallbackServerUrl()
        }
        loadServerUrl(initialUrl)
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
        webView.destroy()
        super.onDestroy()
    }
}
