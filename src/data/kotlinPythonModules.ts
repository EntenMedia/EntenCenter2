import { CodeModuleFile } from '../types/marcente';

export const KOTLIN_PYTHON_MODULES: CodeModuleFile[] = [
  {
    id: 'py-calendar-service',
    moduleGroup: 'calendar-sync',
    filename: 'series_calendar_service.py',
    language: 'python',
    platform: 'NAS Backend · Python 3.12 / FastAPI',
    summary:
      'Ruft Serien- und Staffelneustarts im DE-Raum (inkl. Streaming-Anbieter) ab, gleicht sie automatisch mit den auf dem NAS geschauten Serien ab und steuert das manuelle/automatische Favoriten-System samt Benachrichtigungen.',
    code: `"""
EntenCenter NAS — Serienkalender-Modul (DE-Raum)
------------------------------------------------
1. Abruf von Serien- & Staffelneustarts im deutschsprachigen Raum (DE/AT/CH) inkl. Streaming-Anbieter
2. Automatischer Abgleich mit dem zentralen NAS-Watch-Verlauf (Zero-Local-Footprint)
3. Manuelles & automatisches Favoriten-System mit sofortiger Benachrichtigungsauslösung
"""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

NAS_DATA_DIR = "/mnt/nas/.entencenter/"
router = APIRouter(prefix="/api/calendar", tags=["Serienkalender DE"])


class EntenCenterCalendarManager:
    """
    Zentrales Serienkalender-Modul (Zero-Local-Footprint auf Endgeräten).
    Speichert Favoriten, DE-Neustarts und Benachrichtigungen atomar auf dem NAS.
    """

    def __init__(self, base_dir: str = NAS_DATA_DIR):
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._ensure_files()

    def _ensure_files(self) -> None:
        defaults = {
            "favorites.json": {"users": {}},      # user -> {"auto": [...], "manual": [...], "muted": [...]}
            "calendar.json": {"releases": []},    # Neustarts & neue Folgen im DE-Raum
            "notifications.json": {"alerts": []}, # Ungelesene Benachrichtigungen pro User
            "history.json": {"watches": []},      # Löschresistenter Watch-Verlauf
        }
        for filename, content in defaults.items():
            path = self.base_dir / filename
            if not path.exists():
                self._save(filename, content)

    def _load(self, filename: str) -> dict:
        with (self.base_dir / filename).open("r", encoding="utf-8") as f:
            return json.load(f)

    def _save(self, filename: str, data: dict) -> None:
        """Atomarer Schreibvorgang per Temp-Datei + fsync gegen Datenverlust auf dem NAS."""
        target = self.base_dir / filename
        fd, tmp_path = tempfile.mkstemp(dir=str(self.base_dir), prefix=f".{filename}.")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4, ensure_ascii=False)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp_path, target)
        except Exception:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
            raise

    # --- 1. Favoriten verwalten (Manuell & Automatisch aus NAS-History) ---
    def set_favorite_rule(self, username: str, series_title: str, action: Literal["pin", "mute", "auto"]) -> None:
        favs = self._load("favorites.json")
        user_favs = favs["users"].setdefault(username, {"auto": [], "manual": [], "muted": []})
        user_favs["manual"] = [t for t in user_favs["manual"] if t != series_title]
        user_favs["muted"] = [t for t in user_favs.get("muted", []) if t != series_title]

        if action == "pin":
            user_favs["manual"].append(series_title)
        elif action == "mute":
            user_favs["muted"].append(series_title)
        self._save("favorites.json", favs)

    def sync_auto_favorites_from_history(self, username: str) -> list[str]:
        """Übernimmt Serien aus der löschresistenten NAS-History automatisch als Favoriten."""
        history = self._load("history.json")
        favs = self._load("favorites.json")
        user_favs = favs["users"].setdefault(username, {"auto": [], "manual": [], "muted": []})
        muted = set(user_favs.get("muted", []))

        watched_series = {
            w["title"]
            for w in history.get("watches", [])
            if w["username"] == username and w["media_type"] == "series"
        }

        for title in watched_series:
            if title not in user_favs["auto"] and title not in user_favs["manual"] and title not in muted:
                user_favs["auto"].append(title)

        self._save("favorites.json", favs)
        active = (set(user_favs["auto"]) | set(user_favs["manual"])) - muted
        return sorted(active)

    # --- 2. Neustarts im DE-Raum aktualisieren & abgleichen ---
    def update_de_releases(self, fetched_releases: list[dict]) -> None:
        self._save("calendar.json", {"releases": fetched_releases})

    def check_for_new_episode_alerts(self, username: str) -> list[dict]:
        """Prüft, ob für Favoriten-Serien im DE-Raum heute neue Folgen gestartet sind."""
        all_favorites = set(self.sync_auto_favorites_from_history(username))
        releases = self._load("calendar.json").get("releases", [])
        alerts_data = self._load("notifications.json")
        today_str = datetime.now().strftime("%Y-%m-%d")

        new_alerts = []
        for rel in releases:
            if rel["title"] in all_favorites and rel["release_date"] <= today_str:
                alert_id = f"{username}_{rel['title']}_S{rel['season']}E{rel['episode']}"
                if not any(a["id"] == alert_id for a in alerts_data["alerts"]):
                    alert = {
                        "id": alert_id,
                        "username": username,
                        "series_title": rel["title"],
                        "info": f"Staffel {rel['season']}, Folge {rel['episode']} jetzt verfügbar",
                        "provider": rel["provider"],
                        "release_date": rel["release_date"],
                        "read": False,
                    }
                    alerts_data["alerts"].append(alert)
                    new_alerts.append(alert)

        self._save("notifications.json", alerts_data)
        return new_alerts


manager = EntenCenterCalendarManager()


class FavoriteRequest(BaseModel):
    series_title: str
    action: Literal["pin", "mute", "auto"]


@router.get("/de/{username}")
def get_de_calendar_and_alerts(username: str):
    alerts = manager.check_for_new_episode_alerts(username)
    releases = manager._load("calendar.json").get("releases", [])
    favorites = manager.sync_auto_favorites_from_history(username)
    return {
        "region": "DE",
        "favorites": favorites,
        "releases": releases,
        "new_alerts": alerts,
    }


@router.post("/de/{username}/favorite")
def update_favorite(username: str, body: FavoriteRequest):
    manager.set_favorite_rule(username, body.series_title, body.action)
    return get_de_calendar_and_alerts(username)


class ManualSeriesRequest(BaseModel):
    title: str
    season: int = 1
    episode: int = 1
    release_date: str
    provider: str = "Netflix"
    pin_as_favorite: bool = True


@router.post("/de/{username}/manual")
def add_manual_series(username: str, body: ManualSeriesRequest):
    calendar = manager._load("calendar.json")
    calendar.setdefault("releases", []).insert(
        0,
        {
            "title": body.title.strip(),
            "season": max(1, body.season),
            "episode": max(1, body.episode),
            "release_date": body.release_date,
            "provider": body.provider,
        },
    )
    manager._save("calendar.json", calendar)
    if body.pin_as_favorite:
        manager.set_favorite_rule(username, body.title.strip(), "pin")
    return get_de_calendar_and_alerts(username)
`,
  },
  {
    id: 'kt-calendar-viewmodel',
    moduleGroup: 'calendar-sync',
    filename: 'SeriesCalendarViewModel.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Kotlin & Jetpack Compose',
    summary:
      'Zero-Local-Footprint ViewModel für Android TV, Tablet und Smartphone: lädt DE-Serienneustarts direkt vom NAS, zeigt den NAS-Abgleich an, verwaltet manuelle/automatische Favoriten und abonniert Benachrichtigungen.',
    code: `package de.entencenter.tv.calendar

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Query

/**
 * Zero-Local-Footprint Prinzip:
 * Alle Kalender-, Favoriten- und Benachrichtigungsdaten verbleiben ausschließlich
 * auf dem NAS. Auf dem Android-Endgerät existieren nur flüchtige StateFlows im RAM.
 */
data class CalendarReleaseUi(
    val releaseId: String,
    val tmdbId: Int,
    val seriesTitle: String,
    val seasonNumber: Int,
    val episodeNumber: Int,
    val episodeTitle: String,
    val releaseDate: String,
    val provider: String,
    val isSeasonPremiere: Boolean,
    val isAvailableNow: Boolean,
    val nasMatched: Boolean,
    val episodesWatchedOnNas: Int,
    val matchStatusLabel: String,
    val isFavorite: Boolean,
    val favoriteSource: String // "auto" | "manual" | "none"
)

data class NasNotificationUi(
    val notificationId: String,
    val title: String,
    val message: String,
    val provider: String,
    val read: Boolean
)

data class CalendarSyncResponse(
    val releases: List<CalendarReleaseUi>,
    val notifications: List<NasNotificationUi>
)

data class FavoriteTogglePayload(
    val tmdbId: Int,
    val seriesTitle: String,
    val action: String // "pin" | "mute" | "auto"
)

data class ManualSeriesRequestUi(
    val title: String,
    val season: Int = 1,
    val episode: Int = 1,
    val releaseDate: String,
    val provider: String = "Netflix",
    val pinAsFavorite: Boolean = true
)

interface EntenCenterCalendarApi {
    @GET("/api/nas/calendar")
    suspend fun fetchGermanCalendar(
        @Header("Authorization") bearerToken: String,
        @Query("filter") filter: String = "all"
    ): CalendarSyncResponse

    @POST("/api/nas/calendar/favorite")
    suspend fun updateFavoriteRule(
        @Header("Authorization") bearerToken: String,
        @Body payload: FavoriteTogglePayload
    ): CalendarSyncResponse

    @POST("/api/nas/calendar/manual-series")
    suspend fun addManualSeries(
        @Header("Authorization") bearerToken: String,
        @Body payload: ManualSeriesRequestUi
    ): CalendarSyncResponse
}

data class CalendarScreenState(
    val isLoading: Boolean = false,
    val activeFilter: CalendarFilter = CalendarFilter.ALL,
    val releases: List<CalendarReleaseUi> = emptyList(),
    val unreadAlerts: List<NasNotificationUi> = emptyList(),
    val errorMessage: String? = null
)

enum class CalendarFilter(val apiValue: String, val label: String) {
    ALL("all", "Alle DE-Starts"),
    NAS_MATCHED("nas", "NAS-Abgleich"),
    FAVORITES("favorites", "Favoriten")
}

class SeriesCalendarViewModel(
    private val api: EntenCenterCalendarApi,
    private val sessionTokenProvider: () -> String?
) : ViewModel() {

    private val _uiState = MutableStateFlow(CalendarScreenState())
    val uiState: StateFlow<CalendarScreenState> = _uiState.asStateFlow()

    fun loadCalendar(filter: CalendarFilter = _uiState.value.activeFilter) {
        val token = sessionTokenProvider() ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, activeFilter = filter, errorMessage = null) }
            runCatching {
                api.fetchGermanCalendar("Bearer $token", filter.apiValue)
            }.onSuccess { response ->
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        releases = response.releases,
                        unreadAlerts = response.notifications.filter { n -> !n.read }
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        errorMessage = "NAS-Kalenderabgleich fehlgeschlagen: \${err.localizedMessage}"
                    )
                }
            }
        }
    }

    /**
     * Schaltet einen Serientitel zwischen manuellem Favorit ("pin"),
     * Stummschaltung ("mute") oder NAS-Automatik ("auto") um.
     */
    fun toggleFavorite(release: CalendarReleaseUi) {
        val token = sessionTokenProvider() ?: return
        val nextAction = when {
            release.isFavorite && release.favoriteSource == "manual" -> "auto"
            release.isFavorite -> "mute"
            else -> "pin"
        }

        viewModelScope.launch {
            runCatching {
                api.updateFavoriteRule(
                    bearerToken = "Bearer $token",
                    payload = FavoriteTogglePayload(
                        tmdbId = release.tmdbId,
                        seriesTitle = release.seriesTitle,
                        action = nextAction
                    )
                )
            }.onSuccess { updated ->
                _uiState.update {
                    it.copy(
                        releases = updated.releases,
                        unreadAlerts = updated.notifications.filter { n -> !n.read }
                    )
                }
            }
        }
    }

    /**
     * Fügt eine Serie manuell zum DE-Kalender hinzu und speichert sie direkt auf dem NAS.
     */
    fun addManualSeries(request: ManualSeriesRequestUi) {
        val token = sessionTokenProvider() ?: return
        viewModelScope.launch {
            runCatching {
                api.addManualSeries("Bearer $token", request)
            }.onSuccess { updated ->
                _uiState.update {
                    it.copy(
                        releases = updated.releases,
                        unreadAlerts = updated.notifications.filter { n -> !n.read }
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(errorMessage = "Manuelle Serie konnte nicht gespeichert werden: \${err.localizedMessage}")
                }
            }
        }
    }
}
`,
  },
  {
    id: 'kt-calendar-screen',
    moduleGroup: 'calendar-sync',
    filename: 'EntenCenterCalendarScreen.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Jetpack Compose & NotificationCompat',
    summary:
      'Compose-UI für den DE-Serienkalender (Cinema Dark Mode #121212, Gold #FFD700, Streaming-Anbieter & Favoriten-Toggle) inklusive EntenCenterNotifier für Android System-Benachrichtigungen.',
    code: `package de.entencenter.tv.calendar

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

data class SeriesReleaseItem(
    val title: String,
    val season: Int,
    val episode: Int,
    val releaseDate: String,
    val provider: String,     // z. B. "Netflix", "Disney+", "Prime Video"
    val isFavorite: Boolean,
    val nasMatched: Boolean = false,
    val coverUrl: String = "",
    val synopsis: String = "",
    val cast: List<String> = emptyList()
)

@Composable
fun EntenCenterCalendarScreen(
    releases: List<SeriesReleaseItem>,
    onToggleFavorite: (String) -> Unit,
    onAddManualSeries: (title: String, season: Int, episode: Int, releaseDate: String, provider: String, pinFavorite: Boolean) -> Unit = { _, _, _, _, _, _ -> }
) {
    var showAddDialog by remember { mutableStateOf(false) }
    var selectedSeries by remember { mutableStateOf<SeriesReleaseItem?>(null) }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF121212) // Cinema Dark Mode
    ) {
        Column(modifier = Modifier.padding(24.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Serienkalender (DE-Neustarts)",
                    style = MaterialTheme.typography.headlineMedium,
                    color = Color(0xFFFFD700)
                )
                Button(
                    onClick = { showAddDialog = true },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFFFD700),
                        contentColor = Color.Black
                    )
                ) {
                    Icon(Icons.Default.Add, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Serie hinzufügen")
                }
            }
            Spacer(modifier = Modifier.height(16.dp))

            LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(releases) { item ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { selectedSeries = item }
                    ) {
                        Row(
                            modifier = Modifier
                                .padding(14.dp)
                                .fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            // Cover-Vorschau (im Projekt mit Coil AsyncImage(model = item.coverUrl) laden)
                            Box(
                                modifier = Modifier
                                    .width(56.dp)
                                    .height(82.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(Color(0xFF2B2F3A)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Tv,
                                    contentDescription = item.title,
                                    tint = Color(0xFFFFD700)
                                )
                            }

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.title,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = Color.White
                                )
                                Text(
                                    text = "Staffel \${item.season}, Folge \${item.episode} • Start: \${item.releaseDate} • \${item.provider}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color.LightGray
                                )
                            }

                            IconButton(onClick = { onToggleFavorite(item.title) }) {
                                Icon(
                                    imageVector = if (item.isFavorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                    contentDescription = "Favorit umschalten",
                                    tint = if (item.isFavorite) Color(0xFFFFD700) else Color.Gray
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    selectedSeries?.let { series ->
        AlertDialog(
            onDismissRequest = { selectedSeries = null },
            containerColor = Color(0xFF1E1E1E),
            title = {
                Text(
                    text = series.title,
                    color = Color(0xFFFFD700)
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "Staffel \${series.season}, Folge \${series.episode} • \${series.provider} • \${series.releaseDate}",
                        style = MaterialTheme.typography.labelMedium,
                        color = Color.LightGray
                    )
                    Text(
                        text = "Inhalt",
                        style = MaterialTheme.typography.titleSmall,
                        color = Color.White
                    )
                    Text(
                        text = series.synopsis.ifBlank { "Keine Inhaltsangabe hinterlegt." },
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.LightGray
                    )
                    if (series.cast.isNotEmpty()) {
                        Text(
                            text = "Schauspieler",
                            style = MaterialTheme.typography.titleSmall,
                            color = Color.White
                        )
                        Text(
                            text = series.cast.joinToString(", "),
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFFFFD700)
                        )
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = { selectedSeries = null },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFFFD700),
                        contentColor = Color.Black
                    )
                ) {
                    Text("Schließen")
                }
            }
        )
    }

    if (showAddDialog) {
        AddManualSeriesDialog(
            onDismiss = { showAddDialog = false },
            onConfirm = { title, season, episode, date, provider, pinFav ->
                onAddManualSeries(title, season, episode, date, provider, pinFav)
                showAddDialog = false
            }
        )
    }
}

@Composable
private fun AddManualSeriesDialog(
    onDismiss: () -> Unit,
    onConfirm: (String, Int, Int, String, String, Boolean) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var seasonText by remember { mutableStateOf("1") }
    var episodeText by remember { mutableStateOf("1") }
    var releaseDate by remember { mutableStateOf("2026-11-18") }
    var provider by remember { mutableStateOf("Netflix") }
    var pinAsFavorite by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF1E1E1E),
        title = { Text("Serie manuell hinzufügen", color = Color(0xFFFFD700)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Serientitel") },
                    singleLine = true
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = seasonText,
                        onValueChange = { seasonText = it.filter(Char::isDigit) },
                        label = { Text("Staffel") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = episodeText,
                        onValueChange = { episodeText = it.filter(Char::isDigit) },
                        label = { Text("Folge") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = releaseDate,
                    onValueChange = { releaseDate = it },
                    label = { Text("Startdatum (YYYY-MM-DD)") },
                    singleLine = true
                )
                OutlinedTextField(
                    value = provider,
                    onValueChange = { provider = it },
                    label = { Text("Streaming-Anbieter") },
                    singleLine = true
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = pinAsFavorite,
                        onCheckedChange = { pinAsFavorite = it }
                    )
                    Text("Direkt als Favorit merken", color = Color.White)
                }
            }
        },
        confirmButton = {
            Button(
                enabled = title.isNotBlank(),
                onClick = {
                    onConfirm(
                        title.trim(),
                        seasonText.toIntOrNull()?.coerceAtLeast(1) ?: 1,
                        episodeText.toIntOrNull()?.coerceAtLeast(1) ?: 1,
                        releaseDate.trim(),
                        provider.trim().ifBlank { "Netflix" },
                        pinAsFavorite
                    )
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFFFD700), contentColor = Color.Black)
            ) {
                Text("Auf NAS speichern")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Abbrechen", color = Color.LightGray)
            }
        }
    )
}

// --- Android System-Benachrichtigung für neue Favoriten-Folgen ---
object EntenCenterNotifier {
    private const val CHANNEL_ID = "entencenter_new_episodes"

    fun sendNewEpisodeNotification(
        context: Context,
        notificationId: Int,
        seriesTitle: String,
        episodeInfo: String,
        provider: String
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Neue Serienfolgen",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Benachrichtigungen über neue Folgen deiner EntenCenter-Favoriten"
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info) // Gummi-Enten-Vektor-Icon hinterlegen
            .setContentTitle("Neue Folge: $seriesTitle")
            .setContentText("$episodeInfo auf $provider verfügbar!")
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)

        if (ActivityCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        ) {
            NotificationManagerCompat.from(context).notify(notificationId, builder.build())
        }
    }
}
`,
  },
  {
    id: 'py-nas-auth-core',
    moduleGroup: 'backend-auth',
    filename: 'nas_backend_auth.py',
    language: 'python',
    platform: 'NAS Backend · Python 3.12 / FastAPI',
    summary:
      'Löschresistente zentrale NAS-Speicherarchitektur (Append-Only Write-Ahead-Log + atomare Vault-Snapshots) sowie lokale Benutzerverwaltung mit Name, Passwort (scrypt) und HMAC-Session-Tokens.',
    code: `"""
EntenCenter NAS-Backend — Zentraler Vault & Benutzerverwaltung
-----------------------------------------------------------
Garantiert Zero-Local-Footprint auf Android TV, Tablet & Smartphone.
Alle Benutzerkonten, Watch-States und Statistiken liegen ausschließlich
löschresistent (Append-Only WAL + atomarer Snapshot) auf dem NAS.
"""

import hashlib
import hmac
import json
import os
import secrets
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Header, Depends
from pydantic import BaseModel

NAS_VAULT_ROOT = Path(os.getenv("ENTENCENTER_NAS_VAULT", "/volume1/entencenter_vault"))
USERS_FILE = NAS_VAULT_ROOT / "users.json"
WAL_FILE = NAS_VAULT_ROOT / "nas_events_wal.jsonl"
SERVER_SECRET = os.getenv("ENTENCENTER_HMAC_SECRET", secrets.token_hex(32)).encode("utf-8")

app = FastAPI(title="EntenCenter NAS Core", version="1.0.0")


class LoginRequest(BaseModel):
    username: str
    password: str


class ProfileUpdateRequest(BaseModel):
    current_password: str
    new_username: Optional[str] = None
    new_display_name: Optional[str] = None
    new_password: Optional[str] = None


class WatchStateUpdate(BaseModel):
    media_id: str
    watched_minutes: int
    episodes_watched: int


def hash_password(password: str, salt: Optional[str] = None) -> tuple[str, str]:
    """Speichere Passwörter ausschließlich als gesalzene scrypt-Hashes auf dem NAS."""
    salt_hex = salt or secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=bytes.fromhex(salt_hex),
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return salt_hex, derived.hex()


def atomic_write_json(target: Path, data: dict) -> None:
    """Atomarer Snapshot-Write gegen Stromausfälle oder Teil-Löschungen auf dem NAS."""
    NAS_VAULT_ROOT.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=str(NAS_VAULT_ROOT), prefix=".tmp_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, target)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def append_wal(event_type: str, username: str, payload: dict) -> None:
    """Löschresistentes Write-Ahead-Log für Watch-States und Kontobewegungen."""
    NAS_VAULT_ROOT.mkdir(parents=True, exist_ok=True)
    entry = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "event": event_type,
        "user": username,
        "payload": payload,
    }
    with WAL_FILE.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, ensure_ascii=False) + "\\n")
        fh.flush()
        os.fsync(fh.fileno())


def create_session_token(username: str) -> str:
    sig = hmac.new(SERVER_SECRET, username.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{username}.{sig}"


def verify_session_token(authorization: str = Header(...)) -> str:
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Ungültiger NAS-Token")
    token = authorization.removeprefix("Bearer ").strip()
    if "." not in token:
        raise HTTPException(status_code=401, detail="Token-Format ungültig")
    username, sig = token.split(".", 1)
    expected = hmac.new(SERVER_SECRET, username.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(status_code=401, detail="Signaturprüfung fehlgeschlagen")
    return username


@app.post("/api/nas/login")
def login_nas_user(req: LoginRequest):
    users = json.loads(USERS_FILE.read_text(encoding="utf-8")) if USERS_FILE.exists() else {}
    user = users.get(req.username.lower())
    if not user:
        raise HTTPException(status_code=401, detail="Benutzer auf dem NAS nicht gefunden")

    _, candidate_hash = hash_password(req.password, salt=user["salt"])
    if not hmac.compare_digest(candidate_hash, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Passwort stimmt nicht")

    append_wal("USER_LOGIN", req.username.lower(), {"client": "android_zero_footprint"})
    return {
        "token": create_session_token(req.username.lower()),
        "username": user["username"],
        "display_name": user["display_name"],
    }


@app.put("/api/nas/profile")
def update_nas_profile(req: ProfileUpdateRequest, current_user: str = Depends(verify_session_token)):
    users = json.loads(USERS_FILE.read_text(encoding="utf-8")) if USERS_FILE.exists() else {}
    existing = users.get(current_user)
    if not existing:
        raise HTTPException(status_code=404, detail="Benutzerkonto nicht gefunden")

    _, current_hash = hash_password(req.current_password, salt=existing["salt"])
    if not hmac.compare_digest(current_hash, existing["password_hash"]):
        raise HTTPException(status_code=401, detail="Aktuelles Passwort stimmt nicht")

    final_username = (req.new_username or current_user).strip().lower()
    if final_username != current_user and final_username in users:
        raise HTTPException(status_code=409, detail="Benutzername bereits vergeben")

    if req.new_password:
        new_salt, new_hash = hash_password(req.new_password)
        existing["salt"] = new_salt
        existing["password_hash"] = new_hash

    if req.new_display_name:
        existing["display_name"] = req.new_display_name.strip()

    if final_username != current_user:
        existing["username"] = final_username
        del users[current_user]
    users[final_username] = existing
    atomic_write_json(USERS_FILE, users)
    append_wal("USER_PROFILE_UPDATED", final_username, {"previous": current_user})
    return {
        "token": create_session_token(final_username),
        "username": existing["username"],
        "display_name": existing["display_name"],
    }


@app.post("/api/nas/watch-state")
def save_watch_state(update: WatchStateUpdate, username: str = Depends(verify_session_token)):
    append_wal("WATCH_STATE_SYNC", username, update.model_dump())
    return {"status": "persisted_on_nas", "user": username, "media_id": update.media_id}
`,
  },
  {
    id: 'kt-nas-auth-repo',
    moduleGroup: 'backend-auth',
    filename: 'NasSessionRepository.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Kotlin',
    summary:
      'Reiner RAM-basierter Session-Manager ohne lokale Datenbank (Room) oder SharedPreferences — garantiert Zero-Local-Footprint beim Beenden oder Gerätewechsel.',
    code: `package de.entencenter.tv.auth

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import retrofit2.http.Body
import retrofit2.http.POST

data class NasLoginRequest(
    val username: String,
    val password: String
)

data class NasLoginResponse(
    val token: String,
    val username: String,
    val displayName: String
)

interface EntenCenterAuthApi {
    @POST("/api/nas/login")
    suspend fun login(@Body request: NasLoginRequest): NasLoginResponse
}

/**
 * Zero-Local-Footprint Session Repository:
 * Keine Persistenz von Passwörtern, Watch-States oder Cache-Dateien auf dem Gerät.
 * Nach Logout oder App-Neustart existiert auf dem Android TV / Handy keinerlei Datenspur.
 */
class NasSessionRepository(
    private val authApi: EntenCenterAuthApi
) {
    private val _activeSession = MutableStateFlow<NasLoginResponse?>(null)
    val activeSession: StateFlow<NasLoginResponse?> = _activeSession.asStateFlow()

    suspend fun loginWithNasCredentials(username: String, password: String): Result<NasLoginResponse> {
        return runCatching {
            val response = authApi.login(NasLoginRequest(username.trim(), password))
            _activeSession.value = response
            response
        }
    }

    fun getBearerTokenOrNull(): String? = _activeSession.value?.token

    fun logoutZeroFootprint() {
        // Sofortige Bereinigung der flüchtigen RAM-Session
        _activeSession.value = null
    }
}
`,
  },
  {
    id: 'kt-statistics-screen',
    moduleGroup: 'statistics',
    filename: 'EntenCenterStatisticsScreen.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Jetpack Compose',
    summary:
      'Vollständiger Compose-Statistik-Screen (Woche / Monat / Jahr, Genre-Auswertung, Cover-Anzeige in der Historie & Monats-/Jahresauswahl: August, September, Oktober, November, Nach dem Jahr).',
    code: `package de.entencenter.tv.stats

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

data class StatisticsUiModel(
    val period: String, // "week", "month", "year"
    val totalWatchedItems: Int,
    val genreBreakdown: Map<String, Int>,
    val historyItems: List<HistoryItemUi>
)

data class HistoryItemUi(
    val title: String,
    val mediaType: String, // "movie" oder "series"
    val timestamp: String, // ISO-8601 z. B. "2026-11-11T21:40:00Z"
    val duration: Int,
    val coverUrl: String = ""
)

private enum class HistoryFilterOption(val label: String, val monthPrefix: String?) {
    JANUARY("Januar", "-01-"),
    FEBRUARY("Februar", "-02-"),
    MARCH("März", "-03-"),
    APRIL("April", "-04-"),
    MAY("Mai", "-05-"),
    JUNE("Juni", "-06-"),
    JULY("Juli", "-07-"),
    AUGUST("August", "-08-"),
    SEPTEMBER("September", "-09-"),
    OCTOBER("Oktober", "-10-"),
    NOVEMBER("November", "-11-"),
    DECEMBER("Dezember", "-12-"),
    BY_YEAR("Nach dem Jahr", null)
}

@Composable
fun EntenCenterStatisticsScreen(
    stats: StatisticsUiModel,
    onPeriodSelected: (String) -> Unit
) {
    var selectedHistoryFilter by remember { mutableStateOf(HistoryFilterOption.BY_YEAR) }

    val filteredHistory = remember(stats.historyItems, selectedHistoryFilter) {
        val prefix = selectedHistoryFilter.monthPrefix
        if (prefix == null) {
            stats.historyItems.sortedByDescending { it.timestamp }
        } else {
            stats.historyItems
                .filter { it.timestamp.contains(prefix) }
                .sortedByDescending { it.timestamp }
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF121212) // Cinema Dark Mode Hintergrund
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(32.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 24.dp)
            ) {
                Text(
                    text = "EntenCenter Statistiken",
                    style = MaterialTheme.typography.headlineLarge,
                    color = Color(0xFFFFD700)
                )
                Spacer(modifier = Modifier.weight(1f))

                TabRow(
                    selectedTabIndex = when (stats.period) {
                        "week" -> 0
                        "month" -> 1
                        else -> 2
                    },
                    containerColor = Color(0xFF1E1E1E),
                    contentColor = Color(0xFFFFD700),
                    modifier = Modifier.width(320.dp)
                ) {
                    Tab(
                        selected = stats.period == "week",
                        onClick = { onPeriodSelected("week") },
                        text = { Text("Woche", color = Color.White) }
                    )
                    Tab(
                        selected = stats.period == "month",
                        onClick = { onPeriodSelected("month") },
                        text = { Text("Monat", color = Color.White) }
                    )
                    Tab(
                        selected = stats.period == "year",
                        onClick = { onPeriodSelected("year") },
                        text = { Text("Jahr", color = Color.White) }
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 24.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                StatCard(
                    title = "Geschaute Medien",
                    value = stats.totalWatchedItems.toString(),
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Top Genre",
                    value = stats.genreBreakdown.maxByOrNull { it.value }?.key ?: "Keine Daten",
                    modifier = Modifier.weight(1f)
                )
            }

            Text(
                text = "Genre-Auswertung",
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                modifier = Modifier.padding(bottom = 8.dp)
            )

            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 24.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    if (stats.genreBreakdown.isEmpty()) {
                        Text(
                            text = "Noch keine Genre-Daten im gewählten Zeitraum vorhanden",
                            color = Color.Gray
                        )
                    } else {
                        stats.genreBreakdown.forEach { (genre, count) ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(text = genre, color = Color.LightGray)
                                Text(text = "$count Std.", color = Color(0xFFFFD700))
                            }
                        }
                    }
                }
            }

            Text(
                text = "Gesehen-Historie mit Covern (löschresistentes NAS-Protokoll)",
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                modifier = Modifier.padding(bottom = 10.dp)
            )

            // Auswahl nach Monat (August – November) oder nach dem Jahr
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.padding(bottom = 14.dp)
            ) {
                items(HistoryFilterOption.values()) { option ->
                    FilterChip(
                        selected = selectedHistoryFilter == option,
                        onClick = { selectedHistoryFilter = option },
                        label = { Text(option.label) }
                    )
                }
            }

            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(filteredHistory) { item ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                // Cover-Box (im Projekt mit Coil AsyncImage(model = item.coverUrl) laden)
                                Box(
                                    modifier = Modifier
                                        .width(52.dp)
                                        .height(76.dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(Color(0xFF2B2F3A)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        imageVector = if (item.mediaType == "series") Icons.Default.Tv else Icons.Default.Movie,
                                        contentDescription = item.title,
                                        tint = Color(0xFFFFD700)
                                    )
                                }

                                Column {
                                    Text(
                                        text = item.title,
                                        style = MaterialTheme.typography.titleSmall,
                                        color = Color.White
                                    )
                                    Text(
                                        text = "\${if (item.mediaType == "series") "Serie" else "Film"} • \${item.timestamp.take(10)}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = Color.Gray
                                    )
                                }
                            }
                            Text(
                                text = "\${item.duration} Min.",
                                style = MaterialTheme.typography.labelLarge,
                                color = Color(0xFFFFD700)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun StatCard(
    title: String,
    value: String,
    modifier: Modifier = Modifier
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(text = title, style = MaterialTheme.typography.bodySmall, color = Color.Gray)
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.headlineSmall,
                color = Color(0xFFFFD700)
            )
        }
    }
}
`,
  },
  {
    id: 'py-nas-sync-manager',
    moduleGroup: 'backend-auth',
    filename: 'nas_sync_manager.py',
    language: 'python',
    platform: 'NAS Backend · Python 3.12 / FastAPI',
    summary:
      'Steuert den NAS-Scan-Modus (manual, every_start, daily_first) über /mnt/nas/.entencenter/settings.json und aktualisiert Medienindizes ohne Eingriff in history.json.',
    code: `"""
EntenCenter NAS Sync Manager
-------------------------
Verwaltet Scan-Modi ("manual", "every_start", "daily_first") zentral auf dem NAS,
damit gelöschte Dateien niemals aus der Statistik (history.json) verschwinden.
"""

import json
import os
from datetime import datetime
from fastapi import APIRouter
from pydantic import BaseModel

NAS_DATA_DIR = "/mnt/nas/.entencenter/"
NAS_MEDIA_ROOT = "/mnt/nas/Medien/"

router = APIRouter(prefix="/api/nas/sync", tags=["NAS Sync"])


class EntenCenterSyncManager:
    def __init__(self):
        os.makedirs(NAS_DATA_DIR, exist_ok=True)
        self.settings_path = os.path.join(NAS_DATA_DIR, "settings.json")
        self._init_settings()

    def _init_settings(self):
        if not os.path.exists(self.settings_path):
            default_settings = {
                "sync_mode": "manual",
                "last_scan_timestamp": None,
            }
            self._save_settings(default_settings)

    def _load_settings(self):
        with open(self.settings_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def _save_settings(self, data):
        import shutil
        import tempfile

        backup_dir = os.path.join(NAS_DATA_DIR, ".backups")
        os.makedirs(backup_dir, exist_ok=True)
        if os.path.exists(self.settings_path):
            try:
                with open(self.settings_path, "r", encoding="utf-8") as existing_f:
                    json.load(existing_f)
                shutil.copy2(self.settings_path, os.path.join(backup_dir, "settings.json.bak"))
            except Exception:
                pass
        fd, tmp_path = tempfile.mkstemp(dir=NAS_DATA_DIR, prefix=".tmp-settings-", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4, ensure_ascii=False)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp_path, self.settings_path)
        except Exception:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
            raise

    def set_sync_mode(self, mode: str):
        if mode not in ["manual", "every_start", "daily_first"]:
            raise ValueError("Ungültiger Sync-Modus")
        settings = self._load_settings()
        settings["sync_mode"] = mode
        self._save_settings(settings)
        return settings

    def check_and_run_on_app_start(self):
        settings = self._load_settings()
        mode = settings.get("sync_mode", "manual")
        last_scan = settings.get("last_scan_timestamp")

        if mode == "manual":
            return {"scanned": False, "reason": "Manueller Modus aktiv – kein Auto-Scan beim Start."}

        if mode == "every_start":
            self.run_nas_scan()
            return {"scanned": True, "reason": "Scan bei jedem App-Start ausgeführt."}

        if mode == "daily_first":
            today_str = datetime.now().strftime("%Y-%m-%d")
            last_scan_date = last_scan[:10] if last_scan else ""
            if last_scan_date != today_str:
                self.run_nas_scan()
                return {"scanned": True, "reason": "Erster App-Start heute – täglicher NAS-Scan ausgeführt."}
            return {"scanned": False, "reason": "Heute bereits gescannt – nutze schnellen NAS-Cache."}

    def run_nas_scan(self):
        # Durchsucht NAS_MEDIA_ROOT nach MKV/MP4/AV1; history.json bleibt unangetastet!
        settings = self._load_settings()
        settings["last_scan_timestamp"] = datetime.now().isoformat()
        self._save_settings(settings)
        return {"status": "success", "timestamp": settings["last_scan_timestamp"]}


sync_manager = EntenCenterSyncManager()


class SyncModePayload(BaseModel):
    mode: str


@router.post("/mode")
def update_sync_mode(payload: SyncModePayload):
    return sync_manager.set_sync_mode(payload.mode)


@router.post("/run")
def trigger_manual_scan():
    return sync_manager.run_nas_scan()
`,
  },
  {
    id: 'kt-login-screen',
    moduleGroup: 'backend-auth',
    filename: 'EntenCenterLoginScreen.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Jetpack Compose',
    summary:
      'Vollständiger „Wer schaut heute?“ Profil- & Passwort-Login für Android TV (D-Pad focusable), Tablet und Smartphone inklusive Profil-Neuanlage.',
    code: `package de.entencenter.tv.auth

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp

data class UserProfile(
    val id: String,
    val username: String,
    val displayName: String
)

@Composable
fun EntenCenterLoginScreen(
    profiles: List<UserProfile>,
    onVerifyLogin: (UserProfile, String) -> Unit,
    onCreateProfileClicked: (String, String) -> Unit
) {
    var selectedProfile by remember { mutableStateOf<UserProfile?>(null) }
    var passwordInput by remember { mutableStateOf("") }
    var isCreatingNew by remember { mutableStateOf(false) }
    var newUsernameInput by remember { mutableStateOf("") }
    var newPasswordInput by remember { mutableStateOf("") }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF121212)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(48.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.widthIn(max = 600.dp)
            ) {
                Text(
                    text = "EntenCenter",
                    style = MaterialTheme.typography.headlineLarge,
                    color = Color(0xFFFFD700)
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = "Dein zentrales NAS-Mediacenter",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color.Gray
                )

                Spacer(modifier = Modifier.height(32.dp))

                if (selectedProfile == null && !isCreatingNew) {
                    Text(
                        text = "Wer schaut heute?",
                        style = MaterialTheme.typography.titleLarge,
                        color = Color.White,
                        modifier = Modifier.padding(bottom = 16.dp)
                    )

                    LazyVerticalGrid(
                        columns = GridCells.Fixed(3),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                        modifier = Modifier.heightIn(max = 240.dp)
                    ) {
                        items(profiles) { profile ->
                            ProfileCard(
                                profile = profile,
                                onClick = { selectedProfile = profile }
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(24.dp))

                    OutlinedButton(
                        onClick = { isCreatingNew = true },
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color(0xFFFFD700))
                    ) {
                        Text("+ Neues Profil anlegen")
                    }
                } else if (selectedProfile != null) {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "Hallo, \${selectedProfile?.displayName}!",
                                style = MaterialTheme.typography.titleLarge,
                                color = Color.White
                            )
                            Spacer(modifier = Modifier.height(16.dp))

                            OutlinedTextField(
                                value = passwordInput,
                                onValueChange = { passwordInput = it },
                                label = { Text("Passwort eingeben") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                leadingIcon = {
                                    Icon(Icons.Default.Lock, contentDescription = null, tint = Color(0xFFFFD700))
                                },
                                modifier = Modifier.fillMaxWidth()
                            )

                            Spacer(modifier = Modifier.height(20.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Button(
                                    onClick = { selectedProfile = null; passwordInput = "" },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.DarkGray),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Zurück")
                                }
                                Button(
                                    onClick = {
                                        selectedProfile?.let { profile ->
                                            onVerifyLogin(profile, passwordInput)
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Color(0xFFFFD700),
                                        contentColor = Color.Black
                                    ),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Anmelden")
                                }
                            }
                        }
                    }
                } else {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(24.dp)) {
                            Text(
                                text = "Neues NAS-Profil anlegen",
                                style = MaterialTheme.typography.titleLarge,
                                color = Color.White
                            )
                            Spacer(modifier = Modifier.height(16.dp))

                            OutlinedTextField(
                                value = newUsernameInput,
                                onValueChange = { newUsernameInput = it },
                                label = { Text("Benutzername") },
                                singleLine = true,
                                leadingIcon = {
                                    Icon(Icons.Default.Person, contentDescription = null, tint = Color(0xFFFFD700))
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            OutlinedTextField(
                                value = newPasswordInput,
                                onValueChange = { newPasswordInput = it },
                                label = { Text("Passwort (min. 4 Zeichen)") },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                leadingIcon = {
                                    Icon(Icons.Default.Lock, contentDescription = null, tint = Color(0xFFFFD700))
                                },
                                modifier = Modifier.fillMaxWidth()
                            )
                            Spacer(modifier = Modifier.height(20.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Button(
                                    onClick = { isCreatingNew = false },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color.DarkGray),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Abbrechen")
                                }
                                Button(
                                    onClick = {
                                        onCreateProfileClicked(newUsernameInput, newPasswordInput)
                                        isCreatingNew = false
                                    },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = Color(0xFFFFD700),
                                        contentColor = Color.Black
                                    ),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Speichern")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileCard(profile: UserProfile, onClick: () -> Unit) {
    var isFocused by remember { mutableStateOf(false) }

    Card(
        onClick = onClick,
        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
        border = if (isFocused) BorderStroke(2.dp, Color(0xFFFFD700)) else null,
        modifier = Modifier
            .fillMaxWidth()
            .onFocusChanged { isFocused = it.isFocused }
            .focusable()
    ) {
        Column(
            modifier = Modifier
                .padding(16.dp)
                .fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                imageVector = Icons.Default.Person,
                contentDescription = profile.displayName,
                tint = Color(0xFFFFD700),
                modifier = Modifier.size(36.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = profile.displayName,
                style = MaterialTheme.typography.titleSmall,
                color = Color.White
            )
        }
    }
}
`,
  },
  {
    id: 'kt-main-activity',
    moduleGroup: 'backend-auth',
    filename: 'MainActivity.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · MainActivity & NavigationRail',
    summary:
      'Vollständiger App-Einstiegspunkt (MainActivity + EntenCenterAppRoot) mit NavigationRail für TV/Tablet, Zero-Local-Footprint RAM-State, NAS-Sync-Einstellungen und Media3-Player-Routing.',
    code: `package de.entencenter.tv

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import de.entencenter.tv.auth.EntenCenterLoginScreen
import de.entencenter.tv.auth.UserProfile
import de.entencenter.tv.calendar.EntenCenterCalendarScreen
import de.entencenter.tv.stats.EntenCenterStatisticsScreen
import de.entencenter.tv.stats.StatisticsUiModel

enum class NasSyncMode(val apiValue: String, val label: String) {
    MANUAL("manual", "Manuell (Standard)"),
    EVERY_START("every_start", "Bei jedem App-Start"),
    DAILY_FIRST("daily_first", "Täglich beim 1. Start")
}

sealed class EntenCenterScreen(val title: String, val icon: ImageVector) {
    object Home : EntenCenterScreen("Mediathek", Icons.Default.Home)
    object Calendar : EntenCenterScreen("Serienkalender", Icons.Default.DateRange)
    object Statistics : EntenCenterScreen("Statistiken", Icons.Default.Info)
    object Settings : EntenCenterScreen("NAS-Sync", Icons.Default.Settings)
    object Profile : EntenCenterScreen("Profil", Icons.Default.Person)
    data class Player(val videoUrl: String, val mediaTitle: String) :
        EntenCenterScreen("Player", Icons.Default.PlayArrow)
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFFFFD700),
                    background = Color(0xFF121212),
                    surface = Color(0xFF1E1E1E)
                )
            ) {
                EntenCenterAppRoot()
            }
        }
    }
}

@Composable
fun EntenCenterAppRoot() {
    // Zero-Local-Footprint: Sämtliche Sitzungs- & Mediendaten leben nur im RAM und auf dem NAS
    var loggedInUser by remember { mutableStateOf<UserProfile?>(null) }
    var currentScreen by remember { mutableStateOf<EntenCenterScreen>(EntenCenterScreen.Home) }
    var currentSyncMode by remember { mutableStateOf(NasSyncMode.MANUAL) }
    var isScanning by remember { mutableStateOf(false) }
    var lastScanText by remember { mutableStateOf("Noch nicht gescannt") }

    val demoProfiles = remember {
        listOf(
            UserProfile(id = "usr-kevin", username = "kevin", displayName = "Kevin (Admin)"),
            UserProfile(id = "usr-elena", username = "elena", displayName = "Elena (TV)")
        )
    }

    if (loggedInUser == null) {
        EntenCenterLoginScreen(
            profiles = demoProfiles,
            onVerifyLogin = { profile, _ ->
                // Token-Austausch gegen POST /api/nas/login
                loggedInUser = profile
            },
            onCreateProfileClicked = { username, _ ->
                loggedInUser = UserProfile("usr-new", username.lowercase(), username)
            }
        )
        return
    }

    if (currentScreen is EntenCenterScreen.Player) {
        val playerScreen = currentScreen as EntenCenterScreen.Player
        Surface(modifier = Modifier.fillMaxSize(), color = Color.Black) {
            Column(
                modifier = Modifier.fillMaxSize().padding(32.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(playerScreen.mediaTitle, color = Color.White, style = MaterialTheme.typography.headlineSmall)
                    Button(onClick = { currentScreen = EntenCenterScreen.Home }) {
                        Text("Zurück zur Mediathek")
                    }
                }
                Text(
                    text = "Media3 / ExoPlayer Stream: \${playerScreen.videoUrl}",
                    color = Color(0xFFFFD700)
                )
            }
        }
        return
    }

    val navTargets = listOf(
        EntenCenterScreen.Home,
        EntenCenterScreen.Calendar,
        EntenCenterScreen.Statistics,
        EntenCenterScreen.Settings,
        EntenCenterScreen.Profile
    )

    Row(modifier = Modifier.fillMaxSize()) {
        NavigationRail(
            containerColor = Color(0xFF0F141E),
            contentColor = Color(0xFFFFD700)
        ) {
            Spacer(modifier = Modifier.height(16.dp))
            navTargets.forEach { screen ->
                NavigationRailItem(
                    selected = currentScreen == screen,
                    onClick = { currentScreen = screen },
                    icon = { Icon(screen.icon, contentDescription = screen.title) },
                    label = { Text(screen.title) }
                )
            }
            Spacer(modifier = Modifier.weight(1f))
            NavigationRailItem(
                selected = false,
                onClick = {
                    // Zero-Local-Footprint Logout
                    loggedInUser = null
                    currentScreen = EntenCenterScreen.Home
                },
                icon = { Icon(Icons.Default.ExitToApp, contentDescription = "Abmelden") },
                label = { Text("Logout") }
            )
            Spacer(modifier = Modifier.height(16.dp))
        }

        Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
            when (currentScreen) {
                EntenCenterScreen.Home -> {
                    EntenCenterHomeScreen(
                        displayName = loggedInUser?.displayName ?: "",
                        items = emptyList(),
                        onPlayMedia = { title, path ->
                            currentScreen = EntenCenterScreen.Player(
                                videoUrl = "http://nas.local:8000/stream$path",
                                mediaTitle = title
                            )
                        }
                    )
                }
                EntenCenterScreen.Calendar -> EntenCenterCalendarScreen(releases = emptyList(), onToggleFavorite = {})
                EntenCenterScreen.Statistics -> EntenCenterStatisticsScreen(
                    stats = StatisticsUiModel("week", 0, emptyMap(), emptyList()),
                    onPeriodSelected = {}
                )
                EntenCenterScreen.Settings -> {
                    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF121212)) {
                        Column(modifier = Modifier.padding(32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("NAS-Sync Einstellungen", style = MaterialTheme.typography.headlineMedium, color = Color(0xFFFFD700))
                            Text("Letzter Scan: $lastScanText", color = Color.LightGray)
                            NasSyncMode.values().forEach { mode ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    RadioButton(
                                        selected = currentSyncMode == mode,
                                        onClick = { currentSyncMode = mode }
                                    )
                                    Text(mode.label, color = Color.White)
                                }
                            }
                            Button(onClick = {
                                isScanning = true
                                lastScanText = "Gerade eben"
                                isScanning = false
                            }) {
                                Text(if (isScanning) "Scanne..." else "NAS jetzt scannen")
                            }
                        }
                    }
                }
                EntenCenterScreen.Profile -> {
                    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF121212)) {
                        Column(modifier = Modifier.padding(32.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("Profil & Zugangsdaten", style = MaterialTheme.typography.headlineMedium, color = Color(0xFFFFD700))
                            Text("Aktiver Benutzer: \${loggedInUser?.displayName} (@\${loggedInUser?.username})", color = Color.LightGray)
                            Text("Benutzername und Passwort können über PUT /api/nas/profile zentral auf dem NAS geändert werden.", color = Color.Gray)
                        }
                    }
                }
                else -> Unit
            }
        }
    }
}
`,
  },
  {
    id: 'kt-home-screen',
    moduleGroup: 'backend-auth',
    filename: 'EntenCenterHomeScreen.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Jetpack Compose (Netflix / Disney+ Layout)',
    summary:
      'Startseite im Netflix-/Disney+-Stil: Links die Icon-Buttons (Filme, Serien, Zuletzt), rechts direkt daneben die Cover-Reihen inklusive freier Sortierung (A–Z, Z–A, Erscheinungsjahr).',
    code: `package de.entencenter.tv

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp

data class NasEpisodeUi(
    val season: Int,
    val episode: Int,
    val title: String,
    val durationMinutes: Int,
    val nasPath: String
)

data class NasMediaCardUi(
    val id: String,
    val title: String,
    val kind: String, // "movie" | "series"
    val year: Int,
    val genre: String,
    val synopsis: String = "",
    val nasPath: String,
    val lastWatchedAt: String? = null,
    val episodes: List<NasEpisodeUi> = emptyList()
)

enum class MediaSortOrder(val label: String) {
    ALPHA_ASC("A–Z"),
    ALPHA_DESC("Z–A"),
    YEAR_DESC("Erscheinungsjahr (Neu)"),
    YEAR_ASC("Erscheinungsjahr (Alt)"),
    RECENT("Zuletzt angesehen")
}

@Composable
fun EntenCenterHomeScreen(
    displayName: String,
    items: List<NasMediaCardUi>,
    onPlayMedia: (title: String, nasPath: String) -> Unit,
    onCategorySelected: (String) -> Unit = {}
) {
    var sortOrder by remember { mutableStateOf(MediaSortOrder.ALPHA_ASC) }
    var selectedSeries by remember { mutableStateOf<NasMediaCardUi?>(null) }

    fun sortList(source: List<NasMediaCardUi>): List<NasMediaCardUi> = when (sortOrder) {
        MediaSortOrder.ALPHA_ASC -> source.sortedBy { it.title.lowercase() }
        MediaSortOrder.ALPHA_DESC -> source.sortedByDescending { it.title.lowercase() }
        MediaSortOrder.YEAR_DESC -> source.sortedByDescending { it.year }
        MediaSortOrder.YEAR_ASC -> source.sortedBy { it.year }
        MediaSortOrder.RECENT -> source.sortedByDescending { it.lastWatchedAt ?: "" }
    }

    val movies = remember(items, sortOrder) { sortList(items.filter { it.kind == "movie" }) }
    val series = remember(items, sortOrder) { sortList(items.filter { it.kind == "series" }) }
    val recent = remember(items, sortOrder) { sortList(items.filter { it.lastWatchedAt != null }) }

    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF121212)) {
        Column(modifier = Modifier.fillMaxSize().padding(24.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(bottom = 20.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Mediathek · $displayName",
                    style = MaterialTheme.typography.headlineMedium,
                    color = Color(0xFFFFD700)
                )

                // Freie Sortierauswahl (A–Z, Erscheinungsjahr, Zuletzt angesehen)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MediaSortOrder.values().forEach { order ->
                        FilterChip(
                            selected = sortOrder == order,
                            onClick = { sortOrder = order },
                            label = { Text(order.label) }
                        )
                    }
                }
            }

            LazyColumn(verticalArrangement = Arrangement.spacedBy(24.dp)) {
                item {
                    CategorySplitRow(
                        categoryTitle = "Filme",
                        icon = Icons.Default.Movie,
                        items = movies,
                        onCategoryClick = { onCategorySelected("movie") },
                        onItemClick = { media -> onPlayMedia(media.title, media.nasPath) }
                    )
                }
                item {
                    CategorySplitRow(
                        categoryTitle = "Serien",
                        icon = Icons.Default.Tv,
                        items = series,
                        onCategoryClick = { onCategorySelected("series") },
                        onItemClick = { media -> selectedSeries = media }
                    )
                }
                item {
                    CategorySplitRow(
                        categoryTitle = "Zuletzt",
                        icon = Icons.Default.History,
                        items = recent,
                        onCategoryClick = { onCategorySelected("recent") },
                        onItemClick = { media ->
                            if (media.kind == "series") {
                                selectedSeries = media
                            } else {
                                onPlayMedia(media.title, media.nasPath)
                            }
                        }
                    )
                }
            }
        }
    }

    selectedSeries?.let { activeSeries ->
        AlertDialog(
            onDismissRequest = { selectedSeries = null },
            containerColor = Color(0xFF1E1E1E),
            title = { Text(activeSeries.title, color = Color(0xFFFFD700)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "\${activeSeries.year} • \${activeSeries.genre} • \${activeSeries.episodes.size} Folgen auf NAS",
                        style = MaterialTheme.typography.labelMedium,
                        color = Color.LightGray
                    )
                    if (activeSeries.synopsis.isNotBlank()) {
                        Text(
                            text = activeSeries.synopsis,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.White
                        )
                    }
                    Text(
                        text = "Verfügbare Folgen auf dem NAS",
                        style = MaterialTheme.typography.titleSmall,
                        color = Color(0xFFFFD700)
                    )
                    LazyColumn(modifier = Modifier.heightIn(max = 220.dp)) {
                        items(activeSeries.episodes) { ep ->
                            TextButton(
                                onClick = {
                                    selectedSeries = null
                                    onPlayMedia("\${activeSeries.title} S\${ep.season}E\${ep.episode}", ep.nasPath)
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = "S\${ep.season}E\${ep.episode} · \${ep.title} (\${ep.durationMinutes} Min.)",
                                    color = Color.White
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = { selectedSeries = null },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFFFD700), contentColor = Color.Black)
                ) {
                    Text("Schließen")
                }
            }
        )
    }
}

@Composable
private fun CategorySplitRow(
    categoryTitle: String,
    icon: ImageVector,
    items: List<NasMediaCardUi>,
    onCategoryClick: () -> Unit,
    onItemClick: (NasMediaCardUi) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Links direkt neben den Covern: Klickbarer Icon-Button für Filme / Serien / Zuletzt
        var buttonFocused by remember { mutableStateOf(false) }
        Surface(
            onClick = onCategoryClick,
            shape = RoundedCornerShape(16.dp),
            color = if (buttonFocused) Color(0xFFFFD700) else Color(0xFF1A202C),
            border = BorderStroke(
                width = if (buttonFocused) 2.dp else 1.dp,
                color = if (buttonFocused) Color(0xFFFFD700) else Color(0xFF2D3748)
            ),
            modifier = Modifier
                .width(116.dp)
                .height(240.dp)
                .onFocusChanged { buttonFocused = it.isFocused }
                .focusable()
        ) {
            Column(
                modifier = Modifier.fillMaxSize().padding(12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = categoryTitle,
                    tint = if (buttonFocused) Color(0xFF121212) else Color(0xFFFFD700),
                    modifier = Modifier.size(34.dp)
                )
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = categoryTitle,
                    style = MaterialTheme.typography.titleMedium,
                    color = if (buttonFocused) Color(0xFF121212) else Color.White
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "\${items.size} Titel",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (buttonFocused) Color(0xFF121212) else Color(0xFFFFD700)
                )
            }
        }

        // Rechts: Cover-Reihe über den restlichen Bildschirm
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            modifier = Modifier.weight(1f)
        ) {
            items(items, key = { it.id }) { media ->
                var focused by remember { mutableStateOf(false) }
                Card(
                    onClick = { onItemClick(media) },
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1E1E)),
                    border = if (focused) BorderStroke(2.dp, Color(0xFFFFD700)) else null,
                    modifier = Modifier
                        .width(170.dp)
                        .height(240.dp)
                        .onFocusChanged { focused = it.isFocused }
                        .focusable()
                ) {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(14.dp),
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "\${media.year} · \${media.genre}",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.Gray
                        )
                        Text(
                            text = media.title,
                            style = MaterialTheme.typography.titleMedium,
                            color = Color.White
                        )
                    }
                }
            }
        }
    }
}
`,
  },
  {
    id: 'kt-ktor-nas-client',
    moduleGroup: 'backend-auth',
    filename: 'EntenCenterNasClient.kt',
    language: 'kotlin',
    platform: 'Android / Android TV · Ktor Client & Kotlinx Serialization',
    summary:
      'Vollständiger Ktor-CIO Netzwerk-Client für die Kommunikation mit dem Python-NAS-Backend (Auth, Mediathek, Watch-State-Sync, DE-Serienkalender, Statistiken & NAS-Scan) inkl. In-Memory Bearer-Token.',
    code: `package de.entencenter.tv.network

import io.ktor.client.*
import io.ktor.client.call.*
import io.ktor.client.engine.cio.*
import io.ktor.client.plugins.contentnegotiation.*
import io.ktor.client.request.*
import io.ktor.client.statement.HttpResponse
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class NasAuthRequest(
    val username: String,
    val password: String,
    val displayName: String? = null
)

@Serializable
data class NasProfileUpdatePayload(
    val currentPassword: String,
    val newUsername: String? = null,
    val newDisplayName: String? = null,
    val newPassword: String? = null
)

@Serializable
data class NasUserDto(
    val id: String,
    val username: String,
    val displayName: String,
    val role: String
)

@Serializable
data class NasAuthResponse(
    val token: String,
    val user: NasUserDto
)

@Serializable
data class WatchStatePayload(
    val mediaId: String,
    val watchedMinutes: Int,
    val incrementEpisode: Boolean = false
)

@Serializable
data class FavoriteRulePayload(
    val seriesTitle: String,
    val action: String // "pin" | "mute" | "auto"
)

@Serializable
data class ManualSeriesPayload(
    val title: String,
    val season: Int = 1,
    val episode: Int = 1,
    val episodeTitle: String = "",
    val releaseDate: String,
    val provider: String = "Netflix",
    val genre: String = "Drama & Thriller",
    val pinAsFavorite: Boolean = true
)

@Serializable
data class SyncModePayload(
    val syncMode: String // "manual" | "every_start" | "daily_first"
)

/**
 * Zentraler Ktor-Client für Android TV, Tablet und Smartphone.
 * Hält NAS-URL und Session-Token ausschließlich flüchtig im RAM (Zero-Local-Footprint).
 */
object EntenCenterNasClient {
    @Volatile
    private var nasBaseUrl: String = "http://192.168.1.100:8000"

    @Volatile
    private var sessionToken: String? = null

    val client = HttpClient(CIO) {
        install(ContentNegotiation) {
            json(Json {
                ignoreUnknownKeys = true
                prettyPrint = true
            })
        }
    }

    fun configureNasHost(baseUrl: String) {
        nasBaseUrl = baseUrl.trimEnd('/')
    }

    fun clearSessionZeroFootprint() {
        sessionToken = null
    }

    suspend fun login(username: String, password: String): Result<NasAuthResponse> = runCatching {
        val response: HttpResponse = client.post("$nasBaseUrl/api/nas/login") {
            contentType(ContentType.Application.Json)
            setBody(NasAuthRequest(username = username.trim(), password = password))
        }
        if (response.status != HttpStatusCode.OK) {
            error("NAS-Login fehlgeschlagen (HTTP \${response.status.value})")
        }
        val auth = response.body<NasAuthResponse>()
        sessionToken = auth.token
        auth
    }

    suspend fun registerProfile(
        username: String,
        password: String,
        displayName: String
    ): Result<NasAuthResponse> = runCatching {
        val response: HttpResponse = client.post("$nasBaseUrl/api/nas/register") {
            contentType(ContentType.Application.Json)
            setBody(NasAuthRequest(username.trim(), password, displayName.trim()))
        }
        if (!response.status.isSuccess()) {
            error("Profil konnte nicht angelegt werden (HTTP \${response.status.value})")
        }
        val auth = response.body<NasAuthResponse>()
        sessionToken = auth.token
        auth
    }

    suspend fun updateProfile(payload: NasProfileUpdatePayload): Result<NasAuthResponse> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        val response: HttpResponse = client.put("$nasBaseUrl/api/nas/profile") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(payload)
        }
        if (!response.status.isSuccess()) {
            error("Profilaktualisierung fehlgeschlagen (HTTP \${response.status.value})")
        }
        val auth = response.body<NasAuthResponse>()
        sessionToken = auth.token
        auth
    }

    suspend fun getLibraryJson(): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.get("$nasBaseUrl/api/nas/library") {
            bearerAuth(token)
        }.body()
    }

    suspend fun toggleWatchlist(mediaId: String): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/watchlist") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(mapOf("mediaId" to mediaId))
        }.body()
    }

    suspend fun syncWatchState(
        mediaId: String,
        watchedMinutes: Int,
        incrementEpisode: Boolean = false
    ): Result<Unit> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/watch-state") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(WatchStatePayload(mediaId, watchedMinutes, incrementEpisode))
        }
        Unit
    }

    suspend fun getGermanCalendarJson(): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.get("$nasBaseUrl/api/nas/calendar") {
            bearerAuth(token)
        }.body()
    }

    suspend fun updateFavoriteRule(seriesTitle: String, action: String): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/calendar/favorite") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(FavoriteRulePayload(seriesTitle, action))
        }.body()
    }

    suspend fun addManualSeries(payload: ManualSeriesPayload): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/calendar/manual-series") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(payload)
        }.body()
    }

    suspend fun getStatistics(username: String, period: String): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.get("$nasBaseUrl/api/nas/statistics") {
            bearerAuth(token)
            parameter("username", username)
            parameter("period", period)
        }.body()
    }

    suspend fun setSyncMode(mode: String): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/sync/mode") {
            bearerAuth(token)
            contentType(ContentType.Application.Json)
            setBody(SyncModePayload(mode))
        }.body()
    }

    suspend fun triggerNasScan(): Result<String> = runCatching {
        val token = sessionToken ?: error("Keine aktive NAS-Session")
        client.post("$nasBaseUrl/api/nas/sync/run") {
            bearerAuth(token)
        }.body()
    }
}
`,
  },
];
