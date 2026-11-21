package de.entencenter.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import de.entencenter.app.R
import de.entencenter.app.model.DiscoveredNasDevice
import de.entencenter.app.model.NasConnectionConfig
import de.entencenter.app.model.NasProtocolId
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LoginScreen(
    mainViewModel: MainViewModel,
    hasAnyUsers: Boolean,
    initialSavedServerUrl: String,
    initialNasConnection: NasConnectionConfig,
    wizardOnlyMode: Boolean = false,
    onCloseWizardOnly: (() -> Unit)? = null
) {
    val scope = rememberCoroutineScope()
    val ext = LocalEntenColors.current

    var showSetupWizard by remember(hasAnyUsers, wizardOnlyMode) {
        mutableStateOf(wizardOnlyMode || !hasAnyUsers)
    }
    var wizardStep by remember(wizardOnlyMode) {
        mutableIntStateOf(if (wizardOnlyMode) 2 else 1)
    }

    // Login state
    var loginUsername by remember { mutableStateOf("") }
    var loginPassword by remember { mutableStateOf("") }
    var showLoginPassword by remember { mutableStateOf(false) }
    var loginError by remember { mutableStateOf<String?>(null) }

    // Wizard Step 1: User
    var regUsername by remember { mutableStateOf("") }
    var regDisplayName by remember { mutableStateOf("") }
    var regPassword by remember { mutableStateOf("") }
    var regFskLimit by remember { mutableIntStateOf(18) }

    // Wizard Step 2 & 3: NAS / FRITZ!Box / Server
    var serverUrl by remember(initialSavedServerUrl) { mutableStateOf(initialSavedServerUrl) }
    var protocol by remember(initialNasConnection) { mutableStateOf(initialNasConnection.protocol) }
    var nasHost by remember(initialNasConnection) { mutableStateOf(initialNasConnection.host.ifBlank { "fritz.box" }) }
    var nasPort by remember(initialNasConnection) { mutableStateOf(initialNasConnection.port.ifBlank { "49000" }) }
    var nasShare by remember(initialNasConnection) { mutableStateOf(initialNasConnection.shareOrPath.ifBlank { "/MediaServer" }) }
    var nasUser by remember(initialNasConnection) { mutableStateOf(initialNasConnection.username) }
    var nasSecret by remember { mutableStateOf("") }
    var nasUseTls by remember(initialNasConnection) { mutableStateOf(initialNasConnection.useTls) }
    var nasMac by remember(initialNasConnection) { mutableStateOf(initialNasConnection.macAddress) }

    // Discovery & Diagnostics
    var discovering by remember { mutableStateOf(false) }
    var discoveredDevices by remember { mutableStateOf<List<DiscoveredNasDevice>>(emptyList()) }
    var probeBusy by remember { mutableStateOf(false) }
    var probeResultJson by remember { mutableStateOf<JSONObject?>(null) }
    var showDiagnosticsDialog by remember { mutableStateOf(false) }
    var wizardError by remember { mutableStateOf<String?>(null) }

    if (wizardOnlyMode && onCloseWizardOnly != null) {
        BackHandler { onCloseWizardOnly() }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 580.dp)
                .fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Branding Hero
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Image(
                    painter = painterResource(R.drawable.duck_mascot),
                    contentDescription = "EntenCenter Maskottchen",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .size(64.dp)
                        .clip(RoundedCornerShape(16.dp))
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "EntenCenter",
                        style = MaterialTheme.typography.displaySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = if (showSetupWizard) "Ersteinrichtung & NAS / FRITZ!Box Assistent" else "Heimnetz-Mediathek & Familien-Vault",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (wizardOnlyMode && onCloseWizardOnly != null) {
                    IconButton(onClick = onCloseWizardOnly, modifier = Modifier.testTag("close_wizard_button")) {
                        Icon(Icons.Rounded.Close, contentDescription = "Schließen")
                    }
                }
            }

            if (!showSetupWizard) {
                // Standard Login Card
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.large,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Text("Anmelden", style = MaterialTheme.typography.headlineSmall)

                        OutlinedTextField(
                            value = loginUsername,
                            onValueChange = { loginUsername = it; loginError = null },
                            label = { Text("Benutzername") },
                            leadingIcon = { Icon(Icons.Rounded.Person, contentDescription = null) },
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("login_username_input")
                        )

                        OutlinedTextField(
                            value = loginPassword,
                            onValueChange = { loginPassword = it; loginError = null },
                            label = { Text("Passwort") },
                            leadingIcon = { Icon(Icons.Rounded.Lock, contentDescription = null) },
                            trailingIcon = {
                                IconButton(onClick = { showLoginPassword = !showLoginPassword }) {
                                    Icon(
                                        if (showLoginPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                        contentDescription = "Passwort anzeigen"
                                    )
                                }
                            },
                            visualTransformation = if (showLoginPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("login_password_input")
                        )

                        if (loginError != null) {
                            Surface(
                                color = ext.danger.copy(alpha = 0.14f),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, ext.danger.copy(alpha = 0.4f))
                            ) {
                                Text(
                                    text = loginError.orEmpty(),
                                    color = ext.danger,
                                    style = MaterialTheme.typography.bodyMedium,
                                    modifier = Modifier.padding(12.dp)
                                )
                            }
                        }

                        Button(
                            onClick = {
                                if (loginUsername.isBlank() || loginPassword.isBlank()) {
                                    loginError = "Bitte Benutzername und Passwort eingeben."
                                } else {
                                    mainViewModel.login(loginUsername, loginPassword) { msg ->
                                        loginError = msg
                                    }
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp)
                                .testTag("login_submit_button")
                        ) {
                            Icon(Icons.Rounded.Login, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Text("Anmelden")
                        }

                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            TextButton(
                                onClick = { showSetupWizard = true; wizardStep = 1 },
                                modifier = Modifier.testTag("open_register_wizard_button")
                            ) {
                                Icon(Icons.Rounded.PersonAdd, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Neues Konto / Setup")
                            }
                            TextButton(
                                onClick = { showDiagnosticsDialog = true },
                                modifier = Modifier.testTag("open_login_diagnostics_button")
                            ) {
                                Icon(Icons.Rounded.Troubleshoot, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Diagnose")
                            }
                        }
                    }
                }
            } else {
                // 3-Step Onboarding & NAS Wizard
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.large,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        // Step indicators
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            val steps = if (wizardOnlyMode) listOf(2 to "NAS-Suche", 3 to "Verbinden")
                            else listOf(1 to "1. Konto", 2 to "2. NAS-Suche", 3 to "3. Verbinden")
                            steps.forEach { (stepIdx, label) ->
                                FilterChip(
                                    selected = wizardStep == stepIdx,
                                    onClick = { wizardStep = stepIdx },
                                    label = { Text(label) },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }

                        when (wizardStep) {
                            1 -> {
                                Text(
                                    text = if (hasAnyUsers) "Neues Familienkonto anlegen" else "Erstes Admin-Konto anlegen",
                                    style = MaterialTheme.typography.headlineSmall
                                )
                                Text(
                                    text = "Alle Anmeldedaten und NAS-Zugänge werden verschlüsselt im lokalen Android-Vault abgelegt.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                OutlinedTextField(
                                    value = regUsername,
                                    onValueChange = { regUsername = it; wizardError = null },
                                    label = { Text("Benutzername (z. B. marc)") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth().testTag("reg_username_input")
                                )
                                OutlinedTextField(
                                    value = regDisplayName,
                                    onValueChange = { regDisplayName = it },
                                    label = { Text("Anzeigename") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth().testTag("reg_displayname_input")
                                )
                                OutlinedTextField(
                                    value = regPassword,
                                    onValueChange = { regPassword = it; wizardError = null },
                                    label = { Text("Passwort (mind. 4 Zeichen)") },
                                    visualTransformation = PasswordVisualTransformation(),
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth().testTag("reg_password_input")
                                )
                                if (hasAnyUsers) {
                                    Text("FSK-Freigabelimit", style = MaterialTheme.typography.labelLarge)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        listOf(0, 6, 12, 16, 18).forEach { fsk ->
                                            FilterChip(
                                                selected = regFskLimit == fsk,
                                                onClick = { regFskLimit = fsk },
                                                label = { Text("FSK $fsk") }
                                            )
                                        }
                                    }
                                }
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    OutlinedButton(
                                        onClick = {
                                            if (regUsername.trim().length < 2 || regPassword.length < 4) {
                                                wizardError = "Bitte gültigen Benutzernamen (≥2) & Passwort (≥4) eingeben."
                                            } else {
                                                mainViewModel.registerFirstOrNewUser(
                                                    username = regUsername,
                                                    displayName = regDisplayName,
                                                    password = regPassword,
                                                    fskLimit = regFskLimit,
                                                    nasConn = null,
                                                    nasSecret = null,
                                                    serverUrl = serverUrl
                                                ) { res ->
                                                    res.onFailure { wizardError = it.localizedMessage }
                                                }
                                            }
                                        },
                                        modifier = Modifier.weight(1f).testTag("wizard_local_only_button")
                                    ) {
                                        Text("Lokal starten")
                                    }
                                    Button(
                                        onClick = {
                                            if (regUsername.trim().length < 2 || regPassword.length < 4) {
                                                wizardError = "Bitte zuerst Benutzername & Passwort eingeben."
                                            } else {
                                                wizardStep = 2
                                            }
                                        },
                                        modifier = Modifier.weight(1f).testTag("wizard_step1_next_button")
                                    ) {
                                        Text("Weiter zu NAS")
                                    }
                                }
                            }

                            2 -> {
                                Text("Heimnetz-NAS & FRITZ!Box suchen", style = MaterialTheme.typography.headlineSmall)
                                Text(
                                    text = "Scannt dein LAN über mDNS/SSDP/UPnP nach FRITZ!Box, Synology, QNAP, SMB und WebDAV.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Button(
                                    onClick = {
                                        discovering = true
                                        scope.launch {
                                            discoveredDevices = mainViewModel.discoverLocalNasDevices()
                                            discovering = false
                                        }
                                    },
                                    enabled = !discovering,
                                    modifier = Modifier.fillMaxWidth().testTag("wizard_scan_lan_button")
                                ) {
                                    if (discovering) {
                                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                        Spacer(Modifier.width(8.dp))
                                        Text("Suche läuft im Heimnetz…")
                                    } else {
                                        Icon(Icons.Rounded.Radar, contentDescription = null)
                                        Spacer(Modifier.width(8.dp))
                                        Text("Netzwerk nach NAS & FRITZ!Box durchsuchen")
                                    }
                                }

                                if (discoveredDevices.isNotEmpty()) {
                                    discoveredDevices.forEach { dev ->
                                        Surface(
                                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                                            shape = RoundedCornerShape(12.dp),
                                            border = BorderStroke(1.dp, ext.borderSubtle),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable {
                                                    nasHost = dev.ip.ifBlank { dev.hostname }
                                                    nasPort = dev.port
                                                    protocol = dev.suggestedProtocol
                                                    nasShare = dev.suggestedShareOrPath
                                                    if (!dev.baseUrl.isNullOrBlank()) serverUrl = dev.baseUrl
                                                    wizardStep = 3
                                                }
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                modifier = Modifier.padding(12.dp)
                                            ) {
                                                Icon(Icons.Rounded.Dns, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                                                Spacer(Modifier.width(10.dp))
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(dev.name, style = MaterialTheme.typography.titleMedium)
                                                    Text(
                                                        "${dev.vendor} · ${dev.ip}:${dev.port} (${dev.suggestedProtocol.shortLabel})",
                                                        style = MaterialTheme.typography.bodyMedium,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                }
                                                Icon(Icons.Rounded.ChevronRight, contentDescription = null)
                                            }
                                        }
                                    }
                                }

                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    if (!wizardOnlyMode) {
                                        OutlinedButton(
                                            onClick = { wizardStep = 1 },
                                            modifier = Modifier.weight(1f)
                                        ) { Text("Zurück") }
                                    }
                                    Button(
                                        onClick = { wizardStep = 3 },
                                        modifier = Modifier.weight(1f).testTag("wizard_step2_manual_button")
                                    ) { Text("Manuell konfigurieren") }
                                }
                            }

                            3 -> {
                                Text("Protokoll & Zugangsdaten", style = MaterialTheme.typography.headlineSmall)
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    NasProtocolId.entries.forEach { p ->
                                        FilterChip(
                                            selected = protocol == p,
                                            onClick = {
                                                protocol = p
                                                nasPort = p.defaultPort
                                                if (nasShare.isBlank()) nasShare = p.defaultPath
                                            },
                                            label = { Text(p.shortLabel) }
                                        )
                                    }
                                }
                                OutlinedTextField(
                                    value = nasHost,
                                    onValueChange = { nasHost = it },
                                    label = { Text("NAS Host / IP (z. B. fritz.box oder 192.168.178.1)") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth().testTag("wizard_nas_host_input")
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(
                                        value = nasPort,
                                        onValueChange = { nasPort = it },
                                        label = { Text("Port") },
                                        singleLine = true,
                                        modifier = Modifier.weight(0.35f)
                                    )
                                    OutlinedTextField(
                                        value = nasShare,
                                        onValueChange = { nasShare = it },
                                        label = { Text("Freigabe / Pfad") },
                                        singleLine = true,
                                        modifier = Modifier.weight(0.65f)
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(
                                        value = nasUser,
                                        onValueChange = { nasUser = it },
                                        label = { Text("NAS-Benutzer") },
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                    OutlinedTextField(
                                        value = nasSecret,
                                        onValueChange = { nasSecret = it },
                                        label = { Text("NAS-Passwort") },
                                        visualTransformation = PasswordVisualTransformation(),
                                        singleLine = true,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                OutlinedTextField(
                                    value = serverUrl,
                                    onValueChange = { serverUrl = it },
                                    label = { Text("Optional: EntenCenter Backend-URL (https://...)") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text("TLS / HTTPS verwenden", style = MaterialTheme.typography.bodyMedium)
                                    Switch(checked = nasUseTls, onCheckedChange = { nasUseTls = it })
                                }

                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = {
                                            probeBusy = true
                                            val cfg = NasConnectionConfig(
                                                protocol = protocol,
                                                host = nasHost.trim(),
                                                port = nasPort.trim(),
                                                shareOrPath = nasShare.trim(),
                                                username = nasUser.trim(),
                                                useTls = nasUseTls,
                                                macAddress = nasMac.trim()
                                            )
                                            scope.launch {
                                                probeResultJson = if (protocol == NasProtocolId.FRITZ_UPNP) {
                                                    mainViewModel.testFritzLogin(
                                                        host = cfg.host,
                                                        port = cfg.port.toIntOrNull() ?: 49000,
                                                        useTls = cfg.useTls,
                                                        username = cfg.username,
                                                        password = nasSecret
                                                    )
                                                } else {
                                                    mainViewModel.probeUniversalNas(cfg, nasSecret)
                                                }
                                                probeBusy = false
                                            }
                                        },
                                        enabled = !probeBusy && nasHost.isNotBlank(),
                                        modifier = Modifier.weight(1f).testTag("wizard_probe_button")
                                    ) {
                                        Text(if (probeBusy) "Prüfe…" else "Verbindung testen")
                                    }
                                    OutlinedButton(
                                        onClick = { showDiagnosticsDialog = true },
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text("Diagnose / Ports")
                                    }
                                }

                                probeResultJson?.let { res ->
                                    val ok = res.optBoolean("ok", false) || res.optBoolean("reachable", false)
                                    Surface(
                                        color = (if (ok) ext.success else ext.warning).copy(alpha = 0.14f),
                                        shape = RoundedCornerShape(10.dp),
                                        border = BorderStroke(1.dp, (if (ok) ext.success else ext.warning).copy(alpha = 0.4f))
                                    ) {
                                        Text(
                                            text = res.optString("message").ifBlank { res.toString(2) },
                                            style = MaterialTheme.typography.bodyMedium,
                                            modifier = Modifier.padding(10.dp)
                                        )
                                    }
                                }

                                Button(
                                    onClick = {
                                        val cfg = NasConnectionConfig(
                                            protocol = protocol,
                                            host = nasHost.trim(),
                                            port = nasPort.trim(),
                                            shareOrPath = nasShare.trim(),
                                            username = nasUser.trim(),
                                            hasSecret = nasSecret.isNotBlank(),
                                            useTls = nasUseTls,
                                            backendProvisioned = nasHost.isNotBlank(),
                                            storageBridgeMode = true,
                                            macAddress = nasMac.trim()
                                        )
                                        if (wizardOnlyMode) {
                                            mainViewModel.completeOnboardingSetup(cfg, nasSecret.ifBlank { null }, serverUrl.trim())
                                            onCloseWizardOnly?.invoke()
                                        } else {
                                            mainViewModel.registerFirstOrNewUser(
                                                username = regUsername,
                                                displayName = regDisplayName,
                                                password = regPassword,
                                                fskLimit = regFskLimit,
                                                nasConn = cfg,
                                                nasSecret = nasSecret.ifBlank { null },
                                                serverUrl = serverUrl.trim()
                                            ) { res ->
                                                res.onFailure { wizardError = it.localizedMessage }
                                            }
                                        }
                                    },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(50.dp)
                                        .testTag("wizard_finish_button")
                                ) {
                                    Icon(Icons.Rounded.CheckCircle, contentDescription = null)
                                    Spacer(Modifier.width(8.dp))
                                    Text(if (wizardOnlyMode) "NAS speichern & übernehmen" else "Konto & NAS fertigstellen")
                                }
                            }
                        }

                        if (wizardError != null) {
                            Text(
                                text = wizardError.orEmpty(),
                                color = ext.danger,
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }

                        if (!wizardOnlyMode && hasAnyUsers) {
                            TextButton(
                                onClick = { showSetupWizard = false },
                                modifier = Modifier.align(Alignment.End)
                            ) {
                                Text("Zurück zur Anmeldung")
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDiagnosticsDialog) {
        NetworkDiagnosticsDialog(
            mainViewModel = mainViewModel,
            initialUrl = serverUrl.ifBlank { "https://$nasHost:$nasPort" },
            onDismiss = { showDiagnosticsDialog = false }
        )
    }
}

@Composable
fun NetworkDiagnosticsDialog(
    mainViewModel: MainViewModel,
    initialUrl: String,
    onDismiss: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var targetUrl by remember { mutableStateOf(initialUrl) }
    var running by remember { mutableStateOf(false) }
    var reportText by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Server- & Netzwerkdiagnose") },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.verticalScroll(rememberScrollState())
            ) {
                OutlinedTextField(
                    value = targetUrl,
                    onValueChange = { targetUrl = it },
                    label = { Text("Ziel-URL oder Host:Port") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = {
                            running = true
                            scope.launch {
                                val res = mainViewModel.runDeepDiagnostics(targetUrl)
                                reportText = res.toString(2)
                                running = false
                            }
                        },
                        enabled = !running,
                        modifier = Modifier.weight(1f)
                    ) { Text("Deep-Check") }
                    OutlinedButton(
                        onClick = {
                            running = true
                            scope.launch {
                                val res = mainViewModel.runAlternativePortScan(targetUrl)
                                reportText = res.toString(2)
                                running = false
                            }
                        },
                        enabled = !running,
                        modifier = Modifier.weight(1f)
                    ) { Text("Port-Scan") }
                }
                if (running) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
                if (!reportText.isNullOrBlank()) {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(
                            text = reportText.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = onDismiss) { Text("Schließen") }
        }
    )
}
