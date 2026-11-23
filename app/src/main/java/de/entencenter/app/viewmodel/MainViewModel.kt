package de.entencenter.app.viewmodel

import android.annotation.SuppressLint
import android.content.Context
import android.location.LocationManager
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.entencenter.app.ChromecastBridgeHelper
import de.entencenter.app.data.EntenCenterRepository
import de.entencenter.app.data.InternetMediaRepository
import de.entencenter.app.data.OfflineDownloadManager
import de.entencenter.app.model.*
import de.entencenter.app.network.NetworkToolsHelper
import de.entencenter.app.ui.theme.AutoThemeEvaluation
import de.entencenter.app.ui.theme.AutoThemeEvaluator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class ActivePlaybackSession(
    val media: NasMediaItem,
    val episode: NasSeriesEpisode?,
    val streamUrl: String,
    val title: String,
    val subtitle: String,
    val mimeType: String,
    val isOfflinePlayback: Boolean = false
)

data class CastDeviceUi(
    val id: String,
    val name: String,
    val host: String,
    val port: Int,
    val model: String
)

data class CastSessionUi(
    val connected: Boolean = false,
    val deviceName: String? = null,
    val host: String? = null,
    val mediaLoaded: Boolean = false,
    val playerState: String = "IDLE"
)

class MainViewModel(
    private val appContext: Context,
    private val repo: EntenCenterRepository,
    private val internetMedia: InternetMediaRepository,
    private val networkTools: NetworkToolsHelper,
    private val chromecast: ChromecastBridgeHelper
) : ViewModel() {

    private val _currentRoute = MutableStateFlow<EntenRoute>(EntenRoute.Library)
    val currentRoute: StateFlow<EntenRoute> = _currentRoute.asStateFlow()

    private val _currentUser = MutableStateFlow<NasUser?>(null)
    val currentUser: StateFlow<NasUser?> = _currentUser.asStateFlow()

    private val _users = MutableStateFlow<List<NasUser>>(emptyList())
    val users: StateFlow<List<NasUser>> = _users.asStateFlow()

    private val _hasAnyUsers = MutableStateFlow(repo.hasAnyUsers())
    val hasAnyUsers: StateFlow<Boolean> = _hasAnyUsers.asStateFlow()

    private val _catalog = MutableStateFlow<List<NasMediaItem>>(emptyList())
    val catalog: StateFlow<List<NasMediaItem>> = _catalog.asStateFlow()

    private val _catalogLoading = MutableStateFlow(false)
    val catalogLoading: StateFlow<Boolean> = _catalogLoading.asStateFlow()

    private val _enrichingCatalog = MutableStateFlow(false)
    val enrichingCatalog: StateFlow<Boolean> = _enrichingCatalog.asStateFlow()

    private val _scanningNas = MutableStateFlow(false)
    val scanningNas: StateFlow<Boolean> = _scanningNas.asStateFlow()

    private val _collections = MutableStateFlow<List<NasSavedCollection>>(emptyList())
    val collections: StateFlow<List<NasSavedCollection>> = _collections.asStateFlow()

    private val _calendarReleases = MutableStateFlow<List<CalendarRelease>>(emptyList())
    val calendarReleases: StateFlow<List<CalendarRelease>> = _calendarReleases.asStateFlow()

    private val _calendarRefreshing = MutableStateFlow(false)
    val calendarRefreshing: StateFlow<Boolean> = _calendarRefreshing.asStateFlow()

    private val _filmStarts = MutableStateFlow(FilmStartsResponse())
    val filmStarts: StateFlow<FilmStartsResponse> = _filmStarts.asStateFlow()

    private val _notifications = MutableStateFlow<List<NasNotification>>(emptyList())
    val notifications: StateFlow<List<NasNotification>> = _notifications.asStateFlow()

    private val _statistics = MutableStateFlow(WatchStatistics())
    val statistics: StateFlow<WatchStatistics> = _statistics.asStateFlow()

    private val _preferences = MutableStateFlow(UserPreferences())
    val preferences: StateFlow<UserPreferences> = _preferences.asStateFlow()

    private val _autoThemeEval = MutableStateFlow(
        AutoThemeEvaluator.evaluate(AutoThemeConfig(), ThemePresetId.CINEMA_AMBER)
    )
    val autoThemeEval: StateFlow<AutoThemeEvaluation> = _autoThemeEval.asStateFlow()

    private val _assistantAvatarUri = MutableStateFlow(repo.getAssistantAvatarUri())
    val assistantAvatarUri: StateFlow<String?> = _assistantAvatarUri.asStateFlow()

    private val _playbackQueue = MutableStateFlow<List<PlaybackQueueItem>>(emptyList())
    val playbackQueue: StateFlow<List<PlaybackQueueItem>> = _playbackQueue.asStateFlow()

    private val _activePlayback = MutableStateFlow<ActivePlaybackSession?>(null)
    val activePlayback: StateFlow<ActivePlaybackSession?> = _activePlayback.asStateFlow()

    private val offlineDownloadManager = OfflineDownloadManager(appContext)
    private val _offlineDownloads = MutableStateFlow<List<OfflineDownloadEntry>>(emptyList())
    val offlineDownloads: StateFlow<List<OfflineDownloadEntry>> = _offlineDownloads.asStateFlow()

    private val _offlineProgressMap = MutableStateFlow<Map<String, OfflineDownloadProgress>>(emptyMap())
    val offlineProgressMap: StateFlow<Map<String, OfflineDownloadProgress>> = _offlineProgressMap.asStateFlow()

    private val _nasConnection = MutableStateFlow(repo.getNasConnection())
    val nasConnection: StateFlow<NasConnectionConfig> = _nasConnection.asStateFlow()

    private val _onboardingBuffer = MutableStateFlow(repo.getOnboardingBuffer())
    val onboardingBuffer: StateFlow<LocalOnboardingBuffer?> = _onboardingBuffer.asStateFlow()

    private val _savedServerUrl = MutableStateFlow(repo.getSavedServerUrl())
    val savedServerUrl: StateFlow<String> = _savedServerUrl.asStateFlow()

    private val _storageStats = MutableStateFlow(NasStorageStats())
    val storageStats: StateFlow<NasStorageStats> = _storageStats.asStateFlow()

    private val _smartHome = MutableStateFlow(SmartHomeSnapshot())
    val smartHome: StateFlow<SmartHomeSnapshot> = _smartHome.asStateFlow()

    private val _storageConfig = MutableStateFlow(UserDataStorageConfig())
    val storageConfig: StateFlow<UserDataStorageConfig> = _storageConfig.asStateFlow()

    private val _nasPathSettings = MutableStateFlow(AdminNasPathSettings())
    val nasPathSettings: StateFlow<AdminNasPathSettings> = _nasPathSettings.asStateFlow()

    private val _scanFolderSettings = MutableStateFlow(NasScanFolderSettings())
    val scanFolderSettings: StateFlow<NasScanFolderSettings> = _scanFolderSettings.asStateFlow()

    private val _adminNetworkConfig = MutableStateFlow(AdminNetworkConfig())
    val adminNetworkConfig: StateFlow<AdminNetworkConfig> = _adminNetworkConfig.asStateFlow()

    private val _certificates = MutableStateFlow<List<NasSecurityCertificateInfo>>(emptyList())
    val certificates: StateFlow<List<NasSecurityCertificateInfo>> = _certificates.asStateFlow()

    private val _githubUpdate = MutableStateFlow<GithubUpdateCandidate?>(null)
    val githubUpdate: StateFlow<GithubUpdateCandidate?> = _githubUpdate.asStateFlow()

    private val _apkArtifacts = MutableStateFlow<List<AndroidApkArtifactCandidate>>(emptyList())
    val apkArtifacts: StateFlow<List<AndroidApkArtifactCandidate>> = _apkArtifacts.asStateFlow()

    private val _castDevices = MutableStateFlow<List<CastDeviceUi>>(emptyList())
    val castDevices: StateFlow<List<CastDeviceUi>> = _castDevices.asStateFlow()

    private val _castScanning = MutableStateFlow(false)
    val castScanning: StateFlow<Boolean> = _castScanning.asStateFlow()

    private val _castSession = MutableStateFlow(CastSessionUi())
    val castSession: StateFlow<CastSessionUi> = _castSession.asStateFlow()

    private val _castBusy = MutableStateFlow(false)
    val castBusy: StateFlow<Boolean> = _castBusy.asStateFlow()

    private val _castStatusMessage = MutableStateFlow<String?>(null)
    val castStatusMessage: StateFlow<String?> = _castStatusMessage.asStateFlow()

    private val _snackbarMessage = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val snackbarMessage: SharedFlow<String> = _snackbarMessage.asSharedFlow()

    val unreadNotificationsCount: StateFlow<Int> = _notifications
        .map { list -> list.count { !it.read } }
        .stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    init {
        refreshBootstrapData()
        viewModelScope.launch {
            while (true) {
                delay(60_000L)
                recomputeAutoTheme()
            }
        }
    }

    private fun refreshBootstrapData() {
        viewModelScope.launch {
            val allUsers = repo.getUsers()
            _users.value = allUsers
            _hasAnyUsers.value = allUsers.isNotEmpty()
            val lastUser = repo.getLastLoggedInUsername()
            if (lastUser != null && _currentUser.value == null) {
                val matched = allUsers.firstOrNull { it.username.equals(lastUser, ignoreCase = true) }
                if (matched != null) {
                    _currentUser.value = matched
                    loadAllAuthenticatedData()
                }
            }
            val prefs = repo.loadPreferences()
            _preferences.value = prefs
            recomputeAutoTheme(prefs)
            _offlineDownloads.value = withContext(Dispatchers.IO) {
                offlineDownloadManager.listDownloads()
            }
        }
    }

    private fun recomputeAutoTheme(prefs: UserPreferences = _preferences.value) {
        _autoThemeEval.value = AutoThemeEvaluator.evaluate(prefs.autoTheme, prefs.theme)
    }

    fun showMessage(msg: String) {
        _snackbarMessage.tryEmit(msg)
    }

    fun navigateTo(route: EntenRoute) {
        _currentRoute.value = route
    }

    // ==================== AUTH ====================

    fun login(username: String, password: String, onError: (String) -> Unit) {
        viewModelScope.launch {
            val res = repo.loginUser(username, password)
            res.fold(
                onSuccess = { user ->
                    _currentUser.value = user
                    _users.value = repo.getUsers()
                    _hasAnyUsers.value = true
                    loadAllAuthenticatedData()
                },
                onFailure = { err ->
                    onError(err.localizedMessage ?: "Anmeldung fehlgeschlagen.")
                }
            )
        }
    }

    fun registerFirstOrNewUser(
        username: String,
        displayName: String,
        password: String,
        fskLimit: Int,
        nasConn: NasConnectionConfig?,
        nasSecret: String?,
        serverUrl: String,
        onResult: (Result<NasUser>) -> Unit
    ) {
        viewModelScope.launch {
            val res = repo.registerUser(
                username = username,
                displayName = displayName,
                password = password,
                fskLimit = fskLimit,
                nasConnection = nasConn,
                nasSecret = nasSecret,
                serverUrl = serverUrl
            )
            res.onSuccess { user ->
                _users.value = repo.getUsers()
                _hasAnyUsers.value = true
                _nasConnection.value = repo.getNasConnection()
                _onboardingBuffer.value = repo.getOnboardingBuffer()
                _savedServerUrl.value = repo.getSavedServerUrl()
                if (_currentUser.value == null) {
                    _currentUser.value = user
                    loadAllAuthenticatedData()
                }
            }
            onResult(res)
        }
    }

    fun logout() {
        repo.setLastLoggedInUsername(null)
        _currentUser.value = null
        _activePlayback.value = null
        _currentRoute.value = EntenRoute.Library
    }

    fun loadAllAuthenticatedData() {
        viewModelScope.launch {
            _catalogLoading.value = true
            val prefs = repo.loadPreferences()
            _preferences.value = prefs
            recomputeAutoTheme(prefs)

            val cat = repo.loadCatalog()
            _catalog.value = cat
            _collections.value = repo.loadSavedCollections()
            _storageStats.value = repo.computeStorageStats(cat)
            _statistics.value = repo.computeStatistics(cat)

            val (cal, _) = repo.loadSeriesCalendar(
                cat,
                prefs.calendarNotificationMode
            )
            _calendarReleases.value = cal
            _filmStarts.value = repo.loadFilmstarts(cat, prefs.filmNotificationMode)
            _notifications.value = repo.loadNotifications()

            _nasConnection.value = repo.getNasConnection()
            _onboardingBuffer.value = repo.getOnboardingBuffer()
            _smartHome.value = repo.loadSmartHomeSnapshot()
            _storageConfig.value = repo.getUserDataStorageConfig()
            _nasPathSettings.value = repo.getNasPathSettings()
            _scanFolderSettings.value = repo.getScanFolderSettings()
            _adminNetworkConfig.value = repo.getAdminNetworkConfig()
            _certificates.value = repo.getUploadedCertificates()
            _assistantAvatarUri.value = repo.getAssistantAvatarUri()
            _catalogLoading.value = false
        }
    }

    // ==================== LIBRARY & METADATA ====================

    fun toggleWatchlist(mediaId: String) {
        viewModelScope.launch {
            val next = repo.updateCatalogItem(mediaId) { it.copy(inWatchlist = !it.inWatchlist) }
            _catalog.value = next
        }
    }

    fun batchAddToWatchlist(mediaIds: List<String>) {
        val set = mediaIds.toSet()
        viewModelScope.launch {
            val current = repo.loadCatalog()
            var count = 0
            val next = current.map { item ->
                if (set.contains(item.id) && !item.inWatchlist) {
                    count++
                    item.copy(inWatchlist = true)
                } else item
            }
            _catalog.value = repo.saveCatalog(next)
            showMessage("$count Titel zur Merkliste hinzugefügt.")
        }
    }

    fun markWatchedState(
        item: NasMediaItem,
        episode: NasSeriesEpisode?,
        watched: Boolean,
        options: MarkWatchedDateOptions
    ) {
        val uname = _currentUser.value?.username ?: "family"
        viewModelScope.launch {
            val next = repo.recordWatchEvent(item, episode, watched, options, uname)
            _catalog.value = next
            _statistics.value = repo.computeStatistics(next)
            showMessage(if (watched) "Als gesehen markiert." else "Status zurückgesetzt.")
        }
    }

    fun updateMediaMetadata(mediaId: String, updater: (NasMediaItem) -> NasMediaItem) {
        viewModelScope.launch {
            val next = repo.updateCatalogItem(mediaId, updater)
            _catalog.value = next
            showMessage("Metadaten gespeichert.")
        }
    }

    fun deleteMediaItem(mediaId: String) {
        viewModelScope.launch {
            val next = repo.deleteCatalogItem(mediaId)
            _catalog.value = next
            _storageStats.value = repo.computeStorageStats(next)
            showMessage("Eintrag gelöscht.")
        }
    }

    fun enrichCatalogFromInternet() {
        if (_enrichingCatalog.value) return
        viewModelScope.launch {
            _enrichingCatalog.value = true
            val (updated, count) = internetMedia.enrichCatalogBatch(_catalog.value, 24)
            if (count > 0) {
                val saved = repo.saveCatalog(updated)
                _catalog.value = saved
                showMessage("$count Mediathek-Titel mit Covern & Beschreibungen ergänzt.")
            } else {
                showMessage("Alle Titel haben bereits vollständige Metadaten.")
            }
            _enrichingCatalog.value = false
        }
    }

    suspend fun searchMediaOnline(query: String, kind: String): List<MediaOnlineSearchCandidate> =
        internetMedia.searchMediaMetadataOnline(query, kind)

    fun saveCustomCollection(
        collectionType: String,
        title: String,
        criteriaSummary: String,
        prompt: String,
        mediaIds: List<String>
    ) {
        viewModelScope.launch {
            val col = NasSavedCollection(
                id = "col-${System.currentTimeMillis()}",
                title = title,
                collectionType = collectionType,
                criteriaSummary = criteriaSummary,
                createdByPrompt = prompt,
                mediaIds = mediaIds,
                createdAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
            )
            _collections.value = repo.saveCollection(col)
            showMessage("Sammlung „$title“ gespeichert.")
        }
    }

    fun deleteCollection(id: String) {
        viewModelScope.launch {
            _collections.value = repo.deleteCollection(id)
        }
    }

    // ==================== PLAYBACK, QUEUE & CHROMECAST ====================

    fun playMedia(item: NasMediaItem, episode: NasSeriesEpisode? = null) {
        val localUri = offlineDownloadManager.resolveLocalFileUri(item.id, episode)
        if (localUri != null || offlineDownloadManager.getEntry(OfflineDownloadManager.makeDownloadKey(item.id, episode)) != null) {
            openInternalPlayer(item, episode, forceOffline = true)
            return
        }
        if (item.kind == MediaKind.MUSIC && _preferences.value.audioPlayerMode == AudioPlayerMode.EXTERNAL) {
            viewModelScope.launch {
                val url = repo.resolvePlayableStreamUrl(item, episode)
                if (url.isNotBlank()) {
                    val launched = networkTools.openExternalMediaPlayer(url, item.uploadedMimeType ?: "audio/*", item.title)
                    if (!launched) showMessage("Kein externer Audioplayer gefunden — öffne internen Player.")
                    else return@launch
                }
                openInternalPlayer(item, episode)
            }
            return
        }
        openInternalPlayer(item, episode)
    }

    fun playOfflineDownload(entry: OfflineDownloadEntry) {
        openInternalPlayer(entry.mediaSnapshot, entry.episode, forceOffline = true)
    }

    fun downloadForOffline(item: NasMediaItem, episode: NasSeriesEpisode? = null) {
        val key = OfflineDownloadManager.makeDownloadKey(item.id, episode)
        if (_offlineProgressMap.value[key]?.isDownloading == true) return
        viewModelScope.launch {
            try {
                val resolvedUrl = repo.resolvePlayableStreamUrl(item, episode)
                val entry = offlineDownloadManager.downloadForOffline(
                    item = item,
                    episode = episode,
                    resolvedStreamUrl = resolvedUrl,
                    onProgress = { progress ->
                        _offlineProgressMap.update { it + (key to progress) }
                    }
                )
                _offlineProgressMap.update { it - key }
                _offlineDownloads.value = withContext(Dispatchers.IO) { offlineDownloadManager.listDownloads() }
                showMessage(
                    if (entry.hasMediaFile) "„${item.title}“ offline auf dem Gerät gespeichert."
                    else "„${item.title}“ als Offline-Vorschau gespeichert."
                )
            } catch (ex: Exception) {
                val errMsg = ex.message ?: "Download fehlgeschlagen."
                _offlineProgressMap.update {
                    it + (
                        key to OfflineDownloadProgress(
                            downloadKey = key,
                            mediaId = item.id,
                            title = item.title,
                            isDownloading = false,
                            error = errMsg
                        )
                    )
                }
                showMessage("Download fehlgeschlagen: $errMsg")
            }
        }
    }

    fun downloadSeasonForOffline(item: NasMediaItem, season: Int) {
        val eps = item.episodes.filter { it.season == season }
        if (eps.isEmpty()) return
        viewModelScope.launch {
            for (ep in eps) {
                val key = OfflineDownloadManager.makeDownloadKey(item.id, ep)
                if (offlineDownloadManager.getEntry(key) == null) {
                    val resolvedUrl = repo.resolvePlayableStreamUrl(item, ep)
                    runCatching {
                        offlineDownloadManager.downloadForOffline(
                            item = item,
                            episode = ep,
                            resolvedStreamUrl = resolvedUrl,
                            onProgress = { progress ->
                                _offlineProgressMap.update { it + (key to progress) }
                            }
                        )
                    }.onFailure { err ->
                        _offlineProgressMap.update {
                            it + (
                                key to OfflineDownloadProgress(
                                    downloadKey = key,
                                    mediaId = item.id,
                                    title = "${item.title} · S${ep.season}E${ep.episode}",
                                    isDownloading = false,
                                    error = err.message ?: "Download fehlgeschlagen."
                                )
                            )
                        }
                    }
                    _offlineProgressMap.update { it - key }
                }
            }
            _offlineDownloads.value = withContext(Dispatchers.IO) { offlineDownloadManager.listDownloads() }
            showMessage("Staffel $season von „${item.title}“ offline verarbeitet.")
        }
    }

    fun deleteOfflineDownload(downloadKey: String) {
        viewModelScope.launch {
            _offlineDownloads.value = withContext(Dispatchers.IO) {
                offlineDownloadManager.deleteDownload(downloadKey)
            }
            _offlineProgressMap.update { it - downloadKey }
            showMessage("Offline-Datei gelöscht.")
        }
    }

    fun deleteSeriesOfflineDownloads(mediaId: String) {
        viewModelScope.launch {
            _offlineDownloads.value = withContext(Dispatchers.IO) {
                offlineDownloadManager.deleteSeriesDownloads(mediaId)
            }
            showMessage("Heruntergeladene Folgen der Serie gelöscht.")
        }
    }

    fun clearAllOfflineDownloads() {
        viewModelScope.launch {
            _offlineDownloads.value = withContext(Dispatchers.IO) {
                offlineDownloadManager.clearAllDownloads()
            }
            _offlineProgressMap.value = emptyMap()
            showMessage("Alle Offline-Downloads gelöscht.")
        }
    }

    private fun openInternalPlayer(
        item: NasMediaItem,
        episode: NasSeriesEpisode?,
        forceOffline: Boolean = false
    ) {
        viewModelScope.launch {
            val offlineEntry = offlineDownloadManager.getEntry(
                OfflineDownloadManager.makeDownloadKey(item.id, episode)
            )
            val localFileUri = offlineDownloadManager.resolveLocalFileUri(item.id, episode)
            val useOffline = forceOffline || localFileUri != null
            val streamUrl = when {
                localFileUri != null -> localFileUri
                useOffline && offlineEntry != null -> ""
                else -> repo.resolvePlayableStreamUrl(item, episode)
            }
            val subtitle = when {
                episode != null -> "Staffel ${episode.season}, Folge ${episode.episode} · ${episode.title}"
                item.kind == MediaKind.MUSIC -> item.director ?: item.genre
                else -> "${item.genre} · ${item.year}"
            }
            val mime = offlineEntry?.mimeType?.takeIf { it.isNotBlank() && it != "application/octet-stream" }
                ?: item.uploadedMimeType
                ?: when (item.kind) {
                    MediaKind.IMAGE -> "image/jpeg"
                    MediaKind.MUSIC -> "audio/mpeg"
                    MediaKind.OTHER -> "application/octet-stream"
                    else -> "video/mp4"
                }
            _activePlayback.value = ActivePlaybackSession(
                media = item,
                episode = episode,
                streamUrl = streamUrl,
                title = item.title,
                subtitle = subtitle,
                mimeType = mime,
                isOfflinePlayback = useOffline
            )
            _smartHome.value = repo.applySmartHomeCommand(
                source = "app",
                intent = "PLAY",
                command = "Wiedergabe gestartet",
                detail = item.title
            ) { it.copy(playbackState = "PLAYING", activeMediaId = item.id, activeTitle = item.title) }
        }
    }

    fun closePlayer() {
        _activePlayback.value = null
        _smartHome.value = repo.applySmartHomeCommand(
            source = "app",
            intent = "STOP",
            command = "Wiedergabe beendet",
            detail = "Player geschlossen"
        ) { it.copy(playbackState = "IDLE") }
    }

    fun addToQueue(item: NasMediaItem, episode: NasSeriesEpisode? = null) {
        val qi = PlaybackQueueItem(
            queueId = "q-${System.currentTimeMillis()}-${item.id}",
            media = item,
            episode = episode
        )
        _playbackQueue.update { it + qi }
        showMessage("„${item.title}“ zur Warteschlange hinzugefügt.")
    }

    fun startPlaylist(items: List<NasMediaItem>) {
        if (items.isEmpty()) return
        val first = items.first()
        _playbackQueue.value = items.drop(1).mapIndexed { idx, m ->
            PlaybackQueueItem("q-pl-$idx-${m.id}", m)
        }
        playMedia(first)
    }

    fun playNextFromQueue() {
        val currentQueue = _playbackQueue.value
        if (currentQueue.isEmpty()) return
        val next = currentQueue.first()
        _playbackQueue.value = currentQueue.drop(1)
        playMedia(next.media, next.episode)
    }

    fun removeFromQueue(queueId: String) {
        _playbackQueue.update { list -> list.filterNot { it.queueId == queueId } }
    }

    fun clearQueue() {
        _playbackQueue.value = emptyList()
    }

    fun openExternalPlayerForActive() {
        val active = _activePlayback.value ?: return
        if (active.streamUrl.isBlank()) {
            showMessage("Für diesen Demotitel liegt keine lokale/NAS-Stream-URL vor.")
            return
        }
        viewModelScope.launch {
            val safeUrl = withContext(Dispatchers.IO) {
                repo.toHttpStreamUrlIfLocalFile(active.streamUrl, active.mimeType)
            }
            val ok = networkTools.openExternalMediaPlayer(safeUrl, active.mimeType, active.title)
            if (!ok) showMessage("Keine externe Player-App verfügbar.")
        }
    }

    fun scanCastDevices() {
        viewModelScope.launch(Dispatchers.IO) {
            _castScanning.value = true
            chromecast.startDiscovery()
            repeat(8) {
                delay(600L)
                val obj = runCatching { JSONObject(chromecast.getDiscoveryResultJson()) }.getOrNull()
                val arr = obj?.optJSONArray("devices") ?: JSONArray()
                _castDevices.value = (0 until arr.length()).mapNotNull { i ->
                    val d = arr.optJSONObject(i) ?: return@mapNotNull null
                    CastDeviceUi(
                        id = d.optString("id"),
                        name = d.optString("name"),
                        host = d.optString("host"),
                        port = d.optInt("port", 8009),
                        model = d.optString("model", "Google Cast")
                    )
                }
                if (obj?.optBoolean("scanning") == false && it >= 2) return@repeat
            }
            _castScanning.value = false
        }
    }

    fun castActiveMediaTo(device: CastDeviceUi, currentTimeSec: Double = 0.0) {
        val active = _activePlayback.value ?: return
        viewModelScope.launch(Dispatchers.IO) {
            _castBusy.value = true
            _castStatusMessage.value = "Verbinde mit ${device.name}…"
            val lanUrl = repo.resolveCastableStreamUrl(
                item = active.media,
                episode = active.episode,
                castTargetHost = device.host,
                fallbackStreamUrl = active.streamUrl
            )
            if (lanUrl.isBlank()) {
                _castBusy.value = false
                val msg = "Für diesen Demotitel liegt keine lokale/NAS-Datei zum Casten vor. Bitte wähle eine hochgeladene oder NAS-Mediendatei."
                _castStatusMessage.value = msg
                showMessage(msg)
                return@launch
            }
            val poster = (active.media.customCoverUrl ?: active.media.coverUrl)
                .takeIf { it.startsWith("http://", true) || it.startsWith("https://", true) }
                .orEmpty()
            val req = JSONObject()
                .put("host", device.host)
                .put("port", device.port)
                .put("deviceName", device.name)
                .put("contentUrl", lanUrl)
                .put("contentType", active.mimeType)
                .put("title", active.title)
                .put("subtitle", active.subtitle)
                .put("posterUrl", poster)
                .put("currentTimeSec", currentTimeSec.coerceAtLeast(0.0))
            val res = runCatching { JSONObject(chromecast.connectAndCastMedia(req.toString())) }.getOrNull()
            refreshCastSessionState()
            val msg = res?.optString("message").orEmpty().ifBlank { "Cast-Befehl gesendet." }
            _castStatusMessage.value = msg
            _castBusy.value = false
            showMessage(msg)
        }
    }

    fun castActiveMediaToManualHost(host: String, port: Int = 8009, currentTimeSec: Double = 0.0) {
        val cleanHost = host.trim()
        if (cleanHost.isEmpty()) {
            _castStatusMessage.value = "Bitte eine gültige Chromecast-IP eingeben (z. B. 192.168.178.50)."
            return
        }
        val safePort = if (port in 1..65535) port else 8009
        val manualDevice = CastDeviceUi(
            id = "manual-$cleanHost-$safePort",
            name = "Chromecast ($cleanHost)",
            host = cleanHost,
            port = safePort,
            model = "Manuelle IP"
        )
        castActiveMediaTo(manualDevice, currentTimeSec)
    }

    fun clearCastStatusMessage() {
        _castStatusMessage.value = null
    }

    fun controlCast(action: String) {
        viewModelScope.launch(Dispatchers.IO) {
            _castBusy.value = true
            val req = JSONObject().put("action", action)
            val res = runCatching { JSONObject(chromecast.controlMedia(req.toString())) }.getOrNull()
            refreshCastSessionState()
            val msg = res?.optString("message")?.takeIf { it.isNotBlank() }
            if (msg != null) {
                _castStatusMessage.value = msg
                showMessage(msg)
            }
            _castBusy.value = false
        }
    }

    private fun refreshCastSessionState() {
        val obj = runCatching { JSONObject(chromecast.getSessionStateJson()) }.getOrNull() ?: return
        _castSession.value = CastSessionUi(
            connected = obj.optBoolean("connected", false),
            deviceName = obj.optString("deviceName").takeIf { it.isNotBlank() && it != "null" },
            host = obj.optString("host").takeIf { it.isNotBlank() && it != "null" },
            mediaLoaded = obj.optBoolean("mediaLoaded", false),
            playerState = obj.optString("playerState", "IDLE")
        )
    }

    // ==================== CALENDAR, FILMSTARTS & NOTIFICATIONS ====================

    fun refreshCalendarOnline() {
        if (_calendarRefreshing.value) return
        viewModelScope.launch {
            _calendarRefreshing.value = true
            try {
                val (rel, alerts) = repo.refreshSeriesCalendarOnline(_catalog.value, _preferences.value.calendarNotificationMode)
                _calendarReleases.value = rel
                _notifications.value = alerts
                val providerCount = rel.map { it.provider }.distinct().size
                showMessage("Serienkalender aktualisiert (${rel.size} Einträge von $providerCount Anbietern).")
            } finally {
                _calendarRefreshing.value = false
            }
        }
    }

    fun toggleSeriesFavorite(seriesTitle: String, action: String) {
        viewModelScope.launch {
            val (rel, alerts) = repo.toggleSeriesFavorite(seriesTitle, action, _catalog.value, _preferences.value.calendarNotificationMode)
            _calendarReleases.value = rel
            _notifications.value = alerts
        }
    }

    fun addManualSeries(
        title: String,
        season: Int,
        episode: Int,
        episodeTitle: String,
        releaseDate: String,
        provider: String,
        synopsis: String,
        coverUrl: String?,
        pinFavorite: Boolean
    ) {
        viewModelScope.launch {
            val entry = CalendarRelease(
                id = "manual-${System.currentTimeMillis()}",
                seriesTitle = title.trim(),
                seasonNumber = season.coerceAtLeast(1),
                episodeNumber = episode.coerceAtLeast(1),
                episodeTitle = episodeTitle.ifBlank { "Folge $episode" },
                releaseDate = releaseDate,
                provider = provider,
                coverKey = "posterCyberBerlin",
                coverUrl = coverUrl,
                synopsis = synopsis.ifBlank { "$title — manuell im Serienkalender vorgemerkt." },
                isSeasonPremiere = episode == 1
            )
            val (rel, alerts) = repo.addManualSeriesRelease(entry, pinFavorite, _catalog.value, _preferences.value.calendarNotificationMode)
            _calendarReleases.value = rel
            _notifications.value = alerts
            showMessage("„$title“ zum Serienkalender hinzugefügt.")
        }
    }

    fun deleteCalendarRelease(releaseId: String) {
        viewModelScope.launch {
            val (rel, alerts) = repo.deleteCalendarRelease(releaseId, _catalog.value, _preferences.value.calendarNotificationMode)
            _calendarReleases.value = rel
            _notifications.value = alerts
        }
    }

    suspend fun searchSeriesOnline(query: String): List<SeriesLookupCandidate> =
        internetMedia.searchSeriesOnline(query)

    fun refreshFilmstartsOnline() {
        viewModelScope.launch {
            val resp = repo.refreshFilmstartsOnline(_catalog.value, _preferences.value.filmNotificationMode)
            _filmStarts.value = resp
            _notifications.value = repo.loadNotifications()
            showMessage("Filmstarts DE/AT aktualisiert (${resp.releases.size} Titel).")
        }
    }

    fun toggleFilmFavorite(title: String, action: String) {
        viewModelScope.launch {
            val resp = repo.toggleFilmFavorite(title, action, _catalog.value, _preferences.value.filmNotificationMode)
            _filmStarts.value = resp
            _notifications.value = repo.loadNotifications()
        }
    }

    fun markNotificationsRead(id: String? = null) {
        viewModelScope.launch {
            _notifications.value = repo.markNotificationsRead(id)
        }
    }

    fun deleteNotifications(ids: Set<String>? = null) {
        viewModelScope.launch {
            _notifications.value = repo.deleteNotificationIds(ids)
        }
    }

    fun sendAdminBroadcast(title: String, message: String, type: AdminNotificationMessageType) {
        val sender = _currentUser.value?.displayName ?: "Admin"
        viewModelScope.launch {
            _notifications.value = repo.sendAdminBroadcast(title, message, type, sender)
            showMessage("Nachricht an alle EntenCenter-Benutzer gesendet.")
        }
    }

    // ==================== PREFERENCES & AUTO THEME ====================

    fun updatePreferences(updater: (UserPreferences) -> UserPreferences) {
        val next = updater(_preferences.value)
        _preferences.value = next
        recomputeAutoTheme(next)
        viewModelScope.launch { repo.savePreferences(next) }
    }

    @SuppressLint("MissingPermission")
    fun detectGpsLocationForAutoTheme() {
        viewModelScope.launch {
            val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            val loc = withContext(Dispatchers.IO) {
                listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER)
                    .firstNotNullOfOrNull { provider -> runCatching { lm?.getLastKnownLocation(provider) }.getOrNull() }
            }
            if (loc != null) {
                val lat = Math.round(loc.latitude * 10000.0) / 10000.0
                val lon = Math.round(loc.longitude * 10000.0) / 10000.0
                val label = "Gerätestandort (${"%.2f".format(lat)}°, ${"%.2f".format(lon)}°)"
                updatePreferences { prefs ->
                    prefs.copy(
                        autoTheme = prefs.autoTheme.copy(
                            mode = AutoThemeMode.LOCATION,
                            latitude = lat,
                            longitude = lon,
                            locationLabel = label
                        )
                    )
                }
                showMessage("Standort erkannt: $label")
            } else {
                showMessage("GPS-Position nicht verfügbar — Zeitzonen-Solarberechnung aktiv.")
            }
        }
    }

    // ==================== ADMIN, PROFILE, NAS, SMART HOME & UPDATES ====================

    fun updateCurrentUserProfile(displayName: String, newPassword: String?) {
        val user = _currentUser.value ?: return
        viewModelScope.launch {
            repo.updateUserProfile(user.id, displayName, newPassword).fold(
                onSuccess = { updated ->
                    _currentUser.value = updated
                    _users.value = repo.getUsers()
                    showMessage("Profil aktualisiert.")
                },
                onFailure = { showMessage(it.localizedMessage ?: "Fehler beim Speichern.") }
            )
        }
    }

    fun updateAdminUser(userId: String, displayName: String, role: String, fskLimit: Int, hasNasWrite: Boolean) {
        viewModelScope.launch {
            repo.updateUserProfile(userId, displayName, null, fskLimit, role, hasNasWrite).onSuccess { updated ->
                _users.value = repo.getUsers()
                if (_currentUser.value?.id == updated.id) _currentUser.value = updated
                showMessage("Benutzer „${updated.displayName}“ gespeichert.")
            }
        }
    }

    fun deleteAdminUser(userId: String) {
        viewModelScope.launch {
            repo.deleteUser(userId).fold(
                onSuccess = {
                    _users.value = repo.getUsers()
                    showMessage("Benutzer gelöscht.")
                },
                onFailure = { showMessage(it.localizedMessage ?: "Löschen nicht möglich.") }
            )
        }
    }

    fun uploadCatalogMedia(uri: Uri, title: String?, genre: String, fsk: Int, year: Int, synopsis: String, kind: MediaKind?) {
        viewModelScope.launch {
            val item = repo.importLocalMediaUri(uri, title, genre, fsk, year, synopsis, kind)
            _catalog.value = repo.loadCatalog()
            _storageStats.value = repo.computeStorageStats(_catalog.value)
            showMessage("„${item.title}“ hochgeladen.")
        }
    }

    fun updateAssistantAvatar(uri: Uri) {
        val saved = repo.saveAssistantAvatarFromUri(uri)
        _assistantAvatarUri.value = saved
        if (saved != null) showMessage("Gummi-Enten-Avatar aktualisiert.")
    }

    fun resetAssistantAvatar() {
        repo.resetAssistantAvatar()
        _assistantAvatarUri.value = null
        showMessage("Standard-Enten-Avatar wiederhergestellt.")
    }

    fun saveNasConnection(config: NasConnectionConfig, secret: String?) {
        repo.saveNasConnection(config, secret)
        _nasConnection.value = repo.getNasConnection()
        showMessage("NAS-Verbindung gespeichert.")
    }

    fun saveServerUrl(url: String) {
        repo.setSavedServerUrl(url)
        _savedServerUrl.value = repo.getSavedServerUrl()
    }

    fun scanNasFoldersIntoCatalog(selectedFolders: List<String>? = null) {
        if (_scanningNas.value) return
        viewModelScope.launch {
            _scanningNas.value = true
            try {
                val (nextCat, addedCount, errMsg) = repo.scanNasMediaAndMergeCatalog(selectedFolders)
                _catalog.value = nextCat
                _storageStats.value = repo.computeStorageStats(nextCat)
                _notifications.value = repo.loadNotifications()
                when {
                    !errMsg.isNullOrBlank() -> showMessage(errMsg)
                    addedCount > 0 -> showMessage("$addedCount neue NAS-Dateien importiert.")
                    else -> showMessage("NAS gescannt — keine neuen Mediendateien gefunden.")
                }
            } finally {
                _scanningNas.value = false
            }
        }
    }

    fun saveNasPathSettings(settings: AdminNasPathSettings) {
        repo.saveNasPathSettings(settings, _currentUser.value?.username ?: "admin")
        _nasPathSettings.value = repo.getNasPathSettings()
        showMessage("NAS-Pfade gespeichert.")
    }

    fun saveScanFolderSettings(settings: NasScanFolderSettings) {
        repo.saveScanFolderSettings(settings, _currentUser.value?.username ?: "admin")
        _scanFolderSettings.value = repo.getScanFolderSettings()
        showMessage("Ordnerscan-Einstellungen gespeichert.")
    }

    fun saveAdminNetworkConfig(cfg: AdminNetworkConfig) {
        repo.saveAdminNetworkConfig(cfg, _currentUser.value?.username ?: "admin")
        _adminNetworkConfig.value = repo.getAdminNetworkConfig()
        showMessage("Netzwerkprofil & TLS-Richtlinie gespeichert.")
    }

    fun saveCertificatePem(pem: String) {
        repo.saveCertificatePem(pem)
        _certificates.value = repo.getUploadedCertificates()
        showMessage("NAS-Zertifikat hinterlegt.")
    }

    fun controlSmartHome(intent: String, command: String, detail: String, updater: (SmartHomeRemoteState) -> SmartHomeRemoteState) {
        _smartHome.value = repo.applySmartHomeCommand("app", intent, command, detail, updater)
    }

    fun saveSmartHomeConfig(cfg: SmartHomeConfig) {
        _smartHome.value = repo.saveSmartHomeConfig(cfg)
        showMessage("Smart-Home-Konfiguration gespeichert.")
    }

    fun encryptCloudVault(passphrase: String, onDone: (Result<EncryptedCloudVaultEnvelope>) -> Unit) {
        viewModelScope.launch {
            val res = repo.buildEncryptedCloudVault(passphrase)
            _storageConfig.value = repo.getUserDataStorageConfig()
            onDone(res)
        }
    }

    fun updateStorageConfig(cfg: UserDataStorageConfig) {
        repo.saveUserDataStorageConfig(cfg)
        _storageConfig.value = cfg
    }

    fun checkUpdates() {
        viewModelScope.launch {
            _githubUpdate.value = repo.checkGithubUpdates()
            _apkArtifacts.value = repo.fetchGithubApkArtifacts()
        }
    }

    suspend fun discoverLocalNasDevices(): List<DiscoveredNasDevice> =
        repo.discoverLocalNasDevices()

    suspend fun probeUniversalNas(config: NasConnectionConfig, secret: String): JSONObject =
        repo.probeUniversalNas(config, secret)

    suspend fun testFritzLogin(host: String, port: Int, useTls: Boolean, username: String, password: String): JSONObject =
        repo.testFritzLogin(host, port, useTls, username, password)

    suspend fun runServerDiagnosis(url: String): JSONObject =
        repo.runServerDiagnosis(url)

    suspend fun runDeepDiagnostics(targetUrl: String): JSONObject =
        repo.runDeepDiagnostics(targetUrl)

    suspend fun runAlternativePortScan(targetUrl: String): JSONObject =
        repo.runAlternativePortScan(targetUrl)

    suspend fun wakeNasDevice(mac: String, host: String): JSONObject =
        repo.wakeNasDevice(mac, host)

    suspend fun browseNasFolders(path: String): NasBrowseResult =
        repo.browseNasFolders(path)

    fun completeOnboardingSetup(nasConfig: NasConnectionConfig, secret: String?, serverUrl: String) {
        repo.saveNasConnection(nasConfig, secret)
        if (serverUrl.isNotBlank()) repo.setSavedServerUrl(serverUrl)
        val user = _currentUser.value
        val updatedBuffer = (repo.getOnboardingBuffer() ?: LocalOnboardingBuffer(
            userId = user?.id.orEmpty(),
            username = user?.username.orEmpty(),
            displayName = user?.displayName.orEmpty(),
            fskLimit = user?.fskLimit ?: 18,
            avatarColor = user?.avatarColor ?: "#FBBF24"
        )).copy(
            mode = "storage_bridge_active",
            serverUrl = serverUrl,
            nasConnection = nasConfig,
            setupCompleted = true,
            setupCompletedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date()),
            updatedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
        )
        repo.saveOnboardingBuffer(updatedBuffer)
        _nasConnection.value = repo.getNasConnection()
        _onboardingBuffer.value = updatedBuffer
        _savedServerUrl.value = repo.getSavedServerUrl()
        showMessage("NAS-Verbindung & Einrichtung abgeschlossen.")
    }

    fun getDecryptedNasSecretPreview(): Boolean = repo.getDecryptedNasSecret().isNotBlank()
}
