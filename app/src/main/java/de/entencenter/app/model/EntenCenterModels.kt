package de.entencenter.app.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class MediaKind {
    @SerialName("movie") MOVIE,
    @SerialName("series") SERIES,
    @SerialName("image") IMAGE,
    @SerialName("music") MUSIC,
    @SerialName("video") VIDEO,
    @SerialName("other") OTHER
}

@Serializable
enum class SeriesProductionStatus {
    @SerialName("returning") RETURNING,
    @SerialName("ended") ENDED,
    @SerialName("canceled") CANCELED
}

@Serializable
data class NasUser(
    val id: String,
    val username: String,
    val displayName: String,
    val role: String = "family", // "admin" | "family"
    val fskLimit: Int = 18,
    val hasNasWriteAccess: Boolean = false,
    val createdAt: String = "",
    val avatarColor: String = "#FBBF24",
    val avatarUrl: String? = null
)

@Serializable
data class StoredUserRecord(
    val user: NasUser,
    val passwordHash: String,
    val passwordSalt: String
)

@Serializable
data class EpisodeInfo(
    val season: Int = 1,
    val episode: Int = 1,
    val title: String = "",
    val durationMinutes: Int = 42
)

@Serializable
data class NasSeriesEpisode(
    val season: Int = 1,
    val episode: Int = 1,
    val title: String = "",
    val summary: String = "",
    val durationMinutes: Int = 42,
    val nasPath: String = "",
    val fileSize: String = "",
    val watched: Boolean = false,
    val screenshotKey: String? = null,
    val screenshotUrl: String? = null
)

@Serializable
data class NasMediaItem(
    val id: String,
    val tmdbId: Int = 0,
    val title: String,
    val kind: MediaKind = MediaKind.MOVIE,
    val genre: String = "Unbekannt",
    val year: Int = 2025,
    val coverUrl: String = "",
    val coverKey: String? = null,
    val synopsis: String = "",
    val codec: String = "HEVC / MKV",
    val audioTracks: List<String> = emptyList(),
    val subtitles: List<String> = emptyList(),
    val totalDurationMinutes: Int = 0,
    val watchedMinutes: Int = 0,
    val episodesWatchedCount: Int = 0,
    val totalEpisodes: Int? = null,
    val defaultSeason: Int? = null,
    val defaultEpisode: Int? = null,
    val defaultEpisodeTitle: String? = null,
    val currentEpisode: EpisodeInfo? = null,
    val episodes: List<NasSeriesEpisode>? = null,
    val lastWatchedAt: String? = null,
    val addedAt: String? = null,
    val nasPath: String = "",
    val inWatchlist: Boolean = false,
    val fileFormat: String? = null,
    val fileSize: String? = null,
    val fsk: Int? = 12,
    val seriesStatus: SeriesProductionStatus? = null,
    val seriesStatusDetail: String? = null,
    val cast: List<String>? = null,
    val studio: String? = null,
    val director: String? = null,
    val moodTags: List<String>? = null,
    val seasons: List<String>? = null,
    val mediaUrl: String? = null,
    val uploadedFileName: String? = null,
    val uploadedMimeType: String? = null,
    val uploadedByteSize: Long? = null,
    val customCoverUrl: String? = null,
    val coverCandidates: List<String>? = null,
    val manualKindLock: Boolean? = null,
    val releaseDate: String? = null,
    val watchedWithoutDate: Boolean? = null
)

enum class WatchDateSelectionMode {
    NOW, RELEASE, CUSTOM, WITHOUT_DATE
}

data class MarkWatchedDateOptions(
    val watchedAt: String? = null,
    val dateMode: WatchDateSelectionMode = WatchDateSelectionMode.NOW
)

@Serializable
data class MediaOnlineSearchCandidate(
    val id: String,
    val title: String,
    val kind: String = "movie", // "movie" | "series"
    val year: Int? = null,
    val releaseDate: String? = null,
    val genre: String = "",
    val synopsis: String = "",
    val coverUrl: String? = null,
    val coverCandidates: List<String> = emptyList(),
    val director: String? = null,
    val studio: String? = null,
    val cast: List<String> = emptyList(),
    val durationMinutes: Int? = null,
    val seriesStatus: SeriesProductionStatus? = null,
    val fsk: Int? = null,
    val sourceLabel: String = ""
)

data class PlaybackQueueItem(
    val queueId: String,
    val media: NasMediaItem,
    val episode: NasSeriesEpisode? = null
)

@Serializable
data class CalendarNasMatch(
    val matched: Boolean = false,
    val availableOnNas: Boolean = false,
    val seriesOnNas: Boolean = false,
    val seasonOnNas: Boolean = false,
    val episodeOnNas: Boolean = false,
    val availableSeasonsOnNas: List<Int> = emptyList(),
    val seasonEpisodesOnNasCount: Int = 0,
    val nasMediaId: String? = null,
    val nasTitle: String? = null,
    val nasPath: String? = null,
    val codec: String? = null,
    val episodesWatchedOnNas: Int = 0,
    val lastSeasonWatched: Int? = null,
    val statusLabel: String = "Nicht auf dem NAS"
)

