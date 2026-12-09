import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Cast,
  CheckCircle2,
  Clock,
  GripVertical,
  LayoutPanelTop,
  Monitor,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Subtitles,
  Tablet,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PLAYER_BOTTOM_BAR_LEFT,
  DEFAULT_PLAYER_BOTTOM_BAR_RIGHT,
  DEFAULT_PLAYER_TOP_ROW2,
  PLAYER_BOTTOM_BAR_ITEM_IDS,
  PlayerBottomBarDisplayMode,
  PlayerBottomBarItemId,
  PlayerMobileEnhanceFilter,
  PlayerNightMode,
  PlayerSubtitleBg,
  PlayerSubtitleColor,
  PlayerSubtitleSize,
  PlayerTvUpscalingFilter,
  UserPreferences,
  normalizePlayerBottomBarDisplayMode,
  normalizePlayerBottomBarLayout,
  normalizePlayerTopRow2,
  normalizePlayerTopRow2DisplayMode,
} from '../types/marcente';
import { NIGHT_MODE_PRESETS, normalizePlayerNightMode } from '../lib/audioEqualizer';
import { PLAYER_BOTTOM_BAR_META } from '../lib/playerBottomBarMeta';

export type EntenPlayerDeviceMode = 'tv' | 'tablet' | 'mobile' | 'desktop';

export const ENTEN_PLAYER_CONTROLS_TIMEOUT_PRESETS: Array<{ seconds: number; label: string }> = [
  { seconds: 2, label: '2 Sek.' },
  { seconds: 3, label: '3 Sek.' },
  { seconds: 5, label: '5 Sek.' },
  { seconds: 8, label: '8 Sek.' },
  { seconds: 10, label: '10 Sek.' },
  { seconds: 15, label: '15 Sek.' },
  { seconds: 30, label: '30 Sek.' },
  { seconds: 0, label: 'Dauerhaft' },
];

export const ENTEN_PLAYER_SEEK_STEP_PRESETS: Array<{
  seconds: number;
  label: string;
  shortLabel: string;
}> = [
  { seconds: 10, label: '10 Sekunden', shortLabel: '10 Sek.' },
  { seconds: 30, label: '30 Sekunden', shortLabel: '30 Sek.' },
  { seconds: 60, label: '1 Minute', shortLabel: '1 Min.' },
  { seconds: 120, label: '2 Minuten', shortLabel: '2 Min.' },
  { seconds: 180, label: '3 Minuten', shortLabel: '3 Min.' },
  { seconds: 300, label: '5 Minuten', shortLabel: '5 Min.' },
  { seconds: 600, label: '10 Minuten', shortLabel: '10 Min.' },
  { seconds: 900, label: '15 Minuten', shortLabel: '15 Min.' },
  { seconds: 1200, label: '20 Minuten', shortLabel: '20 Min.' },
  { seconds: 1800, label: '30 Minuten', shortLabel: '30 Min.' },
];

