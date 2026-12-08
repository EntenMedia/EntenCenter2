import { PlayerEqualizerPresetId, PlayerNightMode } from '../types/marcente';

export interface NightModePresetDefinition {
  id: PlayerNightMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const NIGHT_MODE_PRESETS: NightModePresetDefinition[] = [
  {
    id: 'off',
    label: 'Aus (Originaldynamik)',
    shortLabel: 'Aus',
    description: 'Unveränderte Kino- und Musikdynamik ohne Kompression.',
  },
  {
    id: 'voice',
    label: 'Stimmen-Boost',
    shortLabel: 'Stimmen',
    description: 'Hebt Dialoge & Sprachpräsenz leicht an und glättet Lautstärkesprünge.',
  },
  {
    id: 'night',
    label: 'Nachtmodus',
    shortLabel: 'Nacht',
    description: 'Leise Gespräche werden deutlich hörbar, laute Effekte & Bass sanft gedämpft.',
  },
];

export function normalizePlayerNightMode(raw?: unknown): PlayerNightMode {
  if (raw === 'voice' || raw === 'night' || raw === 'off') return raw;
  return 'off';
}

export interface EqualizerBandDefinition {
  index: number;
  frequencyHz: number;
  label: string;
  shortLabel: string;
  filterType: BiquadFilterType;
  q: number;
}

export interface EqualizerPresetDefinition {
  id: PlayerEqualizerPresetId;
  label: string;
  description: string;
  gains: number[];
}

export const EQUALIZER_MIN_GAIN_DB = -12;
export const EQUALIZER_MAX_GAIN_DB = 12;

export const EQUALIZER_BANDS: EqualizerBandDefinition[] = [
  { index: 0, frequencyHz: 60, label: '60 Hz', shortLabel: '60', filterType: 'lowshelf', q: 0.8 },
  { index: 1, frequencyHz: 150, label: '150 Hz', shortLabel: '150', filterType: 'peaking', q: 1.05 },
  { index: 2, frequencyHz: 400, label: '400 Hz', shortLabel: '400', filterType: 'peaking', q: 1.05 },
  { index: 3, frequencyHz: 1000, label: '1 kHz', shortLabel: '1k', filterType: 'peaking', q: 1.05 },
  { index: 4, frequencyHz: 2500, label: '2,5 kHz', shortLabel: '2.5k', filterType: 'peaking', q: 1.05 },
  { index: 5, frequencyHz: 6000, label: '6 kHz', shortLabel: '6k', filterType: 'peaking', q: 1.05 },
  { index: 6, frequencyHz: 14000, label: '14 kHz', shortLabel: '14k', filterType: 'highshelf', q: 0.8 },
];

export const EQUALIZER_FLAT_BANDS: number[] = [0, 0, 0, 0, 0, 0, 0];

export const EQUALIZER_PRESETS: EqualizerPresetDefinition[] = [
  {
    id: 'off',
    label: 'Aus (Linear)',
    description: 'Unverfälschter Originalklang ohne Anhebung',
    gains: [0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'music',
    label: 'Musik',
    description: 'Warm & ausgewogen für Alben und Playlists',
    gains: [3, 2, 1, 0, 2, 3, 2],
  },
  {
    id: 'pop',
    label: 'Pop',
    description: 'Klare Stimmen & brillante Höhen',
    gains: [-1, 2, 4, 3, 2, 1, -1],
  },
  {
    id: 'rock',
    label: 'Rock',
    description: 'Druckvoller Bass & präsente Gitarren',
    gains: [5, 3, -1, -2, 2, 4, 5],
  },
  {
    id: 'jazz',
    label: 'Jazz',
    description: 'Samtige Tiefen & definierte Bläser',
    gains: [3, 2, -1, 2, 3, 3, 2],
  },
  {
    id: 'techno',
    label: 'Techno',
    description: 'Tiefer Subbass & scharfe Beats',
    gains: [6, 5, 1, -2, 2, 4, 5],
  },
  {
    id: 'classic',
    label: 'Klassik',
    description: 'Feine Dynamik & breite Bühne',
    gains: [4, 2, -1, 0, 2, 4, 4],
  },
  {
    id: 'hiphop',
    label: 'Hip-Hop',
    description: 'Satter Kick-Bass & klare Rap-Vocals',
    gains: [6, 5, 2, -1, 1, 3, 2],
  },
  {
    id: 'cinema',
    label: 'Kino & Sprache',
    description: 'Verständliche Dialoge & kinoreifer Tiefgang',
    gains: [3, 1, 0, 3, 4, 2, 1],
  },
  {
    id: 'bass_boost',
    label: 'Bass-Boost',
    description: 'Kräftiges Tiefton-Fundament',
    gains: [7, 5, 2, 0, 0, 0, 0],
  },
  {
    id: 'vocal',
    label: 'Sprache',
    description: 'Fokus auf Dialoge, Podcasts & Hörbücher',
    gains: [-3, -2, 1, 5, 5, 2, -1],
  },
  {
    id: 'custom',
    label: 'Manuell',
    description: 'Alle 7 Frequenzbänder selbst einstellen',
    gains: [0, 0, 0, 0, 0, 0, 0],
  },
];

const VALID_PRESET_IDS = new Set<PlayerEqualizerPresetId>(
  EQUALIZER_PRESETS.map((preset) => preset.id)
);

export function normalizeEqualizerPresetId(raw?: unknown): PlayerEqualizerPresetId {
  if (typeof raw === 'string' && VALID_PRESET_IDS.has(raw as PlayerEqualizerPresetId)) {
    return raw as PlayerEqualizerPresetId;
  }
  return 'off';
}

export function clampEqualizerGainDb(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const clamped = Math.max(EQUALIZER_MIN_GAIN_DB, Math.min(EQUALIZER_MAX_GAIN_DB, numeric));
  return Math.round(clamped * 2) / 2;
}

export function normalizeEqualizerBands(raw?: unknown): number[] {
  const source = Array.isArray(raw) ? raw : [];
  return EQUALIZER_BANDS.map((_, idx) => clampEqualizerGainDb(source[idx] ?? 0));
}

export function resolveEqualizerGains(
  preset: PlayerEqualizerPresetId,
  customBands?: unknown
): number[] {
  if (preset === 'custom') {
    return normalizeEqualizerBands(customBands);
  }
  const found = EQUALIZER_PRESETS.find((entry) => entry.id === preset);
  return found ? [...found.gains] : [...EQUALIZER_FLAT_BANDS];
}

export function getEqualizerPresetMeta(
  preset: PlayerEqualizerPresetId
): EqualizerPresetDefinition {
  return (
    EQUALIZER_PRESETS.find((entry) => entry.id === preset) ??
    EQUALIZER_PRESETS[0]
  );
}

export function formatEqualizerDb(gainDb: number): string {
  const safe = clampEqualizerGainDb(gainDb);
  const formatted = Number.isInteger(safe) ? String(safe) : safe.toFixed(1).replace('.', ',');
  return safe > 0 ? `+${formatted} dB` : `${formatted} dB`;
}

export type MediaAudioFilterSupport =
  | 'no_stream'
  | 'direct'
  | 'cors_anonymous'
  | 'external_cors'
  | 'external_blocked';

function isLocalOrLanHostName(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return false;
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local') ||
    clean.endsWith('.fritz.box') ||
    clean.endsWith('.lan') ||
    clean.endsWith('.home')
  ) {
    return true;
  }
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(clean) || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) {
    return true;
  }
  const match172 = /^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(clean);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return true;
  }
  return false;
}