@Serializable
data class ReleaseFavoriteState(
    val isFavorite: Boolean = false,
    val source: String = "none", // "auto" | "manual" | "none"
    val reason: String = ""
)

@Serializable
data class CalendarRelease(
    val id: String,
    val tmdbId: Int = 0,
    val seriesTitle: String,
    val seasonNumber: Int = 1,
    val episodeNumber: Int = 1,
    val episodeTitle: String = "",
    val releaseDate: String = "",
    val region: String = "DE",
    val provider: String = "ARD Mediathek",
    val genre: String = "Serie",
    val coverKey: String? = null,
    val coverUrl: String? = null,
    val synopsis: String = "",
    val cast: List<String> = emptyList(),
    val isSeasonPremiere: Boolean = false,
    val isAvailableNow: Boolean = false,
    val fsk: Int? = 12,
    val seriesStatus: SeriesProductionStatus? = null,
    val seriesStatusDetail: String? = null,
    val nasMatch: CalendarNasMatch = CalendarNasMatch(),
    val favorite: ReleaseFavoriteState = ReleaseFavoriteState()
)

@Serializable
data class CalendarSeedWrapper(
    val releases: List<CalendarSeedEntry> = emptyList()
)

@Serializable
data class CalendarSeedEntry(
    val id: String,
    val tmdbId: Int = 0,
    val title: String,
    val season: Int = 1,
    val episode: Int = 1,
    val episodeTitle: String = "",
    val releaseDate: String = "",
    val provider: String = "ARD Mediathek",
    val genre: String = "Serie",
    val isSeasonPremiere: Boolean = false,
    val coverKey: String? = null,
    val coverUrl: String? = null,
    val synopsis: String = "",
    val cast: List<String> = emptyList(),
    val fsk: Int? = 12,
    val seriesStatus: SeriesProductionStatus? = null,
    val seriesStatusDetail: String? = null
)

@Serializable
data class SeriesLookupCandidate(
    val id: String,
    val title: String,
    val year: Int? = null,
    val season: Int = 1,
    val episode: Int = 1,
    val episodeTitle: String = "",
    val releaseDate: String = "",
    val provider: String = "Netflix",
    val networkLabel: String? = null,
    val genre: String = "Serie",
    val synopsis: String = "",
    val cast: List<String> = emptyList(),
    val coverUrl: String? = null,
    val seriesStatus: SeriesProductionStatus? = null,
    val fsk: Int? = 12,
    val sourceLabel: String = ""
)

@Serializable
data class NasAddedCategoryGroup(
    val category: String,
    val kind: MediaKind,
    val titles: List<String> = emptyList()
)

@Serializable
enum class AdminNotificationMessageType(
    val label: String,
    val description: String,
    val providerLabel: String,
    val titlePlaceholder: String,
    val messagePlaceholder: String
) {
    @SerialName("maintenance")
    MAINTENANCE(
        label = "Wartung",
        description = "Systemupdates, NAS-Neustarts oder geplante Wartungsfenster",
        providerLabel = "EntenCenter Wartung",
        titlePlaceholder = "z. B. Geplantes NAS-Wartungsfenster heute 23:00 Uhr",
        messagePlaceholder = "Beschreibe Zeitraum, betroffene Dienste und erwartete Dauer der Wartung…"
    ),
    @SerialName("new_content")
    NEW_CONTENT(
        label = "Neue Inhalte",
        description = "Hinweise auf neue Filme, Serien, Musik oder Bilder",
        providerLabel = "EntenCenter Mediathek",
        titlePlaceholder = "z. B. Neue 4K-Filme & Serienstaffeln hinzugefügt",
        messagePlaceholder = "Nenne neu verfügbare Titel, Staffeln oder Highlights in der Mediathek…"
    ),
    @SerialName("general")
    GENERAL(
        label = "Allgemein",
        description = "Allgemeine Ankündigungen und Familien-Hinweise",
        providerLabel = "EntenCenter Admin",
        titlePlaceholder = "z. B. Wichtiger Hinweis zur Nutzung von EntenCenter",
        messagePlaceholder = "Schreibe hier deine allgemeine Benachrichtigung für alle Benutzer…"
    )
}

@Serializable
data class NasNotification(
    val id: String,
    val username: String? = null,
    val seriesTitle: String,
    val info: String,
    val provider: String = "EntenCenter NAS",
    val releaseDate: String = "",
    val releaseId: String = "",
    val createdAt: String = "",
    val read: Boolean = false,
    val triggerType: String = "manual_favorite",
    val messageType: AdminNotificationMessageType? = null,
    val senderLabel: String? = null,
    val categoryItems: List<NasAddedCategoryGroup>? = null,
    val totalAddedCount: Int? = null
)

@Serializable
data class AdminBroadcastNotificationSummary(
    val broadcastId: String,
    val title: String,
    val message: String,
    val messageType: AdminNotificationMessageType,
    val createdAt: String,
    val senderLabel: String,
    val recipientCount: Int,
    val readCount: Int
)

