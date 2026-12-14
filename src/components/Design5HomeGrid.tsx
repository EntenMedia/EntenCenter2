import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Bookmark,
  CalendarDays,
  Check,
  Download,
  EyeOff,
  Film,
  GripVertical,
  Image as ImageIcon,
  Lock,
  Move,
  Music,
  Palette,
  Play,
  PlayCircle,
  Plus,
  PlusCircle,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Tv,
  User,
} from 'lucide-react';
import {
  CustomThemePalette,
  DEFAULT_DESIGN5_CONFIG,
  DESIGN5_DEFAULT_TILE_COLORS,
  Design5Config,
  Design5TileConfig,
  Design5TileId,
  Design5TileSize,
  CalendarRelease,
  NasMediaItem,
  normalizeDesign5Config,
} from '../types/marcente';
import { useDeviceDisplay } from '../lib/deviceDisplay';
import {
  formatDesign5TileSizeLabel,
  getAllowedDesign5TileSizes,
  moveDesign5TileByDirection,
  packDesign5Grid,
  reorderDesign5TilesByIds,
  resetDesign5TilesToDefault,
  resizeDesign5Tile,
  setDesign5TileColor,
  setDesign5TileHidden,
} from '../lib/design5Grid';
import {
  DESIGN5_TILE_META,
  DESIGN5_TILE_SWATCHES,
  deriveDesign5Tokens,
  resolveTileAccessibleColors,
} from '../lib/themeDesign5';
import { LiveClockBadge } from './LiveClockBadge';
import { AppErrorBanner } from './AppErrorBanner';

export interface Design5HomeGridProps {
  items: NasMediaItem[];
  loading: boolean;
  loadError?: unknown;
  onRetryLoad?: () => void;
  retryingLoad?: boolean;
  autoRetryStatus?: string | null;
  onReauth?: () => void;
  reduceMotion?: boolean;
  continueItems: NasMediaItem[];
  moviesCount: number;
  seriesCount: number;
  musicCount: number;
  imagesCount: number;
  imageAlbumsCount: number;
  watchlistCount: number;
  recentlyAddedCount: number;
  offlineDownloadsCount: number;
  calendarReleases: CalendarRelease[];
  duckAssistantEnabled: boolean;
  userDisplayName: string;
  unreadNotificationsCount?: number;
  design5Config?: Design5Config | null;
  customPalette?: CustomThemePalette | null;
  blockedTiles?: ReadonlyArray<Design5TileId>;
  adminDefaultLayout?: Design5Config | null;
  onUpdateDesign5Config: (next: Design5Config) => Promise<void> | void;
  onOpenCategory: (
    cat:
      | 'continue'
      | 'movie'
      | 'series'
      | 'music'
      | 'watchlist'
      | 'image'
      | 'recently_added'
  ) => void;
  onPlayContinueItem?: (item: NasMediaItem) => void;
  onOpenCalendar?: () => void;
  onOpenDownloads?: () => void;
  onOpenAssistant?: () => void;
  onOpenProfile?: () => void;
  onToggleNotifications?: () => void;
  editModeSignal?: number;
  onEditModeChange?: (active: boolean) => void;
}

const TILE_ICON_MAP: Record<Design5TileId, React.ComponentType<{ className?: string }>> = {
  continue: PlayCircle,
  movie: Film,
  series: Tv,
  music: Music,
  new_episodes: Sparkles,
  watchlist: Bookmark,
  calendar: CalendarDays,
  image: ImageIcon,
  downloads: Download,
  recently_added: PlusCircle,
  assistant: Sparkles,
  settings: Settings,
};

