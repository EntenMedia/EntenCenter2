package de.entencenter.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.ai.configureAppCheck
import de.entencenter.app.data.AiRepository
import de.entencenter.app.data.EntenCenterRepository
import de.entencenter.app.data.InternetMediaRepository
import de.entencenter.app.model.EntenRoute
import de.entencenter.app.model.MarkWatchedDateOptions
import de.entencenter.app.model.WatchDateSelectionMode
import de.entencenter.app.network.LocalMediaProxyServer
import de.entencenter.app.network.NetworkToolsHelper
import de.entencenter.app.ui.navigation.EntenAdaptiveShell
import de.entencenter.app.ui.screens.*
import de.entencenter.app.ui.theme.EntenCenterTheme
import de.entencenter.app.viewmodel.AssistantViewModel
import de.entencenter.app.viewmodel.MainViewModel
import kotlinx.coroutines.flow.collectLatest

class MainActivity : ComponentActivity() {

    private var localProxyServer: LocalMediaProxyServer? = null
    private var chromecastHelper: ChromecastBridgeHelper? = null

    private val mainViewModel: MainViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                val appCtx = applicationContext
                val networkTools = NetworkToolsHelper(appCtx)
                val proxy = LocalMediaProxyServer(appCtx).apply { ensureStarted() }.also { localProxyServer = it }
                val cast = ChromecastBridgeHelper(appCtx).also { chromecastHelper = it }
                val internetMedia = InternetMediaRepository()
                val repo = EntenCenterRepository(appCtx, networkTools, proxy, internetMedia)
                return MainViewModel(appCtx, repo, internetMedia, networkTools, cast) as T
            }
        }
    }

    private val assistantViewModel: AssistantViewModel by viewModels {
        object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T {
                return AssistantViewModel(AiRepository()) as T
            }
        }
    }

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Must configure Firebase App Check first before ViewModels / AI calls
        configureAppCheck(this, intent)
        enableEdgeToEdge()

        setContent {
            val windowSizeClass = calculateWindowSizeClass(this)

            val currentUser by mainViewModel.currentUser.collectAsStateWithLifecycle()
            val hasAnyUsers by mainViewModel.hasAnyUsers.collectAsStateWithLifecycle()
            val currentRoute by mainViewModel.currentRoute.collectAsStateWithLifecycle()
            val preferences by mainViewModel.preferences.collectAsStateWithLifecycle()
            val autoThemeEval by mainViewModel.autoThemeEval.collectAsStateWithLifecycle()
            val nasConnection by mainViewModel.nasConnection.collectAsStateWithLifecycle()
            val onboardingBuffer by mainViewModel.onboardingBuffer.collectAsStateWithLifecycle()
            val savedServerUrl by mainViewModel.savedServerUrl.collectAsStateWithLifecycle()
            val unreadNotifications by mainViewModel.unreadNotificationsCount.collectAsStateWithLifecycle()
            val offlineDownloads by mainViewModel.offlineDownloads.collectAsStateWithLifecycle()
            val avatarUri by mainViewModel.assistantAvatarUri.collectAsStateWithLifecycle()

            val activePlayback by mainViewModel.activePlayback.collectAsStateWithLifecycle()
            val playbackQueue by mainViewModel.playbackQueue.collectAsStateWithLifecycle()
            val castDevices by mainViewModel.castDevices.collectAsStateWithLifecycle()
            val castScanning by mainViewModel.castScanning.collectAsStateWithLifecycle()
            val castSession by mainViewModel.castSession.collectAsStateWithLifecycle()
            val castBusy by mainViewModel.castBusy.collectAsStateWithLifecycle()
            val castStatusMessage by mainViewModel.castStatusMessage.collectAsStateWithLifecycle()

            val snackbarHostState = remember { SnackbarHostState() }
            var showSetupWizardOverlay by remember { mutableStateOf(false) }

            LaunchedEffect(mainViewModel) {
                mainViewModel.snackbarMessage.collectLatest { msg ->
                    snackbarHostState.showSnackbar(msg)
                }
            }

            EntenCenterTheme(
                preset = autoThemeEval.targetTheme,
                customSettings = preferences.customTheme
            ) {
                val user = currentUser
                if (user == null) {
                    LoginScreen(
                        mainViewModel = mainViewModel,
                        hasAnyUsers = hasAnyUsers,
                        initialSavedServerUrl = savedServerUrl,
                        initialNasConnection = nasConnection
                    )
                } else if (showSetupWizardOverlay) {
                    LoginScreen(
                        mainViewModel = mainViewModel,
                        hasAnyUsers = hasAnyUsers,
                        initialSavedServerUrl = savedServerUrl,
                        initialNasConnection = nasConnection,
                        wizardOnlyMode = true,
                        onCloseWizardOnly = { showSetupWizardOverlay = false }
                    )
                } else {
                    Box(modifier = Modifier.fillMaxSize()) {
                        EntenAdaptiveShell(
                            widthSizeClass = windowSizeClass.widthSizeClass,
                            currentRoute = currentRoute,
                            user = user,
                            nasConnection = nasConnection,
                            onboardingBuffer = onboardingBuffer,
                            unreadNotifications = unreadNotifications,
                            offlineDownloadsCount = offlineDownloads.size,
                            duckAssistantEnabled = preferences.duckAssistantEnabled,
                            snackbarHostState = snackbarHostState,
                            onNavigate = { route -> mainViewModel.navigateTo(route) },
                            onLogout = { mainViewModel.logout() },
                            onOpenSetupWizard = { showSetupWizardOverlay = true }
                        ) { _ ->
                            val backHome: () -> Unit = { mainViewModel.navigateTo(EntenRoute.Library) }
                            when (currentRoute) {
                                EntenRoute.Library -> MediaLibraryScreen(
                                    mainViewModel = mainViewModel,
                                    assistantViewModel = assistantViewModel,
                                    user = user,
                                    preferences = preferences
                                )
                                EntenRoute.Downloads -> DownloadsScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                                EntenRoute.Calendar -> SeriesCalendarScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                                EntenRoute.Filmstarts -> FilmStartsScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                                EntenRoute.Statistics -> StatisticsScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                                EntenRoute.Notifications -> NotificationsScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                                EntenRoute.Assistant -> GeminiAssistantScreen(
                                    assistantViewModel = assistantViewModel,
                                    avatarUri = avatarUri,
                                    onBackHome = backHome
                                )
                                EntenRoute.CodeStudio -> CodeStudioScreen(
                                    onShowMessage = { mainViewModel.showMessage(it) },
                                    onBackHome = backHome
                                )
                                EntenRoute.Profile -> ProfileScreen(
                                    mainViewModel = mainViewModel,
                                    user = user,
                                    preferences = preferences,
                                    onBackHome = backHome
                                )
                                EntenRoute.Admin -> {
                                    if (user.role.equals("admin", ignoreCase = true)) {
                                        AdminScreen(
                                            mainViewModel = mainViewModel,
                                            onBackHome = backHome
                                        )
                                    } else {
                                        MediaLibraryScreen(
                                            mainViewModel = mainViewModel,
                                            assistantViewModel = assistantViewModel,
                                            user = user,
                                            preferences = preferences
                                        )
                                    }
                                }
                                EntenRoute.SystemUpdate -> SystemUpdateScreen(
                                    mainViewModel = mainViewModel,
                                    onBackHome = backHome
                                )
                            }
                        }

                        activePlayback?.let { session ->
                            MediaPlayerModal(
                                session = session,
                                preferences = preferences,
                                queue = playbackQueue,
                                castDevices = castDevices,
                                castScanning = castScanning,
                                castSession = castSession,
                                castBusy = castBusy,
                                castStatusMessage = castStatusMessage,
                                onClose = { mainViewModel.closePlayer() },
                                onPlayNext = { mainViewModel.playNextFromQueue() },
                                onRemoveFromQueue = { id -> mainViewModel.removeFromQueue(id) },
                                onClearQueue = { mainViewModel.clearQueue() },
                                onOpenExternal = { mainViewModel.openExternalPlayerForActive() },
                                onMarkWatchedNow = { item, ep ->
                                    mainViewModel.markWatchedState(
                                        item = item,
                                        episode = ep,
                                        watched = true,
                                        options = MarkWatchedDateOptions(dateMode = WatchDateSelectionMode.NOW)
                                    )
                                },
                                onScanCast = { mainViewModel.scanCastDevices() },
                                onCastTo = { dev, sec -> mainViewModel.castActiveMediaTo(dev, sec) },
                                onCastManualHost = { host, port, sec ->
                                    mainViewModel.castActiveMediaToManualHost(host, port, sec)
                                },
                                onControlCast = { act -> mainViewModel.controlCast(act) }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        runCatching { localProxyServer?.stop() }
        runCatching { chromecastHelper?.destroy() }
        super.onDestroy()
    }
}