export function classifyMediaAudioFilterSupport(
  url?: string,
  nasBaseUrl?: string
): MediaAudioFilterSupport {
  if (!url) return 'no_stream';
  const trimmed = url.trim();
  if (!trimmed) return 'no_stream';
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return 'direct';
  }
  try {
    const parsed = new URL(trimmed, window.location.href);
    if (parsed.origin === window.location.origin) {
      return 'direct';
    }
    if (nasBaseUrl) {
      try {
        const parsedNas = new URL(nasBaseUrl.trim());
        if (parsed.origin === parsedNas.origin) {
          return 'cors_anonymous';
        }
      } catch {
        // Ignorieren
      }
    }
    if (
      isLocalOrLanHostName(parsed.hostname) ||
      parsed.pathname.startsWith('/api/nas/') ||
      parsed.pathname.startsWith('/uploads/')
    ) {
      return 'cors_anonymous';
    }
    return 'external_blocked';
  } catch {
    return 'external_blocked';
  }
}

const externalCorsProbeCache = new Map<string, boolean>();

export async function probeExternalStreamCorsSupport(url?: string): Promise<boolean> {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (externalCorsProbeCache.has(trimmed)) {
    return externalCorsProbeCache.get(trimmed) === true;
  }
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller !== null
        ? window.setTimeout(() => controller.abort(), 2500)
        : null;
    try {
      await fetch(trimmed, {
        method: 'HEAD',
        mode: 'cors',
        credentials: 'omit',
        signal: controller?.signal,
      });
      externalCorsProbeCache.set(trimmed, true);
      return true;
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
  } catch {
    externalCorsProbeCache.set(trimmed, false);
    return false;
  }
}

