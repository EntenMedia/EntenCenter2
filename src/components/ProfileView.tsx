import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  HardDrive,
  Save,
  RotateCcw,
  Palette,
  LayoutList,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Sparkles,
  Film,
  Tv,
  PlayCircle,
  Clock,
  Bookmark,
  ChevronDown,
  Camera,
  Trash2,
  Cloud,
  CloudUpload,
  ExternalLink,
  LogOut,
  RefreshCw,
  KeyRound,
  Server,
  Globe,
  Image as ImageIcon,
  Music,
  Video,
  FileText,
  Headphones,
  PlusCircle,
  Mic,
  SlidersHorizontal,
  Pipette,
  LayoutGrid,
  Search,
  Wifi,
  Radar,
  FolderOpen,
  Upload,
  Sun,
  Moon,
  Contrast,
  MapPin,
  Navigation,
  Sunrise,
  Sunset,
  Battery,
  BatteryCharging,
  BatteryLow,
  Zap,
  BarChart3,
  Smile,
  Heart,
  MessageSquare,
  Download,
} from 'lucide-react';
import {
  ALL_NAS_PROTOCOLS,
  AudioPlayerMode,
  AutoThemeConfig,
  AutoThemeDayTarget,
  AutoThemeMode,
  AutoThemeNightTarget,
  BatterySaverConfig,
  BatterySaverMode,
  CustomThemePalette,
  CustomThemeSettings,
  DEFAULT_AUTO_THEME_CONFIG,
  DEFAULT_BATTERY_SAVER_CONFIG,
  DEFAULT_CUSTOM_THEME_SETTINGS,
  DEFAULT_DESIGN1_CUSTOM_PALETTE,
  DEFAULT_DESIGN2_CUSTOM_PALETTE,
  DEFAULT_DESIGN3_CUSTOM_PALETTE,
  DEFAULT_DESIGN3_CATEGORY_COLORS,
  DEFAULT_DESIGN4_COLORS,
  DEFAULT_DESIGN5_CONFIG,
  DEFAULT_DESIGN5_CUSTOM_PALETTE,
  DEFAULT_TV_HOME_ROW_ORDER,
  DEFAULT_USER_PREFERENCES,
  DUCK_ASSISTANT_OPENING_WORD_PRESETS,
  Design3CategoryColorKey,
  Design3CategoryColors,
  Design4ColorSelection,
  Design5Config,
  DiscoveredNasDevice,
  DiscoveredNasService,
  DuckAssistantToneStyle,
  GOOGLE_TV_MAX_CHANNELS,
  GoogleTvNativeChannelStatus,
  GoogleTvStateResponse,
  HomeRowKey,
  HomeToggleKey,
  NAS_PROTOCOL_CATALOG,
  NasConnectionConfig,
  NasMediaItem,
  NasProtocolId,
  NasStorageStats,
  NasUser,
  ProfileFolderInfo,
  SmartHomeRemoteState,
  SyncMode,
  ThemePresetId,
  UserPreferences,
  getGoogleTvEligibleRubrics,
  normalizeDesign3CategoryColors,
  normalizeDesign4Colors,
  normalizeDesign5Config,
  normalizeDuckAssistantOpeningWord,
  normalizeDuckAssistantToneStyle,
  normalizeGoogleTvSelectedChannels,
} from '../types/marcente';
import {
  DESIGN4_ACCENT_PRESETS,
  DESIGN4_BASE_PRESETS,
  deriveDesign4Tokens,
} from '../lib/themeDesign4';
import {
  DESIGN5_ACCENT_SWATCHES,
  DESIGN5_TILE_META,
  deriveDesign5Tokens,
  deriveHarmoniousTileColors,
  resolveTileAccessibleColors,
} from '../lib/themeDesign5';
import {
  type BatterySaverStatus,
  normalizeBatterySaverConfig,
  useBatterySaverRuntime,
} from '../lib/batterySaver';
import {
  browseNasDirectoryTree,
  cleanHostOnly,
  discoverAndHydrateBackendFromNasBridge,
  discoverLocalNasDevices,
  fritzBoxDirectLoginWithSession,
  getNasBaseUrl,
  inferMimeTypeFromPath,
  isNativeAndroidShell,
  readAllLocalProvisionedBackends,
  readLocalBridgeCatalog,
  readLocalProvisionedBackendForHost,
  resolvePlayableNasMediaUrl,
  sanitizeNasPortForProtocol,
  saveLocalBridgeCatalog,
  stripEphemeralMediaUrlForCatalog,
  uploadBinaryFileToNasBridge,
  upsertLocalBridgeCatalogItems,
  writeFileToNasBridge,
} from '../lib/nasClient';
import { saveActiveNasProfile } from '../lib/savedNasProfileStore';
import {
  evaluateNasSetupCompleteness,
  isConfirmedStorageBridge,
  isLocalFallbackToken,
  markNasSetupCompleted,
  type NasSetupMissingItem,
  readLocalOnboardingBuffer,
  testAndTransferLocalBufferToNas,
  toNasUserFromBuffer,
  writeLocalOnboardingBuffer,
} from '../lib/localBufferStore';
import {
  estimateCoordinatesFromTimezone,
  evaluateAutoTheme,
  normalizeAutoThemeConfig,
  requestDeviceCoordinates,
} from '../lib/autoTheme';
import { useDeviceDisplay } from '../lib/deviceDisplay';
import {
  EntenPlayerDeviceMode,
  EntenPlayerSettingsPanel,
  formatPlayerSeekDurationLabel,
} from './EntenPlayerSettingsPanel';
import { SmartHomeSection } from './SmartHomeSection';
import type {
  BackupRestoreData,
  DriveBackupFileInfo,
  LocalPreRestoreSnapshot,
  ParsedBackupSummary,
  ProfileBackupPayload,
} from '../lib/googleDriveBackup';
import { AppErrorBanner } from './AppErrorBanner';

const EMPTY_MEDIA_ARRAY: NasMediaItem[] = [];
const PRE_RESTORE_SNAPSHOT_KEY = 'entencenter_pre_restore_snapshot';

type GoogleDriveBackupModule = typeof import('../lib/googleDriveBackup');
let googleDriveBackupModulePromise: Promise<GoogleDriveBackupModule> | null = null;
function loadGoogleDriveBackupModule(): Promise<GoogleDriveBackupModule> {
  if (!googleDriveBackupModulePromise) {
    googleDriveBackupModulePromise = import('../lib/googleDriveBackup');
  }
  return googleDriveBackupModulePromise;
}

function getProfileBackupFileName(username: string): string {
  const safeUsername = username.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `entencenter-profil-${safeUsername}.json`;
}

