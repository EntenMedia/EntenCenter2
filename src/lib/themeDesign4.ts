import {
  DEFAULT_DESIGN4_COLORS,
  Design4ColorSelection,
  ThemePresetId,
  normalizeDesign4Colors,
} from '../types/marcente';

export { DEFAULT_DESIGN4_COLORS, normalizeDesign4Colors };
export type { Design4ColorSelection };

export const MAX_DESIGN4_BASE_LUMINANCE = 0.085;

export interface Design4ColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const DESIGN4_ACCENT_PRESETS: ReadonlyArray<Design4ColorPreset> = [
  { id: 'nachtsaphir', label: 'Nachtviolett Blau (Standard)', hex: '#7DA2FF' },
  { id: 'lavendel', label: 'Flieder-Violett', hex: '#A78BFA' },
  { id: 'polar-cyan', label: 'Polar-Cyan', hex: '#38BDF8' },
  { id: 'smaragd', label: 'Smaragd-Grün', hex: '#34D399' },
  { id: 'bernstein', label: 'Bernstein-Gold', hex: '#FBBF24' },
  { id: 'koralle', label: 'Koralle-Rot', hex: '#FB7185' },
  { id: 'tuerkis', label: 'Lagunen-Türkis', hex: '#2DD4BF' },
  { id: 'perle', label: 'Eis-Silber', hex: '#CBD5E1' },
];

export const DESIGN4_BASE_PRESETS: ReadonlyArray<Design4ColorPreset> = [
  { id: 'nachtviolett', label: 'Nachtviolett (Standard)', hex: '#0E0B1A' },
  { id: 'tief-indigo', label: 'Tief-Indigo', hex: '#0A0D1F' },
  { id: 'mitternacht', label: 'Mitternachtsblau', hex: '#09111E' },
  { id: 'pflaume', label: 'Dunkel-Pflaume', hex: '#140B1C' },
  { id: 'schiefer-violett', label: 'Schiefer-Violett', hex: '#131222' },
  { id: 'obsidian', label: 'Obsidian-Nacht', hex: '#09090E' },
];

export interface Design4DerivedTokens {
  accent: string;
  onAccent: string;
  accentContrastRatio: number;
  baseInput: string;
  bg: string;
  wasBaseDarkened: boolean;
  sidebar: string;
  menuActive: string;
  avatarBg: string;
  surface: string;
  surfaceElevated: string;
  focusedRow: string;
  heroShimmer: string;
  heroFrom: string;
  heroTo: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  watchedMarker: string;
  border: string;
}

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

export function hexToRgb(hex: string): RgbColor {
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

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toByte = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function hexToHsl(hex: string): HslColor {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l };
  }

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

