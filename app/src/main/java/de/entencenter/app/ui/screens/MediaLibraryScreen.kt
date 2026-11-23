package de.entencenter.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
import de.entencenter.app.model.*
import de.entencenter.app.ui.components.*
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.AssistantViewModel
import de.entencenter.app.viewmodel.MainViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MediaLibraryScreen(
    mainViewModel: MainViewModel,
    assistantViewModel: AssistantViewModel,
    user: NasUser,
    preferences: UserPreferences
) {
    val catalog by mainViewModel.catalog.collectAsStateWithLifecycle()
    val catalogLoading by mainViewModel.catalogLoading.collectAsStateWithLifecycle()
    val enriching by mainViewModel.enrichingCatalog.collectAsStateWithLifecycle()
    val scanningNas by mainViewModel.scanningNas.collectAsStateWithLifecycle()
    val collections by mainViewModel.collections.collectAsStateWithLifecycle()
    val calendarReleases by mainViewModel.calendarReleases.collectAsStateWithLifecycle()
    val filmStarts by mainViewModel.filmStarts.collectAsStateWithLifecycle()
    val avatarUri by mainViewModel.assistantAvatarUri.collectAsStateWithLifecycle()
    val offlineDownloads by mainViewModel.offlineDownloads.collectAsStateWithLifecycle()
    val offlineProgressMap by mainViewModel.offlineProgressMap.collectAsStateWithLifecycle()

    val askDuckState by assistantViewModel.askDuckState.collectAsStateWithLifecycle()
    val recsState by assistantViewModel.recommendationsState.collectAsStateWithLifecycle()

    val ext = LocalEntenColors.current

    var selectedMedia by remember { mutableStateOf<NasMediaItem?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedCategoryFilter by remember { mutableStateOf<MediaKind?>(null) }
    var askDuckQuery by remember { mutableStateOf("") }
    var askDuckMode by remember { mutableStateOf(AskDuckMode.AUTO) }

    // Enforce user FSK limit
    val fskAllowedCatalog = remember(catalog, user.fskLimit) {
        catalog.filter { (it.fsk ?: 0) <= user.fskLimit }
    }

    val filteredCatalog = remember(fskAllowedCatalog, searchQuery, selectedCategoryFilter) {
        fskAllowedCatalog.filter { item ->
            val kindOk = selectedCategoryFilter == null || item.kind == selectedCategoryFilter
            val q = searchQuery.trim()
            val queryOk = q.isEmpty() ||
                item.title.contains(q, ignoreCase = true) ||
                item.genre.contains(q, ignoreCase = true) ||
                item.synopsis.contains(q, ignoreCase = true)
            kindOk && queryOk
        }
    }

    // Trigger initial behavior recommendations when catalog is ready
    LaunchedEffect(fskAllowedCatalog.size) {
        if (fskAllowedCatalog.isNotEmpty() && recsState is UiState.Idle && preferences.duckAssistantEnabled) {
            assistantViewModel.refreshRecommendations(fskAllowedCatalog, collections.size)
        }
    }

    val visibleOrder = remember(preferences.homeSectionOrder, preferences.hiddenHomeSections) {
        val hidden = preferences.hiddenHomeSections.toSet()
        preferences.homeSectionOrder.filterNot { hidden.contains(it) }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("media_library_screen")
    ) {
        // Top Search & Category Filter Header
        item(key = "library_controls") {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text("EntenTheke durchsuchen…") },
                    leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                    trailingIcon = {
                        if (searchQuery.isNotEmpty()) {
                            IconButton(onClick = { searchQuery = "" }) {
                                Icon(Icons.Rounded.Clear, contentDescription = "Suche leeren")
                            }
                        }
                    },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("library_search_input")
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    FilledTonalButton(
                        onClick = { mainViewModel.enrichCatalogFromInternet() },
                        enabled = !enriching && !scanningNas,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("enrich_catalog_button")
                    ) {
                        if (enriching) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, modifier = Modifier.size(18.dp))
                        }
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (enriching) "Lade Infos…" else "Info & Cover",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }

                    Button(
                        onClick = { mainViewModel.scanNasFoldersIntoCatalog() },
                        enabled = !scanningNas && !enriching,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .testTag("manual_nas_scan_button")
                    ) {
                        if (scanningNas) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        } else {
                            Icon(Icons.Rounded.Dns, contentDescription = null, modifier = Modifier.size(18.dp))
                        }
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (scanningNas) "Scanne NAS…" else "NAS-Scan jetzt",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(
                            selected = selectedCategoryFilter == null,
                            onClick = { selectedCategoryFilter = null },
                            label = { Text("Alle (${fskAllowedCatalog.size})") }
                        )
                    }
                    listOf(
                        MediaKind.MOVIE to "Filme",
                        MediaKind.SERIES to "Serien",
                        MediaKind.MUSIC to "Musik",
                        MediaKind.VIDEO to "Videos",
                        MediaKind.IMAGE to "Bilder",
                        MediaKind.OTHER to "Sonstiges"
                    ).forEach { (kind, label) ->
                        val count = fskAllowedCatalog.count { it.kind == kind }
                        if (count > 0) {
                            item {
                                FilterChip(
                                    selected = selectedCategoryFilter == kind,
                                    onClick = {
                                        selectedCategoryFilter = if (selectedCategoryFilter == kind) null else kind
                                    },
                                    label = { Text("$label ($count)") }
                                )
                            }
                        }
                    }
                }
            }
        }

        if (catalogLoading) {
            item {
                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            }
        }

        // If actively filtering/searching, display matching results grid row directly
        if (searchQuery.isNotBlank() || selectedCategoryFilter != null) {
            item(key = "filtered_results") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    SectionHeaderRow(
                        title = "Treffer (${filteredCatalog.size})",
                        icon = Icons.Rounded.FilterList
                    )
                    if (filteredCatalog.isEmpty()) {
                        Text(
                            "Keine passenden Einträge innerhalb FSK ${user.fskLimit} gefunden.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(filteredCatalog, key = { it.id }) { item ->
                                MediaPosterCard(
                                    item = item,
                                    onClick = { selectedMedia = item },
                                    onPlayClick = { mainViewModel.playMedia(item) }
                                )
                            }
                        }
                    }
                }
            }
        }

        // Dynamic ordered home rows
        visibleOrder.forEach { rowKey ->
            when (rowKey) {
                HomeRowKey.ASK_DUCK -> {
                    if (preferences.duckAssistantEnabled) {
                        item(key = "row_ask_duck") {
                            AskDuckSection(
                                avatarUri = avatarUri,
                                query = askDuckQuery,
                                onQueryChange = { askDuckQuery = it },
                                mode = askDuckMode,
                                onModeChange = { askDuckMode = it },
                                askState = askDuckState,
                                catalog = fskAllowedCatalog,
                                collections = collections,
                                onSubmit = {
                                    assistantViewModel.askDuck(askDuckQuery, askDuckMode, fskAllowedCatalog)
                                },
                                onClear = { assistantViewModel.clearAskDuck() },
                                onBatchWatchlist = { ids -> mainViewModel.batchAddToWatchlist(ids) },
                                onStartPlaylist = { items -> mainViewModel.startPlaylist(items) },
                                onSaveCollection = { type, title, summary, prompt, ids ->
                                    mainViewModel.saveCustomCollection(type, title, summary, prompt, ids)
                                },
                                onDeleteCollection = { id -> mainViewModel.deleteCollection(id) },
                                onSelectMedia = { selectedMedia = it },
                                onPlayMedia = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.RECOMMENDATIONS -> {
                    if (preferences.duckAssistantEnabled) {
                        item(key = "row_recommendations") {
                            RecommendationsSection(
                                avatarUri = avatarUri,
                                state = recsState,
                                catalog = fskAllowedCatalog,
                                onRefresh = {
                                    assistantViewModel.refreshRecommendations(fskAllowedCatalog, collections.size)
                                },
                                onSelectMedia = { selectedMedia = it },
                                onPlayMedia = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.DUCK_RADAR -> {
                    item(key = "row_duck_radar") {
                        DuckRadarSection(
                            calendarReleases = calendarReleases,
                            filmReleases = filmStarts.releases,
                            onOpenCalendar = { mainViewModel.navigateTo(EntenRoute.Calendar) },
                            onOpenFilmstarts = { mainViewModel.navigateTo(EntenRoute.Filmstarts) }
                        )
                    }
                }

                HomeRowKey.CONTINUE -> {
                    val list = fskAllowedCatalog.filter {
                        (it.watchedMinutes > 0 && it.totalDurationMinutes > 0 && it.watchedMinutes < it.totalDurationMinutes - 2) ||
                            (it.episodesWatchedCount > 0 && it.totalEpisodes != null && it.episodesWatchedCount < it.totalEpisodes)
                    }
                    if (list.isNotEmpty()) {
                        item(key = "row_continue") {
                            MediaCarouselRow(
                                title = rowKey.label,
                                icon = Icons.Rounded.PlayCircle,
                                items = list,
                                onSelect = { selectedMedia = it },
                                onPlay = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.RECENT -> {
                    val list = fskAllowedCatalog
                        .filter { !it.lastWatchedAt.isNullOrBlank() || it.watchedWithoutDate == true }
                        .sortedByDescending { it.lastWatchedAt ?: "" }
                    if (list.isNotEmpty()) {
                        item(key = "row_recent") {
                            MediaCarouselRow(
                                title = rowKey.label,
                                icon = Icons.Rounded.History,
                                items = list,
                                onSelect = { selectedMedia = it },
                                onPlay = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.WATCHLIST -> {
                    val list = fskAllowedCatalog.filter { it.inWatchlist }
                    if (list.isNotEmpty()) {
                        item(key = "row_watchlist") {
                            MediaCarouselRow(
                                title = "${rowKey.label} (${list.size})",
                                icon = Icons.Rounded.Bookmark,
                                items = list,
                                onSelect = { selectedMedia = it },
                                onPlay = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.RECENTLY_ADDED -> {
                    val list = fskAllowedCatalog.sortedByDescending { it.addedAt ?: "" }.take(14)
                    if (list.isNotEmpty()) {
                        item(key = "row_recently_added") {
                            MediaCarouselRow(
                                title = rowKey.label,
                                icon = Icons.Rounded.NewReleases,
                                items = list,
                                onSelect = { selectedMedia = it },
                                onPlay = { mainViewModel.playMedia(it) }
                            )
                        }
                    }
                }

                HomeRowKey.MOVIE -> kindRow(MediaKind.MOVIE, rowKey.label, Icons.Rounded.LocalMovies, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
                HomeRowKey.SERIES -> kindRow(MediaKind.SERIES, rowKey.label, Icons.Rounded.Tv, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
                HomeRowKey.IMAGE -> kindRow(MediaKind.IMAGE, rowKey.label, Icons.Rounded.PhotoLibrary, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
                HomeRowKey.MUSIC -> kindRow(MediaKind.MUSIC, rowKey.label, Icons.Rounded.MusicNote, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
                HomeRowKey.VIDEO -> kindRow(MediaKind.VIDEO, rowKey.label, Icons.Rounded.Videocam, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
                HomeRowKey.OTHER -> kindRow(MediaKind.OTHER, rowKey.label, Icons.Rounded.Folder, fskAllowedCatalog, { selectedMedia = it }) { mainViewModel.playMedia(it) }
            }
        }
    }

    selectedMedia?.let { currentSelected ->
        // Always reflect latest catalog state for selected item
        val liveItem = catalog.firstOrNull { it.id == currentSelected.id } ?: currentSelected
        MediaDetailSheet(
            item = liveItem,
            offlineDownloads = offlineDownloads,
            offlineProgressMap = offlineProgressMap,
            onDismiss = { selectedMedia = null },
            onPlay = { item, ep ->
                selectedMedia = null
                mainViewModel.playMedia(item, ep)
            },
            onAddToQueue = { item, ep -> mainViewModel.addToQueue(item, ep) },
            onToggleWatchlist = { mainViewModel.toggleWatchlist(liveItem.id) },
            onMarkWatched = { ep, watched, opts ->
                mainViewModel.markWatchedState(liveItem, ep, watched, opts)
            },
            onSearchOnlineMetadata = { q, kind -> mainViewModel.searchMediaOnline(q, kind) },
            onApplyMetadataUpdate = { updater -> mainViewModel.updateMediaMetadata(liveItem.id, updater) },
            onDownloadOffline = { item, ep -> mainViewModel.downloadForOffline(item, ep) },
            onDownloadSeasonOffline = { item, season -> mainViewModel.downloadSeasonForOffline(item, season) },
            onPlayOffline = { entry ->
                selectedMedia = null
                mainViewModel.playOfflineDownload(entry)
            },
            onDeleteOffline = { key -> mainViewModel.deleteOfflineDownload(key) }
        )
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.kindRow(
    kind: MediaKind,
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    catalog: List<NasMediaItem>,
    onSelect: (NasMediaItem) -> Unit,
    onPlay: (NasMediaItem) -> Unit
) {
    val itemsForKind = catalog.filter { it.kind == kind }
    if (itemsForKind.isNotEmpty()) {
        item(key = "row_${kind.name}") {
            MediaCarouselRow(
                title = "$title (${itemsForKind.size})",
                icon = icon,
                items = itemsForKind,
                onSelect = onSelect,
                onPlay = onPlay
            )
        }
    }
}

@Composable
private fun MediaCarouselRow(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    items: List<NasMediaItem>,
    onSelect: (NasMediaItem) -> Unit,
    onPlay: (NasMediaItem) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionHeaderRow(title = title, icon = icon)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            items(items, key = { it.id }) { item ->
                MediaPosterCard(
                    item = item,
                    onClick = { onSelect(item) },
                    onPlayClick = { onPlay(item) }
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AskDuckSection(
    avatarUri: String?,
    query: String,
    onQueryChange: (String) -> Unit,
    mode: AskDuckMode,
    onModeChange: (AskDuckMode) -> Unit,
    askState: UiState<AskDuckResponse>,
    catalog: List<NasMediaItem>,
    collections: List<NasSavedCollection>,
    onSubmit: () -> Unit,
    onClear: () -> Unit,
    onBatchWatchlist: (List<String>) -> Unit,
    onStartPlaylist: (List<NasMediaItem>) -> Unit,
    onSaveCollection: (String, String, String, String, List<String>) -> Unit,
    onDeleteCollection: (String) -> Unit,
    onSelectMedia: (NasMediaItem) -> Unit,
    onPlayMedia: (NasMediaItem) -> Unit
) {
    val ext = LocalEntenColors.current
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.large,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DuckAvatarImage(avatarUri = avatarUri, modifier = Modifier.size(40.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text("Frag die Ente (KI-Suche & Listen)", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "Erstelle per Prompt Merklisten, Playlists oder finde passende Titel.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    placeholder = { Text("z. B. ‚Spannende Sci-Fi-Filme unter FSK 16‘") },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("ask_duck_input")
                )
                Button(
                    onClick = onSubmit,
                    enabled = query.isNotBlank() && askState !is UiState.Loading,
                    modifier = Modifier
                        .height(54.dp)
                        .testTag("ask_duck_submit_button")
                ) {
                    if (askState is UiState.Loading) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(Icons.Rounded.AutoAwesome, contentDescription = "Fragen")
                    }
                }
            }

            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AskDuckMode.entries.forEach { m ->
                    FilterChip(
                        selected = mode == m,
                        onClick = { onModeChange(m) },
                        label = { Text(m.label) }
                    )
                }
            }

            when (askState) {
                is UiState.Error -> {
                    Text(askState.message, color = ext.danger, style = MaterialTheme.typography.bodyMedium)
                }
                is UiState.Success -> {
                    val resp = askState.data
                    val matchedItems = resp.matches.mapNotNull { m -> catalog.firstOrNull { it.id == m.mediaId } }
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(resp.duckAnswer, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                                IconButton(onClick = onClear) {
                                    Icon(Icons.Rounded.Close, contentDescription = "Ergebnis schließen")
                                }
                            }
                            if (matchedItems.isNotEmpty()) {
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(onClick = { onBatchWatchlist(matchedItems.map { it.id }) }) {
                                        Text("Alle auf Merkliste")
                                    }
                                    Button(onClick = { onStartPlaylist(matchedItems) }) {
                                        Text("Playlist starten")
                                    }
                                    resp.collectionSuggestion?.let { sug ->
                                        OutlinedButton(
                                            onClick = {
                                                onSaveCollection(
                                                    sug.collectionType,
                                                    sug.title.ifBlank { resp.query },
                                                    sug.criteriaSummary,
                                                    resp.query,
                                                    matchedItems.map { it.id }
                                                )
                                            }
                                        ) {
                                            Text("Liste speichern")
                                        }
                                    }
                                }
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    items(matchedItems, key = { it.id }) { item ->
                                        MediaPosterCard(
                                            item = item,
                                            onClick = { onSelectMedia(item) },
                                            onPlayClick = { onPlayMedia(item) },
                                            cardWidth = 140.dp
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                else -> Unit
            }

            if (collections.isNotEmpty()) {
                Text("Gespeicherte Enten-Listen", style = MaterialTheme.typography.labelLarge)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(collections, key = { it.id }) { col ->
                        InputChip(
                            selected = false,
                            onClick = {
                                val items = col.mediaIds.mapNotNull { id -> catalog.firstOrNull { it.id == id } }
                                if (items.isNotEmpty()) onStartPlaylist(items)
                            },
                            label = { Text("${col.title} (${col.mediaIds.size})") },
                            trailingIcon = {
                                Icon(
                                    Icons.Rounded.Close,
                                    contentDescription = "Liste löschen",
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clickable { onDeleteCollection(col.id) }
                                )
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RecommendationsSection(
    avatarUri: String?,
    state: UiState<DuckRecommendationData>,
    catalog: List<NasMediaItem>,
    onRefresh: () -> Unit,
    onSelectMedia: (NasMediaItem) -> Unit,
    onPlayMedia: (NasMediaItem) -> Unit
) {
    val ext = LocalEntenColors.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DuckAvatarImage(avatarUri = avatarUri, modifier = Modifier.size(30.dp))
                Text("Gummi-Enten Empfehlungen", style = MaterialTheme.typography.titleLarge)
            }
            TextButton(onClick = onRefresh, enabled = state !is UiState.Loading) {
                Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Neu")
            }
        }
        when (state) {
            is UiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            is UiState.Error -> Text(state.message, color = ext.danger, style = MaterialTheme.typography.bodyMedium)
            is UiState.Success -> {
                Text(
                    state.data.duckSummary,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                val recommended = state.data.items.mapNotNull { rec ->
                    catalog.firstOrNull { it.id == rec.mediaId }?.let { it to rec }
                }
                if (recommended.isNotEmpty()) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(recommended, key = { it.first.id }) { (item, rec) ->
                            MediaPosterCard(
                                item = item,
                                onClick = { onSelectMedia(item) },
                                onPlayClick = { onPlayMedia(item) },
                                badgeText = "${rec.score}% Match"
                            )
                        }
                    }
                }
            }
            else -> Unit
        }
    }
}

@Composable
private fun DuckRadarSection(
    calendarReleases: List<CalendarRelease>,
    filmReleases: List<FilmStartRelease>,
    onOpenCalendar: () -> Unit,
    onOpenFilmstarts: () -> Unit
) {
    val ext = LocalEntenColors.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionHeaderRow(
            title = "Enten-Radar (Kalender & Kino)",
            subtitle = "Bevorstehende Serien- & Film-Highlights",
            icon = Icons.Rounded.Radar,
            actionLabel = "Kalender",
            onActionClick = onOpenCalendar
        )
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(calendarReleases.take(6), key = { "cal-${it.id}" }) { rel ->
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier
                        .width(230.dp)
                        .clickable(onClick = onOpenCalendar)
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(10.dp)
                    ) {
                        CoverArtwork(
                            coverUrl = rel.coverUrl,
                            coverKey = rel.coverKey ?: "posterCyberBerlin",
                            contentDescription = rel.seriesTitle,
                            modifier = Modifier
                                .size(width = 56.dp, height = 82.dp)
                                .clip(RoundedCornerShape(8.dp))
                        )
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(rel.seriesTitle, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("S${rel.seasonNumber}E${rel.episodeNumber} · ${rel.releaseDate}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            Text(rel.provider, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                        }
                    }
                }
            }
            items(filmReleases.take(4), key = { "film-${it.id}" }) { film ->
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier
                        .width(230.dp)
                        .clickable(onClick = onOpenFilmstarts)
                ) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(10.dp)
                    ) {
                        CoverArtwork(
                            coverUrl = film.coverUrl ?: film.posterUrl,
                            coverKey = film.coverKey ?: "posterDarkMatter",
                            contentDescription = film.title,
                            modifier = Modifier
                                .size(width = 56.dp, height = 82.dp)
                                .clip(RoundedCornerShape(8.dp))
                        )
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(film.title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${film.channel} · ${film.releaseDate}", style = MaterialTheme.typography.labelSmall, color = ext.info)
                            Text(film.providerOrDistributor.ifBlank { film.genre }, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
}