@Serializable
data class FilmGroundSource(
    val title: String,
    val uri: String
)

@Serializable
data class FilmNasMatch(
    val availableOnNas: Boolean = false,
    val nasMediaId: String? = null,
    val nasTitle: String? = null,
    val nasKind: MediaKind? = null,
    val nasPath: String? = null,
    val codec: String? = null,
    val year: Int? = null,
    val statusLabel: String = "Noch nicht auf dem NAS"
)

@Serializable
data class FilmStartRelease(
    val id: String,
    val title: String,
    val releaseDate: String = "",
    val releaseDateDE: String? = null,
    val releaseDateAT: String? = null,
    val region: String = "DE", // "DE" | "AT" | "DE/AT"
    val channel: String = "Kino", // "Kino" | "Streaming" | "Kino & Streaming"
    val providerOrDistributor: String = "",
    val genre: String = "Kinofilm",
    val fsk: Int? = 12,
    val director: String? = null,
    val cast: List<String> = emptyList(),
    val synopsis: String = "",
    val posterUrl: String? = null,
    val coverKey: String? = null,
    val coverUrl: String? = null,
    val sourceUrl: String? = null,
    val sourceLabel: String? = null,
    val isReleasedNow: Boolean = false,
    val nasMatch: FilmNasMatch = FilmNasMatch(),
    val favorite: ReleaseFavoriteState = ReleaseFavoriteState()
)

@Serializable
data class FilmStartsSeedWrapper(
    val releases: List<FilmStartRelease> = emptyList()
)

@Serializable
data class FilmStartsResponse(
    val releases: List<FilmStartRelease> = emptyList(),
    val alerts: List<NasNotification> = emptyList(),
    val sources: List<FilmGroundSource> = emptyList(),
    val lastFetchedAt: String? = null,
    val fetchMethod: String = "cache", // "live-web" | "cache"
    val fetchWarning: String? = null
)

@Serializable
data class WeeklyTrendEntry(
    val label: String,
    val hours: Double,
    val episodes: Int
)

@Serializable
data class LabelHoursEntry(
    val label: String,
    val hours: Double
)

@Serializable
data class GenreBreakdownEntry(
    val genre: String,
    val hours: Double,
    val percentage: Int
)

@Serializable
data class WatchHistoryEntry(
    val id: String = "",
    val mediaId: String,
    val title: String,
    val mediaType: MediaKind,
    val genre: String,
    val year: Int? = null,
    val coverKey: String? = null,
    val coverUrl: String? = null,
    val watchedMinutes: Int,
    val episodesWatched: Int,
    val timestamp: String? = null,
    val watchedWithoutDate: Boolean = false
)

@Serializable
data class WatchStatisticsTotals(
    val weekHours: Double = 0.0,
    val monthHours: Double = 0.0,
    val yearHours: Double = 0.0,
    val completedTitles: Int = 0,
    val activeSeriesCount: Int = 0
)

@Serializable
data class WatchStatistics(
    val totals: WatchStatisticsTotals = WatchStatisticsTotals(),
    val weeklyTrend: List<WeeklyTrendEntry> = emptyList(),
    val monthlyTrend: List<LabelHoursEntry> = emptyList(),
    val yearlyTrend: List<LabelHoursEntry> = emptyList(),
    val genreBreakdown: List<GenreBreakdownEntry> = emptyList(),
    val historyItems: List<WatchHistoryEntry> = emptyList()
)

enum class GeminiModelOption(
    val id: String,
    val label: String,
    val subtitle: String,
    val requiresBlaze: Boolean = false
) {
    FLASH_DEFAULT(
        id = "gemini-3.8-flash",
        label = "Gemini 3.8 Flash",
        subtitle = "Standard · Ausgewogen & schnell (Empfohlen)"
    ),
    FLASH_LITE(
        id = "gemini-3.5-flash-lite",
        label = "Gemini 3.5 Flash-Lite",
        subtitle = "Ultraleicht · Schnelle Antworten & geringer Verbrauch"
    ),
    ARGON(
        id = "gemini-4-argon",
        label = "Gemini 4 Argon",
        subtitle = "Tiefes Reasoning & Vision (Blaze-Tarif)",
        requiresBlaze = true
    )
}

@Serializable
data class ChatMessage(
    val id: String,
    val role: String, // "user" | "model"
    val text: String,
    val modelId: String? = null,
    val timestamp: String = ""
)

data class CodeModuleFile(
    val id: String,
    val moduleGroup: String, // "backend-auth" | "calendar-sync" | "statistics"
    val filename: String,
    val language: String, // "python" | "kotlin"
    val platform: String,
    val summary: String,
    val code: String
)