export function hslToHex({ h, s, l }: HslColor): string {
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

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = clamp(weightB, 0, 1);
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function guardDesign4BaseColor(rawHex: string): {
  hex: string;
  wasDarkened: boolean;
  originalLuminance: number;
  finalLuminance: number;
} {
  const clean = normalizeDesign4Colors({ baseColor: rawHex }).baseColor;
  const originalLuminance = relativeLuminance(clean);
  if (originalLuminance <= MAX_DESIGN4_BASE_LUMINANCE) {
    return {
      hex: clean,
      wasDarkened: false,
      originalLuminance,
      finalLuminance: originalLuminance,
    };
  }

  const hsl = hexToHsl(clean);
  let low = 0.02;
  let high = clamp(hsl.l, 0.02, 0.95);
  let bestHex = hslToHex({ h: hsl.h, s: clamp(hsl.s, 0, 0.72), l: low });

  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    const candidate = hslToHex({ h: hsl.h, s: clamp(hsl.s, 0, 0.72), l: mid });
    if (relativeLuminance(candidate) <= MAX_DESIGN4_BASE_LUMINANCE) {
      bestHex = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }

  return {
    hex: bestHex,
    wasDarkened: true,
    originalLuminance,
    finalLuminance: relativeLuminance(bestHex),
  };
}

export function pickAccessibleOnAccentColor(accentHex: string): {
  color: string;
  ratio: number;
  isDarkText: boolean;
} {
  const darkCandidate = '#0B0A22';
  const lightCandidate = '#F1EFFA';
  const darkRatio = contrastRatio(accentHex, darkCandidate);
  const lightRatio = contrastRatio(accentHex, lightCandidate);

  if (darkRatio >= 4.5 && darkRatio >= lightRatio) {
    return { color: darkCandidate, ratio: darkRatio, isDarkText: true };
  }
  if (lightRatio >= 4.5 && lightRatio > darkRatio) {
    return { color: lightCandidate, ratio: lightRatio, isDarkText: false };
  }
  if (darkRatio >= lightRatio) {
    const pureDarkRatio = contrastRatio(accentHex, '#000000');
    if (darkRatio >= 4.5) {
      return { color: darkCandidate, ratio: darkRatio, isDarkText: true };
    }
    return {
      color: pureDarkRatio > darkRatio ? '#000000' : darkCandidate,
      ratio: Math.max(pureDarkRatio, darkRatio),
      isDarkText: true,
    };
  }
  const pureLightRatio = contrastRatio(accentHex, '#FFFFFF');
  return {
    color: pureLightRatio > lightRatio ? '#FFFFFF' : lightCandidate,
    ratio: Math.max(pureLightRatio, lightRatio),
    isDarkText: false,
  };
}

export function deriveDesign4Tokens(
  rawSelection?: Partial<Design4ColorSelection> | null
): Design4DerivedTokens {
  const normalized = normalizeDesign4Colors(rawSelection);
  const guardedBase = guardDesign4BaseColor(normalized.baseColor);
  const onAccentInfo = pickAccessibleOnAccentColor(normalized.accentColor);
  const isDefaultPalette =
    guardedBase.hex === DEFAULT_DESIGN4_COLORS.baseColor &&
    normalized.accentColor === DEFAULT_DESIGN4_COLORS.accentColor;

  if (isDefaultPalette) {
    return {
      accent: '#7DA2FF',
      onAccent: '#0B0A22',
      accentContrastRatio: onAccentInfo.ratio,
      baseInput: normalized.baseColor,
      bg: '#0E0B1A',
      wasBaseDarkened: false,
      sidebar: '#090714',
      menuActive: '#251F3D',
      avatarBg: '#322A52',
      surface: '#1A1630',
      surfaceElevated: '#231D40',
      focusedRow: '#2A2350',
      heroShimmer: '#4A3CC0',
      heroFrom: '#231A55',
      heroTo: '#0F1233',
      text: '#F1EFFA',
      textMuted: '#B3B0CC',
      textSubtle: '#CFCDE3',
      watchedMarker: '#A9B8FF',
      border: '#322B56',
    };
  }

  const base = guardedBase.hex;
  const accent = normalized.accentColor;
  const baseHsl = hexToHsl(base);
  const isCustomBaseDefault = base === DEFAULT_DESIGN4_COLORS.baseColor;

  const sidebar = isCustomBaseDefault ? '#090714' : mixHex(base, '#030208', 0.44);
  const surface = isCustomBaseDefault
    ? '#1A1630'
    : mixHex(base, mixHex(accent, '#FFFFFF', 0.3), 0.11);
  const surfaceElevated = isCustomBaseDefault
    ? '#231D40'
    : mixHex(surface, mixHex(accent, '#FFFFFF', 0.45), 0.14);
  const menuActive = isCustomBaseDefault
    ? '#251F3D'
    : mixHex(base, mixHex(accent, '#FFFFFF', 0.25), 0.19);
  const avatarBg = isCustomBaseDefault
    ? '#322A52'
    : mixHex(base, mixHex(accent, '#FFFFFF', 0.35), 0.27);
  const focusedRow = isCustomBaseDefault
    ? '#2A2350'
    : mixHex(surface, accent, 0.22);

  const shimmerHue = baseHsl.s > 0.08 ? baseHsl.h : hexToHsl(accent).h;
  const heroShimmer = isCustomBaseDefault
    ? '#4A3CC0'
    : mixHex(
        hslToHex({ h: shimmerHue, s: clamp(Math.max(baseHsl.s, 0.52), 0.4, 0.72), l: 0.49 }),
        accent,
        0.26
      );
  const heroFrom = isCustomBaseDefault
    ? '#231A55'
    : mixHex(base, heroShimmer, 0.32);
  const heroTo = isCustomBaseDefault
    ? '#0F1233'
    : mixHex(base, mixHex(accent, '#081029', 0.68), 0.35);

  const text = mixHex('#F1EFFA', base, 0.03);
  const textSubtle = mixHex('#CFCDE3', base, 0.08);
  const textMuted = mixHex('#B3B0CC', base, 0.16);
  const watchedMarker = mixHex(accent, '#EEF2FF', 0.36);
  const border = mixHex(surfaceElevated, accent, 0.24);

  return {
    accent,
    onAccent: onAccentInfo.color,
    accentContrastRatio: onAccentInfo.ratio,
    baseInput: normalized.baseColor,
    bg: base,
    wasBaseDarkened: guardedBase.wasDarkened,
    sidebar,
    menuActive,
    avatarBg,
    surface,
    surfaceElevated,
    focusedRow,
    heroShimmer,
    heroFrom,
    heroTo,
    text,
    textMuted,
    textSubtle,
    watchedMarker,
    border,
  };
}

const DESIGN4_CSS_VARS = [
  '--mc-d4-bg',
  '--mc-d4-sidebar',
  '--mc-d4-menu-active',
  '--mc-d4-avatar-bg',
  '--mc-d4-surface',
  '--mc-d4-surface-elevated',
  '--mc-d4-focused-row',
  '--mc-d4-hero-shimmer',
  '--mc-d4-hero-from',
  '--mc-d4-hero-to',
  '--mc-d4-text',
  '--mc-d4-text-muted',
  '--mc-d4-text-subtle',
  '--mc-d4-watched',
  '--mc-d4-accent',
  '--mc-d4-on-accent',
  '--mc-d4-border',
] as const;

export function applyDesign4CssVars(
  rawSelection?: Partial<Design4ColorSelection> | null
): Design4DerivedTokens {
  const tokens = deriveDesign4Tokens(rawSelection);
  if (typeof document === 'undefined') return tokens;
  const root = document.documentElement;
  root.style.setProperty('--mc-d4-bg', tokens.bg);
  root.style.setProperty('--mc-d4-sidebar', tokens.sidebar);
  root.style.setProperty('--mc-d4-menu-active', tokens.menuActive);
  root.style.setProperty('--mc-d4-avatar-bg', tokens.avatarBg);
  root.style.setProperty('--mc-d4-surface', tokens.surface);
  root.style.setProperty('--mc-d4-surface-elevated', tokens.surfaceElevated);
  root.style.setProperty('--mc-d4-focused-row', tokens.focusedRow);
  root.style.setProperty('--mc-d4-hero-shimmer', tokens.heroShimmer);
  root.style.setProperty('--mc-d4-hero-from', tokens.heroFrom);
  root.style.setProperty('--mc-d4-hero-to', tokens.heroTo);
  root.style.setProperty('--mc-d4-text', tokens.text);
  root.style.setProperty('--mc-d4-text-muted', tokens.textMuted);
  root.style.setProperty('--mc-d4-text-subtle', tokens.textSubtle);
  root.style.setProperty('--mc-d4-watched', tokens.watchedMarker);
  root.style.setProperty('--mc-d4-accent', tokens.accent);
  root.style.setProperty('--mc-d4-on-accent', tokens.onAccent);
  root.style.setProperty('--mc-d4-border', tokens.border);
  return tokens;
}

export function clearDesign4CssVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const key of DESIGN4_CSS_VARS) {
    root.style.removeProperty(key);
  }
}

