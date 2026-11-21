package de.entencenter.app.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.data.MediaGrouping.formatBytesCompact
import de.entencenter.app.model.*
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.ui.theme.parseHexColor
import de.entencenter.app.viewmodel.MainViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileScreen(
    mainViewModel: MainViewModel,
    user: NasUser,
    preferences: UserPreferences,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val context = LocalContext.current
    val ext = LocalEntenColors.current
    val storageStats by mainViewModel.storageStats.collectAsStateWithLifecycle()
    val smartHome by mainViewModel.smartHome.collectAsStateWithLifecycle()
    val autoThemeEval by mainViewModel.autoThemeEval.collectAsStateWithLifecycle()

    var displayName by remember(user.id) { mutableStateOf(user.displayName) }
    var newPassword by remember { mutableStateOf("") }
    var editingDesignSlot by remember { mutableStateOf("design1") }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) mainViewModel.detectGpsLocationForAutoTheme()
        else mainViewModel.showMessage("Standort-Berechtigung abgelehnt — nutze Zeitplan-Automatik.")
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("profile_screen")
    ) {
        // Account Card
        item {
            ProfileSectionCard("Mein Konto (${user.username} · ${user.role.uppercase()})", ext.borderSubtle) {
                OutlinedTextField(
                    value = displayName,
                    onValueChange = { displayName = it },
                    label = { Text("Anzeigename") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = newPassword,
                    onValueChange = { newPassword = it },
                    label = { Text("Neues Passwort (optional)") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Button(
                    onClick = {
                        mainViewModel.updateCurrentUserProfile(displayName, newPassword.ifBlank { null })
                        newPassword = ""
                    },
                    modifier = Modifier.testTag("save_profile_account_button")
                ) {
                    Text("Konto speichern")
                }
            }
        }

        // Theme Presets & Auto-Theme
        item {
            ProfileSectionCard("Design-Themes & Automatik", ext.borderSubtle) {
                Text(
                    "Aktiv: ${preferences.theme.label} · Automatik: ${autoThemeEval.reason}",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    ThemePresetId.entries.forEach { preset ->
                        FilterChip(
                            selected = preferences.customTheme.activeFor == "none" && preferences.theme == preset,
                            onClick = {
                                mainViewModel.updatePreferences {
                                    it.copy(theme = preset, customTheme = it.customTheme.copy(activeFor = "none"))
                                }
                            },
                            label = { Text(preset.label) }
                        )
                    }
                }

                HorizontalDivider()
                Text("Tag-/Nacht-Automatik", style = MaterialTheme.typography.titleMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = preferences.autoTheme.mode == AutoThemeMode.OFF,
                        onClick = { mainViewModel.updatePreferences { it.copy(autoTheme = it.autoTheme.copy(mode = AutoThemeMode.OFF)) } },
                        label = { Text("Aus") }
                    )
                    FilterChip(
                        selected = preferences.autoTheme.mode == AutoThemeMode.TIME,
                        onClick = { mainViewModel.updatePreferences { it.copy(autoTheme = it.autoTheme.copy(mode = AutoThemeMode.TIME)) } },
                        label = { Text("Zeitplan") }
                    )
                    FilterChip(
                        selected = preferences.autoTheme.mode == AutoThemeMode.LOCATION,
                        onClick = {
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                                mainViewModel.detectGpsLocationForAutoTheme()
                            } else {
                                locationPermissionLauncher.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                            }
                        },
                        label = { Text("GPS-Sonnenstand") }
                    )
                }

                if (preferences.autoTheme.mode == AutoThemeMode.TIME) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = preferences.autoTheme.dayStartTime,
                            onValueChange = { v -> mainViewModel.updatePreferences { it.copy(autoTheme = it.autoTheme.copy(dayStartTime = v)) } },
                            label = { Text("Tag ab (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = preferences.autoTheme.nightStartTime,
                            onValueChange = { v -> mainViewModel.updatePreferences { it.copy(autoTheme = it.autoTheme.copy(nightStartTime = v)) } },
                            label = { Text("Nacht ab (HH:MM)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                HorizontalDivider()
                Text("Eigene Custom-Designs (Hex)", style = MaterialTheme.typography.titleMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = preferences.customTheme.activeFor == "design1",
                        onClick = {
                            editingDesignSlot = "design1"
                            mainViewModel.updatePreferences { it.copy(customTheme = it.customTheme.copy(activeFor = "design1")) }
                        },
                        label = { Text("Design 1 aktivieren") }
                    )
                    FilterChip(
                        selected = preferences.customTheme.activeFor == "design2",
                        onClick = {
                            editingDesignSlot = "design2"
                            mainViewModel.updatePreferences { it.copy(customTheme = it.customTheme.copy(activeFor = "design2")) }
                        },
                        label = { Text("Design 2 (Glassy) aktivieren") }
                    )
                }
                val currentPalette = if (editingDesignSlot == "design2") preferences.customTheme.design2 else preferences.customTheme.design1
                CustomPaletteHexRow(
                    palette = currentPalette,
                    onUpdatePalette = { updated ->
                        mainViewModel.updatePreferences { p ->
                            val ct = if (editingDesignSlot == "design2") p.customTheme.copy(design2 = updated)
                            else p.customTheme.copy(design1 = updated)
                            p.copy(customTheme = ct)
                        }
                    }
                )
            }
        }

        // Home Section Order & Visibility
        item {
            ProfileSectionCard("EntenTheke Reihenfolge & Sichtbarkeit", ext.borderSubtle) {
                val hiddenSet = preferences.hiddenHomeSections.toSet()
                preferences.homeSectionOrder.forEachIndexed { idx, rowKey ->
                    val isVisible = !hiddenSet.contains(rowKey)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Checkbox(
                            checked = isVisible,
                            onCheckedChange = { checked ->
                                mainViewModel.updatePreferences { p ->
                                    val nextHidden = if (checked) p.hiddenHomeSections - rowKey else (p.hiddenHomeSections + rowKey).distinct()
                                    p.copy(hiddenHomeSections = nextHidden)
                                }
                            }
                        )
                        Text(rowKey.label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                        IconButton(
                            enabled = idx > 0,
                            onClick = {
                                mainViewModel.updatePreferences { p ->
                                    val list = p.homeSectionOrder.toMutableList()
                                    val tmp = list[idx - 1]
                                    list[idx - 1] = list[idx]
                                    list[idx] = tmp
                                    p.copy(homeSectionOrder = list)
                                }
                            }
                        ) { Icon(Icons.Rounded.KeyboardArrowUp, contentDescription = "Nach oben") }
                        IconButton(
                            enabled = idx < preferences.homeSectionOrder.lastIndex,
                            onClick = {
                                mainViewModel.updatePreferences { p ->
                                    val list = p.homeSectionOrder.toMutableList()
                                    val tmp = list[idx + 1]
                                    list[idx + 1] = list[idx]
                                    list[idx] = tmp
                                    p.copy(homeSectionOrder = list)
                                }
                            }
                        ) { Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Nach unten") }
                    }
                }
            }
        }

        // Player, Notifications & Duck Toggle
        item {
            ProfileSectionCard("Player, Enten-KI & Benachrichtigungen", ext.borderSubtle) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Gummi-Enten-Assistent anzeigen")
                    Switch(
                        checked = preferences.duckAssistantEnabled,
                        onCheckedChange = { enabled -> mainViewModel.updatePreferences { it.copy(duckAssistantEnabled = enabled) } }
                    )
                }
                Text("Audioplayer-Modus", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = preferences.audioPlayerMode == AudioPlayerMode.INTERNAL,
                        onClick = { mainViewModel.updatePreferences { it.copy(audioPlayerMode = AudioPlayerMode.INTERNAL) } },
                        label = { Text("Intern (Media3)") }
                    )
                    FilterChip(
                        selected = preferences.audioPlayerMode == AudioPlayerMode.EXTERNAL,
                        onClick = { mainViewModel.updatePreferences { it.copy(audioPlayerMode = AudioPlayerMode.EXTERNAL) } },
                        label = { Text("Externe App") }
                    )
                }
                Text("Sprung-Intervalle: -${preferences.playerSeekBackwardSec}s / +${preferences.playerSeekForwardSec}s", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(10, 15, 30, 60).forEach { sec ->
                        FilterChip(
                            selected = preferences.playerSeekForwardSec == sec,
                            onClick = {
                                mainViewModel.updatePreferences {
                                    it.copy(playerSeekBackwardSec = sec, playerSeekForwardSec = sec)
                                }
                            },
                            label = { Text("${sec}s") }
                        )
                    }
                }
                Text("Serienkalender-Benachrichtigungen", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CalendarNotificationMode.entries.forEach { m ->
                        FilterChip(
                            selected = preferences.calendarNotificationMode == m,
                            onClick = { mainViewModel.updatePreferences { it.copy(calendarNotificationMode = m) } },
                            label = { Text(m.label) }
                        )
                    }
                }
            }
        }

        // Storage Stats & Smart Home Control
        item {
            ProfileSectionCard("Speicherplatz & Smart Home (${smartHome.config.deviceName})", ext.borderSubtle) {
                Text(
                    "Pfad: ${storageStats.mountPath} · ${storageStats.scannedFilesCount} Titel (${formatBytesCompact(storageStats.scannedTotalBytes)})",
                    style = MaterialTheme.typography.bodyMedium
                )
                LinearProgressIndicator(
                    progress = { (storageStats.usedPercent / 100f).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp))
                )
                Text(
                    "Volumenbelegung: ${storageStats.usedPercent}% belegt · Vault: ${formatBytesCompact(storageStats.vaultBytes)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                HorizontalDivider()
                Text(
                    "Status: ${smartHome.remoteState.playbackState} · Lautstärke ${smartHome.remoteState.volume}%",
                    style = MaterialTheme.typography.titleMedium
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = {
                        mainViewModel.controlSmartHome("MUTE_TOGGLE", "Stumm schalten", smartHome.config.deviceName) {
                            it.copy(muted = !it.muted)
                        }
                    }) { Text(if (smartHome.remoteState.muted) "Ton an" else "Stumm") }
                    OutlinedButton(onClick = {
                        mainViewModel.controlSmartHome("VOL_UP", "Lauter (+10%)", smartHome.config.deviceName) {
                            it.copy(volume = (it.volume + 10).coerceAtMost(100))
                        }
                    }) { Text("Lauter +") }
                    OutlinedButton(onClick = {
                        mainViewModel.controlSmartHome("VOL_DOWN", "Leiser (-10%)", smartHome.config.deviceName) {
                            it.copy(volume = (it.volume - 10).coerceAtLeast(0))
                        }
                    }) { Text("Leiser -") }
                }
                if (smartHome.recentLogs.isNotEmpty()) {
                    smartHome.recentLogs.take(4).forEach { log ->
                        Text(
                            "• ${log.command} (${log.detail})",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileSectionCard(
    title: String,
    borderColor: androidx.compose.ui.graphics.Color,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, borderColor),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = {
                Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                content()
            }
        )
    }
}

@Composable
private fun CustomPaletteHexRow(
    palette: CustomThemePalette,
    onUpdatePalette: (CustomThemePalette) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf(
            Triple("Hintergrund", palette.background) { v: String -> palette.copy(background = v) },
            Triple("Oberfläche", palette.surface) { v: String -> palette.copy(surface = v) },
            Triple("Akzent", palette.accent) { v: String -> palette.copy(accent = v) },
            Triple("Text", palette.text) { v: String -> palette.copy(text = v) }
        ).forEach { (label, hex, copyFn) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(parseHexColor(hex, MaterialTheme.colorScheme.primary))
                        .border(1.dp, MaterialTheme.colorScheme.outline, CircleShape)
                )
                OutlinedTextField(
                    value = hex,
                    onValueChange = { onUpdatePalette(copyFn(it)) },
                    label = { Text(label) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}
