package de.entencenter.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import de.entencenter.app.data.CodeStudioSamples
import de.entencenter.app.model.CodeModuleFile
import de.entencenter.app.ui.theme.JetBrainsMonoFontFamily
import de.entencenter.app.ui.theme.LocalEntenColors

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CodeStudioScreen(
    onShowMessage: (String) -> Unit,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val context = LocalContext.current
    val ext = LocalEntenColors.current
    val modules = CodeStudioSamples.modules

    var langFilter by remember { mutableStateOf("all") } // "all" | "kotlin" | "python"
    var selectedModule by remember { mutableStateOf<CodeModuleFile?>(modules.firstOrNull()) }

    val filtered = remember(modules, langFilter) {
        if (langFilter == "all") modules else modules.filter { it.language == langFilter }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxSize()
            .testTag("code_studio_screen")
    ) {
        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = langFilter == "all", onClick = { langFilter = "all" }, label = { Text("Alle (${modules.size})") })
                FilterChip(selected = langFilter == "kotlin", onClick = { langFilter = "kotlin" }, label = { Text("Kotlin / Compose") })
                FilterChip(selected = langFilter == "python", onClick = { langFilter = "python" }, label = { Text("Python / FastAPI") })
            }
        }

        items(filtered, key = { it.id }) { mod ->
            val isSelected = selectedModule?.id == mod.id
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(
                    width = if (isSelected) 1.5.dp else 1.dp,
                    color = if (isSelected) MaterialTheme.colorScheme.primary else ext.borderSubtle
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            Icon(Icons.Rounded.Code, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column {
                                Text(mod.filename, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text(mod.platform, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(
                                onClick = {
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    cm?.setPrimaryClip(ClipData.newPlainText(mod.filename, mod.code))
                                    onShowMessage("${mod.filename} in Zwischenablage kopiert.")
                                }
                            ) {
                                Icon(Icons.Rounded.ContentCopy, contentDescription = "Kopieren", modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Kopieren")
                            }
                            TextButton(onClick = { selectedModule = if (isSelected) null else mod }) {
                                Text(if (isSelected) "Zuklappen" else "Code anzeigen")
                            }
                        }
                    }

                    Text(mod.summary, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

                    if (isSelected) {
                        Surface(
                            color = MaterialTheme.colorScheme.background,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, ext.borderSubtle),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = mod.code,
                                fontFamily = JetBrainsMonoFontFamily,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onBackground,
                                modifier = Modifier
                                    .horizontalScroll(rememberScrollState())
                                    .padding(12.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