export const Design5HomeGrid: React.FC<Design5HomeGridProps> = ({
  items,
  loading,
  loadError,
  onRetryLoad,
  retryingLoad = false,
  autoRetryStatus = null,
  onReauth,
  reduceMotion = false,
  continueItems,
  moviesCount,
  seriesCount,
  musicCount,
  imagesCount,
  imageAlbumsCount,
  watchlistCount,
  recentlyAddedCount,
  offlineDownloadsCount,
  calendarReleases,
  duckAssistantEnabled,
  userDisplayName,
  unreadNotificationsCount = 0,
  design5Config,
  customPalette,
  blockedTiles = [],
  adminDefaultLayout = null,
  onUpdateDesign5Config,
  onOpenCategory,
  onPlayContinueItem,
  onOpenCalendar,
  onOpenDownloads,
  onOpenAssistant,
  onOpenProfile,
  onToggleNotifications,
  editModeSignal = 0,
  onEditModeChange,
}) => {
  const displayInfo = useDeviceDisplay();
  const isCompactTv = displayInfo.isTv && displayInfo.tvScaleTier === 'compact';

  const gridCols = useMemo(() => {
    if (displayInfo.isTv) return 6;
    if (displayInfo.deviceForm === 'phone') return 2;
    if (displayInfo.deviceForm === 'tablet') return 4;
    return displayInfo.viewportWidth >= 1280 ? 6 : 4;
  }, [displayInfo.isTv, displayInfo.deviceForm, displayInfo.viewportWidth]);

  const normalizedConfig = useMemo(
    () => normalizeDesign5Config(design5Config ?? adminDefaultLayout ?? DEFAULT_DESIGN5_CONFIG),
    [design5Config, adminDefaultLayout]
  );

  const tokens = useMemo(
    () => deriveDesign5Tokens(normalizedConfig, customPalette),
    [normalizedConfig, customPalette]
  );

  const blockedSet = useMemo(() => new Set<Design5TileId>(blockedTiles), [blockedTiles]);

  const [isEditing, setIsEditing] = useState(false);
  const [selectedTileId, setSelectedTileId] = useState<Design5TileId | null>(null);
  const [grabbedTileId, setGrabbedTileId] = useState<Design5TileId | null>(null);
  const [draggedTileId, setDraggedTileId] = useState<Design5TileId | null>(null);
  const [hexDraft, setHexDraft] = useState('');
  const [contrastNotice, setContrastNotice] = useState<string | null>(null);

  const tileButtonRefs = useRef<Partial<Record<Design5TileId, HTMLButtonElement | null>>>({});
  const okHoldTimerRef = useRef<number | null>(null);
  const suppressNextOkClickRef = useRef<Design5TileId | null>(null);

  useEffect(() => {
    onEditModeChange?.(isEditing);
  }, [isEditing, onEditModeChange]);

  // Externe Auslösung (z. B. Menü-Taste am TV) schaltet Bearbeitungsmodus um
  const lastSignalRef = useRef(editModeSignal);
  useEffect(() => {
    if (editModeSignal !== lastSignalRef.current) {
      lastSignalRef.current = editModeSignal;
      setIsEditing((prev) => {
        const next = !prev;
        if (!next) {
          setGrabbedTileId(null);
          setSelectedTileId(null);
        }
        return next;
      });
    }
  }, [editModeSignal]);

  const packedGrid = useMemo(
    () => packDesign5Grid(normalizedConfig.tiles, gridCols, blockedSet),
    [normalizedConfig.tiles, gridCols, blockedSet]
  );

  const hiddenAvailableTiles = useMemo(
    () => normalizedConfig.tiles.filter((t) => t.hidden && !blockedSet.has(t.id)),
    [normalizedConfig.tiles, blockedSet]
  );

  const commitConfig = useCallback(
    (nextTiles: Design5TileConfig[], patch?: Partial<Design5Config>) => {
      const nextConfig: Design5Config = {
        ...normalizedConfig,
        ...patch,
        tiles: nextTiles,
        updatedAt: new Date().toISOString(),
      };
      void onUpdateDesign5Config(nextConfig);
    },
    [normalizedConfig, onUpdateDesign5Config]
  );

  const focusTileButton = useCallback((tileId: Design5TileId) => {
    window.requestAnimationFrame(() => {
      tileButtonRefs.current[tileId]?.focus();
    });
  }, []);

  // Zurück- & Pfeiltasten-Steuerung im Bearbeitungsmodus
  useEffect(() => {
    if (!isEditing) return;

    const handleEditKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (grabbedTileId) {
          const prevGrabbed = grabbedTileId;
          setGrabbedTileId(null);
          focusTileButton(prevGrabbed);
        } else {
          setIsEditing(false);
          setSelectedTileId(null);
        }
        return;
      }

      if (grabbedTileId) {
        const dirMap: Record<string, 'left' | 'right' | 'up' | 'down' | undefined> = {
          ArrowLeft: 'left',
          ArrowRight: 'right',
          ArrowUp: 'up',
          ArrowDown: 'down',
        };
        const dir = dirMap[e.key];
        if (dir) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          const moved = moveDesign5TileByDirection(
            normalizedConfig.tiles,
            grabbedTileId,
            dir,
            gridCols,
            blockedSet
          );
          commitConfig(moved);
          focusTileButton(grabbedTileId);
        }
      }
    };

    window.addEventListener('keydown', handleEditKeyDown, true);
    return () => window.removeEventListener('keydown', handleEditKeyDown, true);
  }, [
    isEditing,
    grabbedTileId,
    normalizedConfig.tiles,
    gridCols,
    blockedSet,
    commitConfig,
    focusTileButton,
  ]);

  // Menü-Taste ('ContextMenu' / 'Menu' / 'm') öffnet Bearbeitungsmodus auf der Startseite
  useEffect(() => {
    const handleMenuKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ContextMenu' || e.key === 'Menu' || (e.key === 'm' && !displayInfo.isTv)) {
        e.preventDefault();
        setIsEditing((prev) => {
          const next = !prev;
          if (!next) {
            setGrabbedTileId(null);
            setSelectedTileId(null);
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleMenuKey);
    return () => window.removeEventListener('keydown', handleMenuKey);
  }, [displayInfo.isTv]);

  // Live-Infos pro Kachel berechnen
  const newEpisodesInfo = useMemo(() => {
    const now = Date.now();
    const recentSeries = seriesCount > 0 ? items.filter((it) => it.kind === 'series') : [];
    let recentEpCount = 0;
    for (const s of recentSeries) {
      const seriesTs = s.addedAt ? Date.parse(s.addedAt) : 0;
      if (seriesTs > 0 && now - seriesTs <= 48 * 3600 * 1000) {
        recentEpCount += 1;
      }
    }
    if (recentEpCount > 0) {
      return `${recentEpCount} neu seit gestern`;
    }
    const recentAddedEp = calendarReleases.filter((r) => !r.isAvailableNow).length;
    if (recentAddedEp > 0) {
      return `${recentAddedEp} offen im Kalender`;
    }
    return `${seriesCount} Serien auf NAS`;
  }, [items, seriesCount, calendarReleases]);

  const calendarInfo = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayItem = calendarReleases.find((r) => (r.releaseDate || '').startsWith(todayIso));
    if (todayItem) {
      const epCode =
        todayItem.seasonNumber && todayItem.episodeNumber
          ? ` S${String(todayItem.seasonNumber).padStart(2, '0')}E${String(todayItem.episodeNumber).padStart(2, '0')}`
          : '';
      return `Heute: ${todayItem.seriesTitle}${epCode}`;
    }
    const nextItem = calendarReleases.find((r) => !r.isAvailableNow) ?? calendarReleases[0];
    if (nextItem) {
      return `Nächste: ${nextItem.seriesTitle}`;
    }
    return `${calendarReleases.length} Termine`;
  }, [calendarReleases]);

  const activeContinue = continueItems[0] ?? null;
  const continueProgressPct = useMemo(() => {
    if (!activeContinue) return 0;
    if (activeContinue.kind === 'series' && activeContinue.episodes?.length) {
      const watched = activeContinue.episodes.filter((e) => e.watched).length;
      return Math.round((watched / activeContinue.episodes.length) * 100);
    }
    const dur = Math.max(1, activeContinue.totalDurationMinutes || 90);
    return Math.min(99, Math.max(5, Math.round(((activeContinue.watchedMinutes ?? 0) / dur) * 100)));
  }, [activeContinue]);

  const getTileDynamicDetails = (tileId: Design5TileId): { info: string; badge?: string } => {
    switch (tileId) {
      case 'continue':
        if (activeContinue) {
          const ep = activeContinue.currentEpisode
            ? `S${String(activeContinue.currentEpisode.season).padStart(2, '0')}E${String(
                activeContinue.currentEpisode.episode
              ).padStart(2, '0')} · `
            : '';
          return {
            info: `${ep}${activeContinue.title}`,
            badge: continueItems.length > 1 ? `${continueItems.length} Titel` : `${continueProgressPct}%`,
          };
        }
        return { info: 'Bereit zum Fortsetzen' };
      case 'movie':
        return { info: `${moviesCount} ${moviesCount === 1 ? 'Film' : 'Filme'}` };
      case 'series':
        return { info: `${seriesCount} ${seriesCount === 1 ? 'Serie' : 'Serien'}` };
      case 'music':
        return { info: `${musicCount} ${musicCount === 1 ? 'Titel' : 'Titel'}` };
      case 'new_episodes':
        return { info: newEpisodesInfo };
      case 'watchlist':
        return { info: `${watchlistCount} gemerkt` };
      case 'calendar':
        return { info: calendarInfo };
      case 'image':
        return {
          info:
            imageAlbumsCount > 0
              ? `${imagesCount} Fotos · ${imageAlbumsCount} ${imageAlbumsCount === 1 ? 'Album' : 'Alben'}`
              : `${imagesCount} Fotos`,
        };
      case 'downloads':
        return { info: `${offlineDownloadsCount} offline` };
      case 'recently_added':
        return { info: `${recentlyAddedCount} neu im Archiv` };
      case 'assistant':
        return { info: duckAssistantEnabled ? 'Frag die Ente' : 'Im Profil aus' };
      case 'settings':
        return { info: 'Profil & Design' };
    }
  };

  const handleTileActivate = (tile: Design5TileConfig) => {
    if (suppressNextOkClickRef.current === tile.id) {
      suppressNextOkClickRef.current = null;
      return;
    }

    if (isEditing) {
      setSelectedTileId(tile.id);
      setHexDraft(tile.color || DESIGN5_DEFAULT_TILE_COLORS[tile.id]);
      setContrastNotice(null);
      setGrabbedTileId((prev) => (prev === tile.id ? null : tile.id));
      return;
    }

    switch (tile.id) {
      case 'continue':
        if (activeContinue && onPlayContinueItem && continueItems.length === 1) {
          onPlayContinueItem(activeContinue);
        } else {
          onOpenCategory('continue');
        }
        break;
      case 'movie':
        onOpenCategory('movie');
        break;
      case 'series':
        onOpenCategory('series');
        break;
      case 'music':
        onOpenCategory('music');
        break;
      case 'watchlist':
        onOpenCategory('watchlist');
        break;
      case 'image':
        onOpenCategory('image');
        break;
      case 'recently_added':
        onOpenCategory('recently_added');
        break;
      case 'new_episodes':
      case 'calendar':
        onOpenCalendar?.();
        break;
      case 'downloads':
        onOpenDownloads?.();
        break;
      case 'assistant':
        onOpenAssistant?.();
        break;
      case 'settings':
        onOpenProfile?.();
        break;
    }
  };

  const clearHoldTimer = () => {
    if (okHoldTimerRef.current !== null) {
      window.clearTimeout(okHoldTimerRef.current);
      okHoldTimerRef.current = null;
    }
  };

  const handleTileKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, tile: Design5TileConfig) => {
    if ((e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select') && !e.repeat && !isEditing) {
      clearHoldTimer();
      okHoldTimerRef.current = window.setTimeout(() => {
        okHoldTimerRef.current = null;
        suppressNextOkClickRef.current = tile.id;
        setIsEditing(true);
        setSelectedTileId(tile.id);
        setGrabbedTileId(tile.id);
        setHexDraft(tile.color || DESIGN5_DEFAULT_TILE_COLORS[tile.id]);
      }, 450);
    }
  };

  const handleTileKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select') {
      clearHoldTimer();
    }
  };

  const selectedTile = useMemo(
    () => normalizedConfig.tiles.find((t) => t.id === selectedTileId) ?? null,
    [normalizedConfig.tiles, selectedTileId]
  );

  const applyTileColor = (tileId: Design5TileId, rawHex: string) => {
    const resolved = resolveTileAccessibleColors(rawHex);
    if (resolved.wasAdjusted) {
      setContrastNotice(
        `Farbe für „${DESIGN5_TILE_META[tileId].label}“ leicht angepasst (${resolved.bg}), damit Text mindestens 4,5:1 Kontrast behält.`
      );
    } else {
      setContrastNotice(null);
    }
    setHexDraft(resolved.bg);
    const updated = setDesign5TileColor(normalizedConfig.tiles, tileId, resolved.bg);
    commitConfig(updated, { autoColorize: false });
  };

  const handleResetLayout = () => {
    setContrastNotice(null);
    setGrabbedTileId(null);
    if (adminDefaultLayout) {
      const next = normalizeDesign5Config(adminDefaultLayout);
      commitConfig(next.tiles, {
        autoColorize: next.autoColorize,
        baseColor: next.baseColor,
        accentColor: next.accentColor,
      });
    } else {
      commitConfig(resetDesign5TilesToDefault(), {
        autoColorize: false,
        baseColor: '#0E0B1A',
        accentColor: '#7DA2FF',
      });
    }
  };

  const allowedSizes = useMemo(() => getAllowedDesign5TileSizes(gridCols), [gridCols]);

  // Dynamische Zeilenhöhe am TV, damit 4 Reihen im TV-Viewport sauber sitzen
  const gridRowCss = useMemo(() => {
    if (displayInfo.isTv) {
      const tvRows = Math.max(4, packedGrid.rows);
      return `repeat(${tvRows}, minmax(${isCompactTv ? '106px' : '138px'}, calc((var(--app-vh, 100vh) - var(--app-tv-d4-overscan-y, 32px) * 2 - ${
        isEditing ? '210px' : '118px'
      }) / ${tvRows})))`;
    }
    if (gridCols === 2) {
      return 'repeat(auto-fill, minmax(112px, 128px))';
    }
    return 'repeat(auto-fill, minmax(132px, 154px))';
  }, [displayInfo.isTv, packedGrid.rows, isCompactTv, isEditing, gridCols]);

  return (
    <div
      data-d5-home="true"
      className="space-y-4 select-none"
      style={{
        paddingLeft: displayInfo.isTv ? 'var(--app-tv-d4-overscan-x, 32px)' : undefined,
        paddingRight: displayInfo.isTv ? 'var(--app-tv-d4-overscan-x, 32px)' : undefined,
        paddingBottom: displayInfo.isTv ? 'var(--app-tv-d4-overscan-y, 24px)' : undefined,
      }}
    >
      {/* Design 5 Kopfzeile: Links App-Name, Rechts Uhr, Benachrichtigungen, Anordnen & Profil */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-lg shrink-0"
            style={{ backgroundColor: tokens.accent, color: tokens.onAccent }}
          >
            E
          </div>
          <div className="min-w-0">
            <h1
              className={`font-display font-bold tracking-tight truncate ${
                displayInfo.isTv ? 'text-2xl lg:text-3xl' : 'text-lg sm:text-xl'
              }`}
              style={{ color: tokens.text }}
            >
              EntenCenter
            </h1>
            {isEditing && (
              <p className="text-xs font-medium" style={{ color: tokens.accent }}>
                Bearbeitungsmodus: Kacheln anordnen
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          <LiveClockBadge variant="header" showDate={false} />

          {onToggleNotifications && (
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={`Benachrichtigungen${
                unreadNotificationsCount > 0 ? ` (${unreadNotificationsCount} ungelesen)` : ''
              }`}
              className="min-h-[44px] px-3 py-2 rounded-xl border flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <Bell className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
              {unreadNotificationsCount > 0 && (
                <span className="font-mono tabular-nums font-bold" style={{ color: tokens.accent }}>
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setIsEditing((prev) => {
                const next = !prev;
                if (!next) {
                  setGrabbedTileId(null);
                  setSelectedTileId(null);
                }
                return next;
              });
            }}
            aria-pressed={isEditing}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors"
            style={
              isEditing
                ? { backgroundColor: tokens.accent, borderColor: tokens.accent, color: tokens.onAccent }
                : { backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.text }
            }
          >
            {isEditing ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>Fertig</span>
              </>
            ) : (
              <>
                <SlidersHorizontal className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
                <span>Kacheln anordnen</span>
              </>
            )}
          </button>

          {onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label={`Profil ${userDisplayName || 'Einstellungen'} öffnen`}
              title="Profil & Design-Einstellungen"
              className="min-h-[44px] px-3 py-2 rounded-xl border flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors"
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <User className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
              <span className="hidden sm:inline max-w-[120px] truncate">
                {userDisplayName || 'Profil'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bearbeitungs-Hilfeleiste */}
      {isEditing && (
        <div
          role="region"
          aria-label="Kachelanordnung steuern"
          className="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.accent,
            color: tokens.text,
          }}
        >
          <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
            <Move className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
            <span className="font-semibold">
              OK greifen · Pfeile verschieben · Zurück fertig
            </span>
            {!displayInfo.isTv && (
              <span className="text-xs opacity-80">
                (Oder Kachel ziehen bzw. antippen zum Anpassen)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetLayout}
              className="min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
              style={{
                backgroundColor: tokens.bg,
                borderColor: tokens.border,
                color: tokens.text,
              }}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Auf Standard zurücksetzen</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setGrabbedTileId(null);
                setSelectedTileId(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5"
              style={{ backgroundColor: tokens.accent, color: tokens.onAccent }}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>Fertig</span>
            </button>
          </div>
        </div>
      )}

      {/* Ausgewählte Kachel bearbeiten: Größe, Pfeile, Farbe, Ausblenden */}
      {isEditing && selectedTile && (
        <div
          className="p-4 rounded-2xl border space-y-3"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Palette className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
              <span className="font-display font-bold text-sm sm:text-base truncate">
                {DESIGN5_TILE_META[selectedTile.id].label}
              </span>
              {grabbedTileId === selectedTile.id && (
                <span
                  className="px-2 py-0.5 rounded-md text-xs font-bold"
                  style={{ backgroundColor: tokens.accent, color: tokens.onAccent }}
                >
                  Gegriffen (Pfeile bewegen)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Manuelle Richtungsbuttons für Touch/Maus */}
              {(['left', 'up', 'down', 'right'] as const).map((dir) => {
                const Icon =
                  dir === 'left'
                    ? ArrowLeft
                    : dir === 'right'
                      ? ArrowRight
                      : dir === 'up'
                        ? ArrowUp
                        : ArrowDown;
                const labelMap = {
                  left: 'Nach links verschieben',
                  right: 'Nach rechts verschieben',
                  up: 'Nach oben verschieben',
                  down: 'Nach unten verschieben',
                };
                return (
                  <button
                    key={dir}
                    type="button"
                    aria-label={labelMap[dir]}
                    title={labelMap[dir]}
                    onClick={() => {
                      const moved = moveDesign5TileByDirection(
                        normalizedConfig.tiles,
                        selectedTile.id,
                        dir,
                        gridCols,
                        blockedSet
                      );
                      commitConfig(moved);
                    }}
                    className="min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl border flex items-center justify-center"
                    style={{
                      backgroundColor: tokens.bg,
                      borderColor: tokens.border,
                      color: tokens.text,
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  const next = setDesign5TileHidden(normalizedConfig.tiles, selectedTile.id, true);
                  commitConfig(next);
                  setSelectedTileId(null);
                  setGrabbedTileId(null);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-1.5"
                style={{
                  backgroundColor: tokens.bg,
                  borderColor: tokens.border,
                  color: tokens.text,
                }}
              >
                <EyeOff className="w-4 h-4 shrink-0" />
                <span>Ausblenden</span>
              </button>
            </div>
          </div>

          {/* Kachelgröße (nur passende Größen) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold opacity-80 mr-1">Größe:</span>
            {allowedSizes.map((sz) => {
              const active = selectedTile.size === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const next = resizeDesign5Tile(
                      normalizedConfig.tiles,
                      selectedTile.id,
                      sz,
                      gridCols
                    );
                    commitConfig(next);
                  }}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-semibold tabular-nums"
                  style={
                    active
                      ? { backgroundColor: tokens.accent, borderColor: tokens.accent, color: tokens.onAccent }
                      : { backgroundColor: tokens.bg, borderColor: tokens.border, color: tokens.text }
                  }
                >
                  {formatDesign5TileSizeLabel(sz)}
                </button>
              );
            })}
          </div>

          {/* Kachelfarbe (D-Pad-Felder + Hex + Farbrad) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold opacity-80">Kachelfarbe:</span>
              <div className="flex items-center gap-2">
                {!displayInfo.isTv && (
                  <label
                    title="Freie Farbauswahl"
                    className="relative min-h-[44px] min-w-[44px] rounded-xl border overflow-hidden cursor-pointer flex items-center justify-center"
                    style={{
                      backgroundColor: tokens.tileColors[selectedTile.id]?.bg,
                      borderColor: tokens.border,
                    }}
                  >
                    <input
                      type="color"
                      value={tokens.tileColors[selectedTile.id]?.bg || '#2D4FA8'}
                      onChange={(e) => applyTileColor(selectedTile.id, e.target.value)}
                      aria-label={`Freie Farbe für ${DESIGN5_TILE_META[selectedTile.id].label}`}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Palette
                      className="w-4 h-4 pointer-events-none"
                      style={{ color: tokens.tileColors[selectedTile.id]?.text }}
                    />
                  </label>
                )}
                <input
                  type="text"
                  maxLength={7}
                  spellCheck={false}
                  value={hexDraft || tokens.tileColors[selectedTile.id]?.bg || '#2D4FA8'}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHexDraft(val);
                    if (/^#?[0-9a-fA-F]{6}$/.test(val.trim())) {
                      applyTileColor(selectedTile.id, val.trim());
                    }
                  }}
                  aria-label="Kachelfarbe Hex-Code"
                  className="min-h-[44px] w-[100px] px-2.5 rounded-xl border font-mono text-xs uppercase"
                  style={{
                    backgroundColor: tokens.bg,
                    borderColor: tokens.border,
                    color: tokens.text,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5">
              {DESIGN5_TILE_SWATCHES.map((swatch) => {
                const currentBg = tokens.tileColors[selectedTile.id]?.bg;
                const isSelected = currentBg?.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    title={`${swatch.label} (${swatch.hex})`}
                    aria-label={`Farbe ${swatch.label}`}
                    aria-pressed={isSelected}
                    onClick={() => applyTileColor(selectedTile.id, swatch.hex)}
                    className="h-9 sm:h-8 rounded-lg border transition-transform hover:scale-105 flex items-center justify-center"
                    style={{
                      backgroundColor: swatch.hex,
                      borderColor: isSelected ? '#FFFFFF' : 'rgba(255,255,255,0.2)',
                      boxShadow: isSelected ? `0 0 0 2px ${tokens.accent}` : undefined,
                    }}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>

            {contrastNotice && (
              <p role="status" className="text-xs font-medium" style={{ color: tokens.accent }}>
                {contrastNotice}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Fehler-Banner nur anzeigen, wenn noch nichts geladen werden konnte */}
      {loadError && items.length === 0 ? (
        <AppErrorBanner
          error={loadError}
          contextLabel="EntenCenter"
          onRetry={onRetryLoad}
          retrying={retryingLoad}
          autoRetryStatus={autoRetryStatus}
          onReauth={onReauth}
        />
      ) : null}

      {/* Haupt-Kachelraster (TV 6×4, Tablet 4 Spalten, Handy 2 Spalten) */}
      <div
        data-d5-grid-stage="true"
        data-dp-structural-grid="true"
        className="grid gap-4"
        style={{
          gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
          gridAutoRows: gridRowCss,
          gridAutoFlow: 'dense',
        }}
      >
        {loading && items.length === 0
          ? packedGrid.placed.map((p) => (
              <div
                key={`skel-${p.tile.id}`}
                aria-hidden="true"
                className={`mc-d5-tile ${
                  reduceMotion || displayInfo.isTv ? 'bg-[#1A1630]' : 'mc-skeleton-shimmer'
                } border border-white/10`}
                style={{
                  gridColumn: `span ${p.colSpan} / span ${p.colSpan}`,
                  gridRow: `span ${p.rowSpan} / span ${p.rowSpan}`,
                }}
              />
            ))
          : packedGrid.placed.map((p) => {
              const Icon = TILE_ICON_MAP[p.tile.id];
              const meta = DESIGN5_TILE_META[p.tile.id];
              const colors = tokens.tileColors[p.tile.id] ?? resolveTileAccessibleColors('#2D4FA8');
              const details = getTileDynamicDetails(p.tile.id);
              const isGrabbed = grabbedTileId === p.tile.id;
              const isSelected = selectedTileId === p.tile.id;
              const isLargeTvTile =
                displayInfo.isTv && (p.colSpan >= 2 || p.rowSpan >= 2);
              const titleClass = displayInfo.isTv
                ? isCompactTv
                  ? isLargeTvTile
                    ? 'text-[30px] leading-[1.08]'
                    : 'text-[24px] leading-[1.1]'
                  : isLargeTvTile
                    ? 'text-[42px] leading-[1.06]'
                    : 'text-[26px] leading-[1.12]'
                : p.colSpan >= 2
                  ? 'text-xl sm:text-2xl leading-tight'
                  : 'text-base sm:text-lg leading-tight';
              const infoClass = displayInfo.isTv
                ? isCompactTv
                  ? 'text-[24px] leading-snug'
                  : 'text-[26px] leading-snug'
                : 'text-xs sm:text-sm leading-snug';

              return (
                <button
                  key={p.tile.id}
                  ref={(el) => {
                    tileButtonRefs.current[p.tile.id] = el;
                  }}
                  type="button"
                  draggable={isEditing && !displayInfo.isTv}
                  onDragStart={() => setDraggedTileId(p.tile.id)}
                  onDragOver={(e) => {
                    if (isEditing && draggedTileId && draggedTileId !== p.tile.id) {
                      e.preventDefault();
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedTileId && draggedTileId !== p.tile.id) {
                      const next = reorderDesign5TilesByIds(
                        normalizedConfig.tiles,
                        draggedTileId,
                        p.tile.id
                      );
                      commitConfig(next);
                      setSelectedTileId(draggedTileId);
                    }
                    setDraggedTileId(null);
                  }}
                  onDragEnd={() => setDraggedTileId(null)}
                  onClick={() => handleTileActivate(p.tile)}
                  onKeyDown={(e) => handleTileKeyDown(e, p.tile)}
                  onKeyUp={handleTileKeyUp}
                  onBlur={clearHoldTimer}
                  aria-label={`${meta.label}: ${details.info}${
                    isEditing ? (isGrabbed ? ' (Gegriffen)' : ' (Bearbeiten)') : ''
                  }`}
                  className={`mc-d5-tile relative overflow-hidden text-left flex flex-col justify-between transition-transform duration-150 ${
                    displayInfo.isTv ? 'p-5 lg:p-6' : 'p-4 sm:p-5'
                  } border ${
                    isGrabbed
                      ? 'scale-[1.02] shadow-2xl'
                      : isSelected && isEditing
                        ? 'brightness-110'
                        : 'hover:brightness-110'
                  }`}
                  style={{
                    gridColumn: `span ${p.colSpan} / span ${p.colSpan}`,
                    gridRow: `span ${p.rowSpan} / span ${p.rowSpan}`,
                    backgroundColor: colors.bg,
                    color: colors.text,
                    borderColor: isGrabbed
                      ? tokens.accent
                      : isSelected && isEditing
                        ? '#FFFFFF'
                        : colors.border,
                    borderWidth: isGrabbed ? '3px' : '1px',
                  }}
                >
                  {/* Oben links Icon (56px am TV) + rechts Status/Drag-Symbol */}
                  <div className="flex items-start justify-between gap-2 w-full">
                    <span
                      className="inline-flex items-center justify-center shrink-0"
                      style={{ color: colors.text }}
                    >
                      <Icon
                        className={
                          displayInfo.isTv
                            ? isCompactTv
                              ? 'w-11 h-11'
                              : 'w-14 h-14'
                            : 'w-8 h-8 sm:w-10 sm:h-10'
                        }
                      />
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {p.tile.id === 'continue' && activeContinue && !isEditing && (
                        <span
                          className={`${
                            displayInfo.isTv ? 'w-12 h-12' : 'w-9 h-9'
                          } rounded-full flex items-center justify-center shrink-0`}
                          style={{
                            backgroundColor: tokens.accent,
                            color: tokens.onAccent,
                          }}
                        >
                          <Play
                            className={`${
                              displayInfo.isTv ? 'w-6 h-6' : 'w-4 h-4'
                            } fill-current ml-0.5`}
                          />
                        </span>
                      )}

                      {isEditing && (
                        <span
                          className="px-2 py-1 rounded-lg text-xs font-bold flex items-center gap-1"
                          style={{
                            backgroundColor: isGrabbed ? tokens.accent : 'rgba(0,0,0,0.32)',
                            color: isGrabbed ? tokens.onAccent : colors.text,
                          }}
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                          <span>{formatDesign5TileSizeLabel(p.tile.size)}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Unten links Titel (Space Grotesk 700) + Info + Fortschrittsbalken bei Weiterschauen */}
                  <div className="min-w-0 w-full space-y-1.5 mt-auto">
                    {p.tile.id === 'continue' && activeContinue && (
                      <div className="w-full h-2 rounded-full overflow-hidden bg-black/35 mb-1.5">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${continueProgressPct}%`,
                            backgroundColor: tokens.accent,
                          }}
                        />
                      </div>
                    )}

                    <h2
                      className={`font-display font-bold tracking-tight line-clamp-2 break-words ${titleClass}`}
                      style={{ color: colors.text }}
                    >
                      {meta.label}
                    </h2>

                    <p
                      className={`font-medium truncate ${infoClass}`}
                      style={{ color: colors.mutedText }}
                    >
                      {details.info}
                    </p>
                  </div>
                </button>
              );
            })}
      </div>

      {/* Verfügbare ausgeblendete Kacheln (Admin-gesperrte bleiben außen vor) */}
      {isEditing && (hiddenAvailableTiles.length > 0 || blockedSet.size > 0) && (
        <div
          className="p-4 rounded-2xl border space-y-3"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.border,
            color: tokens.text,
          }}
        >
          {hiddenAvailableTiles.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-display font-bold text-sm sm:text-base">
                Verfügbare Kacheln
              </h3>
              <div className="flex flex-wrap gap-2">
                {hiddenAvailableTiles.map((ht) => {
                  const Icon = TILE_ICON_MAP[ht.id];
                  return (
                    <button
                      key={`avail-${ht.id}`}
                      type="button"
                      onClick={() => {
                        const next = setDesign5TileHidden(normalizedConfig.tiles, ht.id, false);
                        commitConfig(next);
                        setSelectedTileId(ht.id);
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
                      style={{
                        backgroundColor: tokens.bg,
                        borderColor: tokens.border,
                        color: tokens.text,
                      }}
                    >
                      <Plus className="w-4 h-4 shrink-0" style={{ color: tokens.accent }} />
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{DESIGN5_TILE_META[ht.id].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {blockedSet.size > 0 && (
            <p className="text-xs flex items-center gap-1.5 opacity-80">
              <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: tokens.accent }} />
              <span>
                Vom Administrator gesperrte Kacheln ({Array.from(blockedSet).map((id) => DESIGN5_TILE_META[id].label).join(', ')}) können nicht eingeblendet werden.
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};