@Serializable
data class DuckBehaviorAnalysis(
    val watchedTitlesCount: Int = 0,
    val completedTitlesCount: Int = 0,
    val inProgressSeriesCount: Int = 0,
    val totalWatchHours: Double = 0.0,
    val watchlistCount: Int = 0,
    val savedCollectionsCount: Int = 0,
    val recentWatchedTitles: List<String> = emptyList(),
    val topMoods: List<String> = emptyList(),
    val topCreatorsOrCast: List<String> = emptyList(),
    val recentSearchInterests: List<String> = emptyList(),
    val viewingPattern: String = "",
    val preferredTimeWindow: String = "",
    val analysisHeadline: String = ""
)

@Serializable
data class DuckRecommendationItem(
    val mediaId: String,
    val reason: String,
    val score: Int = 85,
    val matchedSignals: List<String> = emptyList()
)

@Serializable
data class DuckRecommendationData(
    val duckSummary: String,
    val topGenres: List<String> = emptyList(),
    val source: String = "gemini", // "gemini" | "nas-analyzer"
    val generatedAt: String = "",
    val analysis: DuckBehaviorAnalysis? = null,
    val items: List<DuckRecommendationItem> = emptyList()
)

enum class AskDuckMode(val wire: String, val label: String) {
    AUTO("auto", "Automatisch"),
    SEARCH("search", "Suche"),
    WATCHLIST("watchlist", "Merkliste"),
    PLAYLIST("playlist", "Wiedergabeliste")
}

@Serializable
data class AskDuckCollectionSuggestion(
    val collectionType: String = "playlist", // "watchlist" | "playlist"
    val title: String = "",
    val criteriaSummary: String = ""
)

@Serializable
data class AskDuckMatch(
    val mediaId: String,
    val reason: String
)

@Serializable
data class AskDuckResponse(
    val query: String,
    val intent: String = "search", // "search" | "watchlist" | "playlist"
    val duckAnswer: String = "",
    val appliedScopeLabel: String = "",
    val targetKinds: List<MediaKind> = emptyList(),
    val source: String = "gemini",
    val collectionSuggestion: AskDuckCollectionSuggestion? = null,
    val matches: List<AskDuckMatch> = emptyList()
)

@Serializable
data class NasSavedCollection(
    val id: String,
    val title: String,
    val collectionType: String = "playlist", // "watchlist" | "playlist"
    val criteriaSummary: String = "",
    val createdByPrompt: String = "",
    val mediaIds: List<String> = emptyList(),
    val createdAt: String = ""
)

@Serializable
enum class ThemePresetId(val id: String, val label: String, val isDay: Boolean) {
    @SerialName("cinema-amber") CINEMA_AMBER("cinema-amber", "Cinema Amber", false),
    @SerialName("nordic-cyan") NORDIC_CYAN("nordic-cyan", "Nordic Cyan", false),
    @SerialName("emerald-vault") EMERALD_VAULT("emerald-vault", "Emerald Vault", false),
    @SerialName("crimson-premiere") CRIMSON_PREMIERE("crimson-premiere", "Crimson Premiere", false),
    @SerialName("amethyst-studio") AMETHYST_STUDIO("amethyst-studio", "Amethyst Studio", false),
    @SerialName("silver-glass") SILVER_GLASS("silver-glass", "Silber & Glassy", false),
    @SerialName("light") LIGHT("light", "Tageslicht", true),
    @SerialName("high-contrast") HIGH_CONTRAST("high-contrast", "Hochkontrast", false);

    companion object {
        fun fromId(id: String?): ThemePresetId =
            entries.firstOrNull { it.id == id } ?: CINEMA_AMBER
    }
}

@Serializable
enum class AutoThemeMode {
    @SerialName("off") OFF,
    @SerialName("time") TIME,
    @SerialName("location") LOCATION
}

@Serializable
data class AutoThemeConfig(
    val mode: AutoThemeMode = AutoThemeMode.OFF,
    val dayTheme: ThemePresetId = ThemePresetId.LIGHT,
    val nightTheme: ThemePresetId = ThemePresetId.CINEMA_AMBER,
    val dayStartTime: String = "07:00",
    val nightStartTime: String = "19:00",
    val latitude: Double? = null,
    val longitude: Double? = null,
    val locationLabel: String? = null,
    val lastLocationUpdatedAt: String? = null
)

@Serializable
data class CustomThemePalette(
    val background: String = "#0B0E14",
    val sidebar: String = "#0F141E",
    val surface: String = "#121722",
    val accent: String = "#FBBF24",
    val text: String = "#F1F5F9",
    val border: String = "#1E293B"
)

@Serializable
data class CustomThemeSettings(
    val activeFor: String = "none", // "none" | "design1" | "design2"
    val design1: CustomThemePalette = CustomThemePalette(),
    val design2: CustomThemePalette = CustomThemePalette(
        background = "#1E2229",
        sidebar = "#3A404C",
        surface = "#4A5260",
        accent = "#CBD5E1",
        text = "#F8FAFC",
        border = "#94A3B8"
    )
)

