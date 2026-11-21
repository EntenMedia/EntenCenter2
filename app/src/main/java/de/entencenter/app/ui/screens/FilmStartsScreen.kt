package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.model.FilmStartRelease
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.components.FskBadge
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FilmStartsScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val response by mainViewModel.filmStarts.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var regionFilter by remember { mutableStateOf("Alle") }
    var channelFilter by remember { mutableStateOf("Alle") }
    var onlyFavorites by remember { mutableStateOf(false) }

    val filtered = remember(response.releases, regionFilter, channelFilter, onlyFavorites) {
        response.releases.filter { rel ->
            val regionOk = regionFilter == "Alle" || rel.region.contains(regionFilter, ignoreCase = true)
            val channelOk = channelFilter == "Alle" || rel.channel.contains(channelFilter, ignoreCase = true)
            val favOk = !onlyFavorites || rel.favorite.isFavorite
            regionOk && channelOk && favOk
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("filmstarts_screen")
    ) {
        item {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Button(
                    onClick = { mainViewModel.refreshFilmstartsOnline() },
                    modifier = Modifier.testTag("filmstarts_refresh_button")
                ) {
                    Icon(Icons.Rounded.CloudSync, contentDescription = null)
                    Spacer(Modifier.width(6.dp))
                    Text("Live DE/AT laden")
                }
                Text(
                    text = "${filtered.size} Starts · ${response.fetchMethod}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        if (!response.fetchWarning.isNullOrBlank()) {
            item {
                Surface(
                    color = ext.warning.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, ext.warning.copy(alpha = 0.4f))
                ) {
                    Text(
                        text = response.fetchWarning.orEmpty(),
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }
        }

        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("Alle", "DE", "AT").forEach { r ->
                    FilterChip(selected = regionFilter == r, onClick = { regionFilter = r }, label = { Text("Region: $r") })
                }
                listOf("Alle", "Kino", "Streaming").forEach { c ->
                    FilterChip(selected = channelFilter == c, onClick = { channelFilter = c }, label = { Text(c) })
                }
                FilterChip(
                    selected = onlyFavorites,
                    onClick = { onlyFavorites = !onlyFavorites },
                    label = { Text("Favoriten") },
                    leadingIcon = { Icon(Icons.Rounded.Star, contentDescription = null, modifier = Modifier.size(16.dp)) }
                )
            }
        }

        items(filtered, key = { it.id }) { film ->
            FilmStartCard(
                film = film,
                onToggleFav = { action -> mainViewModel.toggleFilmFavorite(film.title, action) },
                borderColor = ext.borderSubtle,
                successColor = ext.success
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilmStartCard(
    film: FilmStartRelease,
    onToggleFav: (String) -> Unit,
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
                coverUrl = film.coverUrl ?: film.posterUrl,
                coverKey = film.coverKey ?: "posterDarkMatter",
                contentDescription = film.title,
                modifier = Modifier
                    .size(width = 86.dp, height = 124.dp)
                    .clip(RoundedCornerShape(10.dp))
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = film.title,
                        style = MaterialTheme.typography.titleLarge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    FskBadge(film.fsk)
                }
                Text(
                    text = "${film.releaseDate} (${film.region}) · ${film.channel}",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                if (film.providerOrDistributor.isNotBlank() || film.genre.isNotBlank()) {
                    Text(
                        text = listOf(film.providerOrDistributor, film.genre).filter { it.isNotBlank() }.joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (film.synopsis.isNotBlank()) {
                    Text(
                        text = film.synopsis,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Surface(
                    color = (if (film.nasMatch.availableOnNas) successColor else MaterialTheme.colorScheme.surfaceVariant).copy(alpha = 0.2f),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = film.nasMatch.statusLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (film.nasMatch.availableOnNas) successColor else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = film.favorite.isFavorite,
                        onClick = { onToggleFav(if (film.favorite.isFavorite) "unpin" else "pin") },
                        label = { Text(if (film.favorite.isFavorite) "Gemerkt" else "Merken") },
                        leadingIcon = {
                            Icon(
                                if (film.favorite.isFavorite) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    )
                    FilterChip(
                        selected = !film.favorite.isFavorite && film.favorite.source == "manual",
                        onClick = { onToggleFav("mute") },
                        label = { Text("Stummschalten") }
                    )
                }
            }
        }
    }
}
