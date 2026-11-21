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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.data.GermanMediaProviders
import de.entencenter.app.data.GermanProviderCategory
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

private enum class CalendarReleaseTypeFilter(val label: String) {
    ALL("Alle Typen"),
    SERIES_START("Serienstarts"),
    SEASON_RESTART("Staffelstarts"),
    NEW_EPISODE("Neue Folgen")
}

private fun releaseTypeBadge(rel: CalendarRelease): Pair<String, CalendarReleaseTypeFilter> = when {
    rel.seasonNumber == 1 && rel.episodeNumber == 1 -> "Serienstart" to CalendarReleaseTypeFilter.SERIES_START
    rel.isSeasonPremiere || rel.episodeNumber == 1 -> "Staffelstart" to CalendarReleaseTypeFilter.SEASON_RESTART
    else -> "Neue Folge" to CalendarReleaseTypeFilter.NEW_EPISODE
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun SeriesCalendarScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val releases by mainViewModel.calendarReleases.collectAsStateWithLifecycle()
    val refreshing by mainViewModel.calendarRefreshing.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var selectedCategory by remember { mutableStateOf(GermanProviderCategory.ALL) }
    var selectedProvider by remember { mutableStateOf("Alle") }
    var selectedTypeFilter by remember { mutableStateOf(CalendarReleaseTypeFilter.ALL) }
    var onlyFavorites by remember { mutableStateOf(false) }
    var onlyNasMatch by remember { mutableStateOf(false) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showAllProvidersSheet by remember { mutableStateOf(false) }

    val providerCounts = remember(releases) {
        val map = HashMap<String, Int>()
        releases.forEach { rel ->
            val key = rel.provider.trim().lowercase(Locale.ROOT)
            map[key] = (map[key] ?: 0) + 1
        }
        map
    }

    val categoryProviders = remember(selectedCategory, releases) {
        val extra = releases.map { it.provider }.distinct()
        val full = GermanMediaProviders.providersForCategory(selectedCategory, extra)
        val sorted = full.sortedWith(
            compareByDescending<String> { (providerCounts[it.lowercase(Locale.ROOT)] ?: 0) > 0 }
        )
        listOf("Alle") + sorted
    }

    val filtered = remember(
        releases,
        selectedCategory,
        selectedProvider,
        selectedTypeFilter,
        onlyFavorites,
        onlyNasMatch
    ) {
        releases.filter { rel ->
            val categoryMatch = selectedCategory == GermanProviderCategory.ALL ||
                GermanMediaProviders.categoryForProvider(rel.provider) == selectedCategory
            val providerMatch = selectedProvider == "Alle" ||
                rel.provider.equals(selectedProvider, ignoreCase = true)
            val (_, typeCat) = releaseTypeBadge(rel)
            val typeMatch = selectedTypeFilter == CalendarReleaseTypeFilter.ALL || typeCat == selectedTypeFilter
            categoryMatch &&
                providerMatch &&
                typeMatch &&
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
                    enabled = !refreshing,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("calendar_refresh_online_button")
                ) {
                    if (refreshing) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onPrimary
                        )
                    } else {
                        Icon(Icons.Rounded.CloudSync, contentDescription = null)
                    }
                    Spacer(Modifier.width(6.dp))
                    Text(if (refreshing) "Lade DE-Sender…" else "Online aktualisieren")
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
                // Anbieter-Kategorien (Streaming, Öffentlich-Rechtlich, Privat, Pay-TV)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(GermanProviderCategory.entries) { cat ->
                        FilterChip(
                            selected = selectedCategory == cat,
                            onClick = {
                                selectedCategory = cat
                                if (selectedProvider != "Alle" &&
                                    cat != GermanProviderCategory.ALL &&
                                    GermanMediaProviders.categoryForProvider(selectedProvider) != cat
                                ) {
                                    selectedProvider = "Alle"
                                }
                            },
                            label = { Text(cat.label) },
                            modifier = Modifier.testTag("calendar_category_${cat.name.lowercase(Locale.ROOT)}")
                        )
                    }
                }

                // Vollständige deutsche Anbieter- und Senderliste + Verzeichnis-Button
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        items(categoryProviders) { p ->
                            val count = if (p == "Alle") releases.size else (providerCounts[p.lowercase(Locale.ROOT)] ?: 0)
                            val labelText = if (p == "Alle" || count > 0) "$p ($count)" else p
                            FilterChip(
                                selected = selectedProvider.equals(p, ignoreCase = true),
                                onClick = { selectedProvider = p },
                                label = { Text(labelText) }
                            )
                        }
                    }
                    FilledTonalIconButton(
                        onClick = { showAllProvidersSheet = true },
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .testTag("calendar_all_providers_button")
                    ) {
                        Icon(Icons.Rounded.Tv, contentDescription = "Alle deutschen Anbieter anzeigen")
                    }
                }

                // Starttyp + Favoriten / NAS-Abgleich
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(CalendarReleaseTypeFilter.entries) { tf ->
                        FilterChip(
                            selected = selectedTypeFilter == tf,
                            onClick = { selectedTypeFilter = tf },
                            label = { Text(tf.label) }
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

        if (filtered.isEmpty()) {
            item {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.padding(20.dp)
                    ) {
                        Icon(
                            Icons.Rounded.LiveTv,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(36.dp)
                        )
                        Text(
                            text = if (selectedProvider != "Alle") {
                                "Aktuell keine Einträge für $selectedProvider im gewählten Filter"
                            } else {
                                "Keine passenden Serienstarts oder Folgen im aktuellen Filter"
                            },
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "Aktualisiere das Live-TV- & Streaming-Programm oder merke eine Serie direkt für diesen Anbieter vor.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    selectedCategory = GermanProviderCategory.ALL
                                    selectedProvider = "Alle"
                                    selectedTypeFilter = CalendarReleaseTypeFilter.ALL
                                    onlyFavorites = false
                                    onlyNasMatch = false
                                }
                            ) {
                                Text("Filter zurücksetzen")
                            }
                            Button(onClick = { showAddDialog = true }) {
                                Text("Serie vormerken")
                            }
                        }
                    }
                }
            }
        } else {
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
    }

    if (showAddDialog) {
        ManualSeriesAddDialog(
            mainViewModel = mainViewModel,
            initialProvider = if (selectedProvider != "Alle") selectedProvider else "Paramount+",
            onDismiss = { showAddDialog = false }
        )
    }

    if (showAllProvidersSheet) {
        AllGermanProvidersSheet(
            providerCounts = providerCounts,
            selectedProvider = selectedProvider,
            extraProviders = releases.map { it.provider }.distinct(),
            onSelectProvider = { chosenCategory, chosenProvider ->
                selectedCategory = chosenCategory
                selectedProvider = chosenProvider
                showAllProvidersSheet = false
            },
            onDismiss = { showAllProvidersSheet = false }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun AllGermanProvidersSheet(
    providerCounts: Map<String, Int>,
    selectedProvider: String,
    extraProviders: List<String>,
    onSelectProvider: (GermanProviderCategory, String) -> Unit,
    onDismiss: () -> Unit
) {
    var search by remember { mutableStateOf("") }
    val categories = remember {
        listOf(
            GermanProviderCategory.STREAMING,
            GermanProviderCategory.PUBLIC_TV,
            GermanProviderCategory.PRIVATE_TV,
            GermanProviderCategory.PAY_TV
        )
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "Deutsche Streaming- & TV-Anbieter",
                        style = MaterialTheme.typography.headlineSmall
                    )
                    Text(
                        "${GermanMediaProviders.allProviders.size} Streaming-Dienste, Mediatheken & TV-Stationen",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                TextButton(onClick = { onSelectProvider(GermanProviderCategory.ALL, "Alle") }) {
                    Text("Alle")
                }
            }

            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Anbieter oder Sender suchen (z. B. Paramount+, ZDF, Joyn)…") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("calendar_provider_directory_search")
            )

            val q = search.trim().lowercase(Locale.ROOT)
            categories.forEach { cat ->
                val providers = GermanMediaProviders.providersForCategory(cat, extraProviders)
                    .filter { q.isEmpty() || it.lowercase(Locale.ROOT).contains(q) }
                if (providers.isNotEmpty()) {
                    Text(
                        text = "${cat.label} (${providers.size})",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        providers.forEach { name ->
                            val count = providerCounts[name.lowercase(Locale.ROOT)] ?: 0
                            val label = if (count > 0) "$name ($count)" else name
                            FilterChip(
                                selected = selectedProvider.equals(name, ignoreCase = true),
                                onClick = { onSelectProvider(cat, name) },
                                label = { Text(label) }
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CalendarReleaseCard(
    release: CalendarRelease,
    onToggleFavorite: (String) -> Unit,
    onDelete: () -> Unit,
    borderColor: Color,
    successColor: Color
) {
    val (typeLabel, typeFilter) = releaseTypeBadge(release)
    val typeBg = when (typeFilter) {
        CalendarReleaseTypeFilter.SERIES_START -> MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
        CalendarReleaseTypeFilter.SEASON_RESTART -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.22f)
        else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)
    }
    val typeFg = when (typeFilter) {
        CalendarReleaseTypeFilter.SERIES_START -> MaterialTheme.colorScheme.primary
        CalendarReleaseTypeFilter.SEASON_RESTART -> MaterialTheme.colorScheme.tertiary
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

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

                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Surface(color = typeBg, shape = RoundedCornerShape(6.dp)) {
                        Text(
                            text = typeLabel,
                            style = MaterialTheme.typography.labelSmall,
                            color = typeFg,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                    Surface(
                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.55f),
                        shape = RoundedCornerShape(6.dp)
                    ) {
                        Text(
                            text = release.provider,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp)
                        )
                    }
                }

                Text(
                    text = "Staffel ${release.seasonNumber}, Folge ${release.episodeNumber} · ${release.episodeTitle}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = "${release.releaseDate} · ${release.genre}",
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
    initialProvider: String,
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
    var provider by remember { mutableStateOf(initialProvider.ifBlank { "Paramount+" }) }
    var synopsis by remember { mutableStateOf("") }
    var coverUrl by remember { mutableStateOf<String?>(null) }
    var pinFavorite by remember { mutableStateOf(true) }

    val quickProviders = remember {
        listOf(
            "Paramount+", "Netflix", "Prime Video", "Disney+", "Joyn", "RTL+",
            "ZDF", "ZDF Mediathek", "Das Erste", "ARD Mediathek",
            "ProSieben", "Sat.1", "Kabel Eins", "RTL", "VOX", "WOW", "Apple TV+", "MagentaTV"
        )
    }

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
                        label = { Text("Serie online suchen") },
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
                OutlinedTextField(value = provider, onValueChange = { provider = it }, label = { Text("Sender / Streaming-Anbieter") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(quickProviders) { qp ->
                        FilterChip(
                            selected = provider.equals(qp, ignoreCase = true),
                            onClick = { provider = qp },
                            label = { Text(qp) }
                        )
                    }
                }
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
