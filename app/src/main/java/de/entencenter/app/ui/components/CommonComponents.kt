package de.entencenter.app.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import de.entencenter.app.R
import de.entencenter.app.data.MediaGrouping
import de.entencenter.app.model.*
import de.entencenter.app.ui.theme.LocalEntenColors
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun CoverArtwork(
    coverUrl: String?,
    coverKey: String?,
    contentDescription: String,
    modifier: Modifier = Modifier,
    @DrawableRes defaultFallback: Int = R.drawable.poster_dark_matter,
    contentScale: ContentScale = ContentScale.Crop
) {
    val fallbackRes = remember(coverKey, defaultFallback) {
        MediaGrouping.coverKeyToDrawableRes(coverKey) ?: defaultFallback
    }
    val useRemoteOrFile = remember(coverUrl, coverKey) {
        !coverUrl.isNullOrBlank() && !MediaGrouping.isPlaceholderCoverUrl(coverUrl, coverKey)
    }

    if (useRemoteOrFile) {
        AsyncImage(
            model = coverUrl,
            contentDescription = contentDescription,
            placeholder = painterResource(fallbackRes),
            error = painterResource(fallbackRes),
            contentScale = contentScale,
            modifier = modifier
        )
    } else {
        Image(
            painter = painterResource(fallbackRes),
            contentDescription = contentDescription,
            contentScale = contentScale,
            modifier = modifier
        )
    }
}

@Composable
fun DuckAvatarImage(
    avatarUri: String?,
    modifier: Modifier = Modifier
) {
    if (!avatarUri.isNullOrBlank()) {
        AsyncImage(
            model = avatarUri,
            contentDescription = "Gummi-Enten-Avatar",
            placeholder = painterResource(R.drawable.assistant_duck_avatar),
            error = painterResource(R.drawable.assistant_duck_avatar),
            contentScale = ContentScale.Crop,
            modifier = modifier.clip(CircleShape)
        )
    } else {
        Image(
            painter = painterResource(R.drawable.assistant_duck_avatar),
            contentDescription = "Gummi-Enten-Avatar",
            contentScale = ContentScale.Crop,
            modifier = modifier.clip(CircleShape)
        )
    }
}

@Composable
fun FskBadge(fsk: Int?, modifier: Modifier = Modifier) {
    val level = fsk ?: return
    val bg = when {
        level >= 18 -> Color(0xFFDC2626)
        level >= 16 -> Color(0xFF2563EB)
        level >= 12 -> Color(0xFF16A34A)
        level >= 6 -> Color(0xFFD97706)
        else -> Color(0xFF475569)
    }
    Surface(
        color = bg.copy(alpha = 0.92f),
        shape = RoundedCornerShape(6.dp),
        modifier = modifier
    ) {
        Text(
            text = "FSK $level",
            color = Color.White,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
        )
    }
}

