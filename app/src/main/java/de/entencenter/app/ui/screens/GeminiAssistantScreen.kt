package de.entencenter.app.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.ImageDecoder
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import de.entencenter.app.model.GeminiModelOption
import de.entencenter.app.model.UiState
import de.entencenter.app.ui.components.DuckAvatarImage
import de.entencenter.app.ui.theme.LocalEntenColors
import de.entencenter.app.viewmodel.AssistantViewModel
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GeminiAssistantScreen(
    assistantViewModel: AssistantViewModel,
    avatarUri: String?,
    onBackHome: () -> Unit
) {
    BackHandler { onBackHome() }

    val context = LocalContext.current
    val ext = LocalEntenColors.current

    val selectedModel by assistantViewModel.selectedModel.collectAsStateWithLifecycle()
    val messages by assistantViewModel.messages.collectAsStateWithLifecycle()
    val chatState by assistantViewModel.chatState.collectAsStateWithLifecycle()
    val visionBitmap by assistantViewModel.visionBitmap.collectAsStateWithLifecycle()
    val visionState by assistantViewModel.visionState.collectAsStateWithLifecycle()

    var activeTab by remember { mutableIntStateOf(0) } // 0 = Chat, 1 = Bild-Scanner
    var inputText by remember { mutableStateOf("") }
    var visionPrompt by remember {
        mutableStateOf("Erkenne Film/Serie oder NAS-Szene auf diesem Bild und gib Genre, Stimmung und Metadaten-Vorschläge auf Deutsch an.")
    }
    var isListeningVoice by remember { mutableStateOf(false) }
    var voiceStatusMessage by remember { mutableStateOf<String?>(null) }

    val speechRecognizer = remember {
        if (SpeechRecognizer.isRecognitionAvailable(context)) {
            SpeechRecognizer.createSpeechRecognizer(context)
        } else null
    }
    DisposableEffect(speechRecognizer) {
        onDispose { speechRecognizer?.destroy() }
    }

    fun startSpeechDictation() {
        val sr = speechRecognizer
        if (sr == null) {
            voiceStatusMessage = "Spracherkennung auf diesem Gerät nicht verfügbar."
            return
        }
        sr.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { isListeningVoice = true; voiceStatusMessage = "Ich höre zu…" }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { isListeningVoice = false }
            override fun onError(error: Int) {
                isListeningVoice = false
                voiceStatusMessage = "Spracherkennung beendet (Code $error)."
            }
            override fun onResults(results: Bundle?) {
                isListeningVoice = false
                voiceStatusMessage = null
                val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val spoken = matches?.firstOrNull().orEmpty()
                if (spoken.isNotBlank()) {
                    inputText = if (inputText.isBlank()) spoken else "$inputText $spoken"
                }
            }
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.GERMANY.toLanguageTag())
        }
        sr.startListening(intent)
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) startSpeechDictation()
        else voiceStatusMessage = "Mikrofon-Berechtigung wurde abgelehnt."
    }

    val pickVisualMediaLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            val bmp = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri))
                } else {
                    @Suppress("DEPRECATION")
                    MediaStore.Images.Media.getBitmap(context.contentResolver, uri)
                }
            }.getOrNull()
            assistantViewModel.setVisionImage(bmp)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .testTag("gemini_assistant_screen")
    ) {
        // Tab switcher + Model Selector
        Surface(
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(0.5.dp, ext.borderSubtle),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                TabRow(selectedTabIndex = activeTab) {
                    Tab(
                        selected = activeTab == 0,
                        onClick = { activeTab = 0 },
                        text = { Text("Enten-Chat") },
                        icon = { Icon(Icons.Rounded.ChatBubbleOutline, contentDescription = null) }
                    )
                    Tab(
                        selected = activeTab == 1,
                        onClick = { activeTab = 1 },
                        text = { Text("Bild-Scanner") },
                        icon = { Icon(Icons.Rounded.DocumentScanner, contentDescription = null) }
                    )
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(GeminiModelOption.entries) { modelOpt ->
                        FilterChip(
                            selected = selectedModel == modelOpt,
                            onClick = { assistantViewModel.selectModel(modelOpt) },
                            label = { Text(modelOpt.label) }
                        )
                    }
                }
            }
        }

        if (activeTab == 0) {
            // Chat Tab
            val listState = rememberLazyListState()
            LaunchedEffect(messages.size) {
                if (messages.isNotEmpty()) listState.animateScrollToItem(messages.lastIndex)
            }

            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.weight(1f)
            ) {
                items(messages, key = { it.id }) { msg ->
                    val isUser = msg.role == "user"
                    Row(
                        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        if (!isUser) {
                            DuckAvatarImage(avatarUri = avatarUri, modifier = Modifier.size(32.dp))
                            Spacer(Modifier.width(8.dp))
                        }
                        Surface(
                            color = if (isUser) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, ext.borderSubtle),
                            modifier = Modifier.widthIn(max = 460.dp)
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(
                                    text = msg.text,
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = if (isUser) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = listOfNotNull(msg.modelId, msg.timestamp.takeIf { it.isNotBlank() }).joinToString(" · "),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }

                if (chatState is UiState.Loading) {
                    item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
                }
                if (chatState is UiState.Error) {
                    item {
                        Surface(
                            color = ext.danger.copy(alpha = 0.14f),
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text(
                                text = (chatState as UiState.Error).message,
                                color = ext.danger,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }

            // Starter prompts & Input composer
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val starters = listOf(
                        "Welche Serien starten bald in DE?",
                        "Wie sichere ich meine FRITZ!NAS-Pfade?",
                        "Erkläre mir die Kotlin Media3 Player-Architektur"
                    )
                    items(starters) { s ->
                        AssistChip(onClick = { assistantViewModel.sendChatMessage(s) }, label = { Text(s) })
                    }
                }
                voiceStatusMessage?.let {
                    Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    IconButton(
                        onClick = {
                            if (isListeningVoice) {
                                speechRecognizer?.stopListening()
                                isListeningVoice = false
                            } else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                                startSpeechDictation()
                            } else {
                                audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                            }
                        },
                        modifier = Modifier.testTag("assistant_mic_button")
                    ) {
                        Icon(
                            if (isListeningVoice) Icons.Rounded.MicOff else Icons.Rounded.Mic,
                            contentDescription = "Spracheingabe",
                            tint = if (isListeningVoice) ext.danger else MaterialTheme.colorScheme.primary
                        )
                    }
                    OutlinedTextField(
                        value = inputText,
                        onValueChange = { inputText = it },
                        placeholder = { Text("Nachricht an Gummi-Ente…") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("assistant_chat_input")
                    )
                    IconButton(
                        onClick = { assistantViewModel.resetChat() },
                        modifier = Modifier.testTag("assistant_reset_chat_button")
                    ) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Chat zurücksetzen")
                    }
                    FilledIconButton(
                        onClick = {
                            val txt = inputText
                            inputText = ""
                            assistantViewModel.sendChatMessage(txt)
                        },
                        enabled = inputText.isNotBlank() && chatState !is UiState.Loading && chatState !is UiState.Streaming,
                        modifier = Modifier.testTag("assistant_send_button")
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Senden")
                    }
                }
            }
        } else {
            // Vision / Cover Scanner Tab (Photo Picker zero-permission)
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Film-Cover & Screenshot mit Gemini Vision analysieren", style = MaterialTheme.typography.titleLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            pickVisualMediaLauncher.launch(
                                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                            )
                        },
                        modifier = Modifier.testTag("vision_pick_image_button")
                    ) {
                        Icon(Icons.Rounded.PhotoLibrary, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("Bild aus Mediathek wählen")
                    }
                    if (visionBitmap != null) {
                        OutlinedButton(onClick = { assistantViewModel.setVisionImage(null) }) {
                            Text("Bild entfernen")
                        }
                    }
                }

                visionBitmap?.let { bmp ->
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "Ausgewähltes Analysebild",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 260.dp)
                            .clip(RoundedCornerShape(14.dp))
                    )
                }

                OutlinedTextField(
                    value = visionPrompt,
                    onValueChange = { visionPrompt = it },
                    label = { Text("Analyse-Prompt") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = { assistantViewModel.analyzeSelectedImage(visionPrompt) },
                    enabled = visionBitmap != null && visionState !is UiState.Loading,
                    modifier = Modifier.fillMaxWidth().testTag("vision_analyze_button")
                ) {
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Mit Gemini Vision analysieren")
                }

                when (val vs = visionState) {
                    is UiState.Loading -> LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    is UiState.Error -> Text(vs.message, color = ext.danger)
                    is UiState.Success -> {
                        Surface(
                            color = MaterialTheme.colorScheme.surface,
                            shape = MaterialTheme.shapes.medium,
                            border = BorderStroke(1.dp, ext.borderSubtle),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = vs.data,
                                style = MaterialTheme.typography.bodyLarge,
                                modifier = Modifier.padding(14.dp)
                            )
                        }
                    }
                    else -> Unit
                }
            }
        }
    }
}
