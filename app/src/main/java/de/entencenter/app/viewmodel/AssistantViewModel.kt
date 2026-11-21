package de.entencenter.app.viewmodel

import android.graphics.Bitmap
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import de.entencenter.app.data.AiRepository
import de.entencenter.app.model.AskDuckMode
import de.entencenter.app.model.AskDuckResponse
import de.entencenter.app.model.ChatMessage
import de.entencenter.app.model.DuckRecommendationData
import de.entencenter.app.model.GeminiModelOption
import de.entencenter.app.model.NasMediaItem
import de.entencenter.app.model.UiState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AssistantViewModel(
    private val aiRepository: AiRepository
) : ViewModel() {

    companion object {
        private const val TAG = "AssistantViewModel"
    }

    private fun currentTimeLabel(): String =
        SimpleDateFormat("HH:mm", Locale.GERMAN).format(Date())

    private val welcomeMessage = ChatMessage(
        id = "welcome-duck",
        role = "model",
        modelId = GeminiModelOption.FLASH_DEFAULT.id,
        text = "Quak! Ich bin deine EntenCenter Gummi-Ente. Frag mich alles zu deinem Python-NAS-Backend, der Kotlin-Android-App oder den Serienstarts im DE-Raum.",
        timestamp = currentTimeLabel()
    )

    private val _selectedModel = MutableStateFlow(GeminiModelOption.FLASH_DEFAULT)
    val selectedModel: StateFlow<GeminiModelOption> = _selectedModel.asStateFlow()

    private val _messages = MutableStateFlow(listOf(welcomeMessage))
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()

    private val _chatState = MutableStateFlow<UiState<String>>(UiState.Idle)
    val chatState: StateFlow<UiState<String>> = _chatState.asStateFlow()

    private val _visionBitmap = MutableStateFlow<Bitmap?>(null)
    val visionBitmap: StateFlow<Bitmap?> = _visionBitmap.asStateFlow()

    private val _visionState = MutableStateFlow<UiState<String>>(UiState.Idle)
    val visionState: StateFlow<UiState<String>> = _visionState.asStateFlow()

    private val _askDuckState = MutableStateFlow<UiState<AskDuckResponse>>(UiState.Idle)
    val askDuckState: StateFlow<UiState<AskDuckResponse>> = _askDuckState.asStateFlow()

    private val _recommendationsState = MutableStateFlow<UiState<DuckRecommendationData>>(UiState.Idle)
    val recommendationsState: StateFlow<UiState<DuckRecommendationData>> = _recommendationsState.asStateFlow()

    fun selectModel(option: GeminiModelOption) {
        _selectedModel.value = option
    }

    fun resetChat() {
        _messages.value = listOf(welcomeMessage.copy(timestamp = currentTimeLabel()))
        _chatState.value = UiState.Idle
    }

    fun sendChatMessage(rawPrompt: String) {
        val prompt = rawPrompt.trim()
        if (prompt.isEmpty() || _chatState.value is UiState.Loading || _chatState.value is UiState.Streaming) return

        val model = _selectedModel.value
        val userMsg = ChatMessage(
            id = "u-${System.currentTimeMillis()}",
            role = "user",
            text = prompt,
            timestamp = currentTimeLabel()
        )
        val historySnapshot = _messages.value
        _messages.value = historySnapshot + userMsg
        _chatState.value = UiState.Loading

        viewModelScope.launch {
            val streamMsgId = "m-${System.currentTimeMillis()}"
            var addedPlaceholder = false
            try {
                var finalText = ""
                aiRepository.streamChatReply(model, historySnapshot, prompt).collect { accumulated ->
                    finalText = accumulated
                    _chatState.value = UiState.Streaming(accumulated)
                    if (!addedPlaceholder) {
                        addedPlaceholder = true
                        _messages.update { list ->
                            list + ChatMessage(
                                id = streamMsgId,
                                role = "model",
                                text = accumulated,
                                modelId = model.id,
                                timestamp = currentTimeLabel()
                            )
                        }
                    } else {
                        _messages.update { list ->
                            list.map { if (it.id == streamMsgId) it.copy(text = accumulated) else it }
                        }
                    }
                }
                _chatState.value = UiState.Success(finalText)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Chat error", e)
                val msg = e.localizedMessage ?: "Anfrage an Firebase AI Logic fehlgeschlagen."
                _chatState.value = UiState.Error(msg)
            }
        }
    }

    fun setVisionImage(bitmap: Bitmap?) {
        _visionBitmap.value = bitmap
        if (bitmap == null) _visionState.value = UiState.Idle
    }

    fun analyzeSelectedImage(prompt: String) {
        val bmp = _visionBitmap.value
        if (bmp == null) {
            _visionState.value = UiState.Error("Bitte wähle zuerst ein Bild oder Cover aus.")
            return
        }
        viewModelScope.launch {
            _visionState.value = UiState.Loading
            val result = aiRepository.analyzeImageWithVision(bmp, prompt, _selectedModel.value)
            _visionState.value = result.fold(
                onSuccess = { UiState.Success(it) },
                onFailure = { UiState.Error(it.localizedMessage ?: "Bildanalyse fehlgeschlagen.") }
            )
        }
    }

    fun askDuck(query: String, mode: AskDuckMode, catalog: List<NasMediaItem>) {
        val clean = query.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            _askDuckState.value = UiState.Loading
            val res = aiRepository.askDuck(clean, mode, catalog)
            _askDuckState.value = res.fold(
                onSuccess = { UiState.Success(it) },
                onFailure = { UiState.Error(it.localizedMessage ?: "Frag die Ente fehlgeschlagen.") }
            )
        }
    }

    fun clearAskDuck() {
        _askDuckState.value = UiState.Idle
    }

    fun refreshRecommendations(catalog: List<NasMediaItem>, savedCollectionsCount: Int) {
        if (catalog.isEmpty()) return
        viewModelScope.launch {
            _recommendationsState.value = UiState.Loading
            val res = aiRepository.generateBehaviorRecommendations(catalog, savedCollectionsCount)
            _recommendationsState.value = res.fold(
                onSuccess = { UiState.Success(it) },
                onFailure = { UiState.Error(it.localizedMessage ?: "Empfehlungs-Analyse fehlgeschlagen.") }
            )
        }
    }
}
