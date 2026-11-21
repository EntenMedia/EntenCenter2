package de.entencenter.app.data

import de.entencenter.app.model.CodeModuleFile

object CodeStudioSamples {
    val modules: List<CodeModuleFile> = listOf(
        CodeModuleFile(
            id = "py-calendar-service",
            moduleGroup = "calendar-sync",
            filename = "series_calendar_service.py",
            language = "python",
            platform = "NAS Backend · Python 3.12 / FastAPI",
            summary = "Ruft Serien- und Staffelneustarts im DE-Raum ab, gleicht sie mit dem zentralen NAS-Watch-Verlauf ab und steuert Favoriten samt Benachrichtigungen.",
            code = """
\"\"\"
EntenCenter NAS — Serienkalender-Modul (DE-Raum)
------------------------------------------------
1. Abruf von Serien- & Staffelneustarts im deutschsprachigen Raum (DE/AT/CH)
2. Automatischer Abgleich mit dem zentralen NAS-Watch-Verlauf
3. Manuelles & automatisches Favoriten-System mit Benachrichtigungsauslösung
\"\"\"

from __future__ import annotations
import json, os, tempfile
from datetime import datetime
from pathlib import Path
from typing import Literal
from fastapi import APIRouter
from pydantic import BaseModel

NAS_DATA_DIR = "/mnt/nas/.entencenter/"
router = APIRouter(prefix="/api/calendar", tags=["Serienkalender DE"])

class EntenCenterCalendarManager:
    def __init__(self, base_dir: str = NAS_DATA_DIR):
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._ensure_files()

    def _ensure_files(self) -> None:
        defaults = {
            "favorites.json": {"users": {}},
            "calendar.json": {"releases": []},
            "notifications.json": {"alerts": []},
            "history.json": {"watches": []},
        }
        for filename, content in defaults.items():
            path = self.base_dir / filename
            if not path.exists():
                self._save(filename, content)

    def _load(self, filename: str) -> dict:
        with (self.base_dir / filename).open("r", encoding="utf-8") as f:
            return json.load(f)

    def _save(self, filename: str, data: dict) -> None:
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

    def check_for_new_episode_alerts(self, username: str) -> list[dict]:
        history = self._load("history.json")
        favs = self._load("favorites.json")
        user_favs = favs["users"].setdefault(username, {"auto": [], "manual": [], "muted": []})
        muted = set(user_favs.get("muted", []))
        watched_series = {w["title"] for w in history.get("watches", []) if w["username"] == username}
        all_favorites = (set(user_favs["auto"]) | set(user_favs["manual"]) | watched_series) - muted
        releases = self._load("calendar.json").get("releases", [])
        today_str = datetime.now().strftime("%Y-%m-%d")
        return [r for r in releases if r["title"] in all_favorites and r["release_date"] <= today_str]
""".trimIndent()
        ),
        CodeModuleFile(
            id = "kt-calendar-viewmodel",
            moduleGroup = "calendar-sync",
            filename = "SeriesCalendarViewModel.kt",
            language = "kotlin",
            platform = "Android / Android TV · Kotlin & Jetpack Compose",
            summary = "ViewModel für Android TV, Tablet und Smartphone: lädt DE-Serienneustarts, verwaltet manuelle/automatische Favoriten und abonnierte Alarme.",
            code = """
package de.entencenter.tv.calendar

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CalendarReleaseUi(
    val releaseId: String,
    val seriesTitle: String,
    val seasonNumber: Int,
    val episodeNumber: Int,
    val releaseDate: String,
    val provider: String,
    val nasMatched: Boolean,
    val isFavorite: Boolean
)

class SeriesCalendarViewModel : ViewModel() {
    private val _releases = MutableStateFlow<List<CalendarReleaseUi>>(emptyList())
    val releases: StateFlow<List<CalendarReleaseUi>> = _releases.asStateFlow()

    fun toggleFavorite(title: String) {
        viewModelScope.launch {
            _releases.update { list ->
                list.map { if (it.seriesTitle == title) it.copy(isFavorite = !it.isFavorite) else it }
            }
        }
    }
}
""".trimIndent()
        ),
        CodeModuleFile(
            id = "py-nas-auth-core",
            moduleGroup = "backend-auth",
            filename = "nas_backend_auth.py",
            language = "python",
            platform = "NAS Backend · Python 3.12 / FastAPI",
            summary = "Authentifizierung, PBKDF2-Passwort-Hashing, HMAC-Session-Tokens, FSK-Altersgrenzen-Prüfung und atomares JSON-Ledger für EntenCenter.",
            code = """
from __future__ import annotations
import hashlib, hmac, os, secrets, time
from fastapi import FastAPI, HTTPException

app = FastAPI(title="EntenCenter NAS Vault API")

def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    used_salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), used_salt.encode("utf-8"), 120_000)
    return dk.hex(), used_salt

def verify_password(password: str, stored_hash: str, salt: str) -> bool:
    candidate, _ = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)

def check_fsk_allowed(user_fsk_limit: int, media_fsk: int | None) -> bool:
    return (media_fsk or 0) <= user_fsk_limit
""".trimIndent()
        ),
        CodeModuleFile(
            id = "kt-nas-auth-repo",
            moduleGroup = "backend-auth",
            filename = "NasSessionRepository.kt",
            language = "kotlin",
            platform = "Android / Android TV · Kotlin & Keystore",
            summary = "Verwaltet sichere NAS-Anmeldung, verschlüsselte Zugangsdaten im Android Keystore (AES-256-GCM) und FRITZ!Box SID Challenge-Auth.",
            code = """
package de.entencenter.app.security

import de.entencenter.app.SecureVaultHelper

class NasSessionRepository {
    fun saveNasSecretEncrypted(secret: String): String {
        return SecureVaultHelper.encryptString(secret)
    }

    fun readNasSecret(encryptedPayload: String): String {
        return SecureVaultHelper.decryptString(encryptedPayload)
    }
}
""".trimIndent()
        ),
        CodeModuleFile(
            id = "py-nas-sync-manager",
            moduleGroup = "statistics",
            filename = "nas_sync_manager.py",
            language = "python",
            platform = "NAS Backend · Python 3.12 / FastAPI",
            summary = "Synchronisiert lokale Pufferspeicher nach Wiederverbindung atomar mit dem zentralen NAS-Vault und protokolliert Nutzungsstatistiken.",
            code = """
from __future__ import annotations
from datetime import datetime, timezone

def merge_watch_history(nas_watches: list[dict], buffered_watches: list[dict]) -> list[dict]:
    by_id = {entry["id"]: entry for entry in nas_watches if "id" in entry}
    for entry in buffered_watches:
        eid = entry.get("id")
        if eid and eid not in by_id:
            entry["synced_at"] = datetime.now(timezone.utc).isoformat()
            by_id[eid] = entry
    return sorted(by_id.values(), key=lambda x: x.get("timestamp") or "", reverse=True)
""".trimIndent()
        ),
        CodeModuleFile(
            id = "kt-statistics-screen",
            moduleGroup = "statistics",
            filename = "EntenCenterStatisticsScreen.kt",
            language = "kotlin",
            platform = "Android / Android TV · Jetpack Compose Canvas",
            summary = "Native Compose Canvas-Diagramme für Wochen-, Monats- und Jahresauswertungen inkl. Genre-Anteilen und Datumsfilter.",
            code = """
package de.entencenter.app.ui.statistics

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

@Composable
fun WeeklyBarChart(values: List<Float>, accent: Color) {
    val maxVal = (values.maxOrNull() ?: 1f).coerceAtLeast(1f)
    Canvas(modifier = Modifier.fillMaxWidth().height(160.dp)) {
        val barWidth = size.width / (values.size * 1.8f).coerceAtLeast(1f)
        val gap = barWidth * 0.8f
        values.forEachIndexed { idx, value ->
            val h = (value / maxVal) * (size.height * 0.85f)
            val x = idx * (barWidth + gap)
            drawRoundRect(
                color = accent,
                topLeft = Offset(x, size.height - h),
                size = Size(barWidth, h),
                cornerRadius = CornerRadius(8f, 8f)
            )
        }
    }
}
""".trimIndent()
        )
    )
}