@Serializable
enum class HomeRowKey(val key: String, val label: String) {
    @SerialName("ask_duck") ASK_DUCK("ask_duck", "Frag die Ente"),
    @SerialName("recommendations") RECOMMENDATIONS("recommendations", "Gummi-Enten Empfehlungen"),
    @SerialName("duck_radar") DUCK_RADAR("duck_radar", "Enten-Radar (Neu im Kalender & Kino)"),
    @SerialName("movie") MOVIE("movie", "Filme"),
    @SerialName("series") SERIES("series", "Serien"),
    @SerialName("continue") CONTINUE("continue", "Weiterschauen"),
    @SerialName("recent") RECENT("recent", "Zuletzt gesehen"),
    @SerialName("watchlist") WATCHLIST("watchlist", "Merkliste"),
    @SerialName("recently_added") RECENTLY_ADDED("recently_added", "Kürzlich hinzugefügt"),
    @SerialName("image") IMAGE("image", "Bilder"),
    @SerialName("music") MUSIC("music", "Musik"),
    @SerialName("video") VIDEO("video", "Videos & Clips"),
    @SerialName("other") OTHER("other", "Sonstiges")
}

@Serializable
enum class AudioPlayerMode {
    @SerialName("internal") INTERNAL,
    @SerialName("external") EXTERNAL
}

@Serializable
enum class CalendarNotificationMode(val label: String) {
    @SerialName("favorites_all") FAVORITES_ALL("Nur Favoriten (Alle Folgen & Neustarts)"),
    @SerialName("favorites_new_series") FAVORITES_NEW_SERIES("Nur Favoriten (Neue Serien)"),
    @SerialName("favorites_new_episodes") FAVORITES_NEW_EPISODES("Nur Favoriten (Neue Folgen)"),
    @SerialName("all") ALL("Alle Serien (Alle Folgen & Neustarts)"),
    @SerialName("all_new_series") ALL_NEW_SERIES("Alle Serien (Neue Serien)"),
    @SerialName("all_new_episodes") ALL_NEW_EPISODES("Alle Serien (Neue Folgen)")
}

@Serializable
enum class FilmNotificationMode(val label: String) {
    @SerialName("favorites") FAVORITES("Nur gemerkte Film-Favoriten"),
    @SerialName("all") ALL("Alle neuen Kinostarts & Streaming-Filme")
}

@Serializable
data class UserPreferences(
    val theme: ThemePresetId = ThemePresetId.CINEMA_AMBER,
    val customTheme: CustomThemeSettings = CustomThemeSettings(),
    val autoTheme: AutoThemeConfig = AutoThemeConfig(),
    val homeSectionOrder: List<HomeRowKey> = HomeRowKey.entries,
    val hiddenHomeSections: List<HomeRowKey> = emptyList(),
    val showHomeCategoryTabs: Boolean = false,
    val showHomeFilterSearch: Boolean = false,
    val audioPlayerMode: AudioPlayerMode = AudioPlayerMode.INTERNAL,
    val duckAssistantEnabled: Boolean = true,
    val playerControlsTimeoutSec: Int = 3,
    val playerSeekBackwardSec: Int = 30,
    val playerSeekForwardSec: Int = 30,
    val calendarNotificationMode: CalendarNotificationMode = CalendarNotificationMode.FAVORITES_ALL,
    val filmNotificationMode: FilmNotificationMode = FilmNotificationMode.FAVORITES
)

@Serializable
data class NasStorageStats(
    val mountPath: String = "/mnt/nas",
    val totalBytes: Long = 0L,
    val usedBytes: Long = 0L,
    val freeBytes: Long = 0L,
    val usedPercent: Int = 0,
    val freePercent: Int = 100,
    val moviesCount: Int = 0,
    val moviesBytes: Long = 0L,
    val seriesCount: Int = 0,
    val episodesCount: Int = 0,
    val seriesBytes: Long = 0L,
    val musicCount: Int = 0,
    val musicBytes: Long = 0L,
    val videosCount: Int = 0,
    val videosBytes: Long = 0L,
    val imagesCount: Int = 0,
    val imagesBytes: Long = 0L,
    val otherFilesCount: Int = 0,
    val otherFilesBytes: Long = 0L,
    val scannedTotalBytes: Long = 0L,
    val scannedFilesCount: Int = 0,
    val volumeSource: String = "lokaler-katalog",
    val isPhysicalVolumeReported: Boolean = false,
    val vaultBytes: Long = 0L,
    val measuredAt: String = ""
)

