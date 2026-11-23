package de.entencenter.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.data.OfflineDownloadManager
import de.entencenter.app.model.MediaKind
import de.entencenter.app.model.OfflineDownloadEntry
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel

private data class DownloadCategoryTab(
    val kind: MediaKind?,
    val label: String,
    val icon: ImageVector
)

private val DOWNLOAD_TABS = listOf(
    DownloadCategoryTab(null, "Alle", Icons.Rounded.DownloadForOffline),
    DownloadCategoryTab(MediaKind.MOVIE, "Filme", Icons.Rounded.Movie),
    DownloadCategoryTab(MediaKind.SERIES, "Serien & Episoden", Icons.Rounded.Tv),
    DownloadCategoryTab(MediaKind.MUSIC, "Audio", Icons.Rounded.MusicNote),
    DownloadCategoryTab(MediaKind.VIDEO, "Video", Icons.Rounded.Videocam),
    DownloadCategoryTab(MediaKind.IMAGE, "Bilder", Icons.Rounded.PhotoLibrary),
    DownloadCategoryTab(MediaKind.OTHER, "Dokumente & Sonstiges", Icons.Rounded.Description)
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DownloadsScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    val downloads by mainViewModel.offlineDownloads.collectAsStateWithLifecycle()
    val progressMap by mainViewModel.offlineProgressMap.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var selectedKind by remember { mutableStateOf<MediaKind?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var confirmClearAll by remember { mutableStateOf(false) }

    val activeProgressList = remember(progressMap) {
        progressMap.values.filter { it.isDownloading }
    }
    val totalStoredBytes = remember(downloads) {
        downloads.sumOf { it.byteSize.coerceAtLeast(0L) }
    }
    val seriesEpisodesCount = remember(downloads) {
        downloads.count { it.kind == MediaKind.SERIES }
    }

    val filteredDownloads = remember(downloads, selectedKind, searchQuery) {
        val q = searchQuery.trim()
        downloads.filter { entry ->
            val kindOk = selectedKind == null || entry.kind == selectedKind
            val epCode = entry.episode?.let {
                "S${it.season.toString().padStart(2, '0')}E${it.episode.toString().padStart(2, '0')}"
            }.orEmpty()
            val queryOk = q.isEmpty() ||
                entry.title.contains(q, ignoreCase = true) ||
                entry.genre.contains(q, ignoreCase = true) ||
                entry.fileName.contains(q, ignoreCase = true) ||
                (entry.episode?.title?.contains(q, ignoreCase = true) == true) ||
                epCode.contains(q, ignoreCase = true)
            kindOk && queryOk
        }
    }

    val categoriesToDisplay = remember(selectedKind, filteredDownloads) {
        if (selectedKind != null) {
            listOfNotNull(selectedKind)
        } else {
            listOf(
                MediaKind.MOVIE,
                MediaKind.SERIES,
                MediaKind.MUSIC,
                MediaKind.VIDEO,
                MediaKind.IMAGE,
                MediaKind.OTHER
            ).filter { kind -> filteredDownloads.any { it.kind == kind } }
        }
    }

    val seriesGroups = remember(filteredDownloads) {
        filteredDownloads
            .filter { it.kind == MediaKind.SERIES }
            .groupBy { it.mediaId }
            .map { (mediaId, list) ->
                val first = list.first()
                val sortedEps = list.sortedWith(
                    compareBy<OfflineDownloadEntry> { it.episode?.season ?: 0 }
                        .thenBy { it.episode?.episode ?: 0 }
                )
                Triple(mediaId, first, sortedEps)
            }
            .sortedBy { it.second.title.lowercase() }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("downloads_screen")
    ) {
        item(key = "downloads_header") {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, ext.borderSubtle),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(16.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                Icons.Rounded.DownloadForOffline,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(30.dp)
                            )
                            Column {
                                Text(
                                    text = "Enten Download · Auf diesem Gerät",
                                    style = MaterialTheme.typography.titleLarge
                                )
                                Text(
                                    text = buildString {
                                        append("${downloads.size} ${if (downloads.size == 1) "Datei" else "Dateien"}")
                                        if (seriesEpisodesCount > 0) append(" · $seriesEpisodesCount Serien-Folgen")
                                        append(" · ${OfflineDownloadManager.formatBytes(totalStoredBytes)}")
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        if (downloads.isNotEmpty() && !confirmClearAll) {
                            OutlinedButton(
                                onClick = { confirmClearAll = true },
                                modifier = Modifier.testTag("downloads_clear_all_button")
                            ) {
                                Icon(Icons.Rounded.DeleteSweep, contentDescription = null, tint = ext.danger, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Alle löschen")
                            }
                        }
                    }

                    if (confirmClearAll) {
                        Surface(
                            color = ext.danger.copy(alpha = 0.12f),
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, ext.danger.copy(alpha = 0.45f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.padding(12.dp)
                            ) {
                                Text(
                                    text = "Alle Offline-Downloads löschen?",
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.weight(1f)
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton(onClick = { confirmClearAll = false }) {
                                        Text("Abbrechen")
                                    }
                                    Button(
                                        onClick = {
                                            confirmClearAll = false
                                            mainViewModel.clearAllOfflineDownloads()
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = ext.danger)
                                    ) {
                                        Text("Ja, löschen")
                                    }
                                }
                            }
                        }
                    }

                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        placeholder = { Text("Downloads durchsuchen…") },
                        leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                        trailingIcon = {
                            if (searchQuery.isNotEmpty()) {
                                IconButton(onClick = { searchQuery = "" }) {
                                    Icon(Icons.Rounded.Clear, contentDescription = "Suche leeren")
                                }
                            }
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        DOWNLOAD_TABS.forEach { tab ->
                            val count = if (tab.kind == null) downloads.size else downloads.count { it.kind == tab.kind }
                            FilterChip(
                                selected = selectedKind == tab.kind,
                                onClick = { selectedKind = tab.kind },
                                leadingIcon = {
                                    Icon(tab.icon, contentDescription = null, modifier = Modifier.size(16.dp))
                                },
                                label = { Text("${tab.label} ($count)") }
                            )
                        }
                    }
                }
            }
        }

        if (activeProgressList.isNotEmpty()) {
            item(key = "active_downloads_progress") {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.25f),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.padding(14.dp)
                    ) {
                        Text(
                            text = "Laufende Downloads (${activeProgressList.size})",
                            style = MaterialTheme.typography.titleMedium
                        )
                        activeProgressList.forEach { prog ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = prog.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    text = prog.percent?.let { "$it%" }
                                        ?: OfflineDownloadManager.formatBytes(prog.loadedBytes),
                                    style = MaterialTheme.typography.labelLarge,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                    }
                }
            }
        }

        if (downloads.isEmpty()) {
            item(key = "downloads_empty") {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(24.dp)
                    ) {
                        Icon(
                            Icons.Rounded.CloudOff,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(40.dp)
                        )
                        Text(
                            text = "Noch keine Offline-Downloads vorhanden",
                            style = MaterialTheme.typography.titleMedium
                        )
                        Text(
                            text = "Öffne in der EntenTheke bei einem Film, einer Serie, Audio, Video, Bild oder Dokument die Infokarte und tippe auf „Für offline speichern“.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Button(onClick = onBackHome) {
                            Text("Zur EntenTheke")
                        }
                    }
                }
            }
        } else if (filteredDownloads.isEmpty()) {
            item(key = "downloads_filter_empty") {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Keine gespeicherten Downloads für diesen Filter gefunden.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(20.dp)
                    )
                }
            }
        } else {
            categoriesToDisplay.forEach { category ->
                if (category == MediaKind.SERIES) {
                    if (seriesGroups.isNotEmpty()) {
                        item(key = "cat_header_series") {
                            CategorySectionHeader(
                                title = "Serien & Episoden (${seriesGroups.sumOf { it.third.size }})",
                                icon = Icons.Rounded.Tv
                            )
                        }
                        items(seriesGroups, key = { "series_group_${it.first}" }) { (mediaId, first, episodes) ->
                            SeriesDownloadGroupCard(
                                mediaId = mediaId,
                                headerEntry = first,
                                episodes = episodes,
                                onPlayEpisode = { entry -> mainViewModel.playOfflineDownload(entry) },
                                onDeleteEpisode = { key -> mainViewModel.deleteOfflineDownload(key) },
                                onDeleteSeries = { id -> mainViewModel.deleteSeriesOfflineDownloads(id) }
                            )
                        }
                    }
                } else {
                    val itemsForCat = filteredDownloads.filter { it.kind == category }
                    if (itemsForCat.isNotEmpty()) {
                        val tabMeta = DOWNLOAD_TABS.firstOrNull { it.kind == category }
                        item(key = "cat_header_${category.name}") {
                            CategorySectionHeader(
                                title = "${tabMeta?.label ?: category.name} (${itemsForCat.size})",
                                icon = tabMeta?.icon ?: Icons.Rounded.Folder
                            )
                        }
                        items(itemsForCat, key = { it.downloadKey }) { entry ->
                            OfflineEntryRowCard(
                                entry = entry,
                                onPlay = { mainViewModel.playOfflineDownload(entry) },
                                onDelete = { mainViewModel.deleteOfflineDownload(entry.downloadKey) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CategorySectionHeader(title: String, icon: ImageVector) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.padding(top = 4.dp)
    ) {
        Icon(
            icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(20.dp)
        )
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold
        )
    }
}

@Composable
private fun SeriesDownloadGroupCard(
    mediaId: String,
    headerEntry: OfflineDownloadEntry,
    episodes: List<OfflineDownloadEntry>,
    onPlayEpisode: (OfflineDownloadEntry) -> Unit,
    onDeleteEpisode: (String) -> Unit,
    onDeleteSeries: (String) -> Unit
) {
    val ext = LocalEntenColors.current
    val totalBytes = remember(episodes) { episodes.sumOf { it.byteSize.coerceAtLeast(0L) } }

    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, ext.borderSubtle),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                CoverArtwork(
                    coverUrl = headerEntry.mediaSnapshot.customCoverUrl ?: headerEntry.coverUrl,
                    coverKey = headerEntry.coverKey,
                    contentDescription = headerEntry.title,
                    modifier = Modifier
                        .size(width = 52.dp, height = 74.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = headerEntry.title,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = buildString {
                            append("${headerEntry.year} · ${episodes.size} ${if (episodes.size == 1) "Folge" else "Folgen"} offline")
                            if (totalBytes > 0L) append(" · ${OfflineDownloadManager.formatBytes(totalBytes)}")
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                IconButton(onClick = { onDeleteSeries(mediaId) }) {
                    Icon(
                        Icons.Rounded.DeleteSweep,
                        contentDescription = "Alle Folgen dieser Serie löschen",
                        tint = ext.danger
                    )
                }
            }

            HorizontalDivider(color = ext.borderSubtle)

            episodes.forEach { entry ->
                val ep = entry.episode
                val code = if (ep != null) {
                    "S${ep.season.toString().padStart(2, '0')}E${ep.episode.toString().padStart(2, '0')}"
                } else {
                    ""
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (code.isNotBlank()) "$code · ${ep?.title ?: entry.title}" else entry.title,
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = buildString {
                                append("${entry.totalDurationMinutes} Min.")
                                if (entry.byteSize > 0L) append(" · ${OfflineDownloadManager.formatBytes(entry.byteSize)}")
                                else if (!entry.fileSizeLabel.isNullOrBlank()) append(" · ${entry.fileSizeLabel}")
                                append(if (entry.hasMediaFile) " · Mediendatei offline" else " · Vorschau offline")
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (entry.hasMediaFile) ext.success else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    IconButton(onClick = { onPlayEpisode(entry) }) {
                        Icon(
                            Icons.Rounded.PlayCircleFilled,
                            contentDescription = "Folge im internen Player abspielen",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                    IconButton(onClick = { onDeleteEpisode(entry.downloadKey) }) {
                        Icon(
                            Icons.Rounded.Delete,
                            contentDescription = "Folge löschen",
                            tint = ext.danger
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun OfflineEntryRowCard(
    entry: OfflineDownloadEntry,
    onPlay: () -> Unit,
    onDelete: () -> Unit
) {
    val ext = LocalEntenColors.current

    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, ext.borderSubtle),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(12.dp)
        ) {
            if (entry.kind == MediaKind.OTHER) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.size(width = 56.dp, height = 76.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            Icons.Rounded.Description,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            } else {
                CoverArtwork(
                    coverUrl = entry.mediaSnapshot.customCoverUrl ?: entry.coverUrl,
                    coverKey = entry.coverKey,
                    contentDescription = entry.title,
                    modifier = Modifier
                        .size(width = 56.dp, height = 76.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
            }

            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    text = entry.title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = buildString {
                        append("${entry.year} · ${entry.genre}")
                        if (!entry.fileFormat.isNullOrBlank()) append(" · ${entry.fileFormat}")
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = buildString {
                        append(if (entry.hasMediaFile) "Auf Gerät gespeichert" else "Offline-Vorschau")
                        if (entry.byteSize > 0L) append(" · ${OfflineDownloadManager.formatBytes(entry.byteSize)}")
                        else if (!entry.fileSizeLabel.isNullOrBlank()) append(" · ${entry.fileSizeLabel}")
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (entry.hasMediaFile) ext.success else MaterialTheme.colorScheme.primary
                )
            }

            IconButton(onClick = onPlay) {
                Icon(
                    Icons.Rounded.PlayCircleFilled,
                    contentDescription = "Im internen Player abspielen",
                    tint = MaterialTheme.colorScheme.primary
                )
            }
            IconButton(onClick = onDelete) {
                Icon(
                    Icons.Rounded.Delete,
                    contentDescription = "Download löschen",
                    tint = ext.danger
                )
            }
        }
    }
}
