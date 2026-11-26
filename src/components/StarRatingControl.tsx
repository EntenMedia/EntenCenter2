import React, { useState } from 'react';
import { Ban, RotateCcw, Star } from 'lucide-react';
import {
  MediaKind,
  MediaStarRating,
  STAR_RATING_WEIGHT_MULTIPLIERS,
  normalizeMediaStarRating,
} from '../types/marcente';

interface StarRatingControlProps {
  mediaId: string;
  title: string;
  kind: MediaKind;
  rating?: MediaStarRating | null;
  eligible: boolean;
  disabled?: boolean;
  onChange: (rating: MediaStarRating | null) => Promise<void> | void;
  compact?: boolean;
}

const RATING_LABELS: Record<MediaStarRating, string> = {
  0: '0 Sterne · Nicht gefallen',
  1: '1 Stern · In Ordnung',
  2: '2 Sterne · Sehr gut',
  3: '3 Sterne · Favorit',
};

export const StarRatingControl: React.FC<StarRatingControlProps> = ({
  mediaId,
  title,
  kind,
  rating,
  eligible,
  disabled = false,
  onChange,
  compact = false,
}) => {
  const [hoveredStar, setHoveredStar] = useState<MediaStarRating | null>(null);
  const [saving, setSaving] = useState(false);

  const normalizedRating = normalizeMediaStarRating(rating);
  const isDisabled = !eligible || disabled || saving;

  const activePreview =
    hoveredStar !== null
      ? hoveredStar
      : normalizedRating !== null
        ? normalizedRating
        : null;

  const handleSelect = async (nextRating: MediaStarRating | null) => {
    if (isDisabled) return;
    setSaving(true);
    try {
      await onChange(nextRating);
    } finally {
      setSaving(false);
    }
  };

  const gatingMessage =
    kind === 'series'
      ? 'Erst bewertbar, sobald die Serie begonnen und mindestens eine Folge gesehen wurde.'
      : 'Erst bewertbar, nachdem der Film angesehen wurde (abgespielt oder als gesehen markiert).';

  const weightLabel =
    normalizedRating !== null
      ? `${STAR_RATING_WEIGHT_MULTIPLIERS[normalizedRating].toString().replace('.', ',')}× Gewichtung`
      : null;

  return (
    <div
      data-rating-media-id={mediaId}
      className={`rounded-xl bg-[#0B0E14] border border-slate-800/80 min-w-0 max-w-full ${
        compact ? 'p-2.5 space-y-2' : 'p-3 sm:p-3.5 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <span className="text-xs font-semibold text-white">
          Bewertung (0–3 Sterne)
        </span>
        {eligible ? (
          <span
            className={`text-[11px] font-medium tabular-nums ${
              normalizedRating === 3
                ? 'text-amber-300'
                : normalizedRating === 2
                  ? 'text-amber-200'
                  : normalizedRating === 1
                    ? 'text-slate-200'
                    : normalizedRating === 0
                      ? 'text-rose-300'
                      : 'text-slate-400'
            }`}
          >
            {normalizedRating !== null
              ? `${RATING_LABELS[normalizedRating]} (${weightLabel})`
              : 'Noch nicht bewertet'}
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">
            {kind === 'series' ? 'Mindestens 1 Folge nötig' : 'Erst nach dem Ansehen'}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 min-w-0">
        {/* 0 Sterne (Schlechteste Bewertung explizit auswählbar) */}
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => void handleSelect(0)}
          onMouseEnter={() => {
            if (!isDisabled) setHoveredStar(0);
          }}
          onMouseLeave={() => setHoveredStar(null)}
          aria-label={`${title} mit 0 Sternen bewerten (Schlechteste Bewertung)`}
          aria-pressed={normalizedRating === 0}
          className={`px-2.5 py-1.5 min-h-[36px] rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
            isDisabled
              ? 'bg-[#121722] border-slate-800 text-slate-600 cursor-not-allowed'
              : normalizedRating === 0
                ? 'bg-rose-950/60 border-rose-500/70 text-rose-200 font-semibold'
                : hoveredStar === 0
                  ? 'bg-rose-950/30 border-rose-500/50 text-rose-200'
                  : 'bg-[#121722] border-slate-700 text-slate-300 hover:border-rose-400/60 hover:text-rose-200'
          }`}
        >
          <Ban className="w-3.5 h-3.5 shrink-0" />
          <span className="tabular-nums">0 Sterne</span>
        </button>

        {/* 1 bis 3 Sterne */}
        <div
          role="group"
          aria-label={`Sternebewertung für ${title}`}
          className="inline-flex items-center gap-1 bg-[#121722] border border-slate-800 rounded-lg p-1"
          onMouseLeave={() => setHoveredStar(null)}
        >
          {([1, 2, 3] as const).map((starValue) => {
            const isFilled = activePreview !== null && activePreview >= starValue;
            return (
              <button
                key={starValue}
                type="button"
                disabled={isDisabled}
                onClick={() => void handleSelect(starValue)}
                onMouseEnter={() => {
                  if (!isDisabled) setHoveredStar(starValue);
                }}
                aria-label={`${title} mit ${starValue} ${starValue === 1 ? 'Stern' : 'Sternen'} bewerten`}
                aria-pressed={normalizedRating === starValue}
                className={`px-2 py-1 min-h-[30px] min-w-[34px] rounded-md inline-flex items-center justify-center gap-1 text-xs font-semibold tabular-nums transition-colors ${
                  isDisabled
                    ? 'text-slate-600 cursor-not-allowed'
                    : isFilled
                      ? 'text-amber-400 hover:bg-amber-400/15'
                      : 'text-slate-500 hover:text-amber-300 hover:bg-slate-800/80'
                }`}
              >
                <Star
                  className={`w-4 h-4 shrink-0 ${
                    isFilled && !isDisabled ? 'fill-current text-amber-400' : ''
                  }`}
                />
                <span>{starValue}</span>
              </button>
            );
          })}
        </div>

        {/* Bewertung zurücksetzen (auf unbewertet) */}
        {eligible && normalizedRating !== null && (
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => void handleSelect(null)}
            aria-label={`Bewertung für ${title} zurücksetzen`}
            className="px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-800 bg-[#121722] hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>Zurücksetzen</span>
          </button>
        )}
      </div>

      {!eligible && (
        <p className="text-[11px] text-slate-400 leading-snug">{gatingMessage}</p>
      )}
    </div>
  );
};