@Serializable
enum class NasProtocolId(
    val wire: String,
    val label: String,
    val shortLabel: String,
    val defaultPort: String,
    val defaultPath: String,
    val description: String
) {
    @SerialName("smb")
    SMB("smb", "SMB / CIFS", "SMB", "445", "/Medien", "Standard für Windows, macOS, Synology, QNAP & FRITZ!NAS"),
    @SerialName("nfs")
    NFS("nfs", "NFS", "NFS", "2049", "/volume1/video", "Netzwerk-Dateisystem für Linux, TrueNAS & Media-Clients"),
    @SerialName("webdav")
    WEBDAV("webdav", "WebDAV (HTTPS)", "WebDAV", "5006", "/Medien", "Verschlüsselter Web-Dateizugriff für DSM & Nextcloud"),
    @SerialName("sftp")
    SFTP("sftp", "SFTP / SSH", "SFTP", "22", "/mnt/nas/medien", "Sicherer Transfer mit Passwort oder SSH-Schlüssel"),
    @SerialName("ftps")
    FTPS("ftps", "FTP / FTPS", "FTPS", "21", "/", "Klassischer FTP-Zugang mit explizitem oder implizitem TLS"),
    @SerialName("api_token")
    API_TOKEN("api_token", "API-Token / NAS-OS", "API-Token", "5001", "/api/v3", "Direktanmeldung für Synology DSM, QNAP QTS, TrueNAS & Unraid"),
    @SerialName("fritz_upnp")
    FRITZ_UPNP("fritz_upnp", "FRITZ!Box UPnP / DLNA", "FRITZ!Box UPnP", "49000", "/MediaServer", "Heimnetz-NVS/Mediaserver über FRITZ!Box UPnP/DLNA");

    companion object {
        fun fromWire(wire: String?): NasProtocolId =
            entries.firstOrNull { it.wire.equals(wire, ignoreCase = true) } ?: FRITZ_UPNP
    }
}

@Serializable
data class NasConnectionConfig(
    val protocol: NasProtocolId = NasProtocolId.FRITZ_UPNP,
    val host: String = "fritz.box",
    val port: String = "49000",
    val shareOrPath: String = "/MediaServer",
    val username: String = "",
    val hasSecret: Boolean = false,
    val accessMode: String = "read_write",
    val writePermissions: Boolean = true,
    val domainOrWorkgroup: String = "WORKGROUP",
    val nfsVersion: String = "NFSv4.1",
    val useTls: Boolean = true,
    val backendPath: String = "/EntenCenter",
    val backendProvisioned: Boolean = false,
    val storageBridgeMode: Boolean = false,
    val hasFritzSecret: Boolean = false,
    val fritzSidVerifiedAt: String? = null,
    val macAddress: String = "",
    val updatedAt: String? = null
)

@Serializable
data class LocalOnboardingBuffer(
    val version: Int = 1,
    val mode: String = "local_fallback", // "local_fallback" | "pending_nas_sync" | "storage_bridge_active"
    val userId: String = "",
    val username: String = "",
    val displayName: String = "",
    val fskLimit: Int = 18,
    val avatarColor: String = "#FBBF24",
    val serverUrl: String = "",
    val connectionScope: String = "lan",
    val nasConnection: NasConnectionConfig? = null,
    val autoBackgroundCheck: Boolean = true,
    val lastTestError: String? = null,
    val lastTestedAt: String? = null,
    val nasSyncedAt: String? = null,
    val syncedBackendPath: String? = null,
    val setupCompleted: Boolean = false,
    val setupCompletedAt: String? = null,
    val createdAt: String = "",
    val updatedAt: String = ""
)

@Serializable
data class DiscoveredNasService(
    val protocol: String = "smb",
    val serviceType: String = "",
    val port: String = "445",
    val label: String = ""
)

@Serializable
data class DiscoveredNasDevice(
    val id: String,
    val name: String,
    val hostname: String = "",
    val ip: String,
    val port: String = "445",
    val baseUrl: String? = null,
    val isEntenCenterServer: Boolean = false,
    val vendor: String = "Standard NAS",
    val suggestedProtocol: NasProtocolId = NasProtocolId.SMB,
    val suggestedShareOrPath: String = "/Medien",
    val services: List<DiscoveredNasService> = emptyList(),
    val discoveryMethods: List<String> = emptyList(),
    val sameSubnet: Boolean = true
)

@Serializable
data class NasBrowseEntry(
    val name: String,
    val path: String,
    val type: String = "directory",
    val sizeBytes: Long = 0L,
    val modifiedAt: String? = null,
    val writable: Boolean = false,
    val recommended: Boolean = false
)

@Serializable
data class NasBrowseResult(
    val ok: Boolean = true,
    val currentPath: String = "/",
    val entries: List<NasBrowseEntry> = emptyList(),
    val recommendedBackendPath: String = "/EntenCenter",
    val source: String = "nas_template",
    val writable: Boolean = false,
    val warning: String? = null,
    val error: String? = null
)

@Serializable
data class NasScanFolderSettings(
    val scanMode: String = "all", // "all" | "selected"
    val selectedFolders: List<String> = emptyList(),
    val updatedAt: String? = null,
    val updatedBy: String? = null
)

@Serializable
data class AdminNasPathSettings(
    val vaultBasePath: String = "/mnt/nas",
    val vaultFileName: String = "cloud_vault.enc.json",
    val uploadsSubdir: String = "uploads",
    val mediaFolders: Map<String, String> = mapOf(
        "movie" to "/Medien/Filme",
        "series" to "/Medien/Serien",
        "music" to "/Medien/Musik",
        "video" to "/Medien/Videos",
        "image" to "/Medien/Bilder",
        "other" to "/Medien/Sonstiges"
    ),
    val updatedAt: String? = null,
    val updatedBy: String? = null
)

