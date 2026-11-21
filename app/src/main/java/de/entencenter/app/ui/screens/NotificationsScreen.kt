package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.model.NasNotification
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NotificationsScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val notifications by mainViewModel.notifications.collectAsStateWithLifecycle()
    val ext = LocalEntenColors.current

    var statusFilter by remember { mutableStateOf("all") } // "all" | "unread" | "read"
    var searchQuery by remember { mutableStateOf("") }
    var selectedIds by remember { mutableStateOf(setOf<String>()) }

    val filtered = remember(notifications, statusFilter, searchQuery) {
        notifications.filter { n ->
            val statusOk = when (statusFilter) {
                "unread" -> !n.read
                "read" -> n.read
                else -> true
            }
            val q = searchQuery.trim()
            val queryOk = q.isEmpty() ||
                n.seriesTitle.contains(q, ignoreCase = true) ||
                n.info.contains(q, ignoreCase = true) ||
                n.provider.contains(q, ignoreCase = true)
            statusOk && queryOk
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("notifications_screen")
    ) {
        item {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text("Benachrichtigungen durchsuchen…") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                FilterChip(selected = statusFilter == "all", onClick = { statusFilter = "all" }, label = { Text("Alle (${notifications.size})") })
                FilterChip(selected = statusFilter == "unread", onClick = { statusFilter = "unread" }, label = { Text("Ungelesen (${notifications.count { !it.read }})") })
                FilterChip(selected = statusFilter == "read", onClick = { statusFilter = "read" }, label = { Text("Gelesen") })
                TextButton(onClick = { mainViewModel.markNotificationsRead(null) }) {
                    Text("Alle gelesen")
                }
                if (selectedIds.isNotEmpty()) {
                    FilledTonalButton(
                        onClick = {
                            mainViewModel.deleteNotifications(selectedIds)
                            selectedIds = emptySet()
                        }
                    ) {
                        Text("${selectedIds.size} löschen")
                    }
                } else if (notifications.isNotEmpty()) {
                    TextButton(onClick = { mainViewModel.deleteNotifications(null) }) {
                        Text("Alle leeren", color = ext.danger)
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Keine passenden Benachrichtigungen vorhanden.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            }
        }

        items(filtered, key = { it.id }) { n ->
            NotificationRowCard(
                notification = n,
                selected = selectedIds.contains(n.id),
                onToggleSelect = {
                    selectedIds = if (selectedIds.contains(n.id)) selectedIds - n.id else selectedIds + n.id
                },
                onMarkRead = { mainViewModel.markNotificationsRead(n.id) },
                onDelete = { mainViewModel.deleteNotifications(setOf(n.id)) },
                borderColor = ext.borderSubtle
            )
        }
    }
}

@Composable
private fun NotificationRowCard(
    notification: NasNotification,
    selected: Boolean,
    onToggleSelect: () -> Unit,
    onMarkRead: () -> Unit,
    onDelete: () -> Unit,
    borderColor: androidx.compose.ui.graphics.Color
) {
    Surface(
        color = if (!notification.read) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.2f) else MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, if (!notification.read) MaterialTheme.colorScheme.primary.copy(alpha = 0.4f) else borderColor),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onMarkRead() }
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = selected, onCheckedChange = { onToggleSelect() })
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = notification.seriesTitle,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = if (!notification.read) FontWeight.Bold else FontWeight.Medium
                    )
                    Text(
                        text = "${notification.provider} · ${notification.releaseDate.ifBlank { notification.createdAt.take(10) }}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                if (!notification.read) {
                    IconButton(onClick = onMarkRead) {
                        Icon(Icons.Rounded.MarkEmailRead, contentDescription = "Als gelesen markieren")
                    }
                }
                IconButton(onClick = onDelete) {
                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Löschen")
                }
            }
            Text(notification.info, style = MaterialTheme.typography.bodyMedium)

            notification.categoryItems?.takeIf { it.isNotEmpty() }?.let { groups ->
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    groups.forEach { grp ->
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text(
                                text = "${grp.category}: ${grp.titles.joinToString(", ")}",
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