@Composable
fun NasStatusPill(isNasConnected: Boolean, label: String, modifier: Modifier = Modifier) {
    val ext = LocalEntenColors.current
    val tint = if (isNasConnected) ext.success else MaterialTheme.colorScheme.primary
    Surface(
        color = tint.copy(alpha = 0.14f),
        shape = CircleShape,
        border = BorderStroke(1.dp, tint.copy(alpha = 0.4f)),
        modifier = modifier
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(tint)
            )
            Spacer(Modifier.width(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = tint,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun LiveClockBadge(modifier: Modifier = Modifier) {
    var now by remember { mutableStateOf(Date()) }
    LaunchedEffect(Unit) {
        while (true) {
            now = Date()
            delay(30_000L)
        }
    }
    val timeStr = remember(now) { SimpleDateFormat("HH:mm", Locale.GERMAN).format(now) }
    val dateStr = remember(now) { SimpleDateFormat("EE, dd.MM.", Locale.GERMAN).format(now) }
    val ext = LocalEntenColors.current

    Surface(
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, ext.borderSubtle),
        modifier = modifier
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
        ) {
            Icon(
                imageVector = Icons.Rounded.Schedule,
                contentDescription = "Uhrzeit",
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(14.dp)
            )
            Spacer(Modifier.width(5.dp))
            Text(
                text = "$timeStr · $dateStr",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
    }
}

@Composable
fun SectionHeaderRow(
    title: String,
    subtitle: String? = null,
    icon: ImageVector? = null,
    actionLabel: String? = null,
    onActionClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.weight(1f)
        ) {
            if (icon != null) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(Modifier.width(8.dp))
            }
            Column {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        text = subtitle,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
        if (actionLabel != null && onActionClick != null) {
            TextButton(
                onClick = onActionClick,
                modifier = Modifier.defaultMinSize(minWidth = 48.dp, minHeight = 48.dp)
            ) {
                Text(actionLabel, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
fun MediaPosterCard(
    item: NasMediaItem,
    onClick: () -> Unit,
    onPlayClick: () -> Unit,
    modifier: Modifier = Modifier,
    cardWidth: Dp = 156.dp,
    badgeText: String? = null
) {
    val ext = LocalEntenColors.current
    val progressFraction = remember(item) {
        when {
            item.totalEpisodes != null && item.totalEpisodes > 0 ->
                (item.episodesWatchedCount.toFloat() / item.totalEpisodes.toFloat()).coerceIn(0f, 1f)
            item.totalDurationMinutes > 0 ->
                (item.watchedMinutes.toFloat() / item.totalDurationMinutes.toFloat()).coerceIn(0f, 1f)
            else -> 0f
        }
    }
    val isCompleted = progressFraction >= 0.96f

    Surface(
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, ext.borderSubtle),
        modifier = modifier
            .width(cardWidth)
            .testTag("media_card_${item.id}")
            .clickable(onClick = onClick)
    ) {
        Column {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
            ) {
                CoverArtwork(
                    coverUrl = item.customCoverUrl ?: item.coverUrl,
                    coverKey = item.coverKey ?: MediaGrouping.defaultCoverKeyForKind(item.kind),
                    contentDescription = item.title,
                    modifier = Modifier.fillMaxSize()
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                0.0f to Color.Black.copy(alpha = 0.25f),
                                0.55f to Color.Transparent,
                                1.0f to Color.Black.copy(alpha = 0.8f)
                            )
                        )
                )

                // Top badges
                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(8.dp)
                        .align(Alignment.TopCenter)
                ) {
                    FskBadge(item.fsk)
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (item.inWatchlist) {
                            Surface(
                                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.9f),
                                shape = CircleShape
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Bookmark,
                                    contentDescription = "Merkliste",
                                    tint = MaterialTheme.colorScheme.onPrimary,
                                    modifier = Modifier
                                        .padding(4.dp)
                                        .size(13.dp)
                                )
                            }
                        }
                        if (isCompleted) {
                            Surface(
                                color = ext.success,
                                shape = CircleShape
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Check,
                                    contentDescription = "Gesehen",
                                    tint = Color.White,
                                    modifier = Modifier
                                        .padding(4.dp)
                                        .size(13.dp)
                                )
                            }
                        }
                    }
                }

                // Bottom play button + badge
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(8.dp)
                        .align(Alignment.BottomCenter)
                ) {
                    if (!badgeText.isNullOrBlank()) {
                        Surface(
                            color = Color.Black.copy(alpha = 0.72f),
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f, fill = false)
                        ) {
                            Text(
                                text = badgeText,
                                color = Color.White,
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp)
                            )
                        }
                    } else {
                        Spacer(Modifier.width(1.dp))
                    }
                    Spacer(Modifier.width(6.dp))
                    FilledIconButton(
                        onClick = onPlayClick,
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary
                        ),
                        modifier = Modifier
                            .size(38.dp)
                            .testTag("play_card_${item.id}")
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.PlayArrow,
                            contentDescription = "${item.title} abspielen",
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }

                if (progressFraction > 0f) {
                    LinearProgressIndicator(
                        progress = { progressFraction },
                        color = if (isCompleted) ext.success else MaterialTheme.colorScheme.primary,
                        trackColor = Color.White.copy(alpha = 0.25f),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(3.dp)
                            .align(Alignment.BottomCenter)
                    )
                }
            }

            Column(modifier = Modifier.padding(10.dp)) {
                Text(
                    text = item.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Spacer(Modifier.height(2.dp))
                val metaText = if (item.kind == MediaKind.SERIES && (item.totalEpisodes ?: 0) > 0) {
                    "${item.year} · ${item.episodesWatchedCount}/${item.totalEpisodes} Flg."
                } else {
                    "${item.year} · ${item.genre.substringBefore("&").trim()}"
                }
                Text(
                    text = metaText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}

@Composable
fun WatchDatePickerDialog(
    title: String,
    releaseDate: String?,
    onConfirm: (MarkWatchedDateOptions) -> Unit,
    onDismiss: () -> Unit
) {
    var mode by remember { mutableStateOf(WatchDateSelectionMode.NOW) }
    var customDate by remember {
        mutableStateOf(SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()))
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Gesehen-Datum wählen") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Wann hast du „$title“ gesehen?",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                listOf(
                    Triple(WatchDateSelectionMode.NOW, "Jetzt (Aktuelles Datum)", Icons.Rounded.Today),
                    Triple(
                        WatchDateSelectionMode.RELEASE,
                        "Veröffentlichungsdatum (${releaseDate ?: "Jahr"})",
                        Icons.Rounded.Event
                    ),
                    Triple(WatchDateSelectionMode.CUSTOM, "Eigenes Datum (JJJJ-MM-TT)", Icons.Rounded.EditCalendar),
                    Triple(WatchDateSelectionMode.WITHOUT_DATE, "Ohne Datum (Nur als gesehen zählen)", Icons.Rounded.EventBusy)
                ).forEach { (itemMode, label, icon) ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { mode = itemMode }
                            .padding(vertical = 6.dp, horizontal = 4.dp)
                    ) {
                        RadioButton(selected = mode == itemMode, onClick = { mode = itemMode })
                        Spacer(Modifier.width(6.dp))
                        Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(label, style = MaterialTheme.typography.bodyMedium)
                    }
                }
                if (mode == WatchDateSelectionMode.CUSTOM) {
                    OutlinedTextField(
                        value = customDate,
                        onValueChange = { customDate = it },
                        label = { Text("Datum (JJJJ-MM-TT)") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("custom_watch_date_input")
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val chosen = when (mode) {
                        WatchDateSelectionMode.NOW -> null
                        WatchDateSelectionMode.RELEASE -> releaseDate
                        WatchDateSelectionMode.CUSTOM -> customDate.trim()
                        WatchDateSelectionMode.WITHOUT_DATE -> null
                    }
                    onConfirm(MarkWatchedDateOptions(watchedAt = chosen, dateMode = mode))
                },
                modifier = Modifier.testTag("confirm_watch_date_button")
            ) {
                Text("Übernehmen")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Abbrechen")
            }
        }
    )
}