@Serializable
data class NasSecurityCertificateInfo(
    val id: String,
    val label: String,
    val fileName: String,
    val subject: String,
    val issuer: String,
    val subjectAltName: String? = null,
    val fingerprint256: String,
    val serialNumber: String,
    val validFrom: String,
    val validTo: String,
    val isExpired: Boolean = false,
    val isCa: Boolean = false,
    val pem: String,
    val uploadedAt: String,
    val uploadedBy: String
)

@Serializable
data class AdminNetworkConfig(
    val activeMode: String = "lan", // "lan" | "remote"
    val lanAddress: String = "",
    val remoteAddress: String = "",
    val remoteTransport: String = "wan_dyndns",
    val autoFallbackToRemote: Boolean = true,
    val allowLocalSelfSignedTls: Boolean = true,
    val updatedAt: String? = null,
    val updatedBy: String? = null
)

@Serializable
data class FritzUpnpDiscoveryConfig(
    val enabled: Boolean = true,
    val autoTokenlessLogin: Boolean = true,
    val subnetMatchRequired: Boolean = true,
    val subnetCidr: String = "192.168.178.0/24",
    val probeHosts: List<String> = listOf("fritz.box", "192.168.178.1"),
    val probePort: String = "49000",
    val lastScanAt: String? = null,
    val lastScanStatus: String = "idle",
    val lastScanMessage: String? = null
)

@Serializable
data class SmartHomeConfig(
    val googleHomeEnabled: Boolean = true,
    val alexaEnabled: Boolean = true,
    val deviceName: String = "EntenCenter Wohnzimmer",
    val roomName: String = "Wohnzimmer",
    val alexaInvocationName: String = "EntenCenter",
    val updatedAt: String? = null
)

@Serializable
data class SmartHomeRemoteState(
    val powerOn: Boolean = true,
    val playbackState: String = "IDLE", // "PLAYING" | "PAUSED" | "IDLE"
    val volume: Int = 65,
    val muted: Boolean = false,
    val playbackRate: Float = 1.0f,
    val activeMediaId: String? = null,
    val activeTitle: String? = null,
    val activeInput: String = "EntenTheke NAS",
    val lastCommand: String? = null,
    val lastCommandSource: String? = null,
    val lastCommandAt: String? = null,
    val commandSeq: Int = 0
)

@Serializable
data class SmartHomeCommandLogEntry(
    val id: String,
    val source: String,
    val intent: String,
    val command: String,
    val detail: String,
    val timestamp: String
)

@Serializable
data class SmartHomeSnapshot(
    val config: SmartHomeConfig = SmartHomeConfig(),
    val remoteState: SmartHomeRemoteState = SmartHomeRemoteState(),
    val recentLogs: List<SmartHomeCommandLogEntry> = emptyList()
)

@Serializable
data class EncryptedCloudVaultSummary(
    val usersCount: Int = 0,
    val preferencesCount: Int = 0,
    val historyEntriesCount: Int = 0,
    val collectionsCount: Int = 0,
    val notificationsCount: Int = 0,
    val catalogCount: Int = 0
)

@Serializable
data class EncryptedCloudVaultEnvelope(
    val format: String = "entencenter-cloud-vault-v1",
    val algorithm: String = "AES-256-GCM",
    val kdf: String = "PBKDF2WithHmacSHA256",
    val keyFingerprint: String = "",
    val iv: String = "",
    val authTag: String = "",
    val ciphertext: String = "",
    val payloadSha256: String = "",
    val encryptedAt: String = "",
    val plaintextBytes: Int = 0,
    val ciphertextBytes: Int = 0,
    val summary: EncryptedCloudVaultSummary = EncryptedCloudVaultSummary()
)

@Serializable
data class UserDataStorageConfig(
    val mode: String = "nas", // "nas" | "cloud"
    val cloudProvider: String = "google_drive", // "google_drive" | "webdav"
    val autoEncrypt: Boolean = true,
    val encryptionAlgorithm: String = "AES-256-GCM",
    val keyFingerprint: String = "",
    val webdavUrl: String = "",
    val webdavUsername: String = "",
    val webdavRemotePath: String = "/EntenCenter/cloud_vault.enc.json",
    val lastEncryptedSyncAt: String? = null,
    val lastSyncStatus: String = "idle",
    val lastSyncError: String? = null
)

@Serializable
data class GithubUpdateCandidate(
    val updateAvailable: Boolean = false,
    val sourceType: String = "release",
    val repository: String = "EntenMedia/EntenCenter2",
    val branch: String = "main",
    val currentVersion: String = "1.0.0",
    val latestVersion: String = "1.0.0",
    val releaseName: String = "",
    val changelog: String = "",
    val publishedAt: String? = null,
    val htmlUrl: String = "https://github.com/EntenMedia/EntenCenter2/releases",
    val downloadUrl: String? = null,
    val checkedAt: String = ""
)

