package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.model.*
import de.entencenter.app.ui.components.DuckAvatarImage
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AdminScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val ext = LocalEntenColors.current

    val users by mainViewModel.users.collectAsStateWithLifecycle()
    val catalog by mainViewModel.catalog.collectAsStateWithLifecycle()
    val nasConnection by mainViewModel.nasConnection.collectAsStateWithLifecycle()
    val adminNetwork by mainViewModel.adminNetworkConfig.collectAsStateWithLifecycle()
    val certificates by mainViewModel.certificates.collectAsStateWithLifecycle()
    val storageConfig by mainViewModel.storageConfig.collectAsStateWithLifecycle()
    val avatarUri by mainViewModel.assistantAvatarUri.collectAsStateWithLifecycle()

    var activeSection by remember { mutableIntStateOf(0) }
    val sections = listOf("Mitteilungen", "Medien", "Benutzer", "NAS & TLS", "Tresor")

    // Broadcast & Avatar
    var broadcastTitle by remember { mutableStateOf("") }
    var broadcastMessage by remember { mutableStateOf("") }
    var broadcastType by remember { mutableStateOf(AdminNotificationMessageType.GENERAL) }

    // Upload media
    var uploadTitle by remember { mutableStateOf("") }
    var uploadGenre by remember { mutableStateOf("Familie") }
    var uploadFsk by remember { mutableIntStateOf(12) }

    // NAS Config
    var nasProtocol by remember(nasConnection) { mutableStateOf(nasConnection.protocol) }
    var nasHost by remember(nasConnection) { mutableStateOf(nasConnection.host) }
    var nasPort by remember(nasConnection) { mutableStateOf(nasConnection.port) }
    var nasShare by remember(nasConnection) { mutableStateOf(nasConnection.shareOrPath) }
    var nasUser by remember(nasConnection) { mutableStateOf(nasConnection.username) }
    var nasSecret by remember { mutableStateOf("") }
    var nasMac by remember(nasConnection) { mutableStateOf(nasConnection.macAddress) }
    var nasUseTls by remember(nasConnection) { mutableStateOf(nasConnection.useTls) }
    var nasTestMessage by remember { mutableStateOf<String?>(null) }
    var browseResult by remember { mutableStateOf<NasBrowseResult?>(null) }

    // Cloud Vault Passphrase
    var vaultPassphrase by remember { mutableStateOf("") }
    var lastEnvelope by remember { mutableStateOf<EncryptedCloudVaultEnvelope?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) mainViewModel.updateAssistantAvatar(uri)
    }

    val mediaDocPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            mainViewModel.uploadCatalogMedia(
                uri = uri,
                title = uploadTitle.ifBlank { null },
                genre = uploadGenre,
                fsk = uploadFsk,
                year = 2025,
                synopsis = "Über den EntenCenter Admin-Bereich importiert.",
                kind = null
            )
            uploadTitle = ""
        }
    }

    val certPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            val pem = runCatching {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
            }.getOrDefault("")
            if (pem.contains("BEGIN CERTIFICATE")) {
                mainViewModel.saveCertificatePem(pem)
            } else {
                mainViewModel.showMessage("Ungültige PEM-Zertifikatsdatei.")
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .testTag("admin_screen")
    ) {
        ScrollableTabRow(selectedTabIndex = activeSection, edgePadding = 12.dp) {
            sections.forEachIndexed { idx, label ->
                Tab(
                    selected = activeSection == idx,
                    onClick = { activeSection = idx },
                    text = { Text(label) }
                )
            }
        }

        LazyColumn(
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize()
        ) {
            when (activeSection) {
                0 -> {
                    item {
                        AdminCard("Nachricht an alle EntenCenter-Benutzer", ext.borderSubtle) {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                AdminNotificationMessageType.entries.forEach { t ->
                                    FilterChip(
                                        selected = broadcastType == t,
                                        onClick = { broadcastType = t },
                                        label = { Text(t.label) }
                                    )
                                }
                            }
                            OutlinedTextField(
                                value = broadcastTitle,
                                onValueChange = { broadcastTitle = it },
                                label = { Text("Titel (${broadcastType.titlePlaceholder})") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = broadcastMessage,
                                onValueChange = { broadcastMessage = it },
                                label = { Text("Mitteilung") },
                                minLines = 3,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Button(
                                onClick = {
                                    mainViewModel.sendAdminBroadcast(broadcastTitle, broadcastMessage, broadcastType)
                                    broadcastTitle = ""
                                    broadcastMessage = ""
                                },
                                enabled = broadcastTitle.isNotBlank() && broadcastMessage.isNotBlank(),
                                modifier = Modifier.testTag("admin_send_broadcast_button")
                            ) {
                                Icon(Icons.Rounded.Campaign, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("Mitteilung senden")
                            }
                        }
                    }

                    item {
                        AdminCard("Gummi-Enten-Avatar anpassen", ext.borderSubtle) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                DuckAvatarImage(avatarUri = avatarUri, modifier = Modifier.size(56.dp))
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Button(onClick = {
                                        avatarPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                    }) { Text("Neues Bild wählen") }
                                    if (avatarUri != null) {
                                        OutlinedButton(onClick = { mainViewModel.resetAssistantAvatar() }) {
                                            Text("Standard wiederherstellen")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                1 -> {
                    item {
                        AdminCard("Lokale Datei in EntenTheke importieren", ext.borderSubtle) {
                            OutlinedTextField(
                                value = uploadTitle,
                                onValueChange = { uploadTitle = it },
                                label = { Text("Titel (optional — sonst Dateiname)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = uploadGenre,
                                onValueChange = { uploadGenre = it },
                                label = { Text("Genre") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(0, 6, 12, 16, 18).forEach { f ->
                                    FilterChip(selected = uploadFsk == f, onClick = { uploadFsk = f }, label = { Text("FSK $f") })
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { mediaDocPicker.launch(arrayOf("video/*", "audio/*", "image/*")) },
                                    modifier = Modifier.testTag("admin_upload_media_button")
                                ) {
                                    Icon(Icons.Rounded.UploadFile, contentDescription = null)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Datei auswählen & importieren")
                                }
                            }
                        }
                    }

                    item {
                        Text("Katalog-Einträge (${catalog.size})", style = MaterialTheme.typography.titleLarge)
                    }
                    items(catalog, key = { it.id }) { item ->
                        Surface(
                            color = MaterialTheme.colorScheme.surface,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, ext.borderSubtle),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(10.dp)) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(item.title, style = MaterialTheme.typography.titleMedium)
                                    Text("${item.kind.name} · FSK ${item.fsk ?: 0} · ${item.nasPath}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                IconButton(onClick = { mainViewModel.deleteMediaItem(item.id) }) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = "Löschen", tint = ext.danger)
                                }
                            }
                        }
                    }
                }

                2 -> {
                    items(users, key = { it.id }) { u ->
                        AdminCard("${u.displayName} (@${u.username})", ext.borderSubtle) {
                            Text("Rolle: ${u.role} · FSK Limit: ${u.fskLimit}", style = MaterialTheme.typography.bodyMedium)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                FilterChip(
                                    selected = u.role == "admin",
                                    onClick = {
                                        val nextRole = if (u.role == "admin") "family" else "admin"
                                        mainViewModel.updateAdminUser(u.id, u.displayName, nextRole, u.fskLimit, nextRole == "admin")
                                    },
                                    label = { Text(if (u.role == "admin") "Admin" else "Familie") }
                                )
                                listOf(0, 6, 12, 16, 18).forEach { f ->
                                    FilterChip(
                                        selected = u.fskLimit == f,
                                        onClick = { mainViewModel.updateAdminUser(u.id, u.displayName, u.role, f, u.hasNasWriteAccess) },
                                        label = { Text("FSK $f") }
                                    )
                                }
                                if (users.size > 1) {
                                    TextButton(onClick = { mainViewModel.deleteAdminUser(u.id) }) {
                                        Text("Löschen", color = ext.danger)
                                    }
                                }
                            }
                        }
                    }
                }

                3 -> {
                    item {
                        AdminCard("NAS / FRITZ!Box Verbindung & Scan", ext.borderSubtle) {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NasProtocolId.entries.forEach { p ->
                                    FilterChip(
                                        selected = nasProtocol == p,
                                        onClick = { nasProtocol = p; nasPort = p.defaultPort },
                                        label = { Text(p.shortLabel) }
                                    )
                                }
                            }
                            OutlinedTextField(value = nasHost, onValueChange = { nasHost = it }, label = { Text("Host / IP") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(value = nasPort, onValueChange = { nasPort = it }, label = { Text("Port") }, singleLine = true, modifier = Modifier.weight(0.35f))
                                OutlinedTextField(value = nasShare, onValueChange = { nasShare = it }, label = { Text("Freigabe / Pfad") }, singleLine = true, modifier = Modifier.weight(0.65f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(value = nasUser, onValueChange = { nasUser = it }, label = { Text("Benutzer") }, singleLine = true, modifier = Modifier.weight(1f))
                                OutlinedTextField(value = nasSecret, onValueChange = { nasSecret = it }, label = { Text("Neues Passwort") }, visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.weight(1f))
                            }
                            OutlinedTextField(value = nasMac, onValueChange = { nasMac = it }, label = { Text("Wake-on-LAN MAC-Adresse") }, singleLine = true, modifier = Modifier.fillMaxWidth())

                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                Text("TLS / HTTPS aktiviert")
                                Switch(checked = nasUseTls, onCheckedChange = { nasUseTls = it })
                            }

                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = {
                                    mainViewModel.saveNasConnection(
                                        nasConnection.copy(
                                            protocol = nasProtocol,
                                            host = nasHost.trim(),
                                            port = nasPort.trim(),
                                            shareOrPath = nasShare.trim(),
                                            username = nasUser.trim(),
                                            useTls = nasUseTls,
                                            macAddress = nasMac.trim()
                                        ),
                                        nasSecret.ifBlank { null }
                                    )
                                }) { Text("Speichern") }

                                OutlinedButton(onClick = {
                                    scope.launch {
                                        val res = mainViewModel.probeUniversalNas(
                                            nasConnection.copy(protocol = nasProtocol, host = nasHost, port = nasPort, shareOrPath = nasShare, username = nasUser, useTls = nasUseTls),
                                            nasSecret
                                        )
                                        nasTestMessage = res.optString("message").ifBlank { res.toString(2) }
                                    }
                                }) { Text("Testen") }

                                OutlinedButton(onClick = { mainViewModel.scanNasFoldersIntoCatalog() }) {
                                    Text("NAS-Ordner scannen")
                                }

                                OutlinedButton(onClick = {
                                    scope.launch { browseResult = mainViewModel.browseNasFolders("/") }
                                }) { Text("Ordner durchsuchen") }

                                if (nasMac.isNotBlank()) {
                                    OutlinedButton(onClick = {
                                        scope.launch {
                                            val r = mainViewModel.wakeNasDevice(nasMac, nasHost)
                                            nasTestMessage = r.optString("message", "Magic Packet gesendet.")
                                        }
                                    }) { Text("Wake-on-LAN") }
                                }
                            }

                            nasTestMessage?.let { msg ->
                                Text(msg, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                            }
                            browseResult?.let { br ->
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text("Verzeichnis ${br.currentPath} (${br.source})", style = MaterialTheme.typography.labelLarge)
                                    br.entries.take(10).forEach { entry ->
                                        Text(
                                            "• ${entry.name} (${entry.path})",
                                            style = MaterialTheme.typography.labelSmall,
                                            modifier = Modifier.clickable {
                                                if (entry.type == "directory") {
                                                    scope.launch { browseResult = mainViewModel.browseNasFolders(entry.path) }
                                                }
                                            }
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        AdminCard("TLS-Zertifikate & Heimnetz-Sicherheit", ext.borderSubtle) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                Text("Selbstsignierte LAN-TLS-Zertifikate erlauben")
                                Switch(
                                    checked = adminNetwork.allowLocalSelfSignedTls,
                                    onCheckedChange = { v -> mainViewModel.saveAdminNetworkConfig(adminNetwork.copy(allowLocalSelfSignedTls = v)) }
                                )
                            }
                            OutlinedButton(onClick = { certPicker.launch(arrayOf("application/x-pem-file", "application/x-x509-ca-cert", "*/*")) }) {
                                Icon(Icons.Rounded.VerifiedUser, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("NAS CA / TLS-Zertifikat (.pem) laden")
                            }
                            certificates.forEach { cert ->
                                Text(
                                    "${cert.label} · SHA256: ${cert.fingerprint256.take(24)}…",
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }
                    }
                }

                4 -> {
                    item {
                        AdminCard("Verschlüsselter Cloud-Tresor (AES-256-GCM)", ext.borderSubtle) {
                            Text(
                                "Speichert Katalog, Verlauf, Sammlungen, Profile & Präferenzen mit PBKDF2-SHA256 + AES-256-GCM im lokalen Vault.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                "Letzter Fingerprint: ${storageConfig.keyFingerprint.ifBlank { "Noch keiner" }}",
                                style = MaterialTheme.typography.labelSmall
                            )
                            OutlinedTextField(
                                value = vaultPassphrase,
                                onValueChange = { vaultPassphrase = it },
                                label = { Text("Tresor-Passphrase (mind. 6 Zeichen)") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth().testTag("admin_vault_passphrase_input")
                            )
                            Button(
                                onClick = {
                                    mainViewModel.encryptCloudVault(vaultPassphrase) { res ->
                                        res.fold(
                                            onSuccess = {
                                                lastEnvelope = it
                                                mainViewModel.showMessage("Cloud-Tresor verschlüsselt gespeichert (${it.ciphertextBytes} Bytes).")
                                            },
                                            onFailure = { mainViewModel.showMessage(it.localizedMessage ?: "Fehler beim Verschlüsseln.") }
                                        )
                                    }
                                },
                                enabled = vaultPassphrase.length >= 6,
                                modifier = Modifier.testTag("admin_encrypt_vault_button")
                            ) {
                                Icon(Icons.Rounded.EnhancedEncryption, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("Tresor jetzt verschlüsseln")
                            }
                            lastEnvelope?.let { env ->
                                Text(
                                    "Gesichert: ${env.summary.catalogCount} Titel, ${env.summary.usersCount} Konten · SHA256 ${env.payloadSha256.take(18)}…",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = ext.success
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AdminCard(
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
