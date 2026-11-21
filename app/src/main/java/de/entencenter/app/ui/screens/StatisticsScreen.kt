package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.ui.components.CoverArtwork
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StatisticsScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val stats by mainViewModel.statistics.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var chartRange by remember { mutableStateOf("week") } // "week" | "month" | "year"
    var historyQuery by remember { mutableStateOf("") }

    val chartPoints = remember(stats, chartRange) {
        when (chartRange) {
            "month" -> stats.monthlyTrend.map { it.label to it.hours }
            "year" -> stats.yearlyTrend.map { it.label to it.hours }
            else -> stats.weeklyTrend.map { it.label to it.hours }
        }
    }

    val filteredHistory = remember(stats.historyItems, historyQuery) {
        val q = historyQuery.trim()
        if (q.isEmpty()) stats.historyItems
        else stats.historyItems.filter {
            it.title.contains(q, ignoreCase = true) || it.genre.contains(q, ignoreCase = true)
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("statistics_screen")
    ) {
        // KPI Summary Cards
        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                maxItemsInEachRow = 3,
                modifier = Modifier.fillMaxWidth()
            ) {
                StatKpiCard("Diese Woche", "${stats.totals.weekHours} Std.", Modifier.weight(1f), ext.borderSubtle)
                StatKpiCard("Dieser Monat", "${stats.totals.monthHours} Std.", Modifier.weight(1f), ext.borderSubtle)
                StatKpiCard("Dieses Jahr", "${stats.totals.yearHours} Std.", Modifier.weight(1f), ext.borderSubtle)
                StatKpiCard("Abgeschlossen", "${stats.totals.completedTitles} Titel", Modifier.weight(1f), ext.borderSubtle)
                StatKpiCard("Aktive Serien", "${stats.totals.activeSeriesCount} Serien", Modifier.weight(1f), ext.borderSubtle)
            }
        }

        // Native Compose Canvas Bar Chart
        item {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, ext.borderSubtle),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Wiedergabezeit", style = MaterialTheme.typography.titleLarge)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("week" to "Woche", "month" to "Monat", "year" to "Jahr").forEach { (k, lbl) ->
                                FilterChip(
                                    selected = chartRange == k,
                                    onClick = { chartRange = k },
                                    label = { Text(lbl) }
                                )
                            }
                        }
                    }

                    val primaryColor = MaterialTheme.colorScheme.primary
                    val trackColor = MaterialTheme.colorScheme.surfaceVariant
                    val maxHours = (chartPoints.maxOfOrNull { it.second } ?: 1.0).coerceAtLeast(1.0)

                    Canvas(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(150.dp)
                    ) {
                        val count = chartPoints.size.coerceAtLeast(1)
                        val slotWidth = size.width / count
                        val barWidth = (slotWidth * 0.56f).coerceAtMost(46.dp.toPx())
                        chartPoints.forEachIndexed { idx, (_, hours) ->
                            val x = idx * slotWidth + (slotWidth - barWidth) / 2f
                            drawRoundRect(
                                color = trackColor,
                                topLeft = Offset(x, 0f),
                                size = Size(barWidth, size.height),
                                cornerRadius = CornerRadius(10f, 10f)
                            )
                            val frac = (hours / maxHours).toFloat().coerceIn(0.03f, 1f)
                            val barH = size.height * frac
                            drawRoundRect(
                                color = primaryColor,
                                topLeft = Offset(x, size.height - barH),
                                size = Size(barWidth, barH),
                                cornerRadius = CornerRadius(10f, 10f)
                            )
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.SpaceAround,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        chartPoints.forEach { (label, hours) ->
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(label, style = MaterialTheme.typography.labelSmall)
                                Text("${hours}h", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
            }
        }

        // Genre Breakdown
        if (stats.genreBreakdown.isNotEmpty()) {
            item {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("Top Genres", style = MaterialTheme.typography.titleLarge)
                        stats.genreBreakdown.forEach { g ->
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(g.genre, style = MaterialTheme.typography.bodyMedium)
                                    Text("${g.hours} Std. (${g.percentage}%)", style = MaterialTheme.typography.labelSmall)
                                }
                                LinearProgressIndicator(
                                    progress = { (g.percentage / 100f).coerceIn(0f, 1f) },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(6.dp)
                                        .clip(RoundedCornerShape(4.dp))
                                )
                            }
                        }
                    }
                }
            }
        }

        // History Header
        item {
            OutlinedTextField(
                value = historyQuery,
                onValueChange = { historyQuery = it },
                placeholder = { Text("Verlauf nach Titel oder Genre filtern…") },
                leadingIcon = { Icon(Icons.Rounded.History, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }

        items(filteredHistory, key = { "${it.id}-${it.mediaId}-${it.timestamp}" }) { entry ->
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, ext.borderSubtle),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.padding(10.dp)
                ) {
                    CoverArtwork(
                        coverUrl = entry.coverUrl,
                        coverKey = entry.coverKey ?: "posterDarkMatter",
                        contentDescription = entry.title,
                        modifier = Modifier
                            .size(width = 48.dp, height = 68.dp)
                            .clip(RoundedCornerShape(8.dp))
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(entry.title, style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${entry.genre} · ${entry.watchedMinutes} Min. · ${entry.episodesWatched} Ep.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            if (entry.watchedWithoutDate) "Ohne Datum gespeichert" else entry.timestamp?.take(10).orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatKpiCard(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    borderColor: Color
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, borderColor),
        modifier = modifier.widthIn(min = 120.dp)
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Text(value, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
        }
    }
}