function formatBackupFileSize(sizeStr?: string | number): string {
  const bytes = typeof sizeStr === 'number' ? sizeStr : Number(sizeStr ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unbekannte Größe';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

function readLocalPreRestoreSnapshotSync(username?: string): LocalPreRestoreSnapshot | null {
  try {
    const raw = window.localStorage.getItem(PRE_RESTORE_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalPreRestoreSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.preferences || !parsed.savedAt) {
      return null;
    }
    if (username && parsed.username && parsed.username.toLowerCase() !== username.toLowerCase()) {
      return null;
    }
    return {
      savedAt: parsed.savedAt,
      username: parsed.username || username || '',
      preferences: parsed.preferences,
      watchlistMediaIds: Array.isArray(parsed.watchlistMediaIds) ? parsed.watchlistMediaIds : [],
      favoriteSeries: Array.isArray(parsed.favoriteSeries) ? parsed.favoriteSeries : [],
      favoriteFilms: Array.isArray(parsed.favoriteFilms) ? parsed.favoriteFilms : [],
      favoritePhotoIds: Array.isArray(parsed.favoritePhotoIds) ? parsed.favoritePhotoIds : [],
      watchHistory: Array.isArray(parsed.watchHistory) ? parsed.watchHistory : [],
    };
  } catch {
    return null;
  }
}

function isDriveAuthExpiredError(err: unknown): boolean {
  return err instanceof Error && err.name === 'GoogleDriveAuthExpiredError';
}

async function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Bitte wähle eine gültige Bilddatei (PNG, JPG oder WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Bilddatei konnte nicht gelesen werden.'));
      image.src = objectUrl;
    });

    const targetSize = 256;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas-Kontext für Bildkomprimierung nicht verfügbar.');
    }

    // Quadratischer Center-Crop auf 256x256
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, ((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.max(0, ((img.naturalHeight || img.height) - side) / 2);

    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const decimals = idx >= 4 ? 2 : idx >= 2 ? 1 : 0;
  return `${value.toFixed(decimals).replace('.', ',')} ${units[idx]}`;
}

interface ProfileViewProps {
  user: NasUser;
  token: string;
  preferences: UserPreferences;
  storage: NasStorageStats | null;
  storageLoading: boolean;
  onRefreshStorage: () => void;
  syncMode: SyncMode;
  lastScanTs: string | null;
  scanningNas: boolean;
  onUpdateSyncMode: (nextMode: SyncMode) => Promise<void> | void;
  onRunNasScan: () => Promise<void> | void;
  onProfileUpdated: (newToken: string, updatedUser: NasUser) => void;
  onPreferencesUpdated: (
    updated: UserPreferences,
    options?: { remoteCommitted?: boolean }
  ) => void;
  onPersistPreferences?: (
    updated: UserPreferences
  ) => Promise<{ ok: boolean; remoteCommitted?: boolean; error?: string }>;
  onRefreshRecommendations?: () => Promise<void> | void;
  libraryItems?: NasMediaItem[];
  smartHomeState?: SmartHomeRemoteState | null;
  onSmartHomeStateChange?: (next: SmartHomeRemoteState) => void;
  batterySaverStatus?: BatterySaverStatus;
  onCollectBackupRestoreData?: () => Promise<BackupRestoreData> | BackupRestoreData;
  onRestoreBackupPayload?: (
    payload: ProfileBackupPayload | LocalPreRestoreSnapshot,
    options?: {
      skipPreSnapshot?: boolean;
      onProgress?: (stepLabel: string, percent: number) => void;
    }
  ) => Promise<{ restoredCategories: string[]; warning?: string | null }>;
  googleTvBlockedRubrics?: HomeRowKey[];
  googleTvDeviceState?: GoogleTvStateResponse | null;
  googleTvNativeStatus?: GoogleTvNativeChannelStatus | null;
  onRequestGoogleTvChannelConfirmation?: (channelKey: HomeRowKey) => void;
  onGoogleTvChannelsUpdated?: (nextChannels: HomeRowKey[]) => void;
}

const THEME_OPTIONS: Array<{
  id: ThemePresetId;
  group: 'design1' | 'design2' | 'design3' | 'design4' | 'design5' | 'daylight';
  name: string;
  description: string;
  bgHex: string;
  surfaceHex: string;
  accentHex: string;
}> = [
  {
    id: 'cinema-amber',
    group: 'design1',
    name: 'Cinema Gold',
    description: 'Kino-Schwarz & warmes Gold',
    bgHex: '#0B0E14',
    surfaceHex: '#121722',
    accentHex: '#FBBF24',
  },
  {
    id: 'nordic-cyan',
    group: 'design1',
    name: 'Nordic Ice',
    description: 'Mitternachtsblau & Polar-Cyan',
    bgHex: '#060D18',
    surfaceHex: '#0F1B2E',
    accentHex: '#38BDF8',
  },
  {
    id: 'emerald-vault',
    group: 'design1',
    name: 'Emerald NAS',
    description: 'Schiefergrün & Smaragd',
    bgHex: '#06100D',
    surfaceHex: '#0E221B',
    accentHex: '#34D399',
  },
  {
    id: 'crimson-premiere',
    group: 'design1',
    name: 'Premiere Crimson',
    description: 'Kino-Anthrazit & Rubin',
    bgHex: '#11090D',
    surfaceHex: '#21131A',
    accentHex: '#FB7185',
  },
  {
    id: 'amethyst-studio',
    group: 'design1',
    name: 'Amethyst Studio',
    description: 'Obsidian & Violett',
    bgHex: '#0B0914',
    surfaceHex: '#171329',
    accentHex: '#A78BFA',
  },
  {
    id: 'silver-glass',
    group: 'design2',
    name: 'Design 2 — Silber Glass',
    description: 'Grau, Silber & Glassy (Frosted Glass)',
    bgHex: '#232832',
    surfaceHex: '#525B6B',
    accentHex: '#E2E8F0',
  },
  {
    id: 'obsidian-gold',
    group: 'design3',
    name: 'Design 3 — Kino Royale',
    description: 'Obsidian, warmes Gold & Kachel-Cockpit',
    bgHex: '#07090E',
    surfaceHex: '#131722',
    accentHex: '#F59E0B',
  },
  {
    id: 'nachtviolett',
    group: 'design4',
    name: 'Design 4 — Nachtviolett',
    description: 'Dunkles Violett & Blau, Smart-TV-optimiert',
    bgHex: '#0E0B1A',
    surfaceHex: '#1A1630',
    accentHex: '#7DA2FF',
  },
  {
    id: 'design5',
    group: 'design5',
    name: 'Design 5 — Kacheln',
    description: 'Frei anordenbares & einfärbbares Kachelraster',
    bgHex: '#0E0B1A',
    surfaceHex: '#1A1630',
    accentHex: '#7DA2FF',
  },
  {
    id: 'light',
    group: 'daylight',
    name: 'Light Mode (Tageslicht)',
    description: 'Helle Oberflächen & klare Lesbarkeit bei Tag',
    bgHex: '#F1F5F9',
    surfaceHex: '#FFFFFF',
    accentHex: '#D97706',
  },
  {
    id: 'high-contrast',
    group: 'daylight',
    name: 'High Contrast (Hochkontrast)',
    description: 'Reinschwarz, scharfe Konturen & Maximal-Kontrast',
    bgHex: '#000000',
    surfaceHex: '#141414',
    accentHex: '#FACC15',
  },
];

const DESIGN_1_THEMES = THEME_OPTIONS.filter((t) => t.group === 'design1');
const DESIGN_2_THEMES = THEME_OPTIONS.filter((t) => t.group === 'design2');
const DESIGN_3_THEMES = THEME_OPTIONS.filter((t) => t.group === 'design3');
const DESIGN_4_THEMES = THEME_OPTIONS.filter((t) => t.group === 'design4');
const DESIGN_5_THEMES = THEME_OPTIONS.filter((t) => t.group === 'design5');
const DAYLIGHT_THEMES = THEME_OPTIONS.filter((t) => t.group === 'daylight');
const NIGHT_DARK_THEMES = THEME_OPTIONS.filter(
  (t) =>
    t.group === 'design1' ||
    t.group === 'design2' ||
    t.group === 'design3' ||
    t.group === 'design4' ||
    t.group === 'design5'
);

const CUSTOM_COLOR_COMPONENTS: Array<{
  key: keyof CustomThemePalette;
  label: string;
  description: string;
}> = [
  {
    key: 'background',
    label: 'Hintergrund',
    description: 'App-Hintergrund & Eingabefelder',
  },
  {
    key: 'sidebar',
    label: 'Seitenleiste & Header',
    description: 'Navigation & Kopfbereich',
  },
  {
    key: 'surface',
    label: 'Karten & Module',
    description: 'Boxen, Modals & Paneele',
  },
  {
    key: 'accent',
    label: 'Akzent & Buttons',
    description: 'Aktive Elemente, Icons & Fortschritt',
  },
  {
    key: 'text',
    label: 'Textfarbe',
    description: 'Haupttexte & Überschriften',
  },
  {
    key: 'border',
    label: 'Rahmen & Linien',
    description: 'Konturen & Trennlinien',
  },
];

const COMPLETE_COLOR_PALETTE: string[] = [
  '#0B0E14',
  '#121722',
  '#1E2229',
  '#334155',
  '#64748B',
  '#94A3B8',
  '#CBD5E1',
  '#F8FAFC',
  '#EF4444',
  '#FB7185',
  '#F97316',
  '#F59E0B',
  '#FBBF24',
  '#EAB308',
  '#84CC16',
  '#22C55E',
  '#34D399',
  '#14B8A6',
  '#06B6D4',
  '#38BDF8',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
];

const HOME_ROW_META: Record<
  HomeRowKey,
  {
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  tv_spotlight: {
    label: 'TV-Spotlight / Weiterschauen',
    description: 'Große TV-Bühne mit direktem Fortsetzen & Details',
    icon: Tv,
  },
  ask_duck: {
    label: 'Frag die Ente',
    description: 'Komplexe KI- & Sprachsuche über das gesamte NAS-Archiv',
    icon: Mic,
  },
  recommendations: {
    label: 'Dein Enten Assistent empfiehlt',
    description: 'KI-Empfehlungen & Spotlight-Slider nach deinem Sehverhalten',
    icon: Sparkles,
  },
  duck_radar: {
    label: 'Enten-Radar',
    description: 'Slider mit Serienstarts, neuen Folgen & Filmstarts',
    icon: Film,
  },
  quick_tiles: {
    label: 'Schnellstart-Rubriken (Design 3)',
    description: 'Schnellstart-Kacheln (Filme, Serien, Watchlist, Musik, …) in Design 3',
    icon: LayoutGrid,
  },
  movie: {
    label: 'Filme',
    description: 'Kino & Dokus direkt vom NAS',
    icon: Film,
  },
  series: {
    label: 'Serien',
    description: 'Serien mit Staffeln & Episoden',
    icon: Tv,
  },
  continue: {
    label: 'Weiterschauen',
    description: 'Angefangene Filme & begonnene Serien',
    icon: PlayCircle,
  },
  recent: {
    label: 'Zuletzt angesehen',
    description: 'Dein aktueller NAS-Wiedergabeverlauf',
    icon: Clock,
  },
  watchlist: {
    label: 'Watchlist',
    description: 'Für später vorgemerkte Filme & Serien',
    icon: Bookmark,
  },
  recently_added: {
    label: 'Zuletzt hinzugefügt',
    description: 'Neu zum NAS-Archiv hinzugefügte Titel & Dateien',
    icon: PlusCircle,
  },
  image: {
    label: 'Bilder',
    description: 'Alle Bilddateien (JPG, PNG, RAW) auf dem NAS',
    icon: ImageIcon,
  },
  music: {
    label: 'Musik',
    description: 'MP3, FLAC & andere Audiodateien auf dem NAS',
    icon: Music,
  },
  video: {
    label: 'Video',
    description: 'Alle Videos außerhalb von Filmen & Serien',
    icon: Video,
  },
  other: {
    label: 'Sonstiges',
    description: 'PDFs, Handbücher, Archive & Dokumente',
    icon: FileText,
  },
};

const DESIGN3_CATEGORY_COLOR_ORDER: Design3CategoryColorKey[] = [
  'movie',
  'series',
  'continue',
  'watchlist',
  'recently_added',
  'recent',
  'image',
  'music',
  'video',
  'other',
];

const design3ColorWithAlpha = (hex: string, alpha: number): string => {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) return `rgba(251, 191, 36, ${alpha})`;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const NAS_PROTOCOL_OPTIONS = NAS_PROTOCOL_CATALOG;

const DEFAULT_NAS_CONNECTION_FORM: NasConnectionConfig = {
  protocol: 'smb',
  host: '',
  port: '445',
  shareOrPath: '/Medien',
  username: '',
  hasSecret: false,
  domainOrWorkgroup: 'WORKGROUP',
  nfsVersion: 'NFSv4.1',
  nfsAuthMode: 'AUTH_SYS',
  sftpAuthMode: 'password',
  ftpsTlsMode: 'explicit',
  apiVendor: 'Synology DSM',
  useTls: true,
  updatedAt: null,
};

const ProfileViewComponent: React.FC<ProfileViewProps> = ({
  user,
  token,
  preferences,
  storage,
  storageLoading,
  onRefreshStorage,
  syncMode,
  lastScanTs,
  scanningNas,
  onUpdateSyncMode,
  onRunNasScan,
  onProfileUpdated,
  onPreferencesUpdated,
  onPersistPreferences,
  onRefreshRecommendations,
  libraryItems = [],
  smartHomeState = null,
  onSmartHomeStateChange,
  batterySaverStatus,
  onCollectBackupRestoreData,
  onRestoreBackupPayload,
  googleTvBlockedRubrics = [],
  googleTvDeviceState = null,
  googleTvNativeStatus = null,
  onRequestGoogleTvChannelConfirmation,
  onGoogleTvChannelsUpdated,
}) => {
  const runtimeBatterySaver = useBatterySaverRuntime();
  const effectiveBatterySaver = batterySaverStatus ?? runtimeBatterySaver;
  const [newUsername, setNewUsername] = useState(user.username);
  const [newDisplayName, setNewDisplayName] = useState(user.displayName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [draggedKey, setDraggedKey] = useState<HomeRowKey | null>(null);
  const [dragOverKey, setDragOverKey] = useState<HomeRowKey | null>(null);
  const [tvDraggedKey, setTvDraggedKey] = useState<HomeRowKey | null>(null);
  const [tvDragOverKey, setTvDragOverKey] = useState<HomeRowKey | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);

  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [driveAuthBusy, setDriveAuthBusy] = useState(false);
  const [driveChecking, setDriveChecking] = useState(false);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveExistingFile, setDriveExistingFile] = useState<DriveBackupFileInfo | null>(null);
  const [driveLastSavedFile, setDriveLastSavedFile] = useState<DriveBackupFileInfo | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    existingFile: DriveBackupFileInfo;
    payload: ProfileBackupPayload;
  } | null>(null);
  const [driveBackupFiles, setDriveBackupFiles] = useState<DriveBackupFileInfo[]>([]);
  const [drivePreparingRestoreId, setDrivePreparingRestoreId] = useState<string | null>(null);
  const [driveRestoring, setDriveRestoring] = useState(false);
  const [driveRestoreProgress, setDriveRestoreProgress] = useState<{
    label: string;
    percent: number;
  } | null>(null);
  const [driveRestoreError, setDriveRestoreError] = useState<unknown>(null);
  const [driveRestoreNotice, setDriveRestoreNotice] = useState<string | null>(null);
  const [driveRestoreRetryTarget, setDriveRestoreRetryTarget] = useState<
    | { kind: 'inspect'; file: DriveBackupFileInfo }
    | { kind: 'apply_drive'; payload: ProfileBackupPayload; summary: ParsedBackupSummary }
    | { kind: 'apply_local'; snapshot: LocalPreRestoreSnapshot }
    | null
  >(null);
  const [pendingRestoreConfirm, setPendingRestoreConfirm] = useState<{
    file: DriveBackupFileInfo;
    payload: ProfileBackupPayload;
    summary: ParsedBackupSummary;
  } | null>(null);
  const [localPreRestoreSnapshot, setLocalPreRestoreSnapshot] =
    useState<LocalPreRestoreSnapshot | null>(null);

  type NasSubSectionKey = 'storage' | 'scan' | 'auth' | 'security';
  const [nasSubOpen, setNasSubOpen] = useState<Record<NasSubSectionKey, boolean>>({
    storage: false,
    scan: false,
    auth: false,
    security: false,
  });
  const toggleNasSub = (key: NasSubSectionKey) => {
    setNasSubOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [nasConn, setNasConn] = useState<NasConnectionConfig>(DEFAULT_NAS_CONNECTION_FORM);
  const [allowedNasProtocols, setAllowedNasProtocols] = useState<NasProtocolId[]>([
    ...ALL_NAS_PROTOCOLS,
  ]);
  const [nasConnSecret, setNasConnSecret] = useState('');
  const [showNasConnSecret, setShowNasConnSecret] = useState(false);
  const [nasFritzExtraSecret, setNasFritzExtraSecret] = useState('');
  const [showNasFritzExtraSecret, setShowNasFritzExtraSecret] = useState(false);
  const [showExtraFritzField, setShowExtraFritzField] = useState(false);
  const [nasConnLoading, setNasConnLoading] = useState(false);
  const [nasConnSaving, setNasConnSaving] = useState(false);
  const [nasConnTesting, setNasConnTesting] = useState(false);
  const [nasConnError, setNasConnError] = useState<string | null>(null);
  const [nasConnNotice, setNasConnNotice] = useState<string | null>(null);
  const [nasDiscoveryScanning, setNasDiscoveryScanning] = useState(false);
  const [nasDiscoveryDevices, setNasDiscoveryDevices] = useState<DiscoveredNasDevice[]>([]);
  const [nasDiscoverySummary, setNasDiscoverySummary] = useState<string | null>(null);
  const [profileFolder, setProfileFolder] = useState<ProfileFolderInfo | null>(null);
  const [profileFolderLoading, setProfileFolderLoading] = useState(false);
  const [profileFolderError, setProfileFolderError] = useState<string | null>(null);
  const [profileFolderNotice, setProfileFolderNotice] = useState<string | null>(null);
  const nasQuickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [nasQuickUploadBusy, setNasQuickUploadBusy] = useState(false);
  const [nasQuickUploadError, setNasQuickUploadError] = useState<string | null>(null);
  const [nasQuickUploadNotice, setNasQuickUploadNotice] = useState<string | null>(null);
  const [initialOnboardingCache] = useState(() => readLocalOnboardingBuffer());
  const [profileSetupDone, setProfileSetupDone] = useState<boolean>(() =>
    Boolean(initialOnboardingCache?.setupCompleted)
  );
  const [profileSetupBusy, setProfileSetupBusy] = useState(false);
  const [profileSetupMissing, setProfileSetupMissing] = useState<NasSetupMissingItem[]>([]);
  const [profileSetupNotice, setProfileSetupNotice] = useState<string | null>(null);
  const [profileSetupError, setProfileSetupError] = useState<string | null>(null);
  const [missingHostInput, setMissingHostInput] = useState<string>(
    () => initialOnboardingCache?.nasConnection?.host || ''
  );
  const [missingUserInput, setMissingUserInput] = useState<string>(
    () => initialOnboardingCache?.nasConnection?.username || ''
  );
  const [missingPassInput, setMissingPassInput] = useState<string>(
    () =>
      initialOnboardingCache?.nasConnection?.fritzPassword ||
      initialOnboardingCache?.nasConnection?.secret ||
      ''
  );
  const [missingDisplayInput, setMissingDisplayInput] = useState<string>(
    () => user.displayName || user.username
  );

  const [duckAssistantMenuOpen, setDuckAssistantMenuOpen] = useState(true);
  const [duckAssistantStyleOpen, setDuckAssistantStyleOpen] = useState(false);
  const [customOpeningWordDraft, setCustomOpeningWordDraft] = useState<string>(() =>
    normalizeDuckAssistantOpeningWord(preferences.duckAssistantOpeningWord)
  );
  const [openCustomPicker, setOpenCustomPicker] = useState<{
    design1: boolean;
    design2: boolean;
    design3: boolean;
    design5: boolean;
  }>({
    design1: preferences.customTheme?.activeFor === 'design1',
    design2: preferences.customTheme?.activeFor === 'design2',
    design3: preferences.customTheme?.activeFor === 'design3',
    design5: preferences.customTheme?.activeFor === 'design5',
  });
  const [hexDrafts, setHexDrafts] = useState<Record<string, string>>({});
  const [openDesign3CategoryColors, setOpenDesign3CategoryColors] = useState(false);
  const [categoryColorDrafts, setCategoryColorDrafts] = useState<Record<string, string>>({});
  const [openDesign4ColorEditor, setOpenDesign4ColorEditor] = useState<boolean>(
    () => preferences.theme === 'nachtviolett' || preferences.tvTheme === 'nachtviolett'
  );
  const [design4Drafts, setDesign4Drafts] = useState<{ accentColor?: string; baseColor?: string }>(
    {}
  );
  const [openDesign5ColorEditor, setOpenDesign5ColorEditor] = useState<boolean>(
    () =>
      preferences.theme === 'design5' ||
      preferences.tvTheme === 'design5' ||
      preferences.customTheme?.activeFor === 'design5'
  );
  const [design5Drafts, setDesign5Drafts] = useState<{ accentColor?: string; baseColor?: string }>(
    {}
  );
  const customSaveTimerRef = useRef<number | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (customSaveTimerRef.current !== null) {
        window.clearTimeout(customSaveTimerRef.current);
      }
    };
  }, []);

  const [googleTvLimitError, setGoogleTvLimitError] = useState<string | null>(null);

  type ProfileSectionKey =
    | 'settings'
    | 'credentials'
    | 'theme'
    | 'homeOrder'
    | 'tvHomeOrder'
    | 'googleTv'
    | 'entenPlayer'
    | 'audio'
    | 'batterySaver'
    | 'smartHome'
    | 'driveBackup'
    | 'nasSettings';
  const [openSections, setOpenSections] = useState<Record<ProfileSectionKey, boolean>>({
    settings: false,
    credentials: false,
    theme: false,
    homeOrder: false,
    tvHomeOrder: false,
    googleTv: false,
    entenPlayer: false,
    audio: false,
    batterySaver: false,
    smartHome: false,
    driveBackup: false,
    nasSettings: false,
  });

  const toggleSection = useCallback((key: ProfileSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleToggleSmartHomeSection = useCallback(() => {
    toggleSection('smartHome');
  }, [toggleSection]);

  const allExpanded = Object.values(openSections).every(Boolean);
  const toggleAllSections = () => {
    const nextState = !allExpanded;
    setOpenSections({
      settings: nextState,
      credentials: nextState,
      theme: nextState,
      homeOrder: nextState,
      tvHomeOrder: nextState,
      googleTv: nextState,
      entenPlayer: nextState,
      audio: nextState,
      batterySaver: nextState,
      smartHome: nextState,
      driveBackup: nextState,
      nasSettings: nextState,
    });
    setNasSubOpen({
      storage: nextState,
      scan: nextState,
      auth: nextState,
      security: nextState,
    });
  };

  const loadNasConnection = useCallback(async () => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const bufConn = readLocalOnboardingBuffer()?.nasConnection;
      if (bufConn) {
        setNasConn({
          protocol: bufConn.protocol,
          host: bufConn.host,
          port: bufConn.port,
          shareOrPath: bufConn.shareOrPath,
          username: bufConn.username,
          hasSecret: Boolean(bufConn.secret),
          domainOrWorkgroup: bufConn.domainOrWorkgroup,
          nfsVersion: bufConn.nfsVersion,
          nfsAuthMode: bufConn.nfsAuthMode,
          sftpAuthMode: bufConn.sftpAuthMode,
          ftpsTlsMode: bufConn.ftpsTlsMode,
          apiVendor: bufConn.apiVendor,
          useTls: bufConn.useTls,
          backendPath: bufConn.backendPath,
          backendProvisioned: bufConn.backendProvisioned,
          storageBridgeMode: bufConn.storageBridgeMode,
          hasFritzSecret: Boolean(bufConn.fritzPassword),
          fritzSidVerifiedAt: bufConn.fritzSidVerifiedAt ?? null,
          updatedAt: null,
        });
        if (bufConn.secret) setNasConnSecret(bufConn.secret);
        if (bufConn.fritzPassword) {
          setNasFritzExtraSecret(bufConn.fritzPassword);
          setShowExtraFritzField(true);
        }
      }
      return;
    }
    setNasConnLoading(true);
    try {
      const res = await fetch('/api/nas/connection', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          connection: NasConnectionConfig;
          allowedProtocols?: NasProtocolId[];
        };
        const allowedList =
          Array.isArray(data.allowedProtocols) && data.allowedProtocols.length > 0
            ? data.allowedProtocols
            : [...ALL_NAS_PROTOCOLS];
        setAllowedNasProtocols(allowedList);
        if (data.connection) {
          const resolvedConn =
            !data.connection.host && !allowedList.includes(data.connection.protocol)
              ? {
                  ...data.connection,
                  protocol: allowedList[0],
                  port:
                    NAS_PROTOCOL_OPTIONS.find((p) => p.id === allowedList[0])?.defaultPort ??
                    data.connection.port,
                  shareOrPath:
                    NAS_PROTOCOL_OPTIONS.find((p) => p.id === allowedList[0])?.defaultPath ??
                    data.connection.shareOrPath,
                }
              : data.connection;
          setNasConn(resolvedConn);
          if (resolvedConn.host?.trim()) {
            void saveActiveNasProfile({
              authMode: 'server',
              serverUrl: getNasBaseUrl(),
              appUsername: user.username,
              appDisplayName: user.displayName,
              nasConnection: resolvedConn,
              preserveExistingSecrets: true,
            });
          }
        }
      }
    } catch {
      // Netzwerkfehler beim Laden still tolerieren
    } finally {
      setNasConnLoading(false);
    }
  }, [token]);

  const resolveProfileBridgeContext = useCallback(() => {
    const buf = readLocalOnboardingBuffer();
    const conn = buf?.nasConnection;
    const provisioned =
      readLocalProvisionedBackendForHost(conn?.host || buf?.serverUrl || '') ??
      readAllLocalProvisionedBackends()[0] ??
      null;
    const host =
      cleanHostOnly(conn?.host) ||
      cleanHostOnly(buf?.serverUrl) ||
      cleanHostOnly(provisioned?.host) ||
      '';
    const pass = conn?.fritzPassword || conn?.secret || '';
    const protocol = conn?.protocol ?? provisioned?.protocol ?? 'fritz_upnp';
    const useTls = protocol === 'smb' ? false : Boolean(conn?.useTls);
    const port = String(
      sanitizeNasPortForProtocol(
        protocol,
        conn?.port || (protocol === 'smb' ? '445' : useTls ? '443' : '80'),
        useTls
      )
    );
    const backendRoot = (
      buf?.syncedBackendPath ||
      conn?.backendPath ||
      provisioned?.backendPath ||
      '/EntenCenter-Backend'
    ).replace(/\/+$/, '');
    const target =
      host && pass
        ? {
            protocol,
            host,
            port,
            shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
            username: (conn?.username || '').trim(),
            password: pass,
            secret: pass,
            fritzPassword: pass,
            domainOrWorkgroup: conn?.domainOrWorkgroup,
            useTls,
          }
        : null;
    return { buf, backendRoot, target };
  }, []);

  const loadProfileFolder = useCallback(async () => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const { buf, backendRoot, target } = resolveProfileBridgeContext();
      const profileDir = `${backendRoot}/profiles`;
      if (!target) {
        setProfileFolder({
          username: user.username,
          nasMountPath: profileDir,
          diskPath: `${profileDir}/${user.username}.json`,
          subfolders: ['config', 'profiles', 'library', 'media', 'wal'],
          exists: Boolean(buf?.nasSyncedAt || buf?.syncedBackendPath),
          writable: Boolean(isConfirmedStorageBridge(buf)),
          createdNow: false,
          createdAt: buf?.createdAt ?? null,
          updatedAt: buf?.nasSyncedAt ?? buf?.updatedAt ?? null,
        });
        setProfileFolderError(null);
        setProfileFolderLoading(false);
        return;
      }
      setProfileFolderLoading(true);
      setProfileFolderError(null);
      try {
        const tree = await browseNasDirectoryTree({
          ...target,
          path: backendRoot,
        });
        const names = new Set((tree.entries ?? []).map((e) => e.name.toLowerCase()));
        setProfileFolder({
          username: user.username,
          nasMountPath: profileDir,
          diskPath: `${profileDir}/${user.username}.json`,
          subfolders: Array.from(names),
          exists: Boolean(tree.ok && (names.has('profiles') || buf?.nasSyncedAt)),
          writable: Boolean(tree.ok),
          createdNow: false,
          createdAt: buf?.createdAt ?? null,
          updatedAt: buf?.nasSyncedAt ?? new Date().toISOString(),
        });
      } catch {
        setProfileFolderError(null);
      } finally {
        setProfileFolderLoading(false);
      }
      return;
    }
    setProfileFolderLoading(true);
    setProfileFolderError(null);
    try {
      const res = await fetch('/api/nas/profile-folder', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { folder?: ProfileFolderInfo; error?: string };
      if (!res.ok || !data.folder) {
        setProfileFolderError(data.error || 'Profilordner auf dem NAS konnte nicht geladen werden.');
        return;
      }
      setProfileFolder(data.folder);
    } catch {
      setProfileFolderError('NAS-Profilordner konnte nicht abgefragt werden.');
    } finally {
      setProfileFolderLoading(false);
    }
  }, [resolveProfileBridgeContext, token, user.username]);

  const handleEnsureProfileFolder = async () => {
    if (!token) return;
    setProfileFolderLoading(true);
    setProfileFolderError(null);
    setProfileFolderNotice(null);
    try {
      if (isLocalFallbackToken(token)) {
        const { backendRoot, target } = resolveProfileBridgeContext();
        if (!target) {
          setProfileFolderError(
            'Kein aktives NAS-Storage-Bridge-Ziel gefunden. Bitte prüfe die NAS-Zugangsdaten.'
          );
          return;
        }
        const profilePayload = {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          fskLimit: user.fskLimit ?? 18,
          avatarUrl: user.avatarUrl ?? null,
          preferences,
          updatedAt: new Date().toISOString(),
        };
        const writeRes = await writeFileToNasBridge({
          ...target,
          targetPath: `${backendRoot}/profiles/${user.username}.json`,
          content: JSON.stringify(profilePayload, null, 2),
          contentType: 'application/json; charset=utf-8',
        });
        if (!writeRes.ok) {
          setProfileFolderError(
            writeRes.error || 'Profildaten konnten nicht in der Storage-Bridge geschrieben werden.'
          );
          return;
        }
        const folderInfo: ProfileFolderInfo = {
          username: user.username,
          nasMountPath: `${backendRoot}/profiles`,
          diskPath: `${backendRoot}/profiles/${user.username}.json`,
          subfolders: ['config', 'profiles', 'library', 'media', 'wal'],
          exists: true,
          writable: true,
          createdNow: false,
          createdAt: user.createdAt ?? null,
          updatedAt: new Date().toISOString(),
        };
        setProfileFolder(folderInfo);
        setProfileFolderNotice(
          `Profilverzeichnis „${folderInfo.nasMountPath}“ über Storage-Bridge geprüft & synchronisiert.`
        );
        return;
      }
      const res = await fetch('/api/nas/profile-folder/ensure', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { folder?: ProfileFolderInfo; error?: string };
      if (!res.ok || !data.folder) {
        setProfileFolderError(data.error || 'Profilordner konnte nicht erstellt werden.');
        return;
      }
      setProfileFolder(data.folder);
      setProfileFolderNotice(
        data.folder.createdNow
          ? `Profilordner „${data.folder.nasMountPath}“ wurde neu auf dem NAS angelegt.`
          : `Profilordner „${data.folder.nasMountPath}“ geprüft und Profildaten synchronisiert.`
      );
    } catch {
      setProfileFolderError('Profilordner auf dem NAS konnte nicht synchronisiert werden.');
    } finally {
      setProfileFolderLoading(false);
    }
  };

  const handleFinishProfileSetupManually = async (forceIgnoreMissing = false) => {
    if (!isLocalFallbackToken(token) || profileSetupBusy) return;
    setProfileSetupBusy(true);
    setProfileSetupError(null);
    setProfileSetupNotice(null);
    try {
      const current = readLocalOnboardingBuffer();
      const { backendRoot, target } = resolveProfileBridgeContext();
      const effectiveHost =
        cleanHostOnly(missingHostInput) ||
        cleanHostOnly(target?.host) ||
        cleanHostOnly(current?.nasConnection?.host) ||
        cleanHostOnly(current?.serverUrl);
      const effectiveUser = (
        missingUserInput ||
        target?.username ||
        current?.nasConnection?.username ||
        ''
      ).trim();
      const effectivePass =
        missingPassInput ||
        target?.fritzPassword ||
        target?.password ||
        current?.nasConnection?.fritzPassword ||
        current?.nasConnection?.secret ||
        '';
      const effectiveDisplay = (missingDisplayInput || user.displayName || user.username).trim();

      let connectionOnline = false;
      let remoteBackendVerified = Boolean(
        profileFolder?.exists ||
          current?.nasSyncedAt ||
          current?.syncedBackendPath ||
          current?.nasConnection?.backendProvisioned
      );
      let resolvedBackend = backendRoot;

      if (current && effectiveHost && effectivePass && !forceIgnoreMissing) {
        const patched = {
          ...current,
          user: {
            ...current.user,
            displayName: effectiveDisplay || current.user.username,
          },
          nasConnection: current.nasConnection
            ? {
                ...current.nasConnection,
                host: effectiveHost,
                username: effectiveUser,
                secret: effectivePass,
                fritzUsername: effectiveUser,
                fritzPassword: effectivePass,
              }
            : {
                protocol: 'fritz_upnp' as const,
                host: effectiveHost,
                port: '80',
                shareOrPath: 'FRITZ.NAS',
                username: effectiveUser,
                secret: effectivePass,
                fritzUsername: effectiveUser,
                fritzPassword: effectivePass,
                useTls: false,
                storageBridgeMode: true,
              },
        };
        const discovered = await discoverAndHydrateBackendFromNasBridge({
          target: {
            protocol: patched.nasConnection.protocol,
            host: effectiveHost,
            port: String(
              sanitizeNasPortForProtocol(
                patched.nasConnection.protocol,
                patched.nasConnection.port || '80',
                Boolean(patched.nasConnection.useTls)
              )
            ),
            shareOrPath:
              patched.nasConnection.protocol === 'fritz_upnp'
                ? 'FRITZ.NAS'
                : patched.nasConnection.shareOrPath || '/',
            username: effectiveUser,
            password: effectivePass,
            secret: effectivePass,
            fritzPassword: effectivePass,
            useTls: Boolean(patched.nasConnection.useTls),
          },
          username: user.username,
          preferredBackendPath: backendRoot,
        }).catch(() => null);

        if (discovered?.found) {
          connectionOnline = true;
          remoteBackendVerified = Boolean(
            discovered.hasProfile || discovered.hasManifest || discovered.hasConfig
          );
          resolvedBackend = discovered.backendPath || backendRoot;
        }

        if (!remoteBackendVerified) {
          const transfer = await testAndTransferLocalBufferToNas({
            buffer: patched,
            overrideServerUrl: patched.serverUrl || effectiveHost,
            overrideFritzCreds: {
              username: effectiveUser || undefined,
              password: effectivePass,
            },
          }).catch(() => null);
          if (transfer?.ok) {
            connectionOnline = true;
            remoteBackendVerified = Boolean(transfer.remoteWriteVerified);
            if (transfer.syncedBackendPath) {
              resolvedBackend = transfer.syncedBackendPath;
            }
          }
        }
      }

      const completeness = evaluateNasSetupCompleteness({
        buffer: current,
        overrideHost: effectiveHost,
        overrideUsername: effectiveUser,
        overridePassword: effectivePass,
        overrideDisplayName: effectiveDisplay,
        overrideBackendPath: resolvedBackend,
        connectionOnline,
        remoteBackendVerified,
      });

      if (!completeness.complete && !forceIgnoreMissing) {
        setProfileSetupMissing(completeness.missing);
        setProfileSetupError(
          `Für den Abschluss fehlen noch ${completeness.missing.length} Angabe(n). Bitte unten ergänzen.`
        );
        return;
      }

      const done = await markNasSetupCompleted({
        buffer: current,
        backendPath: completeness.resolvedBackendPath || resolvedBackend,
        host: completeness.resolvedHost || effectiveHost,
        username: effectiveUser,
        password: effectivePass,
        displayName: effectiveDisplay,
        autoCompleted: false,
      });
      setProfileSetupDone(true);
      setProfileSetupMissing([]);
      if (done.buffer) {
        onProfileUpdated(done.buffer.localToken, toNasUserFromBuffer(done.buffer));
      }
      setProfileSetupNotice(
        `Profileinrichtung abgeschlossen & Bridge-Modus beendet (${completeness.resolvedHost || effectiveHost} · ${completeness.resolvedBackendPath || resolvedBackend}).`
      );
      void loadProfileFolder();
    } finally {
      setProfileSetupBusy(false);
    }
  };

  const handleQuickNasFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setNasQuickUploadBusy(true);
    setNasQuickUploadError(null);
    setNasQuickUploadNotice(null);
    try {
      if (isLocalFallbackToken(token)) {
        const { backendRoot, target } = resolveProfileBridgeContext();
        if (!target) {
          setNasQuickUploadError(
            'Kein Storage-Bridge-Ziel konfiguriert. Bitte zuerst mit FRITZ!NAS / SMB verbinden.'
          );
          return;
        }
        const remotePath = `${backendRoot}/media/${file.name}`;
        const upRes = await uploadBinaryFileToNasBridge({
          target,
          targetPath: remotePath,
          file,
        });
        if (!upRes.ok) {
          setNasQuickUploadError(upRes.error || 'Datei konnte nicht auf das NAS übertragen werden.');
          return;
        }
        const mime = file.type || inferMimeTypeFromPath(file.name);
        const inferredKind = mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('audio/')
            ? 'music'
            : mime.startsWith('video/')
              ? 'movie'
              : 'other';
        const baseItem: NasMediaItem = {
          id: `nas-quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tmdbId: 0,
          tmdbVerified: false,
          title: file.name.replace(/\.[^.]+$/, '') || file.name,
          kind: inferredKind,
          genre: inferredKind === 'movie' ? 'Film' : inferredKind === 'music' ? 'Musik' : 'Medien',
          year: new Date().getFullYear(),
          coverUrl: '',
          synopsis: `Über Profil-Schnellupload in „${remotePath}“ auf dem NAS gespeichert.`,
          codec: mime.split('/')[1]?.toUpperCase() || 'FILE',
          audioTracks: inferredKind === 'image' || inferredKind === 'other' ? [] : ['Deutsch'],
          subtitles: [],
          totalDurationMinutes: inferredKind === 'movie' ? 90 : 5,
          watchedMinutes: 0,
          episodesWatchedCount: 0,
          lastWatchedAt: null,
          addedAt: new Date().toISOString(),
          nasPath: remotePath,
          fileFormat: file.name.split('.').pop()?.toUpperCase() || 'FILE',
          fileSize: `${Math.max(1, Math.round(file.size / 1024))} KB`,
          uploadedFileName: file.name,
          uploadedMimeType: mime,
          uploadedByteSize: file.size,
        };
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(
          upsertLocalBridgeCatalogItems([
            ...readLocalBridgeCatalog(),
            {
              ...baseItem,
              mediaUrl: resolvePlayableNasMediaUrl(baseItem, target, token) ?? undefined,
            },
          ])
        );
        saveLocalBridgeCatalog(cleanCatalog);
        await writeFileToNasBridge({
          ...target,
          targetPath: `${backendRoot}/config/catalog.json`,
          content: JSON.stringify(cleanCatalog, null, 2),
          contentType: 'application/json; charset=utf-8',
        }).catch(() => null);
        setNasQuickUploadNotice(
          `„${file.name}“ über Storage-Bridge direkt auf dem NAS gespeichert (${remotePath}).`
        );
        onRefreshStorage();
        return;
      }
      const res = await fetch('/api/nas/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'application/octet-stream',
          'X-Nas-Filename': encodeURIComponent(file.name),
          'X-Nas-Mime': encodeURIComponent(file.type || 'application/octet-stream'),
          'X-Nas-Title': encodeURIComponent(file.name.replace(/\.[^.]+$/, '')),
        },
        body: file,
      });
      const data = (await res.json()) as { item?: { title?: string; nasPath?: string }; error?: string };
      if (!res.ok || !data.item) {
        setNasQuickUploadError(data.error || 'Datei konnte nicht auf das NAS geschrieben werden.');
        return;
      }
      setNasQuickUploadNotice(
        `„${data.item.title || file.name}“ erfolgreich auf das NAS geschrieben (${data.item.nasPath || '/uploads'}).`
      );
      onRefreshStorage();
    } catch {
      setNasQuickUploadError('Verbindung zum NAS beim Schreibvorgang fehlgeschlagen.');
    } finally {
      setNasQuickUploadBusy(false);
    }
  };

  const nasConnectionLoadedRef = useRef(false);
  const profileFolderLoadedRef = useRef(false);

  useEffect(() => {
    if (openSections.nasSettings || openSections.credentials) {
      if (!nasConnectionLoadedRef.current) {
        nasConnectionLoadedRef.current = true;
        void loadNasConnection();
      }
    }
  }, [loadNasConnection, openSections.credentials, openSections.nasSettings]);

  useEffect(() => {
    if (openSections.nasSettings) {
      if (!profileFolderLoadedRef.current) {
        profileFolderLoadedRef.current = true;
        void loadProfileFolder();
      }
    }
  }, [loadProfileFolder, openSections.nasSettings]);

  const visibleNasProtocolOptions = NAS_PROTOCOL_OPTIONS.filter((p) =>
    allowedNasProtocols.includes(p.id)
  );

  const handleSelectNasProtocol = (nextProtocol: NasProtocolId) => {
    const prevMeta = NAS_PROTOCOL_OPTIONS.find((p) => p.id === nasConn.protocol);
    const nextMeta = NAS_PROTOCOL_OPTIONS.find((p) => p.id === nextProtocol);
    if (!nextMeta) return;
    setNasConnError(null);
    setNasConnNotice(null);
    setNasConn((prev) => {
      const nextHost =
        nextProtocol === 'fritz_upnp'
          ? prev.host.trim() || 'fritz.box'
          : prev.protocol === 'fritz_upnp' && prev.host.trim() === 'fritz.box'
            ? ''
            : prev.host;
      return {
        ...prev,
        protocol: nextProtocol,
        host: nextHost,
        port:
          nextProtocol === 'fritz_upnp' ||
          !prev.port ||
          (prevMeta && prev.port === prevMeta.defaultPort)
            ? nextMeta.defaultPort
            : prev.port,
        shareOrPath:
          nextProtocol === 'fritz_upnp' ||
          !prev.shareOrPath ||
          (prevMeta && prev.shareOrPath === prevMeta.defaultPath)
            ? nextMeta.defaultPath
            : prev.shareOrPath,
        useTls: nextProtocol === 'fritz_upnp' ? false : prev.useTls,
      };
    });
  };

  const handleSaveNasConnection = async (
    e: React.FormEvent,
    clearSecret = false
  ) => {
    e.preventDefault();
    setNasConnError(null);
    setNasConnNotice(null);
    const isFritzUpnp = nasConn.protocol === 'fritz_upnp';
    const effectiveHost = nasConn.host.trim() || (isFritzUpnp ? 'fritz.box' : '');
    if (!effectiveHost) {
      setNasConnError('Bitte gib eine NAS-IP-Adresse, einen Hostnamen oder eine Server-URL ein.');
      return;
    }

    if (isLocalFallbackToken(token)) {
      const currentBuf = readLocalOnboardingBuffer();
      if (currentBuf) {
        const nextSecret = clearSecret ? '' : nasConnSecret;
        const nextFritzExtra = clearSecret ? '' : nasFritzExtraSecret;
        const backendRoot = (nasConn.backendPath || currentBuf.nasConnection?.backendPath || '/FRITZ/EntenCenter-Backend').replace(/\/+$/, '');
        const safePort = String(
          sanitizeNasPortForProtocol(
            nasConn.protocol,
            nasConn.port.trim() || (isFritzUpnp ? (nasConn.useTls ? '443' : '80') : '445'),
            Boolean(nasConn.useTls)
          )
        );
        const nextConnPayload = {
          protocol: nasConn.protocol,
          host: effectiveHost,
          port: safePort,
          shareOrPath: nasConn.shareOrPath.trim() || (isFritzUpnp ? '/FRITZ' : '/Medien'),
          username: nasConn.username.trim(),
          secret: nextSecret,
          fritzPassword: nextFritzExtra || undefined,
          domainOrWorkgroup: nasConn.domainOrWorkgroup,
          nfsVersion: nasConn.nfsVersion,
          nfsAuthMode: nasConn.nfsAuthMode,
          sftpAuthMode: nasConn.sftpAuthMode,
          ftpsTlsMode: nasConn.ftpsTlsMode,
          apiVendor: nasConn.apiVendor,
          useTls: nasConn.protocol === 'smb' ? false : Boolean(nasConn.useTls),
          backendPath: backendRoot,
          backendProvisioned: nasConn.backendProvisioned ?? true,
          storageBridgeMode: true,
        };
        writeLocalOnboardingBuffer({
          ...currentBuf,
          nasConnection: nextConnPayload,
          updatedAt: new Date().toISOString(),
        });
        void saveActiveNasProfile({
          authMode: 'bridge',
          serverUrl: currentBuf.serverUrl || getNasBaseUrl(),
          appUsername: user.username,
          appDisplayName: user.displayName,
          nasConnection: nextConnPayload,
          syncedBackendPath: backendRoot,
          fritzHost: isFritzUpnp ? effectiveHost : undefined,
          fritzUsername: nextConnPayload.username,
          fritzPassword: nextFritzExtra || (isFritzUpnp ? nextSecret : undefined),
          fritzUseTls: isFritzUpnp ? nextConnPayload.useTls : undefined,
          clearSecrets: clearSecret,
          preserveExistingSecrets: !clearSecret,
        });
        setNasConn((prev) => ({
          ...prev,
          host: effectiveHost,
          hasSecret: Boolean(nextSecret),
          hasFritzSecret: Boolean(nextFritzExtra),
          updatedAt: new Date().toISOString(),
        }));
        const effectivePass = nextFritzExtra || nextSecret;
        if (!clearSecret && effectivePass) {
          setNasConnSaving(true);
          try {
            const writeRes = await writeFileToNasBridge({
              protocol: nextConnPayload.protocol,
              host: effectiveHost,
              port: nextConnPayload.port,
              shareOrPath: nextConnPayload.protocol === 'fritz_upnp' ? 'FRITZ.NAS' : nextConnPayload.shareOrPath,
              username: nextConnPayload.username,
              password: effectivePass,
              fritzPassword: effectivePass,
              useTls: nextConnPayload.useTls,
              targetPath: `${backendRoot}/config/nas-connection.json`,
              content: JSON.stringify(
                {
                  ...nextConnPayload,
                  secret: undefined,
                  fritzPassword: undefined,
                  updatedAt: new Date().toISOString(),
                },
                null,
                2
              ),
              contentType: 'application/json; charset=utf-8',
            });
            if (writeRes.ok) {
              setNasConnNotice(
                `NAS- & FRITZ!Box-Konfiguration direkt auf ${effectiveHost} (${writeRes.filePath}) und in der Storage-Bridge gespeichert.`
              );
            } else {
              setNasConnError(
                writeRes.error || 'Zugangsdaten lokal gepuffert, aber direktes Schreiben auf das NAS fehlgeschlagen.'
              );
            }
          } finally {
            setNasConnSaving(false);
          }
          return;
        }
        setNasConnNotice(
          clearSecret
            ? 'Gespeicherte NAS-/FRITZ!Box-Passwörter wurden aus dem Puffer entfernt.'
            : 'NAS- & FRITZ!Box-Zugangsdaten wurden lokal in der Storage-Bridge gespeichert.'
        );
        return;
      }
    }

    setNasConnSaving(true);
    try {
      const res = await fetch('/api/nas/connection', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          protocol: nasConn.protocol,
          host: effectiveHost,
          port: nasConn.port.trim() || (isFritzUpnp ? '49000' : ''),
          shareOrPath: nasConn.shareOrPath.trim() || (isFritzUpnp ? '/MediaServer' : '/'),
          username: nasConn.username.trim(),
          secret: clearSecret ? undefined : nasConnSecret,
          clearSecret,
          fritzPassword:
            clearSecret
              ? undefined
              : !isFritzUpnp && nasFritzExtraSecret
                ? nasFritzExtraSecret
                : undefined,
          domainOrWorkgroup: nasConn.domainOrWorkgroup,
          nfsVersion: nasConn.nfsVersion,
          nfsAuthMode: nasConn.nfsAuthMode,
          sftpAuthMode: nasConn.sftpAuthMode,
          ftpsTlsMode: nasConn.ftpsTlsMode,
          apiVendor: nasConn.apiVendor,
          useTls: Boolean(nasConn.useTls),
        }),
      });
      const data = (await res.json()) as {
        connection?: NasConnectionConfig;
        allowedProtocols?: NasProtocolId[];
        error?: string;
      };
      if (!res.ok || !data.connection) {
        setNasConnError(data.error || 'NAS-Anmeldedaten konnten nicht gespeichert werden.');
        return;
      }
      if (Array.isArray(data.allowedProtocols) && data.allowedProtocols.length > 0) {
        setAllowedNasProtocols(data.allowedProtocols);
      }
      const submittedSecret = clearSecret ? '' : nasConnSecret;
      const submittedFritzSecret = clearSecret
        ? ''
        : !isFritzUpnp && nasFritzExtraSecret
          ? nasFritzExtraSecret
          : isFritzUpnp
            ? nasConnSecret
            : '';
      setNasConn(data.connection);
      void saveActiveNasProfile({
        authMode: 'server',
        serverUrl: getNasBaseUrl(),
        appUsername: user.username,
        appDisplayName: user.displayName,
        nasConnection: {
          ...data.connection,
          secret: submittedSecret,
          fritzPassword: submittedFritzSecret || undefined,
          fritzUsername: data.connection.username,
        },
        fritzHost: isFritzUpnp ? data.connection.host : undefined,
        fritzUsername: data.connection.username,
        fritzPassword: submittedFritzSecret || undefined,
        fritzUseTls: isFritzUpnp ? data.connection.useTls : undefined,
        clearSecrets: clearSecret,
        preserveExistingSecrets: !clearSecret,
      });
      setNasConnSecret('');
      setNasFritzExtraSecret('');
      setNasConnNotice(
        clearSecret
          ? 'Gespeichertes NAS-Passwort/Token wurde entfernt.'
          : 'NAS- & FRITZ!Box-Anmeldedaten wurden verschlüsselt im NAS-Vault gespeichert.'
      );
    } catch {
      setNasConnError('Verbindung zum NAS-Server fehlgeschlagen.');
    } finally {
      setNasConnSaving(false);
    }
  };

  const handleTestNasConnection = async () => {
    setNasConnError(null);
    setNasConnNotice(null);
    setNasConnTesting(true);
    const isFritzUpnp = nasConn.protocol === 'fritz_upnp';
    const effectiveHost = nasConn.host.trim() || (isFritzUpnp ? 'fritz.box' : '');
    try {
      // Im lokalen Storage-Bridge-Modus (Android APK ohne :3000) direkt gegen die FRITZ!Box testen
      if (
        isLocalFallbackToken(token) ||
        (isNativeAndroidShell() && (isFritzUpnp || Boolean(nasFritzExtraSecret.trim())))
      ) {
        const directRes = await fritzBoxDirectLoginWithSession({
          host: effectiveHost,
          port: String(
            sanitizeNasPortForProtocol(
              'fritz_upnp',
              nasConn.port.trim() || (nasConn.useTls ? '443' : '80'),
              Boolean(nasConn.useTls)
            )
          ),
          useTls: Boolean(nasConn.useTls),
          username: nasConn.username.trim(),
          password: isFritzUpnp ? nasConnSecret : nasFritzExtraSecret || nasConnSecret,
          allowLocalSelfSignedTls: true,
          forceRefresh: true,
          verifyBrowseTree: true,
        });
        if (directRes.ok) {
          const folderCount = directRes.browseTree?.entries?.length ?? 0;
          setNasConnNotice(
            `FRITZ!Box Challenge-Response Login OK (SID ${directRes.sidPreview || 'aktiv'} · ${
              directRes.httpsFallbackToHttp
                ? 'HTTP-Fallback :80'
                : `${(directRes.effectiveScheme || 'http').toUpperCase()}:${directRes.effectivePort || 80}`
            }${folderCount > 0 ? ` · ${folderCount} NAS-Ordner erreichbar` : ''}).`
          );
          if (isLocalFallbackToken(token)) return;
        } else if (isLocalFallbackToken(token)) {
          setNasConnError(
            directRes.requiresAuth && !(isFritzUpnp ? nasConnSecret : nasFritzExtraSecret || nasConnSecret)
              ? 'Bitte gib das Feld „Passwort für die FRITZ!Box“ ein, bevor auf FRITZ!NAS zugegriffen wird.'
              : directRes.error || 'FRITZ!Box-Verbindungsprüfung fehlgeschlagen.'
          );
          return;
        }
      }

      const res = await fetch('/api/nas/connection/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          protocol: nasConn.protocol,
          host: effectiveHost,
          port: String(
            sanitizeNasPortForProtocol(
              nasConn.protocol,
              nasConn.port.trim() || (isFritzUpnp ? '49000' : ''),
              Boolean(nasConn.useTls)
            )
          ),
          username: nasConn.username.trim(),
          secret: nasConnSecret,
          fritzPassword: !isFritzUpnp && nasFritzExtraSecret ? nasFritzExtraSecret : undefined,
          nfsAuthMode: nasConn.nfsAuthMode,
          ftpsTlsMode: nasConn.ftpsTlsMode,
          useTls: Boolean(nasConn.useTls),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setNasConnError(data.error || 'Verbindungsprüfung fehlgeschlagen.');
        return;
      }
      setNasConnNotice(
        `${data.message ?? 'Verbindung erfolgreich geprüft.'}${
          data.latencyMs ? ` (${data.latencyMs} ms)` : ''
        }`
      );
    } catch {
      setNasConnError('NAS-Verbindungstest konnte nicht durchgeführt werden.');
    } finally {
      setNasConnTesting(false);
    }
  };

  const handleRunNasNetworkDiscovery = async () => {
    setNasDiscoveryScanning(true);
    setNasDiscoverySummary(null);
    setNasConnError(null);
    try {
      const result = await discoverLocalNasDevices({ includeSubnetProbe: true });
      setNasDiscoveryDevices(result.devices);
      setNasDiscoverySummary(result.summary);
    } catch {
      setNasDiscoverySummary('Netzwerk-Discovery (mDNS/Bonjour) fehlgeschlagen.');
    } finally {
      setNasDiscoveryScanning(false);
    }
  };

  const applyDiscoveredNasToForm = (
    device: DiscoveredNasDevice,
    chosenService?: DiscoveredNasService
  ) => {
    const svc =
      chosenService ??
      device.services.find((s) => s.protocol !== 'entencenter') ??
      device.services[0];
    let nextProtocol: NasProtocolId =
      svc && svc.protocol !== 'entencenter' ? svc.protocol : device.suggestedProtocol;
    if (!allowedNasProtocols.includes(nextProtocol) && allowedNasProtocols.length > 0) {
      nextProtocol = allowedNasProtocols[0];
    }
    const meta = NAS_PROTOCOL_CATALOG.find((p) => p.id === nextProtocol);
    const vendorMap: Record<DiscoveredNasDevice['vendor'], NasConnectionConfig['apiVendor']> = {
      EntenCenter: 'Synology DSM',
      Synology: 'Synology DSM',
      QNAP: 'QNAP QTS',
      TrueNAS: 'TrueNAS Scale',
      Unraid: 'Unraid',
      OpenMediaVault: 'OpenMediaVault',
      'Western Digital': 'Western Digital',
      'FRITZ!Box': 'Synology DSM',
      'Standard NAS': 'Synology DSM',
    };

    setNasConn((prev) => ({
      ...prev,
      protocol: nextProtocol,
      host: device.ip || device.hostname,
      port: svc?.port || meta?.defaultPort || device.port || '',
      shareOrPath: svc?.path || device.suggestedShareOrPath || meta?.defaultPath || '/Medien',
      useTls:
        nextProtocol === 'fritz_upnp'
          ? false
          : svc?.scheme
            ? svc.scheme === 'https'
            : prev.useTls,
      apiVendor: vendorMap[device.vendor] ?? prev.apiVendor,
    }));
    setNasConnNotice(
      `Erkanntes NAS "${device.name}" (${device.ip}:${svc?.port || device.port || meta?.defaultPort || '445'}) in das Formular übernommen.`
    );
  };

  useEffect(() => {
    setNewUsername(user.username);
    setNewDisplayName(user.displayName);
  }, [user.username, user.displayName]);

  useEffect(() => {
    if (!openSections.driveBackup) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    void loadGoogleDriveBackupModule().then((mod) => {
      if (cancelled) return;
      unsubscribe = mod.subscribeGoogleAuth((fbUser, inMemoryToken) => {
        setGoogleUser(fbUser);
        setGoogleAccessToken(inMemoryToken);
        if (!inMemoryToken) {
          setDriveExistingFile(null);
        }
      });
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [openSections.driveBackup]);

  const refreshDriveFileStatus = useCallback(
    async (accessToken: string) => {
      setDriveChecking(true);
      setDriveError(null);
      try {
        const mod = await loadGoogleDriveBackupModule();
        const [found, allFiles] = await Promise.all([
          mod.findProfileBackupFile(accessToken, user.username),
          mod.listProfileBackupFiles(accessToken, user.username).catch(() => [] as DriveBackupFileInfo[]),
        ]);
        setDriveExistingFile(found);
        const merged = allFiles.length > 0 ? allFiles : found ? [found] : [];
        setDriveBackupFiles(merged);
      } catch (err) {
        if (isDriveAuthExpiredError(err)) {
          setGoogleAccessToken(null);
          setDriveExistingFile(null);
          setDriveBackupFiles([]);
          setDriveError(err instanceof Error ? err.message : 'Google-Drive-Sitzung abgelaufen.');
        } else {
          setDriveError(
            err instanceof Error
              ? err.message
              : 'Status auf Google Drive konnte nicht geprüft werden.'
          );
        }
      } finally {
        setDriveChecking(false);
      }
    },
    [user.username]
  );

  useEffect(() => {
    if (!openSections.driveBackup) return;
    setLocalPreRestoreSnapshot(readLocalPreRestoreSnapshotSync(user.username));
    if (googleAccessToken) {
      void refreshDriveFileStatus(googleAccessToken);
    } else {
      setDriveBackupFiles([]);
    }
  }, [googleAccessToken, openSections.driveBackup, refreshDriveFileStatus, user.username]);

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAvatarBusy(true);
    setAvatarError(null);
    setAvatarNotice(null);
    try {
      const compressedDataUrl = await resizeImageToAvatarDataUrl(file);
      if (isLocalFallbackToken(token)) {
        const updatedUser: NasUser = { ...user, avatarUrl: compressedDataUrl };
        const { buf, backendRoot, target } = resolveProfileBridgeContext();
        if (buf) {
          writeLocalOnboardingBuffer({
            ...buf,
            user: {
              ...buf.user,
              ...updatedUser,
              role: 'admin',
              password: buf.user.password,
            },
            updatedAt: new Date().toISOString(),
          });
        }
        if (target) {
          await writeFileToNasBridge({
            ...target,
            targetPath: `${backendRoot}/profiles/${updatedUser.username}.json`,
            content: JSON.stringify(
              { ...updatedUser, updatedAt: new Date().toISOString() },
              null,
              2
            ),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
        }
        onProfileUpdated(token, updatedUser);
        setAvatarNotice(
          target
            ? 'Profilbild aktualisiert und über Storage-Bridge auf dem NAS gespeichert.'
            : 'Profilbild lokal aktualisiert.'
        );
        return;
      }
      const res = await fetch('/api/nas/profile/avatar', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ avatarUrl: compressedDataUrl }),
      });
      const data = (await res.json()) as { error?: string; user?: NasUser };
      if (!res.ok || !data.user) {
        setAvatarError(data.error || 'Profilbild konnte nicht auf dem NAS gespeichert werden.');
        return;
      }
      onProfileUpdated(token, data.user);
      setAvatarNotice('Profilbild aktualisiert und zentral auf dem NAS gespeichert.');
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'Profilbild konnte nicht verarbeitet werden.'
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setAvatarError(null);
    setAvatarNotice(null);
    try {
      if (isLocalFallbackToken(token)) {
        const updatedUser: NasUser = { ...user, avatarUrl: null };
        const { buf, backendRoot, target } = resolveProfileBridgeContext();
        if (buf) {
          writeLocalOnboardingBuffer({
            ...buf,
            user: {
              ...buf.user,
              ...updatedUser,
              role: 'admin',
              password: buf.user.password,
            },
            updatedAt: new Date().toISOString(),
          });
        }
        if (target) {
          await writeFileToNasBridge({
            ...target,
            targetPath: `${backendRoot}/profiles/${updatedUser.username}.json`,
            content: JSON.stringify(
              { ...updatedUser, updatedAt: new Date().toISOString() },
              null,
              2
            ),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
        }
        onProfileUpdated(token, updatedUser);
        setAvatarNotice('Profilbild entfernt. Es wird wieder der Initial-Avatar verwendet.');
        return;
      }
      const res = await fetch('/api/nas/profile/avatar', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ avatarUrl: null }),
      });
      const data = (await res.json()) as { error?: string; user?: NasUser };
      if (!res.ok || !data.user) {
        setAvatarError(data.error || 'Profilbild konnte nicht entfernt werden.');
        return;
      }
      onProfileUpdated(token, data.user);
      setAvatarNotice('Profilbild entfernt. Es wird wieder der Initial-Avatar verwendet.');
    } catch {
      setAvatarError('Verbindung zum NAS beim Entfernen des Profilbilds fehlgeschlagen.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleGoogleConnect = async () => {
    setDriveAuthBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const mod = await loadGoogleDriveBackupModule();
      const { user: fbUser, accessToken } = await mod.signInWithGoogleForDrive();
      setGoogleUser(fbUser);
      setGoogleAccessToken(accessToken);
      setDriveNotice(
        `Mit Google-Konto ${fbUser.email || fbUser.displayName || ''} verbunden.`
      );
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setDriveError('Google-Anmeldung wurde abgebrochen.');
      } else {
        setDriveError(
          err instanceof Error ? err.message : 'Google-Anmeldung für Drive fehlgeschlagen.'
        );
      }
    } finally {
      setDriveAuthBusy(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setDriveAuthBusy(true);
    setDriveError(null);
    setDriveNotice(null);
    try {
      const mod = await loadGoogleDriveBackupModule();
      await mod.signOutGoogleForDrive();
      setGoogleUser(null);
      setGoogleAccessToken(null);
      setDriveExistingFile(null);
      setDriveLastSavedFile(null);
      setPendingOverwrite(null);
    } finally {
      setDriveAuthBusy(false);
    }
  };

  const collectNasSummaryForBackup = async (): Promise<ProfileBackupPayload['nasSummary']> => {
    const headers = { Authorization: `Bearer ${token}` };
    let watchlistTitles: string[] = [];
    let watchedTitlesCount = 0;
    let favoriteSeries: string[] = [];

    if (isLocalFallbackToken(token)) {
      const items = readLocalBridgeCatalog();
      watchlistTitles = items.filter((i) => i.inWatchlist).map((i) => i.title);
      watchedTitlesCount = items.filter((i) => (i.watchedMinutes ?? 0) > 0).length;
      return {
        watchlistCount: watchlistTitles.length,
        watchlistTitles,
        favoriteSeries,
        watchedTitlesCount,
      };
    }

    try {
      const [libRes, calRes] = await Promise.all([
        fetch('/api/nas/library', { headers }),
        fetch('/api/nas/calendar', { headers }),
      ]);
      if (libRes.ok) {
        const libData = (await libRes.json()) as {
          items?: Array<{ title: string; inWatchlist?: boolean; watchedMinutes?: number }>;
        };
        const items = libData.items ?? [];
        watchlistTitles = items.filter((i) => i.inWatchlist).map((i) => i.title);
        watchedTitlesCount = items.filter((i) => (i.watchedMinutes ?? 0) > 0).length;
      }
      if (calRes.ok) {
        const calData = (await calRes.json()) as {
          releases?: Array<{ seriesTitle: string; favorite?: { isFavorite?: boolean } }>;
        };
        favoriteSeries = Array.from(
          new Set(
            (calData.releases ?? [])
              .filter((r) => r.favorite?.isFavorite)
              .map((r) => r.seriesTitle)
          )
        );
      }
    } catch {
      // Fallback mit leeren Zusammenfassungsfeldern
    }

    return {
      watchlistCount: watchlistTitles.length,
      watchlistTitles,
      favoriteSeries,
      watchedTitlesCount,
    };
  };

  const handleManualDriveBackup = async () => {
    if (!googleAccessToken) {
      setDriveError('Bitte verbinde dich zuerst mit Google, um auf Google Drive zu speichern.');
      return;
    }

    setDriveSaving(true);
    setDriveError(null);
    setDriveNotice(null);

    const mod = await loadGoogleDriveBackupModule();
    try {
      const [nasSummary, restoreData, existingFile] = await Promise.all([
        collectNasSummaryForBackup(),
        onCollectBackupRestoreData ? Promise.resolve(onCollectBackupRestoreData()) : Promise.resolve(undefined),
        mod.findProfileBackupFile(googleAccessToken, user.username),
      ]);
      const payload = mod.buildProfileBackupPayload(user, preferences, nasSummary, restoreData);

      if (existingFile) {
        setDriveExistingFile(existingFile);
        setPendingOverwrite({ existingFile, payload });
        return;
      }

      const created = await mod.uploadProfileBackupFile(googleAccessToken, payload);
      setDriveExistingFile(created);
      setDriveLastSavedFile(created);
      setDriveNotice(
        `Profilinformationen als „${created.name}“ erfolgreich auf Google Drive gespeichert.`
      );
      void refreshDriveFileStatus(googleAccessToken);
    } catch (err) {
      if (isDriveAuthExpiredError(err)) {
        mod.clearInMemoryDriveToken();
        setGoogleAccessToken(null);
        setDriveExistingFile(null);
      }
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Speichern auf Google Drive fehlgeschlagen.'
      );
    } finally {
      setDriveSaving(false);
    }
  };

  const handleConfirmOverwriteDriveBackup = async () => {
    if (!pendingOverwrite || !googleAccessToken) return;
    const { existingFile, payload } = pendingOverwrite;

    setDriveSaving(true);
    setDriveError(null);
    setDriveNotice(null);

    const mod = await loadGoogleDriveBackupModule();
    try {
      const updated = await mod.uploadProfileBackupFile(
        googleAccessToken,
        payload,
        existingFile.id
      );
      setPendingOverwrite(null);
      setDriveExistingFile(updated);
      setDriveLastSavedFile(updated);
      setDriveNotice(
        `Bestehende Datei „${updated.name}“ erfolgreich auf Google Drive aktualisiert.`
      );
      void refreshDriveFileStatus(googleAccessToken);
    } catch (err) {
      setPendingOverwrite(null);
      if (isDriveAuthExpiredError(err)) {
        mod.clearInMemoryDriveToken();
        setGoogleAccessToken(null);
        setDriveExistingFile(null);
      }
      setDriveError(
        err instanceof Error
          ? err.message
          : 'Überschreiben auf Google Drive fehlgeschlagen.'
      );
    } finally {
      setDriveSaving(false);
    }
  };

  const handleInspectDriveBackupForRestore = async (file: DriveBackupFileInfo) => {
    const mod = await loadGoogleDriveBackupModule();
    if (!googleAccessToken) {
      setDriveRestoreError(new mod.GoogleDriveAuthExpiredError());
      return;
    }
    setDrivePreparingRestoreId(file.id);
    setDriveRestoreError(null);
    setDriveRestoreNotice(null);
    setDriveRestoreRetryTarget({ kind: 'inspect', file });
    try {
      const rawJson = await mod.downloadProfileBackupFile(googleAccessToken, file.id);
      const parsed = mod.parseAndValidateProfileBackup(rawJson);
      if (!parsed.ok) {
        setDriveRestoreError(new Error(parsed.error));
        return;
      }
      setDriveRestoreRetryTarget(null);
      setPendingRestoreConfirm({
        file,
        payload: parsed.payload,
        summary: parsed.summary,
      });
    } catch (err) {
      if (isDriveAuthExpiredError(err)) {
        mod.clearInMemoryDriveToken();
        setGoogleAccessToken(null);
        setDriveExistingFile(null);
        setDriveBackupFiles([]);
      }
      setDriveRestoreError(err);
    } finally {
      setDrivePreparingRestoreId(null);
    }
  };

  const handleConfirmRestoreDriveBackup = async () => {
    if (!pendingRestoreConfirm || !onRestoreBackupPayload) return;
    const { payload, summary, file } = pendingRestoreConfirm;
    setDriveRestoring(true);
    setDriveRestoreError(null);
    setDriveRestoreNotice(null);
    setDriveRestoreRetryTarget({ kind: 'apply_drive', payload, summary });
    setDriveRestoreProgress({
      label: 'Aktuellen Stand lokal zwischensichern…',
      percent: 15,
    });
    try {
      const result = await onRestoreBackupPayload(payload, {
        skipPreSnapshot: false,
        onProgress: (stepLabel, percent) => {
          setDriveRestoreProgress({ label: stepLabel, percent });
        },
      });
      setLocalPreRestoreSnapshot(readLocalPreRestoreSnapshotSync(user.username));
      setPendingRestoreConfirm(null);
      setDriveRestoreRetryTarget(null);
      setDriveRestoreProgress(null);
      const catText =
        result.restoredCategories.length > 0
          ? result.restoredCategories.join(', ')
          : 'Einstellungen';
      setDriveRestoreNotice(
        `Backup „${file.name}“ erfolgreich wiederhergestellt (${catText}).${
          result.warning ? ` Hinweis: ${result.warning}` : ''
        }`
      );
    } catch (err) {
      setDriveRestoreProgress(null);
      setDriveRestoreError(err);
    } finally {
      setDriveRestoring(false);
    }
  };

  const handleRestoreLocalPreSnapshot = async () => {
    const snap = readLocalPreRestoreSnapshotSync(user.username);
    if (!snap || !onRestoreBackupPayload) return;
    setDriveRestoring(true);
    setDriveRestoreError(null);
    setDriveRestoreNotice(null);
    setDriveRestoreRetryTarget({ kind: 'apply_local', snapshot: snap });
    setDriveRestoreProgress({
      label: 'Vorherigen lokalen Sicherungsstand einspielen…',
      percent: 25,
    });
    try {
      const result = await onRestoreBackupPayload(snap, {
        skipPreSnapshot: true,
        onProgress: (stepLabel, percent) => {
          setDriveRestoreProgress({ label: stepLabel, percent });
        },
      });
      setDriveRestoreRetryTarget(null);
      setDriveRestoreProgress(null);
      setDriveRestoreNotice(
        `Vorheriger lokaler Stand vom ${new Date(snap.savedAt).toLocaleString('de-DE')} erfolgreich wiederhergestellt (${result.restoredCategories.join(', ')}).`
      );
    } catch (err) {
      setDriveRestoreProgress(null);
      setDriveRestoreError(err);
    } finally {
      setDriveRestoring(false);
    }
  };

  const handleRetryDriveRestore = async () => {
    if (!driveRestoreRetryTarget) return;
    if (driveRestoreRetryTarget.kind === 'inspect') {
      await handleInspectDriveBackupForRestore(driveRestoreRetryTarget.file);
    } else if (driveRestoreRetryTarget.kind === 'apply_drive') {
      if (onRestoreBackupPayload) {
        setPendingRestoreConfirm({
          file:
            driveBackupFiles.find((f) => f.name.includes(driveRestoreRetryTarget.payload.profile.username)) ??
            driveBackupFiles[0] ?? {
              id: 'retry',
              name: getProfileBackupFileName(driveRestoreRetryTarget.payload.profile.username || user.username),
            },
          payload: driveRestoreRetryTarget.payload,
          summary: driveRestoreRetryTarget.summary,
        });
        await handleConfirmRestoreDriveBackup();
      }
    } else if (driveRestoreRetryTarget.kind === 'apply_local') {
      await handleRestoreLocalPreSnapshot();
    }
  };

  const handleReset = () => {
    setNewUsername(user.username);
    setNewDisplayName(user.displayName);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanedUsername = newUsername
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');

    if (cleanedUsername.length < 2) {
      setError(
        'Der Benutzername muss mindestens 2 gültige Zeichen (a–z, 0–9, _ oder -) enthalten.'
      );
      return;
    }

    if (!currentPassword) {
      setError('Bitte gib zur Bestätigung dein aktuelles Passwort ein.');
      return;
    }

    if (newPassword.length > 0 && newPassword.length < 4) {
      setError('Das neue Passwort muss mindestens 4 Zeichen lang sein.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Das neue Passwort und die Bestätigung stimmen nicht überein.');
      return;
    }

    setSaving(true);
    try {
      if (isLocalFallbackToken(token)) {
        const { buf, backendRoot, target } = resolveProfileBridgeContext();
        if (buf?.user?.password && currentPassword !== buf.user.password) {
          setError('Das eingegebene aktuelle Passwort stimmt nicht.');
          return;
        }
        const updatedUser: NasUser = {
          ...user,
          username: cleanedUsername,
          displayName: newDisplayName.trim() || cleanedUsername,
        };
        if (buf) {
          writeLocalOnboardingBuffer({
            ...buf,
            user: {
              ...buf.user,
              ...updatedUser,
              role: 'admin',
              password: newPassword.length > 0 ? newPassword : buf.user.password,
            },
            updatedAt: new Date().toISOString(),
          });
        }
        let nasWritten = false;
        if (target) {
          const writeRes = await writeFileToNasBridge({
            ...target,
            targetPath: `${backendRoot}/profiles/${updatedUser.username}.json`,
            content: JSON.stringify(
              {
                ...updatedUser,
                updatedAt: new Date().toISOString(),
              },
              null,
              2
            ),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
          nasWritten = Boolean(writeRes?.ok);
        }
        onProfileUpdated(token, updatedUser);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setSuccessMessage(
          nasWritten
            ? 'Profildaten erfolgreich aktualisiert und über Storage-Bridge auf dem NAS gesichert.'
            : 'Profildaten erfolgreich aktualisiert.'
        );
        return;
      }
      const res = await fetch('/api/nas/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword,
          newUsername: cleanedUsername,
          newDisplayName: newDisplayName.trim(),
          newPassword: newPassword.length > 0 ? newPassword : undefined,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        token?: string;
        user?: NasUser;
      };

      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Profiländerungen konnten nicht auf dem NAS gespeichert werden.');
        return;
      }

      const changedParts: string[] = [];
      if (data.user.username !== user.username) {
        changedParts.push(`Benutzername auf „${data.user.username}“`);
      }
      if (data.user.displayName !== user.displayName) {
        changedParts.push(`Anzeigename auf „${data.user.displayName}“`);
      }
      if (newPassword.length > 0) {
        changedParts.push('Passwort');
      }

      onProfileUpdated(data.token, data.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      setSuccessMessage(
        changedParts.length > 0
          ? `Gespeichert: ${changedParts.join(', ')} erfolgreich auf dem NAS aktualisiert.`
          : 'Profildaten erfolgreich bestätigt und auf dem NAS gesichert.'
      );
    } catch {
      setError('Verbindung zum zentralen EntenCenter NAS nicht möglich.');
    } finally {
      setSaving(false);
    }
  };

  const persistPreferences = async (nextPrefs: UserPreferences, noticeText: string) => {
    const stampedPrefs: UserPreferences = {
      ...nextPrefs,
      updatedAt: new Date().toISOString(),
    };
    // Sofort lokal anwenden für unmittelbares visuelles Feedback
    onPreferencesUpdated(stampedPrefs, { remoteCommitted: false });
    setPrefsError(null);
    if (onPersistPreferences) {
      setSavingPrefs(true);
      try {
        const result = await onPersistPreferences(stampedPrefs);
        if (result.remoteCommitted) {
          onPreferencesUpdated(stampedPrefs, { remoteCommitted: true });
          setPrefsNotice(`${noticeText} (Auf NAS & Gerät gespeichert)`);
        } else if (result.ok) {
          setPrefsNotice(`${noticeText} (Lokal auf diesem Gerät gespeichert)`);
        } else {
          setPrefsError(
            result.error ||
              'Einstellungen lokal gespeichert, konnten aber aktuell nicht auf dem NAS gesichert werden.'
          );
        }
      } catch {
        setPrefsError(
          'Einstellungen lokal gespeichert — NAS ist beim Speichern aktuell nicht erreichbar.'
        );
      } finally {
        setSavingPrefs(false);
      }
      return;
    }
    if (isLocalFallbackToken(token)) {
      const { backendRoot, target } = resolveProfileBridgeContext();
      if (target) {
        const safeBridgeUser =
          user.username.trim().toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
        setSavingPrefs(true);
        try {
          const bridgeRes = await writeFileToNasBridge({
            ...target,
            targetPath: `${backendRoot}/config/preferences-${safeBridgeUser}.json`,
            content: JSON.stringify(stampedPrefs, null, 2),
            contentType: 'application/json; charset=utf-8',
          });
          if (!bridgeRes?.ok) {
            setPrefsError(
              'Einstellungen lokal gespeichert, konnten aber aktuell nicht in die NAS Storage-Bridge geschrieben werden.'
            );
            return;
          }
          onPreferencesUpdated(stampedPrefs, { remoteCommitted: true });
          setPrefsNotice(`${noticeText} (Auf NAS & Gerät gespeichert)`);
        } catch {
          setPrefsError(
            'Einstellungen lokal gespeichert — NAS Storage-Bridge ist aktuell nicht erreichbar.'
          );
        } finally {
          setSavingPrefs(false);
        }
      } else {
        setPrefsNotice(`${noticeText} (Lokal auf diesem Gerät gespeichert)`);
      }
      return;
    }
    setSavingPrefs(true);
    try {
      const res = await fetch('/api/nas/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(stampedPrefs),
      });
      if (!res.ok) {
        setPrefsError('Einstellungen konnten nicht auf dem NAS gespeichert werden.');
        return;
      }
      const saved = (await res.json()) as UserPreferences;
      onPreferencesUpdated(saved, { remoteCommitted: true });
      setPrefsNotice(noticeText);
    } catch {
      setPrefsError('Verbindung zum NAS beim Speichern der Darstellung fehlgeschlagen.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const customThemeSettings: CustomThemeSettings = {
    activeFor: preferences.customTheme?.activeFor ?? 'none',
    design1: {
      ...DEFAULT_DESIGN1_CUSTOM_PALETTE,
      ...(preferences.customTheme?.design1 ?? {}),
    },
    design2: {
      ...DEFAULT_DESIGN2_CUSTOM_PALETTE,
      ...(preferences.customTheme?.design2 ?? {}),
    },
    design3: {
      ...DEFAULT_DESIGN3_CUSTOM_PALETTE,
      ...(preferences.customTheme?.design3 ?? {}),
    },
    design5: {
      ...DEFAULT_DESIGN5_CUSTOM_PALETTE,
      ...(preferences.customTheme?.design5 ?? {}),
    },
  };

  const autoThemeConfig: AutoThemeConfig = normalizeAutoThemeConfig(
    preferences.autoTheme ?? DEFAULT_AUTO_THEME_CONFIG,
    preferences.theme
  );
  const autoThemeEval = evaluateAutoTheme(autoThemeConfig, new Date(), preferences.theme);

  const batterySaverConfig: BatterySaverConfig = normalizeBatterySaverConfig(
    preferences.batterySaver ?? DEFAULT_BATTERY_SAVER_CONFIG
  );

  const handleUpdateBatterySaver = (
    patch: Partial<BatterySaverConfig>,
    noticeText: string
  ) => {
    const nextConfig = normalizeBatterySaverConfig({
      ...batterySaverConfig,
      ...patch,
    });
    void persistPreferences(
      {
        ...preferences,
        batterySaver: nextConfig,
      },
      noticeText
    );
  };

  const handleUpdateAutoTheme = (
    patch: Partial<AutoThemeConfig>,
    noticeText: string
  ) => {
    const nextAuto = normalizeAutoThemeConfig(
      {
        ...autoThemeConfig,
        ...patch,
      },
      preferences.theme
    );
    void persistPreferences(
      {
        ...preferences,
        autoTheme: nextAuto,
      },
      noticeText
    );
  };

  const handleSelectAutoThemeMode = async (mode: AutoThemeMode) => {
    setGeoError(null);
    setGeoNotice(null);
    const modeLabel =
      mode === 'time'
        ? 'Automatische Theme-Umschaltung nach Systemzeit aktiviert.'
        : mode === 'location'
          ? 'Automatische Theme-Umschaltung nach Gerätestandort (Sonnenauf-/-untergang) aktiviert.'
          : 'Automatische Theme-Umschaltung deaktiviert (manuelle Auswahl aktiv).';

    const baseNext: AutoThemeConfig = normalizeAutoThemeConfig(
      {
        ...autoThemeConfig,
        mode,
      },
      preferences.theme
    );

    if (mode === 'location' && (baseNext.latitude === null || baseNext.longitude === null)) {
      await persistPreferences(
        {
          ...preferences,
          autoTheme: baseNext,
        },
        modeLabel
      );
      void handleDetectDeviceLocation(baseNext);
      return;
    }

    void persistPreferences(
      {
        ...preferences,
        autoTheme: baseNext,
      },
      modeLabel
    );
  };

  const handleDetectDeviceLocation = async (overrideBase?: AutoThemeConfig) => {
    setGeoError(null);
    setGeoNotice(null);
    setGeoBusy(true);
    const activeBase = overrideBase ?? autoThemeConfig;
    try {
      const coords = await requestDeviceCoordinates();
      const updatedAuto = normalizeAutoThemeConfig(
        {
          ...activeBase,
          mode: 'location',
          latitude: coords.latitude,
          longitude: coords.longitude,
          locationLabel: coords.locationLabel,
          lastLocationUpdatedAt: new Date().toISOString(),
        },
        preferences.theme
      );
      const evalRes = evaluateAutoTheme(updatedAuto, new Date(), preferences.theme);
      setGeoNotice(
        `Position erkannt (${coords.latitude.toFixed(2)}°, ${coords.longitude.toFixed(2)}°${
          coords.accuracyMeters ? ` · ±${coords.accuracyMeters} m` : ''
        }). Sonnenaufgang: ${evalRes.sunriseLabel || '—'} · Sonnenuntergang: ${
          evalRes.sunsetLabel || '—'
        }.`
      );
      void persistPreferences(
        {
          ...preferences,
          autoTheme: updatedAuto,
        },
        'Gerätestandort für automatische Tag/Nacht-Umschaltung gespeichert.'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Standort konnte nicht ermittelt werden. Zeitzonen-Schätzung bleibt aktiv.';
      setGeoError(msg);
    } finally {
      setGeoBusy(false);
    }
  };

  const handleApplyTimezoneFallbackCoords = () => {
    setGeoError(null);
    const fallback = estimateCoordinatesFromTimezone();
    const updatedAuto = normalizeAutoThemeConfig(
      {
        ...autoThemeConfig,
        mode: 'location',
        latitude: fallback.latitude,
        longitude: fallback.longitude,
        locationLabel: fallback.locationLabel,
        lastLocationUpdatedAt: new Date().toISOString(),
      },
      preferences.theme
    );
    const evalRes = evaluateAutoTheme(updatedAuto, new Date(), preferences.theme);
    setGeoNotice(
      `${fallback.locationLabel} übernommen. Sonnenaufgang ca. ${evalRes.sunriseLabel || '—'} · Sonnenuntergang ca. ${evalRes.sunsetLabel || '—'}.`
    );
    void persistPreferences(
      {
        ...preferences,
        autoTheme: updatedAuto,
      },
      'Zeitzonen-Standort für Sonnenstand-Automatik gespeichert.'
    );
  };

  const resolveBaseThemeForTarget = (
    target: 'design1' | 'design2' | 'design3' | 'design5'
  ): ThemePresetId => {
    if (target === 'design5') return 'design5';
    if (target === 'design3') return 'obsidian-gold';
    if (target === 'design2') return 'silver-glass';
    return DESIGN_1_THEMES.some((t) => t.id === preferences.theme)
      ? preferences.theme
      : 'cinema-amber';
  };

  const handleSelectTheme = (themeId: ThemePresetId) => {
    const label = THEME_OPTIONS.find((t) => t.id === themeId)?.name ?? themeId;
    const nextAuto =
      autoThemeConfig.mode !== 'off'
        ? { ...autoThemeConfig, mode: 'off' as const }
        : autoThemeConfig;
    void persistPreferences(
      {
        ...preferences,
        theme: themeId,
        autoTheme: nextAuto,
        customTheme: {
          ...customThemeSettings,
          activeFor: 'none',
        },
      },
      `Design „${label}“ manuell aktiviert und gespeichert.`
    );
  };

  const handleSelectTvTheme = (tvThemeId: ThemePresetId | null) => {
    if (!tvThemeId) {
      void persistPreferences(
        {
          ...preferences,
          tvTheme: null,
        },
        'Android TV & Google TV übernehmen jetzt wieder das allgemeine Design.'
      );
      return;
    }
    const label = THEME_OPTIONS.find((t) => t.id === tvThemeId)?.name ?? tvThemeId;
    void persistPreferences(
      {
        ...preferences,
        tvTheme: tvThemeId,
      },
      `Design für Android TV & Google TV auf „${label}“ gesetzt und gespeichert.`
    );
  };

  const scheduleCustomPrefsPersist = (nextPrefs: UserPreferences, noticeText: string) => {
    onPreferencesUpdated(nextPrefs);
    setPrefsError(null);
    if (customSaveTimerRef.current !== null) {
      window.clearTimeout(customSaveTimerRef.current);
    }
    customSaveTimerRef.current = window.setTimeout(() => {
      customSaveTimerRef.current = null;
      void persistPreferences(nextPrefs, noticeText);
    }, 260);
  };

  const handleActivateCustomDesign = (
    target: 'design1' | 'design2' | 'design3' | 'design5'
  ) => {
    setOpenCustomPicker((prev) => ({ ...prev, [target]: true }));
    const nextTheme = resolveBaseThemeForTarget(target);
    const label =
      target === 'design5'
        ? 'Design 5 (Kacheln)'
        : target === 'design3'
          ? 'Design 3 (Kino Royale)'
          : target === 'design2'
            ? 'Design 2 (Glassy)'
            : 'Design 1';
    const nextAuto =
      autoThemeConfig.mode !== 'off'
        ? { ...autoThemeConfig, mode: 'off' as const }
        : autoThemeConfig;
    void persistPreferences(
      {
        ...preferences,
        theme: nextTheme,
        autoTheme: nextAuto,
        customTheme: {
          ...customThemeSettings,
          activeFor: target,
        },
      },
      `${label} · Freie Farbauswahl aktiviert und gespeichert.`
    );
  };

  const handleUpdateCustomColor = (
    target: 'design1' | 'design2' | 'design3' | 'design5',
    key: keyof CustomThemePalette,
    rawHex: string,
    immediate = false
  ) => {
    const cleaned = rawHex.trim().toUpperCase();
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    const draftKey = `${target}_${key}`;

    if (!/^#[0-9A-F]{6}$/.test(normalized)) {
      setHexDrafts((prev) => ({ ...prev, [draftKey]: rawHex }));
      return;
    }

    setHexDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[draftKey];
      return copy;
    });

    const nextTheme = resolveBaseThemeForTarget(target);
    const existingTargetPalette =
      target === 'design5'
        ? (customThemeSettings.design5 ?? DEFAULT_DESIGN5_CUSTOM_PALETTE)
        : customThemeSettings[target];
    const nextPrefs: UserPreferences = {
      ...preferences,
      theme: nextTheme,
      customTheme: {
        ...customThemeSettings,
        activeFor: target,
        [target]: {
          ...existingTargetPalette,
          [key]: normalized,
        },
      },
    };

    const componentLabel =
      CUSTOM_COLOR_COMPONENTS.find((item) => item.key === key)?.label ?? 'Komponente';
    const designLabel =
      target === 'design5'
        ? 'Design 5'
        : target === 'design3'
          ? 'Design 3'
          : target === 'design2'
            ? 'Design 2'
            : 'Design 1';
    const noticeText = `${designLabel}: Farbe für „${componentLabel}“ (${normalized}) gespeichert.`;

    if (immediate) {
      if (customSaveTimerRef.current !== null) {
        window.clearTimeout(customSaveTimerRef.current);
        customSaveTimerRef.current = null;
      }
      void persistPreferences(nextPrefs, noticeText);
    } else {
      scheduleCustomPrefsPersist(nextPrefs, noticeText);
    }
  };

  const handleResetCustomColors = (
    target: 'design1' | 'design2' | 'design3' | 'design5'
  ) => {
    const defaultPalette =
      target === 'design5'
        ? DEFAULT_DESIGN5_CUSTOM_PALETTE
        : target === 'design3'
          ? DEFAULT_DESIGN3_CUSTOM_PALETTE
          : target === 'design2'
            ? DEFAULT_DESIGN2_CUSTOM_PALETTE
            : DEFAULT_DESIGN1_CUSTOM_PALETTE;
    setHexDrafts((prev) => {
      const next = { ...prev };
      for (const comp of CUSTOM_COLOR_COMPONENTS) {
        delete next[`${target}_${comp.key}`];
      }
      return next;
    });

    const nextTheme = resolveBaseThemeForTarget(target);
    const label =
      target === 'design5'
        ? 'Design 5'
        : target === 'design3'
          ? 'Design 3'
          : target === 'design2'
            ? 'Design 2'
            : 'Design 1';
    void persistPreferences(
      {
        ...preferences,
        theme: nextTheme,
        customTheme: {
          ...customThemeSettings,
          activeFor: target,
          [target]: { ...defaultPalette },
        },
      },
      `${label}: Standardfarben für freie Farbauswahl wiederhergestellt.`
    );
  };

  const resolvedDesign3CategoryColors: Design3CategoryColors = useMemo(
    () => normalizeDesign3CategoryColors(preferences.design3CategoryColors),
    [preferences.design3CategoryColors]
  );

  const handleUpdateDesign3CategoryColor = (
    key: Design3CategoryColorKey,
    rawHex: string,
    immediate = false
  ) => {
    const cleaned = rawHex.trim().toUpperCase();
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;

    if (!/^#[0-9A-F]{6}$/.test(normalized)) {
      setCategoryColorDrafts((prev) => ({ ...prev, [key]: rawHex }));
      return;
    }

    setCategoryColorDrafts((prev) => {
      if (!(key in prev)) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });

    const nextColors: Design3CategoryColors = {
      ...resolvedDesign3CategoryColors,
      [key]: normalized,
    };

    const nextPrefs: UserPreferences = {
      ...preferences,
      design3CategoryColors: nextColors,
    };

    const catLabel = HOME_ROW_META[key]?.label ?? key;
    const noticeText = `Design 3 Rubrikfarbe für „${catLabel}“ (${normalized}) gespeichert.`;

    if (immediate) {
      if (customSaveTimerRef.current !== null) {
        window.clearTimeout(customSaveTimerRef.current);
        customSaveTimerRef.current = null;
      }
      void persistPreferences(nextPrefs, noticeText);
    } else {
      scheduleCustomPrefsPersist(nextPrefs, noticeText);
    }
  };

  const handleResetDesign3CategoryColors = () => {
    setCategoryColorDrafts({});
    void persistPreferences(
      {
        ...preferences,
        design3CategoryColors: { ...DEFAULT_DESIGN3_CATEGORY_COLORS },
      },
      'Design 3: Standard-Rubrikfarben wiederhergestellt.'
    );
  };

  const resolvedDesign4Colors: Design4ColorSelection = useMemo(
    () => normalizeDesign4Colors(preferences.design4Colors),
    [preferences.design4Colors]
  );
  const design4Tokens = useMemo(
    () => deriveDesign4Tokens(resolvedDesign4Colors),
    [resolvedDesign4Colors]
  );

  const handleUpdateDesign4Color = (
    field: 'accentColor' | 'baseColor',
    rawHex: string,
    immediate = false
  ) => {
    const cleaned = rawHex.trim().toUpperCase();
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;

    if (!/^#[0-9A-F]{6}$/.test(normalized)) {
      setDesign4Drafts((prev) => ({ ...prev, [field]: rawHex }));
      return;
    }

    setDesign4Drafts((prev) => {
      if (!(field in prev)) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });

    const nextDesign4Colors = normalizeDesign4Colors({
      ...resolvedDesign4Colors,
      [field]: normalized,
    });

    const nextPrefs: UserPreferences = {
      ...preferences,
      design4Colors: nextDesign4Colors,
    };

    const fieldLabel = field === 'accentColor' ? 'Akzentfarbe' : 'Dunkle Grundfarbe';
    const noticeText = `Design 4 ${fieldLabel} (${normalized}) gespeichert.`;

    if (immediate) {
      if (customSaveTimerRef.current !== null) {
        window.clearTimeout(customSaveTimerRef.current);
        customSaveTimerRef.current = null;
      }
      void persistPreferences(nextPrefs, noticeText);
    } else {
      scheduleCustomPrefsPersist(nextPrefs, noticeText);
    }
  };

  const handleResetDesign4Colors = () => {
    setDesign4Drafts({});
    void persistPreferences(
      {
        ...preferences,
        design4Colors: { ...DEFAULT_DESIGN4_COLORS },
      },
      'Design 4: Standardfarben (#7DA2FF / #0E0B1A) wiederhergestellt.'
    );
  };

  const resolvedDesign5Config: Design5Config = useMemo(
    () => normalizeDesign5Config(preferences.design5Config ?? DEFAULT_DESIGN5_CONFIG),
    [preferences.design5Config]
  );
  const design5Tokens = useMemo(
    () =>
      deriveDesign5Tokens(
        resolvedDesign5Config,
        customThemeSettings.activeFor === 'design5'
          ? (customThemeSettings.design5 ?? DEFAULT_DESIGN5_CUSTOM_PALETTE)
          : null
      ),
    [resolvedDesign5Config, customThemeSettings.activeFor, customThemeSettings.design5]
  );

  const handleUpdateDesign5Color = (
    field: 'accentColor' | 'baseColor',
    rawHex: string,
    immediate = false
  ) => {
    const cleaned = rawHex.trim().toUpperCase();
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    if (!/^#[0-9A-F]{6}$/.test(normalized)) {
      setDesign5Drafts((prev) => ({ ...prev, [field]: rawHex }));
      return;
    }

    setDesign5Drafts((prev) => {
      if (!(field in prev)) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });

    const updatedBase = field === 'baseColor' ? normalized : resolvedDesign5Config.baseColor;
    const updatedAccent = field === 'accentColor' ? normalized : resolvedDesign5Config.accentColor;
    const harmoniousMap = resolvedDesign5Config.autoColorize
      ? deriveHarmoniousTileColors(updatedBase, updatedAccent)
      : null;

    const nextConfig: Design5Config = normalizeDesign5Config({
      ...resolvedDesign5Config,
      [field]: normalized,
      tiles: harmoniousMap
        ? resolvedDesign5Config.tiles.map((t) => ({
            ...t,
            color: harmoniousMap[t.id] ?? t.color,
          }))
        : resolvedDesign5Config.tiles,
      updatedAt: new Date().toISOString(),
    });

    const nextPrefs: UserPreferences = {
      ...preferences,
      design5Config: nextConfig,
    };

    const fieldLabel = field === 'accentColor' ? 'Akzentfarbe' : 'Grundfarbe';
    const noticeText = `Design 5 ${fieldLabel} (${normalized}) gespeichert.`;

    if (immediate) {
      if (customSaveTimerRef.current !== null) {
        window.clearTimeout(customSaveTimerRef.current);
        customSaveTimerRef.current = null;
      }
      void persistPreferences(nextPrefs, noticeText);
    } else {
      scheduleCustomPrefsPersist(nextPrefs, noticeText);
    }
  };

  const handleToggleDesign5AutoColorize = () => {
    const nextAuto = !resolvedDesign5Config.autoColorize;
    const harmoniousMap = nextAuto
      ? deriveHarmoniousTileColors(
          resolvedDesign5Config.baseColor,
          resolvedDesign5Config.accentColor
        )
      : null;
    const nextConfig: Design5Config = normalizeDesign5Config({
      ...resolvedDesign5Config,
      autoColorize: nextAuto,
      tiles: harmoniousMap
        ? resolvedDesign5Config.tiles.map((t) => ({
            ...t,
            color: harmoniousMap[t.id] ?? t.color,
          }))
        : resolvedDesign5Config.tiles,
      updatedAt: new Date().toISOString(),
    });
    void persistPreferences(
      {
        ...preferences,
        design5Config: nextConfig,
      },
      nextAuto
        ? 'Design 5: Kacheln harmonisch passend zur Grundfarbe eingefärbt.'
        : 'Design 5: Automatisches Einfärben deaktiviert (einzelne Kachelfarben bleiben frei).'
    );
  };

  const handleResetDesign5Colors = () => {
    setDesign5Drafts({});
    const nextConfig: Design5Config = normalizeDesign5Config({
      ...resolvedDesign5Config,
      baseColor: DEFAULT_DESIGN5_CONFIG.baseColor,
      accentColor: DEFAULT_DESIGN5_CONFIG.accentColor,
      autoColorize: false,
      tiles: resolvedDesign5Config.tiles.map((t) => {
        const def = DEFAULT_DESIGN5_CONFIG.tiles.find((dt) => dt.id === t.id);
        return def ? { ...t, color: def.color } : t;
      }),
      updatedAt: new Date().toISOString(),
    });
    void persistPreferences(
      {
        ...preferences,
        design5Config: nextConfig,
        customTheme: {
          ...customThemeSettings,
          design5: { ...DEFAULT_DESIGN5_CUSTOM_PALETTE },
        },
      },
      'Design 5: Standardfarben wiederhergestellt.'
    );
  };

  const normalizeHomeOrderList = (
    rawOrder?: HomeRowKey[],
    allowTvSpotlight = false
  ): HomeRowKey[] => {
    const baseOrder = allowTvSpotlight
      ? DEFAULT_TV_HOME_ROW_ORDER
      : DEFAULT_USER_PREFERENCES.homeSectionOrder;
    const valid = new Set<HomeRowKey>(baseOrder);
    const seen = new Set<HomeRowKey>();
    const list: HomeRowKey[] = [];
    for (const key of rawOrder ?? []) {
      if (valid.has(key) && !seen.has(key)) {
        seen.add(key);
        list.push(key);
      }
    }
    const prependMissing: HomeRowKey[] = [];
    for (const fallbackKey of baseOrder) {
      if (!seen.has(fallbackKey)) {
        seen.add(fallbackKey);
        if (fallbackKey === 'tv_spotlight') {
          prependMissing.unshift(fallbackKey);
          continue;
        }
        if (fallbackKey === 'ask_duck' || fallbackKey === 'recommendations') {
          prependMissing.push(fallbackKey);
          continue;
        }
        if (fallbackKey === 'duck_radar') {
          const recIdx = list.indexOf('recommendations');
          if (recIdx >= 0) {
            list.splice(recIdx + 1, 0, fallbackKey);
            continue;
          }
          prependMissing.push(fallbackKey);
          continue;
        }
        if (fallbackKey === 'quick_tiles') {
          const radarIdx = list.indexOf('duck_radar');
          if (radarIdx >= 0) {
            list.splice(radarIdx + 1, 0, fallbackKey);
            continue;
          }
          const recIdx = list.indexOf('recommendations');
          if (recIdx >= 0) {
            list.splice(recIdx + 1, 0, fallbackKey);
            continue;
          }
          prependMissing.push(fallbackKey);
          continue;
        }
        if (fallbackKey === 'recently_added') {
          const wlIdx = list.indexOf('watchlist');
          if (wlIdx >= 0) {
            list.splice(wlIdx + 1, 0, fallbackKey);
            continue;
          }
        }
        list.push(fallbackKey);
      }
    }
    if (prependMissing.length > 0) {
      list.unshift(...prependMissing);
    }
    return list;
  };

  const normalizedHomeOrder: HomeRowKey[] = useMemo(
    () => normalizeHomeOrderList(preferences.homeSectionOrder, false),
    [preferences.homeSectionOrder]
  );

  const hiddenHomeSections: HomeToggleKey[] = preferences.hiddenHomeSections ?? [];
  const hiddenHomeSet = useMemo(
    () => new Set<HomeToggleKey>(hiddenHomeSections),
    [hiddenHomeSections]
  );

  const hasCustomTvHomeOrder =
    (Array.isArray(preferences.tvHomeSectionOrder) && preferences.tvHomeSectionOrder.length > 0) ||
    Array.isArray(preferences.tvHiddenHomeSections);
  const normalizedTvHomeOrder: HomeRowKey[] = useMemo(
    () =>
      normalizeHomeOrderList(
        preferences.tvHomeSectionOrder && preferences.tvHomeSectionOrder.length > 0
          ? preferences.tvHomeSectionOrder
          : normalizedHomeOrder,
        true
      ),
    [preferences.tvHomeSectionOrder, normalizedHomeOrder]
  );
  const tvHiddenHomeSections: HomeToggleKey[] = Array.isArray(preferences.tvHiddenHomeSections)
    ? preferences.tvHiddenHomeSections
    : hiddenHomeSections;
  const tvHiddenHomeSet = useMemo(
    () => new Set<HomeToggleKey>(tvHiddenHomeSections),
    [tvHiddenHomeSections]
  );
  const duckAssistantEnabled = preferences.duckAssistantEnabled !== false;
  const duckAssistantToneStyle = normalizeDuckAssistantToneStyle(
    preferences.duckAssistantToneStyle
  );
  const duckAssistantOpeningWord = normalizeDuckAssistantOpeningWord(
    preferences.duckAssistantOpeningWord
  );

  useEffect(() => {
    setCustomOpeningWordDraft(duckAssistantOpeningWord);
  }, [duckAssistantOpeningWord]);

  const duckAssistantToneLabel =
    duckAssistantToneStyle === 'factual'
      ? 'Sachlich auf Daten bezogen'
      : duckAssistantToneStyle === 'empathetic'
        ? 'Empathisch & unterstützend'
        : 'Witzig & humorvoll';

  const showHomeCategoryTabs = preferences.showHomeCategoryTabs === true;
  const showHomeFilterSearch = preferences.showHomeFilterSearch === true;
  const showHeaderDpadIndicator = preferences.showHeaderDpadIndicator === true;
  const tvBackLongPressMode: 'off' | 'fast' =
    preferences.tvBackLongPressMode === 'fast' ? 'fast' : 'off';

  const handleToggleHomeCategoryTabs = () => {
    const nextValue = !showHomeCategoryTabs;
    void persistPreferences(
      {
        ...preferences,
        showHomeCategoryTabs: nextValue,
      },
      nextValue
        ? 'Rubrikenauswahl oben auf der Startseite eingeblendet.'
        : 'Rubrikenauswahl oben auf der Startseite ausgeblendet.'
    );
  };

  const handleToggleHomeFilterSearch = () => {
    const nextValue = !showHomeFilterSearch;
    void persistPreferences(
      {
        ...preferences,
        showHomeFilterSearch: nextValue,
      },
      nextValue
        ? 'Suche, Genre-Filter & Sortierung auf der Startseite eingeblendet.'
        : 'Suche, Genre-Filter & Sortierung auf der Startseite ausgeblendet.'
    );
  };

  const handleToggleDuckAssistantEnabled = () => {
    const nextEnabled = !duckAssistantEnabled;
    void persistPreferences(
      {
        ...preferences,
        duckAssistantEnabled: nextEnabled,
      },
      nextEnabled
        ? 'Enten-Assistent eingeschaltet: „Frag die Ente“ und „Dein Enten Assistent empfiehlt“ werden auf der Startseite wieder angezeigt.'
        : 'Enten-Assistent ausgeschaltet: Alle KI-Felder und Enten-Assistent-Felder wurden auf der Startseite ausgeblendet.'
    );
  };

  const handleSelectDuckAssistantToneStyle = async (nextTone: DuckAssistantToneStyle) => {
    const label =
      nextTone === 'factual'
        ? 'Sachlich auf Daten bezogen'
        : nextTone === 'empathetic'
          ? 'Empathisch & unterstützend'
          : 'Witzig & humorvoll';
    await persistPreferences(
      {
        ...preferences,
        duckAssistantToneStyle: nextTone,
      },
      `Antwortstil des Enten-Assistenten auf „${label}“ umgestellt.`
    );
    void onRefreshRecommendations?.();
  };

  const handleApplyDuckAssistantOpeningWord = async (rawWord: string) => {
    const normalized = normalizeDuckAssistantOpeningWord(rawWord);
    setCustomOpeningWordDraft(normalized);
    await persistPreferences(
      {
        ...preferences,
        duckAssistantOpeningWord: normalized,
      },
      normalized
        ? `Anfangswort des Enten-Assistenten auf „${normalized}“ eingestellt.`
        : 'Anfangswort deaktiviert – der Analysetext startet direkt.'
    );
    void onRefreshRecommendations?.();
  };

  const handleToggleHeaderDpadIndicator = () => {
    const nextEnabled = !showHeaderDpadIndicator;
    void persistPreferences(
      {
        ...preferences,
        showHeaderDpadIndicator: nextEnabled,
      },
      nextEnabled
        ? 'D-Pad-Anzeige in der oberen Leiste aktiviert.'
        : 'D-Pad-Anzeige in der oberen Leiste deaktiviert.'
    );
  };

  const handleToggleTvBackLongPressMode = () => {
    const nextMode: 'off' | 'fast' = tvBackLongPressMode === 'fast' ? 'off' : 'fast';
    void persistPreferences(
      {
        ...preferences,
        tvBackLongPressMode: nextMode,
      },
      nextMode === 'off'
        ? 'TV-Zurück-Taste reagiert ab sofort direkt beim Klick ohne Wartezeit.'
        : 'Schneller TV-Langdruck (280 ms) für Sprung zur Startseite aktiviert.'
    );
  };

  const handleToggleHomeSectionVisibility = (key: HomeToggleKey, label: string) => {
    const currentlyHidden = hiddenHomeSet.has(key);
    const nextHidden = currentlyHidden
      ? hiddenHomeSections.filter((item) => item !== key)
      : [...hiddenHomeSections, key];
    void persistPreferences(
      {
        ...preferences,
        homeSectionOrder: normalizedHomeOrder,
        hiddenHomeSections: nextHidden,
      },
      currentlyHidden
        ? `„${label}“ wird wieder auf der Startseite angezeigt.`
        : `„${label}“ auf der Startseite ausgeblendet.`
    );
  };

  const handleShowAllHomeSections = () => {
    void persistPreferences(
      {
        ...preferences,
        homeSectionOrder: normalizedHomeOrder,
        hiddenHomeSections: [],
      },
      'Alle Menüpunkte werden wieder auf der Startseite angezeigt.'
    );
  };

  const handleMoveHomeRow = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= normalizedHomeOrder.length) return;
    const nextOrder = [...normalizedHomeOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    void persistPreferences(
      {
        ...preferences,
        homeSectionOrder: nextOrder,
      },
      'Reihenfolge für den Startbildschirm aktualisiert.'
    );
  };

  const handleDropHomeRow = (targetKey: HomeRowKey) => {
    if (!draggedKey || draggedKey === targetKey) {
      setDraggedKey(null);
      setDragOverKey(null);
      return;
    }
    const nextOrder = [...normalizedHomeOrder];
    const fromIndex = nextOrder.indexOf(draggedKey);
    const toIndex = nextOrder.indexOf(targetKey);
    if (fromIndex === -1 || toIndex === -1) return;
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    setDraggedKey(null);
    setDragOverKey(null);
    void persistPreferences(
      {
        ...preferences,
        homeSectionOrder: nextOrder,
      },
      'Startbildschirm-Reihenfolge per Drag & Drop gespeichert.'
    );
  };

  const handleToggleTvHomeSectionVisibility = (key: HomeToggleKey, label: string) => {
    const currentlyHidden = tvHiddenHomeSet.has(key);
    const nextHidden = currentlyHidden
      ? tvHiddenHomeSections.filter((item) => item !== key)
      : [...tvHiddenHomeSections, key];
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: normalizedTvHomeOrder,
        tvHiddenHomeSections: nextHidden,
      },
      currentlyHidden
        ? `TV-Startseite: „${label}“ wird wieder angezeigt.`
        : `TV-Startseite: „${label}“ ausgeblendet.`
    );
  };

  const handleShowAllTvHomeSections = () => {
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: normalizedTvHomeOrder,
        tvHiddenHomeSections: [],
      },
      'TV-Startseite: Alle Menüpunkte werden wieder angezeigt.'
    );
  };

  const handleCopyStandardOrderToTv = () => {
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: ['tv_spotlight', ...normalizedHomeOrder],
        tvHiddenHomeSections: [...hiddenHomeSections],
      },
      'Aktuelle Desktop-/Tablet-/Handy-Reihenfolge für Android TV & Google TV übernommen.'
    );
  };

  const handleResetTvHomeOrder = () => {
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: [...DEFAULT_TV_HOME_ROW_ORDER],
        tvHiddenHomeSections: [],
      },
      'Standard-Reihenfolge für Android TV & Google TV wiederhergestellt.'
    );
  };

  const handleMoveTvHomeRow = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= normalizedTvHomeOrder.length) return;
    const nextOrder = [...normalizedTvHomeOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: nextOrder,
        tvHiddenHomeSections,
      },
      'TV-Reihenfolge für den Startbildschirm aktualisiert.'
    );
  };

  const handleDropTvHomeRow = (targetKey: HomeRowKey) => {
    if (!tvDraggedKey || tvDraggedKey === targetKey) {
      setTvDraggedKey(null);
      setTvDragOverKey(null);
      return;
    }
    const nextOrder = [...normalizedTvHomeOrder];
    const fromIndex = nextOrder.indexOf(tvDraggedKey);
    const toIndex = nextOrder.indexOf(targetKey);
    if (fromIndex === -1 || toIndex === -1) return;
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    setTvDraggedKey(null);
    setTvDragOverKey(null);
    void persistPreferences(
      {
        ...preferences,
        tvHomeSectionOrder: nextOrder,
        tvHiddenHomeSections,
      },
      'TV-Startbildschirm-Reihenfolge per Drag & Drop gespeichert.'
    );
  };

  const googleTvEligibleRubrics = useMemo(
    () => getGoogleTvEligibleRubrics(normalizedHomeOrder),
    [normalizedHomeOrder]
  );
  const googleTvBlockedSet = useMemo(
    () => new Set<HomeRowKey>(googleTvBlockedRubrics),
    [googleTvBlockedRubrics]
  );
  const selectedGoogleTvChannels = useMemo(
    () => normalizeGoogleTvSelectedChannels(preferences.googleTvSelectedChannels),
    [preferences.googleTvSelectedChannels]
  );
  const activeGoogleTvChannels = useMemo(
    () => selectedGoogleTvChannels.filter((k) => !googleTvBlockedSet.has(k)),
    [selectedGoogleTvChannels, googleTvBlockedSet]
  );

  const handleToggleGoogleTvChannel = async (channelKey: HomeRowKey, label: string) => {
    setGoogleTvLimitError(null);
    if (googleTvBlockedSet.has(channelKey)) {
      setGoogleTvLimitError(
        `Die Rubrik „${label}“ ist vom Administrator für Google TV gesperrt.`
      );
      return;
    }
    const isSelected = selectedGoogleTvChannels.includes(channelKey);
    let nextChannels: HomeRowKey[];
    if (isSelected) {
      nextChannels = selectedGoogleTvChannels.filter((k) => k !== channelKey);
    } else {
      if (selectedGoogleTvChannels.length >= GOOGLE_TV_MAX_CHANNELS) {
        setGoogleTvLimitError('Du kannst höchstens 4 Rubriken auswählen');
        return;
      }
      nextChannels = [...selectedGoogleTvChannels, channelKey];
    }

    await persistPreferences(
      {
        ...preferences,
        googleTvSelectedChannels: nextChannels,
      },
      isSelected
        ? `Google-TV-Kanal „${label}“ deaktiviert.`
        : `Google-TV-Kanal „${label}“ ausgewählt (${nextChannels.length} von ${GOOGLE_TV_MAX_CHANNELS}).`
    );
    onGoogleTvChannelsUpdated?.(nextChannels);
  };

  const currentAudioMode: AudioPlayerMode =
    preferences.audioPlayerMode === 'external' ? 'external' : 'internal';

  const currentControlsTimeoutSec =
    typeof preferences.playerControlsTimeoutSec === 'number' &&
    preferences.playerControlsTimeoutSec >= 0
      ? preferences.playerControlsTimeoutSec
      : 3;
  const displayInfo = useDeviceDisplay();
  const playerDeviceMode: EntenPlayerDeviceMode = displayInfo.isTv
    ? 'tv'
    : displayInfo.deviceForm === 'phone'
      ? 'mobile'
      : displayInfo.deviceForm === 'tablet'
        ? 'tablet'
        : 'desktop';

  const currentSeekBackwardSec =
    typeof preferences.playerSeekBackwardSec === 'number' &&
    preferences.playerSeekBackwardSec >= 5
      ? preferences.playerSeekBackwardSec
      : 30;
  const currentSeekForwardSec =
    typeof preferences.playerSeekForwardSec === 'number' &&
    preferences.playerSeekForwardSec >= 5
      ? preferences.playerSeekForwardSec
      : 30;

  const handleUpdateEntenPlayerSettings = (
    patch: Partial<UserPreferences>,
    message: string
  ) => {
    void persistPreferences(
      {
        ...preferences,
        ...patch,
      },
      message
    );
  };

  const handleSelectAudioPlayerMode = (mode: AudioPlayerMode) => {
    void persistPreferences(
      {
        ...preferences,
        audioPlayerMode: mode,
      },
      mode === 'external'
        ? 'MP3- und Musikwiedergabe auf externen Player umgestellt und auf dem NAS gespeichert.'
        : 'MP3- und Musikwiedergabe auf den Enten Player umgestellt und auf dem NAS gespeichert.'
    );
  };

  const handleResetAppearance = () => {
    void persistPreferences(
      {
        ...DEFAULT_USER_PREFERENCES,
        ...(preferences.tvTheme ? { tvTheme: preferences.tvTheme } : {}),
        ...(preferences.tvHomeSectionOrder
          ? { tvHomeSectionOrder: preferences.tvHomeSectionOrder }
          : {}),
        ...(preferences.tvHiddenHomeSections
          ? { tvHiddenHomeSections: preferences.tvHiddenHomeSections }
          : {}),
      },
      'Standard-Design (Cinema Gold), Standard-Reihenfolge und Standard-Anzeige wiederhergestellt.'
    );
  };

  const formattedCreatedAt = useMemo(() => {
    const parsed = new Date(user.createdAt);
    return Number.isNaN(parsed.getTime())
      ? user.createdAt
      : parsed.toLocaleDateString('de-DE', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
  }, [user.createdAt]);

  const resolvedActiveThemeLabel =
    THEME_OPTIONS.find((t) => t.id === autoThemeEval.targetTheme)?.name ??
    autoThemeEval.targetTheme;

  const activeTvThemeLabel = preferences.tvTheme
    ? (THEME_OPTIONS.find((t) => t.id === preferences.tvTheme)?.name ?? preferences.tvTheme)
    : null;

  const activeThemeName = autoThemeEval.isAutoActive
    ? `Automatik (${autoThemeConfig.mode === 'location' ? 'Standort' : 'Zeit'}) · ${resolvedActiveThemeLabel}`
    : customThemeSettings.activeFor === 'design1'
      ? 'Design 1 · Freie Farbauswahl'
      : customThemeSettings.activeFor === 'design2'
        ? 'Design 2 · Freie Farbauswahl'
        : customThemeSettings.activeFor === 'design3'
          ? 'Design 3 · Freie Farbauswahl'
          : (THEME_OPTIONS.find((t) => t.id === preferences.theme)?.name ?? 'Cinema Gold');

  return (
    <div data-dp-accordion-root="true" className="max-w-5xl mx-auto space-y-5">
      {/* Kompakte Profil-Kopfzeile mit Profilbild-Steuerung & Alle auf-/zuklappen */}
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border-2 border-amber-400/70"
                />
              ) : (
                <div
                  className="w-16 h-16 rounded-full flex items-center justify-center text-slate-950 font-display text-xl font-bold"
                  style={{ backgroundColor: user.avatarColor || '#F59E0B' }}
                >
                  {(user.displayName || user.username).slice(0, 1).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarBusy}
                title="Profilbild ändern"
                aria-label="Profilbild ändern"
                className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 flex items-center justify-center border-2 border-[#121722] transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarFileSelected}
                className="hidden"
              />
            </div>

            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
                {user.displayName}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                <span className="font-mono text-amber-400">@{user.username}</span>
                <span className="mx-1.5 text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span>{user.role === 'admin' ? 'Administrator' : 'Familien-Konto'}</span>
                {(user.role === 'admin' || user.hasNasWriteAccess) && (
                  <>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-emerald-300 font-medium">NAS-Schreibrechte aktiv</span>
                  </>
                )}
                <span className="mx-1.5 text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="tabular-nums">
                  Altersfreigabe:{' '}
                  {(user.fskLimit ?? 18) >= 18
                    ? 'FSK 18 (Unbeschränkt)'
                    : `Bis FSK ${user.fskLimit} (FSK 0–${user.fskLimit})`}
                </span>
                <span className="mx-1.5 text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="tabular-nums">seit {formattedCreatedAt}</span>
              </p>

              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarBusy}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {avatarBusy
                      ? 'Speichere Bild...'
                      : user.avatarUrl
                        ? 'Profilbild ändern'
                        : 'Profilbild hinzufügen'}
                  </span>
                </button>

                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={avatarBusy}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-red-950/50 border border-slate-800 hover:border-red-800/70 text-xs font-medium text-slate-300 hover:text-red-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Entfernen</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleAllSections}
            className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 text-amber-400 transition-transform duration-200 ${
                allExpanded ? 'rotate-180' : ''
              }`}
            />
            <span>{allExpanded ? 'Alle zuklappen' : 'Alle aufklappen'}</span>
          </button>
        </div>

        {avatarError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{avatarError}</span>
          </div>
        )}

        {avatarNotice && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{avatarNotice}</span>
          </div>
        )}

        {isLocalFallbackToken(token) && !profileSetupDone && (
          <div className="rounded-xl bg-[#0B0E14] border border-emerald-500/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  Profileinrichtung &amp; NAS-Abschluss prüfen
                </p>
                <p className="text-[11px] text-slate-300">
                  Beende den Einrichtungs- &amp; Bridge-Modus automatisch nach Prüfung von FRITZ!NAS &amp; Backend — oder ergänze fehlende Angaben direkt hier.
                </p>
              </div>
              <button
                type="button"
                disabled={profileSetupBusy}
                onClick={() => void handleFinishProfileSetupManually(false)}
                className="px-3.5 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {profileSetupBusy
                    ? 'Prüfe Verbindung & Backend…'
                    : 'Profileinrichtung manuell abschließen & beenden'}
                </span>
              </button>
            </div>

            {profileSetupError && (
              <p className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/40 rounded-lg px-3 py-2">
                {profileSetupError}
              </p>
            )}

            {profileSetupMissing.length > 0 && (
              <div className="rounded-lg bg-[#121722] border border-amber-400/40 p-3 space-y-2.5 text-xs">
                <ul className="space-y-1 text-[11px] text-slate-200">
                  {profileSetupMissing.map((item) => (
                    <li key={item.key}>
                      <span className="font-semibold text-amber-300">{item.label}: </span>
                      <span>{item.detail}</span>
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={missingHostInput}
                    onChange={(e) => setMissingHostInput(e.target.value)}
                    placeholder="NAS / FRITZ!Box IP (z. B. 192.168.178.1)"
                    className="px-2.5 py-1.5 rounded bg-[#0B0E14] border border-slate-700 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={missingDisplayInput}
                    onChange={(e) => setMissingDisplayInput(e.target.value)}
                    placeholder="Profil-Anzeigename"
                    className="px-2.5 py-1.5 rounded bg-[#0B0E14] border border-slate-700 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={missingUserInput}
                    onChange={(e) => setMissingUserInput(e.target.value)}
                    placeholder="FRITZ!Box / NAS-Benutzername"
                    className="px-2.5 py-1.5 rounded bg-[#0B0E14] border border-slate-700 text-xs text-white"
                  />
                  <input
                    type="password"
                    value={missingPassInput}
                    onChange={(e) => setMissingPassInput(e.target.value)}
                    placeholder="FRITZ!Box / NAS-Passwort"
                    className="px-2.5 py-1.5 rounded bg-[#0B0E14] border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={profileSetupBusy}
                    onClick={() => void handleFinishProfileSetupManually(false)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-[11px] font-semibold"
                  >
                    Angaben prüfen &amp; abschließen
                  </button>
                  <button
                    type="button"
                    disabled={profileSetupBusy}
                    onClick={() => void handleFinishProfileSetupManually(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                  >
                    Trotzdem manuell abschließen &amp; beenden
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {profileSetupNotice && (
          <div
            role="status"
            className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{profileSetupNotice}</span>
          </div>
        )}
      </section>

      {/* Unterpunkt: Einstellungen */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.settings ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('settings')}
          aria-expanded={openSections.settings}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Einstellungen
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Enten-Assistent ({duckAssistantEnabled ? 'Ein' : 'Aus'}) · TV-Zurück-Langdruck ({tvBackLongPressMode === 'fast' ? '280 ms' : 'Sofort-Klick'})
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.settings ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.settings && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-4">
            {/* Menüpunkt: Enten-Assistent-Einstellungen */}
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800/90 overflow-hidden">
              <button
                type="button"
                onClick={() => setDuckAssistantMenuOpen((prev) => !prev)}
                aria-expanded={duckAssistantMenuOpen}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-semibold text-white truncate">
                      Enten-Assistent-Einstellungen
                    </h4>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      Untermenü Enten-Assistent &amp; KI-Bereiche auf der Startseite steuern
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                    duckAssistantMenuOpen ? 'rotate-180 text-amber-400' : ''
                  }`}
                />
              </button>

              {duckAssistantMenuOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-3">
                  {/* Untermenü: Enten-Assistent (Ein / Aus) */}
                  <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800/80 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs sm:text-sm font-semibold text-white">
                        Enten-Assistent
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Standardmäßig auf <strong className="text-slate-200">Ein</strong> gestellt. Wenn ausgeschaltet, werden alle KI-Felder und Enten-Assistent-Felder („Frag die Ente“ &amp; „Dein Enten Assistent empfiehlt“) auf der Startseite automatisch ausgeblendet.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={duckAssistantEnabled}
                      aria-label="Enten-Assistent ein- oder ausschalten"
                      disabled={savingPrefs}
                      onClick={handleToggleDuckAssistantEnabled}
                      className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        duckAssistantEnabled
                          ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                          : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          duckAssistantEnabled ? 'bg-amber-400' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
                            duckAssistantEnabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </span>
                      <span>{duckAssistantEnabled ? 'Ein' : 'Aus'}</span>
                    </button>
                  </div>

                  {/* Untermenü (auf- & zuklappbar): Antwortstil & Anfangswort */}
                  <div className="rounded-xl bg-[#121722] border border-slate-800/80 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setDuckAssistantStyleOpen((prev) => !prev)}
                      aria-expanded={duckAssistantStyleOpen}
                      className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                          <MessageSquare className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-white truncate">
                            Antwortstil &amp; Anfangswort bei Empfehlungen
                          </p>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            Stil: <span className="text-slate-200">{duckAssistantToneLabel}</span> · Startwort:{' '}
                            <span className="text-slate-200">
                              {duckAssistantOpeningWord ? `„${duckAssistantOpeningWord}“` : 'Keines'}
                            </span>
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                          duckAssistantStyleOpen ? 'rotate-180 text-amber-400' : ''
                        }`}
                      />
                    </button>

                    {duckAssistantStyleOpen && (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-slate-800/80 space-y-4">
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          Bestimmt nur den Textstil und das Einstiegswort bei <strong className="text-slate-200">„Analyse deines Nutzungsverhaltens &amp; Sehverlaufs – Dein Enten Assistent empfiehlt“</strong>. Wie Empfehlungen bewertet und zusammengestellt werden, bleibt unverändert.
                        </p>

                        {/* Auswahl Antwortstil */}
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-200">
                            Antwortstil auswählen
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {(
                              [
                                {
                                  id: 'factual' as DuckAssistantToneStyle,
                                  title: 'Sachlich auf Daten bezogen',
                                  desc: 'Analytisch, objektiv und direkt auf deine Seh- & Verhaltensdaten gestützt.',
                                  icon: BarChart3,
                                },
                                {
                                  id: 'humorous' as DuckAssistantToneStyle,
                                  title: 'Witzig & humorvoll',
                                  desc: 'Charmant, augenzwinkernd und mit einer Prise trockenem Humor.',
                                  icon: Smile,
                                },
                                {
                                  id: 'empathetic' as DuckAssistantToneStyle,
                                  title: 'Empathisch & unterstützend',
                                  desc: 'Warmherzig, einfühlsam und motivierend auf deine Stimmung abgestimmt.',
                                  icon: Heart,
                                },
                              ] as const
                            ).map((option) => {
                              const active = duckAssistantToneStyle === option.id;
                              const IconComp = option.icon;
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  disabled={savingPrefs}
                                  onClick={() => void handleSelectDuckAssistantToneStyle(option.id)}
                                  className={`p-3 rounded-xl border text-left transition-colors flex flex-col gap-1.5 ${
                                    active
                                      ? 'bg-amber-400/15 border-amber-400/70 text-white'
                                      : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                                      <IconComp
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          active ? 'text-amber-400' : 'text-slate-400'
                                        }`}
                                      />
                                      <span>{option.title}</span>
                                    </span>
                                    {active && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-400 leading-snug">
                                    {option.desc}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Auswahl Anfangswort */}
                        <div className="space-y-2.5 pt-1 border-t border-slate-800/70">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-200">
                              Anfangswort festlegen
                            </p>
                            <span className="text-[11px] text-slate-400">
                              Aktuell:{' '}
                              <strong className="text-amber-300">
                                {duckAssistantOpeningWord ? `„${duckAssistantOpeningWord}“` : 'Kein Startwort'}
                              </strong>
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {DUCK_ASSISTANT_OPENING_WORD_PRESETS.map((preset) => {
                              const isSelected = duckAssistantOpeningWord === preset.value;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  disabled={savingPrefs}
                                  onClick={() =>
                                    void handleApplyDuckAssistantOpeningWord(preset.value)
                                  }
                                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                                    isSelected
                                      ? 'bg-amber-400/15 border-amber-400/70 text-amber-300'
                                      : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={customOpeningWordDraft}
                              maxLength={40}
                              disabled={savingPrefs}
                              onChange={(e) => setCustomOpeningWordDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleApplyDuckAssistantOpeningWord(customOpeningWordDraft);
                                }
                              }}
                              placeholder="Eigenes Anfangswort (z. B. Ahoi!, Servus!, Kurzinfo:) – leer lassen für kein Startwort"
                              aria-label="Eigenes Anfangswort für den Enten-Assistenten"
                              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 focus:border-amber-400/70 focus:outline-none text-xs text-white placeholder:text-slate-500"
                            />
                            <button
                              type="button"
                              disabled={
                                savingPrefs ||
                                normalizeDuckAssistantOpeningWord(customOpeningWordDraft) ===
                                  duckAssistantOpeningWord
                              }
                              onClick={() =>
                                void handleApplyDuckAssistantOpeningWord(customOpeningWordDraft)
                              }
                              className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 disabled:hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                            >
                              Übernehmen
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Menüpunkt: D-Pad-Anzeige in der oberen Leiste */}
            <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/90 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Tv className="w-4 h-4" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-xs sm:text-sm font-semibold text-white">
                    D-Pad-Anzeige in der oberen Leiste (Desktop/Test)
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Auf Android TV &amp; Google TV automatisch deaktiviert, damit jeder Tastendruck ohne Verzögerung verarbeitet wird. Auf anderen Geräten optional zum Testen zuschaltbar.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={displayInfo.isTv ? false : showHeaderDpadIndicator}
                aria-label="D-Pad-Anzeige in der oberen Leiste ein- oder ausschalten"
                disabled={savingPrefs || displayInfo.isTv}
                onClick={handleToggleHeaderDpadIndicator}
                className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  !displayInfo.isTv && showHeaderDpadIndicator
                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                    : 'bg-[#121722] border-slate-700 text-slate-300 hover:border-slate-600'
                }`}
              >
                <span
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                    !displayInfo.isTv && showHeaderDpadIndicator ? 'bg-amber-400' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
                      !displayInfo.isTv && showHeaderDpadIndicator ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </span>
                <span>{displayInfo.isTv ? 'Aus (TV)' : showHeaderDpadIndicator ? 'Ein' : 'Aus'}</span>
              </button>
            </div>

            {/* Menüpunkt: Zurück-Taste auf TV (Sofort-Klick vs. schneller Langdruck) */}
            <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/90 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Tv className="w-4 h-4" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-xs sm:text-sm font-semibold text-white">
                    TV-Zurück-Taste: Langdruck zur Startseite
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Standardmäßig <strong className="text-slate-200">Aus (Sofort-Klick)</strong>: Jeder Druck auf Zurück greift sofort ohne Wartezeit. Optional als <strong className="text-slate-200">Schneller Langdruck (280 ms)</strong> aktivierbar, um durch kurzes Halten direkt zur EntenTheke zu springen.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={tvBackLongPressMode === 'fast'}
                aria-label="Schnellen Langdruck für TV-Zurück-Taste umschalten"
                disabled={savingPrefs}
                onClick={handleToggleTvBackLongPressMode}
                className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tvBackLongPressMode === 'fast'
                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                    : 'bg-[#121722] border-slate-700 text-slate-300 hover:border-slate-600'
                }`}
              >
                <span
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                    tvBackLongPressMode === 'fast' ? 'bg-amber-400' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
                      tvBackLongPressMode === 'fast' ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </span>
                <span>{tvBackLongPressMode === 'fast' ? '280 ms' : 'Sofort (Aus)'}</span>
              </button>
            </div>

            {prefsError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{prefsError}</span>
              </div>
            )}

            {prefsNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{prefsNotice}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unterpunkt 1: Benutzernamen & Passwort ändern */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.credentials ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('credentials')}
          aria-expanded={openSections.credentials}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Benutzernamen &amp; Passwort ändern
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                @{user.username} · {user.displayName} · Passwort auf dem NAS aktualisieren
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.credentials ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.credentials && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <p className="text-xs text-slate-400">
              Zur Sicherheit ist bei jeder Änderung dein aktuelles NAS-Passwort erforderlich.
            </p>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="profile-username"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Benutzername (Login-Kürzel)
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="profile-username"
                      type="text"
                      required
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="z. B. kevin"
                      className="w-full pl-10 pr-4 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Erlaubt: Kleinbuchstaben, Ziffern, _ und -
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="profile-displayname"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Anzeigename
                  </label>
                  <input
                    id="profile-displayname"
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="z. B. Kevin (Wohnzimmer)"
                    className="w-full px-4 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Wird bei „Wer schaut heute?“ angezeigt
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800/80 space-y-4">
                <div>
                  <label
                    htmlFor="profile-current-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Aktuelles Passwort (erforderlich)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="profile-current-password"
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Aktuelles Passwort eingeben"
                      className="w-full pl-10 pr-10 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      aria-label={
                        showCurrentPassword
                          ? 'Aktuelles Passwort verbergen'
                          : 'Aktuelles Passwort anzeigen'
                      }
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-new-password"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Neues Passwort (optional)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="profile-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        minLength={4}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mind. 4 Zeichen (leer lassen = unverändert)"
                        className="w-full pl-10 pr-10 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        aria-label={
                          showNewPassword
                            ? 'Neues Passwort verbergen'
                            : 'Neues Passwort anzeigen'
                        }
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="profile-confirm-password"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Neues Passwort bestätigen
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="profile-confirm-password"
                        type={showNewPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Neues Passwort wiederholen"
                        className="w-full pl-10 pr-4 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 py-2.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Zurücksetzen</span>
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Speichere auf NAS...' : 'Änderungen speichern'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </section>

      {/* Unterpunkt 2: Design & Farbthema */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.theme ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('theme')}
          aria-expanded={openSections.theme}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Design &amp; Farbthema
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Aktives Design: <span className="text-amber-300 font-medium">{activeThemeName}</span>
                {activeTvThemeLabel ? (
                  <>
                    {' '}
                    · TV: <span className="text-sky-300 font-medium">{activeTvThemeLabel}</span>
                  </>
                ) : null}{' '}
                · {THEME_OPTIONS.length} Themen verfügbar
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {savingPrefs && (
              <span className="text-[11px] text-amber-300 whitespace-nowrap">Speichere...</span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                openSections.theme ? 'rotate-180 text-amber-400' : ''
              }`}
            />
          </div>
        </button>

        {openSections.theme && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <p className="text-xs text-slate-400">
              Passe Hintergrund, Kartenoberflächen und Akzentfarbe manuell an, lege optional ein
              eigenes Design speziell für Android TV &amp; Google TV fest oder aktiviere die
              automatische Tag-/Nacht-Umschaltung. Alle Änderungen werden zwischen deinen Geräten
              synchronisiert.
            </p>

            {/* Separates Design speziell für Android TV & Google TV (von jedem Gerät aus einstellbar) */}
            <div className="rounded-xl bg-[#0B0E14]/70 border border-slate-800/80 p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                    <Tv className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-display text-xs sm:text-sm font-semibold text-white">
                      Design für Android TV &amp; Google TV (geräteunabhängig festlegen)
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                      Standardmäßig übernimmt dein Fernseher dein allgemeines Design. Optional kannst
                      du hier (z. B. direkt vom Tablet) ein eigenes Design nur für Android TV &amp;
                      Google TV wählen.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => handleSelectTvTheme(null)}
                  aria-pressed={!preferences.tvTheme}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    !preferences.tvTheme
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  {!preferences.tvTheme
                    ? 'Übernimmt allgemeines Design (Aktiv)'
                    : 'Allgemeines Design übernehmen'}
                </button>
              </div>

              <div
                data-dp-structural-grid="true"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
              >
                {THEME_OPTIONS.filter(
                  (t) => t.id !== 'light' && t.id !== 'high-contrast'
                ).map((themeOpt) => {
                  const isTvSelected = preferences.tvTheme === themeOpt.id;
                  const designGroupLabel =
                    themeOpt.group === 'design4'
                      ? 'Design 4'
                      : themeOpt.group === 'design3'
                        ? 'Design 3'
                        : themeOpt.group === 'design2'
                          ? 'Design 2'
                          : 'Design 1';
                  return (
                    <button
                      key={`tv_theme_${themeOpt.id}`}
                      type="button"
                      disabled={savingPrefs}
                      onClick={() => handleSelectTvTheme(themeOpt.id)}
                      aria-pressed={isTvSelected}
                      className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors ${
                        isTvSelected
                          ? 'bg-amber-400/15 border-amber-400 text-white'
                          : 'bg-[#121722] hover:bg-slate-800/80 border-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1 rounded-md border border-slate-700/80 shrink-0"
                          style={{ backgroundColor: themeOpt.bgHex }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: themeOpt.surfaceHex }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: themeOpt.accentHex }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {designGroupLabel} · {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {isTvSelected && (
                        <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                          TV Aktiv
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Automatische Theme-Umschaltung (Systemzeit & Gerätestandort) */}
            <div className="rounded-xl bg-[#0B0E14]/70 border border-slate-800/80 p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                    {autoThemeConfig.mode === 'location' ? (
                      <MapPin className="w-4 h-4" />
                    ) : autoThemeConfig.mode === 'time' ? (
                      <Clock className="w-4 h-4" />
                    ) : (
                      <Sun className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-display text-xs sm:text-sm font-semibold text-white">
                      Automatische Theme-Umschaltung (Zeit &amp; Standort)
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Wechselt nahtlos zwischen deinem Dark Mode und dem Light- oder High-Contrast-Modus.
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                    autoThemeEval.isAutoActive
                      ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                      : 'bg-slate-900/80 border-slate-700 text-slate-300'
                  }`}
                >
                  {autoThemeEval.isAutoActive
                    ? autoThemeEval.phase === 'day'
                      ? 'Tagphase aktiv'
                      : 'Nachtphase aktiv'
                    : 'Manuell'}
                </span>
              </div>

              {/* 3-Wege Moduswahl */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'off' as AutoThemeMode,
                      label: 'Manuell (Aus)',
                      sub: 'Fest gewähltes Theme',
                      icon: Palette,
                    },
                    {
                      id: 'time' as AutoThemeMode,
                      label: 'Systemzeit',
                      sub: `${autoThemeConfig.dayStartTime}–${autoThemeConfig.nightStartTime} Uhr`,
                      icon: Clock,
                    },
                    {
                      id: 'location' as AutoThemeMode,
                      label: 'Gerätestandort',
                      sub: 'Sonnenauf- & -untergang',
                      icon: MapPin,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const selected = autoThemeConfig.mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleSelectAutoThemeMode(item.id)}
                      aria-pressed={selected}
                      className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                        selected
                          ? 'bg-amber-400/15 border-amber-400 text-white'
                          : 'bg-[#121722] border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-[#0B0E14] text-slate-400 border border-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.label}</p>
                        <p className="text-[11px] text-slate-400 truncate">{item.sub}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {autoThemeConfig.mode !== 'off' && (
                <div className="space-y-4 pt-2 border-t border-slate-800/80">
                  {/* Live-Statusanzeige */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {autoThemeEval.phase === 'day' ? (
                        <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Moon className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span className="text-slate-200">{autoThemeEval.reason}</span>
                    </div>
                    {autoThemeEval.nextSwitchLabel && (
                      <span className="text-[11px] font-mono text-amber-300 whitespace-nowrap tabular-nums">
                        Nächster Wechsel: {autoThemeEval.nextSwitchLabel}
                      </span>
                    )}
                  </div>

                  {/* Ziel-Themes für Tag & Nacht */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-2">
                      <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        <span>Tag-Modus (bei Tageslicht)</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            {
                              id: 'light' as AutoThemeDayTarget,
                              label: 'Light Mode',
                              icon: Sun,
                            },
                            {
                              id: 'high-contrast' as AutoThemeDayTarget,
                              label: 'High Contrast',
                              icon: Contrast,
                            },
                          ] as const
                        ).map((dayOpt) => {
                          const DIcon = dayOpt.icon;
                          const isSelected = autoThemeConfig.dayTheme === dayOpt.id;
                          return (
                            <button
                              key={dayOpt.id}
                              type="button"
                              onClick={() =>
                                handleUpdateAutoTheme(
                                  { dayTheme: dayOpt.id },
                                  `Tag-Modus auf „${dayOpt.label}“ umgestellt.`
                                )
                              }
                              aria-pressed={isSelected}
                              className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                                isSelected
                                  ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                                  : 'bg-[#0B0E14] text-slate-200 border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <DIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>{dayOpt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-2">
                      <label
                        htmlFor="auto-theme-night-select"
                        className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5"
                      >
                        <Moon className="w-3.5 h-3.5 text-amber-400" />
                        <span>Nacht-Modus (Dark Theme)</span>
                      </label>
                      <select
                        id="auto-theme-night-select"
                        value={autoThemeConfig.nightTheme}
                        onChange={(e) => {
                          const val = e.target.value as AutoThemeNightTarget;
                          const label = THEME_OPTIONS.find((t) => t.id === val)?.name ?? val;
                          handleUpdateAutoTheme(
                            { nightTheme: val },
                            `Nacht-Theme auf „${label}“ umgestellt.`
                          );
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                      >
                        {NIGHT_DARK_THEMES.map((nightOpt) => (
                          <option key={nightOpt.id} value={nightOpt.id}>
                            {nightOpt.name} — {nightOpt.description}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Zeitplan-Konfiguration */}
                  {autoThemeConfig.mode === 'time' && (
                    <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auto-theme-day-start"
                            className="block text-[11px] font-medium text-slate-300 mb-1"
                          >
                            Wechsel zu Tag-Modus ab
                          </label>
                          <input
                            id="auto-theme-day-start"
                            type="time"
                            value={autoThemeConfig.dayStartTime}
                            onChange={(e) =>
                              handleUpdateAutoTheme(
                                { dayStartTime: e.target.value },
                                `Tag-Beginn auf ${e.target.value} Uhr gesetzt.`
                              )
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auto-theme-night-start"
                            className="block text-[11px] font-medium text-slate-300 mb-1"
                          >
                            Wechsel zu Dark-Modus ab
                          </label>
                          <input
                            id="auto-theme-night-start"
                            type="time"
                            value={autoThemeConfig.nightStartTime}
                            onChange={(e) =>
                              handleUpdateAutoTheme(
                                { nightStartTime: e.target.value },
                                `Nacht-Beginn auf ${e.target.value} Uhr gesetzt.`
                              )
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-slate-400">Schnellwahl:</span>
                        {[
                          { day: '06:30', night: '18:30', label: '06:30 / 18:30' },
                          { day: '07:00', night: '19:00', label: '07:00 / 19:00' },
                          { day: '08:00', night: '20:00', label: '08:00 / 20:00' },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              handleUpdateAutoTheme(
                                { dayStartTime: preset.day, nightStartTime: preset.night },
                                `Zeitplan auf ${preset.label} Uhr gesetzt.`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-200 transition-colors"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Standort / Sonnenstand-Konfiguration */}
                  {autoThemeConfig.mode === 'location' && (
                    <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium tabular-nums">
                              <Sunrise className="w-3.5 h-3.5" />
                              Sonnenaufgang: {autoThemeEval.sunriseLabel || '—'}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium tabular-nums">
                              <Sunset className="w-3.5 h-3.5 text-amber-400" />
                              Sonnenuntergang: {autoThemeEval.sunsetLabel || '—'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">
                            {autoThemeConfig.latitude !== null && autoThemeConfig.longitude !== null
                              ? `${autoThemeConfig.locationLabel || 'Standort gespeichert'} · ${autoThemeConfig.latitude.toFixed(4)}°, ${autoThemeConfig.longitude.toFixed(4)}°`
                              : 'Noch keine GPS-Koordinaten hinterlegt — Zeitzonen-Schätzung aktiv.'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleDetectDeviceLocation()}
                            disabled={geoBusy}
                            className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>
                              {geoBusy ? 'Ermittle Standort...' : 'Gerätestandort ermitteln'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleApplyTimezoneFallbackCoords}
                            disabled={geoBusy}
                            className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
                          >
                            Zeitzonen-Fallback
                          </button>
                        </div>
                      </div>

                      {geoError && (
                        <div
                          role="alert"
                          className="p-2.5 rounded-lg bg-red-950/50 border border-red-800/70 text-[11px] text-red-200 flex items-start gap-2"
                        >
                          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                          <span>{geoError}</span>
                        </div>
                      )}

                      {geoNotice && (
                        <div
                          role="status"
                          className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-[11px] text-emerald-200 flex items-start gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{geoNotice}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Tageslicht & Hoher Kontrast (Direktauswahl) */}
            <div className="rounded-xl bg-[#0B0E14]/60 border border-slate-800/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs sm:text-sm font-semibold text-white">
                    Tageslicht &amp; Barrierefreiheit (Light &amp; High Contrast)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Direkt umschaltbar oder oben über Zeit/Standort automatisch gesteuert
                  </p>
                </div>
                {DAYLIGHT_THEMES.some((t) => t.id === autoThemeEval.targetTheme) && (
                  <span className="text-[11px] font-semibold text-amber-400">Aktiv</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DAYLIGHT_THEMES.map((themeOpt) => {
                  const active =
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none' &&
                    autoThemeConfig.mode === 'off';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => handleSelectTheme(themeOpt.id)}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'bg-[#0B0E14] border-amber-400 text-white'
                          : 'bg-[#0B0E14]/70 border-slate-800/80 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-slate-700/80 shrink-0"
                          style={{ backgroundColor: themeOpt.bgHex }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-slate-400/30"
                            style={{ backgroundColor: themeOpt.surfaceHex }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: themeOpt.accentHex }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span className="text-[11px] font-semibold text-amber-400 whitespace-nowrap shrink-0">
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bereich Design 1: Alle bisherigen Farbthemen + Freie Farbauswahl */}
            <div className="rounded-xl bg-[#0B0E14]/60 border border-slate-800/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs sm:text-sm font-semibold text-white">
                    Design 1
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Aktuelles Kino-Design mit {DESIGN_1_THEMES.length} Farbvarianten &amp; freier Farbauswahl
                  </p>
                </div>
                {((DESIGN_1_THEMES.some((t) => t.id === autoThemeEval.targetTheme) &&
                  customThemeSettings.activeFor !== 'design2' &&
                  customThemeSettings.activeFor !== 'design3') ||
                  (!autoThemeEval.isAutoActive && customThemeSettings.activeFor === 'design1')) && (
                  <span className="text-[11px] font-semibold text-amber-400">Aktiv</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DESIGN_1_THEMES.map((themeOpt) => {
                  const active =
                    !autoThemeEval.isAutoActive &&
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => handleSelectTheme(themeOpt.id)}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'bg-[#0B0E14] border-amber-400 text-white'
                          : 'bg-[#0B0E14]/70 border-slate-800/80 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-slate-700/80 shrink-0"
                          style={{ backgroundColor: themeOpt.bgHex }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: themeOpt.surfaceHex }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: themeOpt.accentHex }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span className="text-[11px] font-semibold text-amber-400 whitespace-nowrap shrink-0">
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Freie Farbauswahl für Design 1 */}
              {(() => {
                const target = 'design1' as const;
                const isCustomActive = customThemeSettings.activeFor === target;
                const palette = customThemeSettings.design1;
                const isExpanded = openCustomPicker.design1;
                return (
                  <div
                    className={`rounded-xl border transition-colors ${
                      isCustomActive
                        ? 'bg-[#0B0E14] border-amber-400/80'
                        : 'bg-[#0B0E14]/65 border-slate-800/80'
                    }`}
                  >
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCustomPicker((prev) => ({
                            ...prev,
                            design1: !prev.design1,
                          }))
                        }
                        aria-expanded={isExpanded}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-slate-700/80 shrink-0"
                          style={{ backgroundColor: palette.background }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.sidebar }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.surface }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">
                              Freie Farbauswahl
                            </span>
                            {isCustomActive && (
                              <span className="text-[10px] font-semibold text-amber-400">
                                Aktiv
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">
                            Alle 6 UI-Komponenten frei über die komplette Farbpalette einfärben
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                            isExpanded ? 'rotate-180 text-amber-400' : ''
                          }`}
                        />
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleActivateCustomDesign(target)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                            isCustomActive
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700'
                          }`}
                        >
                          <Pipette className="w-3 h-3" />
                          {isCustomActive ? 'Aktiviert' : 'Aktivieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetCustomColors(target)}
                          title="Standardfarben für Design 1 wiederherstellen"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-800 inline-flex items-center gap-1 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Standard
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {CUSTOM_COLOR_COMPONENTS.map((comp) => {
                          const currentHex = palette[comp.key];
                          const draftKey = `${target}_${comp.key}`;
                          const inputVal = hexDrafts[draftKey] ?? currentHex;
                          return (
                            <div
                              key={comp.key}
                              className="p-3 rounded-xl bg-[#121722]/90 border border-slate-800/80 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {comp.label}
                                  </p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {comp.description}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label
                                    title={`${comp.label}: Farbpalette öffnen`}
                                    className="relative w-8 h-8 rounded-lg border border-slate-600/80 overflow-hidden cursor-pointer shadow-inner shrink-0"
                                    style={{ backgroundColor: currentHex }}
                                  >
                                    <input
                                      type="color"
                                      value={currentHex}
                                      onChange={(e) =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          e.target.value,
                                          false
                                        )
                                      }
                                      aria-label={`${comp.label} Farbwähler`}
                                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={inputVal}
                                    onChange={(e) =>
                                      handleUpdateCustomColor(
                                        target,
                                        comp.key,
                                        e.target.value,
                                        false
                                      )
                                    }
                                    maxLength={7}
                                    spellCheck={false}
                                    aria-label={`${comp.label} Hex-Wert`}
                                    className="w-[78px] px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-700/80 text-[11px] font-mono uppercase text-slate-200 focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                              </div>

                              <div data-dp-structural-grid="true" className="grid grid-cols-12 gap-1">
                                {COMPLETE_COLOR_PALETTE.map((swatchHex) => {
                                  const selected =
                                    currentHex.toUpperCase() === swatchHex.toUpperCase();
                                  return (
                                    <button
                                      key={swatchHex}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          swatchHex,
                                          true
                                        )
                                      }
                                      title={`${comp.label}: ${swatchHex}`}
                                      aria-label={`${comp.label} ${swatchHex}`}
                                      className={`h-5 rounded-md border transition-transform hover:scale-110 ${
                                        selected
                                          ? 'border-white ring-2 ring-amber-400/80 scale-105'
                                          : 'border-white/15'
                                      }`}
                                      style={{ backgroundColor: swatchHex }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Bereich Design 2: Grau, Silber & Glassy + Freie Farbauswahl */}
            <div className="rounded-xl bg-gradient-to-br from-slate-700/25 via-slate-800/35 to-slate-900/40 border border-slate-400/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs sm:text-sm font-semibold text-slate-100">
                    Design 2
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Grau, Silber &amp; Glassy — halbtransparente Glas-Optik mit freier Farbauswahl
                  </p>
                </div>
                {((DESIGN_2_THEMES.some((t) => t.id === autoThemeEval.targetTheme) &&
                  customThemeSettings.activeFor !== 'design1' &&
                  customThemeSettings.activeFor !== 'design3') ||
                  (!autoThemeEval.isAutoActive && customThemeSettings.activeFor === 'design2')) && (
                  <span className="text-[11px] font-semibold text-slate-200">Aktiv</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DESIGN_2_THEMES.map((themeOpt) => {
                  const active =
                    !autoThemeEval.isAutoActive &&
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => handleSelectTheme(themeOpt.id)}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'bg-slate-600/40 border-slate-200/70 text-white shadow-lg'
                          : 'bg-slate-700/25 border-slate-400/25 hover:border-slate-300/50 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-slate-300/35 shrink-0"
                          style={{
                            background:
                              'linear-gradient(135deg, rgba(148,163,184,0.35), rgba(30,41,59,0.75))',
                          }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-white/25"
                            style={{ backgroundColor: 'rgba(148, 163, 184, 0.45)' }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: themeOpt.accentHex }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-300 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span className="text-[11px] font-semibold text-slate-100 whitespace-nowrap shrink-0">
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Freie Farbauswahl für Design 2 (mit Glas-Effekt) */}
              {(() => {
                const target = 'design2' as const;
                const isCustomActive = customThemeSettings.activeFor === target;
                const palette = customThemeSettings.design2;
                const isExpanded = openCustomPicker.design2;
                return (
                  <div
                    className={`rounded-xl border transition-colors ${
                      isCustomActive
                        ? 'bg-slate-600/35 border-slate-200/65 shadow-lg'
                        : 'bg-slate-800/35 border-slate-400/25'
                    }`}
                  >
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCustomPicker((prev) => ({
                            ...prev,
                            design2: !prev.design2,
                          }))
                        }
                        aria-expanded={isExpanded}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-slate-300/35 shrink-0"
                          style={{ backgroundColor: palette.background }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm border border-white/20"
                            style={{ backgroundColor: palette.sidebar }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm border border-white/20"
                            style={{ backgroundColor: palette.surface }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">
                              Freie Farbauswahl
                            </span>
                            {isCustomActive && (
                              <span className="text-[10px] font-semibold text-slate-100">
                                Aktiv
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300 truncate">
                            Alle 6 Glas-Komponenten frei über die komplette Farbpalette anpassen
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                            isExpanded ? 'rotate-180 text-white' : ''
                          }`}
                        />
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleActivateCustomDesign(target)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                            isCustomActive
                              ? 'bg-slate-100 text-slate-950 border-slate-100'
                              : 'bg-slate-700/60 hover:bg-slate-600/70 text-slate-100 border-slate-300/30'
                          }`}
                        >
                          <Pipette className="w-3 h-3" />
                          {isCustomActive ? 'Aktiviert' : 'Aktivieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetCustomColors(target)}
                          title="Standardfarben für Design 2 wiederherstellen"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-800/65 hover:bg-slate-700/75 text-slate-200 border border-slate-400/25 inline-flex items-center gap-1 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Standard
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-slate-400/20 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {CUSTOM_COLOR_COMPONENTS.map((comp) => {
                          const currentHex = palette[comp.key];
                          const draftKey = `${target}_${comp.key}`;
                          const inputVal = hexDrafts[draftKey] ?? currentHex;
                          return (
                            <div
                              key={comp.key}
                              className="p-3 rounded-xl bg-slate-800/55 border border-slate-400/20 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {comp.label}
                                  </p>
                                  <p className="text-[10px] text-slate-300 truncate">
                                    {comp.description}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label
                                    title={`${comp.label}: Farbpalette öffnen`}
                                    className="relative w-8 h-8 rounded-lg border border-slate-300/40 overflow-hidden cursor-pointer shadow-inner shrink-0"
                                    style={{ backgroundColor: currentHex }}
                                  >
                                    <input
                                      type="color"
                                      value={currentHex}
                                      onChange={(e) =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          e.target.value,
                                          false
                                        )
                                      }
                                      aria-label={`${comp.label} Farbwähler`}
                                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={inputVal}
                                    onChange={(e) =>
                                      handleUpdateCustomColor(
                                        target,
                                        comp.key,
                                        e.target.value,
                                        false
                                      )
                                    }
                                    maxLength={7}
                                    spellCheck={false}
                                    aria-label={`${comp.label} Hex-Wert`}
                                    className="w-[78px] px-2 py-1.5 rounded-lg bg-slate-900/60 border border-slate-400/30 text-[11px] font-mono uppercase text-slate-100 focus:outline-none focus:border-slate-200"
                                  />
                                </div>
                              </div>

                              <div data-dp-structural-grid="true" className="grid grid-cols-12 gap-1">
                                {COMPLETE_COLOR_PALETTE.map((swatchHex) => {
                                  const selected =
                                    currentHex.toUpperCase() === swatchHex.toUpperCase();
                                  return (
                                    <button
                                      key={swatchHex}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          swatchHex,
                                          true
                                        )
                                      }
                                      title={`${comp.label}: ${swatchHex}`}
                                      aria-label={`${comp.label} ${swatchHex}`}
                                      className={`h-5 rounded-md border transition-transform hover:scale-110 ${
                                        selected
                                          ? 'border-white ring-2 ring-slate-200/90 scale-105'
                                          : 'border-white/20'
                                      }`}
                                      style={{ backgroundColor: swatchHex }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Bereich Design 3: Obsidian, warmes Gold & Kachel-Cockpit + Freie Farbauswahl */}
            <div className="rounded-xl bg-gradient-to-br from-[#121622] via-[#0B0E16] to-[#07090E] border border-amber-400/35 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs sm:text-sm font-semibold text-amber-300">
                    Design 3
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Obsidian, warmes Gold &amp; Kachel-Cockpit mit „Frag die Ente“-Sidebar-Dock &amp; freier Farbauswahl
                  </p>
                </div>
                {((DESIGN_3_THEMES.some((t) => t.id === autoThemeEval.targetTheme) &&
                  customThemeSettings.activeFor !== 'design1' &&
                  customThemeSettings.activeFor !== 'design2') ||
                  (!autoThemeEval.isAutoActive && customThemeSettings.activeFor === 'design3')) && (
                  <span className="text-[11px] font-semibold text-amber-300">Aktiv</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DESIGN_3_THEMES.map((themeOpt) => {
                  const active =
                    !autoThemeEval.isAutoActive &&
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => handleSelectTheme(themeOpt.id)}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'bg-[#111521] border-amber-400 text-white shadow-[0_0_24px_-10px_rgba(245,158,11,0.55)]'
                          : 'bg-[#07090E]/85 border-amber-500/25 hover:border-amber-400/60 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-amber-400/40 shrink-0"
                          style={{ backgroundColor: themeOpt.bgHex }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-amber-300/25"
                            style={{ backgroundColor: themeOpt.surfaceHex }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: themeOpt.accentHex }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span className="text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Freie Farbauswahl für Design 3 */}
              {(() => {
                const target = 'design3' as const;
                const isCustomActive = customThemeSettings.activeFor === target;
                const palette = customThemeSettings.design3;
                const isExpanded = openCustomPicker.design3;
                return (
                  <div
                    className={`rounded-xl border transition-colors ${
                      isCustomActive
                        ? 'bg-[#111521] border-amber-400/80'
                        : 'bg-[#07090E]/80 border-amber-500/25'
                    }`}
                  >
                    <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCustomPicker((prev) => ({
                            ...prev,
                            design3: !prev.design3,
                          }))
                        }
                        aria-expanded={isExpanded}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-amber-400/35 shrink-0"
                          style={{ backgroundColor: palette.background }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.sidebar }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.surface }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">
                              Freie Farbauswahl
                            </span>
                            {isCustomActive && (
                              <span className="text-[10px] font-semibold text-amber-300">
                                Aktiv
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">
                            Alle 6 Cockpit-Komponenten von Design 3 frei über die komplette Farbpalette einfärben
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                            isExpanded ? 'rotate-180 text-amber-400' : ''
                          }`}
                        />
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleActivateCustomDesign(target)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                            isCustomActive
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-[#111521] hover:bg-slate-800 text-slate-100 border-amber-400/35'
                          }`}
                        >
                          <Pipette className="w-3 h-3" />
                          {isCustomActive ? 'Aktiviert' : 'Aktivieren'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetCustomColors(target)}
                          title="Standardfarben für Design 3 wiederherstellen"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#0B0E16] hover:bg-slate-800 text-slate-300 border border-slate-700 inline-flex items-center gap-1 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Standard
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-amber-500/20 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {CUSTOM_COLOR_COMPONENTS.map((comp) => {
                          const currentHex = palette[comp.key];
                          const draftKey = `${target}_${comp.key}`;
                          const inputVal = hexDrafts[draftKey] ?? currentHex;
                          return (
                            <div
                              key={comp.key}
                              className="p-3 rounded-xl bg-[#111521]/90 border border-amber-500/20 space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {comp.label}
                                  </p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {comp.description}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label
                                    title={`${comp.label}: Farbpalette öffnen`}
                                    className="relative w-8 h-8 rounded-lg border border-amber-400/40 overflow-hidden cursor-pointer shadow-inner shrink-0"
                                    style={{ backgroundColor: currentHex }}
                                  >
                                    <input
                                      type="color"
                                      value={currentHex}
                                      onChange={(e) =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          e.target.value,
                                          false
                                        )
                                      }
                                      aria-label={`${comp.label} Farbwähler`}
                                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={inputVal}
                                    onChange={(e) =>
                                      handleUpdateCustomColor(
                                        target,
                                        comp.key,
                                        e.target.value,
                                        false
                                      )
                                    }
                                    maxLength={7}
                                    spellCheck={false}
                                    aria-label={`${comp.label} Hex-Wert`}
                                    className="w-[78px] px-2 py-1.5 rounded-lg bg-[#07090E] border border-amber-500/30 text-[11px] font-mono uppercase text-slate-200 focus:outline-none focus:border-amber-400"
                                  />
                                </div>
                              </div>

                              <div data-dp-structural-grid="true" className="grid grid-cols-12 gap-1">
                                {COMPLETE_COLOR_PALETTE.map((swatchHex) => {
                                  const selected =
                                    currentHex.toUpperCase() === swatchHex.toUpperCase();
                                  return (
                                    <button
                                      key={swatchHex}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          swatchHex,
                                          true
                                        )
                                      }
                                      title={`${comp.label}: ${swatchHex}`}
                                      aria-label={`${comp.label} ${swatchHex}`}
                                      className={`h-5 rounded-md border transition-transform hover:scale-110 ${
                                        selected
                                          ? 'border-white ring-2 ring-amber-400/80 scale-105'
                                          : 'border-white/15'
                                      }`}
                                      style={{ backgroundColor: swatchHex }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Auf- und zuklappbare Rubrikfarben für Design 3 */}
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-[#0A0D14]/85 overflow-hidden">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenDesign3CategoryColors((prev) => !prev)}
                    aria-expanded={openDesign3CategoryColors}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center -space-x-1 shrink-0">
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ backgroundColor: resolvedDesign3CategoryColors.movie }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ backgroundColor: resolvedDesign3CategoryColors.series }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ backgroundColor: resolvedDesign3CategoryColors.watchlist }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/20"
                        style={{ backgroundColor: resolvedDesign3CategoryColors.music }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          Rubrikfarben
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">
                        Farben für Schnellstart-Rubriken &amp; Icons der unteren Übersicht (Filme, Serien, Watchlist, …)
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                        openDesign3CategoryColors ? 'rotate-180 text-amber-400' : ''
                      }`}
                    />
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetDesign3CategoryColors}
                      title="Standard-Rubrikfarben für Design 3 wiederherstellen"
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#0B0E16] hover:bg-slate-800 text-slate-300 border border-slate-700 inline-flex items-center gap-1 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Standard
                    </button>
                  </div>
                </div>

                {openDesign3CategoryColors && (
                  <div className="px-3.5 pb-3.5 pt-3 border-t border-amber-500/20 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {DESIGN3_CATEGORY_COLOR_ORDER.map((catKey) => {
                      const meta = HOME_ROW_META[catKey];
                      const CatIcon = meta.icon;
                      const currentHex = resolvedDesign3CategoryColors[catKey];
                      const inputVal = categoryColorDrafts[catKey] ?? currentHex;
                      return (
                        <div
                          key={catKey}
                          className="p-3 rounded-xl bg-[#111521]/90 border border-amber-500/20 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: design3ColorWithAlpha(currentHex, 0.16),
                                  borderColor: design3ColorWithAlpha(currentHex, 0.48),
                                  color: currentHex,
                                }}
                              >
                                <CatIcon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {meta.label}
                                </p>
                                <p className="text-[10px] text-slate-400 truncate">
                                  {meta.description}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label
                                title={`${meta.label}: Farbpalette öffnen`}
                                className="relative w-8 h-8 rounded-lg border border-amber-400/40 overflow-hidden cursor-pointer shadow-inner shrink-0"
                                style={{ backgroundColor: currentHex }}
                              >
                                <input
                                  type="color"
                                  value={currentHex}
                                  onChange={(e) =>
                                    handleUpdateDesign3CategoryColor(catKey, e.target.value, false)
                                  }
                                  aria-label={`${meta.label} Farbwähler`}
                                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                />
                              </label>
                              <input
                                type="text"
                                value={inputVal}
                                onChange={(e) =>
                                  handleUpdateDesign3CategoryColor(catKey, e.target.value, false)
                                }
                                maxLength={7}
                                spellCheck={false}
                                aria-label={`${meta.label} Hex-Wert`}
                                className="w-[78px] px-2 py-1.5 rounded-lg bg-[#07090E] border border-amber-500/30 text-[11px] font-mono uppercase text-slate-200 focus:outline-none focus:border-amber-400"
                              />
                            </div>
                          </div>

                          <div data-dp-structural-grid="true" className="grid grid-cols-12 gap-1">
                            {COMPLETE_COLOR_PALETTE.map((swatchHex) => {
                              const selected =
                                currentHex.toUpperCase() === swatchHex.toUpperCase();
                              return (
                                <button
                                  key={swatchHex}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateDesign3CategoryColor(catKey, swatchHex, true)
                                  }
                                  title={`${meta.label}: ${swatchHex}`}
                                  aria-label={`${meta.label} ${swatchHex}`}
                                  className={`h-5 rounded-md border transition-transform hover:scale-110 ${
                                    selected
                                      ? 'border-white ring-2 ring-amber-400/80 scale-105'
                                      : 'border-white/15'
                                  }`}
                                  style={{ backgroundColor: swatchHex }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Bereich Design 4: Nachtviolett (Smart TV Violett & Blau) + Farben anpassen */}
            <div
              className="rounded-xl p-4 space-y-3 border"
              style={{
                background: `linear-gradient(135deg, ${design4Tokens.heroFrom}44 0%, ${design4Tokens.bg} 100%)`,
                borderColor: `${design4Tokens.accent}55`,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4
                    className="font-display text-xs sm:text-sm font-semibold"
                    style={{ color: design4Tokens.accent }}
                  >
                    Design 4
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Nachtviolett: dunkles Violett mit Blau, 120 px TV-Navigationsschiene, 16:9-Karten &amp; anpassbare Grund-/Akzentfarbe
                  </p>
                </div>
                {((DESIGN_4_THEMES.some((t) => t.id === autoThemeEval.targetTheme) &&
                  customThemeSettings.activeFor === 'none') ||
                  preferences.tvTheme === 'nachtviolett') && (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: design4Tokens.accent }}
                  >
                    {preferences.tvTheme === 'nachtviolett' && preferences.theme !== 'nachtviolett'
                      ? 'TV Aktiv'
                      : 'Aktiv'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DESIGN_4_THEMES.map((themeOpt) => {
                  const active =
                    !autoThemeEval.isAutoActive &&
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => {
                        setOpenDesign4ColorEditor(true);
                        handleSelectTheme(themeOpt.id);
                      }}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'text-white'
                          : 'bg-[#090714]/85 border-[#322B56] hover:border-[#7DA2FF]/60 text-slate-200'
                      }`}
                      style={
                        active || autoApplied
                          ? {
                              backgroundColor: design4Tokens.surface,
                              borderColor: design4Tokens.accent,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex items-center gap-1 p-1.5 rounded-lg border border-white/15 shrink-0"
                          style={{ backgroundColor: design4Tokens.bg }}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-white/15"
                            style={{ backgroundColor: design4Tokens.surface }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm"
                            style={{ backgroundColor: design4Tokens.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span
                          className="text-[11px] font-semibold whitespace-nowrap shrink-0"
                          style={{ color: design4Tokens.accent }}
                        >
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bereich: Farben anpassen für Design 4 */}
              <div className="mt-3 rounded-xl border border-[#322B56] bg-[#090714]/85 overflow-hidden">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenDesign4ColorEditor((prev) => !prev)}
                    aria-expanded={openDesign4ColorEditor}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center -space-x-1 shrink-0">
                      <span
                        className="w-4 h-4 rounded-full border border-white/25"
                        style={{ backgroundColor: design4Tokens.bg }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/25"
                        style={{ backgroundColor: design4Tokens.surface }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/25"
                        style={{ backgroundColor: design4Tokens.accent }}
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block">
                        Farben anpassen
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate">
                        Akzentfarbe &amp; dunkle Grundfarbe frei wählen — Nebentöne &amp; Textkontrast werden automatisch berechnet
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                        openDesign4ColorEditor ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={handleResetDesign4Colors}
                    title="Standardfarben für Design 4 wiederherstellen"
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#1A1630] hover:bg-[#251F3D] text-slate-200 border border-[#322B56] inline-flex items-center gap-1 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Standardfarben</span>
                  </button>
                </div>

                {openDesign4ColorEditor && (
                  <div className="px-3.5 pb-4 pt-3 border-t border-[#322B56] space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {/* 1. Akzentfarbe */}
                      <div className="p-3.5 rounded-xl bg-[#1A1630]/85 border border-[#322B56] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Akzentfarbe</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              Buttons, Fokusrahmen, Fortschrittsbalken &amp; Logo
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label
                              title="Akzentfarbe wählen"
                              className="relative w-8 h-8 rounded-lg border border-white/25 overflow-hidden cursor-pointer shadow-inner shrink-0"
                              style={{ backgroundColor: resolvedDesign4Colors.accentColor }}
                            >
                              <input
                                type="color"
                                value={resolvedDesign4Colors.accentColor}
                                onChange={(e) =>
                                  handleUpdateDesign4Color('accentColor', e.target.value, false)
                                }
                                aria-label="Design 4 Akzentfarbe Farbwähler"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={
                                design4Drafts.accentColor ?? resolvedDesign4Colors.accentColor
                              }
                              onChange={(e) =>
                                handleUpdateDesign4Color('accentColor', e.target.value, false)
                              }
                              maxLength={7}
                              spellCheck={false}
                              aria-label="Design 4 Akzentfarbe Hex-Wert"
                              className="w-[80px] px-2 py-1.5 rounded-lg bg-[#090714] border border-[#322B56] text-[11px] font-mono uppercase text-white focus:outline-none focus:border-[#7DA2FF]"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DESIGN4_ACCENT_PRESETS.map((preset) => {
                            const selected =
                              resolvedDesign4Colors.accentColor.toUpperCase() ===
                              preset.hex.toUpperCase();
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateDesign4Color('accentColor', preset.hex, true)
                                }
                                title={`${preset.label} (${preset.hex})`}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                                  selected
                                    ? 'bg-[#251F3D] border-white text-white'
                                    : 'bg-[#090714] border-[#322B56] text-slate-300 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full shrink-0"
                                  style={{ backgroundColor: preset.hex }}
                                />
                                <span>{preset.label.split(' ')[0]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 2. Dunkle Grundfarbe */}
                      <div className="p-3.5 rounded-xl bg-[#1A1630]/85 border border-[#322B56] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Dunkle Grundfarbe</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              Hintergrund — Seitenleiste, Karten &amp; Hero folgen automatisch
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label
                              title="Grundfarbe wählen"
                              className="relative w-8 h-8 rounded-lg border border-white/25 overflow-hidden cursor-pointer shadow-inner shrink-0"
                              style={{ backgroundColor: resolvedDesign4Colors.baseColor }}
                            >
                              <input
                                type="color"
                                value={resolvedDesign4Colors.baseColor}
                                onChange={(e) =>
                                  handleUpdateDesign4Color('baseColor', e.target.value, false)
                                }
                                aria-label="Design 4 Grundfarbe Farbwähler"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={
                                design4Drafts.baseColor ?? resolvedDesign4Colors.baseColor
                              }
                              onChange={(e) =>
                                handleUpdateDesign4Color('baseColor', e.target.value, false)
                              }
                              maxLength={7}
                              spellCheck={false}
                              aria-label="Design 4 Grundfarbe Hex-Wert"
                              className="w-[80px] px-2 py-1.5 rounded-lg bg-[#090714] border border-[#322B56] text-[11px] font-mono uppercase text-white focus:outline-none focus:border-[#7DA2FF]"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {DESIGN4_BASE_PRESETS.map((preset) => {
                            const selected =
                              resolvedDesign4Colors.baseColor.toUpperCase() ===
                              preset.hex.toUpperCase();
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateDesign4Color('baseColor', preset.hex, true)
                                }
                                title={`${preset.label} (${preset.hex})`}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                                  selected
                                    ? 'bg-[#251F3D] border-white text-white'
                                    : 'bg-[#090714] border-[#322B56] text-slate-300 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                                  style={{ backgroundColor: preset.hex }}
                                />
                                <span>{preset.label.split(' ')[0]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Live-Vorschau + Helligkeits- & Kontrastschutz */}
                    <div
                      className="rounded-xl p-3 border flex flex-wrap items-center justify-between gap-3"
                      style={{
                        backgroundColor: design4Tokens.bg,
                        borderColor: design4Tokens.border,
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                        <span
                          className="px-2.5 py-1 rounded-lg font-bold"
                          style={{
                            backgroundColor: design4Tokens.accent,
                            color: design4Tokens.onAccent,
                          }}
                        >
                          Button-Vorschau
                        </span>
                        <span
                          className="px-2.5 py-1 rounded-lg font-semibold border"
                          style={{
                            backgroundColor: design4Tokens.surface,
                            borderColor: design4Tokens.border,
                            color: design4Tokens.text,
                          }}
                        >
                          Kartenfläche
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md font-semibold border"
                          style={{
                            backgroundColor: `${design4Tokens.watchedMarker}22`,
                            borderColor: `${design4Tokens.watchedMarker}77`,
                            color: design4Tokens.watchedMarker,
                          }}
                        >
                          Gesehen
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                        Kontrast: {design4Tokens.accentContrastRatio.toFixed(1)}:1 · Text{' '}
                        {design4Tokens.onAccent}
                      </span>
                    </div>

                    {design4Tokens.wasBaseDarkened && (
                      <p
                        role="status"
                        className="text-[11px] text-amber-200 bg-amber-950/35 border border-amber-500/40 rounded-lg px-3 py-2"
                      >
                        Hinweis: Deine gewählte Grundfarbe ({design4Tokens.baseInput}) war für Nachtviolett zu hell und wurde automatisch auf {design4Tokens.bg} abgedunkelt, damit die TV-Oberfläche kontrastreich bleibt.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Design 5 — Kacheln */}
            <div
              className="rounded-xl p-4 space-y-3 border"
              style={{
                background: `linear-gradient(145deg, ${design5Tokens.surface} 0%, ${design5Tokens.bg} 100%)`,
                borderColor: design5Tokens.border,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4
                    className="font-display text-xs sm:text-sm font-semibold"
                    style={{ color: design5Tokens.accent }}
                  >
                    Design 5
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Kacheln: reines Kachelraster auf allen Geräten — frei anordenbar, größenänderbar &amp; pro Kachel einfärbbar
                  </p>
                </div>
                {((DESIGN_5_THEMES.some((t) => t.id === autoThemeEval.targetTheme) ||
                  customThemeSettings.activeFor === 'design5' ||
                  preferences.tvTheme === 'design5')) && (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: design5Tokens.accent }}
                  >
                    {preferences.tvTheme === 'design5' && preferences.theme !== 'design5'
                      ? 'TV Aktiv'
                      : 'Aktiv'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DESIGN_5_THEMES.map((themeOpt) => {
                  const active =
                    !autoThemeEval.isAutoActive &&
                    preferences.theme === themeOpt.id &&
                    customThemeSettings.activeFor === 'none';
                  const autoApplied =
                    autoThemeEval.isAutoActive && autoThemeEval.targetTheme === themeOpt.id;
                  return (
                    <button
                      key={themeOpt.id}
                      type="button"
                      onClick={() => {
                        setOpenDesign5ColorEditor(true);
                        handleSelectTheme(themeOpt.id);
                      }}
                      aria-pressed={active || autoApplied}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        active || autoApplied
                          ? 'text-white'
                          : 'bg-[#090714]/85 border-[#322B56] hover:border-[#7DA2FF]/60 text-slate-200'
                      }`}
                      style={
                        active || autoApplied
                          ? {
                              backgroundColor: design5Tokens.surface,
                              borderColor: design5Tokens.accent,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="grid grid-cols-2 gap-0.5 p-1 rounded-lg border border-white/15 shrink-0"
                          style={{ backgroundColor: design5Tokens.bg }}
                        >
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#2D4FA8]" />
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#4B2A8F]" />
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#2A5FB0]" />
                          <span
                            className="w-2.5 h-2.5 rounded-sm"
                            style={{ backgroundColor: design5Tokens.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {themeOpt.name}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {themeOpt.description}
                          </p>
                        </div>
                      </div>
                      {(active || autoApplied) && (
                        <span
                          className="text-[11px] font-semibold whitespace-nowrap shrink-0"
                          style={{ color: design5Tokens.accent }}
                        >
                          {autoApplied ? 'Auto aktiv' : 'Aktiv'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Freie Farbauswahl für Design 5 (6 Bereiche + Reset) */}
              {(() => {
                const target = 'design5' as const;
                const palette =
                  customThemeSettings.design5 ?? DEFAULT_DESIGN5_CUSTOM_PALETTE;
                const isCustomActive = customThemeSettings.activeFor === target;
                const isExpanded = openCustomPicker.design5;
                return (
                  <div className="rounded-xl border border-[#322B56] bg-[#090714]/85 overflow-hidden">
                    <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenCustomPicker((prev) => ({
                            ...prev,
                            design5: !prev.design5,
                          }))
                        }
                        aria-expanded={isExpanded}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                      >
                        <div
                          className="flex items-center gap-1 p-1 rounded-md border border-white/15 shrink-0"
                          style={{ backgroundColor: palette.background }}
                        >
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.surface }}
                          />
                          <span
                            className="w-3 h-3 rounded-sm"
                            style={{ backgroundColor: palette.accent }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">
                              Freie Farbauswahl (Design 5)
                            </span>
                            {isCustomActive && (
                              <span
                                className="text-[10px] font-semibold"
                                style={{ color: design5Tokens.accent }}
                              >
                                Aktiv
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">
                            Alle 6 Farbbereiche (Hintergrund, Header, Karten, Akzent, Text, Rahmen) frei wählen
                          </p>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleActivateCustomDesign(target)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                            isCustomActive
                              ? 'bg-[#7DA2FF] text-[#0B0A22] border-[#7DA2FF]'
                              : 'bg-[#1A1630] hover:bg-[#251F3D] text-slate-100 border-[#322B56]'
                          }`}
                        >
                          <Pipette className="w-3 h-3" />
                          <span>{isCustomActive ? 'Aktiviert' : 'Aktivieren'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetCustomColors(target)}
                          title="Freie Farbauswahl für Design 5 zurücksetzen"
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#0E0B1A] hover:bg-[#1A1630] text-slate-300 border border-[#322B56] inline-flex items-center gap-1 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Standard</span>
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-3 border-t border-[#322B56] grid grid-cols-1 md:grid-cols-2 gap-3">
                        {CUSTOM_COLOR_COMPONENTS.map((comp) => {
                          const currentHex = palette[comp.key];
                          const draftKey = `${target}_${comp.key}`;
                          const inputVal = hexDrafts[draftKey] ?? currentHex;
                          return (
                            <div
                              key={comp.key}
                              className="p-3 rounded-xl bg-[#1A1630]/85 border border-[#322B56] space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {comp.label}
                                  </p>
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {comp.description}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label
                                    title={`${comp.label}: Farbpalette öffnen`}
                                    className="relative w-8 h-8 rounded-lg border border-white/25 overflow-hidden cursor-pointer shadow-inner shrink-0"
                                    style={{ backgroundColor: currentHex }}
                                  >
                                    <input
                                      type="color"
                                      value={currentHex}
                                      onChange={(e) =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          e.target.value,
                                          false
                                        )
                                      }
                                      aria-label={`Design 5 ${comp.label} Farbwähler`}
                                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                    />
                                  </label>
                                  <input
                                    type="text"
                                    value={inputVal}
                                    onChange={(e) =>
                                      handleUpdateCustomColor(
                                        target,
                                        comp.key,
                                        e.target.value,
                                        false
                                      )
                                    }
                                    maxLength={7}
                                    spellCheck={false}
                                    aria-label={`Design 5 ${comp.label} Hex-Wert`}
                                    className="w-[78px] px-2 py-1.5 rounded-lg bg-[#090714] border border-[#322B56] text-[11px] font-mono uppercase text-slate-200 focus:outline-none focus:border-[#7DA2FF]"
                                  />
                                </div>
                              </div>

                              <div data-dp-structural-grid="true" className="grid grid-cols-12 gap-1">
                                {COMPLETE_COLOR_PALETTE.map((swatchHex) => {
                                  const selected =
                                    currentHex.toUpperCase() === swatchHex.toUpperCase();
                                  return (
                                    <button
                                      key={swatchHex}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateCustomColor(
                                          target,
                                          comp.key,
                                          swatchHex,
                                          true
                                        )
                                      }
                                      title={`${comp.label}: ${swatchHex}`}
                                      aria-label={`${comp.label} ${swatchHex}`}
                                      className={`h-5 rounded-md border transition-transform hover:scale-110 ${
                                        selected
                                          ? 'border-white ring-2 ring-[#7DA2FF] scale-105'
                                          : 'border-white/15'
                                      }`}
                                      style={{ backgroundColor: swatchHex }}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Kachelfarben, „Automatisch einfärben“, Live-Vorschau & Zurücksetzen */}
              <div className="rounded-xl border border-[#322B56] bg-[#090714]/85 overflow-hidden">
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenDesign5ColorEditor((prev) => !prev)}
                    aria-expanded={openDesign5ColorEditor}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    <Palette
                      className="w-4 h-4 shrink-0"
                      style={{ color: design5Tokens.accent }}
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block">
                        Kachel-Farbwelt &amp; Automatisch einfärben
                      </span>
                      <span className="text-[11px] text-slate-400 block truncate">
                        Grund-/Akzentfarbe, harmonische Kachelfarben (WCAG 4,5:1) &amp; Live-Vorschau
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
                        openDesign5ColorEditor ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={handleResetDesign5Colors}
                    title="Alle Design-5-Farben zurücksetzen"
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[#1A1630] hover:bg-[#251F3D] text-slate-200 border border-[#322B56] inline-flex items-center gap-1 transition-colors shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Farben zurücksetzen</span>
                  </button>
                </div>

                {openDesign5ColorEditor && (
                  <div className="px-3.5 pb-4 pt-3 border-t border-[#322B56] space-y-4">
                    {/* Automatisch einfärben Schalter */}
                    <div className="p-3.5 rounded-xl bg-[#1A1630]/85 border border-[#322B56] flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white">
                          Automatisch einfärben
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Stimmt alle 12 Kachelfarben harmonisch auf deine gewählte Grund- und Akzentfarbe ab.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(resolvedDesign5Config.autoColorize)}
                        onClick={handleToggleDesign5AutoColorize}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          resolvedDesign5Config.autoColorize
                            ? 'bg-[#7DA2FF] border-[#7DA2FF] text-[#0B0A22]'
                            : 'bg-[#090714] border-[#322B56] text-slate-200 hover:border-[#7DA2FF]/60'
                        }`}
                      >
                        {resolvedDesign5Config.autoColorize ? 'Aktiv' : 'Ausgeschaltet'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {/* Akzentfarbe */}
                      <div className="p-3.5 rounded-xl bg-[#1A1630]/85 border border-[#322B56] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Akzentfarbe</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              Fokusrahmen, Fortschrittsbalken &amp; aktive Buttons
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label
                              title="Design 5 Akzentfarbe wählen"
                              className="relative w-8 h-8 rounded-lg border border-white/25 overflow-hidden cursor-pointer shadow-inner shrink-0"
                              style={{ backgroundColor: resolvedDesign5Config.accentColor }}
                            >
                              <input
                                type="color"
                                value={resolvedDesign5Config.accentColor}
                                onChange={(e) =>
                                  handleUpdateDesign5Color('accentColor', e.target.value, false)
                                }
                                aria-label="Design 5 Akzentfarbe Farbwähler"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={
                                design5Drafts.accentColor ?? resolvedDesign5Config.accentColor
                              }
                              onChange={(e) =>
                                handleUpdateDesign5Color('accentColor', e.target.value, false)
                              }
                              maxLength={7}
                              spellCheck={false}
                              aria-label="Design 5 Akzentfarbe Hex-Wert"
                              className="w-[80px] px-2 py-1.5 rounded-lg bg-[#090714] border border-[#322B56] text-[11px] font-mono uppercase text-white focus:outline-none focus:border-[#7DA2FF]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {DESIGN5_ACCENT_SWATCHES.map((swatch) => {
                            const selected =
                              resolvedDesign5Config.accentColor.toUpperCase() ===
                              swatch.hex.toUpperCase();
                            return (
                              <button
                                key={`d5-acc-${swatch.id}`}
                                type="button"
                                onClick={() =>
                                  handleUpdateDesign5Color('accentColor', swatch.hex, true)
                                }
                                title={`${swatch.label} (${swatch.hex})`}
                                aria-label={`Design 5 Akzent ${swatch.label}`}
                                className={`w-6 h-6 rounded-lg border transition-transform hover:scale-110 ${
                                  selected
                                    ? 'border-white ring-2 ring-white scale-105'
                                    : 'border-white/20'
                                }`}
                                style={{ backgroundColor: swatch.hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      {/* Grundfarbe */}
                      <div className="p-3.5 rounded-xl bg-[#1A1630]/85 border border-[#322B56] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white">Grundfarbe</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              Hintergrund — zu helle Farben werden automatisch abgedunkelt
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <label
                              title="Design 5 Grundfarbe wählen"
                              className="relative w-8 h-8 rounded-lg border border-white/25 overflow-hidden cursor-pointer shadow-inner shrink-0"
                              style={{ backgroundColor: resolvedDesign5Config.baseColor }}
                            >
                              <input
                                type="color"
                                value={resolvedDesign5Config.baseColor}
                                onChange={(e) =>
                                  handleUpdateDesign5Color('baseColor', e.target.value, false)
                                }
                                aria-label="Design 5 Grundfarbe Farbwähler"
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              />
                            </label>
                            <input
                              type="text"
                              value={design5Drafts.baseColor ?? resolvedDesign5Config.baseColor}
                              onChange={(e) =>
                                handleUpdateDesign5Color('baseColor', e.target.value, false)
                              }
                              maxLength={7}
                              spellCheck={false}
                              aria-label="Design 5 Grundfarbe Hex-Wert"
                              className="w-[80px] px-2 py-1.5 rounded-lg bg-[#090714] border border-[#322B56] text-[11px] font-mono uppercase text-white focus:outline-none focus:border-[#7DA2FF]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {DESIGN4_BASE_PRESETS.map((preset) => {
                            const selected =
                              resolvedDesign5Config.baseColor.toUpperCase() ===
                              preset.hex.toUpperCase();
                            return (
                              <button
                                key={`d5-base-${preset.id}`}
                                type="button"
                                onClick={() =>
                                  handleUpdateDesign5Color('baseColor', preset.hex, true)
                                }
                                title={`${preset.label} (${preset.hex})`}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                                  selected
                                    ? 'bg-[#251F3D] border-white text-white'
                                    : 'bg-[#090714] border-[#322B56] text-slate-300 hover:text-white'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                                  style={{ backgroundColor: preset.hex }}
                                />
                                <span>{preset.label.split(' ')[0]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Live-Vorschau der Kacheln */}
                    <div
                      className="rounded-xl p-3 border space-y-2.5"
                      style={{
                        backgroundColor: design5Tokens.bg,
                        borderColor: design5Tokens.border,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-white">Live-Kachelvorschau</span>
                        <span className="font-mono text-slate-300 tabular-nums">
                          Akzent-Kontrast: {design5Tokens.accentContrastRatio.toFixed(1)}:1 ·{' '}
                          {resolvedDesign5Config.autoColorize
                            ? 'Harmonisch eingefärbt'
                            : 'Individuelle Kachelfarben'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {(['continue', 'movie', 'series', 'music'] as const).map((tid) => {
                          const tileCfg = resolvedDesign5Config.tiles.find((t) => t.id === tid);
                          const c = resolveTileAccessibleColors(tileCfg?.color ?? '#2D4FA8');
                          return (
                            <div
                              key={`d5-prev-${tid}`}
                              className="p-2.5 rounded-2xl border flex flex-col justify-between gap-2"
                              style={{
                                backgroundColor: c.bg,
                                borderColor: c.border,
                                color: c.text,
                              }}
                            >
                              <span className="text-[11px] font-display font-bold truncate">
                                {DESIGN5_TILE_META[tid].label}
                              </span>
                              <span className="text-[10px] font-mono opacity-85 tabular-nums">
                                Kontrast {c.contrastRatio.toFixed(1)}:1
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Animationen reduzieren */}
            <div className="rounded-xl bg-[#0B0E14]/60 border border-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <h4 className="font-display text-xs sm:text-sm font-semibold text-white">
                  Animationen reduzieren
                </h4>
                <p className="text-[11px] text-slate-400">
                  Schaltet Shimmer-Effekte bei Lade-Platzhaltern (Skeleton-Loadern) und weiche Übergänge ab.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(preferences.reduceAnimations)}
                onClick={() => {
                  const next = !Boolean(preferences.reduceAnimations);
                  void persistPreferences(
                    { ...preferences, reduceAnimations: next },
                    next
                      ? 'Animationen reduzieren aktiviert (Shimmer deaktiviert).'
                      : 'Standard-Animationen wieder aktiviert.'
                  );
                }}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  preferences.reduceAnimations
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : 'bg-[#121722] border-slate-700 text-slate-200 hover:border-amber-400/60'
                }`}
              >
                {preferences.reduceAnimations ? 'Aktiv' : 'Ausgeschaltet'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Unterpunkt 3: Startbildschirm-Reihenfolge (alle Rubriken frei sortierbar & einzeln ausblendbar) */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.homeOrder ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('homeOrder')}
          aria-expanded={openSections.homeOrder}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <LayoutList className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Startbildschirm-Reihenfolge (Desktop, Tablet &amp; Handy)
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {hiddenHomeSections.length > 0
                  ? `${hiddenHomeSections.length} ausgeblendet · `
                  : 'Alle sichtbar · '}
                {normalizedHomeOrder
                  .filter((k) => !hiddenHomeSet.has(k))
                  .map((k) => HOME_ROW_META[k]?.label)
                  .filter(Boolean)
                  .join(' → ') || 'Alle Rubriken ausgeblendet'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.homeOrder ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.homeOrder && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                Sortiere alle Rubriken für Desktop, Tablet und Smartphone per Pfeiltasten oder Drag
                &amp; Drop und blende jeden Menüpunkt bei Bedarf einzeln aus.
              </p>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hiddenHomeSections.length > 0 && (
                  <button
                    type="button"
                    onClick={handleShowAllHomeSections}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-amber-300 hover:text-amber-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Alle einblenden</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleResetAppearance}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Standard</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5 p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Kopfbereich auf der Startseite
                </span>
                <span className="text-[11px] text-slate-500">Standard: Aus</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div
                  className={`p-3 rounded-xl bg-[#121722] border flex items-center justify-between gap-3 transition-opacity ${
                    showHomeCategoryTabs
                      ? 'border-slate-700/80'
                      : 'border-slate-800/70 opacity-80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <LayoutGrid className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        Rubrikenauswahl
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {showHomeCategoryTabs
                          ? 'Leiste (Alle Reihen, Filme, Serien, …) sichtbar'
                          : 'Standardmäßig ausgeblendet'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleHomeCategoryTabs}
                    aria-pressed={showHomeCategoryTabs}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      !showHomeCategoryTabs
                        ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
                        : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    {showHomeCategoryTabs ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ausblenden</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Einblenden</span>
                      </>
                    )}
                  </button>
                </div>

                <div
                  className={`p-3 rounded-xl bg-[#121722] border flex items-center justify-between gap-3 transition-opacity ${
                    showHomeFilterSearch
                      ? 'border-slate-700/80'
                      : 'border-slate-800/70 opacity-80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Search className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        Suche, Genre-Filter &amp; Sortierung
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {showHomeFilterSearch
                          ? 'Suchleiste unter der Rubrikenauswahl sichtbar'
                          : 'Standardmäßig ausgeblendet'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleHomeFilterSearch}
                    aria-pressed={showHomeFilterSearch}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      !showHomeFilterSearch
                        ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
                        : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    {showHomeFilterSearch ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Ausblenden</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Einblenden</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* Frei sortierbare Startbildschirm-Reihen */}
              {normalizedHomeOrder.map((rowKey, idx) => {
                const meta = HOME_ROW_META[rowKey];
                if (!meta) return null;
                const Icon = meta.icon;
                const isDragged = draggedKey === rowKey;
                const isDragOver = dragOverKey === rowKey && draggedKey !== rowKey;
                const isHidden = hiddenHomeSet.has(rowKey);
                const disabledByDuckSettings =
                  !duckAssistantEnabled &&
                  (rowKey === 'ask_duck' || rowKey === 'recommendations');
                return (
                  <div
                    key={rowKey}
                    draggable
                    onDragStart={() => setDraggedKey(rowKey)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverKey !== rowKey) setDragOverKey(rowKey);
                    }}
                    onDragLeave={() => {
                      if (dragOverKey === rowKey) setDragOverKey(null);
                    }}
                    onDrop={() => handleDropHomeRow(rowKey)}
                    onDragEnd={() => {
                      setDraggedKey(null);
                      setDragOverKey(null);
                    }}
                    className={`p-3.5 rounded-xl bg-[#0B0E14] border flex items-center justify-between gap-3 transition-all cursor-grab active:cursor-grabbing ${
                      isDragOver
                        ? 'border-amber-400 bg-amber-400/5'
                        : isDragged
                          ? 'border-amber-400/50 opacity-60'
                          : isHidden || disabledByDuckSettings
                            ? 'border-slate-800/60 opacity-60 hover:opacity-90'
                            : 'border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#121722] border border-slate-800 text-slate-300 font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />
                      <Icon className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{meta.label}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {disabledByDuckSettings
                            ? 'Über Enten-Assistent-Einstellungen ausgeschaltet'
                            : isHidden
                              ? 'Auf der Startseite ausgeblendet'
                              : meta.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleHomeSectionVisibility(rowKey, meta.label)}
                        aria-pressed={!isHidden}
                        title={
                          isHidden
                            ? `${meta.label} auf Startseite einblenden`
                            : `${meta.label} auf Startseite ausblenden`
                        }
                        aria-label={
                          isHidden
                            ? `${meta.label} auf Startseite einblenden`
                            : `${meta.label} auf Startseite ausblenden`
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          isHidden
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
                            : 'bg-[#121722] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        {isHidden ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Einblenden</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Ausblenden</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveHomeRow(idx, -1)}
                        disabled={idx === 0}
                        title={`${meta.label} nach oben verschieben`}
                        aria-label={`${meta.label} nach oben verschieben`}
                        className="p-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none border border-slate-800 text-slate-300 hover:text-white transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveHomeRow(idx, 1)}
                        disabled={idx === normalizedHomeOrder.length - 1}
                        title={`${meta.label} nach unten verschieben`}
                        aria-label={`${meta.label} nach unten verschieben`}
                        className="p-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none border border-slate-800 text-slate-300 hover:text-white transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {prefsError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{prefsError}</span>
              </div>
            )}

            {prefsNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{prefsNotice}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unterpunkt 3b: Startbildschirm-Reihenfolge separat für Android TV & Google TV */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.tvHomeOrder ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('tvHomeOrder')}
          aria-expanded={openSections.tvHomeOrder}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Tv className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Startbildschirm-Reihenfolge (Android TV &amp; Google TV)
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {!hasCustomTvHomeOrder ? 'Übernimmt Standard · ' : 'Eigene TV-Reihenfolge · '}
                {tvHiddenHomeSections.length > 0
                  ? `${tvHiddenHomeSections.length} ausgeblendet · `
                  : 'Alle sichtbar · '}
                {normalizedTvHomeOrder
                  .filter((k) => !tvHiddenHomeSet.has(k))
                  .map((k) => HOME_ROW_META[k]?.label)
                  .filter(Boolean)
                  .join(' → ') || 'Alle Rubriken ausgeblendet'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.tvHomeOrder ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.tvHomeOrder && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                Lege Reihenfolge und Sichtbarkeit der Startbildschirm-Rubriken separat für den
                Fernseher fest – unabhängig von Desktop, Tablet und Smartphone.
              </p>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {tvHiddenHomeSections.length > 0 && (
                  <button
                    type="button"
                    onClick={handleShowAllTvHomeSections}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-amber-300 hover:text-amber-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Alle einblenden</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyStandardOrderToTv}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Vom Standard übernehmen</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetTvHomeOrder}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Standard</span>
                </button>
              </div>
            </div>

            {!hasCustomTvHomeOrder && (
              <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-300">
                Aktuell spiegelt Android TV &amp; Google TV noch deine normale Reihenfolge. Sobald du
                hier eine Rubrik verschiebst oder ein-/ausblendest, wird das TV-Layout dauerhaft
                getrennt gespeichert.
              </div>
            )}

            <div className="space-y-2.5">
              {normalizedTvHomeOrder.map((rowKey, idx) => {
                const meta = HOME_ROW_META[rowKey];
                if (!meta) return null;
                const Icon = meta.icon;
                const isDragged = tvDraggedKey === rowKey;
                const isDragOver = tvDragOverKey === rowKey && tvDraggedKey !== rowKey;
                const isHidden = tvHiddenHomeSet.has(rowKey);
                const disabledByDuckSettings =
                  !duckAssistantEnabled &&
                  (rowKey === 'ask_duck' || rowKey === 'recommendations');
                return (
                  <div
                    key={`tv_${rowKey}`}
                    draggable
                    onDragStart={() => setTvDraggedKey(rowKey)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (tvDragOverKey !== rowKey) setTvDragOverKey(rowKey);
                    }}
                    onDragLeave={() => {
                      if (tvDragOverKey === rowKey) setTvDragOverKey(null);
                    }}
                    onDrop={() => handleDropTvHomeRow(rowKey)}
                    onDragEnd={() => {
                      setTvDraggedKey(null);
                      setTvDragOverKey(null);
                    }}
                    className={`p-3.5 rounded-xl bg-[#0B0E14] border flex items-center justify-between gap-3 transition-all cursor-grab active:cursor-grabbing ${
                      isDragOver
                        ? 'border-amber-400 bg-amber-400/5'
                        : isDragged
                          ? 'border-amber-400/50 opacity-60'
                          : isHidden || disabledByDuckSettings
                            ? 'border-slate-800/60 opacity-60 hover:opacity-90'
                            : 'border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#121722] border border-slate-800 text-slate-300 font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />
                      <Icon className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{meta.label}</p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {disabledByDuckSettings
                            ? 'Über Enten-Assistent-Einstellungen ausgeschaltet'
                            : isHidden
                              ? 'Auf TV-Startseite ausgeblendet'
                              : meta.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleTvHomeSectionVisibility(rowKey, meta.label)}
                        aria-pressed={!isHidden}
                        title={
                          isHidden
                            ? `${meta.label} auf TV-Startseite einblenden`
                            : `${meta.label} auf TV-Startseite ausblenden`
                        }
                        aria-label={
                          isHidden
                            ? `${meta.label} auf TV-Startseite einblenden`
                            : `${meta.label} auf TV-Startseite ausblenden`
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          isHidden
                            ? 'bg-amber-400/15 border-amber-400/50 text-amber-300 hover:bg-amber-400/25'
                            : 'bg-[#121722] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        {isHidden ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Einblenden</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Ausblenden</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveTvHomeRow(idx, -1)}
                        disabled={idx === 0}
                        title={`${meta.label} auf TV nach oben verschieben`}
                        aria-label={`${meta.label} auf TV nach oben verschieben`}
                        className="p-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none border border-slate-800 text-slate-300 hover:text-white transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveTvHomeRow(idx, 1)}
                        disabled={idx === normalizedTvHomeOrder.length - 1}
                        title={`${meta.label} auf TV nach unten verschieben`}
                        aria-label={`${meta.label} auf TV nach unten verschieben`}
                        className="p-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none border border-slate-800 text-slate-300 hover:text-white transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {prefsError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{prefsError}</span>
              </div>
            )}

            {prefsNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{prefsNotice}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unterpunkt: Google TV Startbildschirm-Kanäle */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.googleTv ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('googleTv')}
          aria-expanded={openSections.googleTv}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Tv className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Google TV
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                {selectedGoogleTvChannels.length} von {GOOGLE_TV_MAX_CHANNELS} ausgewählt
                {activeGoogleTvChannels.length > 0
                  ? ` · ${activeGoogleTvChannels
                      .map((k) => HOME_ROW_META[k]?.label ?? k)
                      .join(', ')}`
                  : ' · Rubriken für den TV-Startbildschirm festlegen'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-semibold text-amber-300 tabular-nums">
              {selectedGoogleTvChannels.length} von {GOOGLE_TV_MAX_CHANNELS} ausgewählt
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                openSections.googleTv ? 'rotate-180 text-amber-400' : ''
              }`}
            />
          </div>
        </button>

        {openSections.googleTv && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                Wähle bis zu <strong className="text-white">4 Rubriken</strong>, die als Kanäle auf
                dem Google-TV-Startbildschirm veröffentlicht werden sollen. Die Auswahl gilt für dein
                Profil auf allen TV-Geräten, sofern dir dort vom Admin der Vorrang zugewiesen ist.
              </p>
              <span className="px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-amber-400/40 text-xs font-semibold text-amber-300 tabular-nums shrink-0">
                {selectedGoogleTvChannels.length} von {GOOGLE_TV_MAX_CHANNELS} ausgewählt
              </span>
            </div>

            {googleTvDeviceState?.priorityUsername &&
              googleTvDeviceState.priorityUsername !== user.username && (
                <div
                  role="status"
                  className="p-3.5 rounded-xl bg-sky-950/35 border border-sky-500/40 text-xs text-sky-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>
                    Auf diesem Gerät ist aktuell{' '}
                    <strong className="text-white">
                      {googleTvDeviceState.priorityDisplayName || googleTvDeviceState.priorityUsername}
                    </strong>{' '}
                    als Vorrang-Nutzer festgelegt. Deine Auswahl hier wird trotzdem für dein Profil
                    gespeichert und sofort aktiv, sobald dir das Gerät im Admin-Bereich zugewiesen wird.
                  </span>
                </div>
              )}

            <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/90 space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
              <p>
                • <strong className="text-white">Erster Kanal = Standardkanal:</strong> Die zuerst
                ausgewählte Rubrik erscheint automatisch auf dem Google-TV-Startbildschirm. Jeder
                weitere Kanal (2 bis 4) muss einmalig über einen Systemdialog bestätigt werden.
              </p>
              <p>
                • <strong className="text-white">Reihenfolge auf dem Startbildschirm:</strong> Position
                und Sortierung der Reihen legt das System bzw. du selbst fest – die Reihen lassen sich
                direkt auf dem Google-TV-Startbildschirm verschieben.
              </p>
              <p>
                • <strong className="text-white">„Weiterschauen“:</strong> Ist eine eigene Systemreihe
                und zählt nicht zu den 4 Rubriken.
              </p>
            </div>

            {googleTvLimitError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-950/55 border border-red-700/80 text-xs font-medium text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{googleTvLimitError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              {googleTvEligibleRubrics.map((rubric) => {
                const meta = HOME_ROW_META[rubric.key];
                const Icon = meta?.icon ?? Tv;
                const isBlocked = googleTvBlockedSet.has(rubric.key);
                const selectedIndex = selectedGoogleTvChannels.indexOf(rubric.key);
                const isSelected = selectedIndex >= 0;
                const isDefaultChannel = selectedIndex === 0 && !isBlocked;
                const isNativeBrowsable =
                  googleTvNativeStatus?.browsableChannelKeys.includes(rubric.key) ?? false;
                const isNativePending =
                  googleTvNativeStatus?.pendingApprovalKeys.includes(rubric.key) ?? false;
                const isNativeDeclined =
                  googleTvNativeStatus?.declinedChannelKeys.includes(rubric.key) ?? false;

                return (
                  <div
                    key={`gtv_${rubric.key}`}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      isBlocked
                        ? 'bg-[#0B0E14]/60 border-slate-800/60 opacity-60'
                        : isSelected
                          ? 'bg-[#0B0E14] border-amber-400/60'
                          : 'bg-[#0B0E14] border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                          isBlocked
                            ? 'bg-[#121722] border-slate-800 text-slate-500'
                            : isSelected
                              ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                              : 'bg-[#121722] border-slate-800 text-slate-400'
                        }`}
                      >
                        {isBlocked ? <Lock className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs sm:text-sm font-semibold text-white truncate">
                            {rubric.label}
                          </p>
                          {isDefaultChannel && (
                            <span className="text-[11px] font-semibold text-amber-300">
                              Standardkanal (1)
                            </span>
                          )}
                          {isSelected && !isDefaultChannel && !isBlocked && (
                            <span className="text-[11px] font-medium text-slate-300 tabular-nums">
                              Kanal {selectedIndex + 1}
                            </span>
                          )}
                          {isBlocked && (
                            <span className="text-[11px] font-medium text-red-300">
                              Gesperrt (Admin)
                            </span>
                          )}
                          {!isBlocked && isSelected && googleTvNativeStatus?.supported && (
                            <span
                              className={`text-[11px] font-medium ${
                                isNativeBrowsable
                                  ? 'text-emerald-300'
                                  : isNativeDeclined
                                    ? 'text-amber-300'
                                    : 'text-slate-400'
                              }`}
                            >
                              {isNativeBrowsable
                                ? '· Auf Startbildschirm aktiv'
                                : isNativeDeclined
                                  ? '· Bestätigung abgelehnt'
                                  : isNativePending
                                    ? '· Warte auf TV-Bestätigung'
                                    : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                          {isBlocked
                            ? 'Vom Administrator für den Google-TV-Startbildschirm gesperrt (z. B. Kinderschutz).'
                            : rubric.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isBlocked &&
                        isSelected &&
                        displayInfo.isTv &&
                        !isNativeBrowsable &&
                        (isNativePending || (googleTvNativeStatus?.supported && selectedIndex > 0)) &&
                        onRequestGoogleTvChannelConfirmation && (
                          <button
                            type="button"
                            onClick={() => onRequestGoogleTvChannelConfirmation(rubric.key)}
                            className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            Am TV bestätigen
                          </button>
                        )}

                      <button
                        type="button"
                        role="switch"
                        aria-checked={isSelected && !isBlocked}
                        aria-disabled={isBlocked}
                        disabled={savingPrefs || isBlocked}
                        aria-label={`Google-TV-Kanal ${rubric.label} ${
                          isBlocked
                            ? 'vom Admin gesperrt'
                            : isSelected
                              ? 'ausschalten'
                              : 'einschalten'
                        }`}
                        onClick={() => void handleToggleGoogleTvChannel(rubric.key, rubric.label)}
                        className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50 ${
                          isBlocked
                            ? 'bg-[#121722] border-slate-800 text-slate-500 cursor-not-allowed'
                            : isSelected
                              ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                              : 'bg-[#121722] border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                        }`}
                      >
                        <span
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                            isBlocked
                              ? 'bg-slate-800'
                              : isSelected
                                ? 'bg-amber-400'
                                : 'bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
                              isSelected && !isBlocked ? 'translate-x-4.5' : 'translate-x-1'
                            }`}
                          />
                        </span>
                        <span>{isBlocked ? 'Gesperrt' : isSelected ? 'Ein' : 'Aus'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {prefsNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{prefsNotice}</span>
              </div>
            )}
            {prefsError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/55 border border-red-700/80 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{prefsError}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unterpunkt: Einstellung Enten Player */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.entenPlayer ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('entenPlayer')}
          aria-expanded={openSections.entenPlayer}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <PlayCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Einstellung Enten Player
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                Bedienelemente:{' '}
                {currentControlsTimeoutSec === 0
                  ? 'Dauerhaft'
                  : `${currentControlsTimeoutSec} Sek.`}{' '}
                · Zurück: {formatPlayerSeekDurationLabel(currentSeekBackwardSec)} · Vor:{' '}
                {formatPlayerSeekDurationLabel(currentSeekForwardSec)} · TV-Upscaling:{' '}
                {preferences.playerTvUpscalingEnabled === true ? 'Ein' : 'Aus'} · Bildverbesserung:{' '}
                {preferences.playerMobileEnhanceEnabled === true ? 'Ein' : 'Aus'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.entenPlayer ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.entenPlayer && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <p className="text-xs text-slate-400 leading-relaxed">
              Lege fest, wie lange die Bedienelemente im Enten Player eingeblendet bleiben, welche
              Sprungweite verwendet wird und ob optionale Bildverbesserungen oder TV-Upscaling
              manuell aktiviert werden (standardmäßig alles aus).
            </p>

            <EntenPlayerSettingsPanel
              preferences={preferences}
              deviceMode={playerDeviceMode}
              isAndroidTv={displayInfo.isAndroidTv}
              isGoogleTv={displayInfo.isGoogleTv}
              saving={savingPrefs}
              notice={prefsNotice}
              error={prefsError}
              onUpdateSettings={handleUpdateEntenPlayerSettings}
            />
          </div>
        )}
      </section>

      {/* Unterpunkt 4: Audio- & MP3-Player-Einstellung */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.audio ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('audio')}
          aria-expanded={openSections.audio}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Audio
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                MP3- &amp; Musikwiedergabe:{' '}
                {currentAudioMode === 'external' ? 'Externer Player' : 'Enten Player'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.audio ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.audio && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Lege fest, ob MP3s und andere Musikdateien direkt im integrierten Enten Player oder
              über einen externen Audio-Player (z. B. VLC, foobar2000, AIMP oder System-Player)
              abgespielt werden sollen.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => handleSelectAudioPlayerMode('internal')}
                aria-pressed={currentAudioMode === 'internal'}
                className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
                  currentAudioMode === 'internal'
                    ? 'bg-amber-400/10 border-amber-400 ring-1 ring-amber-400/35'
                    : 'bg-[#0B0E14] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    currentAudioMode === 'internal'
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'bg-[#121722] border-slate-800 text-amber-400'
                  }`}
                >
                  <PlayCircle className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Enten Player</span>
                    {currentAudioMode === 'internal' && (
                      <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Spielt MP3s und Alben direkt im Enten Player ab — inklusive Warteschlange und
                    Wiedergabefortschritt auf dem NAS.
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => handleSelectAudioPlayerMode('external')}
                aria-pressed={currentAudioMode === 'external'}
                className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
                  currentAudioMode === 'external'
                    ? 'bg-amber-400/10 border-amber-400 ring-1 ring-amber-400/35'
                    : 'bg-[#0B0E14] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    currentAudioMode === 'external'
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'bg-[#121722] border-slate-800 text-amber-400'
                  }`}
                >
                  <ExternalLink className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">Externer Player</span>
                    {currentAudioMode === 'external' && (
                      <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Öffnet MP3-Dateien per M3U-Übergabe und NAS-Direktpfad in deinem installierten
                    externen Musik-Player.
                  </p>
                </div>
              </button>
            </div>

            {prefsError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{prefsError}</span>
              </div>
            )}

            {prefsNotice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{prefsNotice}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Unterpunkt 4b: Energiesparmodus (Battery-Saver) */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.batterySaver ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('batterySaver')}
          aria-expanded={openSections.batterySaver}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl bg-[#0B0E14] border flex items-center justify-center shrink-0 ${
                effectiveBatterySaver.isActive
                  ? 'border-amber-400/60 text-amber-400'
                  : 'border-slate-800 text-amber-400'
              }`}
            >
              {effectiveBatterySaver.telemetry.isCharging ? (
                <BatteryCharging className="w-4 h-4" />
              ) : effectiveBatterySaver.isActive ? (
                <BatteryLow className="w-4 h-4" />
              ) : (
                <Battery className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Energiesparmodus
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                {batterySaverConfig.mode === 'always'
                  ? 'Immer aktiv'
                  : batterySaverConfig.mode === 'off'
                    ? 'Ausgeschaltet'
                    : `Automatisch ab ≤ ${batterySaverConfig.thresholdPercent}%`}
                {effectiveBatterySaver.telemetry.levelPercent !== null
                  ? ` · Akku ${effectiveBatterySaver.telemetry.levelPercent}%${
                      effectiveBatterySaver.telemetry.isCharging ? ' (lädt)' : ''
                    }`
                  : ''}
                {effectiveBatterySaver.isActive ? ' · Sparbetrieb aktiv' : ''}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.batterySaver ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.batterySaver && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Reduziert bei niedrigem Akkustand (oder aktivem System-Energiesparmodus) automatisch
              die UI-Polling-Frequenz (Uhrzeit, NAS-Status-Pings, Slider &amp; Player-Fortschritt)
              und pausiert automatische Hintergrund-Synchronisationen wie Auto-Scans und
              Metadaten-Nachladungen.
            </p>

            {/* Aktueller Gerätestatus */}
            <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <Zap
                  className={`w-4 h-4 shrink-0 ${
                    effectiveBatterySaver.isActive ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                />
                <span className="text-slate-200 font-medium">
                  {effectiveBatterySaver.isActive
                    ? effectiveBatterySaver.reason === 'manual_always'
                      ? 'Sparmodus manuell aktiviert'
                      : effectiveBatterySaver.reason === 'os_power_save'
                        ? 'Durch System-Energiesparmodus aktiviert'
                        : `Durch niedrigen Akkustand (≤ ${batterySaverConfig.thresholdPercent}%) aktiviert`
                    : batterySaverConfig.mode === 'off'
                      ? 'Energiesparmodus deaktiviert'
                      : 'Normalbetrieb · Akku im grünen Bereich'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                {effectiveBatterySaver.telemetry.levelPercent !== null
                  ? `${effectiveBatterySaver.telemetry.levelPercent}%${
                      effectiveBatterySaver.telemetry.isCharging ? ' · Netzbetrieb' : ' · Akkubetrieb'
                    }`
                  : 'Akkustand: über Gerätesensor'}
              </span>
            </div>

            {/* Modus-Auswahl */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'auto' as BatterySaverMode,
                    label: 'Automatisch',
                    desc: `Aktiv bei ≤ ${batterySaverConfig.thresholdPercent}% (ohne Ladekabel) oder System-Sparmodus`,
                  },
                  {
                    id: 'always' as BatterySaverMode,
                    label: 'Immer aktiv',
                    desc: 'Reduziert Polling und pausiert Hintergrund-Sync dauerhaft',
                  },
                  {
                    id: 'off' as BatterySaverMode,
                    label: 'Aus',
                    desc: 'Volle Aktualisierungsrate und alle Hintergrund-Syncs aktiv',
                  },
                ] as const
              ).map((opt) => {
                const active = batterySaverConfig.mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingPrefs}
                    onClick={() =>
                      handleUpdateBatterySaver(
                        { mode: opt.id },
                        `Energiesparmodus auf „${opt.label}“ umgestellt.`
                      )
                    }
                    aria-pressed={active}
                    className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                      active
                        ? 'bg-amber-400/10 border-amber-400/70 text-white'
                        : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{opt.label}</span>
                      {active && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Akkuschwelle für Automatik */}
            {batterySaverConfig.mode === 'auto' && (
              <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-semibold text-white">
                    Schwellenwert für niedrigen Akkustand
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Aktiviert den Energiesparmodus automatisch, sobald der Akku diesen Wert
                    unterschreitet.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[15, 20, 25, 30].map((pct) => {
                    const active = batterySaverConfig.thresholdPercent === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={savingPrefs}
                        onClick={() =>
                          handleUpdateBatterySaver(
                            { thresholdPercent: pct },
                            `Akku-Schwellenwert auf ${pct}% gesetzt.`
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
                          active
                            ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                            : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Einzelne Sparmaßnahmen */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingPrefs}
                  checked={batterySaverConfig.reduceUiPolling}
                  onChange={(e) =>
                    handleUpdateBatterySaver(
                      { reduceUiPolling: e.target.checked },
                      e.target.checked
                        ? 'Reduziertes UI-Polling im Energiesparmodus aktiviert.'
                        : 'UI-Polling bleibt im Energiesparmodus unverändert.'
                    )
                  }
                  className="mt-0.5 accent-amber-400 rounded"
                />
                <div className="space-y-0.5">
                  <span className="block text-xs font-semibold text-white">
                    UI-Polling reduzieren
                  </span>
                  <span className="block text-[11px] text-slate-400 leading-relaxed">
                    Verlängert Abfrageintervalle für Status-Checks, Live-Uhr, Slider und Player.
                  </span>
                </div>
              </label>

              <label className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingPrefs}
                  checked={batterySaverConfig.pauseBackgroundSync}
                  onChange={(e) =>
                    handleUpdateBatterySaver(
                      { pauseBackgroundSync: e.target.checked },
                      e.target.checked
                        ? 'Hintergrund-Synchronisation wird bei niedrigem Akku pausiert.'
                        : 'Hintergrund-Synchronisation läuft auch bei niedrigem Akku weiter.'
                    )
                  }
                  className="mt-0.5 accent-amber-400 rounded"
                />
                <div className="space-y-0.5">
                  <span className="block text-xs font-semibold text-white">
                    Hintergrund-Sync pausieren
                  </span>
                  <span className="block text-[11px] text-slate-400 leading-relaxed">
                    Pausiert automatische NAS-Scans, Puffer-Abgleich und Cover-Nachladungen.
                  </span>
                </div>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Unterpunkt 5: Google Drive Profil-Backup */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.driveBackup ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('driveBackup')}
          aria-expanded={openSections.driveBackup}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Google Drive Profil-Backup
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {googleAccessToken
                  ? `Verbunden mit ${googleUser?.email || googleUser?.displayName || 'Google'} · Manuell sichern`
                  : 'Profilinformationen manuell als JSON auf Google Drive sichern'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.driveBackup ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.driveBackup && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
            <p className="text-xs text-slate-400 leading-relaxed">
              Sichere deine Profilinformationen (Benutzername, Anzeigename, Rolle, Profilbild,
              Design- &amp; Startbildschirm-Reihenfolge sowie Watchlist- und Favoriten-Übersicht)
              jederzeit manuell als{' '}
              <code className="font-mono text-amber-300">
                {getProfileBackupFileName(user.username)}
              </code>{' '}
              auf deinem Google Drive. Passwörter werden niemals exportiert.
            </p>

            {!googleAccessToken ? (
              <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-semibold text-white">
                    {googleUser
                      ? `Google-Konto (${googleUser.email || googleUser.displayName}) erneut autorisieren`
                      : 'Mit Google Drive verbinden'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {googleUser
                      ? 'Aus Sicherheitsgründen wird das Drive-Token nur im Arbeitsspeicher gehalten. Bitte kurz neu anmelden.'
                      : 'Es wird ausschließlich Zugriff auf Dateien erteilt, die EntenCenter selbst auf Google Drive erstellt.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleConnect}
                  disabled={driveAuthBusy}
                  className="px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 border border-slate-300 text-slate-900 text-xs font-semibold flex items-center gap-2.5 shadow-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>
                    {driveAuthBusy ? 'Verbinde mit Google...' : 'Sign in with Google'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {googleUser?.photoURL ? (
                      <img
                        src={googleUser.photoURL}
                        alt={googleUser.displayName || 'Google Konto'}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
                        <Cloud className="w-4 h-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {googleUser?.displayName || 'Google-Konto verbunden'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {googleUser?.email || 'Drive-Dateizugriff aktiv'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void refreshDriveFileStatus(googleAccessToken)}
                      disabled={driveChecking || driveSaving}
                      title="Google-Drive-Status aktualisieren"
                      className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${driveChecking ? 'animate-spin text-amber-400' : ''}`}
                      />
                      <span>Prüfen</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleGoogleDisconnect}
                      disabled={driveAuthBusy || driveSaving}
                      className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Trennen</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Bereich 1: Backup erstellen */}
                  <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                        Backup erstellen
                      </p>
                      <p className="text-xs font-semibold text-white">
                        {driveChecking
                          ? 'Suche vorhandene Profil-Sicherung auf Google Drive...'
                          : driveExistingFile
                            ? `Vorhandene Sicherung: ${driveExistingFile.name}`
                            : 'Noch keine Profil-Sicherung auf Google Drive vorhanden'}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {driveExistingFile?.modifiedTime
                          ? `Zuletzt gesichert am ${new Date(
                              driveExistingFile.modifiedTime
                            ).toLocaleString('de-DE')}${
                              driveExistingFile.size
                                ? ` · ${formatBackupFileSize(driveExistingFile.size)}`
                                : ''
                            }`
                          : `Ziel-Dateiname: ${getProfileBackupFileName(user.username)}`}
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Sichert Einstellungen, Merkliste, Favoriten und deinen Sehverlauf als JSON auf Google Drive.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleManualDriveBackup()}
                      disabled={driveSaving || driveChecking || driveRestoring}
                      className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <CloudUpload className="w-4 h-4 shrink-0" />
                      <span>
                        {driveSaving
                          ? 'Speichere auf Google Drive...'
                          : 'Backup jetzt auf Google Drive erstellen'}
                      </span>
                    </button>
                  </div>

                  {/* Bereich 2: Backup wiederherstellen */}
                  <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                          Backup wiederherstellen
                        </p>
                        <button
                          type="button"
                          onClick={() => void refreshDriveFileStatus(googleAccessToken)}
                          disabled={driveChecking || driveRestoring}
                          className="text-[11px] text-slate-400 hover:text-amber-300 flex items-center gap-1 transition-colors"
                        >
                          <RefreshCw className={`w-3 h-3 ${driveChecking ? 'animate-spin text-amber-400' : ''}`} />
                          <span>Liste aktualisieren</span>
                        </button>
                      </div>

                      {driveChecking && driveBackupFiles.length === 0 ? (
                        <p className="text-xs text-slate-400">Lade Sicherungen aus Google Drive…</p>
                      ) : driveBackupFiles.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          Keine gespeicherten Profil-Backups auf Google Drive gefunden.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                          {driveBackupFiles.map((file) => {
                            const isInspecting = drivePreparingRestoreId === file.id;
                            return (
                              <div
                                key={file.id}
                                className="p-3 rounded-lg bg-[#121722] border border-slate-800/90 flex flex-wrap items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <p className="text-xs font-medium text-white truncate">
                                    {file.name}
                                  </p>
                                  <p className="text-[11px] text-slate-400 tabular-nums truncate">
                                    {file.modifiedTime
                                      ? new Date(file.modifiedTime).toLocaleString('de-DE')
                                      : 'Datum unbekannt'}
                                    {' · '}
                                    {formatBackupFileSize(file.size)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={isInspecting || driveRestoring || !onRestoreBackupPayload}
                                  onClick={() => void handleInspectDriveBackupForRestore(file)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-amber-400 hover:text-slate-950 disabled:opacity-60 border border-amber-400/50 text-xs font-semibold text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                                >
                                  {isInspecting ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isInspecting ? 'Prüfe…' : 'Wiederherstellen'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {localPreRestoreSnapshot && (
                      <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          Automatische Zwischensicherung vom{' '}
                          {new Date(localPreRestoreSnapshot.savedAt).toLocaleString('de-DE')}
                        </p>
                        <button
                          type="button"
                          disabled={driveRestoring || !onRestoreBackupPayload}
                          onClick={() => void handleRestoreLocalPreSnapshot()}
                          className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3 text-amber-400" />
                          <span>Vorherigen Stand zurückholen</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {driveRestoreProgress && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-4 rounded-xl bg-[#0B0E14] border border-amber-400/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-amber-200 flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                        <span>{driveRestoreProgress.label}</span>
                      </span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {Math.min(100, Math.max(0, Math.round(driveRestoreProgress.percent)))}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(4, driveRestoreProgress.percent))}%` }}
                      />
                    </div>
                  </div>
                )}

                {Boolean(driveRestoreError) && (
                  <AppErrorBanner
                    compact
                    error={driveRestoreError}
                    contextLabel="Backup-Wiederherstellung"
                    onRetry={
                      driveRestoreRetryTarget
                        ? () => void handleRetryDriveRestore()
                        : undefined
                    }
                    retrying={driveRestoring || drivePreparingRestoreId !== null}
                    onReauth={() => void handleGoogleConnect()}
                    reauthLabel="Mit Google neu anmelden"
                  />
                )}

                {driveRestoreNotice && (
                  <div
                    role="status"
                    className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{driveRestoreNotice}</span>
                  </div>
                )}
              </div>
            )}

            {driveError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{driveError}</span>
              </div>
            )}

            {driveNotice && (
              <div
                role="status"
                className="p-3.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{driveNotice}</span>
                </div>
                {driveLastSavedFile?.webViewLink && (
                  <a
                    href={driveLastSavedFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-900/50 hover:bg-emerald-900/80 border border-emerald-700/70 text-xs font-medium text-emerald-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>In Google Drive öffnen</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Einziger gebündelter NAS-Punkt: NAS-Einstellungen mit auf- & zuklappbaren Unterpunkten */}
      <section
        data-dp-accordion-section="true"
        data-dp-open={openSections.nasSettings ? 'true' : undefined}
        className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          data-dp-section-header="true"
          onClick={() => toggleSection('nasSettings')}
          aria-expanded={openSections.nasSettings}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Server className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                NAS-Einstellungen
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                {storage
                  ? storage.totalBytes > 0
                    ? `${formatStorageBytes(storage.freeBytes)} frei (${formatStorageBytes(storage.totalBytes)} gesamt)`
                    : `${formatStorageBytes(storage.scannedTotalBytes || storage.usedBytes)} erfasst`
                  : 'Speicherbelegung'}{' '}
                ·{' '}
                {syncMode === 'manual'
                  ? 'Scan: Manuell'
                  : syncMode === 'every_start'
                    ? 'Scan: Bei jedem Start'
                    : 'Scan: 1. Start/Tag'}{' '}
                · {NAS_PROTOCOL_OPTIONS.find((p) => p.id === nasConn.protocol)?.shortLabel ?? 'SMB'} · Sicherheit
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.nasSettings ? 'rotate-180 text-amber-400' : ''
            }`}
          />
        </button>

        {openSections.nasSettings && (
          <div className="px-6 pb-6 pt-4 border-t border-slate-800/80">
            <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#0B0E14] overflow-hidden">
              {/* NAS-Unterpunkt 1: NAS-Speicherbelegung */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleNasSub('storage')}
                  aria-expanded={nasSubOpen.storage}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                      <HardDrive className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">
                        NAS-Speicherbelegung
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                        {storage
                          ? storage.totalBytes > 0
                            ? `${formatStorageBytes(storage.freeBytes)} frei · ${formatStorageBytes(
                                storage.usedBytes
                              )} / ${formatStorageBytes(storage.totalBytes)} belegt`
                            : `${formatStorageBytes(storage.scannedTotalBytes || storage.usedBytes)} auf NAS erfasst (${storage.moviesCount} Filme · ${storage.seriesCount} Serien)`
                          : 'Freier vs. belegter Speicher & Mediathek-Index'}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                      nasSubOpen.storage ? 'rotate-180 text-amber-400' : ''
                    }`}
                  />
                </button>

                {nasSubOpen.storage && (
                  <div className="border-t border-slate-800/80">
                    <div className="px-4 py-3 bg-[#0F141E] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400 truncate tabular-nums">
                <span className="font-mono text-slate-300">
                  {storage?.mountPath ??
                    resolveProfileBridgeContext().backendRoot ??
                    '/EntenCenter-Backend'}
                </span>
                {storage?.volumeSource && (
                  <>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-emerald-300">{storage.volumeSource}</span>
                  </>
                )}
                {storage?.measuredAt && (
                  <>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span>
                      Stand {new Date(storage.measuredAt).toLocaleTimeString('de-DE')}
                    </span>
                  </>
                )}
              </p>

              <button
                type="button"
                onClick={onRefreshStorage}
                disabled={storageLoading}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-400 ${storageLoading ? 'animate-spin' : ''}`}
                />
                <span>{storageLoading ? 'Messe...' : 'Aktualisieren'}</span>
              </button>
            </div>

            {storage ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/80">
                {/* Links: Physischer NAS-Speicher (Frei vs. Belegt) */}
                <div className="lg:col-span-7 p-6 space-y-4">
                  {storage.totalBytes > 0 ? (
                    <>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <p className="text-xs text-slate-400">
                            Physisches NAS-Volume
                            {storage.volumeSource ? ` (${storage.volumeSource})` : ''}
                          </p>
                          <p className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums mt-0.5">
                            {formatStorageBytes(storage.freeBytes)}{' '}
                            <span className="text-sm font-normal text-emerald-400">
                              frei ({storage.freePercent.toFixed(1).replace('.', ',')} %)
                            </span>
                          </p>
                        </div>
                        <p className="text-xs font-mono text-slate-300 tabular-nums">
                          {formatStorageBytes(storage.usedBytes)} /{' '}
                          {formatStorageBytes(storage.totalBytes)} belegt
                        </p>
                      </div>

                      {/* Dual-Track Balken: Belegter vs. Freier Speicher */}
                      <div
                        className="h-3 w-full rounded-full bg-[#0B0E14] border border-slate-800/90 overflow-hidden flex"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={storage.usedPercent}
                        aria-label="NAS Speicherbelegung"
                      >
                        <div
                          className="h-full bg-amber-400 transition-all duration-300"
                          style={{
                            width:
                              storage.usedBytes > 0
                                ? `${Math.max(1.5, Math.min(100, storage.usedPercent))}%`
                                : '0%',
                          }}
                        />
                        <div className="h-full flex-1 bg-emerald-500/20" />
                      </div>

                      <div className="grid grid-cols-3 gap-4 pt-1 text-xs">
                        <div>
                          <p className="text-slate-400 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-sm bg-amber-400 shrink-0" />
                            <span>Belegter Speicher</span>
                          </p>
                          <p className="font-mono text-sm font-semibold text-white tabular-nums mt-1">
                            {formatStorageBytes(storage.usedBytes)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {storage.usedPercent.toFixed(1).replace('.', ',')} % belegt
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-400 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-sm bg-emerald-400 shrink-0" />
                            <span>Freier Speicher</span>
                          </p>
                          <p className="font-mono text-sm font-semibold text-emerald-300 tabular-nums mt-1">
                            {formatStorageBytes(storage.freeBytes)}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {storage.freePercent.toFixed(1).replace('.', ',')} % verfügbar
                          </p>
                        </div>

                        <div>
                          <p className="text-slate-400">Gesamtkapazität</p>
                          <p className="font-mono text-sm font-semibold text-slate-200 tabular-nums mt-1">
                            {formatStorageBytes(storage.totalBytes)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {storage.scannedFilesCount
                              ? `${storage.scannedFilesCount} Dateien erfasst`
                              : 'NAS-Dateisystem'}
                          </p>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <p className="text-xs text-slate-400">NAS Storage-Bridge Volume</p>
                          <p className="font-display text-lg sm:text-xl font-bold text-white tabular-nums mt-0.5">
                            {formatStorageBytes(storage.scannedTotalBytes || storage.usedBytes)}{' '}
                            <span className="text-xs font-normal text-emerald-400">
                              erfasst &amp; synchronisiert
                            </span>
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-mono text-emerald-300">
                          SMB / FRITZ!NAS
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {user.role === 'admin' ? (
                          <>
                            Klicke auf <span className="text-amber-300 font-semibold">Aktualisieren</span> oder{' '}
                            <span className="text-amber-300 font-semibold">NAS jetzt scannen</span>, um die
                            vollständige TB/GB-Kapazität deines FRITZ!NAS-Datenträgers unter{' '}
                            <span className="font-mono text-emerald-300">{storage.mountPath}</span>{' '}
                            abzurufen.
                          </>
                        ) : (
                          <>
                            Klicke auf <span className="text-amber-300 font-semibold">Aktualisieren</span>, um die
                            erfasste NAS-Kapazität unter{' '}
                            <span className="font-mono text-emerald-300">{storage.mountPath}</span>{' '}
                            neu einzulesen.
                          </>
                        )}
                      </p>
                      <div className="grid grid-cols-3 gap-4 pt-1 text-xs">
                        <div>
                          <p className="text-slate-400">Erfasste Daten</p>
                          <p className="font-mono text-sm font-semibold text-white tabular-nums mt-1">
                            {formatStorageBytes(storage.scannedTotalBytes || storage.usedBytes)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Filme / Videos</p>
                          <p className="font-mono text-sm font-semibold text-amber-300 tabular-nums mt-1">
                            {storage.moviesCount} Titel
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Serien / Episoden</p>
                          <p className="font-mono text-sm font-semibold text-sky-300 tabular-nums mt-1">
                            {storage.seriesCount} · {storage.episodesCount}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Rechts: Aufschlüsselung nach NAS-Medienkatalog, Musik/Bildern & Vault */}
                <div className="lg:col-span-5 p-6 bg-[#0F141E] space-y-4">
                  {(() => {
                    const musicBytes = storage.musicBytes ?? 0;
                    const imagesBytes = storage.imagesBytes ?? 0;
                    const otherFilesBytes = storage.otherFilesBytes ?? 0;
                    const catalogTotal = Math.max(
                      1,
                      storage.moviesBytes +
                        storage.seriesBytes +
                        musicBytes +
                        imagesBytes +
                        otherFilesBytes +
                        storage.vaultBytes
                    );
                    const moviePct = (storage.moviesBytes / catalogTotal) * 100;
                    const seriesPct = (storage.seriesBytes / catalogTotal) * 100;
                    const musicPct = (musicBytes / catalogTotal) * 100;
                    const imagesPct = (imagesBytes / catalogTotal) * 100;
                    const otherPct = ((otherFilesBytes + storage.vaultBytes) / catalogTotal) * 100;

                    return (
                      <>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-white">
                            NAS-Inhalte &amp; Mediathek
                          </p>
                          <span className="text-xs font-mono text-amber-300 tabular-nums">
                            {formatStorageBytes(
                              Math.max(
                                storage.scannedTotalBytes ?? 0,
                                storage.moviesBytes +
                                  storage.seriesBytes +
                                  musicBytes +
                                  imagesBytes +
                                  otherFilesBytes +
                                  storage.vaultBytes
                              )
                            )}{' '}
                            erfasst
                          </span>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-[#0B0E14] border border-slate-800/90 overflow-hidden flex">
                          <div
                            className="h-full bg-amber-400"
                            style={{ width: `${moviePct}%` }}
                            title={`Filme & Videos: ${formatStorageBytes(storage.moviesBytes)}`}
                          />
                          <div
                            className="h-full bg-sky-400"
                            style={{ width: `${seriesPct}%` }}
                            title={`Serien: ${formatStorageBytes(storage.seriesBytes)}`}
                          />
                          {musicBytes > 0 && (
                            <div
                              className="h-full bg-fuchsia-400"
                              style={{ width: `${musicPct}%` }}
                              title={`Musik: ${formatStorageBytes(musicBytes)}`}
                            />
                          )}
                          {imagesBytes > 0 && (
                            <div
                              className="h-full bg-teal-400"
                              style={{ width: `${imagesPct}%` }}
                              title={`Bilder: ${formatStorageBytes(imagesBytes)}`}
                            />
                          )}
                          <div
                            className="h-full bg-emerald-400"
                            style={{ width: `${Math.max(1, otherPct)}%` }}
                            title={`Sonstiges & Vault: ${formatStorageBytes(otherFilesBytes + storage.vaultBytes)}`}
                          />
                        </div>

                        <div className="divide-y divide-slate-800/70 text-xs">
                          <div className="py-2 flex items-center justify-between gap-3">
                            <span className="text-slate-300 flex items-center gap-2 min-w-0 truncate">
                              <span className="w-2 h-2 rounded-sm bg-amber-400 shrink-0" />
                              <span className="truncate">
                                Filme &amp; Videos ({storage.moviesCount} Titel)
                              </span>
                            </span>
                            <span className="font-mono text-white tabular-nums shrink-0">
                              {formatStorageBytes(storage.moviesBytes)}
                            </span>
                          </div>

                          <div className="py-2 flex items-center justify-between gap-3">
                            <span className="text-slate-300 flex items-center gap-2 min-w-0 truncate">
                              <span className="w-2 h-2 rounded-sm bg-sky-400 shrink-0" />
                              <span className="truncate">
                                Serien ({storage.seriesCount} · {storage.episodesCount} Folgen)
                              </span>
                            </span>
                            <span className="font-mono text-white tabular-nums shrink-0">
                              {formatStorageBytes(storage.seriesBytes)}
                            </span>
                          </div>

                          {(storage.musicCount ?? 0) > 0 && (
                            <div className="py-2 flex items-center justify-between gap-3">
                              <span className="text-slate-300 flex items-center gap-2 min-w-0 truncate">
                                <span className="w-2 h-2 rounded-sm bg-fuchsia-400 shrink-0" />
                                <span className="truncate">
                                  Musik / Audio ({storage.musicCount} Titel)
                                </span>
                              </span>
                              <span className="font-mono text-white tabular-nums shrink-0">
                                {formatStorageBytes(musicBytes)}
                              </span>
                            </div>
                          )}

                          {(storage.imagesCount ?? 0) > 0 && (
                            <div className="py-2 flex items-center justify-between gap-3">
                              <span className="text-slate-300 flex items-center gap-2 min-w-0 truncate">
                                <span className="w-2 h-2 rounded-sm bg-teal-400 shrink-0" />
                                <span className="truncate">
                                  Fotos / Bilder ({storage.imagesCount} Dateien)
                                </span>
                              </span>
                              <span className="font-mono text-white tabular-nums shrink-0">
                                {formatStorageBytes(imagesBytes)}
                              </span>
                            </div>
                          )}

                          <div className="pt-2 flex items-center justify-between gap-3">
                            <span className="text-slate-300 flex items-center gap-2 min-w-0 truncate">
                              <span className="w-2 h-2 rounded-sm bg-emerald-400 shrink-0" />
                              <span className="truncate">
                                {(storage.otherFilesCount ?? 0) > 0
                                  ? `Sonstige (${storage.otherFilesCount}) & NAS-Vault`
                                  : 'NAS-Vault (JSON & WAL)'}
                              </span>
                            </span>
                            <span className="font-mono text-emerald-300 tabular-nums shrink-0">
                              {formatStorageBytes(otherFilesBytes + storage.vaultBytes)}
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            ) : (
              <div className="p-6 text-xs text-slate-400">
                Speicherdaten des NAS werden geladen...
              </div>
            )}
                  </div>
                )}
              </div>

              {/* NAS-Unterpunkt 2: Synchronisation & Scan (nur Admin) */}
              {user.role === 'admin' && (
              <div>
                <button
                  type="button"
                  onClick={() => toggleNasSub('scan')}
                  aria-expanded={nasSubOpen.scan}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                      <RefreshCw className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">
                        Synchronisation &amp; Scan
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                        {syncMode === 'manual'
                          ? 'Modus: Manuell'
                          : syncMode === 'every_start'
                            ? 'Modus: Bei jedem App-Start'
                            : 'Modus: Erster Start des Tages'}
                        {lastScanTs && ` · Letzter Scan ${new Date(lastScanTs).toLocaleTimeString('de-DE')}`}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                      nasSubOpen.scan ? 'rotate-180 text-amber-400' : ''
                    }`}
                  />
                </button>

                {nasSubOpen.scan && (
                  <div className="px-4 pb-5 pt-4 border-t border-slate-800/80 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-slate-400">
                        Lege fest, wann EntenCenter neue Filme und Serienfolgen automatisch auf deinem NAS einliest.
                      </p>
                      {lastScanTs && (
                        <span className="text-xs font-mono text-slate-300 tabular-nums">
                          Letzter Scan: {new Date(lastScanTs).toLocaleString('de-DE')}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: 'manual',
                      label: 'Manuelles Scannen',
                      desc: 'Nur bei Klick auf „NAS jetzt scannen“',
                    },
                    {
                      id: 'every_start',
                      label: 'Bei jedem App-Start',
                      desc: 'Scannt das NAS automatisch bei jedem Öffnen der App',
                    },
                    {
                      id: 'daily_first',
                      label: 'Erster Start des Tages',
                      desc: 'Scannt automatisch einmal täglich beim ersten Öffnen',
                    },
                  ] as const
                ).map((opt) => {
                  const active = syncMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void onUpdateSyncMode(opt.id)}
                      aria-pressed={active}
                      className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                        active
                          ? 'bg-amber-400/10 border-amber-400/70 text-white'
                          : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{opt.label}</span>
                        {active && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

                      {effectiveBatterySaver.pauseBackgroundSync && (
                        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/40 text-xs text-amber-200 flex items-center gap-2">
                          <BatteryLow className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>
                            Automatische Hintergrund-Scans sind durch den Energiesparmodus pausiert;
                            ein manueller Scan ist weiterhin jederzeit möglich.
                          </span>
                        </div>
                      )}

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void onRunNasScan()}
                          disabled={scanningNas}
                          className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${scanningNas ? 'animate-spin' : ''}`} />
                          <span>{scanningNas ? 'Scanne NAS...' : 'NAS jetzt scannen'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* NAS-Unterpunkt 3: Anmeldung (gängigste NAS-Anmeldewege & Zugangsdaten) */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleNasSub('auth')}
                  aria-expanded={nasSubOpen.auth}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">Anmeldung</h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                        {nasConnLoading
                          ? 'Lade NAS-Anmeldedaten...'
                          : nasConn.host
                            ? `${
                                NAS_PROTOCOL_OPTIONS.find((p) => p.id === nasConn.protocol)?.label ??
                                nasConn.protocol.toUpperCase()
                              } · ${nasConn.host}${nasConn.port ? `:${nasConn.port}` : ''}${
                                nasConn.hasSecret ? ' · Zugangsdaten hinterlegt' : ''
                              }`
                            : `Unterstützte NAS-Anmeldewege (${visibleNasProtocolOptions
                                .map((p) => p.shortLabel)
                                .join(', ')})`}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                      nasSubOpen.auth ? 'rotate-180 text-amber-400' : ''
                    }`}
                  />
                </button>

                {nasSubOpen.auth && (
                  <form
                    onSubmit={(e) => void handleSaveNasConnection(e, false)}
                    className="px-4 pb-5 pt-4 border-t border-slate-800/80 space-y-5"
                  >
                  {/* Automatische NAS-Erkennung im Heimnetz (mDNS / Bonjour & SSDP) */}
                  <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                          <Radar className={`w-3.5 h-3.5 text-emerald-400 ${nasDiscoveryScanning ? 'animate-spin' : ''}`} />
                          <span>Automatische Netzwerk-Erkennung (mDNS / Bonjour)</span>
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Findet verfügbare NAS-Geräte (Synology, QNAP, TrueNAS, Unraid, FRITZ!Box, EntenCenter) inklusive passender Ports automatisch.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRunNasNetworkDiscovery()}
                        disabled={nasDiscoveryScanning}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 border border-emerald-500/40 text-xs font-medium text-emerald-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Radar className={`w-3.5 h-3.5 ${nasDiscoveryScanning ? 'animate-spin' : ''}`} />
                        <span>{nasDiscoveryScanning ? 'Suche NAS...' : 'Heimnetz scannen'}</span>
                      </button>
                    </div>

                    {nasDiscoverySummary && (
                      <p className="text-[11px] text-slate-300">{nasDiscoverySummary}</p>
                    )}

                    {nasDiscoveryDevices.length > 0 && (
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                        {nasDiscoveryDevices.map((dev) => {
                          const storageServices = dev.services.filter((s) => s.protocol !== 'entencenter');
                          return (
                            <div
                              key={`profile-disc-${dev.id}`}
                              className="rounded-lg bg-[#121722] border border-slate-800 p-2.5 flex flex-col gap-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-semibold text-white">{dev.name}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                      {dev.vendor}
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                                    {dev.hostname !== dev.ip ? `${dev.hostname} · ${dev.ip}` : dev.ip}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applyDiscoveredNasToForm(dev)}
                                  className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold transition-colors whitespace-nowrap"
                                >
                                  Übernehmen
                                </button>
                              </div>
                              {storageServices.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {storageServices.map((svc) => (
                                    <button
                                      key={`profile-svc-${dev.id}-${svc.protocol}-${svc.port}`}
                                      type="button"
                                      onClick={() => applyDiscoveredNasToForm(dev, svc)}
                                      className="px-2 py-0.5 rounded bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-200 transition-colors"
                                    >
                                      {svc.label} :{svc.port}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Auswahl des Anmeldewegs */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-300 block">
                        Anmeldeweg / NAS-Protokoll wählen
                      </label>
                      <span className="text-[11px] text-slate-400">
                        {visibleNasProtocolOptions.length} von {NAS_PROTOCOL_OPTIONS.length}{' '}
                        freigegeben
                      </span>
                    </div>

                    {!allowedNasProtocols.includes(nasConn.protocol) && (
                      <div
                        role="status"
                        className="p-2.5 rounded-lg bg-amber-400/10 border border-amber-400/40 text-xs text-amber-200 flex items-center gap-2"
                      >
                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                          Dein bisher gewählter Anmeldeweg ({nasConn.protocol.toUpperCase()}) wurde
                          vom Administrator deaktiviert. Bitte wähle einen der freigegebenen Wege.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {visibleNasProtocolOptions.map((proto) => {
                        const selected = nasConn.protocol === proto.id;
                        return (
                          <button
                            key={proto.id}
                            type="button"
                            onClick={() => handleSelectNasProtocol(proto.id)}
                            aria-pressed={selected}
                            className={`text-left p-3 rounded-xl border transition-colors flex flex-col justify-between gap-1.5 ${
                              selected
                                ? 'bg-amber-400/10 border-amber-400/70 text-white'
                                : 'bg-[#121722] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white">
                                {proto.label}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                :{proto.defaultPort}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 leading-snug">
                              {proto.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Zugangsdaten-Formular */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="nas-conn-host"
                        className="text-xs font-medium text-slate-300 flex items-center gap-1.5"
                      >
                        <Globe className="w-3.5 h-3.5 text-amber-400" />
                        <span>
                          {nasConn.protocol === 'webdav' || nasConn.protocol === 'api_token'
                            ? 'NAS-Server-URL / Host'
                            : 'NAS Host / IP-Adresse'}
                        </span>
                      </label>
                      <input
                        id="nas-conn-host"
                        type="text"
                        value={nasConn.host}
                        onChange={(e) => setNasConn({ ...nasConn, host: e.target.value })}
                        placeholder={
                          nasConn.protocol === 'fritz_upnp'
                            ? 'fritz.box oder 192.168.178.1'
                            : nasConn.protocol === 'webdav'
                              ? 'https://nas.mein-netz.de'
                              : nasConn.protocol === 'api_token'
                                ? 'https://192.168.178.50'
                                : '192.168.178.50 oder entencenter-nas.local'
                        }
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-conn-port"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          Port
                        </label>
                        <input
                          id="nas-conn-port"
                          type="text"
                          value={nasConn.port}
                          onChange={(e) => setNasConn({ ...nasConn, port: e.target.value })}
                          placeholder="445"
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400 tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-conn-path"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          {nasConn.protocol === 'smb'
                            ? 'Freigabe (Share)'
                            : nasConn.protocol === 'nfs'
                              ? 'Export-Pfad'
                              : 'Medien-Pfad'}
                        </label>
                        <input
                          id="nas-conn-path"
                          type="text"
                          value={nasConn.shareOrPath}
                          onChange={(e) => setNasConn({ ...nasConn, shareOrPath: e.target.value })}
                          placeholder="/Medien"
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    {/* Protokoll-spezifische Felder */}
                    {nasConn.protocol === 'smb' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-conn-domain"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          Arbeitsgruppe / Domäne
                        </label>
                        <input
                          id="nas-conn-domain"
                          type="text"
                          value={nasConn.domainOrWorkgroup ?? 'WORKGROUP'}
                          onChange={(e) =>
                            setNasConn({ ...nasConn, domainOrWorkgroup: e.target.value })
                          }
                          placeholder="WORKGROUP"
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    )}

                    {nasConn.protocol === 'nfs' && (
                      <>
                        <div className="space-y-1.5">
                          <label
                            htmlFor="nas-nfs-version"
                            className="text-xs font-medium text-slate-300 block"
                          >
                            NFS-Version
                          </label>
                          <select
                            id="nas-nfs-version"
                            value={nasConn.nfsVersion ?? 'NFSv4.1'}
                            onChange={(e) =>
                              setNasConn({
                                ...nasConn,
                                nfsVersion: e.target.value as NasConnectionConfig['nfsVersion'],
                              })
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                          >
                            <option value="NFSv4.1">NFSv4.1 (Empfohlen)</option>
                            <option value="NFSv4">NFSv4</option>
                            <option value="NFSv3">NFSv3</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="nas-nfs-auth"
                            className="text-xs font-medium text-slate-300 block"
                          >
                            NFS-Authentifizierung
                          </label>
                          <select
                            id="nas-nfs-auth"
                            value={nasConn.nfsAuthMode ?? 'AUTH_SYS'}
                            onChange={(e) =>
                              setNasConn({
                                ...nasConn,
                                nfsAuthMode: e.target.value as NasConnectionConfig['nfsAuthMode'],
                              })
                            }
                            className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                          >
                            <option value="AUTH_SYS">AUTH_SYS (UID/GID im LAN)</option>
                            <option value="Kerberos (krb5p)">Kerberos (krb5p verschlüsselt)</option>
                          </select>
                        </div>
                      </>
                    )}

                    {nasConn.protocol === 'webdav' && (
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-slate-300 block">
                          Transportverschlüsselung
                        </span>
                        <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={nasConn.useTls ?? true}
                            onChange={(e) => setNasConn({ ...nasConn, useTls: e.target.checked })}
                            className="accent-amber-400 rounded"
                          />
                          <span>HTTPS / TLS-Zertifikat für WebDAV erzwingen</span>
                        </label>
                      </div>
                    )}

                    {nasConn.protocol === 'sftp' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-sftp-mode"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          SFTP-Anmeldeart
                        </label>
                        <select
                          id="nas-sftp-mode"
                          value={nasConn.sftpAuthMode ?? 'password'}
                          onChange={(e) =>
                            setNasConn({
                              ...nasConn,
                              sftpAuthMode: e.target.value as NasConnectionConfig['sftpAuthMode'],
                            })
                          }
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="password">Benutzername &amp; Passwort</option>
                          <option value="ssh_key">SSH-Schlüssel (Ed25519 / RSA)</option>
                        </select>
                      </div>
                    )}

                    {nasConn.protocol === 'ftps' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-ftps-mode"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          FTPS-Verschlüsselung
                        </label>
                        <select
                          id="nas-ftps-mode"
                          value={nasConn.ftpsTlsMode ?? 'explicit'}
                          onChange={(e) =>
                            setNasConn({
                              ...nasConn,
                              ftpsTlsMode: e.target.value as NasConnectionConfig['ftpsTlsMode'],
                            })
                          }
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="explicit">Explizites TLS (FTPES · Port 21)</option>
                          <option value="implicit">Implizites TLS (FTPS · Port 990)</option>
                        </select>
                      </div>
                    )}

                    {nasConn.protocol === 'api_token' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="nas-api-vendor"
                          className="text-xs font-medium text-slate-300 block"
                        >
                          NAS-Betriebssystem
                        </label>
                        <select
                          id="nas-api-vendor"
                          value={nasConn.apiVendor ?? 'Synology DSM'}
                          onChange={(e) =>
                            setNasConn({
                              ...nasConn,
                              apiVendor: e.target.value as NasConnectionConfig['apiVendor'],
                            })
                          }
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="Synology DSM">Synology DSM</option>
                          <option value="QNAP QTS">QNAP QTS / QuTS hero</option>
                          <option value="TrueNAS Scale">TrueNAS Scale / Core</option>
                          <option value="Unraid">Unraid OS</option>
                          <option value="OpenMediaVault">OpenMediaVault</option>
                        </select>
                      </div>
                    )}

                    {nasConn.protocol === 'fritz_upnp' ? (
                      <div className="sm:col-span-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span className="text-xs sm:text-sm font-semibold text-white">
                              FRITZ!Box / FRITZ!NAS (UPnP / Challenge-Response)
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {['fritz.box', 'fritz.nas', '192.168.178.1'].map((presetHost) => (
                              <button
                                key={presetHost}
                                type="button"
                                onClick={() => setNasConn({ ...nasConn, host: presetHost })}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                                  nasConn.host.trim() === presetHost
                                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                                    : 'bg-[#121722] text-slate-400 border-slate-800 hover:text-slate-200'
                                }`}
                              >
                                {presetHost}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Wenn deine FRITZ!Box vor dem FRITZ!NAS-Zugriff eine Anmeldung verlangt,
                          trage hier deinen FRITZ!Box-Benutzernamen (optional) und das{' '}
                          <strong className="text-white">Passwort für die FRITZ!Box</strong> ein. Bei
                          HTTPS-Zertifikatsfehlern im Heimnetz weicht die App automatisch auf lokales
                          HTTP (:80) aus.
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="nas-fritz-user"
                              className="text-xs font-medium text-slate-300 flex items-center gap-1.5"
                            >
                              <User className="w-3.5 h-3.5 text-emerald-400" />
                              <span>FRITZ!Box Benutzername (optional)</span>
                            </label>
                            <input
                              id="nas-fritz-user"
                              type="text"
                              value={nasConn.username}
                              onChange={(e) => setNasConn({ ...nasConn, username: e.target.value })}
                              placeholder="z. B. fritz1234 oder leer lassen"
                              autoComplete="off"
                              className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="nas-fritz-secret"
                              className="text-xs font-medium text-slate-300 flex items-center justify-between gap-2"
                            >
                              <span className="flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Passwort für die FRITZ!Box</span>
                              </span>
                              {nasConn.hasSecret && (
                                <span className="text-[11px] text-emerald-400">
                                  Gespeichert
                                </span>
                              )}
                            </label>
                            <div className="relative">
                              <input
                                id="nas-fritz-secret"
                                type={showNasConnSecret ? 'text' : 'password'}
                                value={nasConnSecret}
                                onChange={(e) => setNasConnSecret(e.target.value)}
                                placeholder={
                                  nasConn.hasSecret
                                    ? '•••••••••••• (leer lassen, um bestehendes zu behalten)'
                                    : 'Passwort für die FRITZ!Box eingeben'
                                }
                                autoComplete="new-password"
                                className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNasConnSecret((s) => !s)}
                                aria-label={
                                  showNasConnSecret ? 'Passwort verbergen' : 'Passwort anzeigen'
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                              >
                                {showNasConnSecret ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer w-fit">
                          <input
                            type="checkbox"
                            checked={Boolean(nasConn.useTls)}
                            onChange={(e) => setNasConn({ ...nasConn, useTls: e.target.checked })}
                            className="accent-emerald-400 rounded"
                          />
                          <span>
                            HTTPS bevorzugen (mit automatischem HTTP-Fallback :80 bei Zertifikatsfehlern im LAN)
                          </span>
                        </label>
                      </div>
                    ) : (
                      <>
                        {/* Benutzername */}
                        <div className="space-y-1.5">
                          <label
                            htmlFor="nas-conn-user"
                            className="text-xs font-medium text-slate-300 flex items-center gap-1.5"
                          >
                            <User className="w-3.5 h-3.5 text-amber-400" />
                            <span>
                              {nasConn.protocol === 'api_token'
                                ? 'NAS-Benutzer / Client-ID'
                                : nasConn.protocol === 'nfs' && nasConn.nfsAuthMode === 'AUTH_SYS'
                                  ? 'Benutzer / UID:GID (optional bei AUTH_SYS)'
                                  : 'NAS-Benutzername'}
                            </span>
                          </label>
                          <input
                            id="nas-conn-user"
                            type="text"
                            value={nasConn.username}
                            onChange={(e) => setNasConn({ ...nasConn, username: e.target.value })}
                            placeholder={
                              nasConn.protocol === 'nfs' && nasConn.nfsAuthMode === 'AUTH_SYS'
                                ? '1000:1000'
                                : 'z. B. entencenter_nas'
                            }
                            autoComplete="off"
                            className="w-full px-3.5 py-2.5 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                          />
                        </div>

                        {/* Passwort / API-Token / SSH-Key */}
                        <div className="space-y-1.5">
                          <label
                            htmlFor="nas-conn-secret"
                            className="text-xs font-medium text-slate-300 flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                              <span>
                                {nasConn.protocol === 'api_token'
                                  ? 'API-Token / App-Schlüssel'
                                  : nasConn.protocol === 'sftp' && nasConn.sftpAuthMode === 'ssh_key'
                                    ? 'SSH-Private-Key / Passphrase'
                                    : 'NAS-Passwort'}
                              </span>
                            </span>
                            {nasConn.hasSecret && (
                              <span className="text-[11px] text-emerald-400">
                                Verschlüsselt gespeichert
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <input
                              id="nas-conn-secret"
                              type={showNasConnSecret ? 'text' : 'password'}
                              value={nasConnSecret}
                              onChange={(e) => setNasConnSecret(e.target.value)}
                              placeholder={
                                nasConn.hasSecret
                                  ? '•••••••••••• (leer lassen, um bestehendes zu behalten)'
                                  : 'Zugangspasswort oder Token eingeben'
                              }
                              autoComplete="new-password"
                              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#121722] border border-slate-800 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNasConnSecret((s) => !s)}
                              aria-label={
                                showNasConnSecret ? 'Passwort verbergen' : 'Passwort anzeigen'
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                            >
                              {showNasConnSecret ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {(nasConn.host.toLowerCase().includes('fritz') ||
                          nasConn.host.startsWith('192.168.178.') ||
                          nasConn.hasFritzSecret ||
                          Boolean(nasFritzExtraSecret) ||
                          showExtraFritzField) ? (
                          <div className="sm:col-span-2 rounded-xl bg-sky-500/10 border border-sky-500/35 p-3.5 space-y-1.5">
                            <label
                              htmlFor="nas-conn-fritz-extra-secret"
                              className="text-xs font-semibold text-sky-200 flex items-center justify-between gap-2"
                            >
                              <span className="flex items-center gap-1.5">
                                <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                                <span>Passwort für die FRITZ!Box (falls zusätzlich benötigt)</span>
                              </span>
                              {nasConn.hasFritzSecret && (
                                <span className="text-[11px] text-sky-300">Gespeichert</span>
                              )}
                            </label>
                            <div className="relative">
                              <input
                                id="nas-conn-fritz-extra-secret"
                                type={showNasFritzExtraSecret ? 'text' : 'password'}
                                value={nasFritzExtraSecret}
                                onChange={(e) => setNasFritzExtraSecret(e.target.value)}
                                placeholder="Separates Passwort für die FRITZ!Box (falls vom Router verlangt)"
                                autoComplete="new-password"
                                className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#121722] border border-sky-500/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNasFritzExtraSecret((s) => !s)}
                                aria-label="Passwort für die FRITZ!Box anzeigen"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                              >
                                {showNasFritzExtraSecret ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="sm:col-span-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setShowExtraFritzField(true)}
                              className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-2"
                            >
                              + Passwort für die FRITZ!Box zusätzlich eingeben
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {nasConnError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{nasConnError}</span>
                    </div>
                  )}

                  {nasConnNotice && (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{nasConnNotice}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {nasConn.hasSecret && (
                        <button
                          type="button"
                          onClick={(e) => void handleSaveNasConnection(e, true)}
                          disabled={nasConnSaving}
                          className="px-3 py-2 rounded-lg bg-[#121722] hover:bg-rose-950/50 border border-slate-800 hover:border-rose-700/60 text-xs font-medium text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Passwort löschen</span>
                        </button>
                      )}
                      {nasConn.updatedAt && (
                        <span className="text-[11px] text-slate-500 tabular-nums">
                          Zuletzt gespeichert:{' '}
                          {new Date(nasConn.updatedAt).toLocaleString('de-DE')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                      <button
                        type="button"
                        onClick={() => void handleTestNasConnection()}
                        disabled={nasConnTesting || nasConnSaving}
                        className="px-3.5 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-amber-400 ${
                            nasConnTesting ? 'animate-spin' : ''
                          }`}
                        />
                        <span>{nasConnTesting ? 'Prüfe...' : 'Verbindung prüfen'}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={nasConnSaving}
                        className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {nasConnSaving ? 'Speichere...' : 'Anmeldedaten speichern'}
                        </span>
                      </button>
                    </div>
                  </div>
                  </form>
                )}
              </div>

              {/* NAS-Unterpunkt 4: NAS-Speicherung & Sicherheitshinweise */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleNasSub('security')}
                  aria-expanded={nasSubOpen.security}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#121722] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">
                        NAS-Speicherung &amp; Sicherheitshinweise
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        Zentrale Datenmigration bei Namensänderung &amp; gesalzener scrypt-Hash
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                      nasSubOpen.security ? 'rotate-180 text-amber-400' : ''
                    }`}
                  />
                </button>

                {nasSubOpen.security && (
                  <div className="px-4 pb-5 pt-4 border-t border-slate-800/80 space-y-4 text-xs text-slate-300 leading-relaxed">
                    {/* Automatischer NAS-Profilordner & Schreibrechte */}
                    <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-xs sm:text-sm font-semibold text-white">
                            Automatischer NAS-Profilordner &amp; Schreibrechte
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                            profileFolder?.writable || user.hasNasWriteAccess || user.role === 'admin'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-900 text-slate-400 border-slate-700'
                          }`}
                        >
                          {user.hasNasWriteAccess || user.role === 'admin'
                            ? 'Schreibrechte aktiv (Lesen & Schreiben)'
                            : 'Standard-Zugriff (Lesen)'}
                        </span>
                      </div>

                      {profileFolder ? (
                        <div className="space-y-1.5 text-[11px] text-slate-300">
                          <p>
                            <span className="text-slate-400">NAS-Pfad: </span>
                            <span className="font-mono text-white">{profileFolder.nasMountPath}</span>
                          </p>
                          <p className="break-all">
                            <span className="text-slate-400">Speicherziel: </span>
                            <span className="font-mono text-slate-200">{profileFolder.diskPath}</span>
                          </p>
                          <p>
                            <span className="text-slate-400">Unterordner: </span>
                            <span className="font-mono text-slate-200">
                              {profileFolder.subfolders.join(', ')} (inkl. profile.json &amp; profile-data.json)
                            </span>
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-400">
                          {profileFolderLoading
                            ? 'Lade NAS-Profilordner...'
                            : 'Der persönliche NAS-Profilordner wird beim Anmelden automatisch angelegt.'}
                        </p>
                      )}

                      {profileFolderError && (
                        <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800/80 text-[11px] text-rose-200 flex items-center gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span>{profileFolderError}</span>
                        </div>
                      )}
                      {profileFolderNotice && (
                        <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-[11px] text-emerald-200 flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{profileFolderNotice}</span>
                        </div>
                      )}
                      {nasQuickUploadError && (
                        <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800/80 text-[11px] text-rose-200 flex items-center gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span>{nasQuickUploadError}</span>
                        </div>
                      )}
                      {nasQuickUploadNotice && (
                        <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-[11px] text-emerald-200 flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{nasQuickUploadNotice}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleEnsureProfileFolder()}
                          disabled={profileFolderLoading}
                          className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-amber-400 ${
                              profileFolderLoading ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Profilordner prüfen &amp; synchronisieren</span>
                        </button>

                        {isLocalFallbackToken(token) && !profileSetupDone && (
                          <button
                            type="button"
                            onClick={() => void handleFinishProfileSetupManually(false)}
                            disabled={profileSetupBusy}
                            className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Profileinrichtung abschließen &amp; beenden</span>
                          </button>
                        )}

                        {(user.hasNasWriteAccess || user.role === 'admin') && (
                          <>
                            <button
                              type="button"
                              onClick={() => nasQuickUploadInputRef.current?.click()}
                              disabled={nasQuickUploadBusy}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 border border-emerald-500/40 text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <Upload className="w-3.5 h-3.5 text-emerald-300" />
                              <span>
                                {nasQuickUploadBusy
                                  ? 'Schreibe aufs NAS...'
                                  : 'Datei direkt aufs NAS schreiben'}
                              </span>
                            </button>
                            <input
                              ref={nasQuickUploadInputRef}
                              type="file"
                              onChange={handleQuickNasFileUpload}
                              className="hidden"
                            />
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <HardDrive className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                      <p>
                        <span className="font-medium text-white">Zentrale NAS-Migration:</span> Bei einer
                        Änderung des Benutzernamens werden Watch-Verlauf, Serienkalender-Favoriten, Watchlist,
                        Darstellungs-Präferenzen und Benachrichtigungen automatisch auf das neue Kürzel
                        übertragen.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                      <p>
                        <span className="font-medium text-white">Sichere NAS-Speicherung:</span> Das neue
                        Passwort wird ausschließlich als gesalzener scrypt-Hash auf dem NAS gespeichert; deine
                        aktive Anmeldung bleibt dabei mit dem neuen Token erhalten.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Unterpunkt: Smart Home (Google Home & Amazon Alexa) */}
      <SmartHomeSection
        user={user}
        token={token}
        isOpen={openSections.smartHome}
        onToggleOpen={handleToggleSmartHomeSection}
        libraryItems={openSections.smartHome ? libraryItems : EMPTY_MEDIA_ARRAY}
        liveRemoteState={smartHomeState}
        onRemoteStateChange={onSmartHomeStateChange}
      />

      {/* Bestätigungsdialog vor Überschreiben einer bestehenden Google-Drive-Sicherung */}
      {pendingOverwrite && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center px-2 sm:px-4 pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-overwrite-title"
        >
          <div className="w-full max-w-[min(28rem,calc(100vw-1rem))] max-h-[calc(100dvh-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] overflow-y-auto overscroll-contain bg-[#121722] border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                <CloudUpload className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3
                  id="drive-overwrite-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Bestehende Sicherung überschreiben?
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Auf deinem Google Drive existiert bereits die Datei{' '}
                  <span className="font-mono text-slate-200">
                    {pendingOverwrite.existingFile.name}
                  </span>
                  {pendingOverwrite.existingFile.modifiedTime
                    ? ` (Stand: ${new Date(
                        pendingOverwrite.existingFile.modifiedTime
                      ).toLocaleString('de-DE')})`
                    : ''}
                  . Möchtest du sie mit deinen aktuellen Profilinformationen überschreiben?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingOverwrite(null)}
                disabled={driveSaving}
                className="px-4 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmOverwriteDriveBackup()}
                disabled={driveSaving}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {driveSaving ? 'Überschreibe...' : 'Jetzt überschreiben'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sicherheitsabfrage vor Wiederherstellung eines Google-Drive-Backups */}
      {pendingRestoreConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center px-2 sm:px-4 pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-restore-confirm-title"
        >
          <div className="w-full max-w-[min(32rem,calc(100vw-1rem))] max-h-[calc(100dvh-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] overflow-y-auto overscroll-contain bg-[#121722] border border-slate-700 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                <Download className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3
                  id="drive-restore-confirm-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Backup wiederherstellen und aktuelle Daten ersetzen?
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Datei <span className="font-mono text-slate-200">{pendingRestoreConfirm.file.name}</span>
                  {pendingRestoreConfirm.summary.exportedAt
                    ? ` · Stand: ${new Date(pendingRestoreConfirm.summary.exportedAt).toLocaleString('de-DE')}`
                    : ''}
                  {` · Format v${pendingRestoreConfirm.summary.version}`}
                  {pendingRestoreConfirm.summary.isLegacyV1
                    ? ' (älteres Sicherungsformat kompatibel geladen)'
                    : ''}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-2 text-xs">
              <p className="font-semibold text-slate-200">
                Folgende Bereiche werden durch das Backup ersetzt:
              </p>
              <ul className="space-y-1 text-slate-300">
                <li>
                  • <strong className="text-white">Einstellungen:</strong> Design, Startbildschirm, Player &amp; Barrierefreiheit
                </li>
                <li>
                  • <strong className="text-white">Merkliste:</strong>{' '}
                  {pendingRestoreConfirm.summary.watchlistCount}{' '}
                  {pendingRestoreConfirm.summary.watchlistCount === 1 ? 'Eintrag' : 'Einträge'}
                </li>
                <li>
                  • <strong className="text-white">Favoriten:</strong>{' '}
                  {pendingRestoreConfirm.summary.favoritesCount}{' '}
                  {pendingRestoreConfirm.summary.favoritesCount === 1 ? 'Eintrag' : 'Einträge'}
                </li>
                <li>
                  • <strong className="text-white">Verlauf:</strong>{' '}
                  {pendingRestoreConfirm.summary.historyCount}{' '}
                  {pendingRestoreConfirm.summary.historyCount === 1 ? 'gesehener Titel' : 'gesehene Titel'}
                </li>
              </ul>
            </div>

            <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-[11px] text-emerald-200 leading-relaxed">
              Dein aktueller Stand wird vor dem Überschreiben automatisch lokal auf diesem Gerät zwischengesichert, damit du bei Bedarf jederzeit zurückkehren kannst.
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingRestoreConfirm(null)}
                disabled={driveRestoring}
                className="px-4 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestoreDriveBackup()}
                disabled={driveRestoring}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {driveRestoring ? 'Stelle wieder her…' : 'Jetzt wiederherstellen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ProfileView = React.memo(ProfileViewComponent);
ProfileView.displayName = 'ProfileView';
