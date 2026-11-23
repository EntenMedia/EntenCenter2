package de.entencenter.app.ui.screens

import android.view.ViewGroup
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.PlaylistPlay
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import de.entencenter.app.model.*
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.ActivePlaybackSession
import de.entencenter.app.viewmodel.CastDeviceUi
import de.entencenter.app.viewmodel.CastSessionUi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URL

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MediaPlayerModal(
    session: ActivePlaybackSession,
    preferences: UserPreferences,
    queue: List<PlaybackQueueItem>,
    castDevices: List<CastDeviceUi>,
    castScanning: Boolean,
    castSession: CastSessionUi,
    castBusy: Boolean,
    castStatusMessage: String?,
    onClose: () -> Unit,
    onPlayNext: () -> Unit,
    onRemoveFromQueue: (String) -> Unit,
    onClearQueue: () -> Unit,
    onOpenExternal: () -> Unit,
    onMarkWatchedNow: (NasMediaItem, NasSeriesEpisode?) -> Unit,
    onScanCast: () -> Unit,
    onCastTo: (CastDeviceUi, Double) -> Unit,
    onCastManualHost: (String, Int, Double) -> Unit,
    onControlCast: (String) -> Unit
) {
    BackHandler { onClose() }

    val context = LocalContext.current
    val ext = LocalEntenColors.current
    var showQueueSheet by remember { mutableStateOf(false) }
    var showCastSheet by remember { mutableStateOf(false) }
    var playerError by remember { mutableStateOf<String?>(null) }

    val isImage = session.media.kind == MediaKind.IMAGE
    val isAudio = session.media.kind == MediaKind.MUSIC
    val isOtherDocument = session.media.kind == MediaKind.OTHER
    val hasStreamUrl = session.streamUrl.isNotBlank()

    var exoPlayer by remember { mutableStateOf<ExoPlayer?>(null) }
    var isPlaying by remember { mutableStateOf(false) }
    var currentPosMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var documentTextPreview by remember(session.streamUrl) { mutableStateOf<String?>(null) }

    LaunchedEffect(isOtherDocument, session.streamUrl, session.mimeType) {
        if (!isOtherDocument || !hasStreamUrl) return@LaunchedEffect
        val hint = "${session.streamUrl} ${session.media.nasPath} ${session.media.uploadedFileName.orEmpty()} ${session.mimeType}"
        val looksLikeText = session.mimeType.startsWith("text/", true) ||
            session.mimeType.contains("json", true) ||
            session.mimeType.contains("xml", true) ||
            Regex("\\.(txt|md|markdown|json|csv|xml|log|yml|yaml|ini|conf|srt|vtt|kt|py|js|ts|html|css)(\\?|$)", RegexOption.IGNORE_CASE)
                .containsMatchIn(hint)
        if (!looksLikeText) return@LaunchedEffect

        documentTextPreview = withContext(Dispatchers.IO) {
            runCatching {
                when {
                    session.streamUrl.startsWith("file://", true) -> {
                        val f = File(android.net.Uri.parse(session.streamUrl).path.orEmpty())
                        if (f.exists()) f.readText(Charsets.UTF_8).take(120_000) else null
                    }
                    session.streamUrl.startsWith("content://", true) -> {
                        context.contentResolver.openInputStream(android.net.Uri.parse(session.streamUrl))
                            ?.bufferedReader(Charsets.UTF_8)
                            ?.use { it.readText().take(120_000) }
                    }
                    session.streamUrl.startsWith("http://", true) || session.streamUrl.startsWith("https://", true) -> {
                        URL(session.streamUrl).openStream().bufferedReader(Charsets.UTF_8)
                            .use { it.readText().take(120_000) }
                    }
                    else -> null
                }
            }.getOrNull()
        }
    }

    if (!isImage && !isOtherDocument && hasStreamUrl) {
        DisposableEffect(session.streamUrl) {
            playerError = null
            val player = ExoPlayer.Builder(context).build().apply {
                setMediaItem(MediaItem.fromUri(session.streamUrl))
                prepare()
                playWhenReady = true
                addListener(object : Player.Listener {
                    override fun onIsPlayingChanged(playing: Boolean) {
                        isPlaying = playing
                    }
                    override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                        playerError = error.localizedMessage ?: "Stream konnte nicht wiedergegeben werden."
                    }
                })
            }
            exoPlayer = player
            onDispose {
                player.release()
                exoPlayer = null
            }
        }
        LaunchedEffect(exoPlayer) {
            while (exoPlayer != null) {
                currentPosMs = exoPlayer?.currentPosition ?: 0L
                durationMs = (exoPlayer?.duration ?: 0L).coerceAtLeast(0L)
                delay(500L)
            }
        }
    }

    LaunchedEffect(castSession.mediaLoaded) {
        if (castSession.mediaLoaded) {
            exoPlayer?.pause()
        }
    }

    Surface(
        color = Color(0xFF06080C),
        contentColor = Color.White,
        modifier = Modifier
            .fillMaxSize()
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .testTag("media_player_modal")
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top bar
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    IconButton(
                        onClick = onClose,
                        modifier = Modifier.testTag("player_close_button")
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Player schließen", tint = Color.White)
                    }
                    Column(modifier = Modifier.padding(start = 6.dp)) {
                        Text(
                            text = session.title,
                            style = MaterialTheme.typography.titleLarge,
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = if (session.isOfflinePlayback) "Offline auf Gerät · ${session.subtitle}" else session.subtitle,
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (session.isOfflinePlayback) ext.success else Color.White.copy(alpha = 0.7f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    IconButton(
                        onClick = { showCastSheet = true; onScanCast() },
                        modifier = Modifier.testTag("player_cast_button")
                    ) {
                        Icon(
                            if (castSession.connected) Icons.Rounded.CastConnected else Icons.Rounded.Cast,
                            contentDescription = "Chromecast",
                            tint = if (castSession.connected) MaterialTheme.colorScheme.primary else Color.White
                        )
                    }
                    IconButton(
                        onClick = { showQueueSheet = true },
                        modifier = Modifier.testTag("player_queue_button")
                    ) {
                        BadgedBox(
                            badge = {
                                if (queue.isNotEmpty()) Badge { Text(queue.size.toString()) }
                            }
                        ) {
                            Icon(Icons.AutoMirrored.Rounded.PlaylistPlay, contentDescription = "Warteschlange", tint = Color.White)
                        }
                    }
                    IconButton(
                        onClick = onOpenExternal,
                        modifier = Modifier.testTag("player_external_button")
                    ) {
                        Icon(Icons.Rounded.OpenInNew, contentDescription = "Extern öffnen", tint = Color.White)
                    }
                }
            }

            // Stage
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
            ) {
                when {
                    isImage -> {
                        CoverArtwork(
                            coverUrl = session.streamUrl.ifBlank { session.media.customCoverUrl ?: session.media.coverUrl },
                            coverKey = session.media.coverKey,
                            contentDescription = session.title,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(RoundedCornerShape(16.dp))
                        )
                    }

                    isOtherDocument -> {
                        Surface(
                            color = Color(0xFF121722),
                            shape = RoundedCornerShape(16.dp),
                            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(vertical = 8.dp)
                        ) {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(16.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Icon(
                                        Icons.Rounded.Description,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(32.dp)
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = session.title,
                                            style = MaterialTheme.typography.titleLarge,
                                            color = Color.White
                                        )
                                        Text(
                                            text = buildString {
                                                append(session.media.nasPath.ifBlank { "Dokument" })
                                                if (!session.media.fileSize.isNullOrBlank()) append(" · ${session.media.fileSize}")
                                                if (session.isOfflinePlayback) append(" · Offline gespeichert")
                                            },
                                            style = MaterialTheme.typography.labelMedium,
                                            color = Color.White.copy(alpha = 0.7f),
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    if (hasStreamUrl) {
                                        Button(onClick = onOpenExternal) {
                                            Icon(Icons.Rounded.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(6.dp))
                                            Text("Extern öffnen")
                                        }
                                    }
                                }

                                HorizontalDivider(color = Color.White.copy(alpha = 0.1f))

                                val previewText = documentTextPreview
                                if (previewText != null) {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(Color(0xFF0B0E14))
                                            .verticalScroll(rememberScrollState())
                                            .padding(12.dp)
                                    ) {
                                        Text(
                                            text = previewText,
                                            style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                                            color = Color(0xFFE2E8F0)
                                        )
                                    }
                                } else {
                                    Column(
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .verticalScroll(rememberScrollState())
                                    ) {
                                        if (session.media.synopsis.isNotBlank()) {
                                            Text(
                                                text = session.media.synopsis,
                                                style = MaterialTheme.typography.bodyLarge,
                                                color = Color.White.copy(alpha = 0.85f)
                                            )
                                        }
                                        Text(
                                            text = if (hasStreamUrl) {
                                                "Dieses Dokument liegt lokal/auf dem NAS vor. Tippe oben auf „Extern öffnen“, um es mit einer spezialisierten Dokumenten-App (z. B. PDF-Viewer) darzustellen."
                                            } else {
                                                "Offline-Metadaten sind auf diesem Gerät gespeichert. Sobald eine echte NAS- oder Upload-Dokumentdatei vorliegt, kann sie hier direkt geöffnet werden."
                                            },
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = Color.White.copy(alpha = 0.65f)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    !hasStreamUrl -> {
                        // Seed / Demo metadata fallback
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                            modifier = Modifier.padding(24.dp)
                        ) {
                            CoverArtwork(
                                coverUrl = session.media.customCoverUrl ?: session.media.coverUrl,
                                coverKey = session.media.coverKey,
                                contentDescription = session.title,
                                modifier = Modifier
                                    .size(width = 180.dp, height = 250.dp)
                                    .clip(RoundedCornerShape(16.dp))
                            )
                            Text(
                                text = if (session.isOfflinePlayback) "Offline-Vorschau gespeichert" else "Vorschau-Modus (Demokatalog)",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.primary
                            )
                            Text(
                                text = if (session.isOfflinePlayback) {
                                    "Dieser Demokatalog-Eintrag ist offline auf diesem Gerät vorgemerkt. Sobald ein echter NAS-Stream existiert, wird die Datei direkt offline geladen."
                                } else {
                                    "Für diesen Demotitel ist keine aktive lokale Videodatei hinterlegt. Verknüpfe im Admin-Bereich dein NAS oder lade eigene Mediendateien hoch."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = Color.White.copy(alpha = 0.75f)
                            )
                        }
                    }

                    isAudio -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            CoverArtwork(
                                coverUrl = session.media.customCoverUrl ?: session.media.coverUrl,
                                coverKey = session.media.coverKey,
                                contentDescription = session.title,
                                modifier = Modifier
                                    .size(220.dp)
                                    .clip(RoundedCornerShape(24.dp))
                            )
                            Text(session.title, style = MaterialTheme.typography.headlineSmall, color = Color.White)
                            Text(session.subtitle, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.7f))
                        }
                    }

                    else -> {
                        AndroidView(
                            factory = { ctx ->
                                PlayerView(ctx).apply {
                                    useController = true
                                    controllerShowTimeoutMs = preferences.playerControlsTimeoutSec * 1000
                                    layoutParams = ViewGroup.LayoutParams(
                                        ViewGroup.LayoutParams.MATCH_PARENT,
                                        ViewGroup.LayoutParams.MATCH_PARENT
                                    )
                                }
                            },
                            update = { pv ->
                                pv.player = exoPlayer
                                pv.controllerShowTimeoutMs = preferences.playerControlsTimeoutSec * 1000
                            },
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(RoundedCornerShape(16.dp))
                        )
                    }
                }

                if (playerError != null) {
                    Surface(
                        color = ext.danger.copy(alpha = 0.9f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(16.dp)
                    ) {
                        Text(
                            text = playerError.orEmpty(),
                            color = Color.White,
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(12.dp)
                        )
                    }
                }
            }

            // Custom control footer (skip intervals from UserPreferences + Next + Mark Watched)
            Surface(
                color = Color(0xFF10151F),
                border = BorderStroke(0.5.dp, Color.White.copy(alpha = 0.12f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (!isImage && !isOtherDocument && hasStreamUrl && durationMs > 0L) {
                        Slider(
                            value = currentPosMs.toFloat().coerceIn(0f, durationMs.toFloat()),
                            onValueChange = { exoPlayer?.seekTo(it.toLong()) },
                            valueRange = 0f..durationMs.toFloat(),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (!isImage && !isOtherDocument && hasStreamUrl) {
                                OutlinedButton(
                                    onClick = {
                                        val player = exoPlayer ?: return@OutlinedButton
                                        player.seekTo((player.currentPosition - preferences.playerSeekBackwardSec * 1000L).coerceAtLeast(0L))
                                    },
                                    modifier = Modifier.testTag("player_skip_back_button")
                                ) {
                                    Icon(Icons.Rounded.Replay, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("-${preferences.playerSeekBackwardSec}s")
                                }
                                FilledIconButton(
                                    onClick = {
                                        val player = exoPlayer ?: return@FilledIconButton
                                        if (player.isPlaying) player.pause() else player.play()
                                    },
                                    modifier = Modifier.testTag("player_play_pause_button")
                                ) {
                                    Icon(
                                        if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                        contentDescription = if (isPlaying) "Pause" else "Abspielen"
                                    )
                                }
                                OutlinedButton(
                                    onClick = {
                                        val player = exoPlayer ?: return@OutlinedButton
                                        player.seekTo(player.currentPosition + preferences.playerSeekForwardSec * 1000L)
                                    },
                                    modifier = Modifier.testTag("player_skip_forward_button")
                                ) {
                                    Text("+${preferences.playerSeekForwardSec}s")
                                    Spacer(Modifier.width(4.dp))
                                    Icon(Icons.Rounded.Forward30, contentDescription = null, modifier = Modifier.size(18.dp))
                                }
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { onMarkWatchedNow(session.media, session.episode) },
                                modifier = Modifier.testTag("player_mark_watched_button")
                            ) {
                                Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Gesehen")
                            }
                            if (queue.isNotEmpty()) {
                                Button(
                                    onClick = onPlayNext,
                                    modifier = Modifier.testTag("player_next_queue_button")
                                ) {
                                    Text("Nächster")
                                    Spacer(Modifier.width(4.dp))
                                    Icon(Icons.Rounded.SkipNext, contentDescription = null, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showQueueSheet) {
        ModalBottomSheet(onDismissRequest = { showQueueSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Warteschlange (${queue.size})", style = MaterialTheme.typography.headlineSmall)
                    if (queue.isNotEmpty()) {
                        TextButton(onClick = onClearQueue) { Text("Leeren") }
                    }
                }
                if (queue.isEmpty()) {
                    Text("Keine weiteren Titel in der Warteschlange.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    LazyColumn(
                        modifier = Modifier.heightIn(max = 320.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(queue, key = { it.queueId }) { qi ->
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(10.dp)
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(qi.media.title, style = MaterialTheme.typography.titleMedium)
                                        qi.episode?.let {
                                            Text("S${it.season}E${it.episode} · ${it.title}", style = MaterialTheme.typography.bodyMedium)
                                        }
                                    }
                                    IconButton(onClick = { onRemoveFromQueue(qi.queueId) }) {
                                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Entfernen")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCastSheet) {
        var manualHost by remember { mutableStateOf(castSession.host.orEmpty()) }
        var manualPort by remember { mutableStateOf("8009") }

        ModalBottomSheet(onDismissRequest = { showCastSheet = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Chromecast & Google Cast (Nativ LAN)", style = MaterialTheme.typography.headlineSmall)
                    TextButton(onClick = onScanCast, enabled = !castScanning && !castBusy) {
                        Text(if (castScanning) "Suche…" else "Erneut scannen")
                    }
                }

                if (castBusy || castScanning) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }

                if (!castStatusMessage.isNullOrBlank()) {
                    val isErr = castStatusMessage.contains("fehler", true) ||
                        castStatusMessage.contains("nicht", true) ||
                        castStatusMessage.contains("keine", true)
                    Surface(
                        color = (if (isErr) ext.warning else ext.success).copy(alpha = 0.16f),
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, (if (isErr) ext.warning else ext.success).copy(alpha = 0.45f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = castStatusMessage,
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }

                if (castSession.connected) {
                    Surface(
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(
                                "Verbunden mit ${castSession.deviceName ?: "Cast-Gerät"} (${castSession.playerState})",
                                fontWeight = FontWeight.SemiBold
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { onControlCast("PLAY") }, enabled = !castBusy) { Text("Play") }
                                OutlinedButton(onClick = { onControlCast("PAUSE") }, enabled = !castBusy) { Text("Pause") }
                                OutlinedButton(onClick = { onControlCast("STOP") }, enabled = !castBusy) { Text("Stop") }
                            }
                        }
                    }
                }
                if (castDevices.isEmpty()) {
                    Text(
                        if (castScanning) "Suche im Heimnetz nach Google Cast Geräten…" else "Keine Google Cast Empfänger per mDNS/SSDP gefunden.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else {
                    castDevices.forEach { dev ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = !castBusy) {
                                    onCastTo(dev, currentPosMs / 1000.0)
                                }
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(12.dp)
                            ) {
                                Icon(Icons.Rounded.Tv, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(dev.name, style = MaterialTheme.typography.titleMedium)
                                    Text("${dev.model} · ${dev.host}:${dev.port}", style = MaterialTheme.typography.bodyMedium)
                                }
                                Text("Senden", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                HorizontalDivider()
                Text("Direkte Chromecast-IP (Fallback)", style = MaterialTheme.typography.labelLarge)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    OutlinedTextField(
                        value = manualHost,
                        onValueChange = { manualHost = it },
                        placeholder = { Text("z. B. 192.168.178.50") },
                        singleLine = true,
                        modifier = Modifier.weight(0.65f).testTag("cast_manual_ip_input")
                    )
                    OutlinedTextField(
                        value = manualPort,
                        onValueChange = { manualPort = it },
                        placeholder = { Text("8009") },
                        singleLine = true,
                        modifier = Modifier.weight(0.35f)
                    )
                }
                Button(
                    onClick = {
                        onCastManualHost(
                            manualHost,
                            manualPort.toIntOrNull() ?: 8009,
                            currentPosMs / 1000.0
                        )
                    },
                    enabled = manualHost.isNotBlank() && !castBusy,
                    modifier = Modifier.fillMaxWidth().testTag("cast_manual_connect_button")
                ) {
                    Icon(Icons.Rounded.Cast, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Auf diese IP casten")
                }
            }
        }
    }
}