export function isSameOriginOrLocalMediaUrl(
  url?: string,
  nasBaseUrl?: string
): boolean {
  const support = classifyMediaAudioFilterSupport(url, nasBaseUrl);
  return support === 'direct' || support === 'cors_anonymous' || support === 'external_cors';
}

function canConnectWebAudioForElement(
  el: HTMLMediaElement,
  mediaUrl?: string,
  nasBaseUrl?: string
): boolean {
  const support = classifyMediaAudioFilterSupport(mediaUrl, nasBaseUrl);
  if (support === 'direct') return true;
  if (support === 'cors_anonymous') {
    return Boolean(el.crossOrigin);
  }
  if (support === 'external_blocked' && mediaUrl) {
    return externalCorsProbeCache.get(mediaUrl.trim()) === true && Boolean(el.crossOrigin);
  }
  return false;
}

export type ReplayGainSourceKind = 'off' | 'tag' | 'cached' | 'measured' | 'analyzing';

export interface ReplayGainConfig {
  enabled: boolean;
  mediaKey?: string;
  tagGainDb?: number | null;
}

export interface ReplayGainStatusSnapshot {
  enabled: boolean;
  active: boolean;
  appliedDb: number;
  source: ReplayGainSourceKind;
  measuredRmsDbfs: number | null;
}

export interface MediaAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  replayGainNode: GainNode;
  filters: BiquadFilterNode[];
  nightBassTrimFilter: BiquadFilterNode;
  voiceFilter: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  analyser: AnalyserNode;
  dataArray: Uint8Array<ArrayBuffer>;
  floatTimeArray: Float32Array<ArrayBuffer>;
  activeGains: number[];
  activeNightMode: PlayerNightMode;
  activeReplayGainDb: number;
  replayGainSource: ReplayGainSourceKind;
  measuredRmsDbfs: number | null;
  lastSampleKey: string | null;
  rmsAccumSquares: number;
  rmsSampleFrames: number;
  meterTimerId: number | null;
}

const REPLAYGAIN_TARGET_RMS_DBFS = -16.5;
const REPLAYGAIN_MIN_GAIN_DB = -10;
const REPLAYGAIN_MAX_GAIN_DB = 8.5;
const REPLAYGAIN_STORAGE_KEY = 'entencenter_replaygain_rms_cache_v1';

const mediaAudioGraphRegistry = new WeakMap<HTMLMediaElement, MediaAudioGraph>();
const pendingGraphCreationRegistry = new WeakMap<HTMLMediaElement, Promise<MediaAudioGraph | null>>();
const desiredGainsRegistry = new WeakMap<HTMLMediaElement, number[]>();
const desiredNightModeRegistry = new WeakMap<HTMLMediaElement, PlayerNightMode>();
const desiredReplayGainRegistry = new WeakMap<HTMLMediaElement, ReplayGainConfig>();
const replayGainCacheMemory = new Map<string, number>();
let replayGainCacheHydrated = false;
let sharedAudioContext: AudioContext | null = null;
let lastGlobalDesiredGains: number[] = [...EQUALIZER_FLAT_BANDS];
let lastGlobalDesiredNightMode: PlayerNightMode = 'off';
let lastGlobalDesiredReplayGain: ReplayGainConfig = { enabled: true };

function hydrateReplayGainCache(): void {
  if (replayGainCacheHydrated || typeof window === 'undefined') return;
  replayGainCacheHydrated = true;
  try {
    const raw = window.localStorage.getItem(REPLAYGAIN_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= -45 && val <= 0) {
        replayGainCacheMemory.set(key, val);
      }
    }
  } catch {
    // Cache optional
  }
}

function persistMeasuredRmsDbfs(mediaKey: string, rmsDbfs: number): void {
  if (!mediaKey || !Number.isFinite(rmsDbfs)) return;
  hydrateReplayGainCache();
  replayGainCacheMemory.set(mediaKey, rmsDbfs);
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(replayGainCacheMemory.entries()).slice(-250);
    const out: Record<string, number> = {};
    for (const [k, v] of entries) {
      out[k] = Number(v.toFixed(2));
    }
    window.localStorage.setItem(REPLAYGAIN_STORAGE_KEY, JSON.stringify(out));
  } catch {
    // localStorage quota ignore
  }
}

