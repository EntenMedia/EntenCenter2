import { useCallback, useEffect, useState } from 'react';
import type { CalendarRelease } from '../types/marcente';

export type CalendarDisplayScope = 'all' | 'favorites';
export type CalendarDisplayCategoryKey = 'newSeries' | 'newSeasons' | 'newEpisodes';
export type CalendarCategoryFilter = 'all' | CalendarDisplayCategoryKey;

export interface CalendarCategoryDisplaySettings {
  newSeries: CalendarDisplayScope;
  newSeasons: CalendarDisplayScope;
  newEpisodes: CalendarDisplayScope;
}

export const CALENDAR_DISPLAY_STORAGE_KEY = 'entencenter_series_calendar_display_scopes_v1';
export const CALENDAR_CATEGORY_FILTER_STORAGE_KEY =
  'entencenter_series_calendar_category_filter_v1';
export const CALENDAR_DISPLAY_CHANGED_EVENT = 'entencenter:calendar-display-settings-changed';

export const DEFAULT_CALENDAR_DISPLAY_SETTINGS: CalendarCategoryDisplaySettings = {
  newSeries: 'all',
  newSeasons: 'all',
  newEpisodes: 'all',
};

export function normalizeCalendarCategoryFilter(raw?: string | null): CalendarCategoryFilter {
  if (raw === 'newSeries' || raw === 'newSeasons' || raw === 'newEpisodes') {
    return raw;
  }
  return 'all';
}

export function readStoredCalendarCategoryFilter(): CalendarCategoryFilter {
  if (typeof window === 'undefined') return 'all';
  try {
    return normalizeCalendarCategoryFilter(
      window.localStorage.getItem(CALENDAR_CATEGORY_FILTER_STORAGE_KEY)
    );
  } catch {
    return 'all';
  }
}

export function saveStoredCalendarCategoryFilter(
  next: CalendarCategoryFilter
): CalendarCategoryFilter {
  const normalized = normalizeCalendarCategoryFilter(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CALENDAR_CATEGORY_FILTER_STORAGE_KEY, normalized);
    } catch {
      // Speicherfehler ignorieren
    }
  }
  return normalized;
}

export function useSeriesCalendarCategoryFilter(): [
  CalendarCategoryFilter,
  (next: CalendarCategoryFilter) => void,
] {
  const [filter, setFilter] = useState<CalendarCategoryFilter>(() =>
    readStoredCalendarCategoryFilter()
  );

  const updateFilter = useCallback((next: CalendarCategoryFilter) => {
    const normalized = saveStoredCalendarCategoryFilter(next);
    setFilter(normalized);
  }, []);

  return [filter, updateFilter];
}

export function normalizeCalendarDisplaySettings(
  raw?: Partial<CalendarCategoryDisplaySettings> | null
): CalendarCategoryDisplaySettings {
  return {
    newSeries: raw?.newSeries === 'favorites' ? 'favorites' : 'all',
    newSeasons: raw?.newSeasons === 'favorites' ? 'favorites' : 'all',
    newEpisodes: raw?.newEpisodes === 'favorites' ? 'favorites' : 'all',
  };
}

export function readStoredCalendarDisplaySettings(): CalendarCategoryDisplaySettings {
  if (typeof window === 'undefined') return { ...DEFAULT_CALENDAR_DISPLAY_SETTINGS };
  try {
    const raw = window.localStorage.getItem(CALENDAR_DISPLAY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALENDAR_DISPLAY_SETTINGS };
    return normalizeCalendarDisplaySettings(
      JSON.parse(raw) as Partial<CalendarCategoryDisplaySettings>
    );
  } catch {
    return { ...DEFAULT_CALENDAR_DISPLAY_SETTINGS };
  }
}

export function saveStoredCalendarDisplaySettings(
  next: CalendarCategoryDisplaySettings
): CalendarCategoryDisplaySettings {
  const normalized = normalizeCalendarDisplaySettings(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CALENDAR_DISPLAY_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Speicherfehler ignorieren
    }
    try {
      window.dispatchEvent(
        new CustomEvent<CalendarCategoryDisplaySettings>(CALENDAR_DISPLAY_CHANGED_EVENT, {
          detail: normalized,
        })
      );
    } catch {
      // Event-Fehler ignorieren
    }
  }
  return normalized;
}

export function classifySeriesCalendarRelease(
  rel: Pick<CalendarRelease, 'seasonNumber' | 'episodeNumber' | 'isSeasonPremiere'>
): CalendarDisplayCategoryKey {
  if (rel.seasonNumber === 1 && rel.episodeNumber <= 1) {
    return 'newSeries';
  }
  if (rel.seasonNumber > 1 && (rel.isSeasonPremiere || rel.episodeNumber <= 1)) {
    return 'newSeasons';
  }
  return 'newEpisodes';
}

export function matchesSeriesCalendarCategoryDisplay(
  rel: Pick<CalendarRelease, 'seasonNumber' | 'episodeNumber' | 'isSeasonPremiere' | 'favorite'>,
  settings: CalendarCategoryDisplaySettings
): boolean {
  const category = classifySeriesCalendarRelease(rel);
  return settings[category] !== 'favorites' || rel.favorite.isFavorite;
}

export function useCalendarDisplaySettings(): [
  CalendarCategoryDisplaySettings,
  (
    category: CalendarDisplayCategoryKey,
    scope: CalendarDisplayScope
  ) => CalendarCategoryDisplaySettings,
] {
  const [settings, setSettings] = useState<CalendarCategoryDisplaySettings>(() =>
    readStoredCalendarDisplaySettings()
  );

  useEffect(() => {
    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<CalendarCategoryDisplaySettings>).detail;
      if (detail) {
        setSettings(normalizeCalendarDisplaySettings(detail));
      } else {
        setSettings(readStoredCalendarDisplaySettings());
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CALENDAR_DISPLAY_STORAGE_KEY) {
        setSettings(readStoredCalendarDisplaySettings());
      }
    };
    window.addEventListener(CALENDAR_DISPLAY_CHANGED_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(CALENDAR_DISPLAY_CHANGED_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateCategoryScope = useCallback(
    (category: CalendarDisplayCategoryKey, scope: CalendarDisplayScope) => {
      const prev = readStoredCalendarDisplaySettings();
      if (prev[category] === scope) return prev;
      const saved = saveStoredCalendarDisplaySettings({ ...prev, [category]: scope });
      setSettings(saved);
      return saved;
    },
    []
  );

  return [settings, updateCategoryScope];
}
