package de.entencenter.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.BuildConfig
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.MainViewModel

@Composable
fun SystemUpdateScreen(
    mainViewModel: MainViewModel,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val context = LocalContext.current
    val ext = LocalEntenColors.current
    val githubUpdate by mainViewModel.githubUpdate.collectAsStateWithLifecycle()
    val apkArtifacts by mainViewModel.apkArtifacts.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) {
        if (githubUpdate == null) mainViewModel.checkUpdates()
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("system_update_screen")
    ) {
        item {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, ext.borderSubtle),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text("EntenCenter Android (Nativ Kotlin & Compose)", style = MaterialTheme.typography.titleLarge)
                    Text("Version: ${BuildConfig.VERSION_NAME} (Code ${BuildConfig.VERSION_CODE})", style = MaterialTheme.typography.bodyMedium)
                    Text("Paket-ID: ${BuildConfig.APPLICATION_ID}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(6.dp))
                    Button(
                        onClick = { mainViewModel.checkUpdates() },
                        modifier = Modifier.testTag("check_github_updates_button")
                    ) {
                        Icon(Icons.Rounded.SystemUpdate, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("GitHub Releases & Builds prüfen")
                    }
                }
            }
        }

        githubUpdate?.let { upd ->
            item {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(
                        1.dp,
                        if (upd.updateAvailable) MaterialTheme.colorScheme.primary else ext.borderSubtle
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                if (upd.updateAvailable) Icons.Rounded.NewReleases else Icons.Rounded.Verified,
                                contentDescription = null,
                                tint = if (upd.updateAvailable) MaterialTheme.colorScheme.primary else ext.success
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = if (upd.updateAvailable) "Update verfügbar: v${upd.latestVersion}" else upd.releaseName.ifBlank { "Aktuell" },
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        if (upd.changelog.isNotBlank()) {
                            Text(upd.changelog, style = MaterialTheme.typography.bodyMedium)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(upd.htmlUrl)))
                                    }
                                }
                            ) { Text("Auf GitHub öffnen") }
                            upd.downloadUrl?.let { dl ->
                                Button(
                                    onClick = {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(dl)))
                                        }
                                    }
                                ) { Text("APK laden") }
                            }
                        }
                    }
                }
            }
        }

        if (apkArtifacts.isNotEmpty()) {
            item {
                Text("GitHub Actions APK-Builds", style = MaterialTheme.typography.titleLarge)
            }
            items(apkArtifacts, key = { it.artifactId }) { art ->
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, ext.borderSubtle),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(12.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(art.artifactName, style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Build #${art.workflowRunNumber} · ${art.headBranch} · ${(art.sizeInBytes / (1024 * 1024))} MB",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        TextButton(
                            onClick = {
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(art.runHtmlUrl)))
                                }
                            }
                        ) { Text("Öffnen") }
                    }
                }
            }
        }
    }
}
