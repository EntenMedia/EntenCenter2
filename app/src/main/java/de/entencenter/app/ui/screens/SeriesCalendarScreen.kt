package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.model.CalendarRelease
import de.entencenter.app.model.SeriesLookupCandidate
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.components.FskBadge
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SeriesCalendarScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val releases by mainViewModel.calendarReleases.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var selectedProvider by remember { mutableStateOf("Alle") }
    var onlyFavorites by remember { mutableStateOf(false) }
    var onlyNasMatch by remember { mutableStateOf(false) }
    var showAddDialog by remember { mutableStateOf(false) }

    val providers = remember(releases) {
        listOf("Alle") + releases.map { it.provider }.distinct().sorted()
    }

    val filtered = remember(releases, selectedProvider, onlyFavorites, onlyNasMatch) {
        releases.filter { rel ->
            (selectedProvider == "Alle" || rel.provider.equals(selectedProvider, ignoreCase = true)) &&
                (!onlyFavorites || rel.favorite.isFavorite) &&
                (!onlyNasMatch || rel.nasMatch.matched)
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("series_calendar_screen")
    ) {
        item {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Button(
                    onClick = { mainViewModel.refreshCalendarOnline() },
                    modifier = Modifier.weight(1f).testTag("calendar_refresh_online_button")
                ) {
                    Icon(Icons.Rounded.CloudSync, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Online aktualisieren")
                }
                OutlinedButton(
                    onClick = { showAddDialog = true },
                    modifier = Modifier.testTag("calendar_add_manual_button")
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null)
                    Spacer(Modifier.width(4.dp))
                    Text("Serie vormerken")
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(providers) { p ->
                        FilterChip(
                            selected = selectedProvider == p,
                            onClick = { selectedProvider = p },
                            label = { Text(p) }
                        )
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = onlyFavorites,
                        onClick = { onlyFavorites = !onlyFavorites },
                        label = { Text("Nur Favoriten") },
                        leadingIcon = { Icon(Icons.Rounded.Star, contentDescription = null, modifier = Modifier.size(16.dp)) }
                    )
                    FilterChip(
                        selected = onlyNasMatch,
                        onClick = { onlyNasMatch = !onlyNasMatch },
                        label = { Text("Auf NAS vorhanden") },
                        leadingIcon = { Icon(Icons.Rounded.Dns, contentDescription = null, modifier = Modifier.size(16.dp)) }
                    )
                }
            }
        }

        items(filtered, key = { it.id }) { rel ->
            CalendarReleaseCard(
                release = rel,
                onToggleFavorite = { action -> mainViewModel.toggleSeriesFavorite(rel.seriesTitle, action) },
                onDelete = { mainViewModel.deleteCalendarRelease(rel.id) },
                borderColor = ext.borderSubtle,
                successColor = ext.success
            )
        }
    }

    if (showAddDialog) {
        ManualSeriesAddDialog(
            mainViewModel = mainViewModel,
            onDismiss = { showAddDialog = false }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CalendarReleaseCard(
    release: CalendarRelease,
    onToggleFavorite: (String) -> Unit,
    onDelete: () -> Unit,
    borderColor: androidx.compose.ui.graphics.Color,
    successColor: androidx.compose.ui.graphics.Color
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, borderColor),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(12.dp)
        ) {
            CoverArtwork(
                coverUrl = release.coverUrl,
                coverKey = release.coverKey ?: "posterCyberBerlin",
                contentDescription = release.seriesTitle,
                modifier = Modifier
                    .size(width = 86.dp, height = 124.dp)
                    .clip(RoundedCornerShape(10.dp))
            )
            Column(
                verticalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier.weight(1f)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = release.seriesTitle,
                        style = MaterialTheme.typography.titleLarge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    FskBadge(release.fsk)
                }
                Text(
                    text = "Staffel ${release.seasonNumber}, Folge ${release.episodeNumber} · ${release.episodeTitle}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "${release.releaseDate} · ${release.provider} · ${release.genre}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                if (release.synopsis.isNotBlank()) {
                    Text(
                        text = release.synopsis,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Surface(
                    color = (if (release.nasMatch.matched) successColor else MaterialTheme.colorScheme.surfaceVariant).copy(alpha = 0.2f),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = release.nasMatch.statusLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (release.nasMatch.matched) successColor else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }

                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val isPinned = release.favorite.isFavorite && release.favorite.source == "manual"
                    val isMuted = !release.favorite.isFavorite && release.favorite.source == "manual"
                    FilterChip(
                        selected = release.favorite.isFavorite,
                        onClick = { onToggleFavorite(if (isPinned) "auto" else "pin") },
                        label = { Text(if (release.favorite.isFavorite) "Favorit" else "Merken") },
                        leadingIcon = {
                            Icon(
                                if (release.favorite.isFavorite) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    )
                    FilterChip(
                        selected = isMuted,
                        onClick = { onToggleFavorite(if (isMuted) "auto" else "mute") },
                        label = { Text(if (isMuted) "Stumm" else "Ausblenden") }
                    )
                    IconButton(onClick = onDelete) {
                        Icon(Icons.Rounded.DeleteOutline, contentDescription = "Eintrag entfernen")
                    }
                }
            }
        }
    }
}

@Composable
private fun ManualSeriesAddDialog(
    mainViewModel: MainViewModel,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var searchText by remember { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var candidates by remember { mutableStateOf<List<SeriesLookupCandidate>>(emptyList()) }

    var title by remember { mutableStateOf("") }
    var season by remember { mutableStateOf("1") }
    var episode by remember { mutableStateOf("1") }
    var episodeTitle by remember { mutableStateOf("") }
    var releaseDate by remember {
        mutableStateOf(SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()))
    }
    var provider by remember { mutableStateOf("ARD Mediathek") }
    var synopsis by remember { mutableStateOf("") }
    var coverUrl by remember { mutableStateOf<String?>(null) }
    var pinFavorite by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Serie suchen & vormerken") },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.verticalScroll(rememberScrollState())
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = searchText,
                        onValueChange = { searchText = it },
                        label = { Text("Online suchen (TVMaze)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = {
                            searching = true
                            scope.launch {
                                candidates = mainViewModel.searchSeriesOnline(searchText)
                                searching = false
                            }
                        },
                        enabled = searchText.isNotBlank() && !searching
                    ) { Text(if (searching) "…" else "Suche") }
                }

                if (candidates.isNotEmpty()) {
                    candidates.take(4).forEach { cand ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    title = cand.title
                                    season = cand.season.toString()
                                    episode = cand.episode.toString()
                                    episodeTitle = cand.episodeTitle
                                    if (cand.releaseDate.isNotBlank()) releaseDate = cand.releaseDate
                                    provider = cand.provider
                                    synopsis = cand.synopsis
                                    coverUrl = cand.coverUrl
                                }
                        ) {
                            Column(modifier = Modifier.padding(8.dp)) {
                                Text(cand.title, fontWeight = FontWeight.SemiBold)
                                Text("${cand.provider} · ${cand.releaseDate}", style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }

                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Serientitel") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = season, onValueChange = { season = it }, label = { Text("Staffel") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = episode, onValueChange = { episode = it }, label = { Text("Folge") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = episodeTitle, onValueChange = { episodeTitle = it }, label = { Text("Episodentitel") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = releaseDate, onValueChange = { releaseDate = it }, label = { Text("Startdatum (JJJJ-MM-TT)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = provider, onValueChange = { provider = it }, label = { Text("Sender / Anbieter") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Direkt als Favorit anheften")
                    Switch(checked = pinFavorite, onCheckedChange = { pinFavorite = it })
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (title.isNotBlank()) {
                        mainViewModel.addManualSeries(
                            title = title,
                            season = season.toIntOrNull() ?: 1,
                            episode = episode.toIntOrNull() ?: 1,
                            episodeTitle = episodeTitle,
                            releaseDate = releaseDate,
                            provider = provider,
                            synopsis = synopsis,
                            coverUrl = coverUrl,
                            pinFavorite = pinFavorite
                        )
                        onDismiss()
                    }
                },
                enabled = title.isNotBlank()
            ) { Text("Hinzufügen") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Abbrechen") } }
    )
}