export function formatPlayerSeekDurationLabel(seconds: number): string {
  const matched = ENTEN_PLAYER_SEEK_STEP_PRESETS.find((p) => p.seconds === seconds);
  if (matched) return matched.shortLabel;
  if (seconds < 60) return `${seconds} Sek.`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins} Min.` : `${mins} Min. ${rem} Sek.`;
}

export interface PlayerSettingsAudioTrackOption {
  value: string;
  label: string;
  selected: boolean;
}

interface EntenPlayerSettingsPanelProps {
  preferences: UserPreferences;
  deviceMode: EntenPlayerDeviceMode;
  isAndroidTv: boolean;
  isGoogleTv: boolean;
  saving?: boolean;
  notice?: string | null;
  error?: string | null;
  filterFallbackNotice?: string | null;
  compact?: boolean;
  audioTracks?: PlayerSettingsAudioTrackOption[];
  activeAudioLabel?: string;
  onSelectAudioTrack?: (value: string) => void;
  onUpdateSettings: (patch: Partial<UserPreferences>, message: string) => void;
}

export const EntenPlayerSettingsPanel: React.FC<EntenPlayerSettingsPanelProps> = ({
  preferences,
  deviceMode,
  isAndroidTv,
  isGoogleTv,
  saving = false,
  notice = null,
  error = null,
  filterFallbackNotice = null,
  compact = false,
  audioTracks,
  activeAudioLabel,
  onSelectAudioTrack,
  onUpdateSettings,
}) => {
  const currentControlsTimeoutSec =
    typeof preferences.playerControlsTimeoutSec === 'number' &&
    preferences.playerControlsTimeoutSec >= 0
      ? preferences.playerControlsTimeoutSec
      : 3;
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

  const tvUpscalingEnabled = preferences.playerTvUpscalingEnabled === true;
  const tvUpscalingFilter: PlayerTvUpscalingFilter =
    preferences.playerTvUpscalingFilter === 'smooth' ||
    preferences.playerTvUpscalingFilter === 'fallback'
      ? preferences.playerTvUpscalingFilter
      : 'sharpen';
  const suspendHomeDuringPlayback = preferences.playerSuspendHomeDuringPlayback !== false;
  const tvPerformanceMode = preferences.playerTvPerformanceMode !== false;

  const mobileEnhanceEnabled = preferences.playerMobileEnhanceEnabled === true;
  const mobileEnhanceFilter: PlayerMobileEnhanceFilter =
    preferences.playerMobileEnhanceFilter === 'contrast' ? 'contrast' : 'sharpen';

  const currentCrossfadeSec =
    typeof preferences.playerCrossfadeSec === 'number' && preferences.playerCrossfadeSec >= 0
      ? preferences.playerCrossfadeSec
      : 0;
  const showSkipIntroEnabled = preferences.playerShowSkipIntro !== false;
  const currentAutoNextCountdownSec =
    typeof preferences.playerAutoNextCountdownSec === 'number' &&
    preferences.playerAutoNextCountdownSec >= 0
      ? preferences.playerAutoNextCountdownSec
      : 10;
  const endlessMixEnabled = preferences.playerEndlessMixEnabled !== false;
  const replayGainEnabled = preferences.playerReplayGainEnabled !== false;

  const currentNightMode: PlayerNightMode = normalizePlayerNightMode(preferences.playerNightMode);
  const currentSubtitleSize: PlayerSubtitleSize =
    preferences.playerSubtitleSize === 'small' ||
    preferences.playerSubtitleSize === 'large' ||
    preferences.playerSubtitleSize === 'xlarge'
      ? preferences.playerSubtitleSize
      : 'medium';
  const currentSubtitleBg: PlayerSubtitleBg =
    preferences.playerSubtitleBg === 'none' ||
    preferences.playerSubtitleBg === 'soft' ||
    preferences.playerSubtitleBg === 'box'
      ? preferences.playerSubtitleBg
      : 'dark';
  const currentSubtitleColor: PlayerSubtitleColor =
    preferences.playerSubtitleColor === 'amber' || preferences.playerSubtitleColor === 'cyan'
      ? preferences.playerSubtitleColor
      : 'white';

  const isTvDevice = deviceMode === 'tv';
  const isMobileOrTablet = deviceMode === 'mobile' || deviceMode === 'tablet';

  const bottomBarLayout = normalizePlayerBottomBarLayout(
    preferences.playerBottomBarLeft,
    preferences.playerBottomBarRight
  );
  const bottomBarDisplayMode: PlayerBottomBarDisplayMode = normalizePlayerBottomBarDisplayMode(
    preferences.playerBottomBarDisplayMode
  );
  const leftBottomBarItems = bottomBarLayout.left;
  const rightBottomBarItems = bottomBarLayout.right;
  const usedBottomBarSet = new Set<PlayerBottomBarItemId>([
    ...leftBottomBarItems,
    ...rightBottomBarItems,
  ]);
  const availableBottomBarItems = PLAYER_BOTTOM_BAR_ITEM_IDS.filter(
    (id) => !usedBottomBarSet.has(id)
  );

  const [dragBarState, setDragBarState] = useState<{
    id: PlayerBottomBarItemId;
    source: 'left' | 'right' | 'pool';
  } | null>(null);
  const [dropBarTarget, setDropBarTarget] = useState<{
    zone: 'left' | 'right' | 'pool';
    index?: number;
  } | null>(null);

  const applyBottomBarMove = (
    itemId: PlayerBottomBarItemId,
    targetZone: 'left' | 'right' | 'pool',
    insertIndex?: number
  ) => {
    const prevInSameZoneIdx =
      targetZone === 'left'
        ? leftBottomBarItems.indexOf(itemId)
        : targetZone === 'right'
          ? rightBottomBarItems.indexOf(itemId)
          : -1;

    const nextLeft = leftBottomBarItems.filter((id) => id !== itemId);
    const nextRight = rightBottomBarItems.filter((id) => id !== itemId);
    const meta = PLAYER_BOTTOM_BAR_META[itemId];

    if (targetZone === 'left' || targetZone === 'right') {
      const targetList = targetZone === 'left' ? nextLeft : nextRight;
      let resolvedIdx =
        typeof insertIndex === 'number'
          ? Math.max(0, Math.min(targetList.length, insertIndex))
          : targetList.length;
      if (prevInSameZoneIdx >= 0 && typeof insertIndex === 'number' && prevInSameZoneIdx < insertIndex) {
        resolvedIdx = Math.max(0, resolvedIdx - 1);
      }
      targetList.splice(resolvedIdx, 0, itemId);
      onUpdateSettings(
        {
          playerBottomBarLeft: nextLeft,
          playerBottomBarRight: nextRight,
        },
        `„${meta.shortLabel}“ in die untere Leiste (${targetZone === 'left' ? 'Links' : 'Rechts'}) übernommen.`
      );
      return;
    }

    onUpdateSettings(
      {
        playerBottomBarLeft: nextLeft,
        playerBottomBarRight: nextRight,
      },
      `„${meta.shortLabel}“ aus der unteren Leiste entfernt.`
    );
  };

  const handleStepBottomBarItem = (
    zone: 'left' | 'right',
    idx: number,
    delta: -1 | 1
  ) => {
    const sourceList = zone === 'left' ? [...leftBottomBarItems] : [...rightBottomBarItems];
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= sourceList.length) return;
    const [moved] = sourceList.splice(idx, 1);
    sourceList.splice(targetIdx, 0, moved);
    onUpdateSettings(
      zone === 'left'
        ? { playerBottomBarLeft: sourceList, playerBottomBarRight: rightBottomBarItems }
        : { playerBottomBarLeft: leftBottomBarItems, playerBottomBarRight: sourceList },
      `Reihenfolge in der unteren Leiste (${zone === 'left' ? 'Links' : 'Rechts'}) aktualisiert.`
    );
  };

  const handleResetBottomBarDefaults = () => {
    onUpdateSettings(
      {
        playerBottomBarLeft: [...DEFAULT_PLAYER_BOTTOM_BAR_LEFT],
        playerBottomBarRight: [...DEFAULT_PLAYER_BOTTOM_BAR_RIGHT],
      },
      'Untere Player-Leiste auf Standard (Ton & UT + Optionen rechts) zurückgesetzt.'
    );
  };

  const topRow2Items = normalizePlayerTopRow2(preferences.playerTopRow2);
  const topRow2DisplayMode: PlayerBottomBarDisplayMode = normalizePlayerTopRow2DisplayMode(
    preferences.playerTopRow2DisplayMode
  );
  const usedTopRow2Set = new Set<PlayerBottomBarItemId>(topRow2Items);
  const availableTopRow2Items = PLAYER_BOTTOM_BAR_ITEM_IDS.filter(
    (id) => !usedTopRow2Set.has(id)
  );

  const [dragTopRow2State, setDragTopRow2State] = useState<{
    id: PlayerBottomBarItemId;
    source: 'row2' | 'pool';
  } | null>(null);
  const [dropTopRow2Target, setDropTopRow2Target] = useState<{
    zone: 'row2' | 'pool';
    index?: number;
  } | null>(null);

  const applyTopRow2Move = (
    itemId: PlayerBottomBarItemId,
    targetZone: 'row2' | 'pool',
    insertIndex?: number
  ) => {
    const prevIdx = topRow2Items.indexOf(itemId);
    const nextRow2 = topRow2Items.filter((id) => id !== itemId);
    const meta = PLAYER_BOTTOM_BAR_META[itemId];

    if (targetZone === 'row2') {
      let resolvedIdx =
        typeof insertIndex === 'number'
          ? Math.max(0, Math.min(nextRow2.length, insertIndex))
          : nextRow2.length;
      if (prevIdx >= 0 && typeof insertIndex === 'number' && prevIdx < insertIndex) {
        resolvedIdx = Math.max(0, resolvedIdx - 1);
      }
      nextRow2.splice(resolvedIdx, 0, itemId);
      onUpdateSettings(
        { playerTopRow2: nextRow2 },
        `„${meta.shortLabel}“ in die 2. Zeile oben übernommen.`
      );
      return;
    }

    onUpdateSettings(
      { playerTopRow2: nextRow2 },
      `„${meta.shortLabel}“ aus der 2. Zeile oben entfernt.`
    );
  };

  const handleStepTopRow2Item = (idx: number, delta: -1 | 1) => {
    const nextRow2 = [...topRow2Items];
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= nextRow2.length) return;
    const [moved] = nextRow2.splice(idx, 1);
    nextRow2.splice(targetIdx, 0, moved);
    onUpdateSettings(
      { playerTopRow2: nextRow2 },
      'Reihenfolge in der 2. Zeile oben aktualisiert.'
    );
  };

  const handleResetTopRow2Defaults = () => {
    onUpdateSettings(
      {
        playerTopRow2: [...DEFAULT_PLAYER_TOP_ROW2],
        playerTopRow2DisplayMode: 'icons_only',
      },
      '2. Zeile oben auf Standard (nur Qualitätsanzeige unter X) zurückgesetzt.'
    );
  };

  const deviceBannerText = isTvDevice
    ? isGoogleTv
      ? 'Google TV / Android TV erkannt — Änderungen gelten hier sofort und werden synchronisiert.'
      : isAndroidTv
        ? 'Android TV erkannt — Änderungen gelten hier sofort und werden synchronisiert.'
        : 'Fernseher-Modus erkannt — Änderungen gelten hier sofort und werden synchronisiert.'
    : deviceMode === 'tablet'
      ? 'Tablet erkannt — Alle Einstellungen inkl. Android TV / Google TV Upscaling lassen sich hier direkt festlegen und synchronisieren.'
      : deviceMode === 'mobile'
        ? 'Smartphone erkannt — Alle Einstellungen inkl. Android TV / Google TV Upscaling lassen sich hier direkt festlegen und synchronisieren.'
        : 'Desktop / Kino-Modus erkannt — Alle Einstellungen inkl. Android TV / Google TV Upscaling lassen sich hier direkt festlegen und synchronisieren.';

  const DeviceIcon =
    deviceMode === 'tv'
      ? Tv
      : deviceMode === 'tablet'
        ? Tablet
        : deviceMode === 'mobile'
          ? Smartphone
          : Monitor;

  const tvUpscalingCard = (
    <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                TV-Upscaling / Upsampling (Android TV &amp; Google TV)
              </h4>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold border bg-[#121722] border-slate-700 text-sky-300">
                {isTvDevice ? 'Auf diesem TV aktiv' : 'Gilt für TV-Geräte'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                  tvUpscalingEnabled
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                    : 'bg-[#121722] border-slate-700 text-slate-400'
                }`}
              >
                {tvUpscalingEnabled ? 'Aktiv (Manuell)' : 'Aus (Standard)'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              Hebt die Wiedergabe auf Android TV / Google TV auf die nächsthöhere Stufe an
              (z. B. 720p → 1080p oder 1080p → 4K) mittels leichtem Schärfe- oder Glättungsfilter
              inkl. Rückfalloption. Kann von jedem Gerät aus festgelegt werden.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={tvUpscalingEnabled}
          disabled={saving}
          onClick={() =>
            onUpdateSettings(
              { playerTvUpscalingEnabled: !tvUpscalingEnabled },
              !tvUpscalingEnabled
                ? 'TV-Upscaling auf nächsthöhere Stufe manuell aktiviert.'
                : 'TV-Upscaling deaktiviert.'
            )
          }
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tvUpscalingEnabled
              ? 'bg-amber-400 border-amber-300 text-slate-950'
              : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
          }`}
        >
          {tvUpscalingEnabled ? 'Ein · Ausschalten' : 'Aus · Einschalten'}
        </button>
      </div>

      <div className="space-y-2 pt-1">
        <p className="text-[11px] font-medium text-slate-300">
          Upscaling-Filter (mit automatischer Rückfalloption)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            {
              id: 'sharpen' as const,
              title: 'Schärfe-Filter',
              desc: 'Leichte Kontur- & Detailschärfung',
            },
            {
              id: 'smooth' as const,
              title: 'Glättungsfilter',
              desc: 'Sanfte Kompressions-Glättung',
            },
            {
              id: 'fallback' as const,
              title: 'Rückfalloption',
              desc: 'Sicherer Basis-Kontrastfilter',
            },
          ].map((opt) => {
            const active = tvUpscalingFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                onClick={() =>
                  onUpdateSettings(
                    { playerTvUpscalingFilter: opt.id },
                    `TV-Upscaling-Filter auf „${opt.title}“ gesetzt.`
                  )
                }
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300'
                }`}
              >
                <p className="text-xs font-semibold">{opt.title}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {isTvDevice && tvUpscalingEnabled && filterFallbackNotice && (
        <div className="p-2.5 rounded-lg bg-[#121722] border border-amber-400/40 text-[11px] text-amber-200">
          {filterFallbackNotice}
        </div>
      )}
    </div>
  );

  const mobileEnhanceCard = (
    <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                Leichte Bildverbesserung (Tablet, Smartphone &amp; Desktop)
              </h4>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold border bg-[#121722] border-slate-700 text-slate-300">
                {!isTvDevice ? 'Auf diesem Gerät aktiv' : 'Für Mobilgeräte & Desktop'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                  mobileEnhanceEnabled
                    ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                    : 'bg-[#121722] border-slate-700 text-slate-400'
                }`}
              >
                {mobileEnhanceEnabled ? 'Aktiv (Manuell)' : 'Aus (Standard)'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              {isMobileOrTablet
                ? 'Hebt Schärfe oder Kontrast auf Smartphones und Tablets nur dezent an — hardwarebeschleunigt, ohne Akku und Prozessor stark zu belasten.'
                : 'Hebt Schärfe oder Kontrast auf Tablets, Smartphones und Desktop dezent an (akkuschonend).'}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={mobileEnhanceEnabled}
          disabled={saving}
          onClick={() =>
            onUpdateSettings(
              { playerMobileEnhanceEnabled: !mobileEnhanceEnabled },
              !mobileEnhanceEnabled
                ? 'Leichte Bildverbesserung manuell aktiviert.'
                : 'Leichte Bildverbesserung deaktiviert.'
            )
          }
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            mobileEnhanceEnabled
              ? 'bg-amber-400 border-amber-300 text-slate-950'
              : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
          }`}
        >
          {mobileEnhanceEnabled ? 'Ein · Ausschalten' : 'Aus · Einschalten'}
        </button>
      </div>

      <div className="space-y-2 pt-1">
        <p className="text-[11px] font-medium text-slate-300">
          Art der leichten Bildverbesserung
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {[
            {
              id: 'sharpen' as const,
              title: 'Dezente Schärfe',
              desc: 'Leichte Konturbetonung ohne CPU-Pixel-Schleifen',
            },
            {
              id: 'contrast' as const,
              title: 'Dezenter Kontrast',
              desc: 'Sanfte Kontrast- und Klarheitsanhebung (akku-schonend)',
            },
          ].map((opt) => {
            const active = mobileEnhanceFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={saving}
                onClick={() =>
                  onUpdateSettings(
                    { playerMobileEnhanceFilter: opt.id },
                    `Leichte Bildverbesserung auf „${opt.title}“ gesetzt.`
                  )
                }
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-amber-400/15 border-amber-400 text-white'
                    : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300'
                }`}
              >
                <p className="text-xs font-semibold">{opt.title}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {!isTvDevice && mobileEnhanceEnabled && filterFallbackNotice && (
        <div className="p-2.5 rounded-lg bg-[#121722] border border-amber-400/40 text-[11px] text-amber-200">
          {filterFallbackNotice}
        </div>
      )}
    </div>
  );

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0B0E14] border border-slate-800/90 text-xs">
        <div className="flex items-center gap-2 min-w-0 text-slate-300">
          <DeviceIcon className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="leading-snug">{deviceBannerText}</span>
        </div>
      </div>

      {/* Tonspur- & Audioformat-Auswahl (im Videoplayer-Einstellungsmenü) */}
      {audioTracks && audioTracks.length > 0 && onSelectAudioTrack && (
        <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Tonspur &amp; Audioformat
                </h4>
                <p className="text-[11px] text-slate-400">
                  {audioTracks.length > 1
                    ? `${audioTracks.length} Tonspuren verfügbar — Sprache oder Audioformat direkt auswählen.`
                    : 'Aktuell vorhandene Tonspur dieser Mediendatei.'}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-700 text-xs font-semibold text-amber-300 truncate max-w-[220px]">
              {activeAudioLabel || audioTracks.find((t) => t.selected)?.label || audioTracks[0].label}
            </span>
          </div>

          <div className="space-y-2.5">
            <select
              aria-label="Tonspur im Einstellungsmenü auswählen"
              disabled={audioTracks.length <= 1}
              value={audioTracks.find((t) => t.selected)?.value ?? audioTracks[0].value}
              onChange={(e) => onSelectAudioTrack(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#121722] border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400 disabled:opacity-75"
            >
              {audioTracks.map((track) => (
                <option key={track.value} value={track.value}>
                  {track.label}
                </option>
              ))}
            </select>

            {audioTracks.length > 1 && (
              <div
                role="radiogroup"
                aria-label="Verfügbare Tonspuren"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                {audioTracks.map((track) => (
                  <button
                    key={track.value}
                    type="button"
                    role="radio"
                    aria-checked={track.selected}
                    onClick={() => onSelectAudioTrack(track.value)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      track.selected
                        ? 'bg-amber-400/15 border-amber-400 text-white font-semibold'
                        : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="truncate">{track.label}</span>
                    {track.selected && (
                      <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TV-Leistung & Startseiten-Entlastung beim Abspielen */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <Tv className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Startseite im Vollbild-Player deaktivieren
                </h4>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    suspendHomeDuringPlayback
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#121722] border-slate-700 text-slate-400'
                  }`}
                >
                  {suspendHomeDuringPlayback ? 'Aktiv (Standard)' : 'Aus'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Entlädt während der Vollbild-Wiedergabe die gesamte Startseite, Listen und
                Vorschaubilder vollständig aus dem Speicher und pausiert Hintergrund-Abgleiche.
                Reduziert Ruckler auf Smart-TVs deutlich.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={suspendHomeDuringPlayback}
            disabled={saving}
            onClick={() =>
              onUpdateSettings(
                { playerSuspendHomeDuringPlayback: !suspendHomeDuringPlayback },
                !suspendHomeDuringPlayback
                  ? 'Startseite wird beim Abspielen vollständig deaktiviert (weniger RAM & CPU-Last).'
                  : 'Startseite bleibt während der Wiedergabe im Hintergrund geladen.'
              )
            }
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              suspendHomeDuringPlayback
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {suspendHomeDuringPlayback ? 'Ein · Ausschalten' : 'Aus · Einschalten'}
          </button>
        </div>

        <div className="pt-3 border-t border-slate-800/70 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Smart-TV Performance-Modus (Google TV / Android TV)
                </h4>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    tvPerformanceMode
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#121722] border-slate-700 text-slate-400'
                  }`}
                >
                  {tvPerformanceMode ? 'Aktiv (Standard)' : 'Aus'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Verzichtet auf rechenintensive Weichzeichner-Effekte über dem Video und streckt
                Fortschritts-Abgleiche während der TV-Wiedergabe, damit der Player flüssig bleibt.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={tvPerformanceMode}
            disabled={saving}
            onClick={() =>
              onUpdateSettings(
                { playerTvPerformanceMode: !tvPerformanceMode },
                !tvPerformanceMode
                  ? 'Smart-TV Performance-Modus aktiviert.'
                  : 'Smart-TV Performance-Modus deaktiviert.'
              )
            }
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tvPerformanceMode
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {tvPerformanceMode ? 'Ein · Ausschalten' : 'Aus · Einschalten'}
          </button>
        </div>
      </div>

      {/* Bildverarbeitung / Upscaling (für alle Geräte geräteunabhängig konfigurierbar) */}
      {isTvDevice ? (
        <>
          {tvUpscalingCard}
          {mobileEnhanceCard}
        </>
      ) : (
        <>
          {mobileEnhanceCard}
          {tvUpscalingCard}
        </>
      )}

      {/* Untere Player-Leiste per Drag & Drop anpassen */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <LayoutPanelTop className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                Untere Player-Leiste per Drag &amp; Drop anpassen
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                Ziehe beliebige Icons unten links oder unten rechts in die gewünschte Reihenfolge.
                Alle Werkzeuge aus dem Player stehen hier zur Auswahl.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleResetBottomBarDefaults}
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Standard</span>
          </button>
        </div>

        {/* Darstellung der unteren Leiste: Icons mit Beschriftung oder nur Icons */}
        <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-white">Anzeigeart der unteren Leiste</p>
            <p className="text-[11px] text-slate-400">
              Wähle, ob unten nur kompakte Icons oder Icons mit Beschriftung erscheinen.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5">
            {(
              [
                { id: 'icons_and_labels', label: 'Icons mit Beschriftung' },
                { id: 'icons_only', label: 'Nur Icons' },
              ] as Array<{ id: PlayerBottomBarDisplayMode; label: string }>
            ).map((opt) => {
              const active = bottomBarDisplayMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSettings(
                      { playerBottomBarDisplayMode: opt.id },
                      opt.id === 'icons_only'
                        ? 'Untere Player-Leiste zeigt jetzt nur Icons.'
                        : 'Untere Player-Leiste zeigt jetzt Icons mit Beschriftung.'
                    )
                  }
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live-Vorschau der unteren Player-Leiste */}
        <div className="p-3 rounded-xl bg-[#07090E] border border-slate-800/90 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-slate-400">
            <span>Vorschau untere Leiste</span>
            <span>
              {leftBottomBarItems.length + rightBottomBarItems.length} aktiv ·{' '}
              {bottomBarDisplayMode === 'icons_only' ? 'Nur Icons' : 'Mit Beschriftung'}
            </span>
          </div>
          <div className="min-h-[42px] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {leftBottomBarItems.length === 0 ? (
                <span className="text-[11px] text-slate-500 italic">Links leer</span>
              ) : (
                leftBottomBarItems.map((id) => {
                  const meta = PLAYER_BOTTOM_BAR_META[id];
                  const Icon = meta.icon;
                  return (
                    <span
                      key={`preview-left-${id}`}
                      title={meta.shortLabel}
                      className={`inline-flex items-center gap-1.5 rounded-lg bg-black/80 border border-slate-700 text-[11px] text-slate-100 ${
                        bottomBarDisplayMode === 'icons_only' ? 'p-2' : 'px-2.5 py-1.5'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${meta.iconColorClass}`} />
                      {bottomBarDisplayMode !== 'icons_only' && <span>{meta.shortLabel}</span>}
                    </span>
                  );
                })
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              {rightBottomBarItems.length === 0 ? (
                <span className="text-[11px] text-slate-500 italic">Rechts leer</span>
              ) : (
                rightBottomBarItems.map((id) => {
                  const meta = PLAYER_BOTTOM_BAR_META[id];
                  const Icon = meta.icon;
                  return (
                    <span
                      key={`preview-right-${id}`}
                      title={meta.shortLabel}
                      className={`inline-flex items-center gap-1.5 rounded-lg bg-black/80 border border-slate-700 text-[11px] text-slate-100 ${
                        bottomBarDisplayMode === 'icons_only' ? 'p-2' : 'px-2.5 py-1.5'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${meta.iconColorClass}`} />
                      {bottomBarDisplayMode !== 'icons_only' && <span>{meta.shortLabel}</span>}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Zwei Drag-and-Drop-Zielbereiche: Unten links & Unten rechts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {(['left', 'right'] as const).map((zone) => {
            const zoneItems = zone === 'left' ? leftBottomBarItems : rightBottomBarItems;
            const isZoneOver =
              dropBarTarget?.zone === zone && dropBarTarget.index === undefined;
            return (
              <div
                key={zone}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setDropBarTarget({ zone });
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropBarTarget((prev) => (prev?.zone === zone ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId =
                    (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
                    dragBarState?.id;
                  setDropBarTarget(null);
                  setDragBarState(null);
                  if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
                    applyBottomBarMove(droppedId, zone);
                  }
                }}
                className={`p-3 rounded-xl border transition-all space-y-2.5 min-h-[120px] ${
                  isZoneOver
                    ? 'bg-amber-400/10 border-amber-400 ring-2 ring-amber-400/30'
                    : 'bg-[#121722] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {zone === 'left' ? 'Unten links' : 'Unten rechts'}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {zoneItems.length} {zoneItems.length === 1 ? 'Icon' : 'Icons'}
                  </span>
                </div>

                {zoneItems.length === 0 ? (
                  <div className="py-5 px-3 rounded-lg border border-dashed border-slate-700/90 text-center text-[11px] text-slate-400">
                    Icons hierher ziehen, um sie {zone === 'left' ? 'unten links' : 'unten rechts'} anzuzeigen.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {zoneItems.map((id, idx) => {
                      const meta = PLAYER_BOTTOM_BAR_META[id];
                      const Icon = meta.icon;
                      const isDragged = dragBarState?.id === id;
                      const isTargetSlot =
                        dropBarTarget?.zone === zone && dropBarTarget.index === idx;
                      return (
                        <div
                          key={`${zone}-${id}`}
                          draggable={!saving}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', id);
                            setDragBarState({ id, source: zone });
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'move';
                            setDropBarTarget({ zone, index: idx });
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const droppedId =
                              (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
                              dragBarState?.id;
                            setDropBarTarget(null);
                            setDragBarState(null);
                            if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
                              applyBottomBarMove(droppedId, zone, idx);
                            }
                          }}
                          onDragEnd={() => {
                            setDragBarState(null);
                            setDropBarTarget(null);
                          }}
                          className={`px-2.5 py-2 rounded-xl bg-[#0B0E14] border flex items-center gap-2 transition-all cursor-grab active:cursor-grabbing ${
                            isTargetSlot
                              ? 'border-amber-400 ring-2 ring-amber-400/40'
                              : isDragged
                                ? 'border-amber-400/50 opacity-50'
                                : 'border-slate-700 hover:border-slate-600'
                          }`}
                        >
                          <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <Icon className={`w-3.5 h-3.5 ${meta.iconColorClass} shrink-0`} />
                          <span className="text-xs font-medium text-white whitespace-nowrap">
                            {meta.shortLabel}
                          </span>
                          <div className="flex items-center gap-0.5 ml-1">
                            <button
                              type="button"
                              disabled={saving || idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStepBottomBarItem(zone, idx, -1);
                              }}
                              aria-label={`${meta.shortLabel} nach links verschieben`}
                              title="Nach links"
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={saving || idx === zoneItems.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStepBottomBarItem(zone, idx, 1);
                              }}
                              aria-label={`${meta.shortLabel} nach rechts verschieben`}
                              title="Nach rechts"
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={(e) => {
                                e.stopPropagation();
                                applyBottomBarMove(id, 'pool');
                              }}
                              aria-label={`${meta.shortLabel} aus der unteren Leiste entfernen`}
                              title="Aus Leiste entfernen"
                              className="p-1 rounded hover:bg-rose-950/70 text-slate-400 hover:text-rose-300"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Verfügbare Icons zum Hineinziehen */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropBarTarget({ zone: 'pool' });
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropBarTarget((prev) => (prev?.zone === 'pool' ? null : prev));
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            const droppedId =
              (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
              dragBarState?.id;
            setDropBarTarget(null);
            setDragBarState(null);
            if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
              applyBottomBarMove(droppedId, 'pool');
            }
          }}
          className={`p-3 rounded-xl border transition-all space-y-2.5 ${
            dropBarTarget?.zone === 'pool'
              ? 'bg-amber-400/10 border-amber-400'
              : 'bg-[#121722] border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Verfügbare Icons ({availableBottomBarItems.length})
            </span>
            <span className="text-[11px] text-slate-400">
              In „Unten links“ oder „Unten rechts“ ziehen – oder zum Entfernen hier ablegen
            </span>
          </div>

          {availableBottomBarItems.length === 0 ? (
            <p className="text-[11px] text-slate-400 py-2">
              Alle verfügbaren Player-Icons sind bereits in der unteren Leiste platziert.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {availableBottomBarItems.map((id) => {
                const meta = PLAYER_BOTTOM_BAR_META[id];
                const Icon = meta.icon;
                const isDragged = dragBarState?.id === id;
                return (
                  <div
                    key={`pool-${id}`}
                    draggable={!saving}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                      setDragBarState({ id, source: 'pool' });
                    }}
                    onDragEnd={() => {
                      setDragBarState(null);
                      setDropBarTarget(null);
                    }}
                    className={`p-2.5 rounded-xl bg-[#0B0E14] border flex items-center justify-between gap-2 transition-all cursor-grab active:cursor-grabbing ${
                      isDragged
                        ? 'border-amber-400/50 opacity-50'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <Icon className={`w-4 h-4 ${meta.iconColorClass} shrink-0`} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {meta.shortLabel}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {meta.availabilityHint || meta.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => applyBottomBarMove(id, 'left')}
                        title={`${meta.shortLabel} nach Unten links`}
                        className="px-2 py-1 rounded-lg bg-[#121722] hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[10px] font-semibold text-slate-200 transition-colors"
                      >
                        + Links
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => applyBottomBarMove(id, 'right')}
                        title={`${meta.shortLabel} nach Unten rechts`}
                        className="px-2 py-1 rounded-lg bg-[#121722] hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[10px] font-semibold text-slate-200 transition-colors"
                      >
                        + Rechts
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. Zeile oben im internen Player per Drag & Drop anpassen */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <LayoutPanelTop className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                2. Zeile oben im Player per Drag &amp; Drop anpassen
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                Ergänze die zweite Zeile rechts unterhalb von Cast / Uhrzeit / X mit eigenen
                Schnellzugriff-Icons (neben der Qualitätsanzeige) und ordne sie frei an.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleResetTopRow2Defaults}
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Standard</span>
          </button>
        </div>

        {/* Darstellung der 2. Zeile oben */}
        <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-white">Anzeigeart der 2. Zeile oben</p>
            <p className="text-[11px] text-slate-400">
              Wähle, ob in der zweiten Reihe oben nur kompakte Icons oder Icons mit Text erscheinen.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5">
            {(
              [
                { id: 'icons_only', label: 'Nur Icons' },
                { id: 'icons_and_labels', label: 'Icons mit Beschriftung' },
              ] as Array<{ id: PlayerBottomBarDisplayMode; label: string }>
            ).map((opt) => {
              const active = topRow2DisplayMode === opt.id;
              return (
                <button
                  key={`top-row2-mode-${opt.id}`}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSettings(
                      { playerTopRow2DisplayMode: opt.id },
                      opt.id === 'icons_only'
                        ? '2. Zeile oben zeigt jetzt nur kompakte Icons.'
                        : '2. Zeile oben zeigt jetzt Icons mit Beschriftung.'
                    )
                  }
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live-Vorschau 1. & 2. Zeile oben rechts */}
        <div className="p-3 rounded-xl bg-[#07090E] border border-slate-800/90 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-slate-400">
            <span>Vorschau oben rechts</span>
            <span>
              {topRow2Items.length} {topRow2Items.length === 1 ? 'Icon' : 'Icons'} ·{' '}
              {topRow2DisplayMode === 'icons_only' ? 'Nur Icons' : 'Mit Beschriftung'}
            </span>
          </div>
          <div className="flex flex-col items-end gap-2">
            {/* Reihe 1 Vorschau */}
            <div className="flex items-center justify-end gap-1.5 opacity-80">
              <span className="p-1.5 rounded-lg bg-black/75 border border-slate-700 text-slate-200 inline-flex items-center">
                <Cast className="w-3.5 h-3.5" />
              </span>
              <span className="px-2 py-1 rounded-lg bg-black/75 border border-slate-700 font-mono text-[10px] text-slate-200 tabular-nums">
                21:15 <span className="text-amber-300">→ 21:52</span>
              </span>
              <span className="p-1.5 rounded-lg bg-black/75 border border-slate-700 text-slate-200 inline-flex items-center">
                <X className="w-3.5 h-3.5" />
              </span>
            </div>
            {/* Reihe 2 Vorschau */}
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {topRow2Items.map((id) => {
                const meta = PLAYER_BOTTOM_BAR_META[id];
                const Icon = meta.icon;
                return (
                  <span
                    key={`preview-top2-${id}`}
                    title={meta.shortLabel}
                    className={`inline-flex items-center gap-1.5 rounded-lg bg-black/80 border border-slate-700 text-[11px] text-slate-100 ${
                      topRow2DisplayMode === 'icons_only' ? 'p-2' : 'px-2.5 py-1.5'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${meta.iconColorClass}`} />
                    {topRow2DisplayMode !== 'icons_only' && <span>{meta.shortLabel}</span>}
                  </span>
                );
              })}
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/80 border border-slate-600 font-mono text-[11px] font-semibold text-white tabular-nums">
                <span>720p</span>
                <span className="text-amber-300">→ 1080p</span>
              </span>
            </div>
          </div>
        </div>

        {/* Drag-and-Drop-Zielbereich: 2. Zeile oben */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropTopRow2Target({ zone: 'row2' });
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTopRow2Target((prev) => (prev?.zone === 'row2' ? null : prev));
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            const droppedId =
              (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
              dragTopRow2State?.id;
            setDropTopRow2Target(null);
            setDragTopRow2State(null);
            if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
              applyTopRow2Move(droppedId, 'row2');
            }
          }}
          className={`p-3 rounded-xl border transition-all space-y-2.5 min-h-[110px] ${
            dropTopRow2Target?.zone === 'row2' && dropTopRow2Target.index === undefined
              ? 'bg-amber-400/10 border-amber-400 ring-2 ring-amber-400/30'
              : 'bg-[#121722] border-slate-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              2. Zeile oben (links neben Qualitätsanzeige)
            </span>
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {topRow2Items.length} {topRow2Items.length === 1 ? 'Icon' : 'Icons'}
            </span>
          </div>

          {topRow2Items.length === 0 ? (
            <div className="py-5 px-3 rounded-lg border border-dashed border-slate-700/90 text-center text-[11px] text-slate-400">
              Icons unten auswählen oder hierher ziehen, um sie in der 2. Zeile oben neben der
              Qualitätsanzeige einzublenden.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {topRow2Items.map((id, idx) => {
                const meta = PLAYER_BOTTOM_BAR_META[id];
                const Icon = meta.icon;
                const isDragged = dragTopRow2State?.id === id;
                const isTargetSlot =
                  dropTopRow2Target?.zone === 'row2' && dropTopRow2Target.index === idx;
                return (
                  <div
                    key={`top2-${id}`}
                    draggable={!saving}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                      setDragTopRow2State({ id, source: 'row2' });
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'move';
                      setDropTopRow2Target({ zone: 'row2', index: idx });
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const droppedId =
                        (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
                        dragTopRow2State?.id;
                      setDropTopRow2Target(null);
                      setDragTopRow2State(null);
                      if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
                        applyTopRow2Move(droppedId, 'row2', idx);
                      }
                    }}
                    onDragEnd={() => {
                      setDragTopRow2State(null);
                      setDropTopRow2Target(null);
                    }}
                    className={`px-2.5 py-2 rounded-xl bg-[#0B0E14] border flex items-center gap-2 transition-all cursor-grab active:cursor-grabbing ${
                      isTargetSlot
                        ? 'border-amber-400 ring-2 ring-amber-400/40'
                        : isDragged
                          ? 'border-amber-400/50 opacity-50'
                          : 'border-slate-700 hover:border-slate-600'
                    }`}
                  >
                    <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <Icon className={`w-3.5 h-3.5 ${meta.iconColorClass} shrink-0`} />
                    <span className="text-xs font-medium text-white whitespace-nowrap">
                      {meta.shortLabel}
                    </span>
                    <div className="flex items-center gap-0.5 ml-1">
                      <button
                        type="button"
                        disabled={saving || idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStepTopRow2Item(idx, -1);
                        }}
                        aria-label={`${meta.shortLabel} nach links verschieben`}
                        title="Nach links"
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={saving || idx === topRow2Items.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStepTopRow2Item(idx, 1);
                        }}
                        aria-label={`${meta.shortLabel} nach rechts verschieben`}
                        title="Nach rechts"
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={(e) => {
                          e.stopPropagation();
                          applyTopRow2Move(id, 'pool');
                        }}
                        aria-label={`${meta.shortLabel} aus der 2. Zeile oben entfernen`}
                        title="Aus 2. Zeile oben entfernen"
                        className="p-1 rounded hover:bg-rose-950/70 text-slate-400 hover:text-rose-300"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Verfügbare Icons für die 2. Zeile oben */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropTopRow2Target({ zone: 'pool' });
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTopRow2Target((prev) => (prev?.zone === 'pool' ? null : prev));
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            const droppedId =
              (e.dataTransfer.getData('text/plain') as PlayerBottomBarItemId) ||
              dragTopRow2State?.id;
            setDropTopRow2Target(null);
            setDragTopRow2State(null);
            if (droppedId && PLAYER_BOTTOM_BAR_META[droppedId]) {
              applyTopRow2Move(droppedId, 'pool');
            }
          }}
          className={`p-3 rounded-xl border transition-all space-y-2.5 ${
            dropTopRow2Target?.zone === 'pool'
              ? 'bg-amber-400/10 border-amber-400'
              : 'bg-[#121722] border-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Verfügbare Icons für 2. Zeile oben ({availableTopRow2Items.length})
            </span>
            <span className="text-[11px] text-slate-400">
              Nach oben ziehen oder direkt über „+ Oben“ hinzufügen
            </span>
          </div>

          {availableTopRow2Items.length === 0 ? (
            <p className="text-[11px] text-slate-400 py-2">
              Alle verfügbaren Player-Icons sind bereits in der 2. Zeile oben platziert.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {availableTopRow2Items.map((id) => {
                const meta = PLAYER_BOTTOM_BAR_META[id];
                const Icon = meta.icon;
                const isDragged = dragTopRow2State?.id === id;
                return (
                  <div
                    key={`top2-pool-${id}`}
                    draggable={!saving}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                      setDragTopRow2State({ id, source: 'pool' });
                    }}
                    onDragEnd={() => {
                      setDragTopRow2State(null);
                      setDropTopRow2Target(null);
                    }}
                    className={`p-2.5 rounded-xl bg-[#0B0E14] border flex items-center justify-between gap-2 transition-all cursor-grab active:cursor-grabbing ${
                      isDragged
                        ? 'border-amber-400/50 opacity-50'
                        : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <Icon className={`w-4 h-4 ${meta.iconColorClass} shrink-0`} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {meta.shortLabel}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {meta.availabilityHint || meta.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => applyTopRow2Move(id, 'row2')}
                      title={`${meta.shortLabel} in 2. Zeile oben hinzufügen`}
                      className="px-2 py-1 rounded-lg bg-[#121722] hover:bg-amber-400 hover:text-slate-950 border border-slate-700 text-[10px] font-semibold text-slate-200 transition-colors shrink-0"
                    >
                      + Oben
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Anzeigedauer der Bedienelemente */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                Anzeigedauer der Bedienelemente
              </h4>
              <p className="text-[11px] text-slate-400">
                Zeitspanne, bis sich Steuerung, Uhrzeit &amp; Endzeit im Enten Player bei
                laufender Wiedergabe automatisch ausblenden.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-700 font-mono text-xs font-semibold text-amber-400 tabular-nums shrink-0">
            {currentControlsTimeoutSec === 0
              ? 'Immer sichtbar'
              : `${currentControlsTimeoutSec} Sek.`}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {ENTEN_PLAYER_CONTROLS_TIMEOUT_PRESETS.map((preset) => {
            const active = currentControlsTimeoutSec === preset.seconds;
            return (
              <button
                key={preset.seconds}
                type="button"
                disabled={saving}
                onClick={() =>
                  onUpdateSettings(
                    { playerControlsTimeoutSec: preset.seconds },
                    preset.seconds === 0
                      ? 'Bedienelemente im Enten Player bleiben jetzt dauerhaft sichtbar.'
                      : `Anzeigedauer der Bedienelemente auf ${preset.seconds} Sekunden gesetzt.`
                  )
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                    : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sprungweite beim Vorspulen und Zurückspulen */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                Sprungweite beim Vorspulen &amp; Zurückspulen
              </h4>
              <p className="text-[11px] text-slate-400">
                Bestimmt den Zeitsprung für die Player-Buttons und die Pfeiltasten (Links /
                Rechts).
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-medium text-slate-300">
            Schnellauswahl (für Vorspulen &amp; Zurückspulen gleichzeitig)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ENTEN_PLAYER_SEEK_STEP_PRESETS.map((step) => {
              const active =
                currentSeekBackwardSec === step.seconds &&
                currentSeekForwardSec === step.seconds;
              return (
                <button
                  key={step.seconds}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSettings(
                      {
                        playerSeekBackwardSec: step.seconds,
                        playerSeekForwardSec: step.seconds,
                      },
                      `Sprungweite für Vor- und Zurückspulen auf ${step.label} gesetzt.`
                    )
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  {step.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-2">
            <label
              htmlFor={compact ? 'player-modal-seek-back' : 'enten-player-seek-back'}
              className="flex items-center justify-between gap-2 text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-1.5">
                <SkipBack className="w-3.5 h-3.5 text-amber-400" />
                <span>Zurückspulen-Sprung</span>
              </span>
              <span className="font-mono text-amber-400 tabular-nums">
                -{formatPlayerSeekDurationLabel(currentSeekBackwardSec)}
              </span>
            </label>
            <select
              id={compact ? 'player-modal-seek-back' : 'enten-player-seek-back'}
              disabled={saving}
              value={currentSeekBackwardSec}
              onChange={(e) => {
                const nextSec = Number(e.target.value);
                onUpdateSettings(
                  { playerSeekBackwardSec: nextSec },
                  `Zurückspulen-Sprung auf ${formatPlayerSeekDurationLabel(nextSec)} gesetzt.`
                );
              }}
              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {ENTEN_PLAYER_SEEK_STEP_PRESETS.map((step) => (
                <option key={step.seconds} value={step.seconds}>
                  -{step.label}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-2">
            <label
              htmlFor={compact ? 'player-modal-seek-forward' : 'enten-player-seek-forward'}
              className="flex items-center justify-between gap-2 text-xs font-semibold text-white"
            >
              <span className="flex items-center gap-1.5">
                <SkipForward className="w-3.5 h-3.5 text-amber-400" />
                <span>Vorspulen-Sprung</span>
              </span>
              <span className="font-mono text-amber-400 tabular-nums">
                +{formatPlayerSeekDurationLabel(currentSeekForwardSec)}
              </span>
            </label>
            <select
              id={compact ? 'player-modal-seek-forward' : 'enten-player-seek-forward'}
              disabled={saving}
              value={currentSeekForwardSec}
              onChange={(e) => {
                const nextSec = Number(e.target.value);
                onUpdateSettings(
                  { playerSeekForwardSec: nextSec },
                  `Vorspulen-Sprung auf ${formatPlayerSeekDurationLabel(nextSec)} gesetzt.`
                );
              }}
              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {ENTEN_PLAYER_SEEK_STEP_PRESETS.map((step) => (
                <option key={step.seconds} value={step.seconds}>
                  +{step.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Musik-Crossfade & Serien-Binge-Komfort */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AudioLines className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Musik-Überblendung (Crossfade)
                </h4>
                <p className="text-[11px] text-slate-400">
                  Sanftes Ein- und Ausblenden beim Übergang zwischen zwei Musik-Titeln.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums">
              {currentCrossfadeSec === 0 ? 'Aus' : `${currentCrossfadeSec} Sek.`}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {[0, 2, 4, 6, 8].map((sec) => {
              const active = currentCrossfadeSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSettings(
                      { playerCrossfadeSec: sec },
                      sec === 0
                        ? 'Musik-Crossfade deaktiviert.'
                        : `Musik-Crossfade auf ${sec} Sekunden gesetzt.`
                    )
                  }
                  className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${
                    active
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-200'
                  }`}
                >
                  {sec === 0 ? 'Aus' : `${sec}s`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Endlos-Mix nach Album/Playlist-Ende
                </h4>
                <p className="text-[11px] text-slate-400">
                  Schiebt nach Ende eines Musik-Albums oder einer Playlist automatisch passende Songs nach Genre &amp; Jahrzehnt nach.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={endlessMixEnabled}
              disabled={saving}
              onClick={() =>
                onUpdateSettings(
                  { playerEndlessMixEnabled: !endlessMixEnabled },
                  !endlessMixEnabled
                    ? 'Endlos-Mix nach Genre & Jahrzehnt aktiviert.'
                    : 'Endlos-Mix deaktiviert.'
                )
              }
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                endlessMixEnabled
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              {endlessMixEnabled ? 'Ein' : 'Aus'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <AudioLines className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Lautstärke-Normalisierung (ReplayGain)
                </h4>
                <p className="text-[11px] text-slate-400">
                  Gleicht Lautstärke-Sprünge zwischen älteren leisen und modernen lauten Tracks automatisch an.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={replayGainEnabled}
              disabled={saving}
              onClick={() =>
                onUpdateSettings(
                  { playerReplayGainEnabled: !replayGainEnabled },
                  !replayGainEnabled
                    ? 'ReplayGain Lautstärke-Normalisierung aktiviert.'
                    : 'ReplayGain Lautstärke-Normalisierung deaktiviert.'
                )
              }
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                replayGainEnabled
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              {replayGainEnabled ? 'Ein' : 'Aus'}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Play className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Intro-Sprung bei Serien (Taste I)
                </h4>
                <p className="text-[11px] text-slate-400">
                  Zeigt am Serienanfang automatisch den Button „Intro überspringen“ an.
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showSkipIntroEnabled}
              disabled={saving}
              onClick={() =>
                onUpdateSettings(
                  { playerShowSkipIntro: !showSkipIntroEnabled },
                  !showSkipIntroEnabled
                    ? 'Intro-Sprung bei Serien aktiviert.'
                    : 'Intro-Sprung ausgeblendet.'
                )
              }
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                showSkipIntroEnabled
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
            >
              {showSkipIntroEnabled ? 'Ein' : 'Aus'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-white block">
                „Nächste Folge“-Vorschau am Abspann
              </span>
              <span className="text-[11px] text-slate-400">
                Wann die Vorschaukarte vor Folgenende erscheint.
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {[0, 5, 10, 15].map((sec) => {
                const active = currentAutoNextCountdownSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdateSettings(
                        { playerAutoNextCountdownSec: sec },
                        sec === 0
                          ? 'Vorschaukarte für nächste Folge deaktiviert.'
                          : `Nächste-Folge-Countdown auf ${sec} Sekunden gesetzt.`
                      )
                    }
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${
                      active
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-200'
                    }`}
                  >
                    {sec === 0 ? 'Aus' : `${sec}s`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Stimmen-Boost / Nachtmodus & Untertitel-Styling fürs Wohnzimmer */}
      <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  Stimmen-Boost &amp; Nachtmodus
                </h4>
                <p className="text-[11px] text-slate-400">
                  Hebt leise Dialoge an und dämpft laute Explosionen oder Bässe bei Nacht.
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-amber-300">
              {NIGHT_MODE_PRESETS.find((n) => n.id === currentNightMode)?.shortLabel ?? 'Aus'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {NIGHT_MODE_PRESETS.map((preset) => {
              const active = currentNightMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onUpdateSettings(
                      { playerNightMode: preset.id },
                      `Klang-Dynamik auf „${preset.label}“ gesetzt.`
                    )
                  }
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-amber-400/15 border-amber-400 text-white'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  <p className="text-xs font-semibold">{preset.label}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center gap-2">
            <Subtitles className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <h4 className="text-xs sm:text-sm font-semibold text-white">
                Untertitel-Styling (Wohnzimmer &amp; TV)
              </h4>
              <p className="text-[11px] text-slate-400">
                Schriftgröße, Hintergrund-Abdunklung und Textfarbe für optimale Lesbarkeit.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-300 block">Schriftgröße</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'small', label: 'Klein' },
                    { id: 'medium', label: 'Normal' },
                    { id: 'large', label: 'Groß' },
                    { id: 'xlarge', label: 'TV-XL' },
                  ] as Array<{ id: PlayerSubtitleSize; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdateSettings(
                        { playerSubtitleSize: opt.id },
                        `Untertitel-Größe auf „${opt.label}“ gesetzt.`
                      )
                    }
                    className={`min-h-[34px] px-2 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      currentSubtitleSize === opt.id
                        ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                        : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-300 block">
                Hintergrund-Abdunklung
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'Ohne' },
                    { id: 'soft', label: 'Dezent' },
                    { id: 'dark', label: 'Stark' },
                    { id: 'box', label: 'Kino-Box' },
                  ] as Array<{ id: PlayerSubtitleBg; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdateSettings(
                        { playerSubtitleBg: opt.id },
                        `Untertitel-Hintergrund auf „${opt.label}“ gesetzt.`
                      )
                    }
                    className={`min-h-[34px] px-2 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      currentSubtitleBg === opt.id
                        ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                        : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-300 block">Textfarbe</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'white', label: 'Weiß' },
                    { id: 'amber', label: 'Amber' },
                    { id: 'cyan', label: 'Eisblau' },
                  ] as Array<{ id: PlayerSubtitleColor; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      onUpdateSettings(
                        { playerSubtitleColor: opt.id },
                        `Untertitel-Farbe auf „${opt.label}“ gesetzt.`
                      )
                    }
                    className={`min-h-[34px] px-2 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      currentSubtitleColor === opt.id
                        ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                        : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border border-slate-800 flex items-center justify-center">
            <span
              className={`inline-block rounded-md px-3 py-1 text-center font-medium transition-all ${
                currentSubtitleSize === 'small'
                  ? 'text-xs'
                  : currentSubtitleSize === 'large'
                    ? 'text-base sm:text-lg'
                    : currentSubtitleSize === 'xlarge'
                      ? 'text-lg sm:text-xl'
                      : 'text-sm'
              } ${
                currentSubtitleBg === 'none'
                  ? 'bg-transparent [text-shadow:0_2px_4px_rgba(0,0,0,0.95)]'
                  : currentSubtitleBg === 'soft'
                    ? 'bg-black/50'
                    : currentSubtitleBg === 'box'
                      ? 'bg-black/95 border border-white/20 px-4 py-1.5 shadow-lg'
                      : 'bg-black/80'
              } ${
                currentSubtitleColor === 'amber'
                  ? 'text-amber-300'
                  : currentSubtitleColor === 'cyan'
                    ? 'text-cyan-200'
                    : 'text-white'
              }`}
            >
              Beispiel-Untertitel fürs Wohnzimmer
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
};