const EARLY_THEME_CACHE_KEY = 'entencenter_early_theme_cache_v1';

interface EarlyThemeCachePayload {
  theme: ThemePresetId;
  designVariant: 'default' | 'design3' | 'design4';
  design4Colors?: Design4ColorSelection;
}

export function writeEarlyThemeCache(
  theme: ThemePresetId,
  designVariant: 'default' | 'design3' | 'design4',
  design4Colors?: Design4ColorSelection | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: EarlyThemeCachePayload = {
      theme,
      designVariant,
      ...(design4Colors ? { design4Colors: normalizeDesign4Colors(design4Colors) } : {}),
    };
    window.localStorage.setItem(EARLY_THEME_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Speicherfehler ignorieren
  }
}

export function applyEarlyThemeCacheAtBoot(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(EARLY_THEME_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<EarlyThemeCachePayload>;
    const root = document.documentElement;
    if (typeof parsed.theme === 'string' && parsed.theme) {
      root.dataset.theme = parsed.theme;
    }
    if (
      parsed.designVariant === 'design4' ||
      parsed.designVariant === 'design3' ||
      parsed.designVariant === 'default'
    ) {
      root.dataset.designVariant = parsed.designVariant;
      if (parsed.designVariant === 'design4') {
        applyDesign4CssVars(parsed.design4Colors ?? DEFAULT_DESIGN4_COLORS);
      }
    }
  } catch {
    // Cache-Fehler ignorieren
  }
}
