package de.entencenter.app.ui.navigation

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import de.entencenter.app.R
import de.entencenter.app.model.*
import de.entencenter.app.ui.components.LiveClockBadge
import de.entencenter.app.ui.components.NasStatusPill
import de.entencenter.app.ui.theme.LocalEntenColors

data class EntenNavItem(
    val route: EntenRoute,
    val label: String,
    val icon: ImageVector,
    val testTag: String,
    val adminOnly: Boolean = false
)

val primaryEntenNavItems = listOf(
    EntenNavItem(EntenRoute.Library, "EntenTheke", Icons.Rounded.VideoLibrary, "nav_library"),
    EntenNavItem(EntenRoute.Calendar, "Kalender", Icons.Rounded.CalendarMonth, "nav_calendar"),
    EntenNavItem(EntenRoute.Filmstarts, "Filmstarts", Icons.Rounded.Movie, "nav_filmstarts"),
    EntenNavItem(EntenRoute.Assistant, "Enten-KI", Icons.Rounded.AutoAwesome, "nav_assistant"),
)

fun allEntenNavItems(isAdmin: Boolean, duckAssistantEnabled: Boolean): List<EntenNavItem> = buildList {
    add(EntenNavItem(EntenRoute.Library, "EntenTheke", Icons.Rounded.VideoLibrary, "nav_library"))
    add(EntenNavItem(EntenRoute.Downloads, "Enten Download", Icons.Rounded.DownloadForOffline, "nav_downloads"))
    add(EntenNavItem(EntenRoute.Calendar, "Serienkalender", Icons.Rounded.CalendarMonth, "nav_calendar"))
    add(EntenNavItem(EntenRoute.Filmstarts, "Filmstarts DE", Icons.Rounded.Movie, "nav_filmstarts"))
    add(EntenNavItem(EntenRoute.Statistics, "Statistiken", Icons.Rounded.BarChart, "nav_statistics"))
    add(EntenNavItem(EntenRoute.Notifications, "Mitteilungen", Icons.Rounded.Notifications, "nav_notifications"))
    if (duckAssistantEnabled) {
        add(EntenNavItem(EntenRoute.Assistant, "Enten Assistent", Icons.Rounded.AutoAwesome, "nav_assistant"))
    }
    add(EntenNavItem(EntenRoute.CodeStudio, "Code-Studio", Icons.Rounded.Code, "nav_code"))
    add(EntenNavItem(EntenRoute.Profile, "Profil & Design", Icons.Rounded.Palette, "nav_profile"))
    if (isAdmin) {
        add(EntenNavItem(EntenRoute.Admin, "Admin-Bereich", Icons.Rounded.AdminPanelSettings, "nav_admin", adminOnly = true))
    }
    add(EntenNavItem(EntenRoute.SystemUpdate, "Über & Update", Icons.Rounded.SystemUpdate, "nav_update"))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EntenAdaptiveShell(
    widthSizeClass: WindowWidthSizeClass,
    currentRoute: EntenRoute,
    user: NasUser,
    nasConnection: NasConnectionConfig,
    onboardingBuffer: LocalOnboardingBuffer?,
    unreadNotifications: Int,
    offlineDownloadsCount: Int = 0,
    duckAssistantEnabled: Boolean,
    snackbarHostState: SnackbarHostState,
    onNavigate: (EntenRoute) -> Unit,
    onLogout: () -> Unit,
    onOpenSetupWizard: () -> Unit,
    content: @Composable (PaddingValues) -> Unit
) {
    val isExpandedOrMedium = widthSizeClass != WindowWidthSizeClass.Compact
    val isAdmin = user.role.equals("admin", ignoreCase = true)
    val items = remember(isAdmin, duckAssistantEnabled) { allEntenNavItems(isAdmin, duckAssistantEnabled) }
    var showMoreSheet by remember { mutableStateOf(false) }
    val ext = LocalEntenColors.current

    val isNasReady = nasConnection.host.isNotBlank() &&
        (onboardingBuffer?.setupCompleted == true || nasConnection.backendProvisioned)
    val showIncompleteBanner = onboardingBuffer != null && !onboardingBuffer.setupCompleted

    Row(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        if (isExpandedOrMedium) {
            NavigationRail(
                containerColor = ext.sidebar,
                contentColor = MaterialTheme.colorScheme.onSurface,
                header = {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(vertical = 12.dp)
                    ) {
                        Image(
                            painter = painterResource(R.drawable.duck_mascot),
                            contentDescription = "EntenCenter Logo",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(42.dp)
                                .clip(RoundedCornerShape(12.dp))
                        )
                    }
                },
                modifier = Modifier.fillMaxHeight()
            ) {
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    items.forEach { item ->
                        NavigationRailItem(
                            selected = currentRoute == item.route,
                            onClick = { onNavigate(item.route) },
                            icon = {
                                when {
                                    item.route == EntenRoute.Notifications && unreadNotifications > 0 -> {
                                        BadgedBox(badge = { Badge { Text(unreadNotifications.toString()) } }) {
                                            Icon(item.icon, contentDescription = item.label)
                                        }
                                    }
                                    item.route == EntenRoute.Downloads && offlineDownloadsCount > 0 -> {
                                        BadgedBox(badge = { Badge { Text(offlineDownloadsCount.toString()) } }) {
                                            Icon(item.icon, contentDescription = item.label)
                                        }
                                    }
                                    else -> {
                                        Icon(item.icon, contentDescription = item.label)
                                    }
                                }
                            },
                            label = {
                                Text(
                                    item.label.substringBefore(" "),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            },
                            modifier = Modifier.testTag(item.testTag)
                        )
                    }
                }
                IconButton(
                    onClick = onLogout,
                    modifier = Modifier
                        .padding(bottom = 12.dp)
                        .testTag("rail_logout_button")
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = "Abmelden")
                }
            }
        }

        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            snackbarHost = { SnackbarHost(snackbarHostState) },
            contentWindowInsets = WindowInsets.safeDrawing,
            topBar = {
                Surface(
                    color = ext.sidebar.copy(alpha = 0.96f),
                    border = BorderStroke(0.5.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .windowInsetsPadding(WindowInsets.statusBars)
                            .padding(horizontal = 16.dp, vertical = 10.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.weight(1f)
                            ) {
                                if (!isExpandedOrMedium) {
                                    Image(
                                        painter = painterResource(R.drawable.duck_mascot),
                                        contentDescription = "EntenCenter Logo",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .size(36.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                    )
                                    Spacer(Modifier.width(10.dp))
                                }
                                Column {
                                    Text(
                                        text = currentRoute.title,
                                        style = MaterialTheme.typography.titleLarge,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${user.displayName} · FSK ${user.fskLimit}",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                if (isExpandedOrMedium) {
                                    LiveClockBadge()
                                }
                                NasStatusPill(
                                    isNasConnected = isNasReady,
                                    label = if (isNasReady) "NAS Online" else "Lokaler Vault"
                                )
                                IconButton(
                                    onClick = { onNavigate(EntenRoute.Notifications) },
                                    modifier = Modifier.testTag("topbar_notifications_button")
                                ) {
                                    if (unreadNotifications > 0) {
                                        BadgedBox(badge = { Badge { Text(unreadNotifications.toString()) } }) {
                                            Icon(Icons.Rounded.Notifications, contentDescription = "Mitteilungen")
                                        }
                                    } else {
                                        Icon(Icons.Rounded.NotificationsNone, contentDescription = "Mitteilungen")
                                    }
                                }
                                if (!isExpandedOrMedium) {
                                    IconButton(
                                        onClick = onLogout,
                                        modifier = Modifier.testTag("topbar_logout_button")
                                    ) {
                                        Icon(Icons.AutoMirrored.Rounded.Logout, contentDescription = "Abmelden")
                                    }
                                }
                            }
                        }

                        if (showIncompleteBanner) {
                            Spacer(Modifier.height(8.dp))
                            Surface(
                                color = ext.warning.copy(alpha = 0.14f),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, ext.warning.copy(alpha = 0.4f)),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(onClick = onOpenSetupWizard)
                                    .testTag("incomplete_setup_banner")
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.WarningAmber,
                                        contentDescription = null,
                                        tint = ext.warning,
                                        modifier = Modifier.size(18.dp)
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        text = "NAS-Einrichtung unvollständig · Lokaler Vault aktiv. Tippen zum Abschließen.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.weight(1f)
                                    )
                                    Icon(
                                        Icons.Rounded.ChevronRight,
                                        contentDescription = null,
                                        tint = ext.warning
                                    )
                                }
                            }
                        }
                    }
                }
            },
            bottomBar = {
                if (!isExpandedOrMedium) {
                    NavigationBar(
                        containerColor = ext.sidebar,
                        contentColor = MaterialTheme.colorScheme.onSurface
                    ) {
                        val bottomTabs = remember(duckAssistantEnabled) {
                            primaryEntenNavItems.filter {
                                duckAssistantEnabled || it.route != EntenRoute.Assistant
                            }
                        }
                        bottomTabs.forEach { item ->
                            NavigationBarItem(
                                selected = currentRoute == item.route,
                                onClick = { onNavigate(item.route) },
                                icon = { Icon(item.icon, contentDescription = item.label) },
                                label = { Text(item.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                modifier = Modifier.testTag(item.testTag)
                            )
                        }
                        NavigationBarItem(
                            selected = bottomTabs.none { it.route == currentRoute },
                            onClick = { showMoreSheet = true },
                            icon = { Icon(Icons.Rounded.Apps, contentDescription = "Weitere Bereiche") },
                            label = { Text("Mehr", maxLines = 1) },
                            modifier = Modifier.testTag("nav_more")
                        )
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                content(innerPadding)
            }
        }
    }

    if (showMoreSheet) {
        ModalBottomSheet(
            onDismissRequest = { showMoreSheet = false },
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 8.dp)
                ) {
                    Text("Alle Bereiche", style = MaterialTheme.typography.headlineSmall)
                    LiveClockBadge()
                }
                items.forEach { item ->
                    val selected = currentRoute == item.route
                    Surface(
                        color = if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sheet_${item.testTag}")
                            .clickable {
                                showMoreSheet = false
                                onNavigate(item.route)
                            }
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)
                        ) {
                            Icon(
                                imageVector = item.icon,
                                contentDescription = item.label,
                                tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.width(12.dp))
                            Text(
                                text = item.label,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                modifier = Modifier.weight(1f)
                            )
                            if (item.route == EntenRoute.Notifications && unreadNotifications > 0) {
                                Badge { Text(unreadNotifications.toString()) }
                            } else if (item.route == EntenRoute.Downloads && offlineDownloadsCount > 0) {
                                Badge { Text(offlineDownloadsCount.toString()) }
                            }
                        }
                    }
                }
            }
        }
    }
}
