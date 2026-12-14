import {
  CustomThemePalette,
  DEFAULT_DESIGN5_CONFIG,
  DEFAULT_DESIGN5_CUSTOM_PALETTE,
  DESIGN5_DEFAULT_TILE_COLORS,
  Design5Config,
  Design5TileId,
  ThemePresetId,
  normalizeDesign5Config,
  normalizeDesign5Hex,
} from '../types/marcente';

export interface Design5TileMeta {
  id: Design5TileId;
  label: string;
  shortInfo: string;
  categoryKey?:
    | 'continue'
    | 'movie'
    | 'series'
    | 'music'
    | 'watchlist'
    | 'image'
    | 'recently_added';
  appSection?: 'calendar' | 'downloads' | 'chat' | 'profile';
}

export const DESIGN5_TILE_META: Record<Design5TileId, Design5TileMeta> = {
  continue: {
    id: 'continue',
    label: 'Weiterschauen',
    shortInfo: 'Direkt fortsetzen',
    categoryKey: 'continue',
  },
  movie: {
    id: 'movie',
    label: 'Filme',
    shortInfo: 'Kino & Dokus',
    categoryKey: 'movie',
  },
  series: {
    id: 'series',
    label: 'Serien',
    shortInfo: 'Staffeln & Folgen',
    categoryKey: 'series',
  },
  music: {
    id: 'music',
    label: 'Musik',
    shortInfo: 'Alben & Titel',
    categoryKey: 'music',
  },
  new_episodes: {
    id: 'new_episodes',
    label: 'Neue Folgen',
    shortInfo: 'Aktuelle Episoden',
    appSection: 'calendar',
  },
  watchlist: {
    id: 'watchlist',
    label: 'Merkliste',
    shortInfo: 'Für später gemerkt',
    categoryKey: 'watchlist',
  },
  calendar: {
    id: 'calendar',
    label: 'Serienkalender',
    shortInfo: 'Termine & Starts',
    appSection: 'calendar',
  },
  image: {
    id: 'image',
    label: 'Bilder',
    shortInfo: 'Fotos & Alben',
    categoryKey: 'image',
  },
  downloads: {
    id: 'downloads',
    label: 'Downloads',
    shortInfo: 'Offline verfügbar',
    appSection: 'downloads',
  },
  recently_added: {
    id: 'recently_added',
    label: 'Zuletzt hinzugefügt',
    shortInfo: 'Neu im NAS-Archiv',
    categoryKey: 'recently_added',
  },
  assistant: {
    id: 'assistant',
    label: 'Assistent',
    shortInfo: 'Frag die Ente',
    appSection: 'chat',
  },
  settings: {
    id: 'settings',
    label: 'Einstellungen',
    shortInfo: 'Profil & Design',
    appSection: 'profile',
  },
};

export interface Design5ColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const DESIGN5_TILE_SWATCHES: ReadonlyArray<Design5ColorSwatch> = [
  { id: 'd5-cobalt', label: 'Kobaltblau', hex: '#2D4FA8' },
  { id: 'd5-royal-violet', label: 'Königsviolett', hex: '#4B2A8F' },
  { id: 'd5-amethyst', label: 'Amethyst', hex: '#6A35A8' },
  { id: 'd5-indigo', label: 'Tief-Indigo', hex: '#3B3A9E' },
  { id: 'd5-navy', label: 'Ozean-Navy', hex: '#1F3F7A' },
  { id: 'd5-plum', label: 'Pflaume', hex: '#5B2D8C' },
  { id: 'd5-iris', label: 'Iris-Violett', hex: '#3A2F8F' },
  { id: 'd5-sapphire', label: 'Saphirblau', hex: '#2A5FB0' },
  { id: 'd5-orchid', label: 'Orchidee', hex: '#7A3FB0' },
  { id: 'd5-nightshade', label: 'Nachtschatten', hex: '#26215C' },
  { id: 'd5-slate-violet', label: 'Dunkelviolett', hex: '#251F3D' },
  { id: 'd5-teal', label: 'Lagunen-Petrol', hex: '#0F5C6E' },
  { id: 'd5-emerald', label: 'Smaragd-Wald', hex: '#15614B' },
  { id: 'd5-crimson', label: 'Kino-Bordeaux', hex: '#8F2D56' },
  { id: 'd5-amber-dark', label: 'Kastanien-Gold', hex: '#7A4918' },
  { id: 'd5-steel', label: 'Stahl-Anthrazit', hex: '#2B354F' },
];