export function clampReplayGainDb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(REPLAYGAIN_MIN_GAIN_DB, Math.min(REPLAYGAIN_MAX_GAIN_DB, Number(value.toFixed(2))));
}

export function dbToLinearGain(db: number): number {
  return Math.pow(10, db / 20);
}

function getWebAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOrCreateSharedAudioContext(): AudioContext | null {
  const AudioCtxCtor = getWebAudioContextCtor();
  if (!AudioCtxCtor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioCtxCtor();
  }
  return sharedAudioContext;
}

export function getExistingMediaAudioGraph(
  el: HTMLMediaElement | null | undefined
): MediaAudioGraph | undefined {
  if (!el) return undefined;
  return mediaAudioGraphRegistry.get(el);
}

export function setDesiredEqualizerGainsForElement(
  el: HTMLMediaElement | null | undefined,
  gainsDb: number[]
): void {
  const normalized = normalizeEqualizerBands(gainsDb);
  lastGlobalDesiredGains = normalized;
  if (el) {
    desiredGainsRegistry.set(el, normalized);
  }
}

export function setDesiredNightModeForElement(
  el: HTMLMediaElement | null | undefined,
  mode: PlayerNightMode
): void {
  const normalized = normalizePlayerNightMode(mode);
  lastGlobalDesiredNightMode = normalized;
  if (el) {
    desiredNightModeRegistry.set(el, normalized);
  }
}

export function setDesiredReplayGainForElement(
  el: HTMLMediaElement | null | undefined,
  config: ReplayGainConfig
): void {
  const normalized: ReplayGainConfig = {
    enabled: Boolean(config.enabled),
    mediaKey: config.mediaKey?.trim() || undefined,
    tagGainDb:
      typeof config.tagGainDb === 'number' && Number.isFinite(config.tagGainDb)
        ? clampReplayGainDb(config.tagGainDb)
        : null,
  };
  lastGlobalDesiredReplayGain = normalized;
  if (el) {
    desiredReplayGainRegistry.set(el, normalized);
  }
}

function applyGainsToGraphNodes(graph: MediaAudioGraph, gainsDb: number[]): void {
  const normalized = normalizeEqualizerBands(gainsDb);
  const now = graph.ctx.currentTime;
  graph.filters.forEach((filter, idx) => {
    const targetGain = normalized[idx] ?? 0;
    try {
      filter.gain.setTargetAtTime(targetGain, now, 0.025);
    } catch {
      filter.gain.value = targetGain;
    }
  });
  graph.activeGains = normalized;
}

function applyNightModeToGraphNodes(graph: MediaAudioGraph, mode: PlayerNightMode): void {
  const normalized = normalizePlayerNightMode(mode);
  const now = graph.ctx.currentTime;

  const bassTrimDb = normalized === 'night' ? -5.5 : normalized === 'voice' ? -1.5 : 0;
  const voiceBoostDb = normalized === 'night' ? 3.0 : normalized === 'voice' ? 4.0 : 0;
  const threshold = normalized === 'night' ? -32 : normalized === 'voice' ? -23 : 0;
  const knee = normalized === 'night' ? 24 : normalized === 'voice' ? 18 : 0;
  const ratio = normalized === 'night' ? 8 : normalized === 'voice' ? 3.5 : 1;
  const attack = normalized === 'night' ? 0.003 : 0.008;
  const release = normalized === 'night' ? 0.25 : 0.2;
  const gainVal = normalized === 'night' ? 1.55 : normalized === 'voice' ? 1.22 : 1.0;

  try {
    graph.nightBassTrimFilter.gain.setTargetAtTime(bassTrimDb, now, 0.04);
    graph.voiceFilter.gain.setTargetAtTime(voiceBoostDb, now, 0.04);
    graph.compressor.threshold.setTargetAtTime(threshold, now, 0.04);
    graph.compressor.knee.setTargetAtTime(knee, now, 0.04);
    graph.compressor.ratio.setTargetAtTime(ratio, now, 0.04);
    graph.compressor.attack.setTargetAtTime(attack, now, 0.04);
    graph.compressor.release.setTargetAtTime(release, now, 0.04);
    graph.makeupGain.gain.setTargetAtTime(gainVal, now, 0.04);
  } catch {
    graph.nightBassTrimFilter.gain.value = bassTrimDb;
    graph.voiceFilter.gain.value = voiceBoostDb;
    graph.compressor.threshold.value = threshold;
    graph.compressor.knee.value = knee;
    graph.compressor.ratio.value = ratio;
    graph.compressor.attack.value = attack;
    graph.compressor.release.value = release;
    graph.makeupGain.gain.value = gainVal;
  }
  graph.activeNightMode = normalized;
}

