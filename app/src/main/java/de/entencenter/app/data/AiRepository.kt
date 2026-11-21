package de.entencenter.app.data

import android.graphics.Bitmap
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import de.entencenter.app.model.AskDuckCollectionSuggestion
import de.entencenter.app.model.AskDuckMatch
import de.entencenter.app.model.AskDuckMode
import de.entencenter.app.model.AskDuckResponse
import de.entencenter.app.model.ChatMessage
import de.entencenter.app.model.DuckBehaviorAnalysis
import de.entencenter.app.model.DuckRecommendationData
import de.entencenter.app.model.DuckRecommendationItem
import de.entencenter.app.model.GeminiModelOption
import de.entencenter.app.model.MediaKind
import de.entencenter.app.model.NasMediaItem
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.roundToInt

class AiRepository {

    companion object {
        private const val TAG = "EntenCenterAiRepo"
        private const val SYSTEM_PROMPT = """
Du bist die freundliche, kompetente Gummi-Ente des EntenCenter NAS-Mediacenters.
Antworte präzise, hilfsbereit und auf Deutsch.
Du kennst dich mit Filmen, Serien im deutschsprachigen Raum (DE/AT), SMB/WebDAV/FRITZ!NAS-Architektur, FastAPI und Kotlin/Jetpack Compose bestens aus.
"""
    }