export const DESIGN5_ACCENT_SWATCHES: ReadonlyArray<Design5ColorSwatch> = [
  { id: 'acc-default', label: 'Eisblau (Standard)', hex: '#7DA2FF' },
  { id: 'acc-lavender', label: 'Flieder', hex: '#A78BFA' },
  { id: 'acc-cyan', label: 'Polar-Cyan', hex: '#38BDF8' },
  { id: 'acc-emerald', label: 'Smaragd', hex: '#34D399' },
  { id: 'acc-amber', label: 'Bernstein', hex: '#FBBF24' },
  { id: 'acc-coral', label: 'Koralle', hex: '#FB7185' },
  { id: 'acc-teal', label: 'Türkis', hex: '#2DD4BF' },
  { id: 'acc-silver', label: 'Silberweiß', hex: '#E2E8F0' },
];

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HslColor {
  h: number;
  s: number;
  l: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hexToRgb(hex: string): RgbColor {
  const cleaned = hex.replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return { r: 14, g: 11, b: 26 };
  }
  return {
    r: parseInt(cleaned.slice(0, 2), 16),
    g: parseInt(cleaned.slice(2, 4), 16),
    b: parseInt(cleaned.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: RgbColor): string {
  const toByte = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function hexToHsl(hex: string): HslColor {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    default:
      h = (r - g) / d + 4;
      break;
  }
  h /= 6;
  return { h, s, l };
}

function hslToHex({ h, s, l }: HslColor): string {
  const hue = ((h % 1) + 1) % 1;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);

  if (sat === 0) {
    const v = Math.round(lig * 255);
    return rgbToHex({ r: v, g: v, b: v });
  }

  const hue2rgb = (p: number, q: number, tInput: number) => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  return rgbToHex({
    r: hue2rgb(p, q, hue + 1 / 3) * 255,
    g: hue2rgb(p, q, hue) * 255,
    b: hue2rgb(p, q, hue - 1 / 3) * 255,
  });
}

export function mixDesign5Hex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = clamp(weightB, 0, 1);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

export function relativeLuminanceDesign5(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatioDesign5(hexA: string, hexB: string): number {
  const lumA = relativeLuminanceDesign5(hexA);
  const lumB = relativeLuminanceDesign5(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface AccessibleTileColors {
  bg: string;
  rawBg: string;
  text: string;
  mutedText: string;
  border: string;
  contrastRatio: number;
  isDarkText: boolean;
  wasAdjusted: boolean;
}

const LIGHT_TILE_TEXT = '#F1EFFA';
const DARK_TILE_TEXT = '#0B0A22';

export function resolveTileAccessibleColors(rawHex: string): AccessibleTileColors {
  const cleanBg = normalizeDesign5Hex(rawHex, '#2D4FA8');
  const lightRatio = contrastRatioDesign5(cleanBg, LIGHT_TILE_TEXT);
  const darkRatio = contrastRatioDesign5(cleanBg, DARK_TILE_TEXT);

  const preferDarkText = darkRatio > lightRatio;
  let chosenText = preferDarkText ? DARK_TILE_TEXT : LIGHT_TILE_TEXT;
  let chosenRatio = Math.max(lightRatio, darkRatio);
  let adjustedBg = cleanBg;
  let wasAdjusted = false;

  if (chosenRatio < 4.5) {
    // WCAG 4.5:1 Mindestkontrast erzwingen
    const hsl = hexToHsl(cleanBg);
    wasAdjusted = true;
    if (preferDarkText) {
      // Kachel etwas aufhellen, bis dunkler Text >= 4.55:1 erreicht
      let low = hsl.l;
      let high = 0.96;
      let best = cleanBg;
      for (let i = 0; i < 18; i++) {
        const mid = (low + high) / 2;
        const candidate = hslToHex({ h: hsl.h, s: hsl.s, l: mid });
        if (contrastRatioDesign5(candidate, DARK_TILE_TEXT) >= 4.55) {
          best = candidate;
          high = mid;
        } else {
          low = mid;
        }
      }
      adjustedBg = best;
      chosenText = DARK_TILE_TEXT;
      chosenRatio = contrastRatioDesign5(adjustedBg, DARK_TILE_TEXT);
    } else {
      // Kachel etwas abdunkeln, bis heller Text >= 4.55:1 erreicht
      let low = 0.04;
      let high = hsl.l;
      let best = cleanBg;
      for (let i = 0; i < 18; i++) {
        const mid = (low + high) / 2;
        const candidate = hslToHex({ h: hsl.h, s: hsl.s, l: mid });
        if (contrastRatioDesign5(candidate, LIGHT_TILE_TEXT) >= 4.55) {
          best = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }
      adjustedBg = best;
      chosenText = LIGHT_TILE_TEXT;
      chosenRatio = contrastRatioDesign5(adjustedBg, LIGHT_TILE_TEXT);
    }
  }

  // Sekundärtext ebenfalls mindestens 4.5:1 kontrastreich halten
  let mutedCandidate = preferDarkText ? '#1F1B3D' : '#DBD7F0';
  if (contrastRatioDesign5(adjustedBg, mutedCandidate) < 4.5) {
    mutedCandidate = chosenText;
  }

  const border = preferDarkText
    ? mixDesign5Hex(adjustedBg, '#0B0A22', 0.22)
    : mixDesign5Hex(adjustedBg, '#FFFFFF', 0.16);

  return {
    bg: adjustedBg,
    rawBg: cleanBg,
    text: chosenText,
    mutedText: mutedCandidate,
    border,
    contrastRatio: chosenRatio,
    isDarkText: preferDarkText,
    wasAdjusted,
  };
}

const TILE_HARMONY_OFFSETS: Record<Design5TileId, { hueShift: number; sat: number; light: number }> = {
  continue: { hueShift: 0.0, sat: 0.62, light: 0.41 },
  movie: { hueShift: 0.07, sat: 0.56, light: 0.36 },
  series: { hueShift: 0.12, sat: 0.54, light: 0.41 },
  music: { hueShift: 0.04, sat: 0.50, light: 0.39 },
  new_episodes: { hueShift: -0.04, sat: 0.60, light: 0.30 },
  watchlist: { hueShift: 0.10, sat: 0.52, light: 0.35 },
  calendar: { hueShift: 0.05, sat: 0.52, light: 0.36 },
  image: { hueShift: -0.02, sat: 0.62, light: 0.42 },
  downloads: { hueShift: 0.15, sat: 0.48, light: 0.42 },
  recently_added: { hueShift: 0.02, sat: 0.47, light: 0.25 },
  assistant: { hueShift: 0.08, sat: 0.34, light: 0.20 },
  settings: { hueShift: 0.08, sat: 0.32, light: 0.18 },
};

export function deriveHarmoniousTileColors(
  baseColorHex: string,
  accentColorHex: string
): Record<Design5TileId, string> {
  const accentHsl = hexToHsl(normalizeDesign5Hex(accentColorHex, '#7DA2FF'));
  const baseHsl = hexToHsl(normalizeDesign5Hex(baseColorHex, '#0E0B1A'));
  const anchorHue = accentHsl.s > 0.1 ? accentHsl.h : baseHsl.h;
  const isVeryLightBase = relativeLuminanceDesign5(baseColorHex) > 0.35;

  const out = {} as Record<Design5TileId, string>;
  (Object.keys(TILE_HARMONY_OFFSETS) as Design5TileId[]).forEach((tileId) => {
    const spec = TILE_HARMONY_OFFSETS[tileId];
    const targetL = isVeryLightBase ? clamp(0.86 - spec.light * 0.45, 0.55, 0.88) : spec.light;
    const rawHex = hslToHex({
      h: anchorHue + spec.hueShift,
      s: clamp(spec.sat * (0.75 + accentHsl.s * 0.4), 0.18, 0.72),
      l: targetL,
    });
    out[tileId] = resolveTileAccessibleColors(rawHex).bg;
  });
  return out;
}

export interface Design5DerivedTokens {
  bg: string;
  sidebar: string;
  surface: string;
  surfaceElevated: string;
  accent: string;
  onAccent: string;
  accentContrastRatio: number;
  text: string;
  textMuted: string;
  textSubtle: string;
  border: string;
  wasBgAdjusted: boolean;
  tileColors: Record<Design5TileId, AccessibleTileColors>;
}

export function deriveDesign5Tokens(
  rawConfig?: Partial<Design5Config> | null,
  customPalette?: CustomThemePalette | null
): Design5DerivedTokens {
  const cfg = normalizeDesign5Config(rawConfig);
  const bg = normalizeDesign5Hex(
    customPalette?.background ?? cfg.baseColor,
    DEFAULT_DESIGN5_CUSTOM_PALETTE.background
  );
  const accent = normalizeDesign5Hex(
    customPalette?.accent ?? cfg.accentColor,
    DEFAULT_DESIGN5_CUSTOM_PALETTE.accent
  );

  // Prüfe Kontrast für Hintergrund & Text
  const isLightBg = relativeLuminanceDesign5(bg) > 0.35;
  const preferredText = customPalette?.text
    ? normalizeDesign5Hex(customPalette.text, isLightBg ? '#0B0A22' : '#F1EFFA')
    : isLightBg
      ? '#0B0A22'
      : '#F1EFFA';

  let finalText = preferredText;
  let wasBgAdjusted = false;
  if (contrastRatioDesign5(bg, finalText) < 4.5) {
    finalText =
      contrastRatioDesign5(bg, '#F1EFFA') >= contrastRatioDesign5(bg, '#0B0A22')
        ? '#F1EFFA'
        : '#0B0A22';
    wasBgAdjusted = true;
  }

  const sidebar = customPalette?.sidebar
    ? normalizeDesign5Hex(customPalette.sidebar, DEFAULT_DESIGN5_CUSTOM_PALETTE.sidebar)
    : isLightBg
      ? mixDesign5Hex(bg, '#E2E8F0', 0.35)
      : mixDesign5Hex(bg, '#04030A', 0.42);

  const surface = customPalette?.surface
    ? normalizeDesign5Hex(customPalette.surface, DEFAULT_DESIGN5_CUSTOM_PALETTE.surface)
    : isLightBg
      ? mixDesign5Hex(bg, '#FFFFFF', 0.45)
      : mixDesign5Hex(bg, '#251F46', 0.28);

  const surfaceElevated = isLightBg
    ? mixDesign5Hex(surface, '#E2E8F0', 0.28)
    : mixDesign5Hex(surface, '#FFFFFF', 0.08);

  const border = customPalette?.border
    ? normalizeDesign5Hex(customPalette.border, DEFAULT_DESIGN5_CUSTOM_PALETTE.border)
    : isLightBg
      ? mixDesign5Hex(bg, '#0B0A22', 0.16)
      : mixDesign5Hex(surface, accent, 0.22);

  const textMuted = isLightBg ? '#475569' : '#B3B0CC';
  const textSubtle = isLightBg ? '#334155' : '#CFCDE3';

  const darkOnAccent = contrastRatioDesign5(accent, '#0B0A22');
  const lightOnAccent = contrastRatioDesign5(accent, '#F1EFFA');
  const onAccent = darkOnAccent >= lightOnAccent ? '#0B0A22' : '#F1EFFA';
  const accentContrastRatio = Math.max(darkOnAccent, lightOnAccent);

  const autoMap = cfg.autoColorize ? deriveHarmoniousTileColors(bg, accent) : null;
  const tileColors = {} as Record<Design5TileId, AccessibleTileColors>;
  for (const t of cfg.tiles) {
    const rawTileHex = autoMap
      ? autoMap[t.id]
      : t.color || DESIGN5_DEFAULT_TILE_COLORS[t.id];
    tileColors[t.id] = resolveTileAccessibleColors(rawTileHex);
  }

  return {
    bg,
    sidebar,
    surface,
    surfaceElevated,
    accent,
    onAccent,
    accentContrastRatio,
    text: finalText,
    textMuted,
    textSubtle,
    border,
    wasBgAdjusted,
    tileColors,
  };
}

const DESIGN5_CSS_VARS = [
  '--mc-d5-bg',
  '--mc-d5-sidebar',
  '--mc-d5-surface',
  '--mc-d5-surface-elevated',
  '--mc-d5-accent',
  '--mc-d5-on-accent',
  '--mc-d5-text',
  '--mc-d5-text-muted',
  '--mc-d5-text-subtle',
  '--mc-d5-border',
] as const;

export function applyDesign5CssVars(
  rawConfig?: Partial<Design5Config> | null,
  customPalette?: CustomThemePalette | null
): Design5DerivedTokens {
  const tokens = deriveDesign5Tokens(rawConfig, customPalette);
  if (typeof document === 'undefined') return tokens;
  const root = document.documentElement;
  root.style.setProperty('--mc-d5-bg', tokens.bg);
  root.style.setProperty('--mc-d5-sidebar', tokens.sidebar);
  root.style.setProperty('--mc-d5-surface', tokens.surface);
  root.style.setProperty('--mc-d5-surface-elevated', tokens.surfaceElevated);
  root.style.setProperty('--mc-d5-accent', tokens.accent);
  root.style.setProperty('--mc-d5-on-accent', tokens.onAccent);
  root.style.setProperty('--mc-d5-text', tokens.text);
  root.style.setProperty('--mc-d5-text-muted', tokens.textMuted);
  root.style.setProperty('--mc-d5-text-subtle', tokens.textSubtle);
  root.style.setProperty('--mc-d5-border', tokens.border);
  return tokens;
}

export function clearDesign5CssVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const key of DESIGN5_CSS_VARS) {
    root.style.removeProperty(key);
  }
}

const DESIGN5_EARLY_CACHE_KEY = 'entencenter_design5_early_cache_v1';

interface Design5EarlyCachePayload {
  active: boolean;
  theme: ThemePresetId;
  design5Config: Design5Config;
  customPalette?: CustomThemePalette | null;
}

export function writeDesign5EarlyThemeCache(
  active: boolean,
  theme: ThemePresetId,
  design5Config?: Design5Config | null,
  customPalette?: CustomThemePalette | null
): void {
  if (typeof window === 'undefined') return;
  try {
    if (!active) {
      window.localStorage.removeItem(DESIGN5_EARLY_CACHE_KEY);
      return;
    }
    const payload: Design5EarlyCachePayload = {
      active: true,
      theme,
      design5Config: normalizeDesign5Config(design5Config ?? DEFAULT_DESIGN5_CONFIG),
      customPalette: customPalette ?? null,
    };
    window.localStorage.setItem(DESIGN5_EARLY_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Speicherfehler ignorieren
  }
}

export function applyDesign5EarlyThemeCacheAtBoot(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(DESIGN5_EARLY_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<Design5EarlyCachePayload>;
    if (!parsed.active) return;
    const root = document.documentElement;
    root.dataset.theme = parsed.theme || 'design5';
    root.dataset.designVariant = 'design5';
    if (parsed.customPalette) {
      root.dataset.customTheme = 'design5';
      root.style.setProperty('--mc-custom-bg', parsed.customPalette.background);
      root.style.setProperty('--mc-custom-sidebar', parsed.customPalette.sidebar);
      root.style.setProperty('--mc-custom-surface', parsed.customPalette.surface);
      root.style.setProperty('--mc-custom-accent', parsed.customPalette.accent);
      root.style.setProperty('--mc-custom-text', parsed.customPalette.text);
      root.style.setProperty('--mc-custom-border', parsed.customPalette.border);
    }
    applyDesign5CssVars(parsed.design5Config ?? DEFAULT_DESIGN5_CONFIG, parsed.customPalette);
  } catch {
    // Cache-Fehler ignorieren
  }
}
