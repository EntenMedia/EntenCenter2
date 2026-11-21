package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.QueueMusic
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.entencenter.app.model.*
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.components.FskBadge
import de.entencenter.app.ui.components.WatchDatePickerDialog
import de.entencenter.app.ui.theme.LocalEntenColors
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun MediaDetailSheet(
    item: NasMediaItem,
    onDismiss: () -> Unit,
    onPlay: (NasMediaItem, NasSeriesEpisode?) -> Unit,
    onAddToQueue: (NasMediaItem, NasSeriesEpisode?) -> Unit,
    onToggleWatchlist: () -> Unit,
    onMarkWatched: (NasSeriesEpisode?, Boolean, MarkWatchedDateOptions) -> Unit,
    onSearchOnlineMetadata: suspend (String, String) -> List<MediaOnlineSearchCandidate>,
    onApplyMetadataUpdate: ((NasMediaItem) -> NasMediaItem) -> Unit
) {
    BackHandler { onDismiss() }

    val scope = rememberCoroutineScope()
    val ext = LocalEntenColors.current

    var watchDateTarget by remember { mutableStateOf<NasSeriesEpisode?>(null) }
    var showWatchDateDialog by remember { mutableStateOf(false) }

    var showMetadataEditor by remember { mutableStateOf(false) }
    var searchQuery by remember(item.id) { mutableStateOf(item.title) }
    var searchingOnline by remember { mutableStateOf(false) }
    var candidates by remember { mutableStateOf<List<MediaOnlineSearchCandidate>>(emptyList()) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        modifier = Modifier.testTag("media_detail_sheet")
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Header with cover and meta
            Row(
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                CoverArtwork(
                    coverUrl = item.customCoverUrl ?: item.coverUrl,
                    coverKey = item.coverKey,
                    contentDescription = item.title,
                    modifier = Modifier
                        .size(width = 116.dp, height = 168.dp)
                        .clip(RoundedCornerShape(14.dp))
                )
                Column(
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Text(item.title, style = MaterialTheme.typography.headlineSmall)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        FskBadge(item.fsk)
                        AssistChip(onClick = {}, label = { Text("${item.year}") })
                        AssistChip(onClick = {}, label = { Text(item.genre) })
                    }
                    if (!item.director.isNullOrBlank()) {
                        Text(
                            "Regie / Künstler: ${item.director}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (!item.studio.isNullOrBlank()) {
                        Text(
                            "Studio / Sender: ${item.studio}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Text(
                        "${item.codec} · ${item.nasPath.ifBlank { "Lokaler Vault" }}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            // Primary action buttons
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Button(
                    onClick = { onPlay(item, null) },
                    modifier = Modifier.testTag("detail_play_button")
                ) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Abspielen")
                }
                OutlinedButton(
                    onClick = { onAddToQueue(item, null) },
                    modifier = Modifier.testTag("detail_queue_button")
                ) {
                    Icon(Icons.AutoMirrored.Rounded.QueueMusic, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Warteschlange")
                }
                OutlinedButton(
                    onClick = onToggleWatchlist,
                    modifier = Modifier.testTag("detail_watchlist_button")
                ) {
                    Icon(
                        if (item.inWatchlist) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        contentDescription = null
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(if (item.inWatchlist) "Auf Merkliste" else "Merken")
                }
                OutlinedButton(
                    onClick = {
                        watchDateTarget = null
                        showWatchDateDialog = true
                    },
                    modifier = Modifier.testTag("detail_mark_watched_button")
                ) {
                    Icon(Icons.Rounded.CheckCircleOutline, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Gesehen-Status")
                }
                OutlinedButton(
                    onClick = { showMetadataEditor = !showMetadataEditor },
                    modifier = Modifier.testTag("detail_metadata_search_button")
                ) {
                    Icon(Icons.Rounded.ImageSearch, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Cover & Metadaten")
                }
            }

            if (item.synopsis.isNotBlank()) {
                Text(
                    text = item.synopsis,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }

            if (!item.cast.isNullOrEmpty()) {
                Text(
                    text = "Besetzung: ${item.cast.joinToString(", ")}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            // Online Metadata & Cover Search Panel
            if (showMetadataEditor) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Online-Metadaten & Cover laden", style = MaterialTheme.typography.titleMedium)
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                label = { Text("Suchtitel") },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            Button(
                                onClick = {
                                    searchingOnline = true
                                    scope.launch {
                                        val kindStr = if (item.kind == MediaKind.SERIES) "series" else "movie"
                                        candidates = onSearchOnlineMetadata(searchQuery, kindStr)
                                        searchingOnline = false
                                    }
                                },
                                enabled = !searchingOnline
                            ) {
                                Text(if (searchingOnline) "…" else "Suchen")
                            }
                        }

                        if (candidates.isNotEmpty()) {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                items(candidates, key = { it.id }) { cand ->
                                    Surface(
                                        color = MaterialTheme.colorScheme.surface,
                                        shape = RoundedCornerShape(12.dp),
                                        border = BorderStroke(1.dp, ext.borderSubtle),
                                        modifier = Modifier
                                            .width(190.dp)
                                            .clickable {
                                                onApplyMetadataUpdate { current ->
                                                    current.copy(
                                                        title = cand.title.ifBlank { current.title },
                                                        synopsis = cand.synopsis.ifBlank { current.synopsis },
                                                        genre = cand.genre.ifBlank { current.genre },
                                                        year = cand.year ?: current.year,
                                                        customCoverUrl = cand.coverUrl ?: current.customCoverUrl,
                                                        coverUrl = cand.coverUrl ?: current.coverUrl,
                                                        director = cand.director ?: current.director,
                                                        studio = cand.studio ?: current.studio,
                                                        cast = cand.cast.ifEmpty { current.cast },
                                                        fsk = cand.fsk ?: current.fsk
                                                    )
                                                }
                                                showMetadataEditor = false
                                            }
                                    ) {
                                        Column(modifier = Modifier.padding(8.dp)) {
                                            CoverArtwork(
                                                coverUrl = cand.coverUrl,
                                                coverKey = item.coverKey,
                                                contentDescription = cand.title,
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(120.dp)
                                                    .clip(RoundedCornerShape(8.dp))
                                            )
                                            Spacer(Modifier.height(6.dp))
                                            Text(cand.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                "${cand.year ?: ""} · ${cand.sourceLabel}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Series Episodes
            if (!item.episodes.isNullOrEmpty()) {
                Text(
                    text = "Episoden (${item.episodes.count { it.watched }}/${item.episodes.size} gesehen)",
                    style = MaterialTheme.typography.titleLarge
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item.episodes.forEach { ep ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, ext.borderSubtle),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(10.dp)
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "S${ep.season.toString().padStart(2, '0')}E${ep.episode.toString().padStart(2, '0')} · ${ep.title}",
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    if (ep.summary.isNotBlank()) {
                                        Text(
                                            text = ep.summary,
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Text(
                                        text = "${ep.durationMinutes} Min. ${if (ep.fileSize.isNotBlank()) "· ${ep.fileSize}" else ""}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(
                                    onClick = {
                                        if (ep.watched) {
                                            onMarkWatched(ep, false, MarkWatchedDateOptions())
                                        } else {
                                            watchDateTarget = ep
                                            showWatchDateDialog = true
                                        }
                                    }
                                ) {
                                    Icon(
                                        if (ep.watched) Icons.Rounded.CheckCircle else Icons.Rounded.RadioButtonUnchecked,
                                        contentDescription = "Episode gesehen markieren",
                                        tint = if (ep.watched) ext.success else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                IconButton(onClick = { onPlay(item, ep) }) {
                                    Icon(
                                        Icons.Rounded.PlayCircleFilled,
                                        contentDescription = "Episode abspielen",
                                        tint = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showWatchDateDialog) {
        WatchDatePickerDialog(
            title = watchDateTarget?.let { "${item.title} S${it.season}E${it.episode}" } ?: item.title,
            releaseDate = item.releaseDate,
            onConfirm = { opts ->
                onMarkWatched(watchDateTarget, true, opts)
                showWatchDateDialog = false
            },
            onDismiss = { showWatchDateDialog = false }
        )
    }
}