function setReplayGainLinearOnNode(graph: MediaAudioGraph, gainDb: number): void {
  const clamped = clampReplayGainDb(gainDb);
  const linear = dbToLinearGain(clamped);
  const now = graph.ctx.currentTime;
  try {
    graph.replayGainNode.gain.setTargetAtTime(linear, now, 0.08);
  } catch {
    graph.replayGainNode.gain.value = linear;
  }
  graph.activeReplayGainDb = clamped;
}

function stopReplayGainMeter(graph: MediaAudioGraph): void {
  if (graph.meterTimerId !== null && typeof window !== 'undefined') {
    window.clearInterval(graph.meterTimerId);
    graph.meterTimerId = null;
  }
}

function startReplayGainMeterIfNeeded(
  graph: MediaAudioGraph,
  el: HTMLMediaElement,
  cfg: ReplayGainConfig
): void {
  if (!cfg.enabled) {
    stopReplayGainMeter(graph);
    return;
  }
  if (cfg.tagGainDb !== null && cfg.tagGainDb !== undefined) {
    stopReplayGainMeter(graph);
    return;
  }
  if (graph.meterTimerId !== null || typeof window === 'undefined') return;

  graph.meterTimerId = window.setInterval(() => {
    if (!el.isConnected) {
      stopReplayGainMeter(graph);
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    const latestCfg = desiredReplayGainRegistry.get(el) ?? lastGlobalDesiredReplayGain;
    if (!latestCfg.enabled || el.paused || el.ended || graph.ctx.state !== 'running') {
      return;
    }
    if (latestCfg.tagGainDb !== null && latestCfg.tagGainDb !== undefined) {
      stopReplayGainMeter(graph);
      return;
    }

    const buf = graph.floatTimeArray;
    if (typeof graph.analyser.getFloatTimeDomainData === 'function') {
      graph.analyser.getFloatTimeDomainData(buf);
    } else {
      const byteBuf = graph.dataArray;
      graph.analyser.getByteTimeDomainData(byteBuf);
      for (let i = 0; i < Math.min(buf.length, byteBuf.length); i += 1) {
        buf[i] = (byteBuf[i] - 128) / 128;
      }
    }

    let sumSq = 0;
    for (let i = 0; i < buf.length; i += 1) {
      const s = buf[i];
      sumSq += s * s;
    }
    const meanSq = sumSq / Math.max(1, buf.length);
    const frameRms = Math.sqrt(meanSq);
    if (frameRms < 0.008) {
      // Stille / leise Intro-Passagen nicht in die Lautheitsmessung einbeziehen
      return;
    }

    // Da das Analysegerät hinter replayGainNode sitzt, aktuelle Verstärkung herausrechnen,
    // um die unkompensierte Original-Lautheit des Tracks sauber zu bestimmen
    const appliedLinear = Math.max(0.15, dbToLinearGain(graph.activeReplayGainDb));
    const uncompensatedRms = frameRms / appliedLinear;

    graph.rmsAccumSquares += uncompensatedRms * uncompensatedRms;
    graph.rmsSampleFrames += 1;

    if (graph.rmsSampleFrames >= 4) {
      const avgRms = Math.sqrt(graph.rmsAccumSquares / graph.rmsSampleFrames);
      const rmsDbfs = 20 * Math.log10(Math.max(1e-5, avgRms));
      const compensationDb = clampReplayGainDb(REPLAYGAIN_TARGET_RMS_DBFS - rmsDbfs);
      graph.measuredRmsDbfs = rmsDbfs;
      graph.replayGainSource = 'measured';
      setReplayGainLinearOnNode(graph, compensationDb);
      if (latestCfg.mediaKey && graph.rmsSampleFrames >= 8) {
        persistMeasuredRmsDbfs(latestCfg.mediaKey, rmsDbfs);
      }
    }
  }, 350);
}

function applyReplayGainToGraphNodes(
  graph: MediaAudioGraph,
  el: HTMLMediaElement,
  config: ReplayGainConfig
): void {
  const sampleKey = `${config.mediaKey ?? ''}::${config.tagGainDb ?? 'auto'}`;
  if (graph.lastSampleKey !== sampleKey) {
    graph.lastSampleKey = sampleKey;
    graph.rmsAccumSquares = 0;
    graph.rmsSampleFrames = 0;
    graph.measuredRmsDbfs = null;
  }

  if (!config.enabled) {
    stopReplayGainMeter(graph);
    graph.replayGainSource = 'off';
    setReplayGainLinearOnNode(graph, 0);
    return;
  }

  if (typeof config.tagGainDb === 'number' && Number.isFinite(config.tagGainDb)) {
    stopReplayGainMeter(graph);
    graph.replayGainSource = 'tag';
    setReplayGainLinearOnNode(graph, config.tagGainDb);
    return;
  }

  hydrateReplayGainCache();
  if (config.mediaKey && replayGainCacheMemory.has(config.mediaKey)) {
    const cachedRmsDbfs = replayGainCacheMemory.get(config.mediaKey)!;
    const compDb = clampReplayGainDb(REPLAYGAIN_TARGET_RMS_DBFS - cachedRmsDbfs);
    graph.measuredRmsDbfs = cachedRmsDbfs;
    graph.replayGainSource = 'cached';
    setReplayGainLinearOnNode(graph, compDb);
    startReplayGainMeterIfNeeded(graph, el, config);
    return;
  }

  if (graph.measuredRmsDbfs !== null) {
    const compDb = clampReplayGainDb(REPLAYGAIN_TARGET_RMS_DBFS - graph.measuredRmsDbfs);
    graph.replayGainSource = 'measured';
    setReplayGainLinearOnNode(graph, compDb);
  } else {
    graph.replayGainSource = 'analyzing';
    setReplayGainLinearOnNode(graph, 0);
  }
  startReplayGainMeterIfNeeded(graph, el, config);
}

export function getReplayGainStatusForElement(
  el: HTMLMediaElement | null | undefined,
  enabledHint = true
): ReplayGainStatusSnapshot {
  const desired = (el ? desiredReplayGainRegistry.get(el) : undefined) ?? lastGlobalDesiredReplayGain;
  const enabled = enabledHint && desired.enabled;
  if (!enabled) {
    return {
      enabled: false,
      active: false,
      appliedDb: 0,
      source: 'off',
      measuredRmsDbfs: null,
    };
  }
  const graph = el ? mediaAudioGraphRegistry.get(el) : undefined;
  if (!graph) {
    if (typeof desired.tagGainDb === 'number') {
      return {
        enabled: true,
        active: true,
        appliedDb: desired.tagGainDb,
        source: 'tag',
        measuredRmsDbfs: null,
      };
    }
    hydrateReplayGainCache();
    if (desired.mediaKey && replayGainCacheMemory.has(desired.mediaKey)) {
      const rms = replayGainCacheMemory.get(desired.mediaKey)!;
      return {
        enabled: true,
        active: false,
        appliedDb: clampReplayGainDb(REPLAYGAIN_TARGET_RMS_DBFS - rms),
        source: 'cached',
        measuredRmsDbfs: rms,
      };
    }
    return {
      enabled: true,
      active: false,
      appliedDb: 0,
      source: 'analyzing',
      measuredRmsDbfs: null,
    };
  }
  return {
    enabled: true,
    active: graph.ctx.state === 'running',
    appliedDb: graph.activeReplayGainDb,
    source: graph.replayGainSource,
    measuredRmsDbfs: graph.measuredRmsDbfs,
  };
}

export async function ensureMediaAudioGraph(
  el: HTMLMediaElement,
  mediaUrl?: string,
  options?: { allowResume?: boolean; nasBaseUrl?: string }
): Promise<MediaAudioGraph | null> {
  const existing = mediaAudioGraphRegistry.get(el);
  if (existing) {
    if (options?.allowResume !== false && existing.ctx.state === 'suspended') {
      await existing.ctx.resume().catch(() => null);
    }
    const desired = desiredGainsRegistry.get(el) ?? lastGlobalDesiredGains;
    const desiredNight = desiredNightModeRegistry.get(el) ?? lastGlobalDesiredNightMode;
    const desiredRg = desiredReplayGainRegistry.get(el) ?? lastGlobalDesiredReplayGain;
    applyGainsToGraphNodes(existing, desired);
    applyNightModeToGraphNodes(existing, desiredNight);
    applyReplayGainToGraphNodes(existing, el, desiredRg);
    return existing.ctx.state === 'running' ? existing : null;
  }

  const inFlight = pendingGraphCreationRegistry.get(el);
  if (inFlight) {
    return inFlight;
  }

  const createPromise = (async (): Promise<MediaAudioGraph | null> => {
    const againExisting = mediaAudioGraphRegistry.get(el);
    if (againExisting) return againExisting.ctx.state === 'running' ? againExisting : null;

    if (!canConnectWebAudioForElement(el, mediaUrl, options?.nasBaseUrl)) {
      return null;
    }

    const ctx = getOrCreateSharedAudioContext();
    if (!ctx) return null;

    if (ctx.state === 'suspended' && options?.allowResume !== false) {
      await ctx.resume().catch(() => null);
    }

    // Erst verbinden, wenn der AudioContext aktiv läuft, damit Autoplay niemals stummgeschaltet wird.
    if (ctx.state !== 'running') {
      return null;
    }

    try {
      const source = ctx.createMediaElementSource(el);
    const replayGainNode = ctx.createGain();
    const initialGains = desiredGainsRegistry.get(el) ?? lastGlobalDesiredGains;
    const initialNight = desiredNightModeRegistry.get(el) ?? lastGlobalDesiredNightMode;
    const initialRg = desiredReplayGainRegistry.get(el) ?? lastGlobalDesiredReplayGain;

    const filters: BiquadFilterNode[] = EQUALIZER_BANDS.map((band, idx) => {
      const biquad = ctx.createBiquadFilter();
      biquad.type = band.filterType;
      biquad.frequency.value = band.frequencyHz;
      biquad.Q.value = band.q;
      biquad.gain.value = initialGains[idx] ?? 0;
      return biquad;
    });

    const nightBassTrimFilter = ctx.createBiquadFilter();
    nightBassTrimFilter.type = 'lowshelf';
    nightBassTrimFilter.frequency.value = 95;
    nightBassTrimFilter.Q.value = 0.7;

    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = 'peaking';
    voiceFilter.frequency.value = 1950;
    voiceFilter.Q.value = 0.9;

    const compressor = ctx.createDynamicsCompressor();
    const makeupGain = ctx.createGain();

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;
    analyser.minDecibels = -88;
    analyser.maxDecibels = -18;

    let head: AudioNode = source;
    head.connect(replayGainNode);
    head = replayGainNode;
    for (const filter of filters) {
      head.connect(filter);
      head = filter;
    }
    head.connect(nightBassTrimFilter);
    nightBassTrimFilter.connect(voiceFilter);
    voiceFilter.connect(compressor);
    compressor.connect(makeupGain);
    makeupGain.connect(analyser);
    analyser.connect(ctx.destination);

    const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    const floatTimeArray = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
    const graph: MediaAudioGraph = {
      ctx,
      source,
      replayGainNode,
      filters,
      nightBassTrimFilter,
      voiceFilter,
      compressor,
      makeupGain,
      analyser,
      dataArray,
      floatTimeArray,
      activeGains: [...initialGains],
      activeNightMode: initialNight,
      activeReplayGainDb: 0,
      replayGainSource: 'off',
      measuredRmsDbfs: null,
      lastSampleKey: null,
      rmsAccumSquares: 0,
      rmsSampleFrames: 0,
      meterTimerId: null,
    };
    applyNightModeToGraphNodes(graph, initialNight);
    applyReplayGainToGraphNodes(graph, el, initialRg);
    mediaAudioGraphRegistry.set(el, graph);
    return graph;
  } catch {
    return null;
  }
  })();

  pendingGraphCreationRegistry.set(el, createPromise);
  try {
    return await createPromise;
  } finally {
    if (pendingGraphCreationRegistry.get(el) === createPromise) {
      pendingGraphCreationRegistry.delete(el);
    }
  }
}

export async function applyMediaEqualizer(
  el: HTMLMediaElement | null | undefined,
  mediaUrl: string | undefined,
  gainsDb: number[],
  options?: { allowResume?: boolean; nasBaseUrl?: string }
): Promise<boolean> {
  const normalized = normalizeEqualizerBands(gainsDb);
  setDesiredEqualizerGainsForElement(el, normalized);
  if (!el) return false;

  const existing = mediaAudioGraphRegistry.get(el);
  const desiredNight = desiredNightModeRegistry.get(el) ?? lastGlobalDesiredNightMode;
  const desiredRg = desiredReplayGainRegistry.get(el) ?? lastGlobalDesiredReplayGain;
  const hasNonZeroGain =
    normalized.some((gain) => Math.abs(gain) > 0.01) ||
    desiredNight !== 'off' ||
    desiredRg.enabled;

  if (!existing) {
    if (!hasNonZeroGain) {
      return true;
    }
    const created = await ensureMediaAudioGraph(el, mediaUrl, options);
    if (!created) return false;
    applyGainsToGraphNodes(created, normalized);
    applyNightModeToGraphNodes(created, desiredNight);
    applyReplayGainToGraphNodes(created, el, desiredRg);
    return true;
  }

  if (options?.allowResume && existing.ctx.state === 'suspended') {
    await existing.ctx.resume().catch(() => null);
  }
  applyGainsToGraphNodes(existing, normalized);
  return existing.ctx.state === 'running';
}

export async function applyMediaNightMode(
  el: HTMLMediaElement | null | undefined,
  mediaUrl: string | undefined,
  mode: PlayerNightMode,
  options?: { allowResume?: boolean; nasBaseUrl?: string }
): Promise<boolean> {
  const normalized = normalizePlayerNightMode(mode);
  setDesiredNightModeForElement(el, normalized);
  if (!el) return false;

  const existing = mediaAudioGraphRegistry.get(el);
  const desiredGains = desiredGainsRegistry.get(el) ?? lastGlobalDesiredGains;
  const desiredRg = desiredReplayGainRegistry.get(el) ?? lastGlobalDesiredReplayGain;
  const needsGraph =
    normalized !== 'off' ||
    desiredGains.some((gain) => Math.abs(gain) > 0.01) ||
    desiredRg.enabled;

  if (!existing) {
    if (!needsGraph) return true;
    const created = await ensureMediaAudioGraph(el, mediaUrl, options);
    if (!created) return false;
    applyNightModeToGraphNodes(created, normalized);
    return true;
  }

  if (options?.allowResume && existing.ctx.state === 'suspended') {
    await existing.ctx.resume().catch(() => null);
  }
  applyNightModeToGraphNodes(existing, normalized);
  return existing.ctx.state === 'running';
}

export async function applyMediaReplayGain(
  el: HTMLMediaElement | null | undefined,
  mediaUrl: string | undefined,
  config: ReplayGainConfig,
  options?: { allowResume?: boolean; nasBaseUrl?: string }
): Promise<boolean> {
  setDesiredReplayGainForElement(el, config);
  if (!el) return false;

  const existing = mediaAudioGraphRegistry.get(el);
  const desiredGains = desiredGainsRegistry.get(el) ?? lastGlobalDesiredGains;
  const desiredNight = desiredNightModeRegistry.get(el) ?? lastGlobalDesiredNightMode;
  const needsGraph =
    Boolean(config.enabled) ||
    desiredNight !== 'off' ||
    desiredGains.some((gain) => Math.abs(gain) > 0.01);

  if (!existing) {
    if (!needsGraph) return true;
    const created = await ensureMediaAudioGraph(el, mediaUrl, options);
    if (!created) return false;
    applyReplayGainToGraphNodes(created, el, desiredReplayGainRegistry.get(el) ?? config);
    return true;
  }

  if (options?.allowResume && existing.ctx.state === 'suspended') {
    await existing.ctx.resume().catch(() => null);
  }
  applyReplayGainToGraphNodes(existing, el, desiredReplayGainRegistry.get(el) ?? config);
  return existing.ctx.state === 'running';
}

export function suspendMediaAudioGraphIfPaused(
  el: HTMLMediaElement | null | undefined
): void {
  if (!el) return;
  const existing = mediaAudioGraphRegistry.get(el);
  if (existing && el.paused && existing.ctx.state === 'running') {
    void existing.ctx.suspend().catch(() => null);
  }
}

export function releaseMediaAudioGraph(
  el: HTMLMediaElement | null | undefined
): void {
  if (!el) return;
  const existing = mediaAudioGraphRegistry.get(el);
  if (!existing) return;
  stopReplayGainMeter(existing);
  if (el.paused && existing.ctx.state === 'running') {
    void existing.ctx.suspend().catch(() => null);
  }
}