@Serializable
data class AndroidApkArtifactCandidate(
    val artifactId: Long,
    val artifactName: String,
    val suggestedFilename: String,
    val sizeInBytes: Long,
    val createdAt: String,
    val isSignedRelease: Boolean,
    val archiveDownloadUrl: String,
    val workflowRunNumber: Long,
    val workflowName: String,
    val headBranch: String,
    val commitMessage: String,
    val runHtmlUrl: String
)

@Serializable
data class OfflineDownloadEntry(
    val downloadKey: String,
    val mediaId: String,
    val title: String,
    val kind: MediaKind,
    val genre: String = "",
    val year: Int = 2026,
    val coverUrl: String = "",
    val coverKey: String? = null,
    val synopsis: String = "",
    val nasPath: String = "",
    val fileName: String = "",
    val mimeType: String = "application/octet-stream",
    val fileFormat: String? = null,
    val fileSizeLabel: String? = null,
    val byteSize: Long = 0L,
    val localFilePath: String = "",
    val hasMediaFile: Boolean = false,
    val downloadedAt: String = "",
    val totalDurationMinutes: Int = 0,
    val fsk: FskLevel = FskLevel.FSK_0,
    val episode: NasSeriesEpisode? = null,
    val mediaSnapshot: NasMediaItem
)

data class OfflineDownloadProgress(
    val downloadKey: String,
    val mediaId: String,
    val title: String,
    val isDownloading: Boolean = false,
    val loadedBytes: Long = 0L,
    val totalBytes: Long = -1L,
    val percent: Int? = null,
    val error: String? = null
)

sealed interface UiState<out T> {
    data object Idle : UiState<Nothing>
    data object Loading : UiState<Nothing>
    data class Streaming(val partialText: String) : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

sealed interface EntenRoute {
    val routeKey: String
    val title: String
    val subtitle: String

    data object Library : EntenRoute {
        override val routeKey = "library"
        override val title = "EntenTheke"
        override val subtitle = "Filme, Serien und zuletzt gesehene Inhalte vom NAS & Vault"
    }
    data object Downloads : EntenRoute {
        override val routeKey = "downloads"
        override val title = "Enten Download"
        override val subtitle = "Heruntergeladene Filme, Serien-Episoden, Audio, Videos & Dokumente"
    }
    data object Calendar : EntenRoute {
        override val routeKey = "calendar"
        override val title = "Serienkalender (DE-Raum)"
        override val subtitle = "Neustarts inkl. Streaming-Anbieter, NAS-Abgleich & Favoriten"
    }
    data object Filmstarts : EntenRoute {
        override val routeKey = "filmstarts"
        override val title = "Filmstarts DE"
        override val subtitle = "Aktuelle Kinostarts & Streaming-Filme in DE & AT inkl. NAS-Abgleich"
    }
    data object Statistics : EntenRoute {
        override val routeKey = "statistics"
        override val title = "Statistiken & Verlauf"
        override val subtitle = "Woche, Monat, Jahr, Genre-Auswertung & NAS-Protokoll"
    }
    data object Notifications : EntenRoute {
        override val routeKey = "notifications"
        override val title = "Benachrichtigungen"
        override val subtitle = "Release-Alarme, Enten-Updates & Admin-Mitteilungen"
    }
    data object Assistant : EntenRoute {
        override val routeKey = "assistant"
        override val title = "Enten Assistent & Bild-Scanner"
        override val subtitle = "Multi-Turn Gemini-Chat & Cover-Analyse via Firebase AI Logic"
    }
    data object CodeStudio : EntenRoute {
        override val routeKey = "code"
        override val title = "Kotlin & Python Code-Studio"
        override val subtitle = "Referenzmodule für Android & FastAPI NAS-Backend"
    }
    data object Profile : EntenRoute {
        override val routeKey = "profile"
        override val title = "Profil & Design"
        override val subtitle = "Konto, Themes, Automatik, Home-Reihen, Player & Smart Home"
    }
    data object Admin : EntenRoute {
        override val routeKey = "admin"
        override val title = "Admin-Bereich"
        override val subtitle = "Profile, FSK, NAS-Inhalte, Netzwerk, TLS & Cloud-Tresor"
    }
    data object SystemUpdate : EntenRoute {
        override val routeKey = "update"
        override val title = "Über & Update"
        override val subtitle = "Versionsstand, GitHub-Releases & APK-Artefakte"
    }

    companion object {
        fun fromKey(key: String?): EntenRoute = when (key) {
            Downloads.routeKey -> Downloads
            Calendar.routeKey -> Calendar
            Filmstarts.routeKey -> Filmstarts
            Statistics.routeKey -> Statistics
            Notifications.routeKey -> Notifications
            Assistant.routeKey -> Assistant
            CodeStudio.routeKey -> CodeStudio
            Profile.routeKey -> Profile
            Admin.routeKey -> Admin
            SystemUpdate.routeKey -> SystemUpdate
            else -> Library
        }
    }
}