    private val flashDefaultModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.FLASH_DEFAULT.id,
            systemInstruction = content { text(SYSTEM_PROMPT) }
        )
    }

    private val flashLiteModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.FLASH_LITE.id,
            systemInstruction = content { text(SYSTEM_PROMPT) }
        )
    }

    private val argonModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.ARGON.id,
            systemInstruction = content { text(SYSTEM_PROMPT) }
        )
    }

    private val visionModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.FLASH_DEFAULT.id,
            systemInstruction = content {
                text(
                    "Du bist der EntenCenter Cover- & Bild-Scanner. Analysiere hochgeladene Film-/Serienposter, Screenshots oder Medienbilder auf Deutsch: Titel, Genre, Stimmung, erkennbare Darsteller/Objekte und passende NAS-Kategorie."
                )
            }
        )
    }

    private val askDuckSchema by lazy {
        Schema.obj(
            properties = mapOf(
                "intent" to Schema.enumeration(
                    values = listOf("search", "watchlist", "playlist"),
                    description = "Gewünschte Aktion des Nutzers"
                ),
                "duckAnswer" to Schema.string(description = "Freundliche Antwort der Gummi-Ente auf Deutsch"),
                "appliedScopeLabel" to Schema.string(description = "Kurze Bezeichnung des Suchbereichs"),
                "collectionTitle" to Schema.string(description = "Optionaler Titel für Merkliste/Wiedergabeliste", nullable = true),
                "collectionCriteria" to Schema.string(description = "Zusammenfassung der Kriterien", nullable = true),
                "matches" to Schema.array(
                    items = Schema.obj(
                        properties = mapOf(
                            "mediaId" to Schema.string(description = "Exakte ID des passenden Mediums aus dem Katalog"),
                            "reason" to Schema.string(description = "Kurze Begründung auf Deutsch")
                        )
                    ),
                    description = "Passende Katalogtreffer (max 12)"
                )
            ),
            optionalProperties = listOf("collectionTitle", "collectionCriteria")
        )
    }

    private val askDuckModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.FLASH_DEFAULT.id,
            generationConfig = generationConfig {
                responseMimeType = "application/json"
                responseSchema = askDuckSchema
                temperature = 0.35f
            }
        )
    }

    private val recommendationsSchema by lazy {
        Schema.obj(
            properties = mapOf(
                "duckSummary" to Schema.string(description = "Zusammenfassung des Sehverhaltens durch die Gummi-Ente auf Deutsch"),
                "topGenres" to Schema.array(items = Schema.string(), description = "Top 3 bevorzugte Genres"),
                "viewingPattern" to Schema.string(description = "Beobachtetes Sehmuster"),
                "analysisHeadline" to Schema.string(description = "Kurze Überschrift zur Analyse"),
                "items" to Schema.array(
                    items = Schema.obj(
                        properties = mapOf(
                            "mediaId" to Schema.string(description = "Exakte ID aus dem NAS-Katalog"),
                            "reason" to Schema.string(description = "Persönliche Begründung auf Deutsch"),
                            "score" to Schema.integer(description = "Relevanz-Score 60 bis 99"),
                            "matchedSignals" to Schema.array(items = Schema.string())
                        )
                    )
                )
            )
        )
    }

    private val recommendationsModel by lazy {
        Firebase.ai.generativeModel(
            modelName = GeminiModelOption.FLASH_DEFAULT.id,
            generationConfig = generationConfig {
                responseMimeType = "application/json"
                responseSchema = recommendationsSchema
                temperature = 0.4f
            }
        )
    }

    private fun modelFor(option: GeminiModelOption) = when (option) {
        GeminiModelOption.FLASH_DEFAULT -> flashDefaultModel
        GeminiModelOption.FLASH_LITE -> flashLiteModel
        GeminiModelOption.ARGON -> argonModel
    }

    fun streamChatReply(
        modelOption: GeminiModelOption,
        history: List<ChatMessage>,
        userPrompt: String
    ): Flow<String> = flow {
        val chatHistory = history
            .filter { it.id != "welcome-duck" && it.text.isNotBlank() }
            .takeLast(14)
            .map { msg ->
                val role = if (msg.role == "user") "user" else "model"
                content(role) { text(msg.text) }
            }

        val chat = modelFor(modelOption).startChat(history = chatHistory)
        val accumulated = StringBuilder()
        try {
            withTimeout(60_000L) {
                chat.sendMessageStream(userPrompt).collect { chunk ->
                    val piece = chunk.text.orEmpty()
                    if (piece.isNotEmpty()) {
                        accumulated.append(piece)
                        emit(accumulated.toString())
                    }
                }
            }
            if (accumulated.isBlank()) {
                throw IllegalStateException("Das Modell hat eine leere Antwort zurückgegeben.")
            }
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "Chat generation timed out", e)
            throw IllegalStateException("Zeitüberschreitung nach 60 Sekunden. Bitte erneut versuchen.", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Firebase AI chat error", e)
            throw e
        }
    }

    suspend fun analyzeImageWithVision(
        bitmap: Bitmap,
        prompt: String,
        modelOption: GeminiModelOption = GeminiModelOption.FLASH_DEFAULT
    ): Result<String> {
        val scaled = scaleBitmapIfNeeded(bitmap, maxSide = 1280)
        return try {
            val response = withTimeout(60_000L) {
                val targetModel = if (modelOption == GeminiModelOption.ARGON) argonModel else visionModel
                targetModel.generateContent(
                    content {
                        image(scaled)
                        text(prompt.ifBlank { "Analysiere dieses Medien-Cover oder Bild ausführlich auf Deutsch." })
                    }
                )
            }
            val text = response.text?.trim()
            if (text.isNullOrBlank()) {
                Result.failure(IllegalStateException("Das Vision-Modell hat keine Analyse zurückgegeben."))
            } else {
                Result.success(text)
            }
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "Vision analysis timed out", e)
            Result.failure(IllegalStateException("Bildanalyse dauerte länger als 60 Sekunden."))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Vision analysis failed", e)
            Result.failure(e)
        }
    }

    suspend fun askDuck(
        query: String,
        mode: AskDuckMode,
        catalog: List<NasMediaItem>
    ): Result<AskDuckResponse> {
        val compactCatalog = catalog.take(65).joinToString("\n") { item ->
            "- id=${item.id} | title=${item.title} | kind=${item.kind.name.lowercase()} | genre=${item.genre} | year=${item.year} | moods=${item.moodTags.orEmpty().joinToString(",")} | synopsis=${item.synopsis.take(120)}"
        }
        val prompt = """
Nutzeranfrage ("Frag die Ente"): "$query"
Gewählter Modus: ${mode.wire}

Verfügbarer NAS-Katalog:
$compactCatalog

Wähle die am besten passenden mediaIds exakt aus der Liste oben aus, antworte charmant als Gummi-Ente auf Deutsch und fülle das JSON-Schema aus.
""".trimIndent()

        return try {
            val response = withTimeout(60_000L) {
                askDuckModel.generateContent(prompt)
            }
            val raw = response.text?.trim()
                ?: return Result.failure(IllegalStateException("Keine Antwort von Firebase AI erhalten."))
            val json = JSONObject(raw)
            val validIds = catalog.associateBy { it.id }
            val matchesArr = json.optJSONArray("matches")
            val matches = (0 until (matchesArr?.length() ?: 0)).mapNotNull { idx ->
                val obj = matchesArr?.optJSONObject(idx) ?: return@mapNotNull null
                val id = obj.optString("mediaId").trim()
                if (!validIds.containsKey(id)) return@mapNotNull null
                AskDuckMatch(mediaId = id, reason = obj.optString("reason", "Passend zur Anfrage"))
            }
            val intent = json.optString("intent", mode.wire).let {
                if (mode != AskDuckMode.AUTO) mode.wire else it
            }
            val colTitle = json.optString("collectionTitle").trim().takeIf { it.isNotEmpty() && it != "null" }
            val colCrit = json.optString("collectionCriteria").trim().takeIf { it.isNotEmpty() && it != "null" }
            val suggestion = if ((intent == "watchlist" || intent == "playlist") && colTitle != null) {
                AskDuckCollectionSuggestion(
                    collectionType = intent,
                    title = colTitle,
                    criteriaSummary = colCrit ?: "Zusammengestellt für: $query"
                )
            } else null

            val targetKinds = matches.mapNotNull { validIds[it.mediaId]?.kind }.distinct()
            Result.success(
                AskDuckResponse(
                    query = query,
                    intent = intent,
                    duckAnswer = json.optString("duckAnswer", "Quak! Hier sind deine passenden Treffer aus der EntenTheke."),
                    appliedScopeLabel = json.optString("appliedScopeLabel", "EntenTheke Gesamtkatalog"),
                    targetKinds = targetKinds,
                    source = "gemini",
                    collectionSuggestion = suggestion,
                    matches = matches
                )
            )
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "AskDuck timed out", e)
            Result.failure(IllegalStateException("Frag die Ente: Zeitüberschreitung nach 60 Sekunden."))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "AskDuck failed", e)
            Result.failure(e)
        }
    }

    suspend fun generateBehaviorRecommendations(
        catalog: List<NasMediaItem>,
        savedCollectionsCount: Int
    ): Result<DuckRecommendationData> {
        val watchedItems = catalog.filter { !it.lastWatchedAt.isNullOrBlank() || it.watchedMinutes > 0 || it.episodesWatchedCount > 0 }
        val watchlistItems = catalog.filter { it.inWatchlist }
        val totalMinutes = catalog.sumOf { max(0, it.watchedMinutes) }
        val completedCount = catalog.count {
            (it.totalDurationMinutes > 0 && it.watchedMinutes >= it.totalDurationMinutes - 2) ||
                ((it.totalEpisodes ?: 0) > 0 && it.episodesWatchedCount >= (it.totalEpisodes ?: 0))
        }
        val activeSeriesCount = catalog.count {
            it.kind == MediaKind.SERIES && it.episodesWatchedCount > 0 && it.episodesWatchedCount < (it.totalEpisodes ?: Int.MAX_VALUE)
        }
        val topMoods = watchedItems.flatMap { it.moodTags.orEmpty() }
            .groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.take(4).map { it.key }
        val topCreators = watchedItems.flatMap { listOfNotNull(it.director) + it.cast.orEmpty() }
            .filter { it.isNotBlank() }
            .groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.take(4).map { it.key }

        val catalogLines = catalog.take(60).joinToString("\n") { item ->
            "- id=${item.id} | title=${item.title} | kind=${item.kind.name.lowercase()} | genre=${item.genre} | watchedMin=${item.watchedMinutes} | watchlist=${item.inWatchlist} | synopsis=${item.synopsis.take(100)}"
        }
        val prompt = """
Analysiere das Sehverhalten des Nutzers und empfehle 4–6 passende Titel (mit exakter mediaId) aus diesem NAS-Katalog:
Gesehene Titel: ${watchedItems.joinToString(", ") { it.title }.ifEmpty { "Noch keine" }}
Merkliste: ${watchlistItems.joinToString(", ") { it.title }.ifEmpty { "Leer" }}
Bevorzugte Stimmungen: ${topMoods.joinToString(", ").ifEmpty { "Spannend, Atmosphärisch" }}

Katalog:
$catalogLines
""".trimIndent()

        return try {
            val response = withTimeout(60_000L) {
                recommendationsModel.generateContent(prompt)
            }
            val raw = response.text?.trim()
                ?: return Result.failure(IllegalStateException("Leere Antwort bei Empfehlungen."))
            val json = JSONObject(raw)
            val validIds = catalog.map { it.id }.toSet()
            val itemsArr = json.optJSONArray("items")
            val recItems = (0 until (itemsArr?.length() ?: 0)).mapNotNull { i ->
                val o = itemsArr?.optJSONObject(i) ?: return@mapNotNull null
                val id = o.optString("mediaId").trim()
                if (!validIds.contains(id)) return@mapNotNull null
                val signalsArr = o.optJSONArray("matchedSignals")
                val signals = (0 until (signalsArr?.length() ?: 0)).mapNotNull { signalsArr?.optString(it) }
                DuckRecommendationItem(
                    mediaId = id,
                    reason = o.optString("reason", "Passend zu deinem Geschmack"),
                    score = o.optInt("score", 88).coerceIn(50, 99),
                    matchedSignals = signals
                )
            }
            val genresArr = json.optJSONArray("topGenres")
            val topGenres = (0 until (genresArr?.length() ?: 0)).mapNotNull { genresArr?.optString(it) }
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }

            Result.success(
                DuckRecommendationData(
                    duckSummary = json.optString("duckSummary", "Quak! Basierend auf deiner Mediathek habe ich passende Tipps für dich."),
                    topGenres = topGenres,
                    source = "gemini",
                    generatedAt = sdf.format(Date()),
                    analysis = DuckBehaviorAnalysis(
                        watchedTitlesCount = watchedItems.size,
                        completedTitlesCount = completedCount,
                        inProgressSeriesCount = activeSeriesCount,
                        totalWatchHours = ((totalMinutes / 60.0) * 10.0).roundToInt() / 10.0,
                        watchlistCount = watchlistItems.size,
                        savedCollectionsCount = savedCollectionsCount,
                        recentWatchedTitles = watchedItems.take(5).map { it.title },
                        topMoods = topMoods,
                        topCreatorsOrCast = topCreators,
                        viewingPattern = json.optString("viewingPattern", "Ausgewogener Mix aus Serien & Filmen"),
                        preferredTimeWindow = "Abendstunden",
                        analysisHeadline = json.optString("analysisHeadline", "Persönliches Enten-Sehprofil")
                    ),
                    items = recItems
                )
            )
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "Recommendations timed out", e)
            Result.failure(IllegalStateException("Empfehlungs-Analyse dauerte länger als 60 Sekunden."))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Recommendations failed", e)
            Result.failure(e)
        }
    }

    private fun scaleBitmapIfNeeded(bitmap: Bitmap, maxSide: Int): Bitmap {
        val w = bitmap.width
        val h = bitmap.height
        if (w <= maxSide && h <= maxSide) return bitmap
        val ratio = maxSide.toFloat() / max(w, h).toFloat()
        val newW = (w * ratio).roundToInt().coerceAtLeast(1)
        val newH = (h * ratio).roundToInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, newW, newH, true)
    }
}
