package de.entencenter.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.UiModeManager
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.BaseColumns
import android.provider.DocumentsContract
import android.speech.RecognizerIntent
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import android.util.Base64
import android.util.Rational
import android.view.Gravity
import android.view.InputDevice
import android.view.KeyEvent
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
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
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media.app.NotificationCompat.MediaStyle
import androidx.tvprovider.media.tv.TvContractCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.VideoSize
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSourceException
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.exoplayer.upstream.DefaultAllocator
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.mp4.Mp4Extractor
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.webkit.WebViewAssetLoader
import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.InterruptedIOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager
import de.entencenter.app.widget.EntenWidgetStore

@OptIn(androidx.media3.common.util.UnstableApi::class)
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
        private const val KEY_TV_BACK_LONG_PRESS_ENABLED = "tv_back_long_press_enabled"
        private const val KEY_LAST_LAUNCHED_APP_VERSION = "last_launched_app_version_v1"
        private const val APP_HOST = "app.entencenter.local"
        private const val MEDIA_CHANNEL_ID = "entencenter_playback_channel"
        private const val MEDIA_NOTIFICATION_ID = 4041
        internal const val ACTION_MEDIA_CONTROL = "de.entencenter.app.ACTION_MEDIA_CONTROL"
        internal const val EXTRA_MEDIA_CMD = "cmd"
        @Volatile
        internal var isMainActivityAlive: Boolean = false
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var nativeVideoContainer: FrameLayout
    private lateinit var nativeAspectFrame: AspectRatioFrameLayout
    private lateinit var nativeSurfaceView: SurfaceView
    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var localProxyServer: LocalMediaProxyServer
    private lateinit var chromecastHelper: ChromecastBridgeHelper
    private lateinit var networkToolsHelper: NetworkToolsHelper

    private val mainHandler = Handler(Looper.getMainLooper())
    private var exoPlayer: ExoPlayer? = null
    private var exoPreferSoftwareRenderers: Boolean = false
    private var nativeSoftwareRetryAttempted: Boolean = false
    private var nativeCurrentResumeSec: Double = 0.0
    private var nativeCurrentRate: Float = 1.0f
    private var nativeCurrentMuted: Boolean = false
    private var nativeCurrentVolume: Float = 1.0f
    private var nativeCurrentMimeType: String? = null
    @Volatile
    private var nativeVideoActive: Boolean = false
    @Volatile
    private var webMediaPlayerOpen: Boolean = false
    @Volatile
    private var immersivePlayerRequested: Boolean = false
    @Volatile
    private var nativeMiniPlayerActive: Boolean = false
    @Volatile
    private var nativeVideoUrl: String = ""
    @Volatile
    private var nativeVideoLastError: String? = null
    @Volatile
    private var nativeVideoErrorDispatched: Boolean = false
    @Volatile
    private var nativeVideoEndedDispatched: Boolean = false
    @Volatile
    private var lastNativePlayerStateJson: String = "{}"
    @Volatile
    private var cachedAudioTracksJson: JSONArray = JSONArray()
    @Volatile
    private var cachedSubtitleTracksJson: JSONArray = JSONArray()
    @Volatile
    private var lastTracksSignature: String = ""
    @Volatile
    private var tracksRevision: Int = 0
    @Volatile
    private var lastDispatchedTracksRevision: Int = -1
    @Volatile
    private var nativeHudVisible: Boolean = true
    private var nativeProgressRunnable: Runnable? = null

    @Volatile
    private var lastWidgetSyncSignature: String = ""
    @Volatile
    private var lastWidgetSyncPosSec: Long = -1000L
    @Volatile
    private var lastMediaMetaSignature: String = ""
    @Volatile
    private var lastMediaNotifSignature: String = ""

    @Volatile
    private var cachedTlsKey: String? = null
    @Volatile
    private var cachedCustomSocketFactory: javax.net.ssl.SSLSocketFactory? = null
    @Volatile
    private var cachedTrustAllSocketFactory: javax.net.ssl.SSLSocketFactory? = null
    private val permissiveLanHostnameVerifier = HostnameVerifier { _, _ -> true }

    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermissionRequest: PermissionRequest? = null
    @Volatile
    private var pendingVoiceRequestId: String = ""

    @Volatile
    private var videoPipEligible: Boolean = false
    @Volatile
    private var backgroundAudioActive: Boolean = false
    @Volatile
    private var pendingDeepLinkMediaId: String? = null
    @Volatile
    private var pendingDeepLinkPayloadJson: String? = null
    @Volatile
    private var pendingApprovalChannelKey: String = ""
    private var mediaSession: MediaSessionCompat? = null
    private var mediaActionReceiverRegistered: Boolean = false
    private val mediaActionReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val cmd = intent?.getStringExtra(EXTRA_MEDIA_CMD) ?: return
            dispatchMediaSessionActionToWebView(cmd, null)
        }
    }

    @Volatile
    private var lastInsetsJson: String = "{}"
    private var pendingInsetsRunnable: Runnable? = null
    private var backKeyDownTracking: Boolean = false
    private var backLongPressTriggered: Boolean = false
    private var backLongPressRunnable: Runnable? = null
    @Volatile
    private var tvBackLongPressEnabled: Boolean = false
    @Volatile
    private var cachedTvDeviceFlags: Triple<Boolean, Boolean, Boolean>? = null
    @Volatile
    private var lastDispatchedLifecyclePhase: String? = null
    private val nasBridgeIoExecutor = ThreadPoolExecutor(
        4,
        4,
        30L,
        TimeUnit.SECONDS,
        LinkedBlockingQueue()
    ) { runnable ->
        Thread(runnable, "EntenNasBridgeIo").apply { isDaemon = true }
    }.apply { allowCoreThreadTimeOut(true) }
    private val castConnectExecutor = ThreadPoolExecutor(
        1,
        1,
        30L,
        TimeUnit.SECONDS,
        LinkedBlockingQueue()
    ) { runnable ->
        Thread(runnable, "EntenCastConnect").apply { isDaemon = true }
    }.apply { allowCoreThreadTimeOut(true) }

    private val voiceRecognitionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val reqId = pendingVoiceRequestId
        pendingVoiceRequestId = ""
        if (result.resultCode == RESULT_OK) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val transcript = matches?.firstOrNull { !it.isNullOrBlank() }?.trim() ?: ""
            if (transcript.isNotEmpty()) {
                dispatchVoiceResultToWebView(
                    ok = true,
                    transcript = transcript,
                    cancelled = false,
                    errorMessage = null,
                    requestId = reqId
                )
            } else {
                dispatchVoiceResultToWebView(
                    ok = false,
                    transcript = "",
                    cancelled = false,
                    errorMessage = "Keine Sprache erkannt. Bitte erneut versuchen.",
                    requestId = reqId
                )
            }
        } else {
            dispatchVoiceResultToWebView(
                ok = false,
                transcript = "",
                cancelled = true,
                errorMessage = null,
                requestId = reqId
            )
        }
    }

    private fun dispatchTvChannelApprovalEvent(
        channelKey: String,
        approved: Boolean,
        unsupportedSystemDialog: Boolean = false,
        reason: String? = null
    ) {
        val payload = JSONObject()
            .put("channelKey", channelKey)
            .put("approved", approved)
            .put("unsupportedSystemDialog", unsupportedSystemDialog)
        if (!reason.isNullOrBlank()) {
            payload.put("reason", reason)
        }
        val detailJson = payload.toString()
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('entencenter-tv-channel-approval',{detail:$detailJson}));",
                        null
                    )
                }
            }
        }
    }

    private fun isTvChannelBrowsableNow(channelId: Long): Boolean {
        if (channelId <= 0L || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return runCatching {
            contentResolver.query(
                TvContractCompat.buildChannelUri(channelId),
                arrayOf(TvContractCompat.Channels.COLUMN_BROWSABLE),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(TvContractCompat.Channels.COLUMN_BROWSABLE)
                    idx >= 0 && cursor.getInt(idx) == 1
                } else {
                    false
                }
            } ?: false
        }.getOrDefault(false)
    }

    private val channelBrowsableLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val channelKey = pendingApprovalChannelKey
        pendingApprovalChannelKey = ""
        if (channelKey.isNotEmpty()) {
            val channelId = GoogleTvHomeSyncWorker.getChannelIdForKey(applicationContext, channelKey)
            val approved = result.resultCode == RESULT_OK ||
                (channelId != null && isTvChannelBrowsableNow(channelId))
            if (approved) {
                GoogleTvHomeSyncWorker.clearChannelDeclined(applicationContext, channelKey)
            } else {
                GoogleTvHomeSyncWorker.markChannelDeclined(applicationContext, channelKey)
            }
            dispatchTvChannelApprovalEvent(
                channelKey = channelKey,
                approved = approved,
                unsupportedSystemDialog = false,
                reason = if (approved) null else "declined_or_cancelled"
            )
        }
    }

    private fun dispatchVoiceResultToWebView(
        ok: Boolean,
        transcript: String,
        cancelled: Boolean,
        errorMessage: String?,
        requestId: String
    ) {
        val payload = JSONObject()
            .put("ok", ok)
            .put("transcript", transcript)
            .put("cancelled", cancelled)
            .put("requestId", requestId)
        if (!errorMessage.isNullOrBlank()) {
            payload.put("error", errorMessage)
        }
        val json = payload.toString()
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    val js = "window.dispatchEvent(new CustomEvent('entencenter-native-voice-result',{detail:$json}));"
                    webView.evaluateJavascript(js, null)
                }
            }
        }
    }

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
        isMainActivityAlive = true
        tvBackLongPressEnabled = prefs().getBoolean(KEY_TV_BACK_LONG_PRESS_ENABLED, false)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.parseColor("#030818")
        window.navigationBarColor = Color.parseColor("#030818")
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        // Lazy start: the local proxy opens its socket/thread only when a proxy feature is first used.
        localProxyServer = LocalMediaProxyServer(cacheDir)
        chromecastHelper = ChromecastBridgeHelper(applicationContext)
        networkToolsHelper = NetworkToolsHelper(applicationContext)

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#030818"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        nativeVideoContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            isFocusable = false
            isFocusableInTouchMode = false
            descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        nativeAspectFrame = AspectRatioFrameLayout(this).apply {
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            isFocusable = false
            isFocusableInTouchMode = false
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
                Gravity.CENTER
            )
        }
        nativeSurfaceView = SurfaceView(this).apply {
            visibility = View.GONE
            isFocusable = false
            isFocusableInTouchMode = false
            holder.setFormat(android.graphics.PixelFormat.OPAQUE)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        nativeAspectFrame.addView(nativeSurfaceView)
        nativeVideoContainer.addView(nativeAspectFrame)
        rootContainer.addView(nativeVideoContainer)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#030818"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            isFocusable = true
            isFocusableInTouchMode = true
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                runCatching { defaultFocusHighlightEnabled = false }
                runCatching { setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false) }
                if (getCachedTvDeviceFlags().first) {
                    isHapticFeedbackEnabled = false
                    isSoundEffectsEnabled = false
                    runCatching {
                        importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
                    }
                    runCatching {
                        val am = getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
                        if (am == null || !am.isEnabled || !am.isTouchExplorationEnabled) {
                            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                        }
                    }
                }
            }
        }
        rootContainer.addView(webView)
        rootContainer.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            val w = right - left
            val h = bottom - top
            val oldW = oldRight - oldLeft
            val oldH = oldBottom - oldTop
            if ((w != oldW || h != oldH) && w > 0 && h > 0) {
                updateDisplayInsetsSnapshot(
                    rootContainer.paddingTop,
                    rootContainer.paddingBottom,
                    rootContainer.paddingLeft,
                    rootContainer.paddingRight
                )
            }
        }
        setContentView(rootContainer)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val immersive = isImmersivePlayerActive()
            val bars = if (immersive) {
                windowInsets.getInsets(WindowInsetsCompat.Type.ime())
            } else {
                windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or
                        WindowInsetsCompat.Type.displayCutout() or
                        WindowInsetsCompat.Type.ime()
                )
            }
            if (
                view.paddingLeft != bars.left ||
                view.paddingTop != bars.top ||
                view.paddingRight != bars.right ||
                view.paddingBottom != bars.bottom
            ) {
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            }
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
            cacheMode = WebSettings.LOAD_DEFAULT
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
            val (uaIsTv, _, uaIsGoogleTv) = getCachedTvDeviceFlags()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                runCatching { offscreenPreRaster = !uaIsTv }
            }
            val tvUaSuffix = when {
                uaIsGoogleTv -> " EntenCenterAndroidTV/1.0 AndroidTV GoogleTV"
                uaIsTv -> " EntenCenterAndroidTV/1.0 AndroidTV"
                else -> ""
            }
            userAgentString = "$userAgentString EntenCenterAndroid/1.0$tvUaSuffix"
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

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!isDestroyed && !isFinishing && view != null && lastInsetsJson != "{}") {
                    val latest = lastInsetsJson
                    val js = "window.__entencenterNativeInsets=$latest;window.dispatchEvent(new Event('entencenter-native-insets'));"
                    view.evaluateJavascript(js, null)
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
                    syncImmersiveSystemBarsOnMain()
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
                if (backLongPressTriggered) {
                    backLongPressTriggered = false
                    return
                }
                dispatchSingleStepBackToWebView(allowActivityExitFallback = true)
            }
        })

        ContextCompat.registerReceiver(
            this,
            mediaActionReceiver,
            IntentFilter(ACTION_MEDIA_CONTROL),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        mediaActionReceiverRegistered = true
        handleIncomingDeepLinkIntent(intent)

        updateDisplayInsetsSnapshot(0, 0, 0, 0)
        val appVersionMarker = "${BuildConfig.VERSION_CODE}:${BuildConfig.VERSION_NAME}"
        if (prefs().getString(KEY_LAST_LAUNCHED_APP_VERSION, null) != appVersionMarker) {
            runCatching { webView.clearCache(true) }
            prefs().edit().putString(KEY_LAST_LAUNCHED_APP_VERSION, appVersionMarker).apply()
        }
        webView.loadUrl("https://$APP_HOST/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingDeepLinkIntent(intent)
    }

    private fun handleIncomingDeepLinkIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme.equals("entencenter", ignoreCase = true) && data.host.equals("play", ignoreCase = true)) {
            val mediaId = data.getQueryParameter("mediaId")?.trim()?.takeIf { it.isNotEmpty() } ?: return
            val season = data.getQueryParameter("season")?.toIntOrNull()
            val episode = data.getQueryParameter("episode")?.toIntOrNull()
            val channelKey = data.getQueryParameter("channelKey")?.trim()?.takeIf { it.isNotEmpty() }
            val payloadObj = JSONObject().put("mediaId", mediaId)
            if (season != null && season > 0) payloadObj.put("season", season)
            if (episode != null && episode > 0) payloadObj.put("episode", episode)
            if (channelKey != null) payloadObj.put("channelKey", channelKey)

            pendingDeepLinkMediaId = mediaId
            pendingDeepLinkPayloadJson = payloadObj.toString()
            if (::webView.isInitialized && !isDestroyed && !isFinishing) {
                val payloadLit = payloadObj.toString()
                webView.post {
                    if (!isDestroyed && !isFinishing) {
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('entencenter-tv-deeplink',{detail:$payloadLit}));",
                            null
                        )
                    }
                }
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if ((videoPipEligible || nativeVideoActive) && isPipSupportedInternal()) {
            val alreadyInPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
            if (!alreadyInPip) {
                enterPictureInPictureInternal()
            }
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        syncImmersiveSystemBarsOnMain()
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('entencenter-native-pip-change',{detail:{inPip:$isInPictureInPictureMode}}));",
                        null
                    )
                }
            }
        }
    }

    private fun isPipSupportedInternal(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    private fun enterPictureInPictureInternal(): Boolean {
        if (!isPipSupportedInternal()) return false
        return runCatching {
            val builder = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                builder.setAutoEnterEnabled(videoPipEligible)
            }
            enterPictureInPictureMode(builder.build())
        }.getOrDefault(false)
    }

    private fun dispatchMediaSessionActionToWebView(action: String, positionSec: Double?) {
        if (!::webView.isInitialized || isDestroyed || isFinishing) return
        val obj = JSONObject().put("action", action)
        if (positionSec != null) obj.put("positionSec", positionSec)
        val payload = obj.toString()
        webView.post {
            if (!isDestroyed && !isFinishing) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('entencenter-media-session-action',{detail:$payload}));",
                    null
                )
            }
        }
    }

    private fun ensureMediaSession(): MediaSessionCompat {
        mediaSession?.let { return it }
        val session = MediaSessionCompat(this, "EntenCenterMediaSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    dispatchMediaSessionActionToWebView("play", null)
                }

                override fun onPause() {
                    dispatchMediaSessionActionToWebView("pause", null)
                }

                override fun onSkipToNext() {
                    dispatchMediaSessionActionToWebView("next", null)
                }

                override fun onSkipToPrevious() {
                    dispatchMediaSessionActionToWebView("prev", null)
                }

                override fun onSeekTo(pos: Long) {
                    dispatchMediaSessionActionToWebView("seek", maxOf(0L, pos) / 1000.0)
                }

                override fun onStop() {
                    dispatchMediaSessionActionToWebView("pause", null)
                }
            })
            isActive = true
        }
        mediaSession = session
        return session
    }

    private fun updateMediaSessionMetadataInternal(payloadJson: String) {
        val obj = try { JSONObject(payloadJson) } catch (_: Exception) { return }
        val mediaId = obj.optString("mediaId", "")
        val title = obj.optString("title", "EntenCenter").ifBlank { "EntenCenter" }
        val subtitle = obj.optString("subtitle", "")
        val isPlaying = obj.optBoolean("isPlaying", false)
        val posSec = obj.optDouble("positionSec", 0.0).coerceAtLeast(0.0)
        val posMs = (posSec * 1000.0).toLong().coerceAtLeast(0L)
        val durMs = (obj.optDouble("durationSec", 0.0) * 1000.0).toLong().coerceAtLeast(0L)

        val posSecRounded = posSec.toLong()
        val widgetSig = "$mediaId|$title|$subtitle|$isPlaying|$durMs"
        val isTvDevice = getCachedTvDeviceFlags().first
        val minWidgetPosStepSec = if (isTvDevice) 120L else 30L
        if (lastWidgetSyncSignature != widgetSig || kotlin.math.abs(posSecRounded - lastWidgetSyncPosSec) >= minWidgetPosStepSec) {
            lastWidgetSyncSignature = widgetSig
            lastWidgetSyncPosSec = posSecRounded
            runCatching { EntenWidgetStore.savePlayerState(applicationContext, payloadJson) }
        }

        mainHandler.post {
            if (isDestroyed || isFinishing) return@post
            val session = ensureMediaSession()
            val actions = PlaybackStateCompat.ACTION_PLAY or
                PlaybackStateCompat.ACTION_PAUSE or
                PlaybackStateCompat.ACTION_PLAY_PAUSE or
                PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
                PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
                PlaybackStateCompat.ACTION_SEEK_TO
            val state = PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(
                    if (isPlaying) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED,
                    posMs,
                    if (isPlaying) 1.0f else 0.0f
                )
                .build()
            session.setPlaybackState(state)

            val metaSig = "$mediaId|$title|$subtitle|$durMs"
            if (lastMediaMetaSignature != metaSig) {
                lastMediaMetaSignature = metaSig
                val metaBuilder = MediaMetadataCompat.Builder()
                    .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, subtitle.ifBlank { "EntenCenter NAS" })
                    .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durMs)
                session.setMetadata(metaBuilder.build())
            }
            val shouldSessionBeActive = isPlaying || backgroundAudioActive
            if (session.isActive != shouldSessionBeActive) {
                session.isActive = shouldSessionBeActive
            }

            val notifSig = if (!isPlaying && !backgroundAudioActive) "cancelled" else "$title|$subtitle|$isPlaying|$backgroundAudioActive"
            if (lastMediaNotifSignature == notifSig) {
                return@post
            }
            lastMediaNotifSignature = notifSig

            val notifMgr = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            if (!isPlaying && !backgroundAudioActive) {
                notifMgr?.cancel(MEDIA_NOTIFICATION_ID)
                return@post
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (notifMgr?.getNotificationChannel(MEDIA_CHANNEL_ID) == null) {
                    val channel = NotificationChannel(
                        MEDIA_CHANNEL_ID,
                        "EntenCenter Wiedergabe",
                        NotificationManager.IMPORTANCE_LOW
                    ).apply {
                        setShowBadge(false)
                    }
                    notifMgr?.createNotificationChannel(channel)
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                return@post
            }

            fun actionIntent(cmd: String, reqCode: Int): PendingIntent {
                val i = Intent(ACTION_MEDIA_CONTROL).setPackage(packageName).putExtra(EXTRA_MEDIA_CMD, cmd)
                return PendingIntent.getBroadcast(
                    this,
                    reqCode,
                    i,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }

            val openIntent = PendingIntent.getActivity(
                this,
                400,
                Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val builder = NotificationCompat.Builder(this, MEDIA_CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(subtitle.ifBlank { "EntenCenter Medienplayer" })
                .setContentIntent(openIntent)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(isPlaying)
                .setSilent(true)
                .addAction(android.R.drawable.ic_media_previous, "Zurück", actionIntent("prev", 401))
                .addAction(
                    if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                    if (isPlaying) "Pause" else "Play",
                    actionIntent(if (isPlaying) "pause" else "play", 402)
                )
                .addAction(android.R.drawable.ic_media_next, "Weiter", actionIntent("next", 403))
                .setStyle(
                    MediaStyle()
                        .setMediaSession(session.sessionToken)
                        .setShowActionsInCompactView(0, 1, 2)
                )

            runCatching {
                NotificationManagerCompat.from(this).notify(MEDIA_NOTIFICATION_ID, builder.build())
            }
        }
    }

    private fun syncTvWatchNextInternal(payloadJson: String): Boolean {
        val obj = try { JSONObject(payloadJson) } catch (_: Exception) { return false }
        if (!obj.has("items")) return false
        return GoogleTvHomeSyncWorker.enqueueWatchNextSync(applicationContext, payloadJson)
    }

    private fun syncTvHomeChannelsInternal(payloadJson: String): Boolean {
        val obj = try { JSONObject(payloadJson) } catch (_: Exception) { return false }
        if (!obj.has("channels")) return false
        return GoogleTvHomeSyncWorker.enqueueHomeChannelsSync(applicationContext, payloadJson)
    }

    private fun requestTvChannelConfirmationInternal(channelKey: String): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        val cleanKey = channelKey.trim()
        if (cleanKey.isEmpty()) return false
        val channelId = GoogleTvHomeSyncWorker.getChannelIdForKey(applicationContext, cleanKey)
        if (channelId == null || channelId <= 0L) {
            mainHandler.post {
                dispatchTvChannelApprovalEvent(
                    channelKey = cleanKey,
                    approved = false,
                    unsupportedSystemDialog = true,
                    reason = "missing_channel"
                )
            }
            return false
        }
        mainHandler.post {
            val intent = Intent(TvContractCompat.ACTION_REQUEST_CHANNEL_BROWSABLE).apply {
                putExtra(TvContractCompat.EXTRA_CHANNEL_ID, channelId)
            }
            val resolvedActivity = runCatching { intent.resolveActivity(packageManager) }.getOrNull()
            if (resolvedActivity != null) {
                runCatching {
                    pendingApprovalChannelKey = cleanKey
                    channelBrowsableLauncher.launch(intent)
                }.onFailure {
                    pendingApprovalChannelKey = ""
                    runCatching { TvContractCompat.requestChannelBrowsable(applicationContext, channelId) }
                    val approvedNow = isTvChannelBrowsableNow(channelId)
                    if (approvedNow) {
                        GoogleTvHomeSyncWorker.clearChannelDeclined(applicationContext, cleanKey)
                    }
                    dispatchTvChannelApprovalEvent(
                        channelKey = cleanKey,
                        approved = approvedNow,
                        unsupportedSystemDialog = !approvedNow,
                        reason = if (approvedNow) null else "launcher_unsupported"
                    )
                }
            } else {
                // Google TV LauncherX unterstützt den System-Dialog ACTION_REQUEST_CHANNEL_BROWSABLE häufig nicht direkt
                runCatching { TvContractCompat.requestChannelBrowsable(applicationContext, channelId) }
                val approvedNow = isTvChannelBrowsableNow(channelId)
                if (approvedNow) {
                    GoogleTvHomeSyncWorker.clearChannelDeclined(applicationContext, cleanKey)
                }
                dispatchTvChannelApprovalEvent(
                    channelKey = cleanKey,
                    approved = approvedNow,
                    unsupportedSystemDialog = !approvedNow,
                    reason = if (approvedNow) null else "launcher_unsupported"
                )
            }
        }
        return true
    }

    private fun cancelBackLongPressTimer() {
        backLongPressRunnable?.let { mainHandler.removeCallbacks(it) }
        backLongPressRunnable = null
    }

    private fun triggerQuickJumpToEntenTheke() {
        cancelBackLongPressTimer()
        if (customView != null) {
            hideCustomView()
        }
        if (nativeVideoActive || webMediaPlayerOpen || exoPlayer != null) {
            webMediaPlayerOpen = false
            immersivePlayerRequested = false
            stopNativeVideoPlaybackInternal(releaseInstance = true)
            syncImmersiveSystemBarsOnMain()
        }
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            val js =
                "try{document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();m.srcObject=null;m.removeAttribute('src');m.querySelectorAll('source').forEach(function(s){s.remove();});m.load();}catch(e){}});}catch(e){}" +
                    "window.dispatchEvent(new CustomEvent('entencenter-quick-jump-home',{detail:{source:'android-tv-back-long-press'}}));"
            webView.evaluateJavascript(js, null)
        }
    }

    private fun handleBackStopAndReleasePlayer(): Boolean {
        if (customView != null) {
            hideCustomView()
            return true
        }
        if (nativeVideoActive || webMediaPlayerOpen || exoPlayer != null) {
            webMediaPlayerOpen = false
            immersivePlayerRequested = false
            stopNativeVideoPlaybackInternal(releaseInstance = true)
            syncImmersiveSystemBarsOnMain()
            if (::webView.isInitialized && !isDestroyed && !isFinishing) {
                val js =
                    "try{document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();m.srcObject=null;m.removeAttribute('src');m.querySelectorAll('source').forEach(function(s){s.remove();});m.load();}catch(e){}});}catch(e){}" +
                        "window.dispatchEvent(new CustomEvent('entencenter-hardware-back',{detail:{releaseInstance:true}}));"
                webView.evaluateJavascript(js, null)
            }
            return true
        }
        return false
    }

    private fun dispatchSingleStepBackToWebView(allowActivityExitFallback: Boolean) {
        if (customView != null) {
            hideCustomView()
            return
        }
        if (!::webView.isInitialized || isDestroyed || isFinishing) {
            if (allowActivityExitFallback && !isFinishing) {
                finish()
            }
            return
        }
        val js =
            "(function(){try{if(typeof window.__entencenterHandleTvBackStep==='function'){return Boolean(window.__entencenterHandleTvBackStep());}}catch(e){}return false;})()"
        webView.evaluateJavascript(js) { rawResult ->
            if (isDestroyed || isFinishing) return@evaluateJavascript
            val handled = rawResult?.trim() == "true"
            if (!handled && allowActivityExitFallback) {
                val isTvDevice = getCachedTvDeviceFlags().first
                if (!isTvDevice && ::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val isTvDevice = getCachedTvDeviceFlags().first
        val isTvBackKey =
            event.keyCode == KeyEvent.KEYCODE_BACK ||
                (isTvDevice && event.keyCode == KeyEvent.KEYCODE_ESCAPE)

        if (isTvBackKey && isTvDevice) {
            if (!tvBackLongPressEnabled) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    if (event.repeatCount == 0) {
                        cancelBackLongPressTimer()
                        backKeyDownTracking = false
                        backLongPressTriggered = false
                        dispatchSingleStepBackToWebView(allowActivityExitFallback = true)
                    }
                    return true
                } else if (event.action == KeyEvent.ACTION_UP) {
                    cancelBackLongPressTimer()
                    backKeyDownTracking = false
                    backLongPressTriggered = false
                    return true
                }
            }
            val longPressTimeoutMs = 280L
            if (event.action == KeyEvent.ACTION_DOWN) {
                if (event.repeatCount == 0) {
                    cancelBackLongPressTimer()
                    backKeyDownTracking = true
                    backLongPressTriggered = false
                    val runnable = Runnable {
                        if (backKeyDownTracking && !backLongPressTriggered && !isDestroyed && !isFinishing) {
                            backLongPressTriggered = true
                            triggerQuickJumpToEntenTheke()
                        }
                    }
                    backLongPressRunnable = runnable
                    mainHandler.postDelayed(runnable, longPressTimeoutMs)
                    return true
                } else {
                    if (backLongPressTriggered) {
                        return true
                    }
                    if (
                        backKeyDownTracking &&
                        (event.isLongPress || (event.eventTime - event.downTime) >= longPressTimeoutMs)
                    ) {
                        backLongPressTriggered = true
                        triggerQuickJumpToEntenTheke()
                    }
                    return true
                }
            } else if (event.action == KeyEvent.ACTION_UP) {
                val wasLongPress = backLongPressTriggered
                cancelBackLongPressTimer()
                backKeyDownTracking = false
                backLongPressTriggered = false
                if (!wasLongPress) {
                    dispatchSingleStepBackToWebView(allowActivityExitFallback = true)
                }
                return true
            }
        } else if (
            event.action == KeyEvent.ACTION_DOWN &&
            event.repeatCount == 0 &&
            event.keyCode == KeyEvent.KEYCODE_ESCAPE &&
            customView != null
        ) {
            hideCustomView()
            return true
        }

        if (
            event.action == KeyEvent.ACTION_DOWN &&
            event.repeatCount == 0 &&
            event.keyCode == KeyEvent.KEYCODE_MEDIA_STOP
        ) {
            if (handleBackStopAndReleasePlayer()) {
                return true
            }
        }
        if (
            event.action == KeyEvent.ACTION_DOWN &&
            (webMediaPlayerOpen || nativeVideoActive)
        ) {
            val mediaAction = when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "play_pause"
                KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
                KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "fast_forward"
                KeyEvent.KEYCODE_MEDIA_REWIND -> "rewind"
                KeyEvent.KEYCODE_MEDIA_NEXT -> "next"
                else -> null
            }
            if (mediaAction != null) {
                if (::webView.isInitialized && !isDestroyed && !isFinishing) {
                    val lit = JSONObject.quote(mediaAction)
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('entencenter-media-key',{detail:{action:$lit}}));",
                        null
                    )
                }
                return true
            }
        }

        val isDpadDirectional =
            event.keyCode == KeyEvent.KEYCODE_DPAD_UP ||
                event.keyCode == KeyEvent.KEYCODE_DPAD_DOWN ||
                event.keyCode == KeyEvent.KEYCODE_DPAD_LEFT ||
                event.keyCode == KeyEvent.KEYCODE_DPAD_RIGHT
        if (
            isTvDevice &&
            customView == null &&
            ::webView.isInitialized &&
            webView.visibility == View.VISIBLE &&
            (isDpadDirectional || event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER)
        ) {
            val dpadBit = when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> 1
                KeyEvent.KEYCODE_DPAD_DOWN -> 2
                KeyEvent.KEYCODE_DPAD_LEFT -> 4
                KeyEvent.KEYCODE_DPAD_RIGHT -> 8
                else -> 16
            }
            if (event.action == KeyEvent.ACTION_DOWN) {
                val nowUptime = SystemClock.uptimeMillis()
                val eventAgeMs = nowUptime - event.eventTime
                if (event.repeatCount > 0) {
                    if (eventAgeMs > 160L) {
                        suppressedTvDpadUpMask = suppressedTvDpadUpMask or dpadBit
                        return true
                    }
                    if (event.keyCode == lastTvDpadKeyCode && (event.eventTime - lastTvDpadRepeatTimeMs) < 48L) {
                        suppressedTvDpadUpMask = suppressedTvDpadUpMask or dpadBit
                        return true
                    }
                } else if (isDpadDirectional && eventAgeMs > 320L) {
                    // Drop stale queued directional taps accumulated during heavy frames so focus never overshoots.
                    suppressedTvDpadUpMask = suppressedTvDpadUpMask or dpadBit
                    return true
                }
                suppressedTvDpadUpMask = suppressedTvDpadUpMask and dpadBit.inv()
                lastTvDpadKeyCode = event.keyCode
                lastTvDpadRepeatTimeMs = event.eventTime
                if (!webView.hasFocus()) {
                    webView.requestFocus()
                }
            } else if (event.action == KeyEvent.ACTION_UP) {
                if ((suppressedTvDpadUpMask and dpadBit) != 0) {
                    suppressedTvDpadUpMask = suppressedTvDpadUpMask and dpadBit.inv()
                    return true
                }
            }
            return webView.dispatchKeyEvent(event)
        }
        if (
            event.action == KeyEvent.ACTION_DOWN &&
            customView == null &&
            ::webView.isInitialized &&
            !webView.hasFocus() &&
            (isDpadDirectional || event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER)
        ) {
            webView.requestFocus()
        }
        return super.dispatchKeyEvent(event)
    }

    private var lastTvDpadKeyCode: Int = 0
    private var lastTvDpadRepeatTimeMs: Long = 0L
    private var suppressedTvDpadUpMask: Int = 0

    private fun dispatchAppLifecycleToWebView(phase: String) {
        if (!::webView.isInitialized || isDestroyed) return
        val safePhase = when (phase) {
            "background", "closing", "foreground" -> phase
            else -> return
        }
        if (safePhase != "foreground" && lastDispatchedLifecyclePhase == safePhase) {
            return
        }
        lastDispatchedLifecyclePhase = safePhase
        val mediaActionJs = when (safePhase) {
            "background" -> {
                if (backgroundAudioActive) {
                    "try{document.querySelectorAll('video').forEach(function(m){try{m.pause();}catch(e){}});}catch(e){}"
                } else {
                    "try{document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();}catch(e){}});}catch(e){}"
                }
            }
            "closing" -> "try{document.querySelectorAll('video,audio').forEach(function(m){try{m.pause();m.removeAttribute('src');m.load();}catch(e){}});}catch(e){}"
            else -> ""
        }
        val js = "${mediaActionJs}window.dispatchEvent(new CustomEvent('entencenter-app-lifecycle',{detail:{phase:'$safePhase'}}));"
        runCatching {
            webView.post {
                if (::webView.isInitialized && !isDestroyed) {
                    runCatching { webView.evaluateJavascript(js, null) }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            runCatching { webView.onResume() }
        }
        syncImmersiveSystemBarsOnMain()
        dispatchAppLifecycleToWebView("foreground")
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && isImmersivePlayerActive()) {
            syncImmersiveSystemBarsOnMain()
        }
    }

    override fun onPause() {
        super.onPause()
        cancelBackLongPressTimer()
        backKeyDownTracking = false
        backLongPressTriggered = false
        val inPipNow = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        if (!isChangingConfigurations && !inPipNow) {
            if (isFinishing) {
                webMediaPlayerOpen = false
                if (nativeVideoActive) {
                    runCatching { stopNativeVideoPlaybackInternal() }
                }
                dispatchAppLifecycleToWebView("closing")
            } else {
                if (nativeVideoActive) {
                    runCatching {
                        exoPlayer?.playWhenReady = false
                        exoPlayer?.pause()
                        dispatchNativePlayerState()
                    }
                }
                dispatchAppLifecycleToWebView("background")
            }
        }
    }

    override fun onStop() {
        super.onStop()
        val inPipNow = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode
        if (!isChangingConfigurations && !inPipNow) {
            if (isFinishing) {
                webMediaPlayerOpen = false
                if (nativeVideoActive) {
                    runCatching { stopNativeVideoPlaybackInternal() }
                }
                dispatchAppLifecycleToWebView("closing")
                if (::webView.isInitialized) {
                    runCatching { webView.onPause() }
                }
            } else {
                if (nativeVideoActive) {
                    runCatching {
                        exoPlayer?.playWhenReady = false
                        exoPlayer?.pause()
                        dispatchNativePlayerState()
                    }
                }
                dispatchAppLifecycleToWebView("background")
                if (!backgroundAudioActive && ::webView.isInitialized) {
                    runCatching { webView.onPause() }
                }
            }
        }
    }

    override fun onDestroy() {
        isMainActivityAlive = false
        runCatching { EntenWidgetStore.setOptimisticPlaying(applicationContext, false) }
        cancelBackLongPressTimer()
        backKeyDownTracking = false
        backLongPressTriggered = false
        pendingInsetsRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingInsetsRunnable = null
        webMediaPlayerOpen = false
        backgroundAudioActive = false
        if (mediaActionReceiverRegistered) {
            runCatching { unregisterReceiver(mediaActionReceiver) }
            mediaActionReceiverRegistered = false
        }
        runCatching {
            mediaSession?.isActive = false
            mediaSession?.release()
        }
        mediaSession = null
        runCatching {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            nm?.cancel(MEDIA_NOTIFICATION_ID)
        }
        if (!isChangingConfigurations) {
            runCatching { stopNativeVideoPlaybackInternal() }
        }
        runCatching { nasBridgeIoExecutor.shutdownNow() }
        runCatching { castConnectExecutor.shutdownNow() }
        runCatching { releaseNativeExoPlayer() }
        runCatching { localProxyServer.stop() }
        runCatching { chromecastHelper.destroy() }
        runCatching { networkToolsHelper.destroy() }
        if (::webView.isInitialized) {
            runCatching {
                webView.onPause()
                webView.stopLoading()
                webView.loadUrl("about:blank")
                webView.destroy()
            }
        }
        super.onDestroy()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_MODERATE || level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL) {
            val clearWebCache =
                level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE ||
                    level == ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
            mainHandler.post {
                if (!isDestroyed && !isFinishing) {
                    if (clearWebCache && ::webView.isInitialized) {
                        runCatching { webView.clearCache(false) }
                    }
                    if (!nativeVideoActive && exoPlayer != null) {
                        runCatching { releaseNativeExoPlayer() }
                    }
                }
            }
        }
    }

    private inner class LanTrustHttpDataSourceFactory : HttpDataSource.Factory {
        private val defaultProps = mutableMapOf<String, String>()

        override fun createDataSource(): HttpDataSource {
            val snapshot = synchronized(defaultProps) { HashMap(defaultProps) }
            return LanTrustHttpDataSource(snapshot)
        }

        override fun setDefaultRequestProperties(
            defaultRequestProperties: Map<String, String>
        ): HttpDataSource.Factory {
            synchronized(defaultProps) {
                defaultProps.clear()
                defaultProps.putAll(defaultRequestProperties)
            }
            return this
        }
    }

    private inner class LanTrustHttpDataSource(
        initialProps: Map<String, String>
    ) : BaseDataSource(/* isNetwork = */ true), HttpDataSource {

        private val requestProps = mutableMapOf<String, String>().apply { putAll(initialProps) }
        private var currentDataSpec: DataSpec? = null
        private var connection: HttpURLConnection? = null
        private var inputStream: InputStream? = null
        private var opened = false
        private var currentResponseCode = -1
        private var currentResponseHeaders: Map<String, List<String>> = emptyMap()
        private var currentUri: Uri? = null
        private var bytesToSkip = 0L
        private var bytesToRead = 0L
        private var bytesRead = 0L
        private var skipBuf: ByteArray? = null

        override fun setRequestProperty(name: String, value: String) {
            synchronized(requestProps) { requestProps[name] = value }
        }

        override fun clearRequestProperty(name: String) {
            synchronized(requestProps) { requestProps.remove(name) }
        }

        override fun clearAllRequestProperties() {
            synchronized(requestProps) { requestProps.clear() }
        }

        override fun getResponseCode(): Int = currentResponseCode

        override fun getResponseHeaders(): Map<String, List<String>> = currentResponseHeaders

        override fun getUri(): Uri? = currentUri

        override fun open(dataSpec: DataSpec): Long {
            currentDataSpec = dataSpec
            bytesToSkip = 0L
            bytesToRead = 0L
            bytesRead = 0L
            transferInitializing(dataSpec)

            var url = try {
                URL(dataSpec.uri.toString())
            } catch (e: Exception) {
                throw HttpDataSource.HttpDataSourceException.createForIOException(
                    IOException("Ungültige Medien-URL: ${dataSpec.uri}", e),
                    dataSpec,
                    HttpDataSource.HttpDataSourceException.TYPE_OPEN
                )
            }

            val propsSnapshot = synchronized(requestProps) { HashMap(requestProps) }
            val method = when (dataSpec.httpMethod) {
                DataSpec.HTTP_METHOD_HEAD -> "HEAD"
                DataSpec.HTTP_METHOD_POST -> "POST"
                else -> "GET"
            }

            var finalConn: HttpURLConnection? = null
            var code = -1
            try {
                for (redirectHop in 0..5) {
                    val conn = (url.openConnection() as HttpURLConnection).apply {
                        configureHttpUrlConnectionTrust(this)
                        connectTimeout = 15000
                        readTimeout = 45000
                        instanceFollowRedirects = false
                        useCaches = false
                        requestMethod = method
                        setRequestProperty("User-Agent", "EntenCenter-Android/1.0")
                        setRequestProperty("Accept-Encoding", "identity")
                        for ((k, v) in propsSnapshot) {
                            setRequestProperty(k, v)
                        }
                        for ((k, v) in dataSpec.httpRequestHeaders) {
                            setRequestProperty(k, v)
                        }
                        val lengthUnset = C.LENGTH_UNSET.toLong()
                        if (dataSpec.position != 0L || dataSpec.length != lengthUnset) {
                            val rangeStart = dataSpec.position
                            val rangeEnd = if (dataSpec.length != lengthUnset) {
                                rangeStart + dataSpec.length - 1L
                            } else {
                                null
                            }
                            setRequestProperty(
                                "Range",
                                if (rangeEnd != null) "bytes=$rangeStart-$rangeEnd" else "bytes=$rangeStart-"
                            )
                        }
                    }

                    conn.connect()
                    code = conn.responseCode
                    if (code in listOf(301, 302, 303, 307, 308)) {
                        val location = conn.getHeaderField("Location")
                        conn.disconnect()
                        if (location.isNullOrBlank() || redirectHop == 5) {
                            throw HttpDataSource.HttpDataSourceException(
                                IOException("Zu viele Weiterleitungen ($code) bei $url"),
                                dataSpec,
                                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                                HttpDataSource.HttpDataSourceException.TYPE_OPEN
                            )
                        }
                        url = URL(url, location)
                        continue
                    }
                    finalConn = conn
                    break
                }
            } catch (e: HttpDataSource.HttpDataSourceException) {
                closeConnectionQuietly()
                throw e
            } catch (e: IOException) {
                closeConnectionQuietly()
                throw HttpDataSource.HttpDataSourceException.createForIOException(
                    e,
                    dataSpec,
                    HttpDataSource.HttpDataSourceException.TYPE_OPEN
                )
            }

            val conn = finalConn ?: throw HttpDataSource.HttpDataSourceException(
                IOException("Keine HTTP-Verbindung hergestellt für $url"),
                dataSpec,
                PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED,
                HttpDataSource.HttpDataSourceException.TYPE_OPEN
            )

            connection = conn
            currentResponseCode = code
            currentResponseHeaders = conn.headerFields ?: emptyMap()
            currentUri = Uri.parse(conn.url.toString())

            if (code == 416) {
                closeConnectionQuietly()
                throw DataSourceException(PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE)
            }
            if (code !in 200..299) {
                val msg = conn.responseMessage ?: ""
                closeConnectionQuietly()
                throw HttpDataSource.HttpDataSourceException(
                    IOException("HTTP $code $msg ($url)".trim()),
                    dataSpec,
                    PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS,
                    HttpDataSource.HttpDataSourceException.TYPE_OPEN
                )
            }

            if (code == 200 && dataSpec.position > 0L) {
                bytesToSkip = dataSpec.position
            }

            val headerLen = conn.getHeaderField("Content-Length")?.toLongOrNull()
                ?: parseContentRangeLength(conn.getHeaderField("Content-Range"))
                ?: -1L
            val lengthUnset = C.LENGTH_UNSET.toLong()
            bytesToRead = when {
                dataSpec.length != lengthUnset -> dataSpec.length
                headerLen >= 0L -> if (code == 200 && dataSpec.position > 0L) {
                    (headerLen - dataSpec.position).coerceAtLeast(0L)
                } else {
                    headerLen
                }
                else -> lengthUnset
            }

            try {
                val isLoopback = currentUri?.host?.let {
                    it == "127.0.0.1" || it.equals("localhost", ignoreCase = true)
                } == true
                inputStream = BufferedInputStream(conn.inputStream, if (isLoopback) 32768 else 131072)
            } catch (e: IOException) {
                closeConnectionQuietly()
                throw HttpDataSource.HttpDataSourceException.createForIOException(
                    e,
                    dataSpec,
                    HttpDataSource.HttpDataSourceException.TYPE_OPEN
                )
            }

            opened = true
            transferStarted(dataSpec)
            return bytesToRead
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (length == 0) return 0
            val stream = inputStream ?: return C.RESULT_END_OF_INPUT
            val spec = currentDataSpec
            try {
                if (bytesToSkip > 0L) {
                    val buf = skipBuf ?: ByteArray(65536).also { skipBuf = it }
                    while (bytesToSkip > 0L) {
                        if (Thread.currentThread().isInterrupted) {
                            throw InterruptedIOException()
                        }
                        val toRead = minOf(bytesToSkip, buf.size.toLong()).toInt()
                        val read = stream.read(buf, 0, toRead)
                        if (read == -1) {
                            throw HttpDataSource.HttpDataSourceException(
                                IOException("Unerwartetes Stream-Ende beim Überspringen"),
                                spec ?: DataSpec(Uri.EMPTY),
                                PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE,
                                HttpDataSource.HttpDataSourceException.TYPE_READ
                            )
                        }
                        bytesToSkip -= read.toLong()
                        bytesTransferred(read)
                    }
                }

                val lengthUnset = C.LENGTH_UNSET.toLong()
                val readLen = if (bytesToRead != lengthUnset) {
                    val remaining = bytesToRead - bytesRead
                    if (remaining <= 0L) return C.RESULT_END_OF_INPUT
                    minOf(length.toLong(), remaining).toInt()
                } else {
                    length
                }

                val read = stream.read(buffer, offset, readLen)
                if (read == -1) return C.RESULT_END_OF_INPUT
                bytesRead += read.toLong()
                bytesTransferred(read)
                return read
            } catch (e: HttpDataSource.HttpDataSourceException) {
                throw e
            } catch (e: IOException) {
                throw HttpDataSource.HttpDataSourceException.createForIOException(
                    e,
                    spec ?: DataSpec(Uri.EMPTY),
                    HttpDataSource.HttpDataSourceException.TYPE_READ
                )
            }
        }

        override fun close() {
            currentDataSpec = null
            currentUri = null
            currentResponseCode = -1
            currentResponseHeaders = emptyMap()
            closeConnectionQuietly()
            if (opened) {
                opened = false
                transferEnded()
            }
        }

        private fun closeConnectionQuietly() {
            try { inputStream?.close() } catch (_: Exception) {}
            inputStream = null
            try { connection?.disconnect() } catch (_: Exception) {}
            connection = null
        }

        private fun parseContentRangeLength(header: String?): Long? {
            if (header.isNullOrBlank()) return null
            val match = Regex("bytes\\s+(\\d+)-(\\d+)/(\\d+|\\*)", RegexOption.IGNORE_CASE).find(header)
                ?: return null
            val start = match.groupValues.getOrNull(1)?.toLongOrNull() ?: return null
            val end = match.groupValues.getOrNull(2)?.toLongOrNull() ?: return null
            return if (end >= start) (end - start + 1L) else null
        }
    }

    private fun buildMediaItemForNativePlayback(url: String, mimeType: String?): MediaItem {
        val builder = MediaItem.Builder().setUri(url)
        val normalized = mimeType?.trim()?.lowercase(Locale.US)
        // Progressive Formate (MP4/MKV/MOV/TS/AVI) bewusst per DefaultExtractorsFactory sniffen lassen;
        // expliziten MIME-Typ nur für adaptive Streams setzen.
        if (normalized in setOf(
                MimeTypes.APPLICATION_M3U8,
                "application/x-mpegurl",
                MimeTypes.APPLICATION_MPD,
                MimeTypes.APPLICATION_SS
            )
        ) {
            builder.setMimeType(normalized)
        }
        return builder.build()
    }

    private fun ensureExoPlayerOnMain(preferSoftware: Boolean = exoPreferSoftwareRenderers): ExoPlayer {
        val existing = exoPlayer
        if (existing != null && exoPreferSoftwareRenderers == preferSoftware) {
            return existing
        }
        if (existing != null) {
            runCatching {
                existing.stop()
                existing.release()
            }
            exoPlayer = null
        }
        exoPreferSoftwareRenderers = preferSoftware

        val httpFactory = LanTrustHttpDataSourceFactory()
        val dataSourceFactory: DataSource.Factory = DefaultDataSource.Factory(this, httpFactory)
        val extractorsFactory = DefaultExtractorsFactory()
            .setConstantBitrateSeekingEnabled(true)
            .setMp4ExtractorFlags(Mp4Extractor.FLAG_WORKAROUND_IGNORE_EDIT_LISTS)
        val mediaSourceFactory = DefaultMediaSourceFactory(dataSourceFactory, extractorsFactory)

        val renderersFactory = NextRenderersFactory(this)
            .setExtensionRendererMode(
                if (preferSoftware) {
                    DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
                } else {
                    DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
                }
            )
            .setEnableDecoderFallback(true)

        val trackSelector = DefaultTrackSelector(this).apply {
            parameters = buildUponParameters()
                .setExceedVideoConstraintsIfNecessary(true)
                .setExceedAudioConstraintsIfNecessary(true)
                .setExceedRendererCapabilitiesIfNecessary(true)
                .setAllowVideoMixedMimeTypeAdaptiveness(true)
                .setAllowVideoNonSeamlessAdaptiveness(true)
                .setTunnelingEnabled(false)
                .build()
        }

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        val (isTvDevice, _, _) = getCachedTvDeviceFlags()
        val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val isLowRam = activityManager?.isLowRamDevice == true
        val memClassMb = activityManager?.memoryClass ?: 256
        val minBufMs = when {
            isLowRam -> 10_000
            isTvDevice -> 12_000
            else -> 15_000
        }
        val maxBufMs = when {
            isLowRam -> 22_000
            isTvDevice -> 26_000
            else -> 42_000
        }
        val playBufMs = 1_500
        val rebufMs = if (isTvDevice && !isLowRam) 3_000 else 3_000
        val targetBufferBytes = when {
            isLowRam -> 14 * 1024 * 1024
            isTvDevice -> (if (memClassMb >= 256) 20 else 14) * 1024 * 1024
            else -> 32 * 1024 * 1024
        }
        val backBufMs = when {
            isLowRam -> 0
            isTvDevice -> 2_000
            else -> 8_000
        }
        val segmentSizeBytes = if (isTvDevice || isLowRam) 32 * 1024 else C.DEFAULT_BUFFER_SEGMENT_SIZE

        val loadControl = DefaultLoadControl.Builder()
            .setAllocator(DefaultAllocator(true, segmentSizeBytes))
            .setBufferDurationsMs(minBufMs, maxBufMs, playBufMs, rebufMs)
            .setTargetBufferBytes(targetBufferBytes)
            .setPrioritizeTimeOverSizeThresholds(false)
            .setBackBuffer(backBufMs, false)
            .build()

        val created = ExoPlayer.Builder(this, renderersFactory)
            .setTrackSelector(trackSelector)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build().apply {
            setSeekParameters(SeekParameters.CLOSEST_SYNC)
            videoScalingMode = C.VIDEO_SCALING_MODE_SCALE_TO_FIT
            setVideoSurfaceView(nativeSurfaceView)
            addListener(object : Player.Listener {
                override fun onVideoSizeChanged(videoSize: VideoSize) {
                    if (videoSize.width > 0 && videoSize.height > 0) {
                        val ratio = (videoSize.width * videoSize.pixelWidthHeightRatio) / videoSize.height.toFloat()
                        if (ratio > 0f && ratio.isFinite()) {
                            nativeAspectFrame.setAspectRatio(ratio)
                        }
                    }
                    dispatchNativePlayerState()
                }

                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (isPlaying || playbackState == Player.STATE_BUFFERING) {
                        startNativeProgressLoop()
                    } else {
                        stopNativeProgressLoop()
                    }
                    dispatchNativePlayerState()
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    if (playbackState == Player.STATE_ENDED && nativeVideoActive) {
                        stopNativeProgressLoop()
                        if (!nativeVideoEndedDispatched) {
                            nativeVideoEndedDispatched = true
                            dispatchNativePlayerState(ended = true)
                        }
                    } else if (nativeVideoActive && !(playbackState == Player.STATE_IDLE && nativeVideoErrorDispatched)) {
                        if (playbackState == Player.STATE_BUFFERING || isPlaying) {
                            startNativeProgressLoop()
                        } else {
                            stopNativeProgressLoop()
                        }
                        dispatchNativePlayerState()
                    }
                }

                override fun onTracksChanged(tracks: Tracks) {
                    refreshCachedTracksJson(tracks)
                    dispatchNativePlayerState(includeTracks = true)
                }

                override fun onPlayerError(error: PlaybackException) {
                    if (nativeVideoActive && !exoPreferSoftwareRenderers && !nativeSoftwareRetryAttempted && nativeVideoUrl.isNotBlank()) {
                        nativeSoftwareRetryAttempted = true
                        val resumeAtMs = maxOf(0L, currentPosition).takeIf { it > 1000L }
                            ?: (nativeCurrentResumeSec * 1000.0).toLong()
                        val retryUrl = nativeVideoUrl
                        val retryMime = nativeCurrentMimeType
                        mainHandler.post {
                            if (isDestroyed || isFinishing || !nativeVideoActive) return@post
                            val swPlayer = ensureExoPlayerOnMain(preferSoftware = true)
                            nativeVideoLastError = null
                            nativeVideoErrorDispatched = false
                            swPlayer.setMediaItem(buildMediaItemForNativePlayback(retryUrl, retryMime))
                            swPlayer.playbackParameters = PlaybackParameters(nativeCurrentRate)
                            swPlayer.volume = if (nativeCurrentMuted) 0f else nativeCurrentVolume
                            swPlayer.prepare()
                            if (resumeAtMs > 500L) {
                                swPlayer.seekTo(resumeAtMs)
                            }
                            swPlayer.playWhenReady = true
                            dispatchNativePlayerState(includeTracks = true)
                        }
                        return
                    }

                    val chain = mutableListOf<String>()
                    var cur: Throwable? = error
                    var depth = 0
                    while (cur != null && depth < 5) {
                        val msg = cur.localizedMessage?.trim()?.takeIf { it.isNotEmpty() }
                            ?: cur::class.java.simpleName
                        if (chain.lastOrNull() != msg) {
                            chain.add(msg)
                        }
                        cur = cur.cause
                        depth++
                    }
                    val detailed = chain.joinToString(" · ").ifBlank { error.errorCodeName }
                    nativeVideoLastError = detailed
                    nativeVideoErrorDispatched = true
                    dispatchNativePlayerState(errorMessage = detailed, includeTracks = true)
                }
            })
        }
        exoPlayer = created
        return created
    }

    private fun startNativeProgressLoop() {
        val player = exoPlayer
        val shouldPoll = nativeVideoActive &&
            !isDestroyed &&
            !isFinishing &&
            player != null &&
            (player.isPlaying || player.playbackState == Player.STATE_BUFFERING)
        if (!shouldPoll) {
            stopNativeProgressLoop()
            return
        }
        if (nativeProgressRunnable != null) return
        val isTvDevice = getCachedTvDeviceFlags().first
        val task = object : Runnable {
            override fun run() {
                val p = exoPlayer
                if (!nativeVideoActive || isDestroyed || isFinishing || p == null ||
                    (!p.isPlaying && p.playbackState != Player.STATE_BUFFERING)
                ) {
                    nativeProgressRunnable = null
                    return
                }
                dispatchNativePlayerState(includeTracks = false)
                val nextDelayMs = when {
                    p.playbackState == Player.STATE_BUFFERING -> 450L
                    isTvDevice && !nativeHudVisible -> 3000L
                    isTvDevice -> 850L
                    !nativeHudVisible -> 1500L
                    else -> 550L
                }
                mainHandler.postDelayed(this, nextDelayMs)
            }
        }
        nativeProgressRunnable = task
        mainHandler.postDelayed(task, if (isTvDevice) 750L else 500L)
    }

    private fun stopNativeProgressLoop() {
        nativeProgressRunnable?.let { mainHandler.removeCallbacks(it) }
        nativeProgressRunnable = null
    }

    private fun refreshCachedTracksJson(tracks: Tracks? = exoPlayer?.currentTracks) {
        val audioTracksJson = JSONArray()
        val subtitleTracksJson = JSONArray()
        tracks?.groups?.forEachIndexed { groupIdx, group ->
            when (group.type) {
                C.TRACK_TYPE_AUDIO -> {
                    for (trackIdx in 0 until group.length) {
                        val fmt = group.getTrackFormat(trackIdx)
                        val langName = fmt.language?.takeIf { it.isNotBlank() }?.let {
                            runCatching { Locale(it).displayLanguage }.getOrDefault(it)
                        }
                        val label = fmt.label?.takeIf { it.isNotBlank() }
                            ?: langName
                            ?: "Tonspur ${audioTracksJson.length() + 1}"
                        audioTracksJson.put(
                            JSONObject()
                                .put("groupIndex", groupIdx)
                                .put("trackIndex", trackIdx)
                                .put("label", label)
                                .put("selected", group.isTrackSelected(trackIdx))
                        )
                    }
                }
                C.TRACK_TYPE_TEXT -> {
                    for (trackIdx in 0 until group.length) {
                        val fmt = group.getTrackFormat(trackIdx)
                        val langName = fmt.language?.takeIf { it.isNotBlank() }?.let {
                            runCatching { Locale(it).displayLanguage }.getOrDefault(it)
                        }
                        val label = fmt.label?.takeIf { it.isNotBlank() }
                            ?: langName
                            ?: "Untertitel ${subtitleTracksJson.length() + 1}"
                        subtitleTracksJson.put(
                            JSONObject()
                                .put("groupIndex", groupIdx)
                                .put("trackIndex", trackIdx)
                                .put("label", label)
                                .put("selected", group.isTrackSelected(trackIdx))
                        )
                    }
                }
            }
        }
        cachedAudioTracksJson = audioTracksJson
        cachedSubtitleTracksJson = subtitleTracksJson
        val sig = "${audioTracksJson}|${subtitleTracksJson}"
        if (lastTracksSignature != sig) {
            lastTracksSignature = sig
            tracksRevision += 1
        }
    }

    private fun buildNativePlayerStateJsonObj(
        ended: Boolean = false,
        errorMessage: String? = nativeVideoLastError,
        includeTracks: Boolean = true
    ): JSONObject {
        val player = exoPlayer
        val durationMs = player?.duration ?: C.TIME_UNSET
        val durationSec = if (durationMs != C.TIME_UNSET && durationMs > 0L) durationMs / 1000.0 else 0.0
        val currentSec = if (player != null) maxOf(0L, player.currentPosition) / 1000.0 else 0.0
        val state = player?.playbackState ?: Player.STATE_IDLE
        val buffering = nativeVideoActive && (state == Player.STATE_BUFFERING || state == Player.STATE_IDLE) && errorMessage == null

        val obj = JSONObject()
            .put("active", nativeVideoActive)
            .put("url", nativeVideoUrl)
            .put("isPlaying", player?.isPlaying == true)
            .put("buffering", buffering)
            .put("currentSec", currentSec)
            .put("durationSec", durationSec)
            .put("videoWidth", player?.videoSize?.width ?: 0)
            .put("videoHeight", player?.videoSize?.height ?: 0)
            .put("ended", ended)
        if (includeTracks) {
            obj.put("audioTracks", cachedAudioTracksJson)
                .put("subtitleTracks", cachedSubtitleTracksJson)
        }
        if (!errorMessage.isNullOrBlank()) {
            obj.put("error", errorMessage)
        }
        return obj
    }

    private fun dispatchNativePlayerState(
        ended: Boolean = false,
        errorMessage: String? = nativeVideoLastError,
        includeTracks: Boolean = false
    ) {
        val rev = tracksRevision
        val attachTracks = includeTracks || rev != lastDispatchedTracksRevision
        if (attachTracks) {
            lastDispatchedTracksRevision = rev
        }
        val obj = buildNativePlayerStateJsonObj(
            ended = ended,
            errorMessage = errorMessage,
            includeTracks = attachTracks
        )
        val payload = obj.toString()
        lastNativePlayerStateJson = if (attachTracks) {
            payload
        } else if (payload.endsWith("}")) {
            StringBuilder(payload.length + 128)
                .append(payload, 0, payload.length - 1)
                .append(",\"audioTracks\":")
                .append(cachedAudioTracksJson.toString())
                .append(",\"subtitleTracks\":")
                .append(cachedSubtitleTracksJson.toString())
                .append('}')
                .toString()
        } else {
            payload
        }
        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            webView.post {
                if (!isDestroyed && !isFinishing) {
                    val js = "var s=$payload;window.__entencenterNativePlayerState=s;window.dispatchEvent(new CustomEvent('entencenter-native-player-state',{detail:s}));"
                    webView.evaluateJavascript(js, null)
                }
            }
        }
    }

    private fun isInPipModeCompat(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode

    private fun isImmersivePlayerActive(): Boolean =
        customView != null || (immersivePlayerRequested && !nativeMiniPlayerActive && !isInPipModeCompat())

    private fun syncImmersiveSystemBarsOnMain() {
        if (isDestroyed || isFinishing) return
        val immersive = isImmersivePlayerActive()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val lp = window.attributes
            val desiredCutoutMode = if (immersive) {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            } else {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT
            }
            if (lp.layoutInDisplayCutoutMode != desiredCutoutMode) {
                lp.layoutInDisplayCutoutMode = desiredCutoutMode
                window.attributes = lp
            }
        }
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            if (::rootContainer.isInitialized &&
                (rootContainer.paddingLeft != 0 ||
                    rootContainer.paddingTop != 0 ||
                    rootContainer.paddingRight != 0 ||
                    rootContainer.paddingBottom != 0)
            ) {
                rootContainer.setPadding(0, 0, 0, 0)
                updateDisplayInsetsSnapshot(0, 0, 0, 0)
            }
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars())
            if (::rootContainer.isInitialized) {
                ViewCompat.requestApplyInsets(rootContainer)
            }
        }
    }

    private fun updateKeepScreenOn(active: Boolean) {
        if (isDestroyed || isFinishing) return
        if (active) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    private fun resetNativeVideoBoundsOnMain() {
        val wasMini = nativeMiniPlayerActive
        nativeMiniPlayerActive = false
        if (::nativeSurfaceView.isInitialized) {
            nativeSurfaceView.setZOrderMediaOverlay(false)
        }
        if (::nativeVideoContainer.isInitialized) {
            nativeVideoContainer.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            nativeVideoContainer.elevation = 0f
        }
        if (::webView.isInitialized) {
            webView.bringToFront()
        }
        if (wasMini) {
            syncImmersiveSystemBarsOnMain()
        }
    }

    private fun stopNativeVideoPlaybackInternal(releaseInstance: Boolean = false) {
        nativeVideoActive = false
        resetNativeVideoBoundsOnMain()
        updateKeepScreenOn(webMediaPlayerOpen)
        nativeVideoUrl = ""
        nativeVideoLastError = null
        nativeVideoErrorDispatched = false
        nativeVideoEndedDispatched = false
        cachedAudioTracksJson = JSONArray()
        cachedSubtitleTracksJson = JSONArray()
        stopNativeProgressLoop()
        if (releaseInstance) {
            releaseNativeExoPlayer()
        } else {
            exoPlayer?.let { p ->
                p.playWhenReady = false
                p.stop()
                p.clearMediaItems()
            }
        }
        if (::nativeSurfaceView.isInitialized) {
            nativeSurfaceView.visibility = View.GONE
        }
        if (::nativeVideoContainer.isInitialized) {
            nativeVideoContainer.visibility = View.GONE
        }
        if (::webView.isInitialized) {
            webView.setBackgroundColor(Color.parseColor("#030818"))
        }
        if (::rootContainer.isInitialized) {
            rootContainer.setBackgroundColor(Color.parseColor("#030818"))
        }
        dispatchNativePlayerState()
    }

    private fun releaseNativeExoPlayer() {
        stopNativeProgressLoop()
        nativeVideoActive = false
        nativeVideoUrl = ""
        cachedAudioTracksJson = JSONArray()
        cachedSubtitleTracksJson = JSONArray()
        exoPlayer?.let { p ->
            runCatching {
                p.playWhenReady = false
                p.stop()
                p.clearMediaItems()
                if (::nativeSurfaceView.isInitialized) {
                    p.clearVideoSurfaceView(nativeSurfaceView)
                    nativeSurfaceView.visibility = View.GONE
                }
                p.release()
            }
        }
        exoPlayer = null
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
        val isImmutableHashedAsset = effectiveName.startsWith("assets/") && effectiveName != "index.html"
        val responseHeaders = if (isImmutableHashedAsset) {
            mapOf(
                "Cache-Control" to "public, max-age=31536000, immutable"
            )
        } else {
            mapOf(
                "Cache-Control" to "no-store, no-cache, must-revalidate, max-age=0",
                "Pragma" to "no-cache",
                "Expires" to "0"
            )
        }
        return WebResourceResponse(
            guessAssetMimeType(effectiveName),
            "UTF-8",
            200,
            "OK",
            responseHeaders,
            stream
        )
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

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        cachedTvDeviceFlags = null
        updateDisplayInsetsSnapshot(0, 0, 0, 0)
    }

    private fun getCachedTvDeviceFlags(): Triple<Boolean, Boolean, Boolean> {
        cachedTvDeviceFlags?.let { return it }
        return detectTvDeviceFlags().also { cachedTvDeviceFlags = it }
    }

    private fun detectTvDeviceFlags(): Triple<Boolean, Boolean, Boolean> {
        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
        val uiModeTv = uiModeManager?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
            (resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
        @Suppress("DEPRECATION")
        val hasLeanback = packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK) ||
            packageManager.hasSystemFeature("android.software.leanback_only") ||
            packageManager.hasSystemFeature(PackageManager.FEATURE_TELEVISION) ||
            packageManager.hasSystemFeature("android.hardware.type.television")
        val hasGoogleTvFeature = packageManager.hasSystemFeature("com.google.android.tv") ||
            runCatching {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo("com.google.android.apps.tv.launcherx", 0)
                true
            }.getOrDefault(false)
        val hasAndroidTvLauncher = runCatching {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo("com.google.android.tvlauncher", 0)
            true
        }.getOrDefault(false) || runCatching {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo("com.google.android.leanbacklauncher", 0)
            true
        }.getOrDefault(false)

        val modelAndDevice =
            "${Build.MANUFACTURER} ${Build.MODEL} ${Build.PRODUCT} ${Build.DEVICE} ${Build.HARDWARE}".lowercase(Locale.US)
        val modelGoogleTv = modelAndDevice.contains("google tv") ||
            modelAndDevice.contains("chromecast") ||
            modelAndDevice.contains("sabrina") ||
            modelAndDevice.contains("boreal") ||
            modelAndDevice.contains("kirkwood")
        val modelAndroidTv = modelAndDevice.contains("android tv") ||
            modelAndDevice.contains("shield") ||
            modelAndDevice.contains("bravia") ||
            modelAndDevice.contains("mibox") ||
            modelAndDevice.contains("mitv") ||
            modelAndDevice.contains("firetv") ||
            modelAndDevice.contains("aft") ||
            modelAndDevice.contains("dynalink") ||
            modelAndDevice.contains("onn") ||
            modelAndDevice.contains("tvbox")

        val hasTouchscreen = packageManager.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
        val isLandscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val hasDpadInput = runCatching {
            InputDevice.getDeviceIds().any { id ->
                val dev = InputDevice.getDevice(id) ?: return@any false
                !dev.isVirtual && (dev.sources and InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD
            }
        }.getOrDefault(false)

        val isTv = uiModeTv ||
            hasLeanback ||
            hasGoogleTvFeature ||
            hasAndroidTvLauncher ||
            modelGoogleTv ||
            modelAndroidTv ||
            (!hasTouchscreen && (isLandscape || hasDpadInput))
        val isGoogleTv = isTv && (hasGoogleTvFeature || modelGoogleTv)
        val isAndroidTv = isTv
        return Triple(isTv, isAndroidTv, isGoogleTv)
    }

    private fun updateDisplayInsetsSnapshot(topPx: Int, bottomPx: Int, leftPx: Int, rightPx: Int) {
        val dm = resources.displayMetrics
        val density = dm.density.coerceAtLeast(1f)
        val screenWidthPx = dm.widthPixels.coerceAtLeast(0)
        val screenHeightPx = dm.heightPixels.coerceAtLeast(0)
        val measuredW = if (::rootContainer.isInitialized && rootContainer.width > 0) rootContainer.width else screenWidthPx
        val measuredH = if (::rootContainer.isInitialized && rootContainer.height > 0) rootContainer.height else screenHeightPx
        val screenWidthDp = (measuredW / density).toInt()
        val screenHeightDp = (measuredH / density).toInt()
        val screenLayout = resources.configuration.screenLayout and Configuration.SCREENLAYOUT_SIZE_MASK
        val (isTv, isAndroidTv, isGoogleTv) = getCachedTvDeviceFlags()
        val isTablet = !isTv && screenLayout >= Configuration.SCREENLAYOUT_SIZE_LARGE
        val isTouch = packageManager.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)
        val deviceType = when {
            isTv -> "tv"
            isTablet -> "tablet"
            else -> "phone"
        }
        val payload = JSONObject()
            .put("isNativeApp", true)
            .put("isTv", isTv)
            .put("isAndroidTv", isAndroidTv)
            .put("isGoogleTv", isGoogleTv)
            .put("deviceType", deviceType)
            .put("isTablet", isTablet)
            .put("isTouch", isTouch)
            .put("nativeContainerPadded", true)
            .put("density", density.toDouble())
            .put("screenWidthPx", measuredW)
            .put("screenHeightPx", measuredH)
            .put("screenWidthDp", screenWidthDp)
            .put("screenHeightDp", screenHeightDp)
            .put("topInsetDp", (topPx / density).toInt())
            .put("bottomInsetDp", (bottomPx / density).toInt())
            .put("leftInsetDp", (leftPx / density).toInt())
            .put("rightInsetDp", (rightPx / density).toInt())
            .toString()
        if (payload == lastInsetsJson) {
            return
        }
        lastInsetsJson = payload

        if (::webView.isInitialized && !isDestroyed && !isFinishing) {
            pendingInsetsRunnable?.let { mainHandler.removeCallbacks(it) }
            val task = Runnable {
                pendingInsetsRunnable = null
                if (!isDestroyed && !isFinishing && ::webView.isInitialized) {
                    val latest = lastInsetsJson
                    val js = "window.__entencenterNativeInsets=$latest;window.dispatchEvent(new Event('entencenter-native-insets'));"
                    webView.evaluateJavascript(js, null)
                }
            }
            pendingInsetsRunnable = task
            mainHandler.postDelayed(task, 50L)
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
        syncImmersiveSystemBarsOnMain()
    }

    private fun prefs() = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val isoUtcFormatThreadLocal = ThreadLocal.withInitial {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
    }

    private fun nowIsoUtc(): String =
        (isoUtcFormatThreadLocal.get() ?: SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }).format(Date())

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

    private fun ensureCachedTlsSocketFactories(allowSelfSigned: Boolean, pem: String) {
        val key = "$allowSelfSigned|${pem.hashCode()}|${pem.length}"
        if (cachedTlsKey == key) return
        synchronized(this) {
            if (cachedTlsKey == key) return
            var customFactory: javax.net.ssl.SSLSocketFactory? = null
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
                                        if (!allowSelfSigned) throw e
                                    }
                                } else if (!allowSelfSigned) {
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
                        customFactory = ctx.socketFactory
                    }
                } catch (_: Exception) {
                }
            }
            var trustAllFactory: javax.net.ssl.SSLSocketFactory? = null
            if (allowSelfSigned) {
                try {
                    val trustAllLocal = arrayOf(object : X509TrustManager {
                        override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                        override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
                        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
                    })
                    val ctx = SSLContext.getInstance("TLS")
                    ctx.init(null, trustAllLocal, SecureRandom())
                    trustAllFactory = ctx.socketFactory
                } catch (_: Exception) {
                }
            }
            cachedCustomSocketFactory = customFactory
            cachedTrustAllSocketFactory = trustAllFactory
            cachedTlsKey = key
        }
    }

    private fun configureHttpUrlConnectionTrust(conn: HttpURLConnection) {
        if (conn !is HttpsURLConnection) return
        val allowSelfSigned = getAllowSelfSignedFlag()
        val pem = getSharedPem().trim()
        val host = conn.url?.host ?: ""
        val isLan = NasProtocolProbeHelper.isLocalLanTargetStrict(host, host)
        if (pem.isEmpty() && !(allowSelfSigned && isLan)) return

        ensureCachedTlsSocketFactories(allowSelfSigned && isLan, pem)
        val customFactory = cachedCustomSocketFactory
        if (customFactory != null) {
            conn.sslSocketFactory = customFactory
            if (isLan) {
                conn.hostnameVerifier = permissiveLanHostnameVerifier
            }
            return
        }
        val trustAllFactory = cachedTrustAllSocketFactory
        if (allowSelfSigned && isLan && trustAllFactory != null) {
            conn.sslSocketFactory = trustAllFactory
            conn.hostnameVerifier = permissiveLanHostnameVerifier
        }
    }

    @Keep
    inner class EntenCenterAndroidBridge {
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
        fun isTvDevice(): Boolean = getCachedTvDeviceFlags().first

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
        fun getTvBackLongPressEnabled(): Boolean = tvBackLongPressEnabled

        @Keep
        @JavascriptInterface
        fun setTvBackLongPressEnabled(enabled: Boolean): Boolean {
            tvBackLongPressEnabled = enabled
            prefs().edit().putBoolean(KEY_TV_BACK_LONG_PRESS_ENABLED, enabled).apply()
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
        fun deleteNasFile(requestJson: String?): String {
            val raw = requestJson ?: "{}"
            val req = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return if (isFritzProtocolRequest(req)) {
                FritzBoxSessionHelper.deleteFritzNasFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            } else {
                NasProtocolProbeHelper.deleteSmbFileJson(raw, getAllowSelfSignedFlag(), ::configureHttpUrlConnectionTrust)
            }
        }

        @Keep
        @JavascriptInterface
        fun startAsyncNasBridgeOp(callId: String?, op: String?, requestJson: String?): Boolean {
            val cleanCallId = callId?.trim() ?: ""
            val cleanOp = op?.trim() ?: ""
            if (cleanCallId.isEmpty() || cleanOp.isEmpty()) return false
            val raw = requestJson ?: "{}"
            nasBridgeIoExecutor.execute {
                val resultJson = try {
                    when (cleanOp) {
                        "readNasFile" -> readNasFile(raw)
                        "writeNasFile" -> writeNasFile(raw)
                        "deleteNasFile" -> deleteNasFile(raw)
                        "browseNasDirectories" -> browseNasDirectories(raw)
                        "browseFritzNasDirectories" -> browseFritzNasDirectories(raw)
                        else -> JSONObject().put("ok", false).put("error", "Unbekannte Bridge-Operation: $cleanOp").toString()
                    }
                } catch (e: Exception) {
                    JSONObject().put("ok", false).put("error", e.message ?: "Native Bridge-Fehler").toString()
                }
                if (::webView.isInitialized && !isDestroyed && !isFinishing) {
                    webView.post {
                        if (!isDestroyed && !isFinishing && ::webView.isInitialized) {
                            val idLit = JSONObject.quote(cleanCallId)
                            val resLit = JSONObject.quote(resultJson)
                            webView.evaluateJavascript(
                                "window.__entencenterResolveNasBridgeOp&&window.__entencenterResolveNasBridgeOp($idLit,$resLit);",
                                null
                            )
                        }
                    }
                }
            }
            return true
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

        @Keep
        @JavascriptInterface
        fun hasNativeInAppPlayer(): Boolean = true

        @Keep
        @JavascriptInterface
        fun getLocalMediaProxyBaseUrl(): String = localProxyServer.getLocalProxyBaseUrl()

        @Keep
        @JavascriptInterface
        fun startNativeVideoPlayback(requestJson: String?): Boolean {
            val req = try { JSONObject(requestJson ?: "{}") } catch (_: Exception) { JSONObject() }
            val url = req.optString("url", "").trim()
            if (url.isEmpty()) return false
            val startSec = req.optDouble("startSec", 0.0).coerceAtLeast(0.0)
            val playbackRate = req.optDouble("playbackRate", 1.0).toFloat().coerceIn(0.5f, 2.0f)
            val muted = req.optBoolean("muted", false)
            val volume = req.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f)
            val rawMime = req.optString("mimeType", "").trim().lowercase(Locale.US)
            val safeMime = rawMime.takeIf {
                it in setOf(
                    "video/mp4",
                    "video/x-matroska",
                    "video/webm",
                    "video/quicktime",
                    "video/3gpp",
                    "video/mp2t",
                    "audio/mpeg",
                    "audio/mp4",
                    "audio/flac",
                    "audio/ogg",
                    "application/vnd.apple.mpegurl",
                    "application/x-mpegurl"
                )
            }

            mainHandler.post {
                if (isDestroyed || isFinishing) return@post
                nativeSoftwareRetryAttempted = false
                nativeCurrentResumeSec = startSec
                nativeCurrentRate = playbackRate
                nativeCurrentMuted = muted
                nativeCurrentVolume = volume
                nativeCurrentMimeType = safeMime

                val player = ensureExoPlayerOnMain(preferSoftware = false)
                nativeVideoActive = true
                if (!nativeMiniPlayerActive) {
                    immersivePlayerRequested = true
                }
                updateKeepScreenOn(true)
                syncImmersiveSystemBarsOnMain()
                nativeVideoUrl = url
                nativeVideoLastError = null
                nativeVideoErrorDispatched = false
                nativeVideoEndedDispatched = false
                cachedAudioTracksJson = JSONArray()
                cachedSubtitleTracksJson = JSONArray()

                if (::nativeSurfaceView.isInitialized) {
                    nativeSurfaceView.visibility = View.VISIBLE
                }
                nativeVideoContainer.visibility = View.VISIBLE
                rootContainer.setBackgroundColor(Color.BLACK)
                webView.setBackgroundColor(Color.TRANSPARENT)
                if (!webView.hasFocus()) {
                    webView.requestFocus()
                }

                player.setMediaItem(buildMediaItemForNativePlayback(url, safeMime))
                player.playbackParameters = PlaybackParameters(playbackRate)
                player.volume = if (muted) 0f else volume
                player.prepare()
                if (startSec > 0.5) {
                    player.seekTo((startSec * 1000.0).toLong())
                }
                player.playWhenReady = true
                startNativeProgressLoop()
                dispatchNativePlayerState()
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun controlNativeVideoPlayback(requestJson: String?): Boolean {
            val req = try { JSONObject(requestJson ?: "{}") } catch (_: Exception) { JSONObject() }
            val action = req.optString("action", "").trim().lowercase(Locale.US)
            if (action.isEmpty()) return false

            mainHandler.post {
                if (isDestroyed || isFinishing) return@post
                when (action) {
                    "stop" -> stopNativeVideoPlaybackInternal(releaseInstance = false)
                    "release" -> stopNativeVideoPlaybackInternal(releaseInstance = true)
                    "play" -> {
                        exoPlayer?.playWhenReady = true
                        exoPlayer?.play()
                        dispatchNativePlayerState()
                    }
                    "pause" -> {
                        exoPlayer?.pause()
                        dispatchNativePlayerState()
                    }
                    "seek" -> {
                        val posSec = req.optDouble("positionSec", 0.0).coerceAtLeast(0.0)
                        exoPlayer?.seekTo((posSec * 1000.0).toLong())
                        dispatchNativePlayerState()
                    }
                    "rate" -> {
                        val rate = req.optDouble("playbackRate", 1.0).toFloat().coerceIn(0.5f, 2.0f)
                        exoPlayer?.playbackParameters = PlaybackParameters(rate)
                    }
                    "volume" -> {
                        val muted = req.optBoolean("muted", false)
                        val vol = req.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1f)
                        exoPlayer?.volume = if (muted) 0f else vol
                    }
                    "selectaudiotrack" -> {
                        val groupIdx = req.optInt("groupIndex", -1)
                        val trackIdx = req.optInt("trackIndex", -1)
                        val p = exoPlayer ?: return@post
                        val groups = p.currentTracks.groups
                        if (groupIdx in 0 until groups.size) {
                            val grp = groups[groupIdx]
                            p.trackSelectionParameters = p.trackSelectionParameters
                                .buildUpon()
                                .setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
                                .setOverrideForType(TrackSelectionOverride(grp.mediaTrackGroup, listOf(trackIdx.coerceAtLeast(0))))
                                .build()
                            dispatchNativePlayerState()
                        }
                    }
                    "hud" -> {
                        val nextVisible = req.optBoolean("visible", true)
                        if (nativeHudVisible != nextVisible) {
                            nativeHudVisible = nextVisible
                            if (nextVisible && nativeVideoActive) {
                                dispatchNativePlayerState(includeTracks = false)
                                stopNativeProgressLoop()
                                startNativeProgressLoop()
                            }
                        }
                    }
                    "selectsubtitletrack" -> {
                        val groupIdx = req.optInt("groupIndex", -1)
                        val trackIdx = req.optInt("trackIndex", -1)
                        val p = exoPlayer ?: return@post
                        if (groupIdx < 0) {
                            p.trackSelectionParameters = p.trackSelectionParameters
                                .buildUpon()
                                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                                .build()
                            dispatchNativePlayerState(includeTracks = true)
                        } else {
                            val groups = p.currentTracks.groups
                            if (groupIdx in 0 until groups.size) {
                                val grp = groups[groupIdx]
                                p.trackSelectionParameters = p.trackSelectionParameters
                                    .buildUpon()
                                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                                    .setOverrideForType(TrackSelectionOverride(grp.mediaTrackGroup, listOf(trackIdx.coerceAtLeast(0))))
                                    .build()
                                dispatchNativePlayerState(includeTracks = true)
                            }
                        }
                    }
                }
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun getNativeVideoPlaybackState(): String = lastNativePlayerStateJson

        @Keep
        @JavascriptInterface
        fun setInternalMediaPlayerOpen(open: Boolean) {
            webMediaPlayerOpen = open
            immersivePlayerRequested = open
            mainHandler.post {
                if (!isDestroyed && !isFinishing) {
                    updateKeepScreenOn(open || nativeVideoActive)
                    syncImmersiveSystemBarsOnMain()
                }
            }
            if (!open && (nativeVideoActive || exoPlayer != null)) {
                mainHandler.post {
                    if (!isDestroyed && !webMediaPlayerOpen && (nativeVideoActive || exoPlayer != null)) {
                        stopNativeVideoPlaybackInternal(releaseInstance = true)
                    }
                }
            }
        }

        @Keep
        @JavascriptInterface
        fun setFullscreenImmersiveMode(immersive: Boolean) {
            immersivePlayerRequested = immersive
            mainHandler.post {
                if (!isDestroyed && !isFinishing) {
                    syncImmersiveSystemBarsOnMain()
                }
            }
        }

        @Keep
        @JavascriptInterface
        fun setNativeMiniPlayerRect(
            active: Boolean,
            leftCss: Double,
            topCss: Double,
            widthCss: Double,
            heightCss: Double,
            vwCss: Double,
            vhCss: Double
        ) {
            mainHandler.post {
                if (isDestroyed || isFinishing) return@post
                if (!::nativeVideoContainer.isInitialized || !::webView.isInitialized) return@post
                if (!active || !nativeVideoActive) {
                    resetNativeVideoBoundsOnMain()
                    if (nativeVideoActive) {
                        rootContainer.setBackgroundColor(Color.BLACK)
                        webView.setBackgroundColor(Color.TRANSPARENT)
                    } else {
                        rootContainer.setBackgroundColor(Color.parseColor("#030818"))
                        webView.setBackgroundColor(Color.parseColor("#030818"))
                    }
                    syncImmersiveSystemBarsOnMain()
                    return@post
                }

                val webW = webView.width.coerceAtLeast(1)
                val webH = webView.height.coerceAtLeast(1)
                val safeVw = vwCss.coerceAtLeast(1.0)
                val safeVh = vhCss.coerceAtLeast(1.0)
                val pxW = ((widthCss / safeVw) * webW).toInt().coerceIn(120, webW)
                val pxH = ((heightCss / safeVh) * webH).toInt().coerceIn(68, webH)
                val pxLeft = ((leftCss / safeVw) * webW).toInt().coerceIn(0, (webW - pxW).coerceAtLeast(0))
                val pxTop = ((topCss / safeVh) * webH).toInt().coerceIn(0, (webH - pxH).coerceAtLeast(0))

                val wasMini = nativeMiniPlayerActive
                nativeMiniPlayerActive = true
                if (!wasMini) {
                    syncImmersiveSystemBarsOnMain()
                }
                rootContainer.setBackgroundColor(Color.parseColor("#030818"))
                webView.setBackgroundColor(Color.parseColor("#030818"))
                if (::nativeSurfaceView.isInitialized) {
                    nativeSurfaceView.setZOrderMediaOverlay(true)
                }
                nativeVideoContainer.layoutParams = FrameLayout.LayoutParams(pxW, pxH).apply {
                    gravity = Gravity.TOP or Gravity.START
                    leftMargin = pxLeft
                    topMargin = pxTop
                }
                nativeVideoContainer.elevation = 24f
                nativeVideoContainer.bringToFront()
            }
        }

        @Keep
        @JavascriptInterface
        fun captureNativeVideoFrame(): String {
            if (!nativeVideoActive || !::nativeSurfaceView.isInitialized) return ""
            var bitmap: Bitmap? = null
            val latch = CountDownLatch(1)
            mainHandler.post {
                val sv = nativeSurfaceView
                val w = sv.width
                val h = sv.height
                val surface = sv.holder?.surface
                if (w <= 0 || h <= 0 || surface == null || !surface.isValid) {
                    latch.countDown()
                    return@post
                }
                val targetBmp = try {
                    Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                } catch (_: Throwable) {
                    latch.countDown()
                    return@post
                }
                val requested = runCatching {
                    PixelCopy.request(
                        sv,
                        targetBmp,
                        { copyResult ->
                            if (copyResult == PixelCopy.SUCCESS) {
                                bitmap = targetBmp
                            } else {
                                targetBmp.recycle()
                            }
                            latch.countDown()
                        },
                        mainHandler
                    )
                    true
                }.getOrDefault(false)
                if (!requested) {
                    targetBmp.recycle()
                    latch.countDown()
                }
            }
            runCatching { latch.await(1500L, TimeUnit.MILLISECONDS) }
            val captured = bitmap ?: return ""
            return try {
                val maxW = 1920
                val maxH = 1080
                val scaled = if (captured.width > maxW || captured.height > maxH) {
                    val scale = minOf(maxW.toFloat() / captured.width, maxH.toFloat() / captured.height)
                    Bitmap.createScaledBitmap(
                        captured,
                        maxOf(1, (captured.width * scale).toInt()),
                        maxOf(1, (captured.height * scale).toInt()),
                        true
                    )
                } else {
                    captured
                }
                val baos = ByteArrayOutputStream()
                scaled.compress(Bitmap.CompressFormat.PNG, 100, baos)
                if (scaled !== captured) scaled.recycle()
                captured.recycle()
                "data:image/png;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            } catch (_: Exception) {
                ""
            }
        }

        @Keep
        @JavascriptInterface
        fun startNativeVoiceRecognition(lang: String?, requestId: String?): Boolean {
            val cleanLang = lang?.trim()?.takeIf { it.isNotEmpty() } ?: "de-DE"
            val reqId = requestId?.trim() ?: ""
            pendingVoiceRequestId = reqId
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, cleanLang)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, cleanLang)
                putExtra(RecognizerIntent.EXTRA_PROMPT, "Frag die Ente — Suche, Watchlist oder Playlist")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            }
            val launched = AtomicBoolean(false)
            val latch = CountDownLatch(1)
            mainHandler.post {
                val ok = runCatching {
                    voiceRecognitionLauncher.launch(intent)
                    true
                }.getOrDefault(false)
                launched.set(ok)
                latch.countDown()
            }
            runCatching { latch.await(1500L, TimeUnit.MILLISECONDS) }
            if (!launched.get()) {
                pendingVoiceRequestId = ""
            }
            return launched.get()
        }

        @Keep
        @JavascriptInterface
        fun isPictureInPictureSupported(): Boolean = isPipSupportedInternal()

        @Keep
        @JavascriptInterface
        fun enterPictureInPicture(): Boolean {
            if (!isPipSupportedInternal()) return false
            val ok = AtomicBoolean(false)
            val latch = CountDownLatch(1)
            mainHandler.post {
                ok.set(enterPictureInPictureInternal())
                latch.countDown()
            }
            runCatching { latch.await(1000L, TimeUnit.MILLISECONDS) }
            return ok.get()
        }

        @Keep
        @JavascriptInterface
        fun setVideoPipEligible(eligible: Boolean) {
            videoPipEligible = eligible
        }

        @Keep
        @JavascriptInterface
        fun setBackgroundAudioActive(active: Boolean) {
            backgroundAudioActive = active
            if (!active) {
                mainHandler.post {
                    runCatching {
                        mediaSession?.isActive = false
                        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                        nm?.cancel(MEDIA_NOTIFICATION_ID)
                    }
                }
            }
        }

        @Keep
        @JavascriptInterface
        fun updateMediaSessionMetadata(payloadJson: String?) {
            val clean = payloadJson?.trim() ?: return
            updateMediaSessionMetadataInternal(clean)
        }

        @Keep
        @JavascriptInterface
        fun syncTvWatchNext(payloadJson: String?): Boolean {
            val clean = payloadJson?.trim() ?: return false
            return syncTvWatchNextInternal(clean)
        }

        @Keep
        @JavascriptInterface
        fun syncTvHomeChannels(payloadJson: String?): Boolean {
            val clean = payloadJson?.trim() ?: return false
            return syncTvHomeChannelsInternal(clean)
        }

        @Keep
        @JavascriptInterface
        fun getTvHomeChannelsStatus(): String {
            return GoogleTvHomeSyncWorker.buildStatusJson(applicationContext)
        }

        @Keep
        @JavascriptInterface
        fun requestTvChannelConfirmation(channelKey: String?): Boolean {
            val clean = channelKey?.trim() ?: return false
            return requestTvChannelConfirmationInternal(clean)
        }

        @Keep
        @JavascriptInterface
        fun openTvLauncherHome(): Boolean {
            return runCatching {
                val homeIntent = Intent(Intent.ACTION_MAIN).apply {
                    addCategory(Intent.CATEGORY_HOME)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(homeIntent)
                true
            }.getOrDefault(false)
        }

        @Keep
        @JavascriptInterface
        fun consumePendingDeepLinkMediaId(): String {
            val valId = pendingDeepLinkMediaId ?: ""
            pendingDeepLinkMediaId = null
            return valId
        }

        @Keep
        @JavascriptInterface
        fun consumePendingDeepLinkPayload(): String {
            val raw = pendingDeepLinkPayloadJson ?: ""
            pendingDeepLinkPayloadJson = null
            pendingDeepLinkMediaId = null
            return raw
        }

        @Keep
        @JavascriptInterface
        fun createLocalTvRemoteSession(): String =
            localProxyServer.createTvRemoteSession()

        @Keep
        @JavascriptInterface
        fun pollLocalTvRemoteEvents(code: String?, afterSeq: Long): String =
            localProxyServer.pollTvRemoteEvents(code ?: "", afterSeq)

        @Keep
        @JavascriptInterface
        fun syncAndroidWidgets(payloadJson: String?): Boolean {
            val clean = payloadJson?.trim() ?: return false
            return EntenWidgetStore.saveSnapshot(applicationContext, clean)
        }

        @Keep
        @JavascriptInterface
        fun copyToClipboard(text: String?, label: String?): Boolean {
            val value = text ?: return false
            val clipLabel = label?.trim()?.takeIf { it.isNotEmpty() } ?: "EntenCenter"
            val copied = AtomicBoolean(false)
            val latch = CountDownLatch(1)
            mainHandler.post {
                runCatching {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText(clipLabel, value))
                        copied.set(true)
                    }
                }
                latch.countDown()
            }
            runCatching { latch.await(1000L, TimeUnit.MILLISECONDS) }
            return copied.get()
        }
    }
}
